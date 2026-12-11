#!/usr/bin/env node
/**
 * INDIE CORE LAUNCHPAD — tek komutluk yayın (OTA release)
 *
 *   npm run ship                 → patch +1   (1.1.7 → 1.1.8)
 *   npm run ship -- --minor      → minor +1   (1.1.7 → 1.2.0)
 *   npm run ship -- --major      → major +1   (1.1.7 → 2.0.0)
 *   npm run ship -- 1.3.0        → belirli sürüm
 *   npm run ship -- --dry-run    → hiçbir şeyi değiştirmeden planı göster
 *   npm run ship -- --no-selftest → paket self-testini atla (GPU'su olmayan makine; önerilmez)
 *   npm run ship -- --prerelease → kademeli yayın: sürüm "ön sürüm" olarak yayınlanır, kiosklar GÖRMEZ.
 *                                  Bir kioskta denenir (README → "Kademeli yayın"), sonra:
 *   npm run ship -- --promote    → en yeni ön sürümü "Latest" yapar → tüm kiosklar alır
 *
 * Ön kontrol: yönetici PIN'inin SHA-256 özeti beklenen sabit değer olmalı (kod + derlenen paket); değilse yayın yapılmaz.
 *            İzlenen dosyalarda PIN taraması (pin-scan --tree) ve node_modules'un package-lock ile tutarlılığı (npm ls).
 * Adımlar: ön kontroller → birim testleri (npm test) → sürümü yükselt → npm run build:win (tsc dahil) → dosyaları doğrula
 *          → paketlenmiş uygulamanın self-testi (release/win-unpacked, ayrı veri klasörü) → commit "chore(release): vX.Y.Z" + tag → push → gh release create (Latest) → yayını doğrula
 * Test, derleme, doğrulama veya self-test başarısız olursa package.json geri alınır; commit / tag / push yapılmaz.
 * Kurulu kiosklar yeni sürümü electron-updater ile bulur (açılıştan 3 sn sonra, 4 saatte bir veya "Güncellemeleri Denetle").
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskPin } from './pin-scan.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);

const C = { r: '\x1b[31m', g: '\x1b[32m', y: '\x1b[33m', c: '\x1b[36m', b: '\x1b[1m', x: '\x1b[0m' };
const step = (s) => console.log(`\n${C.c}${C.b}▶ ${s}${C.x}`);
const ok = (s) => console.log(`${C.g}  ✓ ${s}${C.x}`);
const fail = (s, hint) => {
  console.error(`\n${C.r}${C.b}✗ ${s}${C.x}`);
  if (hint) console.error(`${C.y}  → ${hint}${C.x}`);
  process.exit(1);
};

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const tryRun = (cmd, args) => {
  try {
    return run(cmd, args);
  } catch {
    return null;
  }
};
// npm çağrısı kabuk (shell) olmadan: `npm run ship` ile çalışırken npm kendi yolunu npm_execpath ile verir → node ile
// doğrudan çalıştırılır (DEP0190 uyarısı yok, argümanlar kabukta yorumlanmaz). Betik doğrudan `node scripts/release.mjs`
// ile çalıştırılırsa yalnızca doğrulanmış, boşluksuz argümanlar tek bir komut satırı olarak kabuğa verilir.
const npm = (args, stdio = 'inherit') => {
  const execPath = process.env.npm_execpath;
  if (execPath && /\.(c?js|mjs)$/i.test(execPath)) {
    return spawnSync(process.execPath, [execPath, ...args], { stdio }).status === 0;
  }
  if (!args.every((a) => /^[\w.:@=-]+$/.test(a))) fail(`Güvensiz npm argümanı: ${args.join(' ')}`);
  return spawnSync(`npm ${args.join(' ')}`, { stdio, shell: true }).status === 0;
};

// ── argümanlar ─────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const skipSelfTest = argv.includes('--no-selftest');
const prerelease = argv.includes('--prerelease');
const promote = argv.includes('--promote');
const bump = argv.includes('--major') ? 'major' : argv.includes('--minor') ? 'minor' : 'patch';
const explicit = argv.find((a) => /^\d+\.\d+\.\d+$/.test(a));

const parse = (v) => String(v).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
const cmp = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
const inc = (v, kind) => {
  const [M, m, p] = parse(v);
  return kind === 'major' ? `${M + 1}.0.0` : kind === 'minor' ? `${M}.${m + 1}.0` : `${M}.${m}.${p + 1}`;
};

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const pub = [].concat(pkg.build?.publish ?? [])[0] ?? {};
const REPO = `${pub.owner}/${pub.repo}`;
if (!pub.owner || !pub.repo) fail('package.json → build.publish içinde owner/repo yok.');

// ── 1) ön kontroller ───────────────────────────────────────────────────────
step('Ön kontroller');

const GH = ['gh', 'C:\\Program Files\\GitHub CLI\\gh.exe'].find((g) => tryRun(g, ['--version']) !== null);
if (!GH) fail('GitHub CLI (gh) bulunamadı.', 'winget install --id GitHub.cli');
if (tryRun(GH, ['auth', 'status']) === null && !process.env.GH_TOKEN) {
  fail('GitHub CLI oturumu yok.', 'gh auth login --hostname github.com --web --scopes repo   (sonra tekrar: npm run ship)');
}
ok(`GitHub CLI oturumu açık → ${REPO}`);

const branch = run('git', ['branch', '--show-current']);
if (branch !== 'main') fail(`Yayın yalnızca main dalından yapılır (şu an: ${branch}).`, 'git checkout main');
if (run('git', ['status', '--porcelain'])) {
  if (!dryRun) fail('Kaydedilmemiş değişiklikler var.', 'Önce commit edin ya da geri alın: git status');
  console.log(`${C.y}  ! Kaydedilmemiş değişiklikler var (gerçek yayında bu adımda durulur).${C.x}`);
}
tryRun('git', ['fetch', '--quiet', '--tags', 'origin']);
const behind = parseInt(tryRun('git', ['rev-list', '--count', 'HEAD..origin/main']) ?? '0', 10);
if (behind > 0) fail(`Yerel main, origin/main'in ${behind} commit gerisinde.`, 'git pull --ff-only');
ok('main dalı temiz ve güncel');

// KURAL: yönetici PIN'i sabittir; kodda yalnızca SHA-256 özeti bulunur (src/lib/defaults.ts → ADMIN_PIN_SHA256).
// Özet bu beklenen değerden farklıysa (PIN değişmiş demektir) yayın yapılmaz. Düz PIN hiçbir dosyada geçmemeli.
const FIXED_PIN_SHA256 = 'd66b138c54ab92e2b9c23cff02db4961c4a4c905b1d71b4fc93a3e64a3919f13';
const hashInCode = readFileSync('src/lib/defaults.ts', 'utf8').match(/export const ADMIN_PIN_SHA256\s*=\s*'([0-9a-f]{64})'/)?.[1];
if (hashInCode !== FIXED_PIN_SHA256) fail("Yönetici PIN'i kuralı ihlal edildi: src/lib/defaults.ts → ADMIN_PIN_SHA256 beklenen özetle aynı olmalı (PIN sabittir).");
ok("Yönetici PIN'i sabit (kodda yalnızca SHA-256 özeti)");

/** Herkese açık latest.yml bu sürümü gösterene kadar bekle (GitHub önbelleği ~1 dk) */
async function waitLatest(version) {
  for (let i = 0; i < 18; i++) {
    try {
      const res = await fetch(`https://github.com/${REPO}/releases/latest/download/latest.yml?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
      if (res.ok && (await res.text()).includes(`version: ${version}`)) return true;
    } catch {
      /* ağ hatası: tekrar dene */
    }
    await new Promise((res) => setTimeout(res, 5000));
  }
  return false;
}

// ── kademeli yayın: ön sürümü herkese aç ────────────────────────────────────
if (promote) {
  step('Ön sürüm "Latest" yapılıyor');
  const list = JSON.parse(tryRun(GH, ['release', 'list', '--repo', REPO, '--limit', '20', '--json', 'tagName,isPrerelease,isDraft']) ?? '[]');
  const pre = list.filter((x) => x.isPrerelease && !x.isDraft).map((x) => x.tagName).sort(cmp).at(-1);
  if (!pre) fail('Yayınlanmayı bekleyen ön sürüm yok.');
  const cur = tryRun(GH, ['release', 'view', '--repo', REPO, '--json', 'tagName', '--jq', '.tagName']);
  if (cur && cmp(pre, cur) <= 0) fail(`${pre}, şu anki Latest sürümden (${cur}) yeni değil.`);
  if (dryRun) {
    console.log(`${C.y}Deneme modu: ${pre} Latest yapılacaktı.${C.x}`);
    process.exit(0);
  }
  if (spawnSync(GH, ['release', 'edit', pre, '--repo', REPO, '--prerelease=false', '--latest'], { stdio: 'inherit' }).status !== 0) fail('gh release edit başarısız.');
  const v = pre.replace(/^v/, '');
  (await waitLatest(v)) ? ok(`Herkese açık latest.yml = ${v} (kiosklar artık görebilir)`) : console.log(`${C.y}  ! latest.yml henüz ${v} göstermiyor (GitHub önbelleği); birkaç dakika içinde güncellenir.${C.x}`);
  console.log(`\n${C.g}${C.b}TAMAM: ${pre} tüm kiosklara açıldı${C.x}`);
  process.exit(0);
}

// herkese açık depo: izlenen dosyalarda düz PIN olmasın (CI de denetler ama CI push'tan SONRA çalışır)
if (spawnSync(process.execPath, ['scripts/pin-scan.mjs', '--tree'], { stdio: 'inherit' }).status !== 0) fail('İzlenen dosyalarda yönetici PIN\'i bulundu. Hiçbir şey yayınlanmadı.');
// paket node_modules'tan derlenir: kilit dosyasıyla uyumsuz / eksik bağımlılık kiosklara gitmesin
if (!npm(['ls', '--all'], 'ignore')) fail('node_modules, package-lock.json ile uyumsuz (npm ls).', 'npm ci   (ardından gerekirse: node node_modules/electron/install.js)');
ok('PIN taraması temiz · bağımlılıklar kilit dosyasıyla uyumlu');

// ── 2) yeni sürüm ──────────────────────────────────────────────────────────
// taban = en son YAYINLANAN sürüm (GitHub Release veya yerel etiket) → aynı sürüm iki kez yayınlanmaz.
// package.json elle önceden yükseltilmişse (henüz yayınlanmamış) ve otomatik artış onu geçmiyorsa o sürüm kullanılır.
const latestRelease = tryRun(GH, ['release', 'view', '--repo', REPO, '--json', 'tagName', '--jq', '.tagName']);
const localTags = (tryRun('git', ['tag', '--list', 'v*']) ?? '').split(/\s+/).filter(Boolean);
const base = [latestRelease, ...localTags, '0.0.0'].filter(Boolean).reduce((a, b) => (cmp(a, b) >= 0 ? a : b)).replace(/^v/, '');
let next = explicit ?? inc(base, bump);
if (!explicit && cmp(pkg.version, next) > 0) next = pkg.version.replace(/^v/, '');
if (cmp(next, base) <= 0) fail(`Yeni sürüm (${next}) son yayından (${base}) büyük olmalı.`);
if (cmp(next, pkg.version) < 0) fail(`Yeni sürüm (${next}) package.json'daki sürümden (${pkg.version}) küçük olamaz.`);
if (localTags.includes(`v${next}`)) fail(`v${next} etiketi zaten var.`);
ok(`Sürüm: ${pkg.version} (package.json) · son yayın: ${latestRelease ?? 'yok'} → ${C.b}v${next}${C.x}${C.g}`);

if (dryRun) {
  console.log(`\n${C.y}Deneme modu (--dry-run): hiçbir dosya değişmedi, hiçbir şey yayınlanmadı.${C.x}`);
  console.log(`Plan: package.json → ${next} · npm run build:win · commit "chore(release): v${next}" · tag v${next} · push · gh release create v${next}${prerelease ? ' (ön sürüm, kiosklar görmez)' : ''} → ${REPO}`);
  process.exit(0);
}

// ── 3) testler: kırık mantık kiosklara gitmesin (OTA ile geri alınamaz: allowDowngrade kapalı) ──────
step('Birim testleri (npm test)');
if (!npm(['test'])) fail('Testler başarısız. Hiçbir şey değiştirilmedi / yayınlanmadı.', 'npm test');
ok('Testler geçti');

// ── 4) sürümü yaz + derle ──────────────────────────────────────────────────
// bu noktadan sonra her hata sürüm yükseltmesini geri alır
const failRevert = (s, hint) => {
  tryRun('git', ['checkout', '--', 'package.json', 'package-lock.json']);
  fail(`${s} Sürüm geri alındı; hiçbir şey commit edilmedi / yayınlanmadı.`, hint);
};
step(`Sürüm ${next} yazılıyor`);
if (!npm(['version', next, '--no-git-tag-version', '--allow-same-version'])) fail('npm version başarısız.');
ok('package.json + package-lock.json güncellendi');

step('Windows kurulum paketi derleniyor (npm run build:win)');
if (!npm(['run', 'build:win'])) failRevert('Derleme başarısız.');

// ── 5) dosyaları doğrula ───────────────────────────────────────────────────
step('Yayın dosyaları doğrulanıyor');
const exe = `release/IndieCore-Launchpad-Setup-${next}.exe`;
const files = [exe, `${exe}.blockmap`, 'release/latest.yml'];
for (const f of files) if (!existsSync(f)) failRevert(`Eksik dosya: ${f}.`);
const yml = readFileSync('release/latest.yml', 'utf8');
const sha = createHash('sha512').update(readFileSync(exe)).digest('base64');
if (!yml.includes(`version: ${next}`) || !yml.includes(sha)) failRevert('latest.yml, kurulum dosyasıyla eşleşmiyor.');
let builtHash = '';
try {
  builtHash = String(JSON.parse(readFileSync('dist/admin-pin.json', 'utf8')).sha256);
} catch {
  /* aşağıda hata verilir */
}
if (builtHash !== FIXED_PIN_SHA256) failRevert('Derlenen paketteki PIN özeti beklenen değer değil (dist/admin-pin.json).');
ok('Setup.exe + .blockmap + latest.yml hazır (sha512 eşleşti) · paketteki PIN özeti doğru');

// ── 6) paketlenmiş uygulamanın self-testi ──────────────────────────────────
// Kurulu kiosk verisine dokunmadan (geçici APPDATA + user-data-dir): WebGL2, yazı tipleri, demo, rozet, köprü,
// yanlış PIN reddi, ESC menüsü. Güncelleme adresi verilmez (ağ yok, kurulum yok).
if (skipSelfTest) {
  console.log(`${C.y}  ! Self-test atlandı (--no-selftest).${C.x}`);
} else {
  step('Paketlenmiş uygulama self-testi (release/win-unpacked)');
  const exePath = path.join(ROOT, 'release', 'win-unpacked', 'IndieCoreLaunchpad.exe');
  if (!existsSync(exePath)) failRevert(`Paketlenmiş uygulama bulunamadı: ${exePath}.`);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'iclp-selftest-'));
  const outDir = path.join(tmp, 'out');
  const userData = path.join(tmp, 'appdata', 'Indie Core Launchpad');
  // uygulama klasör oluşturmaz: rapor ve veri klasörleri önceden açılır
  mkdirSync(outDir, { recursive: true });
  mkdirSync(userData, { recursive: true });
  const env = { ...process.env, APPDATA: path.join(tmp, 'appdata') };
  delete env.ICLP_UPDATE_URL;
  delete env.ICLP_SELFTEST_PIN;
  delete env.ELECTRON_RUN_AS_NODE;
  const st = spawnSync(exePath, [`--selftest=${outDir}`, `--user-data-dir=${userData}`], { env, stdio: 'ignore', timeout: 120_000 });
  let rep = null;
  try {
    rep = JSON.parse(readFileSync(path.join(outDir, 'selftest.json'), 'utf8'));
  } catch {
    /* aşağıda hata verilir */
  }
  try {
    rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* geçici klasör sonra temizlenir */
  }
  if (!rep) failRevert(`Self-test raporu yazılmadı (çıkış: ${st.status ?? st.error?.message ?? 'zaman aşımı'}).`, 'npm run ship -- --no-selftest  (yalnızca GPU olmayan makinede)');
  const must = ['webgl2', 'fontsOk', 'demoOverlay', 'badge', 'bridge', 'trustedBridge', 'wrongPinRejected', 'escOpensPauseMenu', 'escClosesPauseMenu'];
  const bad = must.filter((k) => rep[k] !== true);
  if (rep.version !== next) bad.push(`version=${rep.version}`);
  if (rep.error) bad.push(`error=${rep.error}`);
  if (bad.length) failRevert(`Self-test başarısız: ${bad.join(', ')}.`);
  ok(`Self-test geçti (${must.length} kontrol · ${rep.gpu ?? 'GPU ?'})`);
}

// ── 7) commit + tag + push ─────────────────────────────────────────────────
step('Commit, etiket ve push');
const prevTag = latestRelease ?? localTags.sort(cmp).at(-1);
const headBefore = run('git', ['rev-parse', 'HEAD']);
/** commit / etiket / push başarısız: yerel commit ve etiket geri alınır, sürüm yükseltmesi de geri alınır */
const undoCommit = (s, hint) => {
  tryRun('git', ['tag', '-d', `v${next}`]);
  if (run('git', ['rev-parse', 'HEAD']) !== headBefore) tryRun('git', ['reset', '--soft', headBefore]);
  tryRun('git', ['reset', '--quiet', '--', 'package.json', 'package-lock.json']);
  failRevert(s, hint);
};
try {
  run('git', ['add', 'package.json', 'package-lock.json']);
  // package.json önceden elle yükseltildiyse değişiklik olmayabilir: yine de sürüm commit'i atılır (geçmiş tutarlı kalsın)
  run('git', ['commit', '--allow-empty', '-m', `chore(release): v${next}`]);
  run('git', ['tag', `v${next}`]);
} catch (e) {
  undoCommit(`Commit / etiket başarısız: ${e.stderr || e.message}`);
}
try {
  // tek işlem: main ve etiket birlikte gider ya da hiçbiri (etiketsiz sürüm commit'i kalmasın)
  run('git', ['push', '--atomic', 'origin', 'main', `v${next}`]);
} catch (e) {
  undoCommit(`Push başarısız: ${e.stderr || e.message}`, 'Ağ / yetki sorununu giderip tekrar: npm run ship');
}
ok(`chore(release): v${next} · tag v${next} → origin`);

// ── 8) GitHub Release ──────────────────────────────────────────────────────
step(`GitHub Release oluşturuluyor (${REPO})`);
const changes = prevTag ? tryRun('git', ['log', `${prevTag}..HEAD~1`, '--pretty=format:- %s']) : '';
const notes = `Indie Core Launchpad v${next}\n\n${changes || '- İyileştirmeler ve düzeltmeler'}\n\nKurulu kiosklar bu sürümü otomatik güncelleme ile alır (Ayarlar → Sistem → Güncellemeleri Denetle). Yeni kurulum: IndieCore-Launchpad-Setup-${next}.exe`;
// güvenlik: notlar commit başlıklarından üretilir; PIN'e denk gelen 4 haneli sayı varsa (özetiyle tespit edilir) maskelenir
// (daha uzun bir sayının içindeki PIN de yakalanır: her 4 haneli pencere denetlenir)
const safeNotes = maskPin(notes, FIXED_PIN_SHA256);
const r = spawnSync(GH, ['release', 'create', `v${next}`, '--repo', REPO, '--verify-tag', ...(prerelease ? ['--prerelease', '--latest=false'] : ['--latest']), '--title', `Indie Core Launchpad v${next}`, '--notes', safeNotes, ...files], { stdio: 'inherit' });
if (r.status !== 0) fail('gh release create başarısız.', `Dosyalar hazır; tekrar: gh release create v${next} --repo ${REPO} --verify-tag ${files.join(' ')}`);

const url = `https://github.com/${REPO}/releases/tag/v${next}`;
if (prerelease) {
  console.log(`\n${C.g}${C.b}TAMAM: v${next} ÖN SÜRÜM olarak yayınlandı (kiosklar görmez) → ${url}${C.x}`);
  console.log(`Bir kioskta deneyin (README → "Kademeli yayın"):`);
  console.log(`  $env:ICLP_UPDATE_URL = 'https://github.com/${REPO}/releases/download/v${next}/'`);
  console.log(`  & "$env:LOCALAPPDATA\\Programs\\IndieCoreLaunchpad\\IndieCoreLaunchpad.exe" --selftest=C:\\Temp\\iclp-test`);
  console.log(`Sorun yoksa: npm run ship -- --promote`);
  process.exit(0);
}

// ── 9) yayını doğrula (GitHub önbelleği ~1 dk sürebilir) ───────────────────
step('Yayın doğrulanıyor');
const live = await waitLatest(next);
live ? ok(`Herkese açık latest.yml = ${next} (kiosklar artık görebilir)`) : console.log(`${C.y}  ! latest.yml henüz ${next} göstermiyor (GitHub önbelleği); birkaç dakika içinde güncellenir.${C.x}`);

console.log(`\n${C.g}${C.b}TAMAM: v${next} yayınlandı → ${url}${C.x}`);
console.log(`Kioskta: Ayarlar (PIN) → Sistem → Güncellemeleri Denetle → "Güncellemeyi Kur ve Yeniden Başlat"`);

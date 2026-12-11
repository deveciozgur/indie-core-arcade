/**
 * INDIE CORE LAUNCHPAD — Electron ana süreç (masaüstü kiosk uygulaması)
 *
 * - Üretim: derlenmiş dist/index.html yerel dosyadan yüklenir (sunucu yok, internet yok, sıfır gecikme).
 * - Geliştirme: `npm run electron:dev` → Vite dev sunucusu (ELECTRON_DEV_URL), pencereli + DevTools.
 * - Kiosk penceresi: tam ekran + çerçevesiz (işletim sistemi kiosk modu ve "her zaman üstte" YOK → görevliler
 *   Alt+Tab / Win tuşu ile diğer pencerelere geçebilir; oyuna dönünce tam ekran ve klavye odağı geri gelir).
 *   Alt+F4 / Ctrl+W ile kapanmaz.
 * - Çıkış yalnızca oyun içinden: Admin → Sistem → "Uygulamadan Çık" veya Ctrl+Shift+Q (+ yönetici PIN'i).
 * - Veriler (stok, ayarlar, loglar) localStorage → Electron userData klasöründe kalıcıdır
 *   (%APPDATA%\Indie Core Launchpad). Güncelleme / kaldırma verileri silmez.
 */
const { app, BrowserWindow, Menu, ipcMain, powerMonitor, powerSaveBlocker, screen, session } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fileURLToPath } = require('node:url');
const { autoUpdater } = require('electron-updater');

// Yönetici PIN'i (sunucu tarafı doğrulama). Düz metin YOK: yalnızca SHA-256 özeti (tek kaynak src/lib/defaults.ts →
// ADMIN_PIN_SHA256; derlemede dist/admin-pin.json içine yazılır). Geliştirmede (dist yokken) electron/dev.mjs özeti ortam
// değişkeniyle geçirir. Okunamazsa boş kalır ve PIN'li çıkış reddedilir (kiosk açık kalır, güvenli taraf).
const isSha256 = (h) => /^[0-9a-f]{64}$/.test(String(h));
function readAdminPinHash() {
  try {
    const { sha256 } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dist', 'admin-pin.json'), 'utf8'));
    if (isSha256(sha256)) return String(sha256);
  } catch {
    /* geliştirme modunda dist yok */
  }
  // yalnızca geliştirme modunda (electron:dev); paketlenmiş (kurulu) uygulamada admin-pin.json bozuk olsa bile ortam
  // değişkeni PIN atayamaz (isDev henüz tanımlı değil, aynı koşul burada açıkça yazılır)
  const env = !app.isPackaged && process.env.ELECTRON_DEV_URL ? (process.env.ICLP_ADMIN_PIN_SHA256 ?? '') : '';
  return isSha256(env) ? env : '';
}
const ADMIN_PIN_HASH = readAdminPinHash();
const pinMatches = (pin) => !!ADMIN_PIN_HASH && /^\d{4}$/.test(String(pin)) && createHash('sha256').update(String(pin)).digest('hex') === ADMIN_PIN_HASH;

// PIN deneme sınırı (kaba kuvvet koruması, src/lib/pinGuard.ts ile aynı kural): ilk 5 hatalı deneme serbest, sonra her
// hatada bekleme ikiye katlanır (30 sn → … en fazla 5 dk); 15 dk hatasız geçerse sayaç sıfırlanır. Kilitliyken doğru PIN de reddedilir.
const pinGuard = { fails: 0, lastFail: 0, lockUntil: 0 };
function pinAttempt(pin) {
  const now = Date.now();
  if (now < pinGuard.lockUntil) return false;
  if (now - pinGuard.lastFail > 15 * 60_000) pinGuard.fails = 0;
  if (pinMatches(pin)) {
    pinGuard.fails = 0;
    return true;
  }
  pinGuard.fails++;
  pinGuard.lastFail = now;
  if (pinGuard.fails >= 5) {
    const lock = Math.min(5 * 60_000, 30_000 * 2 ** (pinGuard.fails - 5));
    pinGuard.lockUntil = now + lock;
    appLog(`çok fazla hatalı PIN denemesi (${pinGuard.fails}): ${lock / 1000} sn kilit`);
  }
  return false;
}
const DEV_URL = process.env.ELECTRON_DEV_URL || '';
// paketlenmiş (kurulu) uygulamada ELECTRON_DEV_URL yok sayılır: uzak sayfa, DevTools ve kioskApp köprüsü açılamaz
const isDev = !app.isPackaged && !!DEV_URL;
// Servis testi: `IndieCoreLaunchpad.exe --selftest=<klasör>` → gizli pencerede açılır, WebGL / demo / çıkış köprüsü /
// kalıcı veri kontrol edilir, sonuç (selftest.json + selftest.png) klasöre yazılır ve uygulama PIN'li çıkışla kapanır.
const selfTestArg = process.argv.find((a) => a.startsWith('--selftest'));
// klasör yolu ilk '=' sonrasının tamamıdır ('=' içeren yollar kırpılmasın)
const selfTestEq = selfTestArg ? selfTestArg.indexOf('=') : -1;
const selfTestDir = selfTestArg ? (selfTestEq >= 0 ? selfTestArg.slice(selfTestEq + 1) : '') || app.getPath('temp') : null;
// geliştirmede de kiosk denemek için: ELECTRON_KIOSK=1
const kiosk = !selfTestDir && (!isDev || process.env.ELECTRON_KIOSK === '1');
// kioskun gerçek veri klasörü (izleyici görevin bayrak dosyaları burada; servis testi kendi klasörünü kullansa da)
const KIOSK_DATA_DIR = app.getPath('userData');
// servis testi kioskun verisine dokunmaz ve çalışan kiosk varken de çalışır (tek örnek kilidi veri klasörüne bağlıdır):
// --user-data-dir verilmediyse test klasörünün altında ayrı bir veri klasörü kullanılır
if (selfTestDir && !process.argv.some((a) => a.startsWith('--user-data-dir'))) app.setPath('userData', path.join(selfTestDir, 'userdata'));

// WebGL / GPU: kiosk bilgisayarının ekran kartı kara listede olsa bile donanım hızlandırma
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
// ses: dokunuş beklemeden (bekleme ekranı ambiyansı)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// arka planda / üstü örtülse bile kare hızı düşmesin
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-pinch');
app.commandLine.appendSwitch('overscroll-history-navigation', '0');

/** Yaşam döngüsü günlüğü (%APPDATA%\Indie Core Launchpad\app.log): açılış, çökme, çıkış nedeni — saha desteği için */
function appLog(line) {
  try {
    const f = path.join(app.getPath('userData'), 'app.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 256 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} [${process.pid}] ${line}
`);
  } catch {
    /* yazılamasa da sorun değil */
  }
}
appLog(`başlatılıyor v${app.getVersion()} args=${JSON.stringify(process.argv.slice(1))}`);
if (!ADMIN_PIN_HASH) appLog("UYARI: yönetici PIN özeti okunamadı (dist/admin-pin.json); PIN'li çıkış devre dışı");

// tek örnek: ikona ikinci kez tıklanırsa mevcut pencere öne gelir
if (!app.requestSingleInstanceLock()) {
  appLog('ikinci örnek: mevcut pencere öne getirilip çıkılıyor');
  app.exit(0);
}

/** @type {BrowserWindow | null} */
let win = null;
let allowQuit = false;

// ─────────────────────────── Otomatik güncelleme (OTA) ───────────────────────────
// KİOSK KURALI: uygulama asla kendiliğinden yeniden başlamaz. Güncelleme arka planda sessizce iner;
// yalnızca (a) Admin panelindeki butonla, (b) "Bekleme ekranında otomatik kur" açıksa oyun boştayken
// arayüzün isteğiyle, ya da (c) yönetici uygulamadan PIN ile çıktığında kurulur.
// Windows kapanırken / oturum kapanırken KURULMAZ (autoInstallOnAppQuit kapalı): kapanış sırasında yarıda kesilen
// sessiz kurulum ertesi sabah açılmayan bir kiosk bırakabilir.
// İnternet / sunucu yoksa hatalar sessizce yutulur: hiçbir pencere açılmaz, oyun etkilenmez.
const UPDATE_CHECK_EVERY = 4 * 60 * 60 * 1000; // 4 saatte bir
/** @type {{state: string, percent?: number, version?: string, message?: string, at: number}} */
let updateStatus = { state: 'idle', at: Date.now() };
const updaterEnabled = app.isPackaged && !isDev;

function updateLog(line) {
  try {
    const f = path.join(app.getPath('userData'), 'update.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 256 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} ${line}
`);
  } catch {
    /* günlük yazılamasa da sorun değil */
  }
}

/** indirilmiş ve kurulmayı bekleyen sürüm: yeni bir denetim (daha yeni sürüm aranırken) bunu "yok" saymasın */
let downloadedVersion = /** @type {string | null} */ (null);
function setUpdateStatus(next) {
  if (downloadedVersion && ['checking', 'not-available', 'error', 'available'].includes(next.state)) {
    next = { state: 'downloaded', version: downloadedVersion, percent: 100 };
  }
  updateStatus = { ...next, at: Date.now() };
  if (win && !win.isDestroyed()) win.webContents.send('update-status', updateStatus);
}

function checkForUpdates() {
  if (!updaterEnabled) {
    setUpdateStatus({ state: 'disabled', message: 'Geliştirme modunda güncelleme kapalı' });
    return;
  }
  // indirilmiş sürüm beklerken de denetlenir: ondan sonra yayınlanan bir düzeltme sürümü onun yerine iner
  if (updateStatus.state === 'downloading') return;
  autoUpdater.checkForUpdates().catch((err) => {
    updateLog(`check failed: ${err?.message ?? err}`);
    setUpdateStatus({ state: 'error', message: 'Güncelleme sunucusuna ulaşılamadı' });
  });
}

function setupUpdater() {
  if (!updaterEnabled) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // yalnızca installUpdateNow / PIN'li çıkış kurar
  autoUpdater.allowDowngrade = false;
  // diferansiyel indirme: .blockmap ile yalnızca değişen bloklar iner (tam ~120 MB kurulum yerine)
  autoUpdater.disableDifferentialDownload = false;
  // önbellek yok: "Güncellemeleri Denetle" her zaman GitHub'daki güncel latest.yml / sürüm akışını çeker
  autoUpdater.requestHeaders = { 'Cache-Control': 'no-cache', Pragma: 'no-cache' };
  autoUpdater.logger = { info: (m) => updateLog(`info ${m}`), warn: (m) => updateLog(`warn ${m}`), error: (m) => updateLog(`error ${m}`), debug: () => {} };
  // servis testi (--selftest): güncelleme kaynağını geçici olarak başka bir sunucuya yönlendir (örn. yerel ağdaki dosya
  // sunucusu). Normal kullanımda yok sayılır: ortam değişkeniyle imzasız generic kaynaktan güncelleme kurulamaz.
  // Yalnızca bu deponun GitHub Releases adresi veya bu bilgisayar (localhost) kabul edilir: komut satırına erişen biri
  // kiosku rastgele bir sunucudan imzasız sürüm kurmaya yönlendiremesin.
  if (selfTestDir && process.env.ICLP_UPDATE_URL) {
    if (updateFeedAllowed(process.env.ICLP_UPDATE_URL)) autoUpdater.setFeedURL({ provider: 'generic', url: process.env.ICLP_UPDATE_URL });
    else updateLog(`ICLP_UPDATE_URL reddedildi (izinli değil): ${process.env.ICLP_UPDATE_URL}`);
  }

  autoUpdater.on('checking-for-update', () => setUpdateStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (i) => setUpdateStatus({ state: 'available', version: i?.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => setUpdateStatus({ state: 'not-available' }));
  autoUpdater.on('download-progress', (p) => setUpdateStatus({ state: 'downloading', percent: Math.round(p.percent ?? 0), version: updateStatus.version }));
  autoUpdater.on('update-downloaded', (i) => {
    updateLog(`downloaded ${i?.version}`);
    downloadedVersion = i?.version ?? null;
    setUpdateStatus({ state: 'downloaded', version: i?.version, percent: 100 });
  });
  // çevrimdışı / GitHub erişilemiyor: sessiz → yalnızca durum + günlük
  autoUpdater.on('error', (err) => {
    updateLog(`error ${err?.message ?? err}`);
    setUpdateStatus({ state: 'error', message: 'Çevrimdışı veya güncelleme sunucusuna ulaşılamadı' });
  });

  setTimeout(checkForUpdates, 3_000); // açılıştan 3 sn sonra, arka planda sessizce (indirme oyunu yavaşlatmaz)
  setInterval(checkForUpdates, UPDATE_CHECK_EVERY);
}

/** Servis testi güncelleme kaynağı: bu deponun GitHub Releases'i (https) veya yerel makine */
function updateFeedAllowed(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' && u.hostname === 'github.com' && u.pathname.startsWith('/deveciozgur/indie-core-arcade/releases/')) return true;
    return (u.protocol === 'http:' || u.protocol === 'https:') && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * İndirilen sürümü kur. relaunch: kurulumdan sonra uygulama yeniden açılsın mı (PIN'li çıkışta hayır).
 * Kurulum başlamazsa (örn. kurulum dosyası antivirüs tarafından silindi) uygulama açık kalır: 30 sn sonra
 * çıkış izni geri alınır, durum "hata" olur ve sürüm yeniden indirilir.
 */
function installUpdateNow(relaunch = true) {
  if (updateStatus.state !== 'downloaded') return false;
  updateLog(`install requested (relaunch=${relaunch})`);
  allowQuit = true;
  writeFlag('updating.flag'); // izleyici görev kurulum sürerken eski sürümü açmasın
  session.defaultSession.flushStorageData();
  // sessiz kurulum + kurulumdan sonra uygulamayı yeniden aç; veriler %APPDATA% altında olduğu için korunur
  setTimeout(() => autoUpdater.quitAndInstall(true, relaunch), 500);
  setTimeout(() => {
    updateLog('kurulum başlamadı (uygulama hâlâ açık) → yeniden indirilecek');
    appLog('güncelleme kurulumu başlamadı; uygulama açık kalıyor');
    allowQuit = false;
    removeFlag('updating.flag');
    downloadedVersion = null;
    setUpdateStatus({ state: 'error', message: 'Güncelleme kurulamadı; yeniden indirilecek' });
    checkForUpdates();
  }, 30_000);
  return true;
}

// ─────────────────────────── İzleyici görev (watchdog) ───────────────────────────
// Windows Görev Zamanlayıcı her dakika küçük bir betik çalıştırır: uygulama kapalıysa yeniden açar.
// (ana süreç çöktü, güncelleme kurulumu yarıda kaldı vb.). Görevli PIN ile çıktıysa (kiosk-off.flag) veya
// güncelleme kuruluyorsa (updating.flag, en fazla 10 dk) açmaz. "Windows açılışında başlat" ayarıyla birlikte açılıp kapanır.
const WATCHDOG_TASK = 'IndieCoreLaunchpad-Watchdog';
const flagPath = (name) => path.join(KIOSK_DATA_DIR, name);
function writeFlag(name) {
  if (selfTestDir && !process.env.ICLP_UPDATE_URL) return;
  try {
    fs.writeFileSync(flagPath(name), new Date().toISOString());
  } catch {
    /* yoksay */
  }
}
function removeFlag(name) {
  try {
    fs.rmSync(flagPath(name), { force: true });
  } catch {
    /* yoksay */
  }
}
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const vbsStr = (s) => '"' + String(s).replace(/"/g, '""') + '"';
function setWatchdog(on) {
  if (process.platform !== 'win32' || !app.isPackaged || selfTestDir) return;
  if (!on) {
    execFile('schtasks', ['/Delete', '/F', '/TN', WATCHDOG_TASK], { windowsHide: true }, () => {});
    return;
  }
  try {
    const vbs = path.join(KIOSK_DATA_DIR, 'watchdog.vbs');
    const exe = process.execPath;
    const script = [
      "' Indie Core Launchpad izleyici: uygulama kapalıysa yeniden açar (Görev Zamanlayıcı, dakikada bir)",
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      `dir = ${vbsStr(KIOSK_DATA_DIR)}`,
      `exe = ${vbsStr(exe)}`,
      'If fso.FileExists(dir & "\\kiosk-off.flag") Then WScript.Quit',
      'If fso.FileExists(dir & "\\updating.flag") Then',
      '  If DateDiff("n", fso.GetFile(dir & "\\updating.flag").DateLastModified, Now) < 10 Then WScript.Quit',
      'End If',
      'If Not fso.FileExists(exe) Then WScript.Quit',
      'Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")',
      `Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name = '${path.basename(exe).replace(/'/g, '')}'")`,
      'If procs.Count > 0 Then WScript.Quit',
      'CreateObject("WScript.Shell").Run """" & exe & """ --watchdog", 1, False',
      '',
    ].join('\r\n');
    // UTF-16 (BOM): yolda Türkçe karakter olsa da wscript doğru okur
    fs.writeFileSync(vbs, '\ufeff' + script, 'utf16le');
    const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Indie Core Launchpad kapanirsa yeniden acar</Description></RegistrationInfo>
  <Triggers><TimeTrigger><Repetition><Interval>PT1M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>2020-01-01T00:00:00</StartBoundary><Enabled>true</Enabled></TimeTrigger></Triggers>
  <Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>false</StartWhenAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <ExecutionTimeLimit>PT1M</ExecutionTimeLimit>
    <Hidden>true</Hidden>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>wscript.exe</Command><Arguments>//B //Nologo "${xmlEsc(vbs)}"</Arguments></Exec></Actions>
</Task>
`;
    const xmlFile = path.join(KIOSK_DATA_DIR, 'watchdog-task.xml');
    fs.writeFileSync(xmlFile, '\ufeff' + xml, 'utf16le');
    execFile('schtasks', ['/Create', '/F', '/TN', WATCHDOG_TASK, '/XML', xmlFile], { windowsHide: true }, (err, _out, se) => {
      appLog(err ? `izleyici görev kurulamadı: ${String(se || err.message).trim()}` : 'izleyici görev hazır (dakikada bir)');
    });
  } catch (e) {
    appLog(`izleyici görev kurulamadı: ${e?.message ?? e}`);
  }
}

// Üretimde yalnızca paketin kendi dist klasöründeki dosyalar "uygulama" sayılır (başka bir yerel file:// sayfası değil)
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
function appUrlOk(url) {
  if (isDev) {
    // önek değil köken karşılaştırılır: 'http://localhost:5173.evil.com' gibi adresler uygulama sayılmaz
    try {
      return new URL(url).origin === new URL(DEV_URL).origin;
    } catch {
      return false;
    }
  }
  if (!url.startsWith('file://')) return false;
  try {
    const p = path.resolve(fileURLToPath(url));
    return samePath(p.slice(0, DIST_DIR.length + 1), DIST_DIR + path.sep);
  } catch {
    return false;
  }
}

/** Kiosk her zaman ANA monitörde tam ekran açılır (ikinci ekran / projeksiyon bağlı olsa bile) */
function primaryBounds() {
  return screen.getPrimaryDisplay().bounds;
}

/** Monitör takılıp çıkarılırsa / çözünürlük değişirse pencereyi ana monitöre geri taşı */
function snapToPrimary(reason) {
  if (!win || win.isDestroyed() || !kiosk) return;
  const b = win.getBounds();
  const p = primaryBounds();
  if (b.x === p.x && b.y === p.y && b.width === p.width && b.height === p.height) return; // zaten doğru yerde: dokunma (titreme yok)
  appLog(`ekran değişti (${reason}) → ana monitöre taşınıyor`);
  win.setFullScreen(false);
  win.setBounds(primaryBounds());
  win.setFullScreen(true);
}

/** Alt+Tab / görev çubuğu ile oyuna dönüldüğünde: tam ekran + klavye odağı (ESC, SPACE, Ctrl+Shift+A/Q) geri gelsin */
function restoreKioskView(reason) {
  if (!win || win.isDestroyed() || !kiosk) return;
  if (win.isMinimized()) win.restore();
  if (!win.isFullScreen()) win.setFullScreen(true);
  win.webContents.focus();
  appLog(`odak geri geldi (${reason}) tamEkran=${win.isFullScreen()}`);
}

function createWindow() {
  const pb = primaryBounds();
  win = new BrowserWindow({
    x: pb.x,
    y: pb.y,
    width: kiosk ? pb.width : 1920,
    height: kiosk ? pb.height : 1080,
    show: false, // beyaz parlama yok: ilk kare hazır olunca gösterilir
    backgroundColor: '#070913',
    // Windows'ta kiosk:true ve alwaysOnTop Alt+Tab / Win tuşunu fiilen kilitler → yalnızca tam ekran + çerçevesiz
    kiosk: false,
    fullscreen: kiosk,
    frame: !kiosk,
    autoHideMenuBar: true,
    alwaysOnTop: false,
    title: 'Indie Core Launchpad',
    // paketli uygulamada simge .exe'nin içindedir; geliştirmede build/icon.ico
    ...(isDev ? { icon: path.join(__dirname, '..', 'build', 'icon.ico') } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: isDev, // üretimde DevTools tamamen kapalı
      backgroundThrottling: false,
      spellcheck: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  // Alt+Tab ile başka pencereye geçilince oyun arka planda bozulmadan sürer (backgroundThrottling:false);
  // tekrar öne gelince tam ekran ve klavye odağı otomatik geri yüklenir.
  // Odak bir açılır pencereye kaptırılırsa (Windows Update, bildirim, antivirüs) ve bilgisayarı 45 sn kimse
  // kullanmazsa kiosk kendini öne alır: görevli masaüstünde çalışırken araya girmez, terk edilmiş açılır pencerede kalmaz.
  /** @type {NodeJS.Timeout | null} */
  let refocusTimer = null;
  win.on('blur', () => {
    appLog('odak başka pencereye geçti (Alt+Tab / Win)');
    if (!kiosk || refocusTimer) return;
    refocusTimer = setInterval(() => {
      if (!win || win.isDestroyed() || win.isFocused()) {
        if (refocusTimer) clearInterval(refocusTimer);
        refocusTimer = null;
        return;
      }
      if (powerMonitor.getSystemIdleTime() < 45) return;
      appLog('45 sn boyunca kullanılmadı → kiosk öne alınıyor');
      if (win.isMinimized()) win.restore();
      // Windows arka plandaki uygulamanın odağı çalmasını engeller: kısa süreli "en üstte" ile öne gelir
      win.setAlwaysOnTop(true);
      win.show();
      win.focus();
      win.setAlwaysOnTop(false);
    }, 5000);
  });
  win.on('focus', () => {
    if (refocusTimer) clearInterval(refocusTimer);
    refocusTimer = null;
    restoreKioskView('focus');
  });
  win.on('restore', () => restoreKioskView('restore'));

  win.once('ready-to-show', () => {
    appLog('pencere hazır');
    if (selfTestDir) return; // servis testinde pencere gizli kalır
    win.show();
    win.focus();
  });
  if (selfTestDir) win.webContents.once('did-finish-load', () => setTimeout(runSelfTest, 7000));

  // Alt+F4, pencere kapatma vb. → yalnızca PIN onaylı çıkışta izin verilir
  win.on('close', (e) => {
    appLog(`pencere kapatma isteği (izin: ${allowQuit || !kiosk})`);
    if (!allowQuit && kiosk) e.preventDefault();
  });
  // Windows oturumu kapanıyor / bilgisayar kapanıyor: engelleme
  win.on('session-end', () => {
    allowQuit = true;
  });

  // klavye kilidi (üretim): kapatma, yenileme, yakınlaştırma, geliştirici araçları
  win.webContents.on('before-input-event', (e, input) => {
    if (!kiosk || input.type !== 'keyDown') return;
    const k = input.key.toLowerCase();
    const ctrl = input.control || input.meta;
    const blocked =
      (input.alt && k === 'f4') ||
      k === 'f5' ||
      k === 'f11' ||
      k === 'f12' ||
      (ctrl && ['w', 'r', 'p', 'n', 't', '+', '-', '=', '0'].includes(k)) ||
      (ctrl && input.shift && ['i', 'j', 'c'].includes(k));
    if (blocked) e.preventDefault();
  });

  // başka adrese gitme / yeni pencere açma yok
  win.webContents.on('will-navigate', (e, url) => {
    if (!appUrlOk(url)) e.preventDefault();
  });
  // sunucu yönlendirmesiyle (3xx) güvenilmeyen bir sayfaya geçiş de engellenir
  win.webContents.on('will-redirect', (e, url) => {
    if (!appUrlOk(url)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // çökme kurtarma: sayfa çökerse / donarsa kendini yeniden yükler (veriler localStorage'da güvende)
  win.webContents.on('render-process-gone', (_e, d) => {
    appLog(`sayfa süreci bitti: ${d?.reason} (${d?.exitCode})`);
    scheduleCrashReload('sayfa');
  });
  /** @type {NodeJS.Timeout | null} */
  let unresponsiveTimer = null;
  win.on('unresponsive', () => {
    appLog('pencere yanıt vermiyor');
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer);
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = null;
      if (!win || win.isDestroyed()) return;
      // donmuş sayfa reload() isteğini işleyemeyebilir: süreç sonlandırılır, render-process-gone →
      // scheduleCrashReload artan beklemeyle yeniden yükler (sürekli donmada da döngü olmaz)
      appLog('8 sn yanıt yok → sayfa süreci sonlandırılıyor');
      try {
        win.webContents.forcefullyCrashRenderer();
      } catch {
        win.webContents.reload();
      }
    }, 8000);
  });
  // pencere kendiliğinden toparlanırsa bekleyen yeniden yüklemeyi iptal et
  win.on('responsive', () => {
    if (!unresponsiveTimer) return;
    clearTimeout(unresponsiveTimer);
    unresponsiveTimer = null;
    appLog('pencere yeniden yanıt veriyor; yeniden yükleme iptal edildi');
  });

  load();
}

async function runSelfTest() {
  const report = { version: app.getVersion(), packaged: app.isPackaged, userData: app.getPath('userData') };
  try {
    Object.assign(
      report,
      await win.webContents.executeJavaScript(`(async () => {
        const c = document.createElement('canvas').getContext('webgl2');
        const dbg = c && c.getExtension('WEBGL_debug_renderer_info');
        const prev = localStorage.getItem('ic-launchpad-selftest');
        localStorage.setItem('ic-launchpad-selftest', new Date().toISOString());
        const wrongPin = await window.kioskApp.quit('0000');
        // demo uçuşu bekleme ekranına girildikten 3 sn sonra başlar; yavaş makinede tek seferlik kontrol erken kalabilir → 10 sn'ye kadar yokla
        let demoOverlay = false;
        for (let i = 0; i < 40 && !demoOverlay; i++) {
          demoOverlay = document.body.innerText.includes('TUŞUNA BAS');
          if (!demoOverlay) await new Promise((r) => setTimeout(r, 250));
        }
        return {
          url: location.href.slice(0, 60),
          webgl2: !!c,
          gpu: dbg ? c.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
          canvases: document.querySelectorAll('canvas').length,
          fontsOk: document.fonts.check('700 40px Fredoka'),
          demoOverlay,
          badge: document.body.innerText.includes('LAUNCH ZONE'),
          bridge: !!window.kioskApp && window.kioskApp.isDesktop === true,
          // sayfa ana süreç tarafından "uygulama" olarak tanınıyor mu (appUrlOk): değilse PIN'li çıkış da çalışmaz
          trustedBridge: (await window.kioskApp.getUpdateStatus()) !== null,
          wrongPinRejected: wrongPin === false,
          settingsStored: !!localStorage.getItem('ic-launchpad-settings-v1'),
          previousRunMarker: prev,
        };
      })()`),
    );
    // gerçek klavye olayı: ESC duraklatma menüsünü açmalı, ikinci ESC kapatmalı (Electron kilidi ESC'yi engellemez)
    const esc = () => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    };
    const menuText = () => win.webContents.executeJavaScript(`document.body.innerText.includes('DURAKLATILDI') && document.body.innerText.toLocaleUpperCase('tr').includes('OYUNDAN ÇIK')`);
    win.webContents.focus();
    esc();
    await new Promise((r) => setTimeout(r, 700));
    report.escOpensPauseMenu = await menuText();
    esc();
    await new Promise((r) => setTimeout(r, 700));
    report.escClosesPauseMenu = !(await menuText());
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(selfTestDir, 'selftest.png'), img.toPNG());
  } catch (err) {
    report.error = String(err);
  }
  // güncelleme uçtan uca testi (ICLP_UPDATE_URL verilmişse): kontrol → indir → sessiz kur → yeniden başlat
  if (process.env.ICLP_UPDATE_URL) {
    checkForUpdates();
    const t0 = Date.now();
    while (Date.now() - t0 < 90_000 && !['downloaded', 'not-available', 'error', 'disabled'].includes(updateStatus.state)) await new Promise((r) => setTimeout(r, 500));
    report.update = updateStatus;
    report.storageHash = await win.webContents.executeJavaScript(
      `Object.keys(localStorage).filter(k=>k.startsWith('ic-launchpad')&&k!=='ic-launchpad-selftest').sort().map(k=>k+'='+localStorage.getItem(k)).join('|').length`,
    );
    fs.writeFileSync(path.join(selfTestDir, 'selftest.json'), JSON.stringify(report, null, 2));
    if (updateStatus.state === 'downloaded') {
      installUpdateNow();
      return;
    }
  }
  fs.writeFileSync(path.join(selfTestDir, 'selftest.json'), JSON.stringify(report, null, 2));
  // çıkış: servis testi PIN'i bilmez (kodda düz PIN yok). ICLP_SELFTEST_PIN verilmişse gerçek PIN'li köprü yolu denenir;
  // verilmemişse doğrudan kapanır.
  const testPin = process.env.ICLP_SELFTEST_PIN;
  if (testPin) win.webContents.executeJavaScript(`window.kioskApp.quit(${JSON.stringify(testPin)})`).catch(() => {});
  else {
    allowQuit = true;
    app.quit();
  }
  setTimeout(() => app.exit(3), 5000); // emniyet: kapanmazsa
}

// Çökme sonrası yeniden yükleme: sürekli çökmede sonsuz 1,5 sn döngüsü olmasın diye artan bekleme
// (1,5 sn → 3 → 6 → … en fazla 60 sn). 2 dk çökmesiz geçerse sayaç sıfırlanır. Aynı anda tek zamanlayıcı bekler.
const crashReload = { count: 0, lastCrash: 0, timer: /** @type {NodeJS.Timeout | null} */ (null) };
function scheduleCrashReload(source) {
  const now = Date.now();
  if (now - crashReload.lastCrash > 2 * 60_000) crashReload.count = 0;
  crashReload.lastCrash = now;
  crashReload.count++;
  if (crashReload.timer) return; // zaten bir yeniden yükleme bekliyor (sayfa + GPU aynı anda düşebilir)
  const delay = Math.min(60_000, 1500 * 2 ** (crashReload.count - 1));
  appLog(`çökme #${crashReload.count} (${source}) → ${delay / 1000} sn sonra yeniden yükleniyor`);
  crashReload.timer = setTimeout(() => {
    crashReload.timer = null;
    if (win && !win.isDestroyed()) load();
  }, delay);
}

function load() {
  if (isDev) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

// Oyun içinden PIN onaylı çıkış (preload → window.kioskApp.quit)
ipcMain.handle('kiosk:quit', (e, pin) => {
  if (!appUrlOk(e.senderFrame?.url ?? '')) return false;
  if (!pinAttempt(pin)) return false;
  appLog('PIN onaylı çıkış');
  allowQuit = true;
  writeFlag('kiosk-off.flag'); // izleyici görev görevlinin kapattığı uygulamayı yeniden açmasın
  session.defaultSession.flushStorageData();
  // indirilmiş güncelleme varsa görevli çıkarken sessizce kurulur (uygulama yeniden açılmaz)
  if (updateStatus.state === 'downloaded') installUpdateNow(false);
  else setTimeout(() => app.quit(), 400);
  return true;
});

// Güncelleme köprüsü (yalnızca oyun sayfasından)
const fromApp = (e) => appUrlOk(e.senderFrame?.url ?? '');
ipcMain.handle('get-app-version', (e) => (fromApp(e) ? app.getVersion() : ''));
ipcMain.handle('get-update-status', (e) => (fromApp(e) ? updateStatus : null));
ipcMain.handle('check-for-updates', (e) => {
  if (!fromApp(e)) return false;
  checkForUpdates();
  return true;
});
ipcMain.handle('install-update-now', (e) => (fromApp(e) ? installUpdateNow() : false));

// Windows açılışında otomatik başlatma (Admin → Sistem). Yalnızca kurulu uygulamada; servis testi ve geliştirme
// modunda kayıt defterine dokunulmaz. Güncelleme sonrası yeniden başlatma / elektrik kesintisinde kiosk masaüstünde kalmasın.
ipcMain.handle('set-auto-start', (e, on) => {
  if (!fromApp(e) || !app.isPackaged || selfTestDir) return null;
  const want = on === true;
  if (app.getLoginItemSettings().openAtLogin !== want) {
    app.setLoginItemSettings({ openAtLogin: want });
    appLog(`Windows açılışında başlat: ${want ? 'açık' : 'kapalı'}`);
  }
  setWatchdog(want);
  return want;
});

// Oyun kaydı (log + stok) yazıldıktan hemen sonra localStorage'ı diske yaz: 5 sn'lik periyodik yazımdan önce
// elektrik kesilirse az önce verilen ödül geri alınmış gibi görünmesin
ipcMain.handle('kiosk:flush', (e) => {
  if (!fromApp(e)) return false;
  session.defaultSession.flushStorageData();
  return true;
});

// ─────────────────────────── Oyun günlüğü (plays.jsonl) ───────────────────────────
// Her oyun kaydı ekleme-yalnızca bir dosyaya da yazılır (fsync ile): localStorage bozulursa / silinirse açılışta geri gelir.
const journalFile = () => path.join(app.getPath('userData'), 'plays.jsonl');
const validPlay = (l) => !!l && typeof l === 'object' && typeof l.id === 'string' && l.id.length <= 64 && Number.isFinite(l.ts);
function journalWrite(file, text, flag) {
  const fd = fs.openSync(file, flag);
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
ipcMain.handle('kiosk:journal-append', (e, log) => {
  if (!fromApp(e) || !validPlay(log)) return false;
  const line = JSON.stringify(log);
  if (line.length > 8192) return false;
  try {
    journalWrite(journalFile(), line + '\n', 'a');
    return true;
  } catch (err) {
    appLog(`oyun günlüğü yazılamadı: ${err?.message ?? err}`);
    return false;
  }
});
// eşzamanlı okuma (yalnızca açılışta): bozuk satırlar atlanır, aynı kimlik bir kez
ipcMain.on('kiosk:journal-read', (e) => {
  if (!fromApp(e)) {
    e.returnValue = { exists: false, logs: [] };
    return;
  }
  try {
    const f = journalFile();
    if (!fs.existsSync(f)) {
      e.returnValue = { exists: false, logs: [] };
      return;
    }
    const seen = new Set();
    const logs = [];
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const l = JSON.parse(line);
        if (validPlay(l) && !seen.has(l.id)) {
          seen.add(l.id);
          logs.push(l);
        }
      } catch {
        /* yarım satır (elektrik kesintisi): atla */
      }
    }
    e.returnValue = { exists: true, logs };
  } catch (err) {
    appLog(`oyun günlüğü okunamadı: ${err?.message ?? err}`);
    e.returnValue = { exists: false, logs: [] };
  }
});
// loglar temizlendi / yedek geri yüklendi: mevcut günlük tarihli adla arşivlenir, yenisi verilen kayıtlarla başlar
ipcMain.handle('kiosk:journal-reset', (e, logs) => {
  if (!fromApp(e) || !Array.isArray(logs)) return false;
  try {
    const f = journalFile();
    if (fs.existsSync(f) && fs.statSync(f).size > 0) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.renameSync(f, path.join(app.getPath('userData'), `plays-${stamp}.jsonl`));
    }
    journalWrite(f, logs.filter(validPlay).map((l) => JSON.stringify(l) + '\n').join(''), 'w');
    appLog(`oyun günlüğü yeniden başlatıldı (${logs.length} kayıt)`);
    return true;
  } catch (err) {
    appLog(`oyun günlüğü sıfırlanamadı: ${err?.message ?? err}`);
    return false;
  }
});

// Arayüzden app.log'a kısa satır (örn. WebGL açılamadı, hata ekranı); uzunluk sınırlı
ipcMain.handle('kiosk:log', (e, msg) => {
  if (!fromApp(e)) return false;
  appLog(`arayüz: ${String(msg).replace(/[\r\n]+/g, ' ').slice(0, 300)}`);
  return true;
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

// GPU süreci çökerse sahneyi yeniden kur. Chromium art arda GPU çökmelerinden sonra donanım hızlandırmayı
// süreç ömrü boyunca kapatır (sayfa yenilemek WebGL'i geri getirmez) → 10 dk içinde 3. çökmede uygulama yeniden başlar.
const gpuCrashes = /** @type {number[]} */ ([]);
app.on('child-process-gone', (_e, details) => {
  appLog(`alt süreç bitti: ${details.type} ${details.reason} (${details.exitCode})`);
  if (details.type !== 'GPU') return;
  const now = Date.now();
  gpuCrashes.push(now);
  while (gpuCrashes.length && now - gpuCrashes[0] > 10 * 60_000) gpuCrashes.shift();
  if (gpuCrashes.length >= 3 && app.isPackaged && !selfTestDir) {
    appLog('GPU 10 dk içinde 3 kez çöktü → uygulama yeniden başlatılıyor');
    allowQuit = true;
    session.defaultSession.flushStorageData();
    app.relaunch();
    app.exit(0);
    return;
  }
  scheduleCrashReload('GPU');
});

app.whenReady().then(() => {
  // üretimde menü yok → varsayılan Ctrl+W / Ctrl+R / DevTools kısayolları da yok
  if (!isDev) Menu.setApplicationMenu(null);
  // kamera, mikrofon, bildirim, konum vb. hiçbir izin gerekmiyor → tüm izin istekleri ve denetimleri reddedilir.
  // Tek istisna 'fullscreen': Admin → Sistem → "Tam Ekranı Aç / Kapat" (requestFullscreen) bunu kullanır.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
  // çoklu monitör: ekran eklenir / çıkarılır / çözünürlüğü değişirse kiosk ana monitörde kalır
  screen.on('display-added', () => snapToPrimary('eklendi'));
  screen.on('display-removed', () => snapToPrimary('çıkarıldı'));
  screen.on('display-metrics-changed', (_e, d, changed) => {
    // yalnızca gerçek çözünürlük / konum değişimi (görev çubuğu çalışma alanı değişimleri yok sayılır)
    if (d.id === screen.getPrimaryDisplay().id && changed.includes('bounds')) snapToPrimary('çözünürlük');
  });
  // ekran kararmasın / uykuya geçmesin
  powerSaveBlocker.start('prevent-display-sleep');
  // localStorage'ı düzenli olarak diske yaz (elektrik kesintisinde son oyunlar kaybolmasın)
  setInterval(() => session.defaultSession.flushStorageData(), 5000);
  // açıldı: önceki PIN'li çıkış / güncelleme bayrakları temizlenir; "Windows açılışında başlat" açıksa izleyici görev yenilenir
  if (!selfTestDir) {
    removeFlag('kiosk-off.flag');
    removeFlag('updating.flag');
    if (app.isPackaged && app.getLoginItemSettings().openAtLogin) setWatchdog(true);
  }
  createWindow();
  if (!selfTestDir || process.env.ICLP_UPDATE_URL) setupUpdater();
});

app.on('before-quit', () => {
  appLog(`kapanıyor (allowQuit=${allowQuit})`);
  session.defaultSession.flushStorageData();
});

app.on('window-all-closed', () => {
  appLog('tüm pencereler kapandı');
  app.quit();
});

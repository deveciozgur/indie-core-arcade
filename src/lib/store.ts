import { BRANDING_VERSION, DEFAULT_SETTINGS, MAX_INPUT_OFFSET, STAGE_COUNT } from './defaults';
import { ledgerNow, type ClockTrust } from './clock';
import { csvCell } from './csv';
import { exportLeaderboard, importLeaderboard } from './leaderboard';
import type { PlayLog, Settings, StageConfig } from './types';

const SETTINGS_KEY = 'ic-launchpad-settings-v1';
const LOGS_KEY = 'ic-launchpad-logs-v1';
const MAX_LOGS = 50000;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const PENDING_KEY = 'ic-launchpad-pending-v1';
const BAK = '.bak';
const CREDITS_KEY = 'ic-launchpad-credits';
const CLOCK_TRUST_KEY = 'ic-launchpad-clock-trust';
const MUTED_KEY = 'ic-launchpad-muted';

// ------------------------------------------------------------------ depolama sağlığı
let storageError: string | null = null;
const storageListeners = new Set<() => void>();
export const getStorageError = () => storageError;
export function subscribeStorage(cb: () => void) {
  storageListeners.add(cb);
  return () => {
    storageListeners.delete(cb);
  };
}
function setStorageError(msg: string | null) {
  if (storageError === msg) return;
  storageError = msg;
  for (const l of storageListeners) l();
}

/**
 * Kalıcı kayıt arızası: bir oyunun logu veya stoğu yazılamadı. Sonraki başarılı yazımlar bunu SİLMEZ
 * (limitler ve büyük ödül kilidi loglardan hesaplandığı için sessizce bozulmasın); yalnızca bekleyen kayıt
 * tamamlanınca ya da görevli Admin'den kapatınca temizlenir. Arıza sürerken yeni oyun başlatılmaz.
 */
let storageFault: string | null = null;
export const getStorageFault = () => storageFault;
function setStorageFault(msg: string | null) {
  if (storageFault === msg) return;
  storageFault = msg;
  for (const l of storageListeners) l();
}
/** Ayarlar okunamadı (ana kayıt + .bak bozuk) → varsayılanlar yüklendi. Görevli kapatana kadar Admin'de görünür. */
let settingsNotice: string | null = null;
export const getSettingsNotice = () => settingsNotice;
export function dismissSettingsNotice() {
  settingsNotice = null;
  for (const l of storageListeners) l();
}
const FAULT_MSG = 'OYUN KAYDI YAZILAMADI — depolama dolu. Yeni oyun durduruldu. Admin → Sistem → Yedekle, sonra İstatistik & Log → logları temizleyin.';

/** Bekleyen (yarım kalmış) oyun kaydı var mı? */
export function hasPendingWrite() {
  try {
    return localStorage.getItem(PENDING_KEY) !== null;
  } catch {
    return false;
  }
}

/** Görevli onayı: bekleyen kayıt yoksa (kurtarılacak bir şey kalmadıysa) arıza uyarısı kapatılır */
export function acknowledgeStorageFault() {
  if (hasPendingWrite()) return false;
  setStorageFault(null);
  return true;
}

/**
 * Güvenli yazım: önce mevcut değer ".bak" kopyasına alınır, sonra asıl anahtar yazılır.
 * Loglar için .bak tutulmaz: log dizisi büyüktür ve kopyası kotanın yarısını yerdi; çökme güvenliğini
 * bekleyen kayıt (PENDING_KEY) sağlar. Kota dolarsa yedek kopyalar silinip tekrar denenir; yine olmazsa hata Admin'de gösterilir.
 */
function safeSet(key: string, value: string) {
  try {
    if (key === LOGS_KEY) localStorage.removeItem(LOGS_KEY + BAK); // eski sürümlerden kalan kopya: yer açılsın
    else {
      const prev = localStorage.getItem(key);
      if (prev !== null) localStorage.setItem(key + BAK, prev);
    }
    localStorage.setItem(key, value);
    setStorageError(null);
    return true;
  } catch {
    try {
      localStorage.removeItem(SETTINGS_KEY + BAK);
      localStorage.removeItem(LOGS_KEY + BAK);
      localStorage.setItem(key, value);
      setStorageError('Depolama alanı azaldı: yedek kopyalar silindi. Logları dışa aktarıp temizlemeniz önerilir.');
      return true;
    } catch (e) {
      console.error('Kayıt yazılamadı', key, e);
      setStorageError('DEPOLAMA DOLU — kayıt yazılamadı! Admin → Sistem → Yedekle, ardından logları temizleyin.');
      return false;
    }
  }
}

/** Görevlinin "bilgisayar saati doğru" onayı (clock.ts ClockTrust) */
export function loadClockTrust(): ClockTrust | null {
  try {
    const t = JSON.parse(localStorage.getItem(CLOCK_TRUST_KEY) ?? 'null');
    return t && Number.isFinite(t.until) && Number.isFinite(t.wallAt) ? { until: t.until, wallAt: t.wallAt } : null;
  } catch {
    return null;
  }
}
export function saveClockTrust(t: ClockTrust) {
  try {
    localStorage.setItem(CLOCK_TRUST_KEY, JSON.stringify(t));
  } catch {
    /* bu oturumda yine geçerli; yeniden açılışta uyarı tekrar görünür */
  }
}

/** Ana kayıt bozuksa son sağlam ".bak" kopyasından oku */
function safeGetJSON<T>(key: string): T | null {
  for (const k of [key, key + BAK]) {
    try {
      const raw = localStorage.getItem(k);
      if (raw === null) continue;
      return JSON.parse(raw) as T;
    } catch {
      console.warn('Bozuk kayıt atlandı:', k);
    }
  }
  return null;
}

/**
 * Kayıtlı / yedekten gelen değerleri varsayılanların türüne göre süzer: türü tutmayan, sonlu olmayan sayı veya
 * bilinmeyen seçenek varsayılana döner; sayılar güvenli aralığa sıkıştırılır. Elle düzenlenmiş / bozuk bir yedek
 * oyunu kilitleyemesin (örn. stock: "abc", toleranceMs: -5, winChance: 500, ruleMode: "x").
 */
type Rules<T> = { [K in keyof T]?: [min: number, max: number, int?: boolean] | { oneOf: readonly unknown[] } };
const SETTINGS_RULES: Rules<Settings> = {
  ruleMode: { oneOf: ['safe', 'risk'] },
  outOfStock: { oneOf: ['block', 'fallback', 'backup'] },
  stampMode: { oneOf: ['off', 'select', 'staff'] },
  championFrom: { oneOf: [0, 7, 8] },
  graphicsMode: { oneOf: ['cinematic', 'standard'] },
  bigCooldownMin: [0, 24 * 60],
  turboBonusPct: [0, 300],
  decisionMs: [1000, 30_000],
  resultTimeoutSec: [2, 600],
  volume: [0, 1],
  graceMs: [0, 200],
  inputOffsetMs: [0, MAX_INPUT_OFFSET],
};
const STAGE_RULES: Rules<StageConfig> = {
  stock: [0, 1_000_000, true],
  speedMs: [200, 20_000],
  toleranceMs: [1, 2000],
  winChance: [0, 100],
  maxPerDay: [0, 1_000_000, true],
  maxPerHour: [0, 1_000_000, true],
};

function sanitize<T extends object>(value: unknown, def: T, rules: Rules<T>): T {
  const out = { ...def };
  if (!value || typeof value !== 'object') return out;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k as keyof T;
    const d = def[key];
    const rule = rules[key];
    if (rule && 'oneOf' in rule) {
      if (rule.oneOf.includes(v)) out[key] = v as T[keyof T];
      continue;
    }
    if (d === undefined) {
      // varsayılanı olmayan isteğe bağlı alanlar (örn. image, brandingV): yalnızca metin / sayı kabul edilir
      if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) out[key] = v as T[keyof T];
      continue;
    }
    if (typeof v !== typeof d) continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      let n = v;
      if (rule) {
        const [min, max, int] = rule as [number, number, boolean?];
        n = Math.min(max, Math.max(min, int ? Math.round(n) : n));
      }
      out[key] = n as T[keyof T];
    } else if (typeof v === 'string' || typeof v === 'boolean') out[key] = v as T[keyof T];
  }
  return out;
}

function mergeSettings(parsed: Partial<Settings>, opts: { keepBranding?: boolean } = {}): Settings {
  const base = clone(DEFAULT_SETTINGS);
  const { stages: _s, backupPrize: _b, ...flat } = (parsed && typeof parsed === 'object' ? parsed : {}) as Partial<Settings>;
  const merged: Settings = { ...sanitize(flat, base, SETTINGS_RULES), stages: [], backupPrize: base.backupPrize };
  const stages: StageConfig[] = [];
  for (let i = 0; i < STAGE_COUNT; i++) {
    stages.push(sanitize(Array.isArray(parsed?.stages) ? parsed.stages[i] : undefined, DEFAULT_SETTINGS.stages[i], STAGE_RULES));
  }
  merged.stages = stages;
  merged.backupPrize = sanitize(parsed?.backupPrize, DEFAULT_SETTINGS.backupPrize, { stock: [0, 1_000_000, true] });
  // PIN ayarlarda tutulmaz (yalnızca kodda SHA-256 özeti var): eski kayıtlardan / yedekten gelen PIN alanı atılır
  delete (merged as Settings & { pin?: unknown }).pin;
  // eski sürümden kalan rozet metinleri (örn. "INDIE CORE LAUNCHPAD" / "FUAYE ÖDÜL ROKETİ" / indiecore.gg) → yeni varsayılanlar.
  // Yalnızca bir kez; sonrasında Admin'den yapılan değişiklikler korunur.
  // yedekten geri yüklemede etkinliğin kendi başlık/alan adı korunur (yalnızca sürüm etiketi güncellenir)
  if (opts.keepBranding) merged.brandingV = BRANDING_VERSION;
  else if ((parsed.brandingV ?? 1) < BRANDING_VERSION) {
    merged.title = DEFAULT_SETTINGS.title;
    merged.subtitle = DEFAULT_SETTINGS.subtitle;
    merged.domain = DEFAULT_SETTINGS.domain;
    merged.tagline = DEFAULT_SETTINGS.tagline;
    merged.brandingV = BRANDING_VERSION;
  }
  return merged;
}

export function loadSettings(): Settings {
  const parsed = safeGetJSON<Partial<Settings>>(SETTINGS_KEY);
  if (!parsed) {
    // kayıt var ama okunamadı (ana kayıt ve .bak bozuk): varsayılan stoklar yüklenir → görevli kontrol etmeli
    let present = false;
    try {
      present = localStorage.getItem(SETTINGS_KEY) !== null || localStorage.getItem(SETTINGS_KEY + BAK) !== null;
    } catch {
      /* yoksay */
    }
    if (present) {
      settingsNotice = 'AYARLAR OKUNAMADI — kayıt bozuktu, fabrika ayarları (varsayılan stoklar) yüklendi. Stokları kontrol edin veya Sistem → Yedekten Geri Yükle.';
      console.error(settingsNotice);
      for (const l of storageListeners) l();
    }
    return clone(DEFAULT_SETTINGS);
  }
  const s = mergeSettings(parsed);
  // eski PIN kayıtlıysa düzeltilmiş ayarları hemen kalıcı yaz (senkronizasyon)
  if ('pin' in parsed || parsed.brandingV !== s.brandingV) saveSettings(s);
  return s;
}

export function saveSettings(s: Settings) {
  const ok = safeSet(SETTINGS_KEY, JSON.stringify(s));
  // yarım kalan oyun kaydındaki ayar kopyası artık eski: sonradan kurtarma güncel ayarları (örn. görevlinin
  // stok düzeltmesini) ezmesin. Ekrandaki ayarlar o oyunun stok düşüşünü zaten içerir.
  if (ok) dropPendingSettings();
  return ok;
}

function dropPendingSettings() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const p = JSON.parse(raw) as PendingWrite;
    if (!p?.settings) return;
    if (p.log) writePending({ log: p.log, settings: null });
    else {
      localStorage.removeItem(PENDING_KEY);
      setStorageFault(null); // eksik kalan tek parça buydu: kayıt artık tutarlı
    }
  } catch {
    /* yoksay */
  }
}

export function resetSettings(): Settings {
  const s = clone(DEFAULT_SETTINGS);
  saveSettings(s);
  return s;
}

export function loadLogs(): PlayLog[] {
  const l = safeGetJSON<PlayLog[]>(LOGS_KEY);
  return Array.isArray(l) ? l : [];
}

/** Logu ekler; başarılıysa (ya da log zaten kayıtlıysa) true */
export function appendLog(log: PlayLog) {
  const logs = loadLogs();
  if (logs.some((l) => l.id === log.id)) return true; // tekrar yazım güvenli (idempotent)
  logs.push(log);
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
  return safeSet(LOGS_KEY, JSON.stringify(logs));
}

interface PendingWrite {
  log?: PlayLog | null;
  settings?: Settings | null;
}

function writePending(p: PendingWrite) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

/**
 * Oyun sonucunu çökme-güvenli kaydet: önce tek bir "bekleyen işlem" kaydı yazılır,
 * sonra log + ayarlar (stok) yazılır; bekleyen kayıt YALNIZCA ikisi de yazıldıysa silinir.
 * Biri yazılamazsa (depolama dolu) bekleyen kayıtta yalnızca eksik kalan parça bırakılır, kalıcı arıza
 * işaretlenir ve false döner. Elektrik kesilirse / yer açılınca recoverPendingWrite() işlemi tamamlar.
 */
// ------------------------------------------------------------------ oyun günlüğü (masaüstü)
/**
 * Masaüstü uygulamasında her oyun kaydı ana süreçteki ekleme-yalnızca dosyaya (plays.jsonl) da yazılır.
 * localStorage'daki log dizisi bozulur / silinirse açılışta buradan geri yüklenir (loglar için .bak tutulmaz).
 * Tarayıcıda (Chrome kiosk) yoktur.
 */
export interface Journal {
  append: (log: PlayLog) => void;
  reset: (logs: PlayLog[]) => void;
}
let journal: Journal | null = null;
export function setJournal(j: Journal | null) {
  journal = j;
}
const validLog = (l: unknown): l is PlayLog =>
  !!l && typeof l === 'object' && typeof (l as PlayLog).id === 'string' && typeof (l as PlayLog).ts === 'number' && Number.isFinite((l as PlayLog).ts);

/** Açılışta: günlükte olup localStorage'da olmayan kayıtları geri koyar; eklenen kayıt sayısını döndürür */
export function mergeJournal(entries: unknown[]): number {
  const logs = loadLogs();
  const have = new Set(logs.map((l) => l.id));
  const missing = entries.filter(validLog).filter((l) => !have.has(l.id) && (have.add(l.id), true));
  if (!missing.length) return 0;
  const merged = [...logs, ...missing].sort((a, b) => a.ts - b.ts).slice(-MAX_LOGS);
  return safeSet(LOGS_KEY, JSON.stringify(merged)) ? missing.length : 0;
}

export function commitGame(log: PlayLog, settings: Settings) {
  // önce dayanıklı günlük (localStorage dolu olsa da kayıt kalır)
  journal?.append(log);
  writePending({ log, settings }); // yazılamasa da asıl yazımı dene
  const logOk = appendLog(log);
  const settingsOk = saveSettings(settings);
  if (logOk && settingsOk) {
    try {
      localStorage.removeItem(PENDING_KEY);
    } catch {
      /* yoksay */
    }
    return true;
  }
  // yazılan parça bekleyen kayıttan çıkarılır: sonradan kurtarma, görevlinin o arada yaptığı stok
  // değişikliklerini eski bir ayar kopyasıyla ezmesin (kayıt küçüldüğü için bu yazım kotaya takılmaz)
  writePending({ log: logOk ? null : log, settings: settingsOk ? null : settings });
  console.error('Oyun kaydı eksik yazıldı', { id: log.id, logOk, settingsOk });
  setStorageFault(FAULT_MSG);
  return false;
}

/**
 * Bekleyen oyun kaydını tamamla (açılışta, loglar temizlenince ya da Admin'den "Tekrar Dene").
 * Tamamlanırsa kalıcı arıza temizlenir; yine yazılamazsa arıza sürer.
 */
export function recoverPendingWrite() {
  let p: PendingWrite;
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return false;
    p = JSON.parse(raw) as PendingWrite;
  } catch (e) {
    console.error('Bekleyen kayıt okunamadı', e);
    return false;
  }
  const log = p && typeof p === 'object' ? p.log : null;
  const settings = p && typeof p === 'object' ? p.settings : null;
  const logOk = log ? appendLog(log) : true;
  const settingsOk = settings ? saveSettings(mergeSettings(settings)) : true;
  if (!logOk || !settingsOk) {
    writePending({ log: logOk ? null : log, settings: settingsOk ? null : settings });
    setStorageFault(FAULT_MSG);
    return false;
  }
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* yoksay */
  }
  setStorageFault(null);
  console.info('Yarım kalan kayıt tamamlandı:', log?.id);
  return true;
}

/** Kiosk verilerinin kapladığı alan (karakter) */
export function storageUsage() {
  let chars = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith('ic-launchpad')) chars += k.length + (localStorage.getItem(k)?.length ?? 0);
  }
  return chars;
}

// ------------------------------------------------------------------ tam yedek / geri yükleme
export interface FullBackup {
  app: 'indie-core-launchpad';
  version: 1;
  exportedAt: string;
  settings: Settings;
  logs: PlayLog[];
  credits: number;
  muted: boolean;
  /** Günün Pilotları tablosu (eski yedeklerde yok) */
  leaderboard?: unknown;
}

/** Tüm ayarlar (PIN dahil), stoklar, loglar, hak sayısı → JSON dosyası */
export function downloadFullBackup() {
  const data: FullBackup = {
    app: 'indie-core-launchpad',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    logs: loadLogs(),
    credits: Number(localStorage.getItem(CREDITS_KEY)) || 0,
    muted: localStorage.getItem(MUTED_KEY) === '1',
    leaderboard: exportLeaderboard(),
  };
  download(`launchpad-YEDEK-${stamp()}.json`, JSON.stringify(data), 'application/json');
}

/** Yedek dosyasını doğrula; hatalıysa açıklayıcı mesaj fırlatır */
export function parseFullBackup(text: string): FullBackup {
  let d: Partial<FullBackup>;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Dosya okunamadı (geçerli bir JSON değil).');
  }
  if (d.app !== 'indie-core-launchpad' || !d.settings || typeof d.settings !== 'object' || !Array.isArray(d.settings.stages) || !Array.isArray(d.logs)) {
    throw new Error('Bu bir Indie Core Launchpad yedek dosyası değil.');
  }
  if (!d.settings.stages.every((st) => st && typeof st === 'object')) throw new Error('Yedek dosyası bozuk (durak ayarları okunamadı).');
  // bozuk / yarım log satırları atlanır (istatistik ve limit hesapları çökmesin)
  d.logs = d.logs.filter((l) => !!l && typeof l === 'object' && typeof l.id === 'string' && typeof l.ts === 'number' && Number.isFinite(l.ts));
  return d as FullBackup;
}

/**
 * Yedeği bu bilgisayara yaz (mevcut veriler değişir; çağıran onay almalı; başarılı olunca sayfa yeniden yüklenmeli).
 * Ya tamamı yazılır ya hiçbiri: önce loglar, sonra ayarlar; ayarlar yazılamazsa eski loglar geri konur ve hata fırlatılır.
 * Bekleyen oyun kaydı ve kayıt arızası ancak ikisi de yazıldıktan sonra temizlenir (başarısız denemede kayıt kaybolmasın).
 */
export function restoreFullBackup(b: FullBackup) {
  const FAIL = 'Yedek yazılamadı: depolama dolu. Önce logları temizleyip tekrar deneyin.';
  const s = mergeSettings(b.settings, { keepBranding: true });
  let prevLogs: string | null = null;
  try {
    prevLogs = localStorage.getItem(LOGS_KEY);
  } catch {
    /* yoksay */
  }
  if (!safeSet(LOGS_KEY, JSON.stringify(b.logs.slice(-MAX_LOGS)))) throw new Error(FAIL);
  if (!safeSet(SETTINGS_KEY, JSON.stringify(s))) {
    try {
      if (prevLogs !== null) localStorage.setItem(LOGS_KEY, prevLogs);
      else localStorage.removeItem(LOGS_KEY);
    } catch {
      /* eski loglar da yazılamadı: arıza bandı sürer, görevli logları dışa aktarıp temizler */
    }
    throw new Error(FAIL);
  }
  // yedekten önceki yarım oyun kaydı, geri yüklenen ayarları eski bir kopyayla ezmesin
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* yoksay */
  }
  setStorageFault(null);
  journal?.reset(b.logs.slice(-MAX_LOGS));
  try {
    localStorage.setItem(CREDITS_KEY, String(Math.max(0, Number(b.credits) || 0)));
    localStorage.setItem(MUTED_KEY, b.muted ? '1' : '0');
  } catch {
    /* hak sayısı / ses tercihi kritik değil */
  }
  if (b.leaderboard) importLeaderboard(b.leaderboard);
}

export function clearLogs() {
  const ok = safeSet(LOGS_KEY, '[]');
  if (ok) journal?.reset([]); // temizlenen loglar açılışta günlükten geri gelmesin (eski günlük arşivlenir)
  // yer açıldı: depolama dolduğu için yarım kalan oyun kaydı varsa şimdi tamamlanır
  if (ok) recoverPendingWrite();
  return ok;
}

/**
 * Verilen durak için `since` anından bu yana kazanılan ödül sayısı.
 * Tüm loglar taranır (sıralı oldukları varsayılmaz: yedekten gelen / saat değişikliğinden kalan kayıtlar
 * sırasız olabilir; erken çıkış eskiden kazanımları eksik saydırıyordu). 50 bin log için birkaç ms.
 */
export function winsSince(logs: PlayLog[], stageNo: number, since: number) {
  let n = 0;
  for (let i = 0; i < logs.length; i++) {
    const l = logs[i];
    if (l.prizeStage === stageNo && l.ts >= since) n++;
  }
  return n;
}

/** Ödül defteri saatine göre bugünün başlangıcı (yerel gece yarısı) */
export function startOfToday(now = ledgerNow()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Büyük ödül zaman kilidi (Durak 7 ve 8): son kazanımdan beri kalan süre (ms), kilit yoksa 0 */
export function cooldownLeftMs(settings: Settings, logs: PlayLog[], stageNo: number, now = ledgerNow()) {
  const min = settings.bigCooldownMin ?? 0;
  if (min <= 0 || stageNo < 7) return 0;
  let last = -Infinity;
  for (let i = 0; i < logs.length; i++) {
    const l = logs[i];
    if (l.prizeStage === stageNo && l.ts > last) last = l.ts;
  }
  if (last === -Infinity) return 0;
  // gelecekte görünen kazanım (saat geri alınmış): geçen süre 0 sayılır, kilit en fazla `min` dakika sürer
  const elapsed = Math.max(0, now - last);
  return Math.max(0, min * 60_000 - elapsed);
}

/** Ödül şu an verilebilir mi? (stok + günlük/saatlik limit + büyük ödül zaman kilidi) */
export function isPrizeAvailable(settings: Settings, logs: PlayLog[], stageNo: number, now = ledgerNow()) {
  const st = settings.stages[stageNo - 1];
  if (!st || st.stock <= 0) return false;
  if (cooldownLeftMs(settings, logs, stageNo, now) > 0) return false;
  if (st.maxPerDay > 0 && winsSince(logs, stageNo, startOfToday(now)) >= st.maxPerDay) return false;
  if (st.maxPerHour > 0 && winsSince(logs, stageNo, now - 3600_000) >= st.maxPerHour) return false;
  return true;
}

/** Kayıtlı en yeni log zamanı (ödül defteri saatini açılışta başlatmak için); log yoksa 0 */
export function latestLogTs(logs: PlayLog[] = loadLogs()) {
  let max = 0;
  for (const l of logs) if (l.ts > max) max = l.ts;
  return max;
}

export interface ResolvedPrize {
  /** verilen durak ödülü (1-8) ya da null */
  stage: number | null;
  /** yedek / sürpriz havuzdan mı */
  backup: boolean;
}

/**
 * Ödülü çözümle (kademeli yedek mantığı):
 *  - ödül verilebiliyorsa → o durak
 *  - fallback → stokta olan en yakın alt durak
 *  - backup   → yedek/sürpriz havuz (stok varsa), yoksa en yakın alt durak
 *  - block    → yok (durak zaten geçilemez durumdaydı)
 */
/**
 * `earned`: oyuncu durağı oyunda gerçekten geçti. "block" modunda kapalı durağın penceresi oyun başında zaten
 * kapanır; buna rağmen geçildiyse stok/limit oyun sırasında değişmiştir (örn. görevli stoku 0 yaptı) → oyuncu eli boş
 * kalmasın, alttaki stoklu ödül verilir.
 */
export function resolvePrize(settings: Settings, logs: PlayLog[], stageNo: number, earned = false): ResolvedPrize {
  if (stageNo < 1) return { stage: null, backup: false };
  if (isPrizeAvailable(settings, logs, stageNo)) return { stage: stageNo, backup: false };
  const lower = () => {
    for (let s = stageNo - 1; s >= 1; s--) if (isPrizeAvailable(settings, logs, s)) return s;
    return null;
  };
  if (settings.outOfStock === 'fallback') return { stage: lower(), backup: false };
  if (settings.outOfStock === 'backup') {
    if ((settings.backupPrize?.stock ?? 0) > 0) return { stage: null, backup: true };
    return { stage: lower(), backup: false };
  }
  return earned ? { stage: lower(), backup: false } : { stage: null, backup: false };
}

export function exportJSON(logs: PlayLog[], settings: Settings) {
  const data = { exportedAt: new Date().toISOString(), settings, logs };
  download(`launchpad-${stamp()}.json`, JSON.stringify(data, null, 2), 'application/json');
}

export function exportCSV(logs: PlayLog[]) {
  const head = ['id', 'tarih', 'oyuncu', 'stamp', 'gecilen_durak', 'yandigi_durak', 'odulu_aldi', 'zirve', 'odul_durak', 'odul', 'mod', 'turbo', 'yedek_odul', 'puan'];
  const esc = (v: unknown) => csvCell(v, ',');
  const rows = logs.map((l) =>
    [l.id, new Date(l.ts).toLocaleString('tr-TR'), l.player, l.stamps, l.passed, l.failedAt ?? '', l.cashedOut ? 'evet' : 'hayir', l.summit ? 'evet' : 'hayir', l.prizeStage ?? '', l.prizeName ?? '', l.mode === 'safe' ? 'A-Guvenli' : 'B-Risk', l.turbo ? 'evet' : 'hayir', l.backup ? 'evet' : 'hayir', l.score ?? '']
      .map(esc)
      .join(','),
  );
  // BOM: Excel Türkçe karakterleri doğru okusun
  download(`launchpad-${stamp()}.csv`, '﻿' + [head.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}

export function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

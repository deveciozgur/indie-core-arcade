/**
 * PIN deneme sınırı (kaba kuvvet koruması).
 *
 * 4 haneli PIN'de yalnızca 10.000 olasılık vardır; kiosk klavyesine takılan bir tuş enjektörü hepsini dakikalar içinde
 * deneyebilir. İlk FREE_ATTEMPTS hatalı deneme serbesttir; sonrasında her hatalı denemede bekleme süresi ikiye katlanır
 * (30 sn → 60 sn → … en fazla 5 dk). RESET_AFTER_MS boyunca hatalı deneme olmazsa sayaç sıfırlanır.
 *
 * Durum localStorage'da tutulur: sayfa yeniden yüklense (ErrorBoundary / WebGL kurtarma) bile kilit sürer.
 * Ayrıca bellekte de tutulur: depolama doluyken (yazım başarısız) sayaç yine artar, kilit bu oturumda sürer.
 * Aynı kural Electron ana sürecinde (electron/main.cjs) ve Chrome-kiosk çıkış uç noktasında (kiosk-exit-plugin.ts) de uygulanır.
 */

export const FREE_ATTEMPTS = 5;
export const BASE_LOCK_MS = 30_000;
export const MAX_LOCK_MS = 5 * 60_000;
export const RESET_AFTER_MS = 15 * 60_000;

const KEY = 'ic-launchpad-pin-guard';

interface GuardState {
  fails: number;
  lastFail: number;
  lockUntil: number;
}

const EMPTY: GuardState = { fails: 0, lastFail: 0, lockUntil: 0 };
/** bellekteki kopya (depolama yazılamazsa da sınır geçerli kalsın) */
let mem: GuardState = { ...EMPTY };

/** `fails` ardışık hatalı denemeden sonraki bekleme süresi (ms) */
export function lockMsFor(fails: number) {
  if (fails < FREE_ATTEMPTS) return 0;
  return Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (fails - FREE_ATTEMPTS));
}

function read(now: number): GuardState {
  const stored = readStored(now);
  const m = normalize(mem, now);
  // ikisinden daha sıkı olanı (depolama silinse / yazılamasa da kilit atlatılamaz)
  return m.fails > stored.fails || m.lockUntil > stored.lockUntil ? m : stored;
}

function normalize(s: GuardState, now: number): GuardState {
  // saat geri alınmışsa (lastFail gelecekte) kilit en fazla MAX_LOCK_MS sürsün
  const lockUntil = Math.min(s.lockUntil, now + MAX_LOCK_MS);
  if (now - s.lastFail > RESET_AFTER_MS && lockUntil <= now) return { ...EMPTY };
  return { ...s, lockUntil };
}

function readStored(now: number): GuardState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as GuardState;
      if (Number.isFinite(s.fails) && Number.isFinite(s.lastFail) && Number.isFinite(s.lockUntil)) {
        return normalize(s, now);
      }
    }
  } catch {
    /* bozuk kayıt: sıfırdan başla */
  }
  return { ...EMPTY };
}

function write(s: GuardState) {
  mem = { ...s };
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* depolama dolu: kilit yalnızca bu oturumda geçerli olamaz; PIN yine de doğrulanır */
  }
}

/** Kalan bekleme süresi (ms); kilit yoksa 0 */
export function pinLockLeftMs(now = Date.now()) {
  return Math.max(0, read(now).lockUntil - now);
}

/** Hatalı denemeyi kaydet; başlayan bekleme süresini (ms) döndürür */
export function registerPinFailure(now = Date.now()) {
  const s = read(now);
  const fails = s.fails + 1;
  const lock = lockMsFor(fails);
  write({ fails, lastFail: now, lockUntil: lock ? now + lock : 0 });
  return lock;
}

/** Doğru PIN: sayaç sıfırlanır */
export function registerPinSuccess() {
  mem = { ...EMPTY };
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* yoksay */
  }
}

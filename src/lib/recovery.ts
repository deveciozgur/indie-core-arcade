import { desktop } from './desktop';

/**
 * Kiosk kendini toparlama yardımcıları:
 *  - WebGL2 yoksa 3D sahne hiç kurulmaz (oyun HUD ile oynanabilir kalır), sonsuz "Roket bakımda" döngüsü olmaz
 *  - hata / WebGL kaybı sonrası yeniden yükleme artan beklemeyle yapılır (3 → 6 → 12 … en fazla 60 sn)
 */

let webgl: boolean | null = null;

/** Bu bilgisayarda WebGL2 bağlamı açılabiliyor mu (bir kez denenir, sonuç saklanır) */
export function webglAvailable() {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    webgl = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  if (!webgl) logToApp('WebGL2 açılamadı: 3D sahne kapalı, oyun 3D olmadan sürüyor');
  return webgl;
}

/** Masaüstü uygulamasında app.log'a, tarayıcıda konsola yaz */
export function logToApp(msg: string) {
  console.warn(msg);
  if (desktop) void desktop.log(msg).catch(() => {});
}

const KEY = 'ic-launchpad-reloads';
const BASE_MS = 3000;
const MAX_MS = 60_000;
/** bu süre boyunca yeniden yükleme olmazsa bekleme başa döner */
const RESET_MS = 120_000;

/** Sıradaki yeniden yüklemenin beklemesi (ms); her çağrı sayacı bir artırır */
export function nextReloadDelay(now = Date.now(), store: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  let n = 0;
  try {
    const prev = JSON.parse(store.getItem(KEY) ?? 'null') as { n: number; at: number } | null;
    if (prev && now - prev.at < RESET_MS) n = prev.n + 1;
  } catch {
    /* bozuk sayaç: baştan */
  }
  try {
    store.setItem(KEY, JSON.stringify({ n, at: now }));
  } catch {
    /* yoksay */
  }
  return Math.min(MAX_MS, BASE_MS * 2 ** Math.min(n, 10));
}

/** Artan beklemeyle sayfayı yeniden yükle; bekleme süresi ve iptal için zamanlayıcı döner */
export function scheduleReload(reason: string) {
  const delay = nextReloadDelay();
  logToApp(`${reason} → ${Math.round(delay / 1000)} sn sonra yeniden yükleniyor`);
  const timer = window.setTimeout(() => location.reload(), delay);
  return { delay, timer };
}

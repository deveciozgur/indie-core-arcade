/**
 * Grafik kalitesi: Admin → Genel → "Grafik Modu" + Auto-FPS Guard.
 *
 * - Sinematik (Ultra): alan derinliği (DOF), irtifaya göre yeniden üretilen dinamik yansıma ortamı,
 *   1.5 piksel yoğunluğu, tam kalite bloom.
 * - Standart (60 FPS): ağır geçişler kapalı (DOF yok, yansıma ortamı donar, 1.0 piksel yoğunluğu, hafif bloom).
 * - Auto-FPS Guard: Sinematik moddayken ardışık 2 sn boyunca kare hızı eşiğin altında kalırsa bu oturum için
 *   otomatik olarak Standart'a geçer (ayar değişmez; Admin'de "yeniden dene" ile sıfırlanır).
 *   Eşik = min(60, ölçülen en iyi kare hızının %93'ü) → 60 Hz ekranda ~56; 50 Hz TV'lerde gereksiz düşüş olmaz.
 */
import { useSyncExternalStore } from 'react';
import { telemetry } from '../game/engine';

export type GraphicsMode = 'cinematic' | 'standard';

type Listener = () => void;
const listeners = new Set<Listener>();

export const quality = {
  /** ayardaki mod */
  mode: 'cinematic' as GraphicsMode,
  /** FPS koruması devreye girdi mi (bu oturum) */
  tripped: false,
  /** son ölçülen kare hızı (0.5 sn pencere) */
  fps: 0,
  /** ölçülen ekran yenileme hızı (en yüksek kararlı pencere; 0 = henüz ölçülmedi) */
  refresh: 0,
  /** etkin kalite: sinematik mi */
  get cinematic() {
    return this.mode === 'cinematic' && !this.tripped;
  },
};

const notify = () => {
  for (const l of listeners) l();
};

export function subscribeQuality(cb: Listener) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setGraphicsMode(m: GraphicsMode) {
  if (quality.mode === m) return;
  quality.mode = m;
  quality.tripped = false;
  notify();
}

/** Admin: korumayı sıfırla ve sinematiği yeniden dene */
export function resetGuard() {
  if (!quality.tripped) return;
  quality.tripped = false;
  notify();
}

// ------------------------------------------------------------------ Auto-FPS Guard
const WINDOW = 0.5; // sn
const LOW_FOR = 2.0; // sn
let acc = 0;
let frames = 0;
let lowFor = 0;
let warmup = 3; // açılış / mod değişimi sonrası ilk saniyeler sayılmaz (shader derleme vb.)
// yönetici paneli / PIN / ESC menüsü açıkken ölçülmez: tam ekran bulanık arka plan katmanları kare hızını
// düşürür ama bu sahnenin yavaşlığı değildir (yanlışlıkla Standart'a düşülmesin)
let suspended = false;
// eşik aşıldı ama bir uçuş sürüyor: grafik hattı (composer, DPR, yansıma) yaklaşmanın ortasında yeniden kurulursa
// roket tam hedef çizgisine gelirken takılır → geçiş uçuş bitince yapılır
let pendingTrip: string | null = null;

/** App: üst katman (yönetici paneli, PIN, ESC menüsü) açık mı */
export function setGuardSuspended(s: boolean) {
  if (suspended === s) return;
  suspended = s;
  lowFor = 0;
  acc = 0;
  frames = 0;
  if (!s) warmup = Math.max(warmup, 1); // kapanınca kısa bir ısınma
}

/** Her karede çağrılır (gerçek dt, sn). Duraklatma menüsünde kare döngüsü durduğu için çağrılmaz. */
export function guardTick(dt: number) {
  if (pendingTrip !== null) {
    if (telemetry.active) return;
    quality.tripped = true;
    console.warn(pendingTrip);
    pendingTrip = null;
    notify();
    return;
  }
  // sekme arka planda / uzun takılma: ölçüme katma
  if (dt > 0.25) {
    acc = 0;
    frames = 0;
    return;
  }
  acc += dt;
  frames++;
  if (acc < WINDOW) return;
  const fps = frames / acc;
  acc = 0;
  frames = 0;
  quality.fps = fps; // Admin'deki canlı göstergeye her zaman yazılır
  // üst katman açıkken karar verilmez (yenileme hızı da ölçülmez)
  if (suspended) {
    lowFor = 0;
    return;
  }
  // ekran yenileme hızı: görülen en yüksek kararlı pencere (yavaşça unutulur). Varsayım yok → 50 Hz TV'de
  // eşik ~46 FPS olur, gereksiz düşüş yapılmaz. Isınma sırasında da ölçülür (yalnızca karar ertelenir).
  quality.refresh = Math.max(fps, quality.refresh * 0.995);
  if (warmup > 0) {
    warmup -= WINDOW;
    return;
  }
  const threshold = Math.min(60, quality.refresh * 0.93);
  if (quality.mode !== 'cinematic' || quality.tripped) {
    lowFor = 0;
    return;
  }
  lowFor = fps < threshold ? lowFor + WINDOW : 0;
  if (lowFor >= LOW_FOR) {
    lowFor = 0;
    pendingTrip = `[Grafik] FPS koruması: ${fps.toFixed(0)} FPS < ${threshold.toFixed(0)} (2 sn) → Standart moda geçildi`;
  }
}

/** React: etkin kalite sinematik mi (mod değişince / koruma devreye girince yeniden çizer) */
export const useCinematic = () => useSyncExternalStore(subscribeQuality, () => quality.cinematic);

/** mod değişince ilk saniyeleri ölçme (yeni geçişlerin derlenmesi) */
subscribeQuality(() => {
  warmup = 2;
  lowFor = 0;
});

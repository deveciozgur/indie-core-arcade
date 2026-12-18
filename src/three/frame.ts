import * as THREE from 'three';
import type { EngineView } from '../game/engine';

/** Dünya ölçeği: oyun mantığı px → 3D birim */
export const U = 1 / 100;

/** Kare başına senkronlanan sahne durumu (FrameSync doldurur, tüm 3D bileşenler okur) */
export const frame = {
  v: null as EngineView | null,
  /** roket burnunun 3D y konumu */
  rocketY: 0,
  /** roketin yatay konumu: uçuşta 0; zirvede ödülün çevresinde tur atarken değişir (yalnızca görsel) */
  rocketX: 0,
  rocketZ: 0,
  /** saniye */
  time: 0,
  /**
   * Shader'lara verilen zaman: frame.time, 2π·1000 sn (~1,75 saat) periyotla sarılır. Kiosk tüm gün açık kalır;
   * GPU float32'de büyüyen zaman hassasiyet kaybeder (10 saatte ~4 ms adımlar → parıltılar kademeli oynar).
   * Tam sayı frekanslı dalgalar sarılmada kesintisiz kalır.
   */
  shaderTime: 0,
  dt: 0,
  /** roket dikey hızı (birim/sn, yumuşatılmış) */
  speed: 0,
  /** kamera sarsıntısı genliği */
  shake: 0,
  /** son vuruş zamanı (frame.time) – varil tonosu */
  rollAt: -10,
  /** son yanma zamanı */
  failAt: -10,
  /** kalkış zamanı (kenetleme kolları açılır) */
  launchAt: -10,
  /** zafer sahnesi: zirve anındaki 3D y (null = yok) ve başlangıç zamanı */
  victoryY: null as number | null,
  victoryAt: -10,
  /** ışıkların odaklandığı y (roket ya da zafer sahnesi) */
  focusY: 0,
  /** nozülün gerçek dünya konumu (Rocket yazar; egzoz + iz okur) */
  nozzle: new THREE.Vector3(0, -1.66, 0),
  /** son vuruştan beri "warp" yoğunluğu 0..1 (hız çizgileri) */
  warp: 0,
  /** hız çizgilerinin rengi: son isabetin kalitesi (MÜKEMMEL altın/camgöbeği · harika yeşil · kıl payı turuncu) */
  warpTint: new THREE.Color(0.5, 1.5, 1.8),
  /** hit-stop: bu zamana kadar hareket donar (yalnız parlama + halka dalgası çalışır) */
  hitStopUntil: -10,
  frozen: false,
  /** donmadan çıkıldığı kare (roket "fırlama" darbesi için) */
  releasedAt: -10,
  /** fizik/hareket için kullanılacak dt (donmada 0) */
  mdt: 0,
};

/**
 * Kaç ekran yenilemesinde bir kare üretilir: 60 FPS'in ALTINA İNMEYEN en büyük tam bölen
 * (60 → 1, 100 → 1, 120 → 2, 144 → 2 (72 FPS), 165 → 2 (82,5 FPS), 240 → 4). Eşik 59: 119,88 / 59,94 Hz gibi
 * ekranlar ve ölçüm oynaması için pay.
 */
export function framesPerDraw(refreshHz: number) {
  if (!(refreshHz > 0) || !Number.isFinite(refreshHz)) return 1;
  return Math.max(1, Math.floor(refreshHz / 59));
}

/** Hit-stop süresi (sn): PERFECT vuruşta 40 ms dramatik duraksama, diğerlerinde 35 ms. Yalnızca görsel; motor zamanlamasını etkilemez. */
export const hitStopFor = (grade: string) => (grade === 'perfect' ? 0.04 : 0.035);

export const PALETTE = {
  white: '#ffffff',
  coral: '#ff4757',
  flame: '#ffa502',
  gold: '#ffd32a',
  lime: '#2ed573',
  teal: '#00d2d3',
  violet: '#6c5ce7',
  titanium: '#5b6170',
};

/** Durak kapısının 3D yüksekliği (roket burnu buradan geçer) */
export const gateY = (i: number) => (i + 1) * 560 * U;

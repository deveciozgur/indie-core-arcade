import * as THREE from 'three';

/**
 * İrtifa paleti (0 = rampa, 1 = zirve; Durak n ≈ n/8):
 *   Durak 1–2 gündüz mavisi → Durak 3–4 gün batımı turuncusu → Durak 5 stratosfer moru →
 *   Durak 6 uzay laciverti → Durak 7–8 derin uzay (neredeyse siyah; yıldızlar parlar, ufukta altın zirve ışıltısı).
 * Renkler önceden THREE.Color olarak hazırlanır; kare döngüsünde hiç nesne üretilmez.
 */
const STOPS: { at: number; top: THREE.Color; bot: THREE.Color; fog: THREE.Color }[] = [
  [0.0, '#38bdf8', '#7cc4fb', '#a5d8ff'],
  [0.28, '#3b9cf0', '#93c5fd', '#b6d6ff'],
  [0.45, '#7c6cf0', '#fb923c', '#f6a07a'],
  [0.6, '#4b34b0', '#e0679f', '#9c4f9e'],
  [0.74, '#141245', '#2c2774', '#231f5c'],
  [0.86, '#070a26', '#171a4e', '#11143c'],
  [1.0, '#04051a', '#24184a', '#1a1438'],
].map(([at, top, bot, fog]) => ({ at: at as number, top: new THREE.Color(top as string), bot: new THREE.Color(bot as string), fog: new THREE.Color(fog as string) }));

/** Sonucu verilen hedef renklere yazar (doğrusal renk uzayında) */
export function skyInto(alt: number, top: THREE.Color, bot: THREE.Color, fog: THREE.Color) {
  const a = Math.max(0, Math.min(1, alt));
  for (let i = 0; i < STOPS.length - 1; i++) {
    const s0 = STOPS[i];
    const s1 = STOPS[i + 1];
    if (a <= s1.at) {
      const u = (a - s0.at) / (s1.at - s0.at || 1);
      const e = u * u * (3 - 2 * u);
      top.copy(s0.top).lerp(s1.top, e);
      bot.copy(s0.bot).lerp(s1.bot, e);
      fog.copy(s0.fog).lerp(s1.fog, e);
      return;
    }
  }
  const l = STOPS[STOPS.length - 1];
  top.copy(l.top);
  bot.copy(l.bot);
  fog.copy(l.fog);
}

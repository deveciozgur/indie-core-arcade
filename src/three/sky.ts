import * as THREE from 'three';

/**
 * İrtifa paleti (0 = rampa, 1 = zirve): gündüz mavisi → gün batımı turuncusu → derin uzay moru → altın zirve.
 * Renkler önceden THREE.Color olarak hazırlanır; kare döngüsünde hiç nesne üretilmez.
 */
const STOPS: { at: number; top: THREE.Color; bot: THREE.Color; fog: THREE.Color }[] = [
  [0.0, '#38bdf8', '#7cc4fb', '#a5d8ff'],
  [0.28, '#3b9cf0', '#93c5fd', '#b6d6ff'],
  [0.45, '#7c6cf0', '#fb923c', '#f6a07a'],
  [0.6, '#5b3fc4', '#f472b6', '#b45fb0'],
  [0.76, '#1e1b4b', '#312e81', '#2a2468'],
  [0.9, '#1a1644', '#3b2a7a', '#3a2a6e'],
  [1.0, '#22184e', '#6b3f8f', '#4a3170'],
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

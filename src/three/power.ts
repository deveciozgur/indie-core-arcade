import * as THREE from 'three';

/**
 * Roketin kombo gelişimi (yalnızca görsel; zamanlama ve ödül oranlarına etkisi yok).
 * Kademe eşikleri kombo rozetiyle uyumludur (x5 ve x8'de rozet de renk değiştirir):
 *   0: x0–x2 turuncu alev · 1: x3–x4 camgöbeği · 2: x5–x7 mor + gövde halkası · 3: x8 altın + iki halka
 */
export const POWER_STEPS = [3, 5, 8] as const;

export function powerTier(combo: number): 0 | 1 | 2 | 3 {
  return combo >= POWER_STEPS[2] ? 3 : combo >= POWER_STEPS[1] ? 2 : combo >= POWER_STEPS[0] ? 1 : 0;
}

/** kademe renkleri (HDR, bloom ile parlar) */
export const POWER_COLORS = [new THREE.Color(3.2, 1.1, 0.25), new THREE.Color(0.1, 1.5, 3.6), new THREE.Color(2.3, 0.4, 3.6), new THREE.Color(4.0, 2.4, 0.3)] as const;

/** Anlık güç durumu: FrameSync günceller; Rocket, Trail ve Fx okur */
export const power = {
  tier: 0 as 0 | 1 | 2 | 3,
  /** yumuşatılmış kademe (0..3): boyut / uzunluk / parlaklık için */
  level: 0,
  /** yumuşatılmış alev rengi */
  color: POWER_COLORS[0].clone(),
  /** kademe atlama darbesi 1 → 0 */
  pop: 0,
};

export function stepPower(combo: number, dt: number) {
  const t = powerTier(combo);
  if (t > power.tier) power.pop = 1;
  power.tier = t;
  const k = 1 - Math.exp(-dt * 7); // kare hızından bağımsız
  power.level += (t - power.level) * k;
  power.color.lerp(POWER_COLORS[t], k);
  power.pop = Math.max(0, power.pop - dt * 1.8);
}

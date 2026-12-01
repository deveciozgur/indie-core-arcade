import * as THREE from 'three';

/**
 * İrtifa paleti (0 = rampa, 1 = zirve; Durak n ≈ n/8):
 *   Durak 1–3 alt atmosfer: derin mavi-turkuaz gökyüzü, ufukta sıcak güneş yansıması
 *   Durak 4–6 stratosfer: koyu mor → lacivert, ufukta kızıl/amber gün batımı parıltısı, yıldızlar belirmeye başlar
 *   Durak 7–8 yörünge: neredeyse siyah derin uzay (yoğun yıldız tarlası + uzak nebula, World.tsx), zirvede altın ışıltı
 * Renkler önceden THREE.Color olarak hazırlanır; kare döngüsünde hiç nesne üretilmez.
 */
const STOPS: { at: number; top: THREE.Color; bot: THREE.Color; fog: THREE.Color }[] = [
  [0.0, '#1b8fe0', '#6fd3f0', '#9fdcf5'],
  [0.3, '#1677c9', '#4fc3e0', '#8acbe8'],
  [0.42, '#3a3f9e', '#e9734a', '#c77a73'],
  [0.56, '#2a1f6e', '#c2416a', '#7a3a78'],
  [0.7, '#141245', '#3a2470', '#231f5c'],
  [0.84, '#070a26', '#141a4a', '#11143c'],
  [1.0, '#03041a', '#1c1442', '#16122f'],
].map(([at, top, bot, fog]) => ({ at: at as number, top: new THREE.Color(top as string), bot: new THREE.Color(bot as string), fog: new THREE.Color(fog as string) }));

const smooth = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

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

const SUN = new THREE.Color(1.0, 0.86, 0.55); // sıcak güneş yansıması
const SUNSET = new THREE.Color(1.0, 0.34, 0.12); // kızıl / amber gün batımı
const SUMMIT = new THREE.Color(0.95, 0.62, 0.2); // zirve altın ışıltısı

/**
 * Ufuk ışıltı bandı (gökyüzü shader'ı): alçakta yumuşak güneş yansıması, stratosferde güçlü kızıl/amber
 * gün batımı, yörüngede söner; zirvede altın ışıltı geri gelir. Rengi `out`a yazar, yoğunluğu döndürür.
 */
export function horizonInto(alt: number, out: THREE.Color) {
  const sun = 0.32 * (1 - smooth(0.25, 0.42, alt));
  const sunset = 0.95 * smooth(0.3, 0.45, alt) * (1 - smooth(0.6, 0.76, alt));
  const summit = 0.55 * smooth(0.82, 1, alt);
  const total = sun + sunset + summit;
  if (total <= 0.0001) {
    out.setRGB(0, 0, 0);
    return 0;
  }
  const a = sun / total;
  const b = sunset / total;
  const c = summit / total;
  out.setRGB(SUN.r * a + SUNSET.r * b + SUMMIT.r * c, SUN.g * a + SUNSET.g * b + SUMMIT.g * c, SUN.b * a + SUNSET.b * b + SUMMIT.b * c);
  return total;
}

/** Yıldız görünürlüğü: Durak 3–4'te yavaşça belirir, Durak 6'dan sonra tam parlaklık */
export const starVisibility = (alt: number) => smooth(0.33, 0.74, alt);

/** Uzak nebula ışıltısı: yalnızca yörüngede (Durak 6 sonu → 8) */
export const nebulaVisibility = (alt: number) => smooth(0.66, 0.92, alt);

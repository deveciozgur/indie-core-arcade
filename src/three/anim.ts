/**
 * Animasyon yardımcıları: kare hızından bağımsız (delta tabanlı) yay fiziği ve sönümlü titreşimler.
 */

/** Kütle-yay-sönüm: k = sertlik, c = sönüm. c < 2√k → aşma (overshoot) */
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public k = 200,
    public c = 18,
  ) {}
  /** dt'yi küçük alt adımlara bölerek kararlı entegrasyon */
  step(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(dv: number) {
    this.v += dv;
  }
}

/** Sönümlü harmonik sarsıntı: A·e^(−λt)·sin(ωt) */
export class DampedShake {
  t0 = -10;
  amp = 0;
  constructor(
    public freq = 22,
    public decay = 7,
  ) {}
  hit(now: number, amp: number) {
    // mevcut titreşimin üstüne ekle
    this.amp = Math.max(amp, this.value(now) * 0.5 + amp);
    this.t0 = now;
  }
  value(now: number) {
    const t = now - this.t0;
    if (t < 0 || t > 3) return 0;
    return this.amp * Math.exp(-this.decay * t) * Math.sin(t * this.freq * Math.PI * 2);
  }
}

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const easeOutBack = (u: number, s = 1.70158) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
export const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

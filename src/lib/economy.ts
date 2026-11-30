import type { PlayLog, Settings, StageConfig } from './types';

/**
 * Oyun ekonomisi ve dengeleme:
 *  - 3 hazır zorluk senaryosu (preset)
 *  - beklenen başarı oranı tahmincisi (oyuncu zamanlama modeli)
 *  - gerçek kayıtlardan gözlenen geçme oranları
 */

// ------------------------------------------------------------------ presetler
type Curve = [speedMs: number, toleranceMs: number, winChance: number][];

export interface Preset {
  id: 'controlled' | 'balanced' | 'happy';
  name: string;
  desc: string;
  curve: Curve;
  bigCooldownMin: number;
}

export const PRESETS: Preset[] = [
  {
    id: 'controlled',
    name: 'Mod 1 · Fuar Açılışı / Kontrollü',
    desc: 'Büyük ödülleri korur: daha hızlı roket, dar pencereler, uzun büyük ödül kilidi.',
    curve: [
      [1750, 170, 100],
      [1550, 120, 100],
      [1380, 82, 100],
      [1220, 56, 92],
      [1080, 40, 82],
      [960, 30, 62],
      [860, 22, 42],
      [780, 10, 30],
    ],
    bigCooldownMin: 60,
  },
  {
    id: 'balanced',
    name: 'Mod 2 · Dengeli Akış (Önerilen)',
    desc: 'Tüm güne yayılan dağıtım: ilk 2 durak neredeyse herkese, zirve nadir ama adil.',
    curve: [
      [1900, 200, 100],
      [1750, 150, 100],
      [1580, 105, 100],
      [1420, 75, 96],
      [1270, 52, 90],
      [1120, 40, 75],
      [980, 30, 58],
      [880, 16, 45],
    ],
    bigCooldownMin: 30,
  },
  {
    id: 'happy',
    name: 'Mod 3 · Final / Happy Hour',
    desc: 'Etkinlik sonunda kalan ödülleri dağıtır: geniş pencereler, kilit kapalı.',
    curve: [
      [2100, 250, 100],
      [1950, 195, 100],
      [1800, 145, 100],
      [1650, 110, 100],
      [1500, 85, 100],
      [1350, 66, 95],
      [1200, 50, 85],
      [1050, 22, 70],
    ],
    bigCooldownMin: 0,
  },
];

/** Preseti uygular: yalnızca hız / tolerans / kazanma oranı + büyük ödül kilidi. Ödül adları, stok ve limitler korunur. */
export function applyPreset(settings: Settings, preset: Preset): Settings {
  const stages: StageConfig[] = settings.stages.map((s, i) => {
    const c = preset.curve[i];
    return c ? { ...s, speedMs: c[0], toleranceMs: c[1], winChance: c[2] } : s;
  });
  return { ...settings, stages, bigCooldownMin: preset.bigCooldownMin };
}

/** Şu anki eğri hangi presete birebir uyuyor? */
export function matchPreset(settings: Settings): Preset['id'] | null {
  for (const p of PRESETS) {
    if (p.curve.every((c, i) => settings.stages[i] && settings.stages[i].speedMs === c[0] && settings.stages[i].toleranceMs === c[1] && settings.stages[i].winChance === c[2])) return p.id;
  }
  return null;
}

// ------------------------------------------------------------------ tahminci
const Phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
function erf(x: number) {
  // Abramowitz–Stegun 7.1.26
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

/**
 * Oyuncu modeli: zamanlama hatası ~ Normal(0, σ). σ roketin durağa varış hızıyla artar:
 *   σ = 26 ms + 30 ms × (1000 / hız_ms)
 * Kalabalık karışımı: %30 acemi (σ×1.8) · %50 ortalama (σ×1.0) · %20 usta (σ×0.6) ve durak başına %3 dikkat kaybı.
 * Kazanma oranı < %100 ise zar tutmayan oyunlarda daraltılmış/kaydırılmış pencere (micro-slip) hesaba katılır.
 */
const TIERS: [weight: number, sigmaMul: number][] = [
  [0.3, 1.8],
  [0.5, 1.0],
  [0.2, 0.6],
];
const LAPSE = 0.03;
const sigmaFor = (speedMs: number) => 26 + 30 * (1000 / Math.max(300, speedMs));

export interface StageEstimate {
  /** bu durağa gelen oyuncunun geçme olasılığı */
  pass: number;
  /** oyunların bu durağı geçme oranı (kümülatif) */
  reach: number;
  /** Mod A'da bu durağın ödülüyle biten oyun oranı */
  prizeShare: number;
  /** stok kaç oyuna yeter (tahmini) */
  playsToDeplete: number | null;
  blocked: boolean;
}

export function estimate(settings: Settings, opts: { turbo?: boolean; blockedStages?: boolean[] } = {}): StageEstimate[] {
  const n = settings.stages.length;
  const reachByTier = TIERS.map(() => 1);
  const reach: number[] = [];
  const pass: number[] = [];
  const blocked: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const st = settings.stages[i];
    const isBlocked = !!opts.blockedStages?.[i];
    blocked.push(isBlocked);
    const tol = st.toleranceMs * (opts.turbo && i < 2 ? 1 + settings.turboBonusPct / 100 : 1);
    const grace = Math.min(settings.graceMs ?? 0, tol * 0.25);
    const w = Math.max(0, Math.min(1, st.winChance / 100));
    let agg = 0;
    let reachSum = 0;
    TIERS.forEach(([weight, mul], k) => {
      const s = sigmaFor(st.speedMs) * mul;
      let p = 0;
      if (!isBlocked) {
        const fair = Phi((tol + grace) / s) - Phi(-tol / s);
        const eff = Math.max(1, tol * 0.2);
        const sh = (tol - eff) * 0.85;
        const slip = 0.5 * (Phi((sh + eff) / s) - Phi((sh - eff) / s) + (Phi((-sh + eff) / s) - Phi((-sh - eff) / s)));
        p = (1 - LAPSE) * (w * fair + (1 - w) * slip);
      }
      agg += weight * reachByTier[k] * p;
      reachByTier[k] *= p;
      reachSum += weight * reachByTier[k];
    });
    const prevReach = i === 0 ? 1 : reach[i - 1];
    pass.push(prevReach > 0 ? agg / prevReach : 0);
    reach.push(reachSum);
  }
  return reach.map((r, i) => {
    const share = r - (reach[i + 1] ?? 0);
    const stock = settings.stages[i].stock;
    return { pass: pass[i], reach: r, prizeShare: share, playsToDeplete: share > 0 ? Math.round(stock / share) : null, blocked: blocked[i] };
  });
}

// ------------------------------------------------------------------ gözlem
export interface StageObserved {
  attempts: number;
  passes: number;
  rate: number | null;
}

/** Kayıtlardan gerçek geçme oranı: o durağa ulaşan oyunlardan kaçı geçti (Mod B'de ödülü alıp ayrılanlar deneme sayılmaz) */
export function observed(logs: PlayLog[], n = 8): StageObserved[] {
  const out: StageObserved[] = [];
  for (let i = 0; i < n; i++) {
    let attempts = 0;
    let passes = 0;
    for (const l of logs) {
      if (l.passed > i) {
        attempts++;
        passes++;
      } else if (l.passed === i && l.failedAt === i + 1) attempts++;
    }
    out.push({ attempts, passes, rate: attempts ? passes / attempts : null });
  }
  return out;
}

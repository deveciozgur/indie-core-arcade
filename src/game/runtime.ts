import { ledgerNow } from '../lib/clock';
import { cooldownLeftMs, isPrizeAvailable, loadLogs, resolvePrize } from '../lib/store';
import type { PlayLog, PlayerInfo, Settings, StampMode } from '../lib/types';
import type { GameResult, StageRuntime } from './engine';

/**
 * Oyun başlarken her durağın gerçek hedef penceresini hesaplar.
 * - Stok/limit yoksa ve mod "block" ise: pencere kapanır (micro-slip, geçilemez).
 * - Büyük ödül zaman kilidi aktifse (Durak 7/8): mod ne olursa olsun pencere kapanır.
 * - Kazanma olasılığı zarı tutmazsa: pencere görünen bölgenin içinde daraltılıp kaydırılır.
 * - Turbo Boost (2+ stamp): ilk 2 durakta hedef penceresi +%turboBonusPct (görünen bölge de genişler).
 */
export function buildRuntime(settings: Settings, logs: PlayLog[], turbo = false): StageRuntime[] {
  return settings.stages.map((st, i) => {
    const available = isPrizeAvailable(settings, logs, i + 1);
    const locked = cooldownLeftMs(settings, logs, i + 1) > 0;
    const blocked = locked || (!available && settings.outOfStock === 'block');
    const tol = Math.round(st.toleranceMs * (turbo && i < 2 ? 1 + (settings.turboBonusPct ?? 0) / 100 : 1));
    let effTol = tol;
    let shift = 0;
    if (blocked) {
      effTol = -1;
    } else if (Math.random() * 100 >= st.winChance) {
      // micro-slip: pencere %20'ye iner ve görünen bölgenin bir kenarına kayar
      effTol = Math.max(1, tol * 0.2);
      shift = (Math.random() < 0.5 ? -1 : 1) * (tol - effTol) * 0.85;
    }
    return { label: st.prize, icon: st.icon, speedMs: st.speedMs, toleranceMs: tol, effTol, shift, soldOut: st.stock <= 0 };
  });
}

/** Oyunun sonucunu belirleyen kurallar: oyun başında kopyalanır, oyun sırasında admin'den değiştirilse de o oyun eski kurallarla biter */
export type GameRules = Pick<Settings, 'ruleMode' | 'riskConsolation' | 'safeConsolationOnZero'>;
export const rulesOf = (s: Settings): GameRules => ({ ruleMode: s.ruleMode, riskConsolation: s.riskConsolation, safeConsolationOnZero: s.safeConsolationOnZero });

/**
 * Bu oyunda Turbo Boost açık mı?
 * - off: hiçbir zaman
 * - select: oyuncunun seçtiği damga sayısı (2+)
 * - staff: yalnızca görevlinin verdiği hak (Ctrl+Shift+T); oyuncunun bilgi ekranında seçtiği damga sayısı sayılmaz
 */
export function turboFor(mode: StampMode, staffTurbo: boolean, playerStamps?: number): boolean {
  if (mode === 'off') return false;
  if (mode === 'staff') return staffTurbo;
  return (playerStamps ?? 0) >= 2;
}

/** Oyuncuya gösterilen 7 karakterlik kod: mevcut loglarla çakışmaz (çakışan log sessizce düşerdi) */
function shortId(taken: Set<string>) {
  for (;;) {
    const t = Date.now().toString(36).slice(-4);
    let r = '';
    for (let i = 0; i < 3; i++) r += Math.floor(Math.random() * 36).toString(36);
    if (!taken.has(t + r)) return t + r;
  }
}

/**
 * Sonucu ödüle çevirir, stoğu düşer ve log kaydını döndürür.
 * `rules`: oyun başındaki kurallar (verilmezse güncel ayarlar). Stok ve limitler her zaman güncel ayarlardan okunur.
 */
export function settleResult(
  settings: Settings,
  result: GameResult,
  player: PlayerInfo | null,
  turbo = false,
  rules: GameRules = rulesOf(settings),
  logs: PlayLog[] = loadLogs(),
): { log: PlayLog; settings: Settings } {
  let target: number;
  if (result.summit) target = settings.stages.length;
  else if (result.cashedOut) target = result.passed;
  else if (rules.ruleMode === 'risk') target = rules.riskConsolation ? 1 : 0;
  else target = result.passed > 0 ? result.passed : rules.safeConsolationOnZero ? 1 : 0;

  // oyuncunun gerçekten geçtiği durak (teselli ödülü değil) → oyun sırasında kapanmışsa alttaki ödül
  const earned = result.summit || result.cashedOut || (rules.ruleMode === 'safe' && result.passed > 0);
  const resolved = target > 0 ? resolvePrize(settings, logs, target, earned) : { stage: null, backup: false };
  const prizeStage = resolved.stage;
  let next = settings;
  if (prizeStage) {
    next = { ...settings, stages: settings.stages.map((s, i) => (i === prizeStage - 1 ? { ...s, stock: Math.max(0, s.stock - 1) } : s)) };
  } else if (resolved.backup) {
    next = { ...settings, backupPrize: { ...settings.backupPrize, stock: Math.max(0, settings.backupPrize.stock - 1) } };
  }
  const log: PlayLog = {
    id: shortId(new Set(logs.map((l) => l.id))),
    ts: ledgerNow(), // saat geri alınsa da loglar zaman sırasında kalır (limitler buna dayanır)
    player: player?.name ?? '',
    stamps: player?.stamps ?? 0,
    passed: result.passed,
    failedAt: result.failedAt,
    cashedOut: result.cashedOut,
    summit: result.summit,
    prizeStage,
    prizeName: prizeStage ? settings.stages[prizeStage - 1].prize : resolved.backup ? settings.backupPrize.name : null,
    mode: rules.ruleMode,
    turbo,
    backup: resolved.backup || undefined,
  };
  return { log, settings: next };
}

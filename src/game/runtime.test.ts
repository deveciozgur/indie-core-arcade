import { describe, expect, it, vi } from 'vitest';
import { appendLog } from '../lib/store';
import { fairSettings, makeLog } from '../test/fixtures';
import type { GameResult } from './engine';
import { buildRuntime, rulesOf, settleResult, turboFor } from './runtime';

const fail = (passed: number): GameResult => ({ passed, failedAt: passed + 1, cashedOut: false, summit: false });
const cash = (passed: number): GameResult => ({ passed, failedAt: null, cashedOut: true, summit: false });
const SUMMIT: GameResult = { passed: 8, failedAt: null, cashedOut: false, summit: true };

describe('buildRuntime: gerçek hedef penceresi', () => {
  it('hilesiz durakta gerçek pencere görünen bölgeyle aynıdır', () => {
    const rt = buildRuntime(fairSettings(), []);
    expect(rt).toHaveLength(8);
    for (const r of rt) {
      expect(r.effTol).toBe(r.toleranceMs);
      expect(r.shift).toBe(0);
    }
  });

  it("stok bitince 'block' modunda durak geçilemez", () => {
    const rt = buildRuntime(fairSettings({ outOfStock: 'block' }, { 3: { stock: 0 } }), []);
    expect(rt[2].effTol).toBe(-1);
    expect(rt[2].soldOut).toBe(true);
    expect(rt[1].effTol).toBeGreaterThan(0);
  });

  it("stok bitince 'fallback' ve 'backup' modlarında durak geçilebilir", () => {
    for (const outOfStock of ['fallback', 'backup'] as const) {
      const rt = buildRuntime(fairSettings({ outOfStock }, { 3: { stock: 0 } }), []);
      expect(rt[2].effTol).toBe(rt[2].toleranceMs);
    }
  });

  it('günlük limit dolunca block modunda durak kapanır', () => {
    const s = fairSettings({ outOfStock: 'block' }, { 4: { maxPerDay: 1 } });
    const rt = buildRuntime(s, [makeLog({ prizeStage: 4 })]);
    expect(rt[3].effTol).toBe(-1);
  });

  it('büyük ödül zaman kilidi stok modundan bağımsız olarak Durak 8i kapatır', () => {
    const s = fairSettings({ bigCooldownMin: 30, outOfStock: 'fallback' });
    const logs = [makeLog({ prizeStage: 8, ts: Date.now() - 5 * 60_000 })];
    const rt = buildRuntime(s, logs);
    expect(rt[7].effTol).toBe(-1);
    expect(rt[6].effTol).toBeGreaterThan(0); // kilit yalnızca kazanılan durakta
  });

  it('zaman kilidi süresi dolunca durak yeniden açılır', () => {
    const s = fairSettings({ bigCooldownMin: 30 });
    const rt = buildRuntime(s, [makeLog({ prizeStage: 8, ts: Date.now() - 31 * 60_000 })]);
    expect(rt[7].effTol).toBe(rt[7].toleranceMs);
  });

  it('winChance zarı tutmazsa pencere %20ye iner ve görünen bölgenin içinde kalır (micro-slip)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const s = fairSettings({}, { 8: { winChance: 45, toleranceMs: 100 } });
    const r = buildRuntime(s, [])[7];
    expect(r.effTol).toBeCloseTo(20);
    expect(Math.abs(r.shift)).toBeCloseTo((100 - 20) * 0.85);
    expect(Math.abs(r.shift) + r.effTol).toBeLessThanOrEqual(r.toleranceMs);
  });

  it('winChance zarı tutarsa pencere tam kalır', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const r = buildRuntime(fairSettings({}, { 8: { winChance: 45 } }), [])[7];
    expect(r.effTol).toBe(r.toleranceMs);
  });

  it('Turbo Boost yalnızca ilk 2 durağı turboBonusPct kadar genişletir', () => {
    const s = fairSettings({ turboBonusPct: 20 }, { 1: { toleranceMs: 200 }, 2: { toleranceMs: 150 }, 3: { toleranceMs: 105 } });
    const rt = buildRuntime(s, [], true);
    expect(rt[0].toleranceMs).toBe(240);
    expect(rt[1].toleranceMs).toBe(180);
    expect(rt[2].toleranceMs).toBe(105);
    expect(rt[0].effTol).toBe(240);
  });
});

describe('turboFor: Turbo Boost kimin kararı', () => {
  it("'off' hiçbir zaman, 'select' oyuncunun 2+ damgası", () => {
    expect(turboFor('off', true, 2)).toBe(false);
    expect(turboFor('select', false, 2)).toBe(true);
    expect(turboFor('select', true, 1)).toBe(false);
  });

  it("'staff': yalnızca görevli hakkı; oyuncunun bilgi ekranında seçtiği damga sayısı sayılmaz", () => {
    expect(turboFor('staff', false, 2)).toBe(false);
    expect(turboFor('staff', true, 1)).toBe(true);
    expect(turboFor('staff', true)).toBe(true);
  });
});

describe('settleResult: oyun başındaki kurallar', () => {
  it('oyun sırasında Mod A → Mod B yapılsa da oyun Mod A ile sonuçlanır', () => {
    const start = fairSettings({ ruleMode: 'safe' });
    const rules = rulesOf(start);
    const now = { ...start, ruleMode: 'risk' as const, riskConsolation: false };
    const { log } = settleResult(now, fail(5), null, false, rules);
    expect(log.prizeStage).toBe(5);
    expect(log.mode).toBe('safe');
  });

  it('stok ve limitler oyun sonundaki güncel ayarlardan okunur', () => {
    const start = fairSettings({ ruleMode: 'safe', outOfStock: 'fallback' });
    const rules = rulesOf(start);
    const now = fairSettings({ ruleMode: 'safe', outOfStock: 'fallback' }, { 5: { stock: 0 } });
    expect(settleResult(now, fail(5), null, false, rules).log.prizeStage).toBe(4);
  });

  it('oyuncu kodu mevcut loglarla çakışmaz', () => {
    const logs = Array.from({ length: 300 }, (_, i) => makeLog({ id: 'x' + i }));
    const ids = new Set(logs.map((l) => l.id));
    for (let i = 0; i < 200; i++) {
      const { log } = settleResult(fairSettings(), fail(1), null, false, undefined, logs);
      expect(ids.has(log.id)).toBe(false);
      expect(log.id).toHaveLength(7);
      ids.add(log.id);
      logs.push(log);
    }
  });
});

describe('settleResult: sonuç → ödül, stok, log', () => {
  it('Mod A: yanınca son geçilen durağın ödülü verilir ve yalnızca o stok düşer', () => {
    const s = fairSettings({ ruleMode: 'safe' });
    const before = s.stages.map((st) => st.stock);
    const { log, settings } = settleResult(s, fail(3), null);
    expect(log.prizeStage).toBe(3);
    expect(log.prizeName).toBe(s.stages[2].prize);
    expect(settings.stages.map((st) => st.stock)).toEqual(before.map((v, i) => (i === 2 ? v - 1 : v)));
    expect(s.stages[2].stock).toBe(before[2]); // girdi ayarları değiştirilmez
  });

  it('Mod A: hiç durak geçemeyen oyuncu teselli ayarına göre ödül alır', () => {
    expect(settleResult(fairSettings({ ruleMode: 'safe', safeConsolationOnZero: false }), fail(0), null).log.prizeStage).toBeNull();
    expect(settleResult(fairSettings({ ruleMode: 'safe', safeConsolationOnZero: true }), fail(0), null).log.prizeStage).toBe(1);
  });

  it('Mod B: yanınca yalnızca isteğe bağlı 1. durak teselli ödülü verilir', () => {
    expect(settleResult(fairSettings({ ruleMode: 'risk', riskConsolation: true }), fail(5), null).log.prizeStage).toBe(1);
    expect(settleResult(fairSettings({ ruleMode: 'risk', riskConsolation: false }), fail(5), null).log.prizeStage).toBeNull();
  });

  it('Mod B: ödülü alan oyuncu geçtiği son durağın ödülünü alır', () => {
    const { log } = settleResult(fairSettings({ ruleMode: 'risk' }), cash(4), null);
    expect(log.prizeStage).toBe(4);
    expect(log.cashedOut).toBe(true);
    expect(log.failedAt).toBeNull();
  });

  it('zirve Durak 8 ödülünü verir ve son stoğu sıfırlar', () => {
    const { log, settings } = settleResult(fairSettings({}, { 8: { stock: 1 } }), SUMMIT, null);
    expect(log.prizeStage).toBe(8);
    expect(log.summit).toBe(true);
    expect(settings.stages[7].stock).toBe(0);
  });

  it("'fallback': stoksuz durakta stoklu en yakın alt durağın ödülü verilir", () => {
    const s = fairSettings({ outOfStock: 'fallback' }, { 5: { stock: 0 }, 4: { stock: 0 } });
    const { log, settings } = settleResult(s, fail(5), null);
    expect(log.prizeStage).toBe(3);
    expect(settings.stages[2].stock).toBe(s.stages[2].stock - 1);
  });

  it("'backup': stoksuz durakta yedek havuzdan verilir, havuz stoğu düşer", () => {
    const s = fairSettings({ outOfStock: 'backup' }, { 5: { stock: 0 } });
    const { log, settings } = settleResult(s, fail(5), null);
    expect(log.prizeStage).toBeNull();
    expect(log.backup).toBe(true);
    expect(log.prizeName).toBe(s.backupPrize.name);
    expect(settings.backupPrize.stock).toBe(s.backupPrize.stock - 1);
  });

  it("'fallback': alt durak limiti dolmuşsa onu da atlar", () => {
    const s = fairSettings({ outOfStock: 'fallback' }, { 5: { stock: 0 }, 4: { maxPerDay: 1 } });
    appendLog(makeLog({ prizeStage: 4 }));
    expect(settleResult(s, fail(5), null).log.prizeStage).toBe(3);
  });

  it("Mod B 'block': oyun sırasında kapanan durakta ödülü alan oyuncuya alttaki stoklu ödül verilir", () => {
    const s = fairSettings({ ruleMode: 'risk', outOfStock: 'block' }, { 4: { stock: 0 } });
    expect(settleResult(s, cash(4), null).log.prizeStage).toBe(3);
  });

  it("'backup': yedek havuz da boşsa alt durağa düşer", () => {
    const s = fairSettings({ outOfStock: 'backup', backupPrize: { name: 'X', icon: '🎁', stock: 0 } }, { 5: { stock: 0 } });
    const { log } = settleResult(s, fail(5), null);
    expect(log.prizeStage).toBe(4);
    expect(log.backup).toBeUndefined();
  });

  it('saatlik limit kayıtlı loglardan hesaplanır', () => {
    const s = fairSettings({ outOfStock: 'fallback' }, { 4: { maxPerHour: 1 } });
    appendLog(makeLog({ prizeStage: 4, ts: Date.now() - 10 * 60_000 }));
    expect(settleResult(s, fail(4), null).log.prizeStage).toBe(3);
  });

  it('log oyuncu, mod ve turbo bilgisini taşır; kimlikler benzersizdir', () => {
    const s = fairSettings({ ruleMode: 'risk' });
    const a = settleResult(s, cash(2), { name: 'ALİ', stamps: 2 }, true).log;
    const b = settleResult(s, cash(2), null).log;
    expect(a).toMatchObject({ player: 'ALİ', stamps: 2, mode: 'risk', turbo: true, passed: 2 });
    expect(b).toMatchObject({ player: '', stamps: 0, turbo: false });
    expect(a.id).not.toBe(b.id);
  });
});

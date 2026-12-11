import { describe, expect, it } from 'vitest';
import { createLedgerClock } from './clock';
import { cooldownLeftMs, isPrizeAvailable, winsSince } from './store';
import { fairSettings, makeLog } from '../test/fixtures';

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 11, 12, 0, 0);

/** elle ilerletilen sahte duvar saati + monoton saat */
function fakeSource(wall = T0) {
  const s = { wall, mono: 0 };
  return {
    s,
    src: { wall: () => s.wall, mono: () => s.mono },
    tick(ms: number) {
      s.wall += ms;
      s.mono += ms;
    },
  };
}

describe('ödül defteri saati: görevli onayı', () => {
  it('ileri tarihli bir log defteri öne çeker; "saat doğru" onayı duvar saatine döndürür ve yeniden açılışta da sürer', () => {
    const f = fakeSource(T0);
    const c = createLedgerClock(f.src);
    c.init(T0 + 5 * H); // başka bilgisayardan gelen / ileri tarihli kayıt
    expect(c.now()).toBe(T0 + 5 * H);
    expect(c.getWarning()).toMatch(/geri alınmış/);
    const trust = c.trustWall();
    expect(c.now()).toBe(T0);
    expect(c.getWarning()).toBeNull();
    // yeniden açılış: aynı ileri tarihli log hâlâ en yenisi
    f.tick(H);
    const c2 = createLedgerClock(f.src);
    c2.init(T0 + 5 * H, trust);
    expect(c2.now()).toBe(T0 + H);
    expect(c2.getWarning()).toBeNull();
  });

  it('onaydan sonra saat yeniden geri alınırsa onay geçersizdir', () => {
    const f = fakeSource(T0);
    const c = createLedgerClock(f.src);
    c.init(T0 + 5 * H);
    const trust = c.trustWall();
    f.s.wall = T0 - 24 * H;
    const c2 = createLedgerClock(f.src);
    c2.init(T0 + 5 * H, trust);
    expect(c2.now()).toBe(T0 + 5 * H);
  });

  it('onaydan sonra daha ileri tarihli yeni bir log gelirse onay ona uygulanmaz', () => {
    const f = fakeSource(T0);
    const c = createLedgerClock(f.src);
    c.init(T0 + 5 * H);
    const trust = c.trustWall();
    const c2 = createLedgerClock(f.src);
    c2.init(T0 + 9 * H, trust);
    expect(c2.now()).toBe(T0 + 9 * H);
  });
});

describe('ödül defteri saati', () => {
  it('normalde duvar saatini izler', () => {
    const f = fakeSource();
    const c = createLedgerClock(f.src);
    c.init(T0 - H);
    f.tick(5000);
    expect(c.now()).toBe(T0 + 5000);
    expect(c.getWarning()).toBeNull();
  });

  it('açılışta saat son logdan gerideyse son log zamanından devam eder ve uyarır', () => {
    const f = fakeSource(T0 - 30 * 24 * H); // CMOS pili bitti: 30 gün geri
    const c = createLedgerClock(f.src);
    c.init(T0);
    expect(c.now()).toBe(T0);
    f.tick(60_000);
    expect(c.now()).toBe(T0 + 60_000); // zaman ileri akmaya devam eder
    expect(c.getWarning()).toMatch(/geri alınmış/);
  });

  it('çalışırken saat geri alınırsa zaman geri gitmez', () => {
    const f = fakeSource();
    const c = createLedgerClock(f.src);
    c.init(0);
    f.tick(10_000);
    f.s.wall -= 5 * H;
    expect(c.now()).toBe(T0 + 10_000);
    expect(c.getWarning()).toMatch(/değişti/);
  });

  it('çalışırken saat ileri alınırsa sıçrama yok sayılır (kilitler erken açılmaz)', () => {
    const f = fakeSource();
    const c = createLedgerClock(f.src);
    c.init(0);
    f.s.wall += 3 * H;
    expect(c.now()).toBe(T0);
  });

  it('küçük ileri sapmada (NTP) duvar saatine yeniden bağlanır', () => {
    const f = fakeSource();
    const c = createLedgerClock(f.src);
    c.init(0);
    f.s.wall += 30_000;
    expect(c.now()).toBe(T0 + 30_000);
    expect(c.getWarning()).toBeNull();
  });
});

describe('limitler: sırasız ve gelecekte görünen loglar', () => {
  it('winsSince sırasız loglarda erken durmaz', () => {
    const logs = [makeLog({ prizeStage: 4, ts: T0 - 10 * 60_000 }), makeLog({ prizeStage: 1, ts: T0 - 5 * H }), makeLog({ prizeStage: 4, ts: T0 - 5 * 60_000 })];
    expect(winsSince(logs, 4, T0 - H)).toBe(2);
  });

  it('gelecekte görünen büyük ödül kilidi en fazla ayarlanan süre kadar sürer', () => {
    const s = fairSettings({ bigCooldownMin: 30 });
    const logs = [makeLog({ prizeStage: 8, ts: T0 + 24 * H })];
    expect(cooldownLeftMs(s, logs, 8, T0)).toBe(30 * 60_000);
  });

  it('kilit son kazanımdan sayılır; log sırası önemli değil', () => {
    const s = fairSettings({ bigCooldownMin: 30 });
    const logs = [makeLog({ prizeStage: 7, ts: T0 - 10 * 60_000 }), makeLog({ prizeStage: 1, ts: T0 - 60 * 60_000 })];
    expect(cooldownLeftMs(s, logs, 7, T0)).toBe(20 * 60_000);
    expect(isPrizeAvailable(s, logs, 7, T0)).toBe(false);
    expect(isPrizeAvailable(s, logs, 7, T0 + 21 * 60_000)).toBe(true);
  });

  it('saatlik limit verilen zamana göre sayılır', () => {
    const s = fairSettings({}, { 3: { maxPerHour: 1 } });
    const logs = [makeLog({ prizeStage: 3, ts: T0 - 30 * 60_000 })];
    expect(isPrizeAvailable(s, logs, 3, T0)).toBe(false);
    expect(isPrizeAvailable(s, logs, 3, T0 + H)).toBe(true);
  });
});

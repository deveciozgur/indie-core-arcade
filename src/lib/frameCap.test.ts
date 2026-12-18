import { describe, expect, it } from 'vitest';
import { createFrameCap } from './frameCap';

/** Sahte ekran + saat: her vsync'te bekleyen yerel rAF geri çağrılarını çalıştırır (ana iş parçacığı meşgulse o vsync atlanır) */
function fakeDisplay(hz: number) {
  let pending: FrameRequestCallback[] = [];
  let t = 1000;
  let clock = t;
  const d = {
    hz,
    rafCalls: 0,
    raf: (cb: FrameRequestCallback) => { d.rafCalls++; pending.push(cb); return 0; },
    vsync(count = 1) {
      for (let i = 0; i < count; i++) {
        t += 1000 / d.hz;
        // ana iş parçacığı hâlâ meşgulse (uzun kare) bu yenilemede rAF geri çağrıları çalışmaz
        if (clock > t) continue;
        clock = t + 0.5; // geri çağrılar vsync'ten biraz sonra çalışır
        const run = pending;
        pending = [];
        run.forEach((cb) => cb(t));
      }
    },
    idle: () => pending.length === 0,
    /** geri çağrı içinde çağrılır: ana iş parçacığını ms kadar meşgul eder */
    busy: (ms: number) => { clock += ms; },
  };
  return d;
}

/** Sürekli kendini yeniden isteyen döngü (oyun döngüsü gibi); çalıştığı kare sayısını ve zamanlarını tutar */
function loopOn(cap: ReturnType<typeof createFrameCap>, work?: () => void) {
  const s = { runs: 0, stop: false, times: [] as number[], work };
  const loop = (t: number) => { s.runs++; s.times.push(t); s.work?.(); if (!s.stop) cap.request(loop); };
  cap.request(loop);
  return s;
}

describe('createFrameCap', () => {
  it('60 Hz ekranda her yenilemede çalışır', () => {
    const d = fakeDisplay(60);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120);
    expect(cap.divisor()).toBe(1);
    expect(s.runs).toBe(120);
  });

  it('165 Hz ekranda ölçümden sonra her 2. yenilemede çalışır', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120); // ölçüm süresi
    expect(cap.divisor()).toBe(2);
    const before = s.runs;
    d.vsync(165);
    expect(s.runs - before).toBeCloseTo(82.5, -0.5);
  });

  it('144 Hz → 2, 240 Hz → 4', () => {
    for (const [hz, n] of [[144, 2], [240, 4]] as const) {
      const d = fakeDisplay(hz);
      const cap = createFrameCap({ raf: d.raf });
      loopOn(cap);
      d.vsync(120);
      expect(cap.divisor()).toBe(n);
    }
  });

  it('aynı karede istenen tüm geri çağrılar aynı yenilemede, aynı zaman damgasıyla çalışır', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    loopOn(cap);
    d.vsync(120);
    const seen: number[] = [];
    cap.request((t) => seen.push(t));
    cap.request((t) => seen.push(t));
    d.vsync(3);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
  });

  it('iptal edilen geri çağrı çalışmaz', () => {
    const d = fakeDisplay(60);
    const cap = createFrameCap({ raf: d.raf });
    let ran = false;
    const id = cap.request(() => { ran = true; });
    cap.cancel(id);
    d.vsync(3);
    expect(ran).toBe(false);
  });

  it('bir geri çağrı hata verse de diğerleri çalışır ve hata bildirilir', () => {
    const d = fakeDisplay(60);
    const errors: unknown[] = [];
    const cap = createFrameCap({ raf: d.raf, onError: (e) => errors.push(e) });
    let ran = false;
    cap.request(() => { throw new Error('x'); });
    cap.request(() => { ran = true; });
    d.vsync(1);
    expect(ran).toBe(true);
    expect(errors).toHaveLength(1);
  });

  it('iş kalmayınca yerel rAF istemeyi bırakır, yeni istekte ilk yenilemede çalışır', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120);
    s.stop = true;
    d.vsync(6);
    expect(d.idle()).toBe(true);
    let ran = false;
    cap.request(() => { ran = true; });
    d.vsync(1);
    expect(ran).toBe(true);
  });
});

describe('createFrameCap (ekran değişimi)', () => {
  it('ekran 165 Hz → 60 Hz olursa her yenilemede çalışmaya döner', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120);
    expect(cap.divisor()).toBe(2);
    d.hz = 60;
    d.vsync(120);
    expect(cap.divisor()).toBe(1);
    const runs = s.runs;
    d.vsync(60);
    expect(s.runs - runs).toBe(60);
  });
});

describe('createFrameCap (yenileme ölçümü)', () => {
  it('yenilemelerin çoğu atlansa da ekran hızını yavaş sanmaz (bölen 1e düşmez)', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    let k = 0;
    // çoğu kare bir yenileme kaçırıyor (ağır yük), dörtte biri zamanında
    loopOn(cap, () => d.busy(k++ % 4 === 0 ? 1 : 8));
    d.vsync(165 * 4);
    expect(cap.divisor()).toBe(2);
  });
});

describe('createFrameCap (yük altında)', () => {
  // 165 Hz, her kare 20 ms sürüyor (2 yenilemeden uzun): kare bitince ilk yenilemede çalışmalı,
  // n (=2) yenileme daha beklememeli. Yenileme sayan eski sürüm: ~6 yenileme (36 ms) aralık.
  {
    it('uzun karelerden sonra fazladan beklemez', () => {
      const d = fakeDisplay(165);
      const cap = createFrameCap({ raf: d.raf });
      const s = loopOn(cap);
      d.vsync(120); // ölçüm (yük yok)
      expect(cap.divisor()).toBe(2);
      s.work = () => d.busy(20);
      d.vsync(30);
      const from = s.times.length;
      d.vsync(165 * 2);
      const gaps = s.times.slice(from).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1);
      const iv = 1000 / 165;
      for (const g of gaps) expect(g).toBeLessThanOrEqual(4 * iv + 0.01);
    });
  }

  it('yük kalkınca yeniden her 2. yenilemede çalışır', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120);
    s.work = () => d.busy(20);
    d.vsync(165);
    s.work = undefined;
    d.vsync(30);
    const runs = s.runs;
    d.vsync(165);
    expect(s.runs - runs).toBeCloseTo(82.5, -0.5);
  });
});

import { describe, expect, it } from 'vitest';
import { createFrameCap } from './frameCap';

/** Sahte ekran + saat: her vsync'te bekleyen yerel rAF geri çağrılarını çalıştırır; zamanlayıcılar vsync'ler arasında tetiklenir */
function fakeDisplay(hz: number, timerLateMs = 0) {
  let pending: FrameRequestCallback[] = [];
  let timers: { at: number; fn: () => void }[] = [];
  let t = 1000;
  let clock = t;
  const d = {
    hz,
    rafCalls: 0,
    raf: (cb: FrameRequestCallback) => { d.rafCalls++; pending.push(cb); return 0; },
    setTimer: (fn: () => void, ms: number) => { timers.push({ at: clock + ms + timerLateMs, fn }); },
    now: () => clock,
    vsync(count = 1) {
      for (let i = 0; i < count; i++) {
        t += 1000 / d.hz;
        // bu vsync'ten önce süresi dolan zamanlayıcılar
        const due = timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at);
        timers = timers.filter((x) => x.at > t);
        for (const x of due) { clock = x.at; x.fn(); }
        clock = t + 0.5; // geri çağrılar vsync'ten biraz sonra çalışır
        const run = pending;
        pending = [];
        run.forEach((cb) => cb(t));
      }
    },
    idle: () => pending.length === 0 && timers.length === 0,
  };
  return d;
}

/** Sürekli kendini yeniden isteyen döngü (oyun döngüsü gibi); çalıştığı kare sayısını ve zamanlarını tutar */
function loopOn(cap: ReturnType<typeof createFrameCap>) {
  const s = { runs: 0, stop: false, times: [] as number[] };
  const loop = (t: number) => { s.runs++; s.times.push(t); if (!s.stop) cap.request(loop); };
  cap.request(loop);
  return s;
}

describe('createFrameCap (sayma biçimi)', () => {
  it('60 Hz ekranda her yenilemede çalışır', () => {
    const d = fakeDisplay(60);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120);
    expect(cap.divisor()).toBe(1);
    expect(s.runs).toBe(120);
  });

  it('165 Hz ekranda ölçümden sonra her 3. yenilemede çalışır', () => {
    const d = fakeDisplay(165);
    const cap = createFrameCap({ raf: d.raf });
    const s = loopOn(cap);
    d.vsync(120); // ölçüm süresi
    expect(cap.divisor()).toBe(3);
    const before = s.runs;
    d.vsync(165);
    expect(s.runs - before).toBe(55);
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

describe('createFrameCap (zamanlayıcı biçimi)', () => {
  const make = (hz: number, late = 0) => {
    const d = fakeDisplay(hz, late);
    const cap = createFrameCap({ raf: d.raf, setTimer: d.setTimer, now: d.now });
    return { d, cap, s: loopOn(cap) };
  };

  it('165 Hz: ölçümden sonra yerel rAF yalnızca çalışılan yenilemelerde istenir, kareler eşit aralıklı', () => {
    const { d, cap, s } = make(165);
    d.vsync(120);
    expect(cap.timed()).toBe(true);
    const runs = s.runs;
    const rafs = d.rafCalls;
    d.vsync(165);
    expect(s.runs - runs).toBe(55);
    expect(d.rafCalls - rafs).toBe(55); // boş yenilemelerde tarayıcı kare üretmez
    const gaps = s.times.slice(-50).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1);
    for (const g of gaps) expect(g).toBeCloseTo(3000 / 165, 5);
  });

  it('60 Hz ekranda zamanlayıcı kullanılmaz', () => {
    const { d, cap, s } = make(60);
    d.vsync(120);
    expect(cap.timed()).toBe(false);
    expect(s.runs).toBe(120);
  });

  it('zamanlayıcı sürekli geç kalırsa sayma biçimine döner ve yine her 3. yenilemede çalışır', () => {
    const { d, cap, s } = make(165, 9); // 9 ms gecikme: hedef yenileme kaçar
    d.vsync(120);
    d.vsync(165 * 10); // ilk iki deneme başarısız, ikinci (uzun) bekleme sürüyor
    expect(cap.timed()).toBe(false);
    const runs = s.runs;
    d.vsync(165);
    expect(s.runs - runs).toBe(55);
  });

  it('ekran 165 Hz → 60 Hz olursa yeniden ölçümden sonra her yenilemede çalışır', () => {
    const { d, cap, s } = make(165);
    d.vsync(120);
    expect(cap.divisor()).toBe(3);
    d.hz = 60;
    d.vsync(60 * 50); // yeniden ölçüm aralığı (~30 sn) geçsin
    expect(cap.divisor()).toBe(1);
    const runs = s.runs;
    d.vsync(60);
    expect(s.runs - runs).toBe(60);
  });

  it('iş kalmayınca durur (bekleyen zamanlayıcı yerel rAF istemez)', () => {
    const { d, cap, s } = make(165);
    d.vsync(120);
    s.stop = true;
    d.vsync(9);
    expect(cap.timed()).toBe(false);
    const rafs = d.rafCalls;
    d.vsync(30);
    expect(d.rafCalls).toBe(rafs);
  });
});

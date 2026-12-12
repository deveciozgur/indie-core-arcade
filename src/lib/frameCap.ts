import { framesPerDraw } from '../three/frame';

/**
 * Kare hızı sınırı: yüksek yenilemeli ekranlarda (120/144/165 Hz) sayfadaki TÜM requestAnimationFrame
 * geri çağrıları ekran hızının tam böleninde, ~60 FPS'te çalışır (165 Hz → her 3. yenileme, 55 FPS).
 * Böylece yalnızca 3B sahne değil HUD animasyonları (framer-motion), ödül kulesi ve motor döngüsü de
 * saniyede 165 kez stil/boya/bileşik kare üretmez.
 * 60 Hz ekranda bölen 1'dir: davranış tarayıcının kendi rAF'ı ile aynıdır.
 * Tuş zamanlaması etkilenmez (basışlar olayın kendi zaman damgasıyla değerlendirilir).
 *
 * İki çalışma biçimi:
 *  - sayma: her yenilemede yerel rAF istenir, n'de bir geri çağrılar çalışır (ölçüm de burada yapılır).
 *    Dezavantajı: boş yenilemelerde de tarayıcı ana kare + commit + sunum yapar.
 *  - zamanlayıcı (n > 1 iken tercih edilir): atlanacak yenilemeler bir zamanlayıcıyla geçilir, yerel rAF yalnızca
 *    çalışılacak yenileme için istenir; aradaki yenilemelerde tarayıcı hiç kare üretmez.
 *    Zamanlayıcı geç kalıp kareler kayarsa (60 karede %10'dan fazla) sayma biçimine dönülür; tekrarladıkça daha uzun süre.
 */
export type RafFn = (cb: FrameRequestCallback) => number;

export interface FrameCapDeps {
  raf: RafFn;
  onError?: (e: unknown) => void;
  /** verilmezse yalnızca sayma biçimi kullanılır */
  setTimer?: (fn: () => void, ms: number) => void;
  now?: () => number;
}

/** zamanlayıcının hedefi: son atlanan yenilemeden bu kadar (yenileme aralığı oranı) sonra */
const TIMER_MARGIN = 0.3;
/** zamanlayıcı biçiminde yenileme hızını yeniden ölçme aralığı (çalışan kare sayısı, ~30 sn) */
const REMEASURE_RUNS = 1800;
/** zamanlayıcı geç kalınca sayma biçiminde beklenecek yenileme sayısı (iki katına çıkarak; 165 Hz'de ~4 sn → ~13 dk) */
const MIN_BACKOFF = 600;
const MAX_BACKOFF = 128000;

export function createFrameCap({ raf, onError = () => {}, setTimer, now = () => performance.now() }: FrameCapDeps) {
  let queue = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let pumping = false;
  let n = 1; // kaç ekran yenilemesinde bir çalışılacağı
  let interval = 0; // ölçülen yenileme aralığı (ms)
  let phase = 0; // sayma: son çalışmadan beri geçen yenileme sayısı
  let last = 0;
  let seen = -1;
  const gaps: number[] = [];
  // zamanlayıcı biçimi
  let cooldown = 0; // > 0 iken sayma biçiminde kalınır (yenileme sayısı)
  let lastRun = 0;
  let runs = 0;
  let off = 0;
  let sinceMeasure = 0;
  let timerMode = false;
  let backoff = MIN_BACKOFF;
  let clean = 0; // art arda sorunsuz pencere sayısı

  const remeasure = (vsyncs: number) => {
    cooldown = Math.max(cooldown, vsyncs);
    gaps.length = 0;
    seen = -1;
  };

  const run = (t: number) => {
    const q = queue;
    queue = new Map();
    for (const cb of q.values()) {
      try {
        cb(t);
      } catch (e) {
        onError(e); // bir geri çağrının hatası diğerlerini durdurmaz (tarayıcı davranışı)
      }
    }
  };

  /** geri çağrıları çalıştırır ve bir sonraki çalışmayı planlar */
  const runAndSchedule = (t: number) => {
    run(t);
    if (!queue.size) {
      // bekleyen iş yok: dur (ölçüm zinciri kopar; sonraki istek ilk yenilemede çalışır)
      pumping = false;
      timerMode = false;
      last = 0;
      phase = n;
      return;
    }
    if (setTimer && n > 1 && cooldown === 0 && gaps.length === 30) {
      const delay = t + (n - 1 + TIMER_MARGIN) * interval - now();
      if (delay >= 1) {
        timerMode = true;
        lastRun = t;
        setTimer(() => {
          if (pumping) raf(timed);
        }, delay);
        return;
      }
    }
    timerMode = false;
    raf(pump);
  };

  /** sayma biçimi: her yenilemede çağrılır */
  const pump = (t: number) => {
    // yenileme hızı: son 30 yenileme aralığının ortancası (ekran değişirse kendini ayarlar)
    if (last) {
      gaps.push(t - last);
      if (gaps.length > 30) gaps.shift();
      if (gaps.length === 30 && ++seen % 30 === 0) {
        interval = [...gaps].sort((a, b) => a - b)[15];
        n = framesPerDraw(1000 / interval);
      }
    }
    last = t;
    if (cooldown > 0) cooldown--;
    if (++phase < n) {
      raf(pump);
      return;
    }
    phase = 0;
    runAndSchedule(t);
  };

  /** zamanlayıcı biçimi: yalnızca çalışılacak yenilemede çağrılır */
  const timed = (t: number) => {
    // kare tam n yenileme sonra mı geldi? (zamanlayıcı gecikmesi / ekran hızı değişimi denetimi)
    runs++;
    if (Math.abs(t - lastRun - n * interval) > interval / 2) off++;
    if (runs >= 60) {
      if (off / runs > 0.1) {
        // zamanlayıcı bu makinede güvenilir değil: sayma biçimine dön; her tekrarında bekleme iki katına çıkar
        remeasure(backoff);
        backoff = Math.min(backoff * 2, MAX_BACKOFF);
        clean = 0;
      } else if (++clean >= 20) backoff = MIN_BACKOFF;
      runs = 0;
      off = 0;
    }
    if (++sinceMeasure >= REMEASURE_RUNS) {
      sinceMeasure = 0;
      remeasure(45);
    }
    last = 0; // atlanan yenilemeler ölçüme karışmasın
    phase = 0;
    runAndSchedule(t);
  };

  return {
    request(cb: FrameRequestCallback) {
      const id = nextId++;
      queue.set(id, cb);
      if (!pumping) {
        pumping = true;
        raf(pump);
      }
      return id;
    },
    cancel(id: number) {
      queue.delete(id);
    },
    /** geçerli bölen (test / tanılama) */
    divisor: () => n,
    /** zamanlayıcı biçiminde mi (test / tanılama) */
    timed: () => timerMode,
  };
}

/** window.requestAnimationFrame / cancelAnimationFrame'i sınırlı sürümle değiştirir (bir kez, en başta çağrılır) */
export function installFrameCap() {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  const cap = createFrameCap({
    raf: window.requestAnimationFrame.bind(window),
    setTimer: (fn, ms) => void setTimeout(fn, ms),
    onError: (e) => {
      if (typeof reportError === 'function') reportError(e);
      else setTimeout(() => { throw e; });
    },
  });
  window.requestAnimationFrame = cap.request;
  window.cancelAnimationFrame = cap.cancel;
}

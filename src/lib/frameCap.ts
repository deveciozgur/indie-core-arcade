import { framesPerDraw } from '../three/frame';

/**
 * Kare hızı sınırı: yüksek yenilemeli ekranlarda (120/144/165 Hz) sayfadaki TÜM requestAnimationFrame
 * geri çağrıları ekran hızının tam böleninde, en az 60 FPS'te çalışır (165 Hz → her 2. yenileme, 82,5 FPS).
 * Böylece yalnızca 3B sahne değil HUD animasyonları (framer-motion), ödül kulesi ve motor döngüsü de
 * saniyede 165 kez stil/boya/commit işi yapmaz (izlemede ana iş parçacığı karesi ~yarıya iniyor).
 * 60 Hz ekranda bölen 1'dir: davranış tarayıcının kendi rAF'ı ile aynıdır.
 * Tuş zamanlaması etkilenmez (basışlar olayın kendi zaman damgasıyla değerlendirilir).
 *
 * Her ekran yenilemesinde yerel rAF istenir; son çalışmadan beri (n - 0,5) yenileme aralığı geçtiyse geri çağrılar
 * çalışır. Sayım yenileme sayısıyla değil geçen süreyle yapılır: yük altında tarayıcı bazı yenilemeleri atlarsa
 * (uzun kare) bir sonraki çalışma gereksiz yere n yenileme daha beklemez.
 * Aradaki yenilemeleri bir zamanlayıcıyla (setTimeout) atlama denendi ve kaldırıldı: Windows'ta zamanlayıcı
 * gecikmeleri sık sık hedef yenilemeyi kaçırıp 30 ms+ takılma üretti, işlemci kazancı ise ölçülemeyecek kadar azdı.
 */
export type RafFn = (cb: FrameRequestCallback) => number;

export interface FrameCapDeps {
  raf: RafFn;
  onError?: (e: unknown) => void;
}

export function createFrameCap({ raf, onError = () => {} }: FrameCapDeps) {
  let queue = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  let pumping = false;
  let n = 1; // kaç ekran yenilemesinde bir çalışılacağı
  let interval = 0; // ölçülen yenileme aralığı (ms)
  let last = 0; // son yenileme zamanı (ölçüm)
  let lastRunT = 0; // son çalışmanın yenileme zamanı
  let seen = -1;
  const gaps: number[] = [];

  const pump = (t: number) => {
    // yenileme hızı: son 30 yenileme aralığının alt %20'lik değeri (ekran değişirse kendini ayarlar). Ortanca değil:
    // GPU yük altındayken atlanan yenilemeler ortancayı büyütüp ekranı yavaş sanmaya, bölenin düşmesine ve sahnenin
    // daha da sık çizilmesine yol açardı.
    if (last) {
      gaps.push(t - last);
      if (gaps.length > 30) gaps.shift();
      if (gaps.length === 30 && ++seen % 30 === 0) {
        interval = [...gaps].sort((a, b) => a - b)[6];
        n = framesPerDraw(1000 / interval);
      }
    }
    last = t;
    // son çalışmadan beri (n - 0,5) yenileme aralığı geçmediyse bu yenilemeyi atla
    if (n > 1 && lastRunT && t - lastRunT < (n - 0.5) * interval) {
      raf(pump);
      return;
    }
    lastRunT = t;
    const q = queue;
    queue = new Map();
    for (const cb of q.values()) {
      try {
        cb(t);
      } catch (e) {
        onError(e); // bir geri çağrının hatası diğerlerini durdurmaz (tarayıcı davranışı)
      }
    }
    if (queue.size) raf(pump);
    else {
      // bekleyen iş yok: dur (ölçüm zinciri kopar; sonraki istek ilk yenilemede çalışır)
      pumping = false;
      last = 0;
    }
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
  };
}

/** window.requestAnimationFrame / cancelAnimationFrame'i sınırlı sürümle değiştirir (bir kez, en başta çağrılır) */
export function installFrameCap() {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  const cap = createFrameCap({
    raf: window.requestAnimationFrame.bind(window),
    onError: (e) => {
      if (typeof reportError === 'function') reportError(e);
      else setTimeout(() => { throw e; });
    },
  });
  window.requestAnimationFrame = cap.request;
  window.cancelAnimationFrame = cap.cancel;
}

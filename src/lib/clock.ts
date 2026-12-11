/**
 * Ödül defteri saati: kiosk bilgisayarının saati geri ya da ileri alınsa da günlük/saatlik limitler ve
 * büyük ödül zaman kilidi bozulmasın (log zamanları, limit ve kilit hesapları bu saati kullanır).
 *  - Açılışta saat, kayıtlı en yeni oyun logunun zamanından geri olamaz (CMOS pili bitmiş / saat elle geri alınmış).
 *  - Oturum içinde zaman monoton akar (performance.now). Duvar saati 2 dk'dan fazla sıçrarsa sıçrama yok sayılır
 *    ve Admin'de uyarı gösterilir; küçük sapmalarda (NTP düzeltmesi) duvar saatine yeniden bağlanılır.
 */
const RESYNC_MS = 120_000;
/** açılışta en yeni log bu kadar ileride ise saat geri alınmış sayılır */
const SKEW_MS = 60_000;

/**
 * Görevli onayı "bilgisayar saati doğru": defter saatinin ileride kalmasına yol açan (ileri tarihli) loglar yok sayılır.
 * until: onay anındaki en ileri defter zamanı; wallAt: onay anındaki duvar saati.
 * Duvar saati until'i geçince kendiliğinden anlamsızlaşır; saat onay anından da geri alınırsa geçersiz sayılır.
 */
export interface ClockTrust {
  until: number;
  wallAt: number;
}

export interface ClockSource {
  wall: () => number;
  mono: () => number;
}

const fmt = (t: number) => new Date(t).toLocaleString('tr-TR');

export function createLedgerClock(src: ClockSource = { wall: () => Date.now(), mono: () => performance.now() }) {
  let anchorWall = src.wall();
  let anchorMono = src.mono();
  /** beklenen fark (defter saati − duvar saati): açılışta saat geri alınmışsa > 0 */
  let offset = 0;
  let warning: string | null = null;
  const listeners = new Set<() => void>();

  const setWarning = (msg: string | null) => {
    if (warning === msg) return;
    warning = msg;
    for (const l of listeners) l();
  };

  return {
    /** Açılışta (ve yedek geri yüklenince) kayıtlı en yeni log zamanıyla çağrılır */
    init(maxLogTs: number, trust: ClockTrust | null = null) {
      const w = src.wall();
      if (trust && maxLogTs <= trust.until && w >= trust.wallAt - SKEW_MS) {
        // görevli saati onayladı: ileri tarihli eski loglar defteri öne çekmez
        anchorWall = w;
        anchorMono = src.mono();
        offset = 0;
        setWarning(null);
        return;
      }
      anchorWall = Math.max(w, Number.isFinite(maxLogTs) ? maxLogTs : 0);
      anchorMono = src.mono();
      offset = anchorWall - w;
      if (maxLogTs - w > SKEW_MS) {
        setWarning(`Bilgisayar saati geri alınmış görünüyor: son oyun kaydı ${fmt(maxLogTs)}, bilgisayar saati ${fmt(w)}. Limitler ve büyük ödül kilidi son kayıt zamanından sayılıyor; Windows saatini düzeltip uygulamayı yeniden başlatın.`);
      } else setWarning(null);
    },
    now() {
      const w = src.wall() + offset;
      const m = anchorWall + (src.mono() - anchorMono);
      if (Math.abs(w - m) <= RESYNC_MS) {
        // olağan sapma: duvar saati önde ise ona bağlan; gerideyse monoton saat sürer (zaman geri gitmez)
        if (w >= m) {
          anchorWall = w;
          anchorMono = src.mono();
          return w;
        }
        return m;
      }
      setWarning(`Bilgisayar saati çalışırken değişti (${fmt(w - offset)}); değişiklik yok sayılıyor, limitler kesintisiz akan saatle sayılıyor (${fmt(m)}). Saat doğruysa uygulamayı yeniden başlatın.`);
      return m;
    },
    /** Uyarı varken görevli "saat doğru" derse: defter duvar saatine bağlanır; dönen kayıt saklanıp sonraki açılışlarda init'e verilir */
    trustWall(): ClockTrust {
      const m = anchorWall + (src.mono() - anchorMono);
      const w = src.wall();
      anchorWall = w;
      anchorMono = src.mono();
      offset = 0;
      setWarning(null);
      return { until: Math.max(m, w), wallAt: w };
    },
    getWarning: () => warning,
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

export const ledgerClock = createLedgerClock();
/** Ödül defteri zamanı (ms, epoch): log zamanı, limitler ve büyük ödül kilidi için Date.now() yerine bunu kullanın */
export const ledgerNow = () => ledgerClock.now();

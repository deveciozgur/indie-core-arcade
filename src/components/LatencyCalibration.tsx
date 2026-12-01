import { useEffect, useRef, useState } from 'react';
import { ease, MAX_INPUT_OFFSET } from '../game/engine';

/**
 * Ekran gecikmesi kalibrasyonu (Admin → Genel).
 *
 * TV/monitörler (özellikle "Oyun Modu" kapalıyken) görüntüyü 30–120 ms geç gösterir; oyuncu roketi geç gördüğü için
 * geç basar. Bu test, oyundaki yaklaşma hareketinin aynısıyla yükselen bir topun hedef çizgisine değdiği anda SPACE'e
 * basılmasını ister ve basışların ortalama sapmasını ölçer. Ölçülen değer motor tarafından her basıştan düşülür.
 *
 * - Ses YOK: hoparlör gecikmesi görüntüden farklıdır; kişi sese göre basarsa ölçüm bozulur.
 * - Deneme başına ms gösterilmez: görevli sonucu görüp kendini "düzeltmesin" (ölçüm yanlı olur).
 * - İlk 3 deneme ısınmadır, sayılmaz; aykırı basışlar ayıklanır, ortanca alınır.
 */

const WARMUP = 3;
const MEASURE = 10;
const TOTAL = WARMUP + MEASURE;
/** topun çizgiye ulaşma süresi (oyundaki orta duraklara yakın) */
const TRAVEL = 1300;
/** iki deneme arası boşluk */
const GAP = 900;
const PERIOD = TRAVEL + GAP;
/** bu pencerenin dışındaki basışlar sayılmaz (ms) */
const ACCEPT = 350;
const FIRST_DELAY = 900;

// iz geometrisi (px, 1920×1080 sahne içinde)
const TRACK_H = 760;
const LINE_Y = 150; // hedef çizgisi (iz içinde, üstten)
const START_Y = 700; // topun çıkış noktası
const BALL = 56;

type Phase = 'intro' | 'run' | 'done';

export interface CalibrationResult {
  /** ölçülen ortanca sapma (ms, + = geç) */
  median: number;
  /** ortanca mutlak sapma (dağılım) */
  mad: number;
  /** sayılan ölçüm adedi */
  count: number;
  /** önerilen telafi (0…MAX) */
  suggested: number;
}

const medianOf = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Isınma dışındaki ölçümlerden ortanca ve dağılım; aykırı basışlar (dikkat dağılması) ayıklanır */
export function analyze(samples: (number | null)[]): CalibrationResult | null {
  const raw = samples.slice(WARMUP).filter((v): v is number => v !== null);
  if (raw.length < 6) return null;
  const m0 = medianOf(raw);
  const mad0 = medianOf(raw.map((v) => Math.abs(v - m0)));
  const kept = raw.filter((v) => Math.abs(v - m0) <= Math.max(60, 3 * mad0));
  const median = medianOf(kept);
  const mad = medianOf(kept.map((v) => Math.abs(v - median)));
  return { median, mad, count: kept.length, suggested: Math.max(0, Math.min(MAX_INPUT_OFFSET, Math.round(median))) };
}

interface Props {
  current: number;
  onSave: (offsetMs: number) => void;
  onClose: () => void;
}

export function LatencyCalibration({ current, onSave, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [samples, setSamples] = useState<(number | null)[]>([]);
  const [trial, setTrial] = useState(0);
  const ballRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const run = useRef({ startAt: 0, samples: [] as (number | null)[] });

  const start = () => {
    run.current = { startAt: performance.now() + FIRST_DELAY, samples: Array(TOTAL).fill(null) };
    setSamples(run.current.samples.slice());
    setTrial(0);
    setPhase('run');
  };

  // açılışta odaktaki buton SPACE ile tetiklenmesin
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  // SPACE: girişte testi başlatır, test sırasında en yakın çizgi anına göre sapmayı kaydeder
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (e.repeat) return;
      if (phase === 'intro') {
        start();
        return;
      }
      if (phase !== 'run') return;
      const r = run.current;
      const k = Math.round((e.timeStamp - r.startAt - TRAVEL) / PERIOD);
      if (k < 0 || k >= TOTAL || r.samples[k] !== null) return;
      const d = e.timeStamp - (r.startAt + k * PERIOD + TRAVEL);
      if (Math.abs(d) > ACCEPT) return;
      r.samples[k] = d;
      setSamples(r.samples.slice());
      // basış anında çizgi kısa süre parlar (sapma sayısı gösterilmez)
      const ln = lineRef.current;
      if (ln) {
        ln.style.opacity = '1';
        window.setTimeout(() => (ln.style.opacity = '0.55'), 120);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // top hareketi: kare başına doğrudan DOM (React render'ı yok); zaman ölçeği basışlarla aynı (performance.now)
  useEffect(() => {
    if (phase !== 'run') return;
    let raf = 0;
    let shownTrial = -1;
    const tick = (now: number) => {
      const r = run.current;
      const el = ballRef.current;
      const t = now - r.startAt;
      const k = Math.floor(t / PERIOD);
      if (k >= TOTAL) {
        setPhase('done');
        return;
      }
      if (el) {
        const u = k < 0 ? 0 : (t - k * PERIOD) / TRAVEL;
        const visible = k >= 0 && u <= 1.2;
        el.style.opacity = visible ? '1' : '0';
        if (visible) el.style.transform = `translate(-50%, ${START_Y + (LINE_Y - START_Y) * ease(u) - BALL / 2}px)`;
      }
      if (k >= 0 && k !== shownTrial) {
        shownTrial = k;
        setTrial(k);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const result = phase === 'done' ? analyze(samples) : null;
  const warm = trial < WARMUP;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/90">
      <div className="flex h-[960px] w-[1500px] gap-10 rounded-3xl border border-neon-blue/40 bg-space-800 p-10">
        {/* iz */}
        <div className="relative w-[420px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-space-900" style={{ height: TRACK_H }}>
          <div ref={lineRef} className="absolute left-0 right-0 h-[6px] bg-neon-green transition-opacity duration-100" style={{ top: LINE_Y - 3, opacity: 0.55, boxShadow: '0 0 24px rgba(46,213,115,.9)' }} />
          <div className="absolute right-3 font-bold text-[15px] text-neon-green/80" style={{ top: LINE_Y - 30 }}>
            HEDEF
          </div>
          <div ref={ballRef} className="absolute left-1/2 top-0 rounded-full" style={{ width: BALL, height: BALL, opacity: 0, background: 'radial-gradient(circle at 35% 30%, #fff, #ffd32a 55%, #ff7a00)', boxShadow: '0 0 30px rgba(255,211,42,.8)' }} />
        </div>

        {/* açıklama / durum / sonuç */}
        <div className="flex min-w-0 flex-1 flex-col text-white">
          <div className="text-[34px] font-bold italic text-neon-blue">Ekran Gecikmesi Kalibrasyonu</div>

          {phase === 'intro' && (
            <div className="mt-6 space-y-4 text-[20px] leading-relaxed text-white/75">
              <p>Bu ekran (TV / monitör) görüntüyü geç gösterebilir; oyuncu roketi geç gördüğü için geç basar. Bu test o gecikmeyi ölçer ve oyunda telafi eder.</p>
              <ol className="list-decimal space-y-2 pl-6">
                <li>Kioskta oyuncunun duracağı yerde durun, oyunda kullanılan SPACE tuşunu / butonunu kullanın.</li>
                <li>Sarı top yükselir: <b className="text-neon-green">hedef çizgisine değdiği anda</b> SPACE'e basın.</li>
                <li>{TOTAL} deneme ({WARMUP} ısınma + {MEASURE} ölçüm), yaklaşık {Math.round((FIRST_DELAY + TOTAL * PERIOD) / 1000)} saniye. Test sessizdir: yalnızca görüntüye bakın.</li>
              </ol>
              <p className="text-[17px] text-white/50">İpucu: Önce TV menüsünden "Oyun Modu"nu (Game Mode) açın; kalan gecikmeyi bu test kapatır. Mümkünse iki kişi ölçsün, sonuçlar yakınsa kaydedin.</p>
              <div className="pt-4">
                <button onClick={start} className="rounded-xl border border-neon-green bg-neon-green/20 px-8 py-4 text-[24px] font-bold text-neon-green hover:bg-neon-green/30">
                  SPACE ile Başlat
                </button>
              </div>
            </div>
          )}

          {phase === 'run' && (
            <div className="mt-6">
              <div className="text-[28px] font-bold">{warm ? `Isınma ${trial + 1}/${WARMUP}` : `Ölçüm ${trial - WARMUP + 1}/${MEASURE}`}</div>
              <div className="mt-2 text-[20px] text-white/60">Top yeşil çizgiye değdiği anda SPACE.</div>
              <div className="mt-8 flex flex-wrap gap-3">
                {samples.map((s, i) => (
                  <div
                    key={i}
                    className={`h-8 w-8 rounded-full border-2 ${i < WARMUP ? 'border-white/30' : 'border-neon-blue'} ${s !== null ? (i < WARMUP ? 'bg-white/40' : 'bg-neon-blue') : ''} ${i === trial ? 'ring-4 ring-neon-orange/60' : ''}`}
                  />
                ))}
              </div>
              <div className="mt-3 text-[15px] text-white/40">Boş kalan daireler: o denemede basış yok ya da çok uzak (sayılmaz).</div>
            </div>
          )}

          {phase === 'done' && (
            <div className="mt-6 space-y-5 text-[20px]">
              {result ? (
                <>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
                    <div className="text-white/60">Ölçülen ortalama sapma</div>
                    <div className="text-[64px] font-bold italic text-neon-gold">
                      {result.median >= 0 ? '+' : '−'}
                      {Math.abs(Math.round(result.median))} ms
                    </div>
                    <div className="text-white/50">
                      dağılım ±{Math.round(result.mad)} ms · {result.count}/{MEASURE} ölçüm sayıldı
                    </div>
                  </div>
                  {result.mad > 35 && <div className="rounded-xl bg-neon-orange/20 px-4 py-3 font-bold text-neon-orange">Ölçümler dağınık: dikkatle tekrar ölçmeniz önerilir.</div>}
                  {result.median < 0 && <div className="rounded-xl bg-white/10 px-4 py-3 text-white/70">Ekran gecikmesi algılanmadı (basışlar ortalamada erken). Telafi 0 ms önerilir.</div>}
                  <div className="text-[22px]">
                    Mevcut telafi: <b>{current} ms</b> → Önerilen: <b className="text-neon-green">{result.suggested} ms</b>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      onClick={() => {
                        onSave(result.suggested);
                        onClose();
                      }}
                      className="rounded-xl border border-neon-green bg-neon-green/20 px-6 py-3 text-[20px] font-bold text-neon-green hover:bg-neon-green/30"
                    >
                      Önerileni Kaydet ({result.suggested} ms)
                    </button>
                    <button onClick={start} className="rounded-xl border border-neon-blue px-6 py-3 text-[20px] font-bold text-neon-blue hover:bg-neon-blue/15">
                      Tekrar Ölç
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl bg-neon-red/20 px-4 py-3 font-bold text-neon-red">Yeterli ölçüm yok (en az 6 geçerli basış gerekli). Tekrar deneyin.</div>
                  <button onClick={start} className="rounded-xl border border-neon-blue px-6 py-3 text-[20px] font-bold text-neon-blue hover:bg-neon-blue/15">
                    Tekrar Ölç
                  </button>
                </>
              )}
            </div>
          )}

          <div className="mt-auto flex justify-end">
            <button onClick={onClose} className="rounded-xl border border-white/20 px-6 py-3 text-[18px] font-bold text-white/70 hover:bg-white/10">
              Kapat (kaydetmeden)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

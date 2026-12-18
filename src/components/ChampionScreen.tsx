import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { sceneBus } from '../game/bus';
import { DEFAULT_STAGES } from '../lib/defaults';
import type { PlayLog, Settings } from '../lib/types';
import { frame } from '../three/frame';
import { PrizeStage } from '../three/PrizeStage';
import { PinPad } from './PinPad';
import { PrizeIcon } from './PrizeIcon';
import { webglAvailable } from '../lib/recovery';

interface Props {
  settings: Settings;
  log: PlayLog;
  /** yalnızca görevli onayından sonra çağrılır */
  onDone: () => void;
}

const HOLD_MS = 3000;

/** Şampiyon kutlaması bu kayda uygulanır mı? (yedek/teselli ödülleri hariç) */
export function isChampionLog(settings: Settings, log: PlayLog | null) {
  if (!log || log.backup || !log.prizeStage || settings.championFrom === 0) return false;
  return log.prizeStage >= settings.championFrom;
}

/**
 * Büyük ödül (Durak 7/8) Şampiyon Kutlama & Fotoğraf Ekranı.
 * - Otomatik sıfırlama YOK: ekran görevli onayına kadar sabit kalır (fotoğraf + ödül teslimi için).
 * - SPACE ve diğer oyun tuşları bu ekranı kapatmaz.
 * - Sağ alttaki görevli butonu → yönetici PIN'i veya 3 sn basılı tutma onayı → yeni oyuncuya geçiş.
 * - 3D sahne: altın hale, sürekli konfeti yağmuru ve periyodik havai fişekler (sceneBus.champion).
 */
export function ChampionScreen({ settings, log, onDone }: Props) {
  const [gate, setGate] = useState(false);
  const stage = settings.stages[log.prizeStage! - 1];
  const idx = log.prizeStage! - 1;
  const when = new Date(log.ts);
  const date = when.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
  const time = when.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  // 3D kutlama: hale + konfeti yağmuru + havai fişek
  useEffect(() => {
    sceneBus.champion = true;
    let n = 0;
    const iv = window.setInterval(() => {
      if (sceneBus.paused) return; // ESC menüsü açıkken havai fişek yok
      const side = n++ % 2 ? 1 : -1;
      sceneBus.emit({ type: 'firework', x: side * (1.5 + Math.random() * 3), y: frame.focusY + 0.8 + Math.random() * 3.2, z: -1.5 - Math.random() * 2 });
    }, 650);
    return () => {
      clearInterval(iv);
      sceneBus.champion = false;
    };
  }, []);

  // SPACE / Enter bu ekranı kapatmaz; sayfanın kaymasını da engelle
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Enter') e.preventDefault();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  // görevli penceresi 30 sn işlem görmezse kapanır (kutlama ekranı açık kalır)
  useEffect(() => {
    if (!gate) return;
    const t = window.setTimeout(() => setGate(false), 30_000);
    return () => clearTimeout(t);
  }, [gate]);

  const showModel = webglAvailable() && !stage.image && stage.icon === DEFAULT_STAGES[idx]?.icon;

  return (
    <div className="absolute inset-0 z-20 overflow-hidden" style={{ background: 'radial-gradient(ellipse at 50% 50%, rgba(30,27,75,0.15), rgba(12,10,40,0.7))' }}>
      {/* dönen altın ışık huzmeleri */}
      <motion.div
        className="absolute left-1/2 top-1/2 h-[2800px] w-[2800px] -ml-[1400px] -mt-[1400px]"
        style={{ background: 'repeating-conic-gradient(rgba(255,211,42,.30) 0deg 8deg, transparent 8deg 20deg)', maskImage: 'radial-gradient(circle, black 0%, transparent 58%)', WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 58%)' }}
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 40, ease: 'linear' }}
      />

      {/* altın ışıma: ışın hüzmelerinin merkezinde nabız gibi atan parıltı (görevli onayı katmanının altında kalır) */}
      <motion.div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[1600px] w-[1600px] -ml-[800px] -mt-[800px] rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(255,226,120,.6) 0%, rgba(255,165,2,.2) 32%, rgba(56,240,255,.06) 50%, transparent 66%)' }}
        animate={{ scale: [0.9, 1.08, 0.9], opacity: [0.7, 1, 0.7] }}
        transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut' }}
      />

      <div className="absolute inset-0 flex items-center justify-center">
        <motion.div
          initial={{ scale: 0.2, y: 420, rotate: -10 }}
          animate={{ scale: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 13 }}
          className="relative w-[1240px] rounded-[56px] p-[10px]"
          style={{ background: 'linear-gradient(135deg, #fff3b0, #ffd32a 35%, #ffa502 65%, #fff3b0)', boxShadow: '0 0 90px rgba(255,211,42,.55), 0 50px 90px -20px rgba(12,10,40,.8)' }}
        >
          <div className="rounded-[48px] bg-[#16133f] px-16 pb-12 pt-20 text-center">
            {/* başlık kurdelesi */}
            <motion.div
              initial={{ scale: 0, rotate: -8 }}
              animate={{ scale: [1, 1.04, 1], rotate: -2 }}
              transition={{ scale: { delay: 0.6, repeat: Infinity, duration: 1.6, ease: 'easeInOut' }, rotate: { delay: 0.25, type: 'spring', stiffness: 380, damping: 11 } }}
              className="absolute -top-16 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-14 py-5 font-display text-[78px] font-bold leading-none text-[#1e1b4b]"
              style={{ background: 'linear-gradient(180deg, #fff7c2, #ffd32a 55%, #ffb300)', boxShadow: 'inset 0 -9px 0 rgba(160,100,0,.35), 0 18px 34px -10px rgba(12,10,40,.7)' }}
            >
              👑 INDIE CORE ŞAMPİYONU!
            </motion.div>

            {log.player && <div className="mt-2 font-display text-[44px] font-bold text-white">{log.player}</div>}

            <div className="mt-6 flex items-center justify-center gap-12">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1, y: [0, -14, 0] }}
                transition={{ scale: { delay: 0.4, type: 'spring', stiffness: 300, damping: 10 }, y: { repeat: Infinity, duration: 1.6, ease: 'easeInOut' } }}
                className="grid h-[300px] w-[300px] shrink-0 place-items-center rounded-full"
                style={{ background: 'radial-gradient(circle, #fff7c2, #ffd32a 60%, #ffa502)', boxShadow: '0 0 60px rgba(255,211,42,.7), 0 12px 0 #c98a00' }}
              >
                {showModel ? <PrizeStage index={idx} size={320} pedestal={log.prizeStage === 8} speed={0.9} /> : <PrizeIcon stage={stage} index={idx} size={220} />}
              </motion.div>
              <div className="min-w-0 max-w-[700px] text-left">
                <div className="inline-block rounded-full bg-gold px-5 py-1.5 font-display text-[24px] font-bold text-[#1e1b4b]">{log.summit ? 'ZİRVE · ' : ''}Durak {log.prizeStage} Büyük Ödülü</div>
                <div className="mt-3 font-display text-[84px] font-bold leading-[1] text-white" style={{ textShadow: '0 6px 0 rgba(0,0,0,.35)' }}>
                  {stage.prize}
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <span className="rounded-2xl bg-white/10 px-4 py-2 font-display text-[28px] font-bold text-white">📅 {date}</span>
                  <span className="rounded-2xl bg-white/10 px-4 py-2 font-display text-[28px] font-bold text-white">🕒 {time}</span>
                  <span className="rounded-2xl bg-white/10 px-4 py-2 font-display text-[28px] font-bold tracking-[0.12em] text-gold">{log.id.toUpperCase()}</span>
                </div>
              </div>
            </div>

            <div className="mt-9 font-display text-[34px] font-bold text-gold">📸 Fotoğraf zamanı! Ödülünü almak için görevliyi çağır.</div>
          </div>
        </motion.div>
      </div>

      {/* görevli butonu (küçük, sağ alt) */}
      <button
        onClick={() => setGate(true)}
        className="absolute bottom-6 right-6 z-30 rounded-xl border border-white/25 bg-black/40 px-4 py-2 font-display text-[15px] font-bold tracking-wide text-white/70 hover:bg-black/60"
      >
        GÖREVLİ ONAYI: YENİ OYUNCUYA GEÇ
      </button>

      {gate && <PinPad title="GÖREVLİ ONAYI" onSuccess={() => onDone()} onCancel={() => setGate(false)} extra={<HoldToConfirm onConfirm={onDone} />} />}
    </div>
  );
}

/** 3 saniye basılı tutarak onay (PIN'e alternatif) */
function HoldToConfirm({ onConfirm }: { onConfirm: () => void }) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = useRef(0);

  const stop = () => {
    cancelAnimationFrame(raf.current);
    setP(0);
  };
  const begin = () => {
    start.current = performance.now();
    const loop = () => {
      const v = Math.min(1, (performance.now() - start.current) / HOLD_MS);
      setP(v);
      if (v >= 1) onConfirm();
      else raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <div className="mt-5">
      <div className="mb-2 text-[15px] text-white/50">veya</div>
      <button
        onPointerDown={begin}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        className="relative w-full overflow-hidden rounded-xl border-2 border-neon-green/60 py-4 text-[20px] font-bold text-neon-green"
      >
        <span className="absolute inset-y-0 left-0 bg-neon-green/30" style={{ width: `${p * 100}%` }} />
        <span className="relative">{p > 0 ? `Basılı tut… ${Math.ceil((1 - p) * 3)} sn` : '3 sn BASILI TUT → Onayla'}</span>
      </button>
    </div>
  );
}

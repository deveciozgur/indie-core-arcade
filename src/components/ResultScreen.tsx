import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { PlayLog, Settings } from '../lib/types';
import { DEFAULT_STAGES } from '../lib/defaults';
import { todayTop } from '../lib/leaderboard';
import { sceneBus } from '../game/bus';
import { frame } from '../three/frame';
import { PrizeStage } from '../three/PrizeStage';
import { PrizeIcon } from './PrizeIcon';
import { webglAvailable } from '../lib/recovery';

interface Props {
  settings: Settings;
  log: PlayLog;
  onDone: () => void;
}

const CONFETTI = ['#ff4757', '#ffa502', '#ffd32a', '#2ed573', '#00d2d3', '#6c5ce7', '#f472b6', '#ffffff'];
/** konfetilerin düşmeye başlama aralığı ve eklenme adımı (sn) */
const CONFETTI_SPREAD = 2.2;
const CONFETTI_STEP = 0.1;

/** Oyun sonu: yaylı animasyonla fırlayan dev Ödül Kartı */
export function ResultScreen({ settings, log, onDone, paused = false }: Props & { paused?: boolean }) {
  const total = settings.resultTimeoutSec;
  const [left, setLeft] = useState(total);
  const [canSkip, setCanSkip] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // yedek / sürpriz havuz ödülü: durak ödülü gibi gösterilir (emoji ikonuyla)
  const stage = log.prizeStage
    ? settings.stages[log.prizeStage - 1]
    : log.backup && log.prizeName
      ? { ...settings.stages[0], prize: log.prizeName, icon: settings.backupPrize.icon, image: undefined }
      : null;
  const isConsolation = !!stage && !log.summit && !log.cashedOut && (settings.ruleMode === 'risk' || log.passed === 0);
  const gold = log.summit || (log.prizeStage ?? 0) >= 7;
  // bu oyun günün ilk 5'inde mi (rumuz girişinden sonra tabloda)
  const leaderRank = useMemo(() => {
    const i = todayTop().findIndex((e) => e.id === log.id);
    return i >= 0 ? i + 1 : null;
  }, [log.id]);

  // ödül kazanıldıysa 3D sahnede havai fişekler (büyük ödülde daha sık); ESC menüsünde durur.
  // Mevcut kıvılcım / konfeti havuzlarını kullanır (yeni nesne yok, sızıntı yok).
  useEffect(() => {
    if (!stage) return;
    let n = 0;
    const max = gold ? 12 : 6;
    const iv = window.setInterval(() => {
      if (sceneBus.paused) return;
      if (n >= max) return clearInterval(iv);
      const side = n++ % 2 ? 1 : -1;
      sceneBus.emit({ type: 'firework', x: side * (1.6 + Math.random() * 2.8), y: frame.focusY + 1 + Math.random() * 2.8, z: -1.5 - Math.random() * 2 });
    }, gold ? 520 : 800);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const skip = setTimeout(() => setCanSkip(true), 2000);
    // ESC menüsü açıkken geri sayım durur
    const iv = setInterval(() => !pausedRef.current && setLeft((v) => v - 1), 1000);
    return () => {
      clearTimeout(skip);
      clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    if (left <= 0) onDone();
  }, [left, onDone]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (canSkip && !e.repeat) onDone();
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [canSkip, onDone]);

  const confetti = useMemo(
    () =>
      Array.from({ length: stage ? (gold ? 150 : 100) : 0 }, (_, i) => ({
        x: Math.random() * 1920,
        delay: Math.random() * CONFETTI_SPREAD,
        dur: 2.4 + Math.random() * 2.4,
        rot: Math.random() * 900 - 450,
        sway: (Math.random() - 0.5) * 200,
        color: CONFETTI[i % CONFETTI.length],
        w: 12 + Math.random() * 14,
        shape: i % 3,
      })).sort((a, b) => a.delay - b.delay),
    [stage, gold],
  );

  // konfetiler tek karede değil, düşme sıralarına göre parça parça eklenir: hepsi ayrı bir GPU katmanı olduğundan
  // aynı anda oluşturulmaları ekran açılırken 35–70 ms takılma yaratıyordu (görünüm aynı)
  const [confettiAt, setConfettiAt] = useState(0);
  useEffect(() => {
    if (confettiAt >= CONFETTI_SPREAD) return;
    const id = window.setTimeout(() => setConfettiAt((v) => v + CONFETTI_STEP), CONFETTI_STEP * 1000);
    return () => clearTimeout(id);
  }, [confettiAt]);

  let headline: string;
  let headColor: string;
  if (log.summit) {
    headline = 'ZİRVEYE ULAŞTIN!';
    headColor = '#ffd32a';
  } else if (log.backup) {
    headline = 'Sürpriz Ödül!';
    headColor = '#a855f7';
  } else if (stage && isConsolation) {
    headline = 'Teselli Ödülü!';
    headColor = '#38bdf8';
  } else if (stage) {
    headline = log.cashedOut ? 'Akıllıca Seçim!' : 'TEBRİKLER!';
    headColor = '#2ed573';
  } else {
    headline = 'Bu Sefer Olmadı!';
    headColor = '#ff4757';
  }

  const sub = log.summit
    ? '8 durağın hepsini geçtin. Efsanesin!'
    : log.cashedOut
      ? `${log.passed}. durakta ödülünü aldın.`
      : log.failedAt
        ? `${log.failedAt}. durakta motor tekledi · ${log.passed} durak geçtin`
        : '';

  const edge = gold ? '#d9a800' : stage ? (isConsolation ? '#0e8fc9' : '#1fa85a') : '#d93848';

  return (
    <div className="absolute inset-0 z-20 overflow-hidden" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(30,27,75,0.35), rgba(30,27,75,0.75))' }}>
      {/* dönen ışık huzmeleri */}
      <motion.div
        className="absolute left-1/2 top-1/2 h-[2600px] w-[2600px] -ml-[1300px] -mt-[1300px]"
        style={{ background: `repeating-conic-gradient(${gold ? 'rgba(255,211,42,.35)' : 'rgba(255,255,255,.22)'} 0deg 10deg, transparent 10deg 24deg)`, maskImage: 'radial-gradient(circle, black 0%, transparent 55%)', WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 55%)' }}
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 30, ease: 'linear' }}
      />

      {/* ödülde kartın arkasında nabız gibi atan ışıma (god-ray merkezi) */}
      {stage && (
        <motion.div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[1300px] w-[1300px] -ml-[650px] -mt-[650px] rounded-full"
          style={{ background: `radial-gradient(circle, ${gold ? 'rgba(255,211,42,.55)' : 'rgba(56,240,255,.38)'} 0%, ${gold ? 'rgba(255,165,2,.18)' : 'rgba(108,92,231,.14)'} 35%, transparent 65%)` }}
          animate={{ scale: [0.92, 1.06, 0.92], opacity: [0.75, 1, 0.75] }}
          transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
        />
      )}

      {confetti.map((c, i) => c.delay < confettiAt && (
        <motion.div
          key={i}
          className="absolute top-0"
          style={{ left: c.x, width: c.shape === 2 ? c.w * 0.7 : c.w, height: c.shape === 0 ? c.w * 0.5 : c.w * 0.7, background: c.color, borderRadius: c.shape === 2 ? '50%' : 4 }}
          initial={{ y: -40, x: 0, rotate: 0 }}
          animate={{ y: 1140, x: c.sway, rotate: c.rot }}
          transition={{ duration: c.dur, repeat: Infinity, ease: 'linear' }}
        />
      ))}

      <div className="absolute inset-0 flex items-center justify-center">
        <motion.div
          initial={{ scale: 0.2, y: 400, rotate: -12 }}
          animate={{ scale: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 220, damping: 13 }}
          className="relative w-[1080px] rounded-[48px] bg-white px-14 pb-10 pt-12 text-center"
          style={{ borderBottom: `12px solid ${edge}`, boxShadow: '0 40px 80px -20px rgba(30,27,75,.6)' }}
        >
          {/* başlık kurdelesi */}
          <motion.div
            initial={{ scale: 0, rotate: -10 }}
            animate={{ scale: 1, rotate: -2 }}
            transition={{ delay: 0.2, type: 'spring', stiffness: 400, damping: 11 }}
            className="absolute -top-14 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-12 py-4 font-display text-[64px] font-bold leading-none text-white"
            style={{ background: headColor, boxShadow: `inset 0 -8px 0 rgba(0,0,0,.18), 0 14px 26px -10px rgba(30,27,75,.5)`, textShadow: '0 4px 0 rgba(30,27,75,.3)' }}
          >
            {log.summit ? '👑 ' : ''}
            {headline}
          </motion.div>

          <div className="mt-8 font-display text-[26px] font-semibold text-ink/60">{sub}</div>
          {log.score !== undefined && (
            <div className="mt-3 inline-flex items-center gap-3 rounded-full bg-[#fff7d6] px-5 py-1.5">
              <span className="font-body text-[16px] font-bold tracking-wider text-ink/55">UÇUŞ SKORU</span>
              <span className="font-display text-[30px] font-bold leading-tight text-[#d99a00]">{log.score.toLocaleString('tr-TR')}</span>
              {leaderRank && <span className="rounded-full bg-gold px-3 py-0.5 font-display text-[18px] font-bold text-ink">🏆 Günün {leaderRank}. pilotu</span>}
            </div>
          )}

          {stage ? (
            <>
              <div className="mt-6 flex items-center justify-center gap-10">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1, y: [0, -12, 0] }}
                  transition={{ scale: { delay: 0.35, type: 'spring', stiffness: 300, damping: 10 }, y: { repeat: Infinity, duration: 1.4, ease: 'easeInOut' } }}
                  className="grid h-[230px] w-[230px] shrink-0 place-items-center rounded-full"
                  style={{ background: gold ? 'radial-gradient(circle, #fff3b0, #ffd32a)' : 'radial-gradient(circle, #ffffff, #e0e7ff)', boxShadow: `0 10px 0 ${edge}` }}
                >
                  {webglAvailable() && !stage.image && stage.icon === DEFAULT_STAGES[log.prizeStage! - 1]?.icon ? <PrizeStage index={log.prizeStage! - 1} size={250} pedestal={log.prizeStage === 8} speed={0.9} /> : <PrizeIcon stage={stage} index={log.prizeStage! - 1} size={170} />}
                </motion.div>
                <div className="min-w-0 max-w-[600px] text-left">
                  <div className="inline-block rounded-full bg-[#eef1fb] px-4 py-1 font-display text-[20px] font-bold text-ink/60">{log.backup ? 'Durak ödülü tükendi · yedek ödül' : `Durak ${log.prizeStage} ödülü`}</div>
                  <div className="mt-2 font-display text-[66px] font-bold leading-[1.02] text-ink">{stage.prize}</div>
                  <div className="mt-3 inline-flex items-center gap-3 rounded-2xl bg-[#eef1fb] px-4 py-2">
                    <span className="font-body text-[16px] font-semibold text-ink/50">Ödül kodu</span>
                    <span className="font-display text-[30px] font-bold tracking-[0.15em] text-violet">{log.id.toUpperCase()}</span>
                  </div>
                </div>
              </div>
              <motion.div
                animate={{ scale: [1, 1.03, 1] }}
                transition={{ repeat: Infinity, duration: 1.2 }}
                className="mt-8 rounded-full bg-gradient-to-b from-[#ffbe3d] to-flame px-6 py-4 font-display text-[34px] font-bold text-white"
                style={{ boxShadow: 'inset 0 -7px 0 #d68600', textShadow: '0 3px 0 rgba(30,27,75,.25)' }}
              >
                Ödülünü almak için görevliye göster!
              </motion.div>
            </>
          ) : (
            <div className="mt-8 font-display text-[34px] font-semibold text-ink/70">Stamp topla, tekrar dene! 🚀</div>
          )}

          <div className="mt-7 flex items-center gap-4">
            <div className="h-4 flex-1 overflow-hidden rounded-full bg-[#eef1fb]">
              <motion.div className="h-full rounded-full" style={{ background: headColor }} initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: total, ease: 'linear' }} />
            </div>
            <div className="w-[270px] text-right font-display text-[18px] font-semibold text-ink/50">{canSkip ? 'SPACE: ana ekrana dön' : 'Ana ekrana dönülüyor…'} · {Math.max(0, left)} sn</div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

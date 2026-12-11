import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ledgerNow } from '../lib/clock';
import { startOfToday } from '../lib/store';
import type { PlayLog, Settings } from '../lib/types';
import type { Progress } from './GameScreen';
import { PrizeIcon } from './PrizeIcon';

interface Props {
  settings: Settings;
  logs: PlayLog[];
  inGame: boolean;
  progress: Progress | null;
}

function ago(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return 'Az önce';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} sa önce` : new Date(ts).toLocaleDateString('tr-TR');
}

const PILL_COLORS = ['#ff4757', '#ffa502', '#2ed573', '#00d2d3', '#6c5ce7', '#f472b6'];

export function LeftPanel({ settings, logs, inGame, progress }: Props) {
  // log zamanları defter saatiyle yazılır: "x dk önce" ve "bugün" de aynı saatle hesaplanır
  const [now, setNow] = useState(ledgerNow());
  useEffect(() => {
    const iv = setInterval(() => setNow(ledgerNow()), 15000);
    return () => clearInterval(iv);
  }, []);
  useEffect(() => setNow(ledgerNow()), [logs.length]);

  const winners = useMemo(() => logs.filter((l) => l.prizeStage || l.backup).slice(-5).reverse(), [logs]);
  const today = useMemo(() => {
    const from = startOfToday();
    const t = logs.filter((l) => l.ts >= from);
    return { plays: t.length, prizes: t.filter((l) => l.prizeStage || l.backup).length, best: t.reduce((m, l) => Math.max(m, l.passed), 0) };
  }, [logs]);

  return (
    <div className="absolute left-0 top-0 h-[1080px] w-[538px] py-7 pl-7 pr-4 flex flex-col gap-5">
      <LogoBadge settings={settings} />

      <AnimatePresence mode="wait">
        {inGame && progress ? (
          <motion.div
            key="flight"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="shrink-0 rounded-[26px] p-6"
            // koyu neon cam kart (oyun HUD'u ile aynı dil)
            style={{ background: 'rgba(7, 9, 19, 0.72)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', border: '1.5px solid rgba(56,240,255,.5)', boxShadow: '0 0 22px rgba(56,240,255,.18), inset 0 1px 0 rgba(255,255,255,.08), 0 18px 30px -14px rgba(0,0,0,.6)' }}
          >
            <div className="font-display text-[24px] font-bold text-white">🚀 Canlı Uçuş</div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Stat label="DURAK" value={`${Math.min(progress.stageIdx + 1, 8)}/8`} color="#38f0ff" />
              <Stat label="KOMBO" value={progress.combo > 1 ? `x${progress.combo}` : '—'} color="#ffa502" />
              <Stat
                label="SON VURUŞ"
                value={progress.lastDiff === null ? '—' : `${progress.lastDiff >= 0 ? '+' : '−'}${Math.abs(Math.round(progress.lastDiff))}`}
                unit={progress.lastDiff === null ? '' : 'ms'}
                color={progress.failed ? '#ff4757' : '#2ed573'}
              />
            </div>
            <div className="mt-3 flex items-baseline justify-between rounded-2xl border border-[#ffd32a]/30 bg-[#ffd32a]/10 px-4 py-2">
              <span className="font-body text-[13px] font-bold tracking-wider text-white/55">UÇUŞ SKORU</span>
              <motion.span key={progress.score} initial={{ scale: 1.35 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }} className="font-display text-[34px] font-bold leading-tight text-[#ffd32a]" style={{ textShadow: '0 0 12px rgba(255,211,42,.45)' }}>
                {progress.score.toLocaleString('tr-TR')}
              </motion.span>
            </div>
            {progress.player && (
              <div className="mt-3 font-body text-[18px] text-white/60">
                Pilot: <b className="text-white">{progress.player}</b>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div key="howto" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} className="shrink-0 flex flex-col gap-3">
            <div className="pl-1 font-display text-[28px] font-bold text-white text-outline">Nasıl Oynanır?</div>
            <Step n={1} title="Stantları Gez" desc="Finalist stüdyoları ziyaret et" color="#38bdf8" edge="#0ea5e9" icon={<IconMap />} />
            <Step n={2} title="Stamp Topla" desc="Takip: 1 stamp · Feedback: 2 stamp" color="#6c5ce7" edge="#5243c9" icon={<IconStamp />} />
            <Step n={3} title="Spacebar'a Bas!" desc="Hedefe girince bas, zirveye tırman" color="#ff4757" edge="#d93848" icon={<IconKey />} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* canlı akış */}
      <div className="min-h-0 flex-1 flex flex-col">
        <div className="flex items-center gap-3 pl-1">
          <span className="relative flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-coral opacity-75" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-coral" />
          </span>
          <div className="font-display text-[28px] font-bold text-white text-outline">Son Kazananlar</div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 shrink-0">
          <MiniStat label="Bugün oyun" value={today.plays} color="#38bdf8" />
          <MiniStat label="Bugün ödül" value={today.prizes} color="#2ed573" />
          <MiniStat label="En yüksek" value={`${today.best}. durak`} color="#ffa502" />
        </div>
        <div className="mt-3 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
          <AnimatePresence initial={false}>
            {winners.length === 0 && (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-full bg-white px-5 py-3 font-display text-[20px] font-semibold text-ink shadow-lg">
                ✨ İlk kazanan sen ol!
              </motion.div>
            )}
            {winners.map((l, idx) => {
              const st = l.backup ? { ...settings.stages[0], prize: l.prizeName ?? '', icon: settings.backupPrize.icon, image: undefined } : settings.stages[l.prizeStage! - 1];
              const big = (l.prizeStage ?? 0) >= 7;
              const col = big ? '#ffd32a' : PILL_COLORS[((l.prizeStage ?? 6) - 1) % PILL_COLORS.length];
              return (
                <motion.div
                  key={l.id}
                  layout
                  initial={{ opacity: 0, x: -80, scale: 0.6 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 18, delay: idx === 0 ? 0.05 : 0 }}
                  className="shrink-0 flex items-center gap-3 rounded-full bg-white py-1.5 pl-1.5 pr-5"
                  style={{ boxShadow: `0 5px 0 ${col}, 0 12px 20px -8px rgba(30,27,75,.35)` }}
                >
                  <div className="grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full" style={{ background: `${col}26` }}>
                    {st && <PrizeIcon stage={st} index={l.backup ? undefined : l.prizeStage! - 1} size={40} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-[19px] font-bold text-ink">🎉 {l.prizeName} kazanıldı!</div>
                    <div className="font-body text-[14px] font-medium text-ink/50">
                      {ago(l.ts, now)}
                      {l.player ? ` · ${l.player}` : ''} · {l.passed} durak
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/** Kabarık 3D buton görünümlü logo rozeti */
function LogoBadge({ settings }: { settings: Settings }) {
  const head = settings.title;
  const tail = settings.subtitle;
  return (
    <motion.div
      className="relative shrink-0 rounded-[34px] border-b-[10px] border-[#c2304a] bg-gradient-to-b from-[#ff6b78] to-[#ff4757] px-7 pb-5 pt-4"
      style={{ boxShadow: '0 18px 30px -12px rgba(30,27,75,.5), inset 0 4px 0 rgba(255,255,255,.35)' }}
      animate={{ rotate: [-1, 1, -1] }}
      transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }}
    >
      <div className="absolute left-6 right-24 top-2 h-3 rounded-full bg-white/35" />
      <div className="flex items-center gap-4">
        <div className="grid h-[84px] w-[84px] shrink-0 place-items-center rounded-full bg-white" style={{ boxShadow: '0 5px 0 #ffd32a' }}>
          <svg width="56" height="56" viewBox="0 0 64 64">
            <path d="M32 4c12 8 14 24 10 40H22C18 28 20 12 32 4z" fill="#ffffff" stroke="#e1e6f5" strokeWidth="2" />
            <path d="M32 4c6 4 10 10 11 16H21c1-6 5-12 11-16z" fill="#ff4757" />
            <circle cx="32" cy="28" r="6" fill="#00d2d3" stroke="#ffffff" strokeWidth="2.5" />
            <path d="M22 34l-9 12 9-2zM42 34l9 12-9-2z" fill="#ff4757" />
            <ellipse cx="32" cy="52" rx="6" ry="8" fill="#ffa502" />
            <ellipse cx="32" cy="50" rx="3" ry="5" fill="#ffd32a" />
          </svg>
        </div>
        <div className="min-w-0">
          <div className="font-display text-[54px] font-bold leading-[0.9] text-white" style={{ textShadow: '0 5px 0 #c2304a' }}>
            {head}
          </div>
          {tail && (
            <div className="font-display text-[42px] font-bold leading-[1] text-[#ffd32a]" style={{ textShadow: '0 4px 0 #c2304a' }}>
              {tail}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="rounded-full bg-white/25 px-3 py-1 font-display text-[16px] font-semibold tracking-wider text-white">{settings.domain}</span>
        <span className="font-display text-[18px] font-bold text-white">{settings.tagline}</span>
      </div>
    </motion.div>
  );
}

function Stat({ label, value, unit, color }: { label: string; value: string; unit?: string; color: string }) {
  return (
    <div className="rounded-2xl border px-3 py-2.5" style={{ background: `${color}14`, borderColor: `${color}40` }}>
      <div className="font-body text-[13px] font-bold tracking-wider text-white/55">{label}</div>
      {/* değer değişince mikro ölçek "pop" */}
      <motion.div key={value} initial={{ scale: 1.3 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 520, damping: 15 }} className="origin-left font-display text-[34px] font-bold leading-tight" style={{ color, textShadow: `0 0 12px ${color}55` }}>
        {value}
        {unit && <span className="text-[17px] text-white/45"> {unit}</span>}
      </motion.div>
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="rounded-2xl bg-white px-3 py-2" style={{ boxShadow: `0 4px 0 ${color}` }}>
      <div className="font-display text-[26px] font-bold leading-none" style={{ color }}>
        {value}
      </div>
      <div className="mt-1 font-body text-[12px] font-semibold text-ink/50">{label}</div>
    </div>
  );
}

function Step({ n, title, desc, icon, color, edge }: { n: number; title: string; desc: string; icon: ReactNode; color: string; edge: string }) {
  return (
    <div className="card3d flex items-center gap-4 px-4 py-3" style={{ ['--edge' as string]: edge }}>
      <div className="grid h-[64px] w-[64px] shrink-0 place-items-center rounded-[20px]" style={{ background: color, boxShadow: `inset 0 -5px 0 ${edge}` }}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-display text-[26px] font-bold leading-tight text-ink">{title}</div>
        <div className="font-body text-[15px] font-medium text-ink/55">{desc}</div>
      </div>
      <div className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full font-display text-[26px] font-bold text-white" style={{ background: color, boxShadow: `0 4px 0 ${edge}` }}>
        {n}
      </div>
    </div>
  );
}

function IconMap() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38">
      <path d="M19 3c-7 0-12 5-12 12 0 9 12 20 12 20s12-11 12-20c0-7-5-12-12-12z" fill="#ffffff" />
      <circle cx="19" cy="15" r="5" fill="#38bdf8" />
    </svg>
  );
}
function IconStamp() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38">
      <rect x="13" y="3" width="12" height="13" rx="6" fill="#ffffff" />
      <rect x="6" y="16" width="26" height="10" rx="5" fill="#ffffff" />
      <rect x="6" y="29" width="26" height="5" rx="2.5" fill="#ffd32a" />
    </svg>
  );
}
function IconKey() {
  return (
    <svg width="42" height="38" viewBox="0 0 42 38">
      <rect x="3" y="12" width="36" height="16" rx="7" fill="#c2304a" />
      <rect x="3" y="9" width="36" height="15" rx="7" fill="#ffffff" />
      <rect x="12" y="15" width="18" height="3.5" rx="1.75" fill="#ff4757" />
    </svg>
  );
}

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { telemetry } from '../game/engine';
import { cooldownLeftMs } from '../lib/store';
import type { PlayLog, Settings } from '../lib/types';
import type { Progress } from './GameScreen';
import { DEFAULT_STAGES } from '../lib/defaults';
import { Prize3D } from '../three/Prize3D';
import { PrizeIcon } from './PrizeIcon';
import { webglAvailable } from '../lib/recovery';

interface Props {
  settings: Settings;
  logs: PlayLog[];
  progress: Progress | null;
  inGame: boolean;
}

const LEVEL_COLORS = ['#38bdf8', '#00d2d3', '#2ed573', '#a3cb38', '#ffa502', '#ff6b78', '#6c5ce7', '#ffd32a'];
const LEVEL_EDGES = ['#0e8fc9', '#00a3a4', '#1fa85a', '#7f9e26', '#d68600', '#d93848', '#5243c9', '#d9a800'];

/** Sağ panel: aşağıdan yukarı 8 dokunsal ödül kartı + roket irtifa rayı */
export function PrizeTower({ settings, logs, progress, inGame }: Props) {
  // büyük ödül zaman kilidi göstergesi (dakikada bir tazelenir)
  const [, setTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setTick((x) => x + 1), 30_000);
    return () => clearInterval(iv);
  }, []);
  const stages = settings.stages;
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const railRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState(0);

  // Bekleme modunda kule kendini tanıtır: kartlar sırayla zıplar
  useEffect(() => {
    if (inGame) return;
    const iv = setInterval(() => setSpot((s) => (s + 1) % stages.length), 1400);
    return () => clearInterval(iv);
  }, [inGame, stages.length]);

  // İrtifa göstergesi: roket yüksekliği kart merkezleriyle senkron.
  // Kart konumları en fazla 250 ms'de bir ölçülür (her karede 9 getBoundingClientRect yerine), stil yalnızca değişince
  // yazılır ve bekleme ekranında gösterge hedefe oturunca döngü durur (sonraki kart vurgusunda yeniden başlar).
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let pts: number[] = [];
    let measuredAt = -Infinity;
    let lastY = NaN;
    let lastFill = NaN;
    let railH = 0;
    let lastAt = 0;
    const loop = (now: number) => {
      // en fazla ~60 kez/sn güncelle (yüksek yenilemeli ekranda her yenilemede DOM yazmaya gerek yok)
      if (lastAt && now - lastAt < 14) {
        raf = requestAnimationFrame(loop);
        return;
      }
      const dtMs = lastAt ? Math.min(100, now - lastAt) : 16.7;
      lastAt = now;
      const rail = railRef.current;
      const marker = markerRef.current;
      if (rail && marker) {
        const flying = inGame && telemetry.active;
        const target = flying ? telemetry.altitude * stages.length : inGame ? 0 : spot + 1;
        // gösterge hedefe oturdu ve uçuş yok (bekleme, sonuç, şampiyon ekranı): ölçüm ve yazım yapılmaz.
        // Bekleme ekranında döngü durur (sonraki kart vurgusunda yeniden başlar); oyun ekranlarında yeni uçuşu bekler.
        if (!flying && pts.length > 0 && Math.abs(target - shown) < 0.002) {
          if (!inGame) return;
          raf = requestAnimationFrame(loop);
          return;
        }
        if (now - measuredAt > 250 || pts.length === 0) {
          measuredAt = now;
          const rr = rail.getBoundingClientRect();
          railH = rail.offsetHeight;
          const scale = rr.height / railH || 1;
          pts = [railH];
          for (const el of cardRefs.current) {
            if (!el) continue;
            const r = el.getBoundingClientRect();
            pts.push((r.top + r.height / 2 - rr.top) / scale);
          }
        }
        // kare hızından bağımsız yumuşatma (60 FPS'te kare başına %18)
        shown += (target - shown) * (1 - Math.pow(0.82, dtMs / 16.7));
        const k = Math.max(0, Math.min(pts.length - 1.001, shown));
        const i = Math.floor(k);
        const y = pts[i] + (pts[i + 1] - pts[i]) * (k - i);
        if (Math.abs(y - lastY) > 0.05 || Number.isNaN(lastY)) {
          lastY = y;
          marker.style.transform = `translateY(${y}px)`;
        }
        // ray yüksekliği ölçümden okunur: stil yazdıktan sonra offsetHeight okumak her karede düzen hesabı yaptırırdı
        const fill = Math.max(0, railH - y);
        if (fillRef.current && (Math.abs(fill - lastFill) > 0.05 || Number.isNaN(lastFill))) {
          lastFill = fill;
          fillRef.current.style.height = `${fill}px`;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [inGame, spot, stages.length]);

  return (
    <div className="absolute left-[1344px] top-0 h-[1080px] w-[576px] py-7 pr-7 pl-3 flex flex-col">
      <div className="flex items-end justify-between shrink-0 pl-12">
        <div className="font-display text-[40px] font-bold leading-none text-white text-outline">Ödül Basamakları</div>
        <div className="rounded-full bg-ink/60 px-3 py-1 font-display text-[15px] font-semibold text-white">{settings.ruleMode === 'safe' ? 'Mod A · Güvenli' : 'Mod B · Ya Hep Ya Hiç'}</div>
      </div>

      <div className="relative mt-4 flex-1 min-h-0 flex">
        {/* irtifa rayı */}
        <div ref={railRef} className="relative w-12 shrink-0">
          <div className="absolute left-1/2 top-0 bottom-0 w-[12px] -translate-x-1/2 rounded-full bg-white/35" />
          <div ref={fillRef} className="absolute left-1/2 bottom-0 w-[12px] -translate-x-1/2 rounded-full" style={{ background: 'linear-gradient(to top, #ff4757, #ffa502, #ffd32a, #2ed573, #00d2d3)' }} />
          <div ref={markerRef} className="absolute left-0 top-0 w-12 will-change-transform">
            <div className="-translate-y-1/2 flex justify-center">
              <div className="grid h-[46px] w-[46px] place-items-center rounded-full bg-white" style={{ boxShadow: '0 4px 0 #ff4757, 0 8px 14px rgba(30,27,75,.3)' }}>
                <svg width="30" height="30" viewBox="0 0 64 64">
                  <path d="M32 4c12 8 14 24 10 40H22C18 28 20 12 32 4z" fill="#ffffff" stroke="#dfe5f7" strokeWidth="3" />
                  <path d="M32 4c6 4 10 10 11 16H21c1-6 5-12 11-16z" fill="#ff4757" />
                  <circle cx="32" cy="28" r="6" fill="#00d2d3" />
                  <path d="M22 34l-9 12 9-2zM42 34l9 12-9-2z" fill="#ff4757" />
                  <ellipse cx="32" cy="52" rx="6" ry="9" fill="#ffa502" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col-reverse gap-3">
          {stages.map((st, i) => {
            const top = i === stages.length - 1;
            const out = st.stock <= 0;
            const passed = inGame && progress ? i < progress.passed : false;
            const active = inGame && progress ? i === progress.stageIdx && !passed && !progress.failed : !inGame && i === spot;
            const failed = !!(inGame && progress?.failed && i === progress.stageIdx);
            const lc = LEVEL_COLORS[i];
            const le = LEVEL_EDGES[i];
            const ring = active ? (inGame ? '#ffd32a' : '#2ed573') : failed ? '#ff4757' : passed ? '#2ed573' : undefined;
            return (
              <motion.div
                key={i}
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                animate={active ? { rotate: [-1.6, 1.6, -1.6], scale: 1.04, x: -6 } : { rotate: 0, scale: 1, x: 0 }}
                transition={active ? { rotate: { repeat: Infinity, duration: 0.7, ease: 'easeInOut' }, scale: { type: 'spring', stiffness: 400, damping: 14 } } : { type: 'spring', stiffness: 400, damping: 18 }}
                style={{ flex: top ? 1.3 : 1 }}
                className="relative min-h-0"
              >
                {top && (
                  <div className="pointer-events-none absolute inset-0 overflow-visible">
                    <div className="absolute left-1/2 top-1/2 h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 animate-spin-slow opacity-60" style={{ background: 'repeating-conic-gradient(rgba(255,255,255,.75) 0deg 9deg, transparent 9deg 24deg)', maskImage: 'radial-gradient(circle, black 0%, transparent 55%)', WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 55%)' }} />
                  </div>
                )}
                <div
                  className={`relative flex h-full items-center gap-3.5 rounded-[24px] px-3.5 ${top ? 'shimmer' : ''}`}
                  style={{
                    background: top ? 'linear-gradient(180deg, #ffe066, #ffd32a 60%, #ffc400)' : failed ? '#ffe4e6' : passed ? '#e9fbef' : '#ffffff',
                    borderBottom: `6px solid ${top ? '#d9a800' : passed ? '#1fa85a' : failed ? '#d93848' : '#d6dcf2'}`,
                    boxShadow: `${ring ? `0 0 0 4px ${ring}, 0 0 28px ${ring}aa,` : ''} 0 12px 22px -10px rgba(30,27,75,.4)`,
                    opacity: inGame && !active && !passed && !failed && !top ? 0.85 : 1,
                  }}
                >
                  <div className="relative grid shrink-0 place-items-center rounded-2xl font-display font-bold text-white" style={{ width: top ? 54 : 46, height: top ? 54 : 46, fontSize: top ? 30 : 26, background: top ? '#ff4757' : passed ? '#2ed573' : lc, boxShadow: `inset 0 -5px 0 ${top ? '#c2304a' : passed ? '#1fa85a' : le}` }}>
                    {passed ? '✓' : i + 1}
                  </div>
                  <div className="relative">
                    {top && (
                      <svg width="44" height="30" viewBox="0 0 44 30" className="absolute -top-6 left-1/2 -translate-x-1/2 drop-shadow">
                        <path d="M4 26l-2-18 11 8 9-14 9 14 11-8-2 18z" fill="#ff4757" stroke="#ffffff" strokeWidth="3" strokeLinejoin="round" />
                        <circle cx="22" cy="17" r="3" fill="#ffd32a" />
                      </svg>
                    )}
                    {top && webglAvailable() && !st.image && st.icon === DEFAULT_STAGES[i]?.icon ? <Prize3D index={i} size={96} pedestal speed={0.7} /> : <PrizeIcon stage={st} index={i} size={top ? 76 : 56} />}
                  </div>
                  <div className="relative min-w-0 flex-1">
                    <div className={`font-display font-bold leading-[1.05] line-clamp-2 ${top ? 'text-[34px] text-ink' : 'text-[22px] text-ink'} ${out ? 'line-through decoration-coral decoration-[3px] opacity-45' : ''}`}>{st.prize}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <StockPill stock={st.stock} top={top} />
                      {(() => {
                        const left = st.stock > 0 ? cooldownLeftMs(settings, logs, i + 1) : 0;
                        return left > 0 ? <span className="rounded-full bg-ink px-3 py-0.5 font-display text-[15px] font-bold text-white">🔒 {Math.ceil(left / 60000)} dk</span> : null;
                      })()}
                      {top && <span className="font-display text-[15px] font-bold text-[#a86a00]">ŞAMPİYONLUK ÖDÜLÜ</span>}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StockPill({ stock, top }: { stock: number; top: boolean }) {
  const out = stock <= 0;
  const low = !out && stock <= 3;
  const bg = out ? '#ff4757' : low ? '#ffa502' : top ? '#ffffff' : '#eef1fb';
  const color = out || low ? '#ffffff' : '#1e1b4b';
  return (
    <span className="rounded-full px-3 py-0.5 font-display text-[15px] font-bold" style={{ background: bg, color }}>
      {out ? 'TÜKENDİ' : `${stock} KALDI`}
    </span>
  );
}

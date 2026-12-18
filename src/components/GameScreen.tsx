import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { sceneBus } from '../game/bus';
import { GameEngine, type EngineEvent, type GameResult, type StageRuntime } from '../game/engine';
import { hitPoints, SUMMIT_BONUS } from '../lib/leaderboard';
import type { PlayerInfo, Settings } from '../lib/types';
import { SpacebarKey } from './SpacebarKey';

export interface Progress {
  stageIdx: number;
  passed: number;
  combo: number;
  failed: boolean;
  lastDiff: number | null;
  player: string;
  /** anlık Uçuş Skoru */
  score: number;
}

interface Props {
  settings: Settings;
  runtime: StageRuntime[];
  /** 2+ stamp Turbo Boost uçuşu */
  turbo?: boolean;
  player: PlayerInfo | null;
  inputEnabled: boolean;
  onProgress: (p: Progress) => void;
  /** oyun bitti: sonuç + Uçuş Skoru */
  onEnd: (r: GameResult, score: number) => void;
}

export interface Pop {
  id: number;
  text: string;
  sub?: string;
  color: string;
  /** PERFECT: neon parlama stili */
  neon?: boolean;
}

let popId = 0;

/**
 * Orta HUD katmanı: motoru başlatır ve 3D sahneye bağlar (sceneBus);
 * geri sayım, zıplayan geri bildirim yazıları, "ŞİMDİ BAS" göstergesi, Mod B karar paneli ve SPACEBAR.
 */
export function GameScreen({ settings, runtime, turbo = false, player, inputEnabled, onProgress, onEnd }: Props) {
  const engineRef = useRef<GameEngine | null>(null);
  const inputRef = useRef(inputEnabled);
  inputRef.current = inputEnabled;
  const cbRef = useRef({ onEnd, onProgress });
  cbRef.current = { onEnd, onProgress };
  const zoneRef = useRef<HTMLDivElement>(null);

  const [p, setP] = useState<Progress>({ stageIdx: 0, passed: 0, combo: 0, failed: false, lastDiff: null, player: player?.name ?? '', score: 0 });
  // Uçuş Skoru (yalnızca liderlik tablosu; ödüle etkisi yok)
  const scoreRef = useRef(0);
  const [decision, setDecision] = useState<number | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [pops, setPops] = useState<Pop[]>([]);

  useEffect(() => {
    cbRef.current.onProgress(p);
  }, [p]);

  useEffect(() => {
    const pop = (text: string, color: string, sub?: string, neon = false) => {
      const id = ++popId;
      setPops((s) => [...s.slice(-2), { id, text, sub, color, neon }]);
      setTimeout(() => setPops((s) => s.filter((x) => x.id !== id)), 1500);
    };
    const handle = (e: EngineEvent) => {
      sceneBus.emit(e);
      switch (e.type) {
        case 'countdown':
          setCount(e.n);
          if (e.n === 0) setTimeout(() => setCount(null), 700);
          break;
        case 'stage':
          setP((s) => ({ ...s, stageIdx: e.index }));
          setDecision(null);
          break;
        case 'hit': {
          // puan: durak no × merkeze yakınlık × kombo (görünen tolerans üzerinden)
          const pts = hitPoints(e.index, e.diffMs, runtime[e.index]?.toleranceMs ?? 1, e.combo);
          scoreRef.current += pts;
          const score = scoreRef.current;
          setP((s) => ({ ...s, passed: e.index + 1, combo: e.combo, lastDiff: e.diffMs, score }));
          // isabet kalitesi: iç çekirdek / orta / kenar (yalnızca geri bildirim); iç çekirdek = neon "PERFECT!" parlaması
          const ms = `${e.diffMs >= 0 ? '+' : '−'}${Math.abs(Math.round(e.diffMs))} ms`;
          const gain = `+${pts.toLocaleString('tr-TR')}`;
          if (e.grade === 'perfect') pop('PERFECT!', '#eaffff', `MÜKEMMEL İSABET · ${ms} · ${gain}`, true);
          else if (e.grade === 'great') pop('HARİKA!', '#2ed573', `${ms} · ${gain}`);
          else pop('KIL PAYI!', '#ffa502', `SON ANDA! ${ms} · ${gain}`);
          break;
        }
        case 'decision':
          setDecision(e.index);
          break;
        case 'fail': {
          setP((s) => ({ ...s, failed: true, combo: 0, lastDiff: e.diffMs }));
          const txt = e.reason === 'early' ? 'ERKEN!' : e.reason === 'late' ? 'GEÇ!' : 'AZ KALDI!';
          pop(txt, '#ff4757', `PUF! ${e.diffMs >= 0 ? '+' : '−'}${Math.abs(Math.round(e.diffMs))} ms`);
          break;
        }
        case 'summit': {
          scoreRef.current += SUMMIT_BONUS;
          const score = scoreRef.current;
          setP((s) => ({ ...s, score }));
          setPops([]); // son isabet yazısı "ZİRVE!" ile üst üste binmesin
          pop('ZİRVE!', '#ffd32a', `+${SUMMIT_BONUS.toLocaleString('tr-TR')} ZİRVE BONUSU`);
          break;
        }
        case 'end':
          cbRef.current.onEnd(e.result, scoreRef.current);
          break;
      }
    };
    const eng = new GameEngine(runtime, settings.ruleMode, settings.decisionMs, handle, settings.graceMs, { offsetMs: settings.inputOffsetMs });
    engineRef.current = eng;
    sceneBus.engine = eng;
    sceneBus.runtime = runtime;
    eng.start();

    // "ŞİMDİ BAS" göstergesi: kare başına, React render'ı olmadan
    let raf = 0;
    let lastIn = false;
    const tick = () => {
      const el = zoneRef.current;
      const inZone = !!engineRef.current && engineRef.current.view.inZone;
      if (el && inZone !== lastIn) {
        lastIn = inZone;
        el.style.opacity = inZone ? '1' : '0';
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      eng.destroy();
      if (sceneBus.engine === eng) {
        sceneBus.engine = null;
        sceneBus.runtime = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (e.repeat || !inputRef.current) return;
      engineRef.current?.press(e.timeStamp);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  const stages = settings.stages;
  const target = stages[Math.min(p.stageIdx, stages.length - 1)];
  const next = decision !== null ? stages[decision + 1] : null;
  const gold = p.stageIdx >= 6;
  const st = runtime[Math.min(p.stageIdx, runtime.length - 1)];

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* üst HUD: koyu neon cam kart — durak sayacı (pop), ödül, tolerans ve 8 basamaklı uzay ölçer */}
      <div className="absolute left-1/2 top-6 -translate-x-1/2 flex items-start gap-3">
        <div
          className="max-w-[700px] rounded-[22px] px-3 pb-2.5 pt-2"
          style={{
            background: 'rgba(7, 9, 19, 0.72)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: `1.5px solid ${gold ? 'rgba(255,211,42,.75)' : 'rgba(56,240,255,.55)'}`,
            boxShadow: `0 0 22px ${gold ? 'rgba(255,211,42,.28)' : 'rgba(56,240,255,.22)'}, inset 0 1px 0 rgba(255,255,255,.08), 0 14px 28px -12px rgba(0,0,0,.6)`,
          }}
        >
          <div className="flex items-center gap-3 whitespace-nowrap">
            <motion.span
              key={p.stageIdx}
              initial={{ scale: 1.45 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 14 }}
              className="grid h-[46px] min-w-[64px] place-items-center rounded-[14px] px-2 font-display text-[26px] font-bold"
              style={{ background: gold ? 'linear-gradient(180deg,#ffe066,#ffb300)' : 'linear-gradient(180deg,#5ff3ff,#1aa7d8)', color: gold ? '#1e1b4b' : '#041018', boxShadow: `0 0 16px ${gold ? 'rgba(255,211,42,.6)' : 'rgba(56,240,255,.55)'}` }}
            >
              {Math.min(p.stageIdx + 1, 8)}/8
            </motion.span>
            <span className="min-w-0 truncate font-display text-[24px] font-bold text-white" style={{ textShadow: '0 2px 10px rgba(0,0,0,.5)' }}>
              {target?.prize}
            </span>
            <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-3 py-0.5 font-display text-[16px] font-bold text-white/75">±{st?.toleranceMs} ms</span>
          </div>
          {/* 8 basamaklı ilerleme ölçeri: geçilen yeşil · aktif nabız · kalan sönük; 7–8 altın */}
          <div className="mt-2 flex gap-1.5">
            {Array.from({ length: 8 }, (_, i) => {
              const done = i < p.passed;
              const cur = i === p.stageIdx && !done && !p.failed;
              const failedHere = p.failed && i === p.stageIdx;
              const big = i >= 6;
              return (
                <motion.div
                  key={i}
                  className="h-[7px] flex-1 rounded-full"
                  animate={cur ? { opacity: [0.55, 1, 0.55] } : { opacity: 1 }}
                  transition={cur ? { repeat: Infinity, duration: 0.9 } : { duration: 0.2 }}
                  style={{
                    background: failedHere ? '#ff4757' : done ? '#2ed573' : cur ? (big ? '#ffd32a' : '#38f0ff') : big ? 'rgba(255,211,42,.22)' : 'rgba(255,255,255,.14)',
                    boxShadow: done ? '0 0 8px rgba(46,213,115,.8)' : cur ? `0 0 10px ${big ? 'rgba(255,211,42,.9)' : 'rgba(56,240,255,.9)'}` : 'none',
                  }}
                />
              );
            })}
          </div>
        </div>
        {turbo && p.stageIdx < 2 && (
          <motion.div initial={{ scale: 0, rotate: -15 }} animate={{ scale: 1, rotate: -6 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }} className="rounded-full bg-flame px-4 py-2 font-display text-[22px] font-bold text-white" style={{ boxShadow: '0 5px 0 #d68600' }}>
            ⚡ TURBO +%{settings.turboBonusPct}
          </motion.div>
        )}
      </div>

      {/* dinamik kombo rozeti: sağda zıplayarak büyür; x8 = ZİRVE */}
      <div className="absolute right-6 top-[300px]">
        <AnimatePresence>
          {p.combo > 1 && !p.failed && (
            <motion.div
              key={p.combo}
              initial={{ scale: 0, rotate: -25, y: 30 }}
              animate={{ scale: [0, 1.35, 0.92, 1], rotate: [-25, 10, -6, -4], y: 0 }}
              exit={{ scale: 0.4, opacity: 0, y: -40 }}
              transition={{ duration: 0.55, times: [0, 0.4, 0.7, 1] }}
            >
              <ComboBadge combo={p.combo} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* geri sayım */}
      <AnimatePresence>
        {count !== null && (
          <motion.div key={count} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 13 }} className="absolute left-0 right-0 top-[230px] text-center">
            <CountText n={count} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* zıplayan geri bildirim yazıları */}
      <div className="absolute left-0 right-0 top-[230px] flex flex-col items-center">
        <AnimatePresence>
          {pops.map((x) => (
            <motion.div
              key={x.id}
              // yay fiziği: 0 → 1.2 → 1.0, hafifçe dönerek yukarı süzülür ve kaybolur
              initial={{ scale: 0, rotate: -18, y: 40, opacity: 0 }}
              animate={{ scale: [0, 1.2, 1, 1], rotate: [-18, 6, -3, 2], y: [40, 0, -10, -110], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 1.45, times: [0, 0.16, 0.3, 1], ease: ['easeOut', 'easeInOut', 'easeIn'] }}
              className="absolute text-center"
            >
              <PopText x={x} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* hedefte: ŞİMDİ BAS */}
      <div ref={zoneRef} className="absolute bottom-[170px] left-1/2 -translate-x-1/2" style={{ opacity: 0 }}>
        <div className="animate-breathe whitespace-nowrap rounded-full bg-lime px-8 py-2 font-display text-[34px] font-bold text-white" style={{ boxShadow: '0 6px 0 #1fa85a, 0 0 40px rgba(46,213,115,.8)' }}>
          ★ ŞİMDİ BAS! ★
        </div>
      </div>

      {/* dev dokunsal spacebar */}
      {decision === null && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2">
          <SpacebarKey width={440} />
        </div>
      )}

      {/* Mod B karar paneli */}
      <AnimatePresence>
        {decision !== null && (
          <motion.div initial={{ opacity: 0, y: 80, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 80 }} transition={{ type: 'spring', stiffness: 300, damping: 18 }} className="card3d absolute bottom-8 left-8 right-8 px-8 py-6 text-center" style={{ ['--edge' as string]: '#ffd32a' }}>
            <div className="font-display text-[24px] font-semibold text-ink/70">
              Şu an kazandığın: <b className="text-ink">{stages[decision].prize}</b>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div className="rounded-3xl bg-coral py-3 text-white" style={{ boxShadow: 'inset 0 -6px 0 #d93848' }}>
                <div className="font-display text-[32px] font-bold">SPACE = DEVAM</div>
                {next && <div className="truncate px-3 font-body text-[16px] font-medium text-white/90">→ {next.prize}</div>}
              </div>
              <div className="rounded-3xl bg-lime py-3 text-white" style={{ boxShadow: 'inset 0 -6px 0 #1fa85a' }}>
                <div className="font-display text-[32px] font-bold">BEKLE = AL</div>
                <DecisionTimer engine={engineRef} />
              </div>
            </div>
            <div className="mt-3 font-display text-[18px] font-semibold text-coral">Yanarsan {settings.riskConsolation ? 'sadece teselli ödülü alırsın!' : 'her şeyi kaybedersin!'}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DecisionTimer({ engine }: { engine: MutableRefObject<GameEngine | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const tick = () => {
      const v = engine.current?.view;
      const secs = v ? Math.ceil(v.decisionLeft / 1000) : -1;
      // yalnızca saniye değişince DOM'a yaz (kare başına string üretme)
      if (v && ref.current && secs !== shown) {
        shown = secs;
        ref.current.textContent = `${secs} sn içinde ödül senin`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine]);
  return <div ref={ref} className="font-body text-[16px] font-medium text-white/90" />;
}

/** geri sayım rakamı / "ATEŞLE!" */
export function CountText({ n }: { n: number }) {
  return (
    <span className="font-display font-bold leading-none text-outline" style={{ fontSize: n === 0 ? 150 : 260, color: n === 0 ? '#ff4757' : ['#2ed573', '#ffa502', '#00d2d3'][n - 1] }}>
      {n === 0 ? 'ATEŞLE!' : n}
    </span>
  );
}

/** isabet yazısı (PERFECT!, HARİKA!, ...) */
export function PopText({ x }: { x: Pop }) {
  return (
    <>
      {x.neon ? (
        // neon PERFECT: çift renkli parlama + kısa titreşimli ışık patlaması
        <motion.div
          className="whitespace-nowrap font-display font-bold italic leading-none tracking-wide"
          style={{ color: x.color, fontSize: 118, WebkitTextStroke: '3px #00e5ff', textShadow: '0 0 10px #00f0ff, 0 0 28px #00f0ff, 0 0 60px #ff2bd6, 0 0 110px #ff2bd6' }}
          animate={{ opacity: [1, 0.55, 1, 0.8, 1], filter: ['brightness(2.2)', 'brightness(1)', 'brightness(1.6)', 'brightness(1)', 'brightness(1)'] }}
          transition={{ duration: 0.42, times: [0, 0.18, 0.36, 0.6, 1] }}
        >
          {x.text}
        </motion.div>
      ) : (
        <div className="whitespace-nowrap font-display text-[96px] font-bold leading-none text-outline" style={{ color: x.color, fontSize: x.text.startsWith('KOMBO') ? 64 : 96, marginTop: x.text.startsWith('KOMBO') ? 150 : 0 }}>
          {x.text}
        </div>
      )}
      {x.sub && <div className="mt-2 font-display text-[30px] font-bold text-white text-outline">{x.sub}</div>}
    </>
  );
}

/** kombo rozeti: koyu cam + seviye rengi neon halka (yeşil → turuncu → altın) */
export function ComboBadge({ combo }: { combo: number }) {
  const c = combo >= 8 ? '#ffd32a' : combo >= 5 ? '#ffa502' : '#2ed573';
  const size = combo >= 8 ? 170 : 120 + combo * 6;
  const style = {
    width: size,
    height: size,
    background: `radial-gradient(circle at 35% 28%, ${c}55, rgba(7,9,19,.78) 62%)`,
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    border: `3px solid ${c}`,
    boxShadow: `0 0 ${18 + combo * 5}px ${c}, inset 0 0 22px ${c}66`,
  };
  return (
    <div className="grid place-items-center rounded-full text-center" style={style}>
      <div>
        <div className="font-display font-bold leading-none text-white" style={{ fontSize: combo >= 8 ? 64 : 54, textShadow: `0 0 14px ${combo >= 8 ? '#ffd32a' : combo >= 5 ? '#ffa502' : '#2ed573'}` }}>
          x{combo}
        </div>
        <div className="font-display text-[18px] font-bold tracking-wider text-white/90">{combo >= 8 ? 'ZİRVE!' : 'KOMBO'}</div>
      </div>
    </div>
  );
}

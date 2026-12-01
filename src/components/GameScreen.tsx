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

interface Pop {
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
      {/* üst HUD hapı */}
      <div className="absolute left-1/2 top-6 -translate-x-1/2 flex items-center gap-3">
        <div className="flex items-center gap-3 whitespace-nowrap rounded-full bg-white py-2 pl-2 pr-6" style={{ boxShadow: `0 6px 0 ${gold ? '#d9a800' : '#c7d2fe'}, 0 14px 24px -10px rgba(30,27,75,.4)` }}>
          <span className="grid h-[48px] min-w-[48px] place-items-center rounded-full px-3 font-display text-[26px] font-bold text-white" style={{ background: gold ? '#ffd32a' : '#38bdf8' }}>
            {Math.min(p.stageIdx + 1, 8)}/8
          </span>
          <span className="font-display text-[24px] font-bold text-ink">{target?.prize}</span>
          <span className="rounded-full bg-[#eef1fb] px-3 py-0.5 font-display text-[17px] font-bold text-ink/60">±{st?.toleranceMs} ms</span>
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
              className="grid place-items-center rounded-full text-center"
              style={{
                width: p.combo >= 8 ? 170 : 120 + p.combo * 6,
                height: p.combo >= 8 ? 170 : 120 + p.combo * 6,
                background: p.combo >= 8 ? 'radial-gradient(circle at 35% 30%, #fff6b0, #ffd32a 55%, #ffa502)' : p.combo >= 5 ? 'radial-gradient(circle at 35% 30%, #ffc56b, #ffa502 60%, #ff7a00)' : 'radial-gradient(circle at 35% 30%, #7af0a6, #2ed573 60%, #1fa85a)',
                boxShadow: `0 8px 0 ${p.combo >= 5 ? '#c27400' : '#1a8a4a'}, 0 0 ${20 + p.combo * 6}px ${p.combo >= 8 ? '#ffd32a' : p.combo >= 5 ? '#ffa502' : '#2ed573'}`,
              }}
            >
              <div>
                <div className="font-display font-bold leading-none text-white" style={{ fontSize: p.combo >= 8 ? 64 : 54, textShadow: '0 4px 0 rgba(30,27,75,.35)' }}>
                  x{p.combo}
                </div>
                <div className="font-display text-[18px] font-bold text-white/95" style={{ textShadow: '0 2px 0 rgba(30,27,75,.3)' }}>
                  {p.combo >= 8 ? 'ZİRVE!' : 'KOMBO'}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* geri sayım */}
      <AnimatePresence>
        {count !== null && (
          <motion.div key={count} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 13 }} className="absolute left-0 right-0 top-[230px] text-center">
            <span className="font-display font-bold leading-none text-outline" style={{ fontSize: count === 0 ? 150 : 260, color: count === 0 ? '#ff4757' : ['#2ed573', '#ffa502', '#00d2d3'][count - 1] }}>
              {count === 0 ? 'ATEŞLE!' : count}
            </span>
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

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ComboBadge, CountText, PopText } from './GameScreen';

/** açılış perdesi ekranda mı (App: perde varken SPACE oyunu görünmeden başlatmasın) */
export const curtain = { up: true };

const START_MS = 600;
const STEP_MS = 110;
const STEPS = 18;
/** perde en fazla bu kadar sürer: boş önbellekte shader derlemesi adımları geciktirip perdeyi ~5 sn'ye uzatıyordu */
const MAX_MS = 3500;

const POPS = [
  { text: 'PERFECT!', color: '#eaffff', neon: true },
  { text: 'HARİKA!', color: '#2ed573' },
  { text: 'KIL PAYI!', color: '#ffa502' },
  { text: 'ZİRVE!', color: '#ffd32a' },
  { text: 'ERKEN!', color: '#ff4757' },
];

/**
 * Açılış perdesi + efekt ısınması. Oyun içi efektlerin (geri sayım, PERFECT parlaması, kombo rozeti, sonuç ışınları)
 * ilk çizimi, GPU programları o anda derlendiği için 40–115 ms takılma yaratıyordu. Programlar diske önbelleklenir ama
 * her güncelleme / ekran kartı sürücüsü değişiminden sonraki ilk oyun yine takılırdı. Sayfa açılırken ~2,5 sn'lik
 * perdenin arkasında hepsi bir kez oyundaki gerçek biçimleriyle (aynı animasyon, saydamlık, dönüş) çizilir.
 * Perde bilerek tam opak değil (0,995): tam opak olsaydı tarayıcı arkasındakileri hiç çizmez, ısınma işe yaramazdı.
 */
export function HudWarmup() {
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (step >= STEPS) return;
    const id = window.setTimeout(() => setStep((s) => s + 1), step < 0 ? START_MS : STEP_MS);
    return () => clearTimeout(id);
  }, [step]);
  useEffect(() => {
    const id = window.setTimeout(() => setStep(STEPS), MAX_MS);
    return () => clearTimeout(id);
  }, []);
  const done = step >= STEPS;
  useEffect(() => {
    curtain.up = !done;
  }, [done]);
  return (
    <>
      {step >= 0 && !done && <Samples step={step} />}
      <AnimatePresence>
        {!done && (
          <motion.div
            key="perde"
            className="pointer-events-none absolute inset-0 z-40 grid place-items-center"
            style={{ background: 'linear-gradient(180deg, #1e1b4b, #3b2f8f)' }}
            initial={{ opacity: 0.995 }}
            animate={{ opacity: 0.995 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="text-center">
              <div className="text-[120px] leading-none">🚀</div>
              <div className="mt-4 font-display text-[44px] font-bold text-white">Fırlatma rampası hazırlanıyor…</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Samples({ step }: { step: number }) {
  // iki tur: her öğe oyundaki gibi girer, oynar ve çıkar
  const turn = Math.floor(step / 6);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {/* ekran geçişi: içinde bulanık cam kartlar olan katman (GameScreen üst HUD'u) */}
      <motion.div key={`gec-${turn}`} className="absolute inset-0" initial={{ opacity: 0, scale: 0.94, y: 40 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <div className="absolute left-[700px] top-6 h-[90px] w-[480px] rounded-[22px]" style={{ background: 'rgba(7, 9, 19, 0.72)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', border: '1.5px solid rgba(56,240,255,.55)', boxShadow: '0 0 22px rgba(56,240,255,.22), inset 0 1px 0 rgba(255,255,255,.08), 0 14px 28px -12px rgba(0,0,0,.6)' }} />
      </motion.div>
      <AnimatePresence>
        <motion.div key={`say-${step % 4}-${turn}`} className="absolute left-[600px] top-[230px] w-[600px] text-center" initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 13 }}>
          <CountText n={step % 4} />
        </motion.div>
      </AnimatePresence>
      {POPS.map((p, i) => (
        <motion.div
          key={`${p.text}-${turn}`}
          className="absolute text-center"
          style={{ left: 300 + i * 240, top: 420 + (i % 2) * 120 }}
          initial={{ scale: 0, rotate: -18, y: 40, opacity: 0 }}
          animate={{ scale: [0, 1.2, 1, 1], rotate: [-18, 6, -3, 2], y: [40, 0, -10, -110], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 0.6, times: [0, 0.16, 0.3, 1] }}
        >
          <PopText x={{ id: -1 - i, sub: 'MÜKEMMEL İSABET · +12 ms · +100', ...p }} />
        </motion.div>
      ))}
      <AnimatePresence>
        <motion.div
          key={`kombo-${step >> 1}`}
          className="absolute left-[1150px] top-[300px]"
          initial={{ scale: 0, rotate: -25, y: 30 }}
          animate={{ scale: [0, 1.35, 0.92, 1], rotate: [-25, 10, -6, -4], y: 0 }}
          exit={{ scale: 0.4, opacity: 0, y: -40 }}
          transition={{ duration: 0.2, times: [0, 0.4, 0.7, 1] }}
        >
          <ComboBadge combo={2 + ((step >> 1) % 7)} />
        </motion.div>
      </AnimatePresence>
      {/* sonuç ekranı: dönen ışınlar + karartma + yaylanan kart */}
      {turn === 2 && (
        <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(30,27,75,0.35), rgba(30,27,75,0.75))' }} />
          <motion.div
            className="absolute left-1/2 top-1/2 -ml-[1300px] -mt-[1300px] h-[2600px] w-[2600px]"
            style={{ background: 'repeating-conic-gradient(rgba(255,211,42,.35) 0deg 10deg, transparent 10deg 24deg)', maskImage: 'radial-gradient(circle, black 0%, transparent 55%)', WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 55%)' }}
            animate={{ rotate: 12 }}
            transition={{ duration: 0.6 }}
          />
          <motion.div className="absolute left-[420px] top-[200px] h-[600px] w-[1080px] rounded-[48px] bg-white" style={{ borderBottom: '12px solid #d9a800', boxShadow: '0 40px 80px -20px rgba(30,27,75,.6)' }} initial={{ scale: 0.2, y: 400, rotate: -12 }} animate={{ scale: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 13 }} />
        </motion.div>
      )}
    </div>
  );
}

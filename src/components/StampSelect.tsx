import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

interface Props {
  bonusPct: number;
  onPick: (turbo: boolean) => void;
  onCancel: () => void;
}

/** açılıştan sonra seçim tuşlarının devreye girme gecikmesi (tuş ezme koruması) */
const ARM_MS = 1500;

/**
 * Hızlı stamp seçimi: 1 stamp = Standart Uçuş · 2+ stamp = Turbo Boost (ilk 2 durakta daha geniş hedef).
 * ← → seç · SPACE/ENTER onayla · 1 / 2 kısayol · ESC geri. İlk 1.5 sn tuşlar kilitli; 20 sn işlem yoksa bekleme ekranına dönülür.
 */
export function StampSelect({ bonusPct, onPick, onCancel }: Props) {
  const [sel, setSel] = useState<0 | 1>(0);
  const selRef = useRef(sel);
  selRef.current = sel;
  const [armed, setArmed] = useState(false);
  const done = useRef(false);
  const cb = useRef({ onPick, onCancel });
  cb.current = { onPick, onCancel };

  useEffect(() => {
    const pick = (t: boolean) => {
      if (done.current) return;
      done.current = true;
      cb.current.onPick(t);
    };
    const t0 = performance.now();
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        cb.current.onCancel();
        return;
      }
      if (performance.now() - t0 < ARM_MS) {
        if (e.code === 'Space') e.preventDefault();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === '1') setSel(0);
      else if (e.key === 'ArrowRight' || e.key === '2') setSel(1);
      if (e.key === '1') pick(false);
      else if (e.key === '2') pick(true);
      else if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        pick(selRef.current === 1);
      }
    };
    window.addEventListener('keydown', down);
    const arm = setTimeout(() => setArmed(true), ARM_MS);
    return () => {
      window.removeEventListener('keydown', down);
      clearTimeout(arm);
    };
  }, []);

  const Card = ({ i, title, sub, desc, color, edge }: { i: 0 | 1; title: string; sub: string; desc: string; color: string; edge: string }) => {
    const on = sel === i;
    return (
      <motion.div
        animate={{ scale: on ? 1.06 : 0.94, y: on ? -6 : 0, opacity: on ? 1 : 0.7 }}
        transition={{ type: 'spring', stiffness: 380, damping: 20 }}
        className="card3d w-[360px] px-7 py-7 text-center"
        style={{ ['--edge' as string]: on ? edge : '#d6dcf2', boxShadow: on ? `0 0 0 5px ${color}, 0 20px 40px -12px rgba(30,27,75,.5)` : undefined }}
      >
        <div className="mx-auto grid h-[84px] w-[84px] place-items-center rounded-full font-display text-[40px] font-bold text-white" style={{ background: color, boxShadow: `inset 0 -6px 0 ${edge}` }}>
          {i === 0 ? '1' : '2+'}
        </div>
        <div className="mt-4 font-display text-[34px] font-bold leading-tight text-ink">{title}</div>
        <div className="font-display text-[20px] font-bold" style={{ color: edge }}>
          {sub}
        </div>
        <div className="mt-3 font-body text-[17px] font-medium text-ink/60">{desc}</div>
      </motion.div>
    );
  };

  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-[rgba(30,27,75,0.55)]">
      <motion.div initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} className="text-center">
        <div className="font-display text-[60px] font-bold text-white text-outline">Kaç stamp harcıyorsun?</div>
        <div className="mt-2 font-display text-[22px] font-semibold text-white/90">Finalistlere feedback verip 2+ stamp topladıysan Turbo Boost seninle!</div>
        <div className="mt-8 flex items-center justify-center gap-8">
          <Card i={0} title="Standart Uçuş" sub="1 STAMP" desc="Normal hız ve hedef genişliği." color="#38bdf8" edge="#0e8fc9" />
          <Card i={1} title="Turbo Boost" sub="2+ STAMP · GÖREVLİYE GÖSTER" desc={`İlk 2 durakta %${bonusPct} daha geniş hedef penceresi.`} color="#ffa502" edge="#d68600" />
        </div>
        <div className="mt-8 font-display text-[22px] font-bold text-white/90">
          ← → seç · <span className={armed ? 'text-gold' : 'text-white/40'}>SPACE</span> {armed ? 'başlat' : 'hazırlanıyor…'}
        </div>
      </motion.div>
    </div>
  );
}

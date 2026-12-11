import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { PlayerInfo } from '../lib/types';

interface Props {
  onStart: (p: PlayerInfo) => void;
  onCancel: () => void;
}

/** Opsiyonel, hızlı geçişli oyuncu bilgisi: rumuz + harcanan stamp. ENTER ile başlar. */
export function PlayerInfoScreen({ onStart, onCancel }: Props) {
  const [name, setName] = useState('');
  const [stamps, setStamps] = useState(1);
  const inputRef = useRef<HTMLInputElement>(null);

  // açılıştan sonra 1.5 sn ENTER kilitli (tuş ezme koruması)
  const openedAt = useRef(performance.now());
  // tek başlatma: basılı tutulan / art arda ENTER ikinci bir oyun başlatmasın
  const done = useRef(false);
  useEffect(() => {
    inputRef.current?.focus();
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && performance.now() - openedAt.current < 1500) {
        e.preventDefault();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.repeat || done.current) return;
        done.current = true;
        onStart({ name: name.trim().slice(0, 24), stamps });
      } else if (e.key === 'Escape') {
        if (done.current) return;
        done.current = true;
        onCancel();
      } else if (e.key === 'ArrowLeft') {
        setStamps((s) => Math.max(1, s - 1));
      } else if (e.key === 'ArrowRight') {
        setStamps((s) => Math.min(5, s + 1));
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [name, stamps, onStart, onCancel]);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-[rgba(30,27,75,0.55)]">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card3d w-[900px] p-12 text-center" style={{ ['--edge' as string]: '#38bdf8', borderRadius: 40 }}>
        <div className="font-display text-[60px] font-bold text-ink">PİLOT KAYDI</div>
        <div className="mt-8 text-left font-display text-[26px] font-semibold text-ink/60">Rumuz (opsiyonel)</div>
        <input
          ref={inputRef}
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          placeholder="Boş bırakabilirsin"
          className="mt-2 w-full rounded-3xl bg-[#eef1fb] border-4 border-transparent focus:border-sky outline-none px-6 py-4 font-display text-[40px] font-bold text-ink placeholder:text-ink/25"
        />
        <div className="mt-8 text-left font-display text-[26px] font-semibold text-ink/60">Harcanan Stamp (← →)</div>
        <div className="mt-3 flex gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => setStamps(n)}
              className={`flex-1 rounded-3xl py-3 font-display text-[40px] font-bold ${stamps === n ? 'bg-coral text-white shadow-[inset_0_-6px_0_#d93848]' : 'bg-[#eef1fb] text-ink/50 shadow-[inset_0_-6px_0_#d6dcf2]'}`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-10 font-display text-[38px] font-bold text-flame animate-blink">BAŞLAMAK İÇİN ENTER</div>
        <div className="mt-2 font-display text-[20px] text-ink/40">ESC: geri</div>
      </motion.div>
    </div>
  );
}

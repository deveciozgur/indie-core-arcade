import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { verifyAdminPin } from '../lib/pin';

interface Props {
  /** doğru PIN girildi; doğrulanan PIN, onu tekrar doğrulayan çıkış akışına (Electron / kiosk sunucusu) aktarılabilir */
  onSuccess: (pin: string) => void;
  onCancel: () => void;
  /** ekran başlığı (varsayılan: YÖNETİCİ PIN) */
  title?: string;
  /** tuş takımının altında ek içerik (örn. basılı tutarak onay) */
  extra?: ReactNode;
}

export function PinPad({ onSuccess, onCancel, title = 'YÖNETİCİ PIN', extra }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const checking = useRef(false);

  const push = useCallback((d: string) => {
    setError(false);
    setValue((v) => (v + d).slice(0, 4));
  }, []);

  // 4 hane girilince SHA-256 özeti ile doğrula (PIN'in düz metni kodda yok); rakamlar ekranda hiç gösterilmez (yalnızca ••••)
  useEffect(() => {
    if (value.length < 4 || checking.current) return;
    checking.current = true;
    let alive = true;
    void verifyAdminPin(value).then((ok) => {
      checking.current = false;
      if (!alive) return;
      if (ok) onSuccess(value);
      else {
        setError(true);
        setValue('');
      }
    });
    return () => {
      alive = false;
      checking.current = false;
    };
  }, [value, onSuccess]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (/^[0-9]$/.test(e.key)) push(e.key);
      else if (e.key === 'Backspace') setValue((v) => v.slice(0, -1));
      else if (e.key === 'Escape') onCancel();
      if (e.code === 'Space') e.preventDefault();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [push, onCancel]);

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <motion.div
        animate={error ? { x: [0, -16, 16, -10, 10, 0] } : { x: 0 }}
        transition={{ duration: 0.35 }}
        className="w-[520px] rounded-3xl border-2 border-neon-blue/50 bg-space-800 p-8 text-center"
      >
        <div className="whitespace-nowrap text-[23px] font-bold leading-tight tracking-wide text-neon-blue">{title}</div>
        <div className="my-6 flex justify-center gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`h-5 w-5 rounded-full border-2 ${error ? 'border-neon-red bg-neon-red' : i < value.length ? 'border-neon-orange bg-neon-orange' : 'border-white/30'}`} />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0', '✕'].map((k) => (
            <button
              key={k}
              onClick={() => (k === '←' ? setValue((v) => v.slice(0, -1)) : k === '✕' ? onCancel() : push(k))}
              className="rounded-xl bg-white/5 py-4 text-[30px] font-bold hover:bg-white/15 active:bg-neon-orange/40"
            >
              {k}
            </button>
          ))}
        </div>
        {extra}
      </motion.div>
    </div>
  );
}

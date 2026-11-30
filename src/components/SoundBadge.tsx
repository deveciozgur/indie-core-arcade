import { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { audio } from '../lib/audio';

const subscribe = (cb: () => void) => audio.subscribe(cb);
const getMuted = () => audio.isMuted();

/** Köşede minimal ses durumu ikonu; M ile değişince kısa bir bildirim gösterir */
export function SoundBadge() {
  const muted = useSyncExternalStore(subscribe, getMuted);
  const [flash, setFlash] = useState(0);
  const [first, setFirst] = useState(true);

  useEffect(() => {
    if (first) {
      setFirst(false);
      return;
    }
    setFlash((f) => f + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted]);

  return (
    <div className="pointer-events-none absolute bottom-2 left-2 z-30 flex items-center gap-2">
      <div className={`grid h-8 w-8 place-items-center rounded-full ${muted ? 'bg-coral' : 'bg-ink/35'}`} title={muted ? 'Ses kapalı (M)' : 'Ses açık (M)'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9h4l5-4v14l-5-4H4z" fill="#fff" />
          {muted ? (
            <path d="M17 9l5 6M22 9l-5 6" />
          ) : (
            <>
              <path d="M16.5 8.5a5 5 0 0 1 0 7" />
              <path d="M19.5 5.5a9 9 0 0 1 0 13" opacity="0.6" />
            </>
          )}
        </svg>
      </div>
      <AnimatePresence>
        {flash > 0 && (
          <motion.div
            key={flash}
            initial={{ opacity: 0, x: -10, scale: 0.8 }}
            animate={{ opacity: [0, 1, 1, 0], x: 0, scale: 1 }}
            transition={{ duration: 1.6, times: [0, 0.1, 0.75, 1] }}
            className="rounded-full bg-white px-3 py-1 font-display text-[16px] font-bold text-ink shadow-lg"
          >
            {muted ? 'Ses kapalı' : 'Ses açık'}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

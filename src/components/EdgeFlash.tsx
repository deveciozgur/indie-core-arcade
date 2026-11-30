import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { sceneBus } from '../game/bus';

interface Flash {
  id: number;
  color: string;
  dur: number;
}

let fid = 0;

/**
 * Ekran kenarı enerji darbesi: vuruşta 120 ms'lik ince neon çerçeve
 * (MÜKEMMEL altın · HARİKA yeşil · KIL PAYI turuncu), yanmada kırmızı uyarı darbesi.
 */
export function EdgeFlash() {
  const [flash, setFlash] = useState<Flash | null>(null);
  useEffect(
    () =>
      sceneBus.on((e) => {
        if (e.type === 'hit') setFlash({ id: ++fid, color: e.grade === 'perfect' ? '#ffd32a' : e.grade === 'great' ? '#2ed573' : '#ffa502', dur: 0.12 });
        if (e.type === 'fail') setFlash({ id: ++fid, color: '#ff4757', dur: 0.32 });
        if (e.type === 'summit') setFlash({ id: ++fid, color: '#ffd32a', dur: 0.5 });
      }),
    [],
  );
  return (
    <AnimatePresence>
      {flash && (
        <motion.div
          key={flash.id}
          className="pointer-events-none absolute inset-0 z-[25]"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0] }}
          transition={{ duration: flash.dur, times: [0, 0.2, 1], ease: 'easeOut' }}
          onAnimationComplete={() => setFlash((f) => (f && f.id === flash.id ? null : f))}
          style={{ boxShadow: `inset 0 0 0 6px ${flash.color}, inset 0 0 60px 10px ${flash.color}aa` }}
        />
      )}
    </AnimatePresence>
  );
}

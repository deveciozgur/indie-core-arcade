import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { sceneBus } from '../game/bus';

interface Flash {
  id: number;
  color: string;
  dur: number;
  /** PERFECT: neon camgöbeği + pembe çift çerçeve ve hafif ekran parlaması */
  neon?: boolean;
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
        if (e.type === 'hit') setFlash(e.grade === 'perfect' ? { id: ++fid, color: '#00f0ff', dur: 0.22, neon: true } : { id: ++fid, color: e.grade === 'great' ? '#2ed573' : '#ffa502', dur: 0.12 });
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
          style={
            flash.neon
              ? { boxShadow: 'inset 0 0 0 7px #00f0ff, inset 0 0 0 13px #ff2bd6aa, inset 0 0 120px 24px #00f0ffaa', background: 'radial-gradient(circle at 50% 40%, rgba(160,250,255,.22), rgba(255,43,214,.08) 45%, transparent 70%)' }
              : { boxShadow: `inset 0 0 0 6px ${flash.color}, inset 0 0 60px 10px ${flash.color}aa` }
          }
        />
      )}
    </AnimatePresence>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

/**
 * Dev, dokunsal 3D SPACEBAR göstergesi: gerçek tuşa basıldığında aşağı iner.
 * autoPress: bekleme ekranında "bana bas" daveti için kendi kendine basılır.
 */
export function SpacebarKey({ width = 460, autoPress = false, label = 'SPACEBAR' }: { width?: number; autoPress?: boolean; label?: string }) {
  const [down, setDown] = useState(false);
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => e.code === 'Space' && setDown(true);
    const ku = (e: KeyboardEvent) => e.code === 'Space' && setDown(false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  useEffect(() => {
    if (!autoPress) return;
    const iv = setInterval(() => {
      setAuto(true);
      setTimeout(() => setAuto(false), 180);
    }, 1300);
    return () => clearInterval(iv);
  }, [autoPress]);

  const pressed = down || auto;
  const depth = 14;
  return (
    <div className="relative" style={{ width, height: 96 + depth }}>
      {/* yumuşak zemin gölgesi */}
      <div className="absolute left-4 right-4 rounded-[30px] bg-ink/25 blur-md" style={{ top: depth + 30, height: 80 }} />
      {/* tuş tabanı (3D kenar) */}
      <div className="absolute inset-x-0 rounded-[30px] bg-[#b9c4ea]" style={{ top: depth, height: 96 }} />
      {/* tuş yüzeyi */}
      <motion.div
        className="absolute inset-x-0 top-0 flex items-center justify-center rounded-[30px] border-[3px] border-white bg-gradient-to-b from-white to-[#eef1fb]"
        style={{ height: 96 }}
        // basış: anında ve sert içeri göçme · bırakış: yaylanarak (aşmalı) geri çıkma
        animate={{ y: pressed ? depth - 3 : 0, scaleX: pressed ? 1.02 : 1, scaleY: pressed ? 0.96 : 1 }}
        transition={pressed ? { type: 'spring', stiffness: 1600, damping: 40 } : { type: 'spring', stiffness: 520, damping: 9, mass: 0.8 }}
      >
        <div className="absolute left-6 right-6 top-2 h-3 rounded-full bg-white/80" />
        <span className="font-display text-[40px] font-bold tracking-[0.18em] text-ink/80">{label}</span>
      </motion.div>
    </div>
  );
}

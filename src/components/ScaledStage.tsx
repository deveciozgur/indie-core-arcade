import { useEffect, useState, type ReactNode } from 'react';

/** 1920x1080 sabit sahneyi pencereye sığdırır (letterbox). */
export function ScaledStage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black">
      <div
        className="relative overflow-hidden bg-space-900"
        style={{ width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: 'center center', flexShrink: 0 }}
      >
        {children}
      </div>
    </div>
  );
}

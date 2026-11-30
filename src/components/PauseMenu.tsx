import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { audio } from '../lib/audio';
import { desktop } from '../lib/desktop';

export type PauseAction = 'resume' | 'admin' | 'exit';

interface Props {
  /** "OYUNA DÖN" etiketinin alt yazısı (örn. demo uçuşu / aktif oyun) */
  context: string;
  onAction: (a: PauseAction) => void;
}

/**
 * Klasik ESC duraklatma menüsü (tüm ekranlarda: canlı demo uçuşu, bekleme, oyun, sonuç, şampiyon ekranı).
 * - Oyuna Dön ve Ses: PIN gerekmez. Ayarlar ve Oyundan Çık: yönetici PIN'i (App akışı).
 * - Klavye: ↑/↓ seç, Enter veya SPACE onayla; ESC (App) menüyü kapatır. Fare ile de seçilebilir.
 * - Menü açıkken diğer tüm tuşlar bu katmanda yutulur (SPACE oyunu başlatmaz / ateşlemez).
 */
export function PauseMenu({ context, onAction }: Props) {
  const [sel, setSel] = useState(0);
  const [muted, setMuted] = useState(audio.isMuted());
  useEffect(() => audio.subscribe(() => setMuted(audio.isMuted())), []);

  const items: { key: string; label: ReactNode; sub: string; lock?: boolean; run: () => void }[] = [
    { key: 'resume', label: 'Oyuna Dön', sub: context, run: () => onAction('resume') },
    { key: 'sound', label: <>Ses: <span className={muted ? 'text-coral' : 'text-lime'}>{muted ? 'Kapalı' : 'Açık'}</span></>, sub: 'Tek tıkla aç / kapat', run: () => audio.toggleMute() },
    { key: 'admin', label: 'Ayarlar', sub: 'Yönetici paneli · PIN gerekir', lock: true, run: () => onAction('admin') },
    { key: 'exit', label: 'Oyundan Çık', sub: desktop ? 'Uygulamayı kapatır · PIN gerekir' : 'Kiosku kapatır · PIN gerekir', lock: true, run: () => onAction('exit') },
  ];

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // ESC ve yönetici kısayolları (Ctrl+Shift+…) App'e geçer; geri kalan her tuş burada biter
      if (e.key === 'Escape' || (e.ctrlKey && e.shiftKey)) return;
      e.stopPropagation();
      e.preventDefault();
      if (e.repeat && (e.code === 'Space' || e.key === 'Enter')) return;
      if (e.key === 'ArrowDown' || e.key === 'Tab') setSel((v) => (v + 1) % items.length);
      else if (e.key === 'ArrowUp') setSel((v) => (v + items.length - 1) % items.length);
      else if (e.key === 'Enter' || e.code === 'Space') items[sel].run();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  });

  return (
    <div className="absolute inset-0 z-[45] flex items-center justify-center" style={{ background: 'rgba(7, 9, 19, 0.82)', backdropFilter: 'blur(6px)' }}>
      <motion.div
        initial={{ scale: 0.9, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        className="w-[640px] rounded-[36px] border-2 border-white/15 bg-[#14123a]/95 px-10 pb-9 pt-8 text-center"
        style={{ boxShadow: '0 0 60px rgba(108,92,231,.35), 0 30px 60px -20px rgba(0,0,0,.7)' }}
      >
        <div className="font-display text-[22px] font-semibold tracking-[0.3em] text-white/50">INDIE CORE</div>
        <div className="font-display text-[64px] font-bold leading-none text-white text-outline">DURAKLATILDI</div>
        <div className="mt-8 flex flex-col gap-3">
          {items.map((it, i) => {
            const active = i === sel;
            return (
              <button
                key={it.key}
                onMouseEnter={() => setSel(i)}
                onClick={it.run}
                className={`relative flex items-center justify-between rounded-2xl border-2 px-7 py-4 text-left transition-all ${
                  active ? 'scale-[1.03] border-gold bg-gradient-to-r from-[#ffd32a]/25 to-[#ffa502]/10' : 'border-white/10 bg-white/[0.04]'
                }`}
                style={active ? { boxShadow: '0 0 28px rgba(255,211,42,.35)' } : undefined}
              >
                <span>
                  <span className={`block font-display text-[32px] font-bold uppercase leading-tight ${active ? 'text-white' : 'text-white/75'}`}>{it.label}</span>
                  <span className="block font-body text-[15px] font-medium text-white/45">{it.sub}</span>
                </span>
                <span className="font-display text-[26px]">{it.lock ? '🔒' : active ? '▶' : ''}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-7 font-body text-[15px] font-medium text-white/40">↑ ↓ seç · Enter / SPACE onayla · ESC oyuna dön</div>
      </motion.div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ADMIN_PIN } from '../lib/defaults';
import { desktop } from '../lib/desktop';

type Status = 'ask' | 'closing' | 'failed';

/**
 * Kiosk çıkış onayı (PIN doğrulandıktan sonra açılır).
 * "Evet, Kapat" → yerel sunucuya POST /__kiosk/exit; sunucu kiosk tarayıcısını kapatır ve başlatıcıya "yeniden açma" der.
 * Sunucu yoksa (ör. normal tarayıcıda açıldıysa) ekrana elle kapatma talimatı gelir.
 */
export function ExitKiosk({ onCancel, autoConfirm = false }: { onCancel: () => void; autoConfirm?: boolean }) {
  const [status, setStatus] = useState<Status>('ask');

  const confirmExit = async () => {
    setStatus('closing');
    // Masaüstü uygulaması (Electron): ana süreç PIN'i doğrular ve uygulamayı kapatır
    if (desktop) {
      const ok = await desktop.quit(ADMIN_PIN).catch(() => false);
      if (!ok) setStatus('failed');
      return;
    }
    try {
      const r = await fetch('/__kiosk/exit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pin: ADMIN_PIN }),
      });
      if (!r.ok) throw new Error(String(r.status));
      // tarayıcı sunucu tarafından kapatılacak; yedek olarak pencereyi kapatmayı da dene
      setTimeout(() => window.close(), 1500);
      setTimeout(() => setStatus('failed'), 6000);
    } catch {
      window.close();
      setStatus('failed');
    }
  };

  // ESC menüsünden gelindiyse PIN zaten doğrulandı: onay ekranı olmadan doğrudan kapat
  useEffect(() => {
    if (autoConfirm) void confirmExit();
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.code === 'Space') e.preventDefault();
      if (e.key === 'Escape') onCancel();
      else if (e.key === 'Enter' && status === 'ask') void confirmExit();
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [status, onCancel]);

  const btn = 'rounded-xl border-2 px-6 py-4 text-[22px] font-bold transition-colors';
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80" onMouseDown={(e) => e.target === e.currentTarget && status !== 'closing' && onCancel()}>
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className="w-[620px] rounded-3xl border-2 border-neon-red/60 bg-space-800 p-9 text-center"
      >
        <div className="text-[30px] font-bold tracking-widest text-neon-red">{desktop ? 'UYGULAMADAN ÇIKIŞ' : "KIOSK'TAN ÇIKIŞ"}</div>
        {status === 'ask' && (
          <>
            <div className="mt-5 text-[20px] leading-relaxed text-white/80">
              {desktop ? 'Uygulama kapanacak ve masaüstüne dönülecek.' : 'Oyun ekranı kapanacak ve yerel sunucu durdurulacak.'}
              <br />
              Stoklar ve loglar korunur.
            </div>
            <div className="mt-8 flex justify-center gap-4">
              <button onClick={onCancel} className={`${btn} border-white/25 text-white/80 hover:bg-white/10`}>
                Vazgeç (Esc)
              </button>
              <button onClick={() => void confirmExit()} className={`${btn} border-neon-red text-neon-red hover:bg-neon-red/15`}>
                Evet, Kapat (Enter)
              </button>
            </div>
          </>
        )}
        {status === 'closing' && <div className="mt-6 text-[22px] text-white/80 animate-blink">Kapatılıyor…</div>}
        {status === 'failed' && (
          <>
            {desktop ? (
              <div className="mt-5 text-[18px] leading-relaxed text-white/75">
                Uygulama kapatılamadı. Tekrar deneyin; sorun sürerse bilgisayarı yeniden başlatın
                <br />
                (veriler <b className="text-white">%APPDATA%\Indie Core Launchpad</b> klasöründe güvende).
              </div>
            ) : (
            <div className="mt-5 text-[18px] leading-relaxed text-white/75">
              Kiosk otomatik kapatılamadı (oyun START_KIOSK başlatıcısıyla açılmamış olabilir).
              <br />
              Elle kapatmak için: <b className="text-white">Alt + F4</b>, ardından <b className="text-white">STOP_KIOSK_WINDOWS.bat</b>
              <br />
              (Mac: başlatıcı Terminal penceresinde <b className="text-white">Ctrl + C</b>).
            </div>
            )}
            <div className="mt-7">
              <button onClick={onCancel} className={`${btn} border-white/25 text-white/80 hover:bg-white/10`}>
                Kapat
              </button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}

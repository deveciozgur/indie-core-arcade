import { AnimatePresence, motion } from 'framer-motion';
import type { Settings } from '../lib/types';
import { LeaderboardCard } from './LeaderboardCard';
import { SpacebarKey } from './SpacebarKey';

interface Props {
  settings: Settings;
  credits: number;
  /** görevli Turbo Boost hakkı verdi (stamp modu: staff) */
  turboReady?: boolean;
  /** arka planda otomatik demo uçuşu oynuyor → dikkat çekici çağrı katmanı */
  demo?: boolean;
}

/** Bekleme ekranı HUD'u (roket 3D sahnede rampada süzülür) */
export function AttractScreen({ settings, credits, turboReady = false, demo = false }: Props) {
  const needApproval = settings.requireApproval && credits <= 0;
  const top = settings.stages[settings.stages.length - 1];
  return (
    <div className="absolute inset-0 pointer-events-none">
      <div className="absolute left-0 right-0 top-10 text-center">
        <AnimatePresence mode="wait" initial={false}>
          {demo && !needApproval ? (
            // Attract Mode: demo uçuşunun üzerinde nefes alan, yarı saydam çağrı katmanı
            <motion.div key="demo" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
              <div className="inline-flex items-center gap-2 rounded-full bg-ink/60 px-5 py-1.5 font-display text-[20px] font-semibold tracking-wider text-white">
                <span className="h-3 w-3 rounded-full bg-coral animate-blink" /> CANLI DEMO UÇUŞU
              </div>
              <motion.div
                className="mx-auto mt-4 w-fit rounded-[30px] border-2 border-white/25 bg-ink/45 px-10 py-5"
                animate={{ scale: [1, 1.045, 1], boxShadow: ['0 0 0 rgba(255,211,42,0)', '0 0 46px rgba(255,211,42,.55)', '0 0 0 rgba(255,211,42,0)'] }}
                transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
              >
                <div className="whitespace-nowrap font-display text-[66px] font-bold leading-[1.05] text-white text-outline">
                  <span className="text-gold">SPACE</span> TUŞUNA BAS
                  <br />
                  VE FIRLAT!
                </div>
              </motion.div>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-gold px-6 py-2 font-display text-[24px] font-bold text-ink" style={{ boxShadow: '0 5px 0 #c98a00' }}>
                👑 ZİRVEDE {top.prize.toUpperCase()} VAR • ŞANSINI DENE!
              </div>
            </motion.div>
          ) : (
            <motion.div key="idle" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
              <div className="inline-block rounded-full bg-ink/55 px-5 py-1.5 font-display text-[22px] font-semibold text-white">8 durak · 8 ödül · tek tuş</div>
              <div className="mt-3 font-display text-[78px] font-bold leading-none text-white text-outline">Fırlatmaya Hazır!</div>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 font-display text-[22px] font-semibold text-ink" style={{ boxShadow: '0 5px 0 #ffd32a' }}>
                👑 Zirvede seni <b className="text-coral">{top.prize}</b> bekliyor
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Günün Pilotları: roketin sağında, çağrı katmanı ile alt butonun arasında */}
      <div className="absolute right-3 top-[392px]">
        <LeaderboardCard />
      </div>

      <div className="absolute left-0 right-0 bottom-[30px] flex flex-col items-center gap-5">
        {needApproval ? (
          <div className="card3d px-10 py-5 text-center" style={{ ['--edge' as string]: '#38bdf8' }}>
            <div className="font-display text-[36px] font-bold text-ink">Görevli onayı bekleniyor</div>
            <div className="font-body text-[18px] font-medium text-ink/60">Stamp kartını stant görevlisine göster</div>
          </div>
        ) : (
          <>
            <div className="animate-breathe rounded-full border-b-[8px] border-[#d93848] bg-gradient-to-b from-[#ff6b78] to-coral px-12 py-4" style={{ boxShadow: '0 16px 30px -10px rgba(30,27,75,.5), inset 0 4px 0 rgba(255,255,255,.35)' }}>
              <div className="whitespace-nowrap font-display text-[40px] font-bold leading-none text-white" style={{ textShadow: '0 4px 0 #c2304a' }}>
                OYNAMAK İÇİN <span className="text-gold">SPACEBAR</span>'A BAS
              </div>
            </div>
            <SpacebarKey width={420} autoPress />
          </>
        )}
        {turboReady && <div className="rounded-full bg-flame px-5 py-1.5 font-display text-[22px] font-bold text-white" style={{ boxShadow: '0 5px 0 #d68600' }}>⚡ TURBO BOOST HAZIR (2+ stamp)</div>}
        {settings.requireApproval && credits > 0 && <div className="rounded-full bg-lime px-4 py-1 font-display text-[22px] font-bold text-white">Onaylı hak: {credits}</div>}
      </div>
    </div>
  );
}

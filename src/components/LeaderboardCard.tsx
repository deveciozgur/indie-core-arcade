import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { subscribeLeaderboard, todayTop, TOP_N, type LeaderEntry } from '../lib/leaderboard';

const MEDAL = ['#ffd32a', '#cfd8e8', '#e8a36b'];
const MEDAL_EDGE = ['#d9a800', '#9aa7bd', '#b8733e'];

/**
 * Bekleme ekranı / demo uçuşu: "TOP 5 — GÜNÜN PİLOTLARI" kompakt kartı.
 * Tablo değişince (yeni kayıt / admin sıfırlama) ve gün dönümünde kendini tazeler.
 */
export function LeaderboardCard() {
  const [rows, setRows] = useState<LeaderEntry[]>(todayTop);
  useEffect(() => {
    const refresh = () => setRows(todayTop());
    const off = subscribeLeaderboard(refresh);
    // gece yarısı yeni güne geçiş
    const iv = window.setInterval(refresh, 60_000);
    return () => {
      off();
      clearInterval(iv);
    };
  }, []);

  return (
    <motion.div
      initial={{ x: 60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20, delay: 0.2 }}
      className="card3d w-[282px] px-4 pb-3 pt-3"
      style={{ ['--edge' as string]: '#d9a800' }}
    >
      <div className="flex items-center gap-2">
        <span className="text-[26px] leading-none">🏆</span>
        <div className="leading-none">
          <div className="font-display text-[22px] font-bold text-ink">TOP {TOP_N}</div>
          <div className="font-display text-[15px] font-bold tracking-wide text-[#d99a00]">GÜNÜN PİLOTLARI</div>
        </div>
      </div>
      <div className="mt-2.5 flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {rows.length === 0 ? (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-2xl bg-[#fff7d6] px-3 py-3 text-center font-display text-[17px] font-semibold leading-snug text-ink/70">
              Tablo boş!
              <br />
              <b className="text-ink">İlk pilot sen ol 🚀</b>
            </motion.div>
          ) : (
            rows.map((r, i) => (
              <motion.div
                key={r.id}
                layout
                initial={{ opacity: 0, x: 40, scale: 0.8 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                className="flex items-center gap-2.5 rounded-2xl px-2 py-1"
                style={{ background: i === 0 ? '#fff7d6' : '#f4f6fd' }}
              >
                <div
                  className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full font-display text-[19px] font-bold"
                  style={{ background: MEDAL[i] ?? '#38bdf8', color: i < 3 ? '#1e1b4b' : '#ffffff', boxShadow: `inset 0 -3px 0 ${MEDAL_EDGE[i] ?? '#0e8fc9'}` }}
                >
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-[22px] font-bold leading-tight tracking-[0.08em] text-ink">{r.name}</div>
                  <div className="font-body text-[12px] font-semibold leading-none text-ink/45">{r.passed >= 8 ? '👑 zirve' : `${r.passed}/8 durak`}</div>
                </div>
                <div className="font-display text-[22px] font-bold text-[#d99a00]">{r.score.toLocaleString('tr-TR')}</div>
              </motion.div>
            ))
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

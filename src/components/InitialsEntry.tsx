import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { DEFAULT_NAME, NAME_MAX, normalizeName } from '../lib/leaderboard';

/**
 * Arcade tarzı rumuz girişi: oyuncu günün ilk 5'ine girdiyse sonuç ekranından önce açılır.
 * - Klavye: harf/rakam yaz, Backspace sil, ENTER kaydet; ←→ kutu seç, ↑↓ harf değiştir (klasik arcade).
 * - Ekran: kutuya dokun, ▲▼ ile harf değiştir, KAYDET.
 * - 10 sn hiçbir tuşa/dokunuşa basılmazsa yazılan (boşsa "PILOT") kaydedilir — akış asla takılmaz.
 * - SPACE yok sayılır (oyun sonunda tuşa abanan oyuncu yanlışlıkla kaydetmesin).
 *
 * Tuşlar gizli, salt okunur bir <input>'a odaklanır: böylece "M" (sessiz) gibi genel kısayollar ve kiosk
 * tuş kilidi yazmayı engellemez.
 */

const CHARS = 'ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ0123456789';
const IDLE_MS = 10_000;
const VALID = /^[A-Z0-9ÇĞİÖŞÜ]$/;

interface Props {
  score: number;
  /** girdiği sıra (1–5) */
  rank: number;
  /** ESC menüsü / yönetici paneli açıkken tuşları dinleme ve süre işlemesin */
  active: boolean;
  onDone: (name: string) => void;
}

export function InitialsEntry({ score, rank, active, onDone }: Props) {
  const [chars, setChars] = useState<string[]>(Array(NAME_MAX).fill(''));
  const [cursor, setCursor] = useState(0);
  const [left, setLeft] = useState(IDLE_MS);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastTouch = useRef(performance.now());
  const done = useRef(false);
  const charsRef = useRef(chars);
  charsRef.current = chars;

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onDone(normalizeName(charsRef.current.join('')));
  }, [onDone]);

  const touch = () => {
    lastTouch.current = performance.now();
    setLeft(IDLE_MS);
  };

  // odak gizli alanda kalsın (ESC menüsü / yönetici paneli kapanınca geri al); menüden dönünce süre baştan başlar
  useEffect(() => {
    if (active) inputRef.current?.focus();
    else inputRef.current?.blur();
    touch();
  }, [active]);

  // 10 sn hareketsizlik → otomatik kayıt (menü / panel açıkken süre işlemez)
  useEffect(() => {
    if (!active) return;
    const iv = window.setInterval(() => {
      const rem = IDLE_MS - (performance.now() - lastTouch.current);
      setLeft(Math.max(0, rem));
      if (rem <= 0) finish();
    }, 200);
    return () => clearInterval(iv);
  }, [active, finish]);

  const setAt = (i: number, c: string) => setChars((s) => s.map((x, j) => (j === i ? c : x)));
  /** kutudaki karakteri alfabede ileri/geri çevir (boş kutu: ▲ → A, ▼ → 9) */
  const cycle = (dir: 1 | -1, at = cursor) => {
    const cur = charsRef.current[at];
    const idx = cur ? CHARS.indexOf(cur) : dir === 1 ? -1 : 0;
    setAt(at, CHARS[(idx + dir + CHARS.length) % CHARS.length]);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!active || e.ctrlKey || e.altKey || e.metaKey || e.key === 'Escape') return;
    e.preventDefault();
    touch();
    const k = e.key;
    if (k === 'Enter') return finish();
    if (k === 'ArrowLeft') return setCursor((c) => Math.max(0, c - 1));
    if (k === 'ArrowRight') return setCursor((c) => Math.min(NAME_MAX - 1, c + 1));
    if (k === 'ArrowUp') return cycle(1);
    if (k === 'ArrowDown') return cycle(-1);
    if (k === 'Backspace' || k === 'Delete') {
      if (charsRef.current[cursor]) setAt(cursor, '');
      else if (cursor > 0) {
        setAt(cursor - 1, '');
        setCursor(cursor - 1);
      }
      return;
    }
    if (k.length !== 1 || k === ' ') return;
    const c = k.toLocaleUpperCase('tr-TR');
    if (!VALID.test(c)) return;
    setAt(cursor, c);
    setCursor((i) => Math.min(NAME_MAX - 1, i + 1));
  };

  // ekran butonları odağı gizli alandan çalmasın
  const keep = (e: React.PointerEvent) => {
    e.preventDefault();
    touch();
    inputRef.current?.focus();
  };

  const preview = normalizeName(chars.join(''));
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '🏅';

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(30,27,75,0.45), rgba(12,10,40,0.85))' }}>
      <input ref={inputRef} readOnly value="" onKeyDown={onKeyDown} aria-label="Rumuz" className="absolute h-px w-px opacity-0" />
      <motion.div
        initial={{ scale: 0.3, y: 300, rotate: -8 }}
        animate={{ scale: 1, y: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 240, damping: 15 }}
        className="relative w-[980px] rounded-[48px] bg-white px-14 pb-10 pt-14 text-center"
        style={{ borderBottom: '12px solid #d9a800', boxShadow: '0 40px 80px -20px rgba(30,27,75,.6)' }}
      >
        <motion.div
          initial={{ scale: 0, rotate: -10 }}
          animate={{ scale: 1, rotate: -2 }}
          transition={{ delay: 0.15, type: 'spring', stiffness: 400, damping: 11 }}
          className="absolute -top-12 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gold px-12 py-3 font-display text-[54px] font-bold leading-none text-ink"
          style={{ boxShadow: 'inset 0 -8px 0 rgba(0,0,0,.15), 0 14px 26px -10px rgba(30,27,75,.5)' }}
        >
          {medal} GÜNÜN {rank}. PİLOTU!
        </motion.div>

        <div className="mt-4 font-display text-[26px] font-semibold text-ink/60">Uçuş Skorun</div>
        <div className="font-display text-[84px] font-bold leading-none text-[#d99a00]" style={{ textShadow: '0 5px 0 rgba(217,154,0,.25)' }}>
          {score.toLocaleString('tr-TR')}
        </div>
        <div className="mt-5 font-display text-[28px] font-bold text-ink">Rumuzunu ya da stüdyo kısaltmanı yaz!</div>

        <div className="mt-6 flex justify-center gap-4">
          {chars.map((c, i) => {
            const on = i === cursor;
            return (
              <div key={i} className="flex flex-col items-center gap-2">
                <button onPointerDown={(e) => (keep(e), setCursor(i), cycle(1, i))} className={`h-10 w-[96px] rounded-xl font-display text-[24px] font-bold ${on ? 'bg-sky text-white' : 'bg-[#eef1fb] text-ink/40'}`} tabIndex={-1}>
                  ▲
                </button>
                <motion.div
                  onPointerDown={(e) => (keep(e), setCursor(i))}
                  animate={on ? { y: [0, -4, 0] } : { y: 0 }}
                  transition={on ? { repeat: Infinity, duration: 0.9 } : {}}
                  className="grid h-[120px] w-[96px] place-items-center rounded-2xl font-display text-[76px] font-bold leading-none"
                  style={{ background: on ? '#fff7d6' : '#f4f6fd', color: c ? '#1e1b4b' : 'rgba(30,27,75,.18)', boxShadow: on ? '0 0 0 5px #ffd32a, 0 8px 0 #d9a800' : '0 6px 0 #d6dcf2' }}
                >
                  {c || (on ? '_' : '·')}
                </motion.div>
                <button onPointerDown={(e) => (keep(e), setCursor(i), cycle(-1, i))} className={`h-10 w-[96px] rounded-xl font-display text-[24px] font-bold ${on ? 'bg-sky text-white' : 'bg-[#eef1fb] text-ink/40'}`} tabIndex={-1}>
                  ▼
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-center gap-4">
          <button
            onPointerDown={(e) => {
              keep(e);
              finish();
            }}
            tabIndex={-1}
            className="rounded-full bg-gradient-to-b from-[#3fe58a] to-lime px-12 py-3 font-display text-[34px] font-bold text-white"
            style={{ boxShadow: 'inset 0 -7px 0 #1fa85a', textShadow: '0 3px 0 rgba(30,27,75,.25)' }}
          >
            KAYDET ({preview})
          </button>
        </div>
        <div className="mt-4 font-body text-[17px] font-medium text-ink/50">Klavyeyle yaz · ENTER kaydet · ←→ kutu · ↑↓ harf · en fazla {NAME_MAX} karakter</div>

        <div className="mt-5 flex items-center gap-4">
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#eef1fb]">
            <div className="h-full rounded-full bg-gold transition-[width] duration-200 ease-linear" style={{ width: `${(left / IDLE_MS) * 100}%` }} />
          </div>
          <div className="w-[330px] text-right font-display text-[17px] font-semibold text-ink/50">
            {Math.ceil(left / 1000)} sn sonra “{chars.join('') ? preview : DEFAULT_NAME}” kaydedilir
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/**
 * "Günün Pilotları" — günlük liderlik tablosu ve Uçuş Skoru.
 *
 * Yalnızca görsel/rekabet katmanıdır: ödül, stok, kazanma oranı ve zamanlama mantığına DOKUNMAZ.
 * Skor, motorun "hit" olaylarından hesaplanır (GameScreen):
 *   durak puanı = (100 + 150 × isabet) × durak no × kombo çarpanı
 *     isabet       = 1 − |sapma| / görünen tolerans   (0…1; merkeze ne kadar yakınsa o kadar yüksek)
 *     kombo çarpanı = 1 + 0.1 × (kombo − 1)           (ardışık geçilen durak serisi)
 *   zirve bonusu = +1000
 * En yüksek olası skor ≈ 14 200.
 *
 * Kayıt: localStorage (Electron'da %APPDATA%\Indie Core Launchpad). Takvim günü değişince tablo kendiliğinden
 * yeni güne geçer; Admin → İstatistik → "Liderlik Tablosunu Sıfırla (Yeni Gün)" elle sıfırlar.
 */
import { ledgerNow } from './clock';

const KEY = 'ic-launchpad-leaderboard-v1';
export const TOP_N = 5;
export const NAME_MAX = 5;
export const DEFAULT_NAME = 'PILOT';
export const SUMMIT_BONUS = 1000;

export interface LeaderEntry {
  /** oyun kaydının kimliği (PlayLog.id) */
  id: string;
  name: string;
  score: number;
  /** geçilen durak (0–8) */
  passed: number;
  ts: number;
}

interface Board {
  /** tablonun ait olduğu gün (yerel saat, YYYY-MM-DD) */
  day: string;
  entries: LeaderEntry[];
}

/** Tek bir başarılı durağın puanı */
export function hitPoints(stageIdx: number, diffMs: number, toleranceMs: number, combo: number) {
  const acc = Math.max(0, Math.min(1, 1 - Math.abs(diffMs) / Math.max(1, toleranceMs)));
  return Math.round((100 + 150 * acc) * (stageIdx + 1) * (1 + 0.1 * Math.max(0, combo - 1)));
}

const dayKey = (t = ledgerNow()) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const listeners = new Set<() => void>();
export function subscribeLeaderboard(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
const notify = () => {
  for (const l of listeners) l();
};

function read(): Board {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const b = JSON.parse(raw) as Board;
      if (b && typeof b.day === 'string' && Array.isArray(b.entries)) {
        const entries = b.entries.filter((e) => e && typeof e.id === 'string' && typeof e.score === 'number' && Number.isFinite(e.score));
        return { day: b.day, entries };
      }
    }
  } catch {
    /* bozuk kayıt: boş tablo */
  }
  return { day: dayKey(), entries: [] };
}

function write(b: Board) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch (e) {
    console.error('Liderlik tablosu yazılamadı', e);
  }
  notify();
}

/** sıralama: yüksek skor önde; eşitlikte önce yapan önde */
const byRank = (a: LeaderEntry, b: LeaderEntry) => b.score - a.score || a.ts - b.ts;

/** Bugünün tablosu (en iyi TOP_N); gün değiştiyse boş */
export function todayTop(): LeaderEntry[] {
  const b = read();
  if (b.day !== dayKey()) return [];
  return [...b.entries].sort(byRank).slice(0, TOP_N);
}

/** Bu skor bugünün ilk 5'ine girer mi? Girerse sıra (1–5), girmezse null */
export function qualifyingRank(score: number, ts = ledgerNow()): number | null {
  if (score <= 0) return null;
  const top = todayTop();
  const rank = top.filter((e) => byRank(e, { id: '', name: '', score, passed: 0, ts }) < 0).length + 1;
  return rank <= TOP_N ? rank : null;
}

/** Rumuzu arcade biçimine getir: büyük harf (Türkçe), yalnızca harf/rakam, en fazla 5 karakter; boşsa PILOT */
export function normalizeName(raw: string) {
  const s = raw
    .toLocaleUpperCase('tr-TR')
    .replace(/[^A-Z0-9ÇĞİÖŞÜ]/g, '')
    .slice(0, NAME_MAX);
  return s || DEFAULT_NAME;
}

/** Tabloya ekle (aynı oyun ikinci kez eklenmez); gün değiştiyse önce yeni güne geçer */
export function addEntry(e: Omit<LeaderEntry, 'name'> & { name: string }) {
  const today = dayKey();
  const b = read();
  const entries = b.day === today ? b.entries : [];
  if (entries.some((x) => x.id === e.id)) return;
  entries.push({ ...e, name: normalizeName(e.name) });
  // bugün için yalnızca ilk 20 tutulur (tablo küçük kalsın)
  write({ day: today, entries: entries.sort(byRank).slice(0, 20) });
}

/** Admin: "Liderlik Tablosunu Sıfırla (Yeni Gün)" */
export function resetLeaderboard() {
  write({ day: dayKey(), entries: [] });
}

/** tam yedek / geri yükleme için ham veri */
export function exportLeaderboard(): Board {
  return read();
}
export function importLeaderboard(b: unknown) {
  if (!b || typeof b !== 'object') return;
  const x = b as Board;
  if (typeof x.day !== 'string' || !Array.isArray(x.entries)) return;
  write({ day: x.day, entries: x.entries.filter((e) => e && typeof e.id === 'string' && typeof e.score === 'number').slice(0, 20) });
}

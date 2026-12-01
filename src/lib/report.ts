import { download, stamp } from './store';
import type { PlayLog, Settings } from './types';

/**
 * Etkinlik analitiği ve tek tıkla gün sonu raporu (Admin Paneli).
 *
 * Ayrı bir sayaç tutulmaz: her oyun kaydı (PlayLog) zaten zaman damgasıyla saklanır; özetler ve saatlik
 * yoğunluk bu kayıtlardan hesaplanır. Böylece log yedeği / geri yükleme ile rapor her zaman tutarlıdır.
 */

/** Büyük ödül (şampiyon) eşiği: Admin'deki "Şampiyon kutlama ekranı" ayarı; kapalıysa Durak 7 */
export const championMin = (s: Settings) => (s.championFrom > 0 ? s.championFrom : 7);

const isPrize = (l: PlayLog) => !!l.prizeStage || !!l.backup;

export interface Summary {
  plays: number;
  prizes: number;
  champions: number;
  /** ortalama geçilen durak (0–8) */
  avgStage: number;
}

export function summarize(logs: PlayLog[], settings: Settings): Summary {
  const min = championMin(settings);
  let prizes = 0;
  let champions = 0;
  let stages = 0;
  for (const l of logs) {
    if (isPrize(l)) prizes++;
    if ((l.prizeStage ?? 0) >= min) champions++;
    stages += l.passed || 0;
  }
  return { plays: logs.length, prizes, champions, avgStage: logs.length ? stages / logs.length : 0 };
}

const p2 = (n: number) => String(n).padStart(2, '0');
/** yerel gün anahtarı YYYY-MM-DD */
export const dayOf = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const hourRange = (h: number) => `${p2(h)}:00–${p2((h + 1) % 24)}:00`;

export interface HourBucket {
  day: string;
  hour: number;
  plays: number;
  prizes: number;
  champions: number;
}

/** Gün + saat bazında oyun / ödül / büyük ödül sayıları (eskiden yeniye) */
export function hourly(logs: PlayLog[], settings: Settings): HourBucket[] {
  const min = championMin(settings);
  const map = new Map<string, HourBucket>();
  for (const l of logs) {
    const day = dayOf(l.ts);
    const hour = new Date(l.ts).getHours();
    const key = `${day} ${p2(hour)}`;
    let b = map.get(key);
    if (!b) map.set(key, (b = { day, hour, plays: 0, prizes: 0, champions: 0 }));
    b.plays++;
    if (isPrize(l)) b.prizes++;
    if ((l.prizeStage ?? 0) >= min) b.champions++;
  }
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v);
}

/** Kayıtlarda geçen günler (yeniden eskiye) */
export const daysWithPlays = (logs: PlayLog[]) => [...new Set(logs.map((l) => dayOf(l.ts)))].sort().reverse();

// ------------------------------------------------------------------ CSV
// Türkçe Excel noktalı virgülü ayraç, virgülü ondalık işareti olarak bekler.
const SEP = ';';
const cell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (...cols: unknown[]) => cols.map(cell).join(SEP);
const dec = (n: number, d = 2) => n.toFixed(d).replace('.', ',');

/** Gün sonu raporu: özet + saatlik dağılım + kalan stok + tüm oyun geçmişi (tek dosya, bölümlü) */
export function buildReportCSV(logs: PlayLog[], settings: Settings, now = new Date()): string {
  const sum = summarize(logs, settings);
  const min = championMin(settings);
  const prizesByStage = Array(settings.stages.length).fill(0) as number[];
  let backups = 0;
  for (const l of logs) {
    if (l.prizeStage) prizesByStage[l.prizeStage - 1]++;
    else if (l.backup) backups++;
  }
  // (50 bin kayıtta yayma operatörü yığını aşabilir → reduce)
  const first = logs.length ? logs.reduce((m, l) => Math.min(m, l.ts), Infinity) : null;
  const last = logs.length ? logs.reduce((m, l) => Math.max(m, l.ts), -Infinity) : null;
  const fmt = (ts: number | null) => (ts === null ? '' : new Date(ts).toLocaleString('tr-TR'));
  const lines: string[] = [];

  lines.push(row('ETKİNLİK RAPORU', `${settings.title} ${settings.subtitle}`.trim()));
  lines.push(row('Oluşturulma', now.toLocaleString('tr-TR')));
  lines.push(row('İlk oyun', fmt(first)));
  lines.push(row('Son oyun', fmt(last)));
  lines.push(row('Kural modu', settings.ruleMode === 'safe' ? 'Mod A · Güvenli' : 'Mod B · Ya Hep Ya Hiç'));
  lines.push('');
  lines.push(row('ÖZET', 'Değer'));
  lines.push(row('Toplam oyun', sum.plays));
  lines.push(row('Kazanılan toplam ödül', sum.prizes));
  lines.push(row(`Büyük ödül (şampiyon, Durak ${min}+)`, sum.champions));
  lines.push(row('Zirve (Durak 8)', logs.filter((l) => l.summit).length));
  lines.push(row('Ödülsüz oyun', sum.plays - sum.prizes));
  lines.push(row('Ortalama ulaşılan durak', dec(sum.avgStage)));
  lines.push(row('Ödül oranı (%)', dec(sum.plays ? (sum.prizes / sum.plays) * 100 : 0, 1)));
  lines.push('');

  lines.push(row('SAATLİK DAĞILIM'));
  lines.push(row('Tarih', 'Saat aralığı', 'Oyun', 'Ödül', 'Büyük ödül'));
  for (const b of hourly(logs, settings)) lines.push(row(b.day, hourRange(b.hour), b.plays, b.prizes, b.champions));
  lines.push('');

  lines.push(row('KALAN STOK'));
  lines.push(row('Durak', 'Ödül', 'Kalan stok', 'Dağıtılan', 'Günlük limit', 'Saatlik limit'));
  settings.stages.forEach((s, i) => lines.push(row(i + 1, s.prize, s.stock, prizesByStage[i], s.maxPerDay || 'limitsiz', s.maxPerHour || 'limitsiz')));
  lines.push(row('Yedek', settings.backupPrize.name, settings.backupPrize.stock, backups, '', ''));
  lines.push('');

  lines.push(row('OYUN GEÇMİŞİ'));
  lines.push(row('Kod', 'Tarih', 'Saat', 'Oyuncu', 'Stamp', 'Geçilen durak', 'Yandığı durak', 'Ödülü aldı', 'Zirve', 'Ödül durağı', 'Ödül', 'Mod', 'Turbo', 'Yedek ödül', 'Puan'));
  for (const l of [...logs].sort((a, b) => a.ts - b.ts)) {
    const d = new Date(l.ts);
    lines.push(
      row(
        l.id.toUpperCase(),
        d.toLocaleDateString('tr-TR'),
        d.toLocaleTimeString('tr-TR'),
        l.player,
        l.stamps,
        l.passed,
        l.failedAt ?? '',
        l.cashedOut ? 'evet' : 'hayır',
        l.summit ? 'evet' : 'hayır',
        l.prizeStage ?? '',
        l.prizeName ?? '',
        l.mode === 'safe' ? 'A' : 'B',
        l.turbo ? 'evet' : 'hayır',
        l.backup ? 'evet' : 'hayır',
        l.score ?? '',
      ),
    );
  }
  // BOM + CRLF: Excel Türkçe karakterleri ve satırları doğru okusun
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** "Etkinlik Raporunu İndir (CSV)" */
export function downloadReport(logs: PlayLog[], settings: Settings) {
  download(`etkinlik-raporu-${stamp()}.csv`, buildReportCSV(logs, settings), 'text/csv;charset=utf-8');
}

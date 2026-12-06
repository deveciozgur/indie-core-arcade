import { describe, expect, it } from 'vitest';
import { fairSettings, makeLog } from '../test/fixtures';
import { buildReportCSV, hourly, summarize } from './report';

const h = (hour: number, min = 0) => new Date(2026, 11, 6, hour, min).getTime();

const logs = [
  makeLog({ ts: h(10, 5), passed: 2, prizeStage: 2, prizeName: 'B' }),
  makeLog({ ts: h(10, 40), passed: 0 }),
  makeLog({ ts: h(11, 15), passed: 8, summit: true, prizeStage: 8, prizeName: 'PS5', failedAt: null }),
  makeLog({ ts: h(11, 20), passed: 5, backup: true, prizeName: 'Sürpriz; "özel"' }),
];

describe('summarize / hourly', () => {
  it('ödül, şampiyon ve ortalama durağı loglardan hesaplar (yedek ödül dahil)', () => {
    expect(summarize(logs, fairSettings({ championFrom: 7 }))).toEqual({ plays: 4, prizes: 3, champions: 1, avgStage: 15 / 4 });
    expect(summarize([], fairSettings()).avgStage).toBe(0);
  });

  it('şampiyon eşiği ayara uyar; kapalıysa Durak 7 kabul edilir', () => {
    const l = [makeLog({ prizeStage: 7 })];
    expect(summarize(l, fairSettings({ championFrom: 8 })).champions).toBe(0);
    expect(summarize(l, fairSettings({ championFrom: 0 })).champions).toBe(1);
  });

  it('saatlik dağılım eskiden yeniye gruplanır', () => {
    expect(hourly(logs, fairSettings()).map((b) => [b.hour, b.plays, b.prizes, b.champions])).toEqual([
      [10, 2, 1, 0],
      [11, 2, 2, 1],
    ]);
  });
});

describe('buildReportCSV (Türkçe Excel biçimi)', () => {
  const csv = buildReportCSV(logs, fairSettings(), new Date(h(12)));
  const lines = csv.slice(1).split('\r\n');

  it('BOM ile başlar, CRLF ile biter, çıplak LF içermez', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('noktalı virgül ayraç ve ondalık virgül kullanır', () => {
    expect(lines).toContain('Toplam oyun;4');
    expect(lines).toContain('Ortalama ulaşılan durak;3,75');
    expect(lines).toContain('Ödül oranı (%);75,0');
  });

  it('ayraç veya tırnak içeren hücreler tırnaklanır', () => {
    expect(csv).toContain('"Sürpriz; ""özel"""');
  });

  it('kalan stok bölümü her durak ve yedek havuz için bir satır içerir', () => {
    const i = lines.indexOf('KALAN STOK');
    expect(lines.slice(i + 2, i + 11).map((l) => l.split(';')[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', 'Yedek']);
  });

  it('oyun geçmişi tüm logları zaman sırasıyla içerir', () => {
    const i = lines.indexOf('OYUN GEÇMİŞİ');
    expect(lines.slice(i + 2).filter(Boolean)).toHaveLength(logs.length);
  });
});

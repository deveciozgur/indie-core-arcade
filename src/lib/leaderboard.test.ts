import { describe, expect, it, vi } from 'vitest';
import { storage } from '../test/setup';
import { ledgerClock } from './clock';
import { addEntry, hitPoints, importLeaderboard, normalizeName, qualifyingRank, resetLeaderboard, todayTop } from './leaderboard';


// tablo günü defter saatiyle hesaplanır: sahte duvar saatine geçince defter yeniden bağlanır (büyük sıçramaları kendisi yok sayar)
const at = (iso: string) => {
  vi.useFakeTimers({ now: new Date(iso), toFake: ['Date'] });
  ledgerClock.init(0);
};
let n = 0;
const add = (score: number, extra: { name?: string; ts?: number; id?: string } = {}) =>
  addEntry({ id: extra.id ?? `e${++n}`, name: extra.name ?? 'X', score, passed: 3, ts: extra.ts ?? Date.now() });

describe('hitPoints', () => {
  it('merkez isabet, durak no ve kombo çarpanını uygular', () => {
    expect(hitPoints(0, 0, 100, 1)).toBe(250);
    expect(hitPoints(7, 0, 16, 8)).toBe(Math.round(250 * 8 * 1.7));
  });
  it('pencere dışı sapma en az taban puanı verir, negatif olmaz', () => {
    expect(hitPoints(2, 999, 50, 1)).toBe(300);
    expect(hitPoints(0, -50, 100, 0)).toBe(175);
  });
});

describe('normalizeName', () => {
  it('Türkçe büyük harfe çevirir, harf/rakam dışını atar, 5 karaktere keser', () => {
    expect(normalizeName('ali!')).toBe('ALİ');
    expect(normalizeName('çağrı ışık')).toBe('ÇAĞRI');
    expect(normalizeName('  ')).toBe('PILOT');
  });
});

describe('günlük tablo', () => {
  it('boş tabloda pozitif skor 1. sıraya girer, 0 puan girmez', () => {
    expect(qualifyingRank(10)).toBe(1);
    expect(qualifyingRank(0)).toBeNull();
  });

  it('ilk 5 dolunca daha düşük skor girmez; eşit skorda önce yapan önde kalır', () => {
    at('2026-12-06T12:00:00');
    for (const s of [500, 400, 300, 200, 100]) add(s, { ts: Date.now() - 1000 });
    expect(qualifyingRank(50)).toBeNull();
    expect(qualifyingRank(100)).toBeNull(); // eşit ama daha geç
    expect(qualifyingRank(450)).toBe(2);
    expect(todayTop().map((e) => e.score)).toEqual([500, 400, 300, 200, 100]);
  });

  it('aynı oyun iki kez eklenmez ve isim normalize edilir', () => {
    add(100, { id: 'same', name: 'ayşe' });
    add(100, { id: 'same', name: 'ayşe' });
    expect(todayTop()).toHaveLength(1);
    expect(todayTop()[0].name).toBe('AYŞE');
  });

  it('gece yarısı tablo yeni güne geçer', () => {
    at('2026-12-06T23:59:00');
    add(900);
    expect(todayTop()).toHaveLength(1);
    at('2026-12-07T00:01:00');
    expect(todayTop()).toEqual([]);
    expect(qualifyingRank(1)).toBe(1);
    add(5);
    expect(todayTop().map((e) => e.score)).toEqual([5]);
  });

  it('sıfırlama ve bozuk kayıt tabloyu boşaltır', () => {
    add(100);
    resetLeaderboard();
    expect(todayTop()).toEqual([]);
    storage.setItem('ic-launchpad-leaderboard-v1', '{bozuk');
    expect(todayTop()).toEqual([]);
  });

  it('yedekten içe aktarma geçersiz satırları atar', () => {
    at('2026-12-06T10:00:00');
    importLeaderboard({ day: '2026-12-06', entries: [{ id: 'a', name: 'A', score: 10, passed: 1, ts: 1 }, { id: 2, score: 5 }, null] });
    expect(todayTop().map((e) => e.id)).toEqual(['a']);
    importLeaderboard('çöp');
    expect(todayTop()).toHaveLength(1);
  });
});

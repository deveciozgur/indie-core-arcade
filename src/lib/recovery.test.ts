import { describe, expect, it } from 'vitest';
import { nextReloadDelay } from './recovery';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('yeniden yükleme beklemesi', () => {
  it('art arda hatalarda 3 sn’den 60 sn’ye kadar ikiye katlanır', () => {
    const s = mem();
    const got = [0, 1, 2, 3, 4, 5, 6].map((i) => nextReloadDelay(1000 + i * 1000, s));
    expect(got).toEqual([3000, 6000, 12000, 24000, 48000, 60000, 60000]);
  });

  it('2 dk sorunsuz çalışınca başa döner', () => {
    const s = mem();
    nextReloadDelay(0, s);
    nextReloadDelay(1000, s);
    expect(nextReloadDelay(1000 + 120_001, s)).toBe(3000);
  });

  it('bozuk sayaçta baştan başlar', () => {
    const s = mem();
    s.setItem('ic-launchpad-reloads', '{bozuk');
    expect(nextReloadDelay(0, s)).toBe(3000);
  });
});

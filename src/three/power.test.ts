import { describe, expect, it } from 'vitest';
import { POWER_COLORS, power, powerTier, stepPower } from './power';

describe('powerTier', () => {
  it('kombo eşikleri: x3, x5, x8', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(powerTier)).toEqual([0, 0, 0, 1, 1, 2, 2, 2, 3]);
  });
});

describe('stepPower', () => {
  it('kademe atlayınca darbe verir, renk ve seviye hedefe oturur; seri bitince başa döner', () => {
    stepPower(5, 1 / 60);
    expect(power.tier).toBe(2);
    expect(power.pop).toBeGreaterThan(0.9);
    for (let i = 0; i < 180; i++) stepPower(5, 1 / 60);
    expect(power.level).toBeCloseTo(2, 2);
    expect(power.color.b).toBeCloseTo(POWER_COLORS[2].b, 2);
    expect(power.pop).toBe(0);
    stepPower(0, 1 / 60);
    expect(power.pop).toBe(0); // düşüşte darbe yok
    for (let i = 0; i < 180; i++) stepPower(0, 1 / 60);
    expect(power.level).toBeCloseTo(0, 2);
  });
  it('kare hızından bağımsızdır (60 ve 120 FPS aynı sonuca varır)', () => {
    const run = (fps: number) => {
      for (let i = 0; i < fps * 5; i++) stepPower(0, 1 / fps);
      for (let i = 0; i < fps / 5; i++) stepPower(8, 1 / fps);
      return power.level;
    };
    expect(run(60)).toBeCloseTo(run(120), 5);
  });
});

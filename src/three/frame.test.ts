import { describe, expect, it } from 'vitest';
import { framesPerDraw } from './frame';

describe('framesPerDraw', () => {
  it("60 FPS'e en yakın tam bölen, 50 FPS altına inmeden", () => {
    const cases: [number, number][] = [
      [60, 1],
      [50, 1],
      [75, 1],
      [90, 1],
      [100, 2],
      [120, 2],
      [144, 2],
      [165, 3],
      [240, 4],
    ];
    for (const [hz, n] of cases) expect(framesPerDraw(hz), `${hz} Hz`).toBe(n);
  });
  it('geçersiz ölçümde her yenilemede çizer', () => {
    expect(framesPerDraw(0)).toBe(1);
    expect(framesPerDraw(NaN)).toBe(1);
    expect(framesPerDraw(Infinity)).toBe(1);
  });
});

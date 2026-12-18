import { describe, expect, it } from 'vitest';
import { framesPerDraw } from './frame';

describe('framesPerDraw', () => {
  it("60 FPS altına inmeyen en büyük tam bölen", () => {
    const cases: [number, number][] = [
      [60, 1],
      [50, 1],
      [75, 1],
      [90, 1],
      [59.94, 1],
      [100, 1],
      [119.88, 2],
      [120, 2],
      [144, 2],
      [165, 2],
      [180, 3],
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

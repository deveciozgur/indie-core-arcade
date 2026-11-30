/**
 * Kalp atışı (lub-dub) nabız eğrisi — motorun ses kalp atışıyla aynı periyotta.
 * Durak 6: 720 ms, Durak 8 (zirve): 520 ms. 0..1 döner.
 */
export function heartbeatPulse(time: number, stageIdx: number) {
  const period = stageIdx >= 7 ? 0.52 : 0.72;
  const ph = (time % period) / period;
  const lub = Math.max(0, 1 - ph * 6.5);
  const dub = Math.max(0, 1 - Math.abs(ph - 0.27) * 7.5) * 0.65;
  return Math.min(1, lub + dub);
}

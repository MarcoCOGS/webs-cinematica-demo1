export const END = 408;
export const HOLDS: Record<number, number> = { 120: 14, 264: 14, 408: 70 };
const HOLD_FRAMES = [120, 264, 408];
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
export const wrap = (n: number, count: number) => ((n % count) + count) % count;
export const circularDistance = (a: number, b: number, count: number) => {
  const distance = Math.abs(wrap(a, count) - wrap(b, count));
  return Math.min(distance, count - distance);
};
export const shortestAngle = (frame: number, count: number) => {
  const value = wrap(frame, count);
  return value > count / 2 ? value - count : value;
};
export function uOf(frame: number, hold = 0) {
  return (
    frame +
    HOLD_FRAMES.filter((key) => key < frame).reduce(
      (sum, key) => sum + HOLDS[key],
      0,
    ) +
    (HOLDS[frame] || 0) * hold
  );
}
export const TOTAL = uOf(END, 1);
export function at(unit: number): {
  frame: number;
  hold: number | null;
  progress: number;
} {
  const u = clamp(unit, 0, TOTAL);
  let accumulated = 0;
  for (const frame of HOLD_FRAMES) {
    const start = frame + accumulated;
    if (u <= start) return { frame: u - accumulated, hold: null, progress: 0 };
    if (u <= start + HOLDS[frame])
      return { frame, hold: frame, progress: (u - start) / HOLDS[frame] };
    accumulated += HOLDS[frame];
  }
  return { frame: END, hold: END, progress: 1 };
}
export const CUES = [
  ["c-hero", -10, uOf(8)],
  ["c-wash", uOf(26), uOf(96)],
  ["c-polish", uOf(110), uOf(128)],
  ["c-bike", uOf(146), uOf(188)],
  ["c-coat", uOf(244), uOf(272)],
  ["c-light", uOf(316), uOf(350)],
  ["c-wrap", uOf(396), uOf(408, 0.5)],
  ["c-end", uOf(408, 0.62), TOTAL + 9],
] as const;
export const GO: Record<string, number> = {
  top: 0,
  wash: uOf(40),
  coat: uOf(264, 0.5),
  wrap: uOf(408, 0.3),
  book: TOTAL,
};
export const STATIC_FRAMES = [0, 60, 120, 167, 264, 333, 408, 408];
export function staticStep(unit: number) {
  for (let i = CUES.length - 1; i >= 0; i--)
    if (unit >= Math.max(0, CUES[i][1] - 4)) return i;
  return 0;
}
export function interpolate(keys: number[][], frame: number): number[] {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < frame) i++;
  const a = keys[i - 1],
    b = keys[i];
  const t = clamp((frame - a[0]) / (b[0] - a[0] || 1), 0, 1);
  const eased = t * t * (3 - 2 * t);
  return a.map((value, index) => value + (b[index] - value) * eased);
}

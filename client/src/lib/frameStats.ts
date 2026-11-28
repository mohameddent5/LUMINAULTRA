/** Frame-to-frame consensus for the camera capture: median and a robust spread (MAD x 1.4826), so one bad frame cannot move a number. */
export interface FrameSample { eyeDeg: number; comDeg: number; midPct: number; irisRel: number }
export interface Spread { med: number; sd: number }
export interface FrameStats { n: number; eye: Spread; com: Spread; mid: Spread; iris: Spread; /** phone roll from the tilt sensor during the capture, degrees; null when the device gave none. Sign convention not verified on a live device. */ tiltDeg?: number | null; /** frames dropped as outliers before the spread was computed (landmark glitches, blinks, head jerks) */ dropped?: number }

const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const spread = (a: number[]): Spread => { const m = med(a); return { med: m, sd: 1.4826 * med(a.map((v) => Math.abs(v - m))) }; };

/** Per-field floors so a very steady capture does not make normal jitter look like an outlier. Our own screening choice, not from a paper. */
const FLOOR: Record<keyof FrameSample, number> = { eyeDeg: 0.5, comDeg: 0.5, midPct: 0.5, irisRel: 0.004 };
const OUTLIER_Z = 3.5;
/** Drop frames that sit far from the capture's own median on any measure; keep the rest. Returns the kept frames. */
export function dropOutlierFrames(samples: FrameSample[]): FrameSample[] {
  const s = samples.filter((x) => Object.values(x).every((v) => Number.isFinite(v)));
  if (s.length < 8) return s;
  const keys = Object.keys(FLOOR) as (keyof FrameSample)[];
  const st = keys.map((k) => spread(s.map((x) => x[k])));
  const kept = s.filter((x) => keys.every((k, i) => Math.abs(x[k] - st[i].med) / Math.max(st[i].sd, FLOOR[k]) <= OUTLIER_Z));
  return kept.length >= 5 ? kept : s;
}

export function summarizeFrames(samples: FrameSample[]): FrameStats | null {
  const all = samples.filter((x) => Object.values(x).every((v) => Number.isFinite(v)));
  const s = dropOutlierFrames(all);
  if (s.length < 5) return null;
  return { n: s.length, dropped: all.length - s.length, eye: spread(s.map((x) => x.eyeDeg)), com: spread(s.map((x) => x.comDeg)), mid: spread(s.map((x) => x.midPct)), iris: spread(s.map((x) => x.irisRel)) };
}

export const EYE_SD_TOL_DEG = 2.5;

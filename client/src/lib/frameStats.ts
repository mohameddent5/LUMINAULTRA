/** Frame-to-frame consensus for the camera capture: median and a robust spread (MAD x 1.4826), so one bad frame cannot move a number. */
export interface FrameSample { eyeDeg: number; comDeg: number; midPct: number; irisRel: number; /** per-frame confidence weight from a measured signal (1/(1+motion px) on the live path); the plain median is used when any kept frame lacks it */ conf?: number }
export interface Spread { med: number; sd: number }
export interface FrameStats { n: number; eye: Spread; com: Spread; mid: Spread; iris: Spread; /** phone roll from the tilt sensor during the capture, degrees; null when the device gave none. Sign convention not verified on a live device. */ tiltDeg?: number | null; /** frames dropped as outliers before the spread was computed (landmark glitches, blinks, head jerks) */ dropped?: number }

const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const spread = (a: number[]): Spread => { const m = med(a); return { med: m, sd: 1.4826 * med(a.map((v) => Math.abs(v - m))) }; };

/** Weighted median: the value where the cumulative weight first reaches half the total. */
export const wmed = (vals: number[], w: number[]): number => {
  const p = vals.map((v, i) => ({ v, w: Math.max(0, w[i]) })).filter((x) => Number.isFinite(x.v)).sort((a, b) => a.v - b.v);
  const total = p.reduce((s, x) => s + x.w, 0);
  if (!p.length || !(total > 0)) return med(vals);
  let acc = 0;
  for (let i = 0; i < p.length; i += 1) {
    acc += p[i].w;
    if (acc > total / 2) return p[i].v;
    if (acc === total / 2 && i + 1 < p.length) return (p[i].v + p[i + 1].v) / 2;
  }
  return p[p.length - 1].v;
};

/** Weighted median with a weighted MAD spread; steady frames pull the summary toward their own readings. */
export const wspread = (vals: number[], w: number[]): Spread => { const m = wmed(vals, w); return { med: m, sd: 1.4826 * wmed(vals.map((v) => Math.abs(v - m)), w) }; };

/** Per-field floors so a very steady capture does not make normal jitter look like an outlier. Our own screening choice, not from a paper. */
const FLOOR: Record<(typeof MEASURED)[number], number> = { eyeDeg: 0.5, comDeg: 0.5, midPct: 0.5, irisRel: 0.004 };
const OUTLIER_Z = 3.5;
/** Drop frames that sit far from the capture's own median on any measure; keep the rest. Returns the kept frames. */
/** The four measured frame values; the optional confidence weight is not a measurement and never gates a frame. */
const MEASURED = ["eyeDeg", "comDeg", "midPct", "irisRel"] as const;

export function dropOutlierFrames(samples: FrameSample[]): FrameSample[] {
  const s = samples.filter((x) => MEASURED.every((k) => Number.isFinite(x[k])));
  if (s.length < 8) return s;
  const keys = MEASURED;
  const st = keys.map((k) => spread(s.map((x) => x[k])));
  const kept = s.filter((x) => keys.every((k, i) => Math.abs(x[k] - st[i].med) / Math.max(st[i].sd, FLOOR[k]) <= OUTLIER_Z));
  return kept.length >= 5 ? kept : s;
}

export function summarizeFrames(samples: FrameSample[]): FrameStats | null {
  const all = samples.filter((x) => MEASURED.every((k) => Number.isFinite(x[k])));
  const s = dropOutlierFrames(all);
  if (s.length < 5) return null;
  const w = s.map((x) => x.conf ?? NaN);
  const weighted = w.every((x) => Number.isFinite(x) && x > 0);
  const agg = weighted
    ? (pick: (x: FrameSample) => number): Spread => wspread(s.map(pick), w)
    : (pick: (x: FrameSample) => number): Spread => spread(s.map(pick));
  return { n: s.length, dropped: all.length - s.length, eye: agg((x) => x.eyeDeg), com: agg((x) => x.comDeg), mid: agg((x) => x.midPct), iris: agg((x) => x.irisRel) };
}

export const EYE_SD_TOL_DEG = 2.5;

/**
 * Agreement across several analysed frames of the same smile. The tooth reader is not stable from frame to frame (the same photo, re-encoded
 * or nudged by a few pixels, gave 6 or 7 upper teeth and a dental midline error between 0.2 and 8.3 mm), so one frame is not trusted alone.
 * Rules (plain majority and the median, no tuned thresholds): frames whose upper-tooth count differs from the most common count are dropped,
 * the remaining frames give the median and the robust spread (MAD) of each number, and a quantity is reported only when a majority of the frames agree on it.
 */
export interface FrameRes { nUp: number; midMm: number | null; gumMm: number | null; arc: string | null; flagged: boolean; /** measured capture-quality score of this frame (0-1), used to weight the median; plain median when any kept frame lacks it */ conf?: number | null; /** A6.3: suggested capture type of this frame; frames of different types are never pooled */ cap?: string }
export interface Agg { med: number; mad: number; n: number }
export interface Consensus {
  nTotal: number; nUsed: number;
  count: { mode: number; agree: number } | null;
  mid: Agg | null; gum: Agg | null;
  arc: { mode: string; agree: number } | null;
  flagged: { yes: number; of: number };
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** Weighted median: value where the cumulative weight first reaches half the total. */
const wmed = (a: number[], w: number[]): number => {
  const p = a.map((v, i) => ({ v, w: Math.max(0, w[i]) })).sort((x, y) => x.v - y.v);
  const total = p.reduce((s, x) => s + x.w, 0);
  if (!p.length || !(total > 0)) return med(a);
  let acc = 0;
  for (let i = 0; i < p.length; i += 1) {
    acc += p[i].w;
    if (acc > total / 2) return p[i].v;
    if (acc === total / 2 && i + 1 < p.length) return (p[i].v + p[i + 1].v) / 2;
  }
  return p[p.length - 1].v;
};
const agg = (a: number[], total: number, w?: number[]): Agg | null => {
  if (a.length <= total / 2) return null;
  const weighted = !!w && w.length === a.length && w.every((x) => Number.isFinite(x) && x > 0);
  const m = weighted ? wmed(a, w) : med(a);
  const devs = a.map((v) => Math.abs(v - m));
  const mad = weighted ? wmed(devs, w) : med(devs);
  return { med: m, mad: 1.4826 * mad, n: a.length };
};
const mode = <T,>(a: T[]): { v: T; k: number } | null => { let b: { v: T; k: number } | null = null; for (const v of a.filter((x, i) => a.indexOf(x) === i)) { const k = a.filter((x) => x === v).length; if (!b || k > b.k) b = { v, k }; } return b; };

/**
 * A6.3: measurements from different capture types are never combined. Only frames of the most common capture type
 * are pooled (frames without a type count as one group); the dropped frames are reported in nTotal vs nUsed.
 */
function sameCapture(frames: FrameRes[]): FrameRes[] {
  const t = mode(frames.map((f) => f.cap ?? ""));
  return t ? frames.filter((f) => (f.cap ?? "") === t.v) : frames;
}

export function consensus(all: FrameRes[]): Consensus | null {
  const frames = sameCapture(all);
  if (frames.length < 3) return null;
  const m = mode(frames.map((f) => f.nUp));
  if (!m) return null;
  const tie = frames.map((f) => f.nUp).filter((v, i, a) => a.indexOf(v) === i).filter((v) => frames.filter((f) => f.nUp === v).length === m.k).length > 1;
  const kept = tie ? [] : frames.filter((f) => f.nUp === m.v);
  const n = frames.length;
  const am = mode(kept.map((f) => f.arc).filter((x): x is string => !!x));
  return {
    nTotal: all.length, nUsed: kept.length,
    count: m.k > n / 2 ? { mode: m.v, agree: m.k } : null,
    mid: (() => { const p = kept.filter((f) => f.midMm !== null); return agg(p.map((f) => Math.abs(f.midMm as number)), n, p.map((f) => f.conf ?? NaN)); })(),
    gum: (() => { const p = kept.filter((f) => f.gumMm !== null); return agg(p.map((f) => f.gumMm as number), n, p.map((f) => f.conf ?? NaN)); })(),
    arc: am && am.k > n / 2 ? { mode: am.v, agree: am.k } : null,
    flagged: { yes: frames.filter((f) => f.flagged).length, of: n },
  };
}

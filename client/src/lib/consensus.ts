/**
 * Agreement across several analysed frames of the same smile. The tooth reader is not stable from frame to frame (the same photo, re-encoded
 * or nudged by a few pixels, gave 6 or 7 upper teeth and a dental midline error between 0.2 and 8.3 mm), so one frame is not trusted alone.
 * Rules (plain majority and the median, no tuned thresholds): frames whose upper-tooth count differs from the most common count are dropped,
 * the remaining frames give the median and the robust spread (MAD) of each number, and a quantity is reported only when a majority of the frames agree on it.
 */
export interface FrameRes { nUp: number; midMm: number | null; gumMm: number | null; arc: string | null; flagged: boolean }
export interface Agg { med: number; mad: number; n: number }
export interface Consensus {
  nTotal: number; nUsed: number;
  count: { mode: number; agree: number } | null;
  mid: Agg | null; gum: Agg | null;
  arc: { mode: string; agree: number } | null;
  flagged: { yes: number; of: number };
}
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const agg = (a: number[], total: number): Agg | null => (a.length > total / 2 ? { med: med(a), mad: 1.4826 * med(a.map((v) => Math.abs(v - med(a)))), n: a.length } : null);
const mode = <T,>(a: T[]): { v: T; k: number } | null => { let b: { v: T; k: number } | null = null; for (const v of a.filter((x, i) => a.indexOf(x) === i)) { const k = a.filter((x) => x === v).length; if (!b || k > b.k) b = { v, k }; } return b; };

export function consensus(frames: FrameRes[]): Consensus | null {
  if (frames.length < 3) return null;
  const m = mode(frames.map((f) => f.nUp));
  if (!m) return null;
  const tie = frames.map((f) => f.nUp).filter((v, i, a) => a.indexOf(v) === i).filter((v) => frames.filter((f) => f.nUp === v).length === m.k).length > 1;
  const kept = tie ? [] : frames.filter((f) => f.nUp === m.v);
  const n = frames.length;
  const am = mode(kept.map((f) => f.arc).filter((x): x is string => !!x));
  return {
    nTotal: n, nUsed: kept.length,
    count: m.k > n / 2 ? { mode: m.v, agree: m.k } : null,
    mid: agg(kept.map((f) => f.midMm).filter((x): x is number => x !== null).map(Math.abs), n),
    gum: agg(kept.map((f) => f.gumMm).filter((x): x is number => x !== null), n),
    arc: am && am.k > n / 2 ? { mode: am.v, agree: am.k } : null,
    flagged: { yes: frames.filter((f) => f.flagged).length, of: n },
  };
}

/**
 * M16: measure how far refined (SAM) tooth contours moved from the classical
 * read, so the modification is recorded and reportable, never hidden. Both
 * reads must share the same region coordinate space; the caller checks that.
 * Pure geometry, no browser dependencies, so the node test suite can pin it.
 */

export interface ShiftTooth {
  cx: number;
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

export interface RefineShift {
  /** teeth present in both reads, matched left to right by centre x */
  matched: number;
  /** teeth only in the refined read */
  added: number;
  /** teeth only in the classical read */
  removed: number;
  /** mean per-tooth bbox-corner displacement, region pixels */
  meanShiftPx: number;
  /** largest single-tooth displacement, region pixels */
  maxShiftPx: number;
  /** teeth displaced more than flagPx: substantially modified, lower confidence */
  flagged: number;
  /** own threshold for 'flagged', labeled as ours, not validated */
  flagPx: number;
}

/** Own threshold, not validated: beyond this many px a tooth's outline counts as substantially modified. */
export const REFINE_FLAG_PX = 8;

export function measureRefineShift(prev: readonly ShiftTooth[], next: readonly ShiftTooth[]): RefineShift {
  const used = new Set<number>();
  const shifts: number[] = [];
  let added = 0;
  for (const t of next) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < prev.length; i++) {
      if (used.has(i)) continue;
      const d = Math.abs(prev[i].cx - t.cx);
      if (d < bd) { bd = d; best = i; }
    }
    const tol = Math.max(10, t.bw * 0.75);
    if (best >= 0 && bd <= tol) {
      used.add(best);
      const p = prev[best];
      shifts.push((Math.abs(p.bx - t.bx) + Math.abs(p.by - t.by) + Math.abs(p.bx + p.bw - t.bx - t.bw) + Math.abs(p.by + p.bh - t.by - t.bh)) / 4);
    } else added++;
  }
  const mean = shifts.length ? shifts.reduce((a, b) => a + b, 0) / shifts.length : 0;
  return {
    matched: shifts.length,
    added,
    removed: prev.length - used.size,
    meanShiftPx: Math.round(mean * 10) / 10,
    maxShiftPx: shifts.length ? Math.round(Math.max(...shifts) * 10) / 10 : 0,
    flagged: shifts.filter((s) => s > REFINE_FLAG_PX).length,
    flagPx: REFINE_FLAG_PX,
  };
}

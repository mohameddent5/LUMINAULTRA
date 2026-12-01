/**
 * End teeth by luma profile: our own code, no model.
 *
 * Measured, Dec 1: the shadowed outer premolars that the zero-shot finder misses are still visible as brightness
 * structure. Along the tooth row band, past the last accepted tooth, the mean luma across the band rises into a
 * tooth-shaped bump, dips into the interproximal shadow, and rises again for the next tooth. On Mohamed's three photos
 * that profile finds the teeth he marked by hand:
 *   57ee5bed right: a 13 px bump (0.46 of a tooth wide, 1.09x the row's luma) and a 35 px bump (1.25x, 1.07x)
 *   d908c963 right: 10 px (0.34x, 0.80x) and 25 px (0.86x, 0.82x)
 *   2df0b79f left: 18 px (0.71x, 0.61x); right: 19 px (0.75x, 0.64x)
 * Those are exactly the ends he marked, and the model-based probes (points, boxes, negative points) all failed on the same
 * pixels. So the end teeth are a classical image-processing problem, not a segmentation-model problem.
 *
 * This module only locates candidates. It does not add a tooth to the reading: that is a finder change and has to clear
 * the no-photo-worse gate first.
 */

export interface EndCandidate {
  /** first and last column of the bump, in the same space as the gray buffer */
  x0: number;
  x1: number;
  width: number;
  /** mean luma across the row band for those columns */
  luma: number;
  /** width as a share of the row's median tooth width */
  widthShare: number;
  /** luma as a share of the row's median tooth luma */
  lumaShare: number;
}

export interface EndSearch {
  /** tooth-row band, in gray-buffer rows */
  top: number;
  bottom: number;
  /** the row end to search away from (the last accepted tooth's outer edge), in columns */
  rowEnd: number;
  /** -1 searches left of the row end, +1 searches right */
  side: -1 | 1;
  /** how far to search, in columns */
  reach: number;
  /** the row's median tooth width and median tooth luma */
  medWidth: number;
  medLuma: number;
}

/** A bump must be at least this share of a median tooth width to be a tooth. */
export const END_MIN_WIDTH_SHARE = 0.3;
/** ... and no wider than this, or it is cheek, lip or two teeth merged. */
export const END_MAX_WIDTH_SHARE = 1.35;
/** A bump dimmer than this share of the row's median tooth luma is shadow, not enamel. */
export const END_MIN_LUMA_SHARE = 0.55;
/** Bumps are cut where the profile falls below this share of its own range above the minimum. */
export const END_SPLIT = 0.45;
/** A bump must sit within this share of a median tooth width of the row end to belong to the row. */
export const END_MAX_GAP_SHARE = 1.1;
/** At most this many teeth are taken per side. */
export const END_MAX_PER_SIDE = 2;

/** Mean luma of one column across the row band. */
export function columnLuma(gray: Uint8Array, w: number, top: number, bottom: number, x: number): number {
  if (x < 0 || x >= w) return 0;
  let sum = 0, n = 0;
  for (let y = Math.max(0, top); y < bottom; y++) { sum += gray[y * w + x]; n++; }
  return n ? sum / n : 0;
}

/** Candidates along one end of the row, nearest the row first. Empty when the profile has no structure. */
export function findEndCandidates(gray: Uint8Array, w: number, h: number, s: EndSearch): EndCandidate[] {
  const from = s.side < 0 ? Math.max(0, s.rowEnd - Math.round(s.reach)) : s.rowEnd;
  const to = s.side < 0 ? s.rowEnd : Math.min(w - 1, s.rowEnd + Math.round(s.reach));
  const cols: { x: number; v: number }[] = [];
  for (let x = from; x <= to; x++) cols.push({ x, v: columnLuma(gray, w, s.top, s.bottom, x) });
  if (cols.length < 6) return [];
  const vals = cols.map((c) => c.v);
  const mn = Math.min(...vals), mx = Math.max(...vals);
  if (mx - mn < 6) return []; // no structure at all
  const thr = mn + END_SPLIT * (mx - mn);
  const segs: { x0: number; x1: number }[] = [];
  let cur: { x0: number; x1: number } | null = null;
  for (const c of cols) {
    if (c.v >= thr) {
      if (!cur) cur = { x0: c.x, x1: c.x };
      else cur.x1 = c.x;
    } else if (cur) { segs.push(cur); cur = null; }
  }
  if (cur) segs.push(cur);
  const out: EndCandidate[] = [];
  for (const g of segs) {
    const width = g.x1 - g.x0 + 1;
    const widthShare = width / (s.medWidth || 1);
    const luma = cols.filter((c) => c.x >= g.x0 && c.x <= g.x1).reduce((a, c) => a + c.v, 0) / width;
    const lumaShare = luma / (s.medLuma || 1);
    if (widthShare < END_MIN_WIDTH_SHARE || widthShare > END_MAX_WIDTH_SHARE) continue;
    if (lumaShare < END_MIN_LUMA_SHARE) continue;
    if (g.x0 < 0 || g.x1 >= w) continue;
    out.push({ x0: g.x0, x1: g.x1, width, luma, widthShare, lumaShare });
  }
  out.sort((a, b) => (s.side < 0 ? b.x1 - a.x1 : a.x0 - b.x0));
  // The row is contiguous: a bump only counts if it sits right next to the row end (or next to the bump already taken),
  // and never if it runs into the edge of the search region, where the frame ends and lip or cheek begins.
  const maxGap = END_MAX_GAP_SHARE * (s.medWidth || 1);
  const kept: EndCandidate[] = [];
  let cursor = s.rowEnd;
  for (const c of out) {
    if (c.x0 <= 1 || c.x1 >= w - 2) break;
    const gap = s.side < 0 ? cursor - c.x1 : c.x0 - cursor;
    if (gap < 0 || gap > maxGap) break;
    kept.push(c);
    cursor = s.side < 0 ? c.x0 : c.x1;
    if (kept.length >= END_MAX_PER_SIDE) break;
  }
  return kept;
}

/** One line for a report or a log: what the profile found at each end, or that it found nothing. */
export function endCandidatesText(side: -1 | 1, cs: EndCandidate[]): string {
  const where = side < 0 ? "left" : "right";
  if (!cs.length) return `No tooth-like brightness bump beyond the ${where} end of the row.`;
  return `Brightness profile beyond the ${where} end of the row: ${cs.map((c) => `${c.width} px wide (${c.widthShare.toFixed(2)} of a tooth, ${c.lumaShare.toFixed(2)} of the row's brightness)`).join("; ")}.`;
}

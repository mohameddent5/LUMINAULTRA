/**
 * Candidate boundary positions from the clinician's own strokes on a frame the user loaded.
 *
 * This is the browser port of `script/shape_select.py:candidates` + `script/from_strokes.py:stroke_masks` +
 * `script/measure_teeth.py:marks`. Same thresholds, same order of operations, so a frame that goes through here and
 * through the Python path yields the same candidate columns. The test asserts that on a synthetic frame whose stroke
 * columns are known.
 *
 * What is ported: cyan, red and blue colour masks; the column-median profile of a stroke; the three mark detectors
 * (a gap in the stroke, a step in its height, a collapse of both); the contact clustering that turns bracketed
 * strokes into one embrasure boundary; and the fill rule that adds up to two incisal/gum marks inside an interval too
 * wide for one tooth.
 *
 * What is NOT ported, deliberately: the black-pen mask. The Python path isolates it with a distance transform over
 * dark connected components, which is not something to re-implement per frame in a page without its own test. So the
 * contact clusters here come from blue alone. His convention pairs blue with black on one embrasure, so blue usually
 * finds every boundary; when a frame was marked in black only, this path finds fewer boundaries than the Python one
 * and says so through `blackNotRead` instead of pretending otherwise.
 *
 * Nothing here uploads, stores or logs the frame. It takes pixels and returns numbers.
 */

export type Masks = {
  width: number;
  height: number;
  cyan: Uint8Array;
  red: Uint8Array;
  blue: Uint8Array;
};

export type CandidateResult = {
  candidates: number[];
  contactClusters: number;
  fillsAdded: number;
  gapPx: number;
  blackNotRead: true;
};

/** Per-pixel colour masks. Thresholds are the Python path's, unchanged. */
export function strokeMasks(data: Uint8ClampedArray | Uint8Array, width: number, height: number): Masks {
  const n = width * height;
  const cyan = new Uint8Array(n);
  const red = new Uint8Array(n);
  const blue = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx / (mx + 1e-9);
    if (b > 110 && g > 110 && r < 120 && b - r > 45 && g - r > 35) cyan[i] = 1;
    if (r > 140 && r - g > 80 && r - b > 80 && sat > 0.5) red[i] = 1;
    if (b > 90 && b - r > 35 && b - g > 25) blue[i] = 1;
  }
  return { width, height, cyan, red, blue };
}

/** Median y of each column's stroke pixels; NaN where the column carries no stroke. */
export function columnMedian(mask: Uint8Array, width: number, height: number): Float64Array {
  const out = new Float64Array(width).fill(NaN);
  const ys: number[] = [];
  for (let x = 0; x < width; x++) {
    ys.length = 0;
    for (let y = 0; y < height; y++) if (mask[y * width + x]) ys.push(y);
    if (!ys.length) continue;
    ys.sort((a, b) => a - b);
    const m = ys.length >> 1;
    out[x] = ys.length % 2 ? ys[m] : (ys[m - 1] + ys[m]) / 2;
  }
  return out;
}

function nanMedian(values: number[]): number {
  const v = values.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Marks along one stroke: a gap where the stroke stops, a step where its height jumps, and a collapse of two marks
 * that sit closer than one tooth can be. Port of `measure_teeth.marks`.
 */
export function marks(p: ArrayLike<number>, jump = 20, gap = 20, collapse = 40): number[] {
  const present: number[] = [];
  for (let x = 0; x < p.length; x++) if (!Number.isNaN(p[x])) present.push(x);
  const out: number[] = [];
  for (let i = 0; i + 1 < present.length; i++) {
    const a = present[i];
    const b = present[i + 1];
    if (b - a >= gap) out.push((a + b) / 2);
  }
  for (let x = 15; x < p.length - 15; x++) {
    if (Number.isNaN(p[x])) continue;
    const l = Array.from(p).slice(x - 15, x);
    const r = Array.from(p).slice(x + 1, x + 16);
    const lm = nanMedian(l);
    const rm = nanMedian(r);
    if (Number.isNaN(lm) || Number.isNaN(rm)) continue;
    if (Math.abs(rm - lm) >= jump) out.push(x);
  }
  out.sort((a, b) => a - b);
  const keep: number[] = [];
  for (const x of out) if (!keep.length || x - keep[keep.length - 1] > collapse) keep.push(x);
  return keep;
}

/** Group sorted positions whose neighbours are within `gap`; returns each group's mean. */
export function cluster(xs: readonly number[], gap: number): number[] {
  if (!xs.length) return [];
  const s = [...xs].sort((a, b) => a - b);
  const groups: number[][] = [[s[0]]];
  for (let i = 1; i < s.length; i++) {
    const g = groups[groups.length - 1];
    if (s[i] - g[g.length - 1] <= gap) g.push(s[i]);
    else groups.push([s[i]]);
  }
  return groups.map((g) => g.reduce((a, v) => a + v, 0) / g.length);
}

/** Columns that carry any of a mask's pixels. */
function columns(mask: Uint8Array, width: number, height: number): number[] {
  const out: number[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (mask[y * width + x]) {
        out.push(x);
        break;
      }
    }
  }
  return out;
}

/**
 * Candidate boundary positions, in x, from the strokes on a frame. Port of `shape_select.candidates`: the contact
 * strokes cluster into boundaries at a gap of 1.5x their own tightest spacing; then at most two fills are added
 * inside any interval wider than 1.8x the median interval, using the marks of the red (incisal) and cyan (gingival)
 * strokes.
 */
export function candidateBoundaries(masks: Masks): CandidateResult {
  const { width, height } = masks;
  const cols = columns(masks.blue, width, height);
  const inner: number[] = [];
  for (let i = 1; i < cols.length; i++) {
    const d = cols[i] - cols[i - 1];
    if (d > 1 && d <= 200) inner.push(d);
  }
  const tight = inner.length ? Math.min(...inner) : 8;
  const gapPx = Math.max(4, 1.5 * tight);
  const base = cluster(cols, gapPx);
  const fills = [
    ...marks(columnMedian(masks.red, width, height)),
    ...marks(columnMedian(masks.cyan, width, height)),
  ];
  const out = [...base];
  let fillsAdded = 0;
  if (base.length >= 2) {
    const gaps: number[] = [];
    for (let i = 1; i < base.length; i++) gaps.push(base[i] - base[i - 1]);
    gaps.sort((a, b) => a - b);
    const med = gaps[gaps.length >> 1];
    for (let i = 1; i < base.length && fillsAdded < 2; i++) {
      const a = base[i - 1];
      const b = base[i];
      if (b - a <= 1.8 * med) continue;
      const inside = fills.filter((x) => x > a + 20 && x < b - 20);
      if (!inside.length) continue;
      const mid = (a + b) / 2;
      out.push(inside.reduce((best, x) => (Math.abs(x - mid) < Math.abs(best - mid) ? x : best), inside[0]));
      fillsAdded++;
    }
  }
  return {
    candidates: cluster(out, gapPx),
    contactClusters: base.length,
    fillsAdded,
    gapPx,
    blackNotRead: true,
  };
}

/** Per-column median y of the incisal (red) stroke; NaN where the stroke is absent from that column. */
export function incisalProfile(masks: Masks): Float64Array {
  return columnMedian(masks.red, masks.width, masks.height);
}

/**
 * True when the incisal stroke does not exist just outside this boundary, which is where the arch ends. Port of
 * `design_page.edge_test`: only the two outermost boundaries can be lower bounds, and each is tested on its outer side
 * alone. A minimum has no measurable change, so no delta and no proposal may be printed against one.
 */
export function edgeLowerBound(profile: ArrayLike<number>, x: number, side: "left" | "right", reach = 15): boolean {
  const lo = side === "left" ? Math.round(x) - reach : Math.round(x) + 1;
  const hi = side === "left" ? Math.round(x) - 1 : Math.round(x) + reach;
  for (let i = Math.max(0, lo); i <= Math.min(profile.length - 1, hi); i++) {
    if (!Number.isNaN(profile[i])) return false;
  }
  return true;
}

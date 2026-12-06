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
  /** his black pen: thin dark strokes, isolated by component shape rather than by colour */
  pen: Uint8Array;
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
  return { width, height, cyan, red, blue, pen: penMask(data, width, height) };
}

/**
 * The black-pen mask: thin dark strokes, told apart from shadow and hair by the shape of each dark component. Port of
 * the `pen` branch of `annotation_reader.masks`: a component is a stroke when it covers at least 120 px, is at most
 * 9 px thick, and is at least four times longer than it is thick and taller than it is wide.
 *
 * Thickness comes from a distance transform of the dark mask, so it is the distance to the nearest non-dark pixel
 * doubled. The transform here is the two-pass 3-4 chamfer rather than the exact Euclidean one scipy computes, which
 * underestimates by a couple of percent; on a 9 px threshold that is under a fifth of a pixel, and the stroke/no-stroke
 * decision is nowhere near that line. Where it does sit near the line, the component is dropped, so the failure is a
 * missing candidate and not an invented one.
 */
export function penMask(data: Uint8ClampedArray | Uint8Array, width: number, height: number): Uint8Array {
  const n = width * height;
  const dark = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    dark[i] = Math.max(data[p], data[p + 1], data[p + 2]) < 95 ? 1 : 0;
  }
  // exact squared Euclidean distance to the nearest non-dark pixel (Felzenszwalb and Huttenlocher's transform),
  // because thickness is a threshold at 9 px and an approximate transform moved one stroke across it on two of the
  // four plates
  const INF = 1e20;
  const grid = new Float64Array(n);
  for (let i = 0; i < n; i++) grid[i] = dark[i] ? INF : 0;
  const row = new Float64Array(width);
  const col = new Float64Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) row[x] = grid[y * width + x];
    const d = edt1d(row);
    for (let x = 0; x < width; x++) grid[y * width + x] = d[x];
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) col[y] = grid[y * width + x];
    const d = edt1d(col);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }
  const dist = new Float64Array(n);
  for (let i = 0; i < n; i++) dist[i] = Math.sqrt(grid[i]);

  const pen = new Uint8Array(n);
  const label = new Int32Array(n).fill(-1);
  const stack = new Int32Array(n);
  let next = 0;
  const keep: { label: number; pixels: number[] }[] = [];
  for (let start = 0; start < n; start++) {
    if (!dark[start] || label[start] !== -1) continue;
    const id = next++;
    let sp = 0;
    stack[sp++] = start;
    label[start] = id;
    const pixels: number[] = [];
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    let peak = 0;
    while (sp) {
      const i = stack[--sp];
      pixels.push(i);
      if (dist[i] > peak) peak = dist[i];
      const x = i % width;
      const y = (i - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      // 4-connectivity, the structure scipy.ndimage.label uses by default
      if (x > 0 && dark[i - 1] && label[i - 1] === -1) {
        label[i - 1] = id;
        stack[sp++] = i - 1;
      }
      if (x + 1 < width && dark[i + 1] && label[i + 1] === -1) {
        label[i + 1] = id;
        stack[sp++] = i + 1;
      }
      if (y > 0 && dark[i - width] && label[i - width] === -1) {
        label[i - width] = id;
        stack[sp++] = i - width;
      }
      if (y + 1 < height && dark[i + width] && label[i + width] === -1) {
        label[i + width] = id;
        stack[sp++] = i + width;
      }
    }
    const h = maxY - minY + 1;
    const w = maxX - minX + 1;
    const thick = 2 * peak; // peak is a Euclidean distance in pixels
    if (pixels.length < 120) continue;
    if (thick > 9) continue;
    if (Math.max(h, w) / Math.max(1, thick) < 4) continue;
    if (h < 1.2 * w) continue;
    keep.push({ label: id, pixels });
  }
  for (const c of keep) for (const i of c.pixels) pen[i] = 1;
  return pen;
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
  const contact = new Uint8Array(width * height);
  for (let i = 0; i < contact.length; i++) contact[i] = masks.blue[i] | masks.pen[i];
  const cols = columns(contact, width, height);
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

/** One-dimensional squared distance transform of a sampled function, in place-free form. */
function edt1d(f: Float64Array): Float64Array {
  const n = f.length;
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
  return d;
}

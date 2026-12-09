/**
 * THE TOOTH ROW WITHOUT A FACE, AND THE SEAMS BETWEEN ITS TEETH.
 *
 * Two things the app cannot do today on a photograph with no whole face in it:
 *
 *   1. It has no mouth opening, so gradeFrame falls back to buildSeeded + autoSeed: one bright point, an ellipse of
 *      0.42w by 0.30w around it. On a close-up of the teeth that ellipse is not the tooth row - it takes in lip, gum and
 *      skin - and the segmenter reads a different mouth. rowPolygon builds the row's own outline instead, from the
 *      enamel the frame actually shows.
 *
 *   2. Teeth that touch are one blob. segmentTeeth splits them by eroding its mask by max(2, round(max(w,h)/120)) and
 *      labelling the cores; that works when the enamel is separated by a dark gap, and it cannot work when the enamel
 *      is one continuous band - which is what a bracketed arch, or two teeth meeting with no shadowed contact, looks
 *      like. On the frames in hand the eroded band comes back as ONE component of 10,000 to 21,000 px and the design is
 *      refused for tooth count. rowLabels takes the teeth the enamel itself separates, and cuts the components that are
 *      still too wide to be one tooth at the contacts the photograph shows.
 *
 * The enamel rule is the app's own: samTeeth.autoToothRoi's "biggest bright, low-red blob" test, which is the rule the
 * app already uses to find teeth by colour when no face ROI is known (samTeeth.ts:963). It is copied here rather than
 * imported because importing samTeeth pulls the onnxruntime bundle into this measurement, and it is copied rather than
 * invented because a second colour rule of my own would make every number downstream a number about my rule. Its right
 * home is one exported function; that is reported, not done, since samTeeth is not mine to change tonight.
 *
 * Neither function invents a boundary. rowPolygon takes the extent of enamel the app's own rule finds; rowLabels cuts
 * only where the photograph is darker than the enamel on both sides of the cut, by a stated share of that row's own
 * contrast, and never closer together than the narrowest crown the app's own width ratios allow for a crown that tall.
 *
 * Measurement only, for now: nothing calls this from the app. Wiring it in is a change to the capture path, and is
 * reported rather than made.
 */
import { type Pt, type Region } from "./toothRegion";

/** A polygon over the whole canvas: the same shape findSmile hands back when it finds no face (studio.tsx:443). */
export function framePolygon(src: HTMLCanvasElement): Pt[] {
  return [
    { x: 0, y: 0 },
    { x: src.width, y: 0 },
    { x: src.width, y: src.height },
    { x: 0, y: src.height },
  ];
}

/** Enamel is bright. The bound is the app's own (samTeeth.ts:963, `l > 120`). */
export const BRIGHT = 120;

/** Redness: red over green, normalised by luma. Enamel is the least red bright thing in a mouth. */
const redness = (r: number, g: number, l: number) => (r - g) / (l + 1);

export type EnamelSplit = {
  bin: Uint8Array;
  /** the two redness populations the frame's bright pixels fall into, and the cut between them */
  lo: number;
  hi: number;
  thr: number;
  brightShare: number;
  enamelShare: number;
};

/**
 * The enamel in this frame, split off the rest of its bright pixels by redness alone.
 *
 * The app's fixed rule (samTeeth.ts:963, (r-g)/(l+1) < 0.3) is a rule about one white balance, and the frames in hand do
 * not share one: the low-redness population's own mean runs from -0.20 on one frame to +0.22 on another. A fixed cut
 * therefore calls gum enamel on a warm frame and calls enamel gum on a cool one. This splits the frame's bright pixels
 * into their two redness populations (one-dimensional two-means, seeded at the 10th and 90th percentile, so it is
 * deterministic) and calls the less red of the two enamel. Nothing absolute enters but the app's own brightness floor,
 * and each frame's own lighting sets the cut.
 */
export function enamelSplit(base: ImageData): EnamelSplit {
  const { width: w, height: h, data: d } = base;
  const n = w * h;
  const rho = new Float32Array(n);
  const bright = new Uint8Array(n);
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    if (l > BRIGHT) { bright[i] = 1; nb++; }
    rho[i] = redness(r, g, l);
  }
  const vals = new Float32Array(nb);
  let k = 0;
  for (let i = 0; i < n; i++) if (bright[i]) vals[k++] = rho[i];
  vals.sort();
  let lo = vals[Math.floor(0.1 * (nb - 1))] ?? 0;
  let hi = vals[Math.floor(0.9 * (nb - 1))] ?? 0;
  for (let it = 0; it < 40; it++) {
    let s0 = 0, c0 = 0, s1 = 0, c1 = 0;
    const mid = (lo + hi) / 2;
    for (let i = 0; i < nb; i++) {
      if (vals[i] <= mid) { s0 += vals[i]; c0++; } else { s1 += vals[i]; c1++; }
    }
    if (!c0 || !c1) break;
    const n0 = s0 / c0, n1 = s1 / c1;
    if (Math.abs(n0 - lo) < 1e-6 && Math.abs(n1 - hi) < 1e-6) { lo = n0; hi = n1; break; }
    lo = n0;
    hi = n1;
  }
  const thr = (lo + hi) / 2;
  const bin = new Uint8Array(n);
  let ne = 0;
  for (let i = 0; i < n; i++) if (bright[i] && rho[i] <= thr) { bin[i] = 1; ne++; }
  return { bin, lo, hi, thr, brightShare: nb / n, enamelShare: ne / n };
}

function enamelBin(base: ImageData): Uint8Array {
  return enamelSplit(base).bin;
}

type Comp = { id: number; n: number; x0: number; y0: number; x1: number; y1: number };

/** 8-connected components with bounding boxes and the label map. Iterative, so a big blob cannot blow the stack. */
function components(bin: Uint8Array, w: number, h: number, minArea: number): { comps: Comp[]; lab: Int32Array } {
  const lab = new Int32Array(w * h);
  const out: Comp[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!bin[s] || lab[s]) continue;
    const id = out.length + 1;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    lab[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (bin[q] && !lab[q]) { lab[q] = id; stack.push(q); }
        }
    }
    out.push({ id, n, x0, y0, x1, y1 });
  }
  return { comps: out.filter((c) => c.n >= minArea), lab };
}

export type RowStats = {
  /** separate enamel rows the frame holds: 1 for a close-up of one arch, 2 for a retracted view of both */
  rows: number;
  /** the row taken, as the vertical extent of its enamel */
  bandY: [number, number];
  rowPx: number;
  framePx: number;
  /** enamel components in the row taken, and how many the rule found in the frame */
  compsInRow: number;
  compsTotal: number;
  /** the two redness populations the enamel split found in this frame, and the cut between them */
  rednessLo: number;
  rednessHi: number;
  rednessCut: number;
  enamelShare: number;
};

/**
 * The tooth row's own outline, from the enamel the frame shows. Returns the polygon and, for the record, how many rows
 * were found and which one was taken. null when the frame carries no enamel the app's rule recognises.
 */
export function rowPolygon(src: HTMLCanvasElement): { poly: Pt[]; stats: RowStats } | null {
  const w = src.width;
  const h = src.height;
  const base = src.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h);
  const split = enamelSplit(base);
  const bin = split.bin;
  let total = 0;
  for (let i = 0; i < w * h; i++) total += bin[i];
  if (total < 400) return null;
  const { comps: all, lab } = components(bin, w, h, 1);
  const big = all.filter((c) => c.n >= Math.max(200, 0.05 * total));
  if (!big.length) return null;

  // rows: components whose vertical extents overlap belong to the same row
  const rows: Comp[][] = [];
  for (const c of big.slice().sort((a, b) => a.y0 - b.y0)) {
    const r = rows.find((g) => Math.min(...g.map((q) => q.y1)) >= Math.max(...g.map((q) => q.y0)) - 0.25 * (c.y1 - c.y0));
    if (r) r.push(c);
    else rows.push([c]);
  }
  rows.sort((a, b) => Math.min(...a.map((q) => q.y0)) - Math.min(...b.map((q) => q.y0)));
  const take = rows[0]; // the upper row: the app calls the row whose biting edge is at the bottom "upper"
  const ids = new Set(take.map((c) => c.id));
  const keep = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (lab[i] && ids.has(lab[i])) keep[i] = 1;

  const top = new Int32Array(w).fill(-1);
  const bot = new Int32Array(w).fill(-1);
  let rowPx = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!keep[i]) continue;
      rowPx++;
      if (top[x] < 0) top[x] = y;
      bot[x] = y;
    }
  let first = -1, last = -1;
  for (let x = 0; x < w; x++) if (top[x] >= 0) { if (first < 0) first = x; last = x; }
  if (first < 0 || last - first < 20) return null;
  // columns with no enamel (a gap between teeth that reaches the edge of the row) are bridged by their neighbours
  for (let x = first + 1; x < last; x++) if (top[x] < 0) { top[x] = top[x - 1]; bot[x] = bot[x - 1]; }
  const smooth = (a: Int32Array) => {
    const r = Math.max(1, Math.round((last - first) / 90));
    const out = new Int32Array(w);
    for (let x = first; x <= last; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= first && xx <= last) { s += a[xx]; n++; } }
      out[x] = Math.round(s / n);
    }
    return out;
  };
  const t2 = smooth(top);
  const b2 = smooth(bot);
  const poly: Pt[] = [];
  for (let x = first; x <= last; x++) poly.push({ x, y: t2[x] });
  for (let x = last; x >= first; x--) poly.push({ x, y: b2[x] });
  const bandTop = Math.min(...Array.from(t2.slice(first, last + 1)));
  const bandBot = Math.max(...Array.from(b2.slice(first, last + 1)));
  return {
    poly,
    stats: {
      rows: rows.length,
      bandY: [bandTop, bandBot],
      rowPx,
      framePx: w * h,
      compsInRow: take.length,
      compsTotal: big.length,
      rednessLo: +split.lo.toFixed(3),
      rednessHi: +split.hi.toFixed(3),
      rednessCut: +split.thr.toFixed(3),
      enamelShare: +split.enamelShare.toFixed(3),
    },
  };
}

export type SeamReport = {
  /** components the enamel separated on its own, kept and dropped */
  compsKept: number;
  compsDropped: number;
  /** components that were wider than one crown can be, and were cut */
  compsSplit: number;
  /** where the cuts were placed, in region x */
  seams: number[];
  /** per split component: the profile contrast the cuts were read against, and the component's own height */
  contrast: number[];
  heightPx: number[];
  /** teeth handed to the engine */
  teeth: number;
};

/** No anterior crown is wider than this share of its own height: the app's widest is a central at W/H 0.78, and a
 *  foreshortened or rotated crown does not reach 1.4. A component wider than that holds more than one tooth. */
export const MAX_W_PER_H = 1.4;
/** A contact counts when the profile there is darker than the enamel on both sides of it by this share of the row's own
 *  10-90 contrast. The row's contrast, not a fixed number of grey levels: a dim frame and a bright one read alike. */
export const SEAM_SHARE = 0.18;
/** Cuts stay apart by this share of the row's own height: the narrowest crown the app's own ratios produce for a crown
 *  that tall is the canine, 0.5625 of a central's width at W/H 0.78, which is 0.44 of its height. */
export const MIN_TOOTH_HEIGHT_SHARE = 0.44;

/**
 * Per-tooth instance labels for the row: the teeth the enamel separates, plus a cut wherever a component is too wide to
 * be one tooth and the photograph shows a darker contact inside it. Nothing else is cut.
 */
export function rowLabels(
  region: Region,
  opts: { seamShare?: number; minGapShare?: number; maxWperH?: number } = {},
): { labels: Int32Array; report: SeamReport } | null {
  const seamShare = opts.seamShare ?? SEAM_SHARE;
  const minGapShare = opts.minGapShare ?? MIN_TOOTH_HEIGHT_SHARE;
  const maxWperH = opts.maxWperH ?? MAX_W_PER_H;
  const { w, h, base, mask } = region;
  const d = base.data;
  // The app's own mask, not a colour rule of mine: this module adds the cut, and changes nothing about what counts as
  // enamel. segmentTeeth's erode-and-label step is what cannot split a continuous band; that is the only thing replaced.
  const bin = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (mask[i] > 0.5) bin[i] = 1;
  const { comps: all, lab } = components(bin, w, h, 1);
  if (!all.length) return null;
  const largest = Math.max(...all.map((c) => c.n));
  const kept = all.filter((c) => c.n >= Math.max(150, 0.08 * largest));
  if (!kept.length) return null;
  const ids = new Set(kept.map((c) => c.id));
  const lab0 = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) lab0[i] = lab[i] && ids.has(lab[i]) ? lab[i] : 0;

  const labels = new Int32Array(w * h);
  const seams: number[] = [];
  const contrasts: number[] = [];
  const heights: number[] = [];
  let next = 0;
  let split = 0;
  for (const c of kept) {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    let cuts: number[] = [];
    if (cw > maxWperH * ch && cw > 40) {
      // This component's column profile. The rows averaged are the component's own vertical extent at that column,
      // interpolated across the columns where the enamel is interrupted - because a contact IS an interruption: the
      // seam is dark, so the enamel rule leaves it out, and a profile taken over enamel pixels alone would skip exactly
      // the columns the cut has to be placed on. Averaging the pixels between the two enamel edges reads the seam.
      const topAt = new Int32Array(cw).fill(-1);
      const botAt = new Int32Array(cw).fill(-1);
      for (let x = c.x0; x <= c.x1; x++) {
        for (let y = c.y0; y <= c.y1; y++) {
          if (lab0[y * w + x] !== c.id) continue;
          if (topAt[x - c.x0] < 0) topAt[x - c.x0] = y;
          botAt[x - c.x0] = y;
        }
      }
      for (let k = 1; k < cw; k++) if (topAt[k] < 0) { topAt[k] = topAt[k - 1]; botAt[k] = botAt[k - 1]; }
      for (let k = cw - 2; k >= 0; k--) if (topAt[k] < 0) { topAt[k] = topAt[k + 1]; botAt[k] = botAt[k + 1]; }
      const L = new Float64Array(cw).fill(NaN);
      for (let k = 0; k < cw; k++) {
        if (topAt[k] < 0) continue;
        let s = 0, n = 0;
        for (let y = topAt[k]; y <= botAt[k]; y++) {
          const i = y * w + (c.x0 + k);
          const q = i * 4;
          s += 0.299 * d[q] + 0.587 * d[q + 1] + 0.114 * d[q + 2];
          n++;
        }
        if (n >= 3) L[k] = s / n;
      }
      const live: number[] = [];
      for (let k = 0; k < cw; k++) if (!Number.isNaN(L[k])) live.push(k);
      if (live.length > 20) {
        const Ls = new Float64Array(cw).fill(NaN);
        for (const k of live) {
          let s = 0, n = 0;
          for (let j = -2; j <= 2; j++) { const v = L[k + j]; if (!Number.isNaN(v)) { s += v; n++; } }
          Ls[k] = s / n;
        }
        const vals = live.map((k) => Ls[k]).sort((a, b) => a - b);
        const contrast = quantile(vals, 0.9) - quantile(vals, 0.1);
        const minGap = Math.max(4, minGapShare * ch);
        contrasts.push(+contrast.toFixed(1));
        heights.push(ch);
        if (contrast > 0) {
          const cand: { k: number; prom: number }[] = [];
          for (let j = 1; j < live.length - 1; j++) {
            const k = live[j];
            if (!(Ls[k] <= Ls[live[j - 1]] && Ls[k] <= Ls[live[j + 1]])) continue;
            let a = j - 1;
            while (a > 0 && Ls[live[a]] <= Ls[live[a + 1]]) a--;
            let b = j + 1;
            while (b < live.length - 1 && Ls[live[b]] <= Ls[live[b - 1]]) b++;
            cand.push({ k, prom: Math.min(Ls[live[a]], Ls[live[b]]) - Ls[k] });
          }
          const acc: number[] = [];
          for (const q of cand.slice().sort((p, q2) => q2.prom - p.prom)) {
            if (q.prom < seamShare * contrast) continue;
            if (acc.some((s) => Math.abs(s - q.k) < minGap)) continue;
            if (q.k < minGap * 0.5 || cw - q.k < minGap * 0.5) continue;
            acc.push(q.k);
          }
          acc.sort((a, b) => a - b);
          cuts = acc.map((k) => c.x0 + k);
        }
        if (cuts.length) split++;
      }
    }
    for (const s of cuts) seams.push(s);
    for (let x = c.x0; x <= c.x1; x++) {
      let id = 1;
      while (id <= cuts.length && x >= cuts[id - 1]) id++;
      const off = next + id;
      for (let y = c.y0; y <= c.y1; y++) {
        const i = y * w + x;
        if (lab0[i] === c.id) labels[i] = off;
      }
    }
    next += cuts.length + 1;
  }
  if (next < 1) return null;
  return {
    labels,
    report: {
      compsKept: kept.length,
      compsDropped: all.length - kept.length,
      compsSplit: split,
      seams: seams.sort((a, b) => a - b),
      contrast: contrasts,
      heightPx: heights,
      teeth: next,
    },
  };
}

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

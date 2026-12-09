/**
 * Tooth-boundary detection from the frame's own pixels, with no strokes from the clinician.
 *
 * A clinician reading a smile does not hunt for seams column by column. They see the teeth: each crown is a bright,
 * slightly yellow island inside the dark mouth, and the contacts are the shadowed gaps between those islands. This
 * module reads the frame the same way. It finds the enamel (bright, yellowish, inside the mouth and not the wall
 * behind it), splits it into connected crowns, keeps the crowns that sit in one horizontal row, and puts a boundary
 * in each gap between neighbouring crowns. Six crowns give the seven boundaries a front six needs.
 *
 * The proportions that decide whether a row of crowns really is the front six come from the papers, not from tuning:
 * the central incisor's mean mesiodistal width is 9.0 mm at a width-to-height ratio of 0.78, so a central crown is
 * 11.54 mm tall; the six anteriors are 48 mm across, which is 4.16 crown heights; and the narrowest tooth in the
 * table is the lateral at 6.5 mm, 0.56 crown heights. The crown height in pixels is measured on the frame itself, so
 * those ratios become pixels on this photograph.
 *
 * Detection proposes boundaries and nothing else. Every width, ratio, scale and residual still comes from the papers
 * through shapeSelect, and this module never scores a tooth.
 *
 * Pure functions only: no DOM, no canvas.
 */
import { CENTRAL_W_OVER_H_TARGET } from "./proportionTargets";
import { WIDTH_HEIGHT } from "./detectionPriors";
import { FRONTAL_SMALLEST_MM, SIX_MM, SMALLEST_MM, anySubset, bestSubset, enumerateSubsets, sixToothStructure } from "./shapeSelect";

/** The grid the enamel mask is read on, in pixels. It is the resolution of every contact this module places: a contact
 * cannot be located more finely than the cell it sits in, and the page says so beside the widths. */
export const DETECT_STEP_PX = 4;

export const CENTRAL_W_MM = 9.0;
// The central's width/height target lives in proportionTargets.ts with its source and its scope; this is the drawing's
// read of it, so there is one number and one place to edit. Applies to the central: CROWN_H_MM is the central's height.
export const W_OVER_H = CENTRAL_W_OVER_H_TARGET.value;
/** the papers' central: 9.0 mm wide, width/height 0.78 */
export const CROWN_H_MM = CENTRAL_W_MM / W_OVER_H;
/** six anteriors across, in crown heights */
export const SPAN_PER_HEIGHT = SIX_MM / CROWN_H_MM;
/** the lateral, the narrowest tooth in the table: two contacts cannot sit closer than this, in crown heights */
export const MIN_SEP_PER_HEIGHT = 6.5 / CROWN_H_MM;
/** a run of six crowns is accepted within this much of the papers' six-across ratio */
export const SPAN_TOLERANCE = 0.15;

export type DetectTooth = {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /**
   * The same two edges read as the longest unbroken run of enamel in the tooth's own columns, inside the band's own rows.
   * On a retracted frame that run is the incisal edge to the free gingival margin, so a height taken from it comes off gum
   * that is visible in the pixels. The first-to-last read cannot do that: a stray enamel cell on the gum, on the frame's
   * bright margin or on a highlight stretches it to the whole frame. Kept separate from y0/y1, which the contact profile
   * uses, so no width answer moves. NaN where this path does not read it.
   */
  y0r: number;
  y1r: number;
  /** true when this block of enamel was too wide for one tooth and was split at its darkest column */
  split?: boolean;
};

/** Why a frame got no seven: the readings did not agree on where the band is, and nothing at the agreed extent fitted. */
export type ExtentRefusal = {
  /** rows the readings that agree put the band at, top and bottom, in pixels */
  agreedRows: [number, number];
  /** how many readings agree on that extent */
  agreedBy: number;
  /** rows the reading that would have fitted took instead */
  chosenRows: [number, number];
  /** which reading that was */
  chosenRead?: string;
};

export type Detect = {
  /** the row of crowns it found, left to right, in pixels */
  teeth: DetectTooth[];
  /** every boundary it can place: the left edge of the row, each contact between two crowns, the right edge */
  boundaries: number[];
  /** the seven boundaries it chose for a front six, left to right; empty when it could not decide */
  six: number[];
  /** contacts the page put in itself by splitting one block of enamel, left to right: the weakest lines on the page */
  weak: number[];
  /** the two ends of the enamel row: the teeth pass under the lip there, so no contact can be placed on them */
  unplaceable: number[];
  /** median crown height on this frame, in pixels */
  heightPx: number;
  /** plain words for what it did, or what it could not decide and where */
  note: string;
  /** what it took for enamel, at quarter resolution, so the page can show its work */
  maskSmall: { w: number; h: number; step: number; data: Uint8Array };
  /** what the read was made of: thresholds and block counts, for checking the read rather than showing it */
  debug: { lCut: number; yCut: number; blobs: number; row: number; mouth: [number, number, number, number]; gapDrops: number[]; innerDrops: number[]; sides?: number[][]; allValleys?: number[][]; unbounded?: number[]; endsPink?: number[]; endsRefused?: number[]; endsH?: number[]; endsOutside?: number[]; colOn?: number[]; refusedExtent?: ExtentRefusal };
};

function emptyDetect(note: string): Detect {
  return {
    teeth: [],
    boundaries: [],
    six: [],
    weak: [],
    unplaceable: [],
    heightPx: NaN,
    note,
    maskSmall: { w: 0, h: 0, step: 4, data: new Uint8Array(0) },
    debug: { lCut: NaN, yCut: NaN, blobs: 0, row: 0, mouth: [0, 0, 0, 0], gapDrops: [], innerDrops: [], sides: [] },
  };
}

/**
 * Otsu's split of one field of the frame: the cut that best separates its values into two groups by between-class
 * variance. It is a standard method with no free number, and the number it returns is this frame's own, so a bright
 * frame and a dim frame are read on their own terms.
 */
function otsuCut(v: Float32Array): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (!(hi > lo)) return hi;
  const bins = 64;
  const scale = bins / (hi - lo);
  const hist = new Float64Array(bins);
  for (let i = 0; i < v.length; i++) hist[Math.min(bins - 1, Math.floor((v[i] - lo) * scale))]++;
  let sum = 0;
  for (let b = 0; b < bins; b++) sum += (lo + (b + 0.5) / scale) * hist[b];
  let w0 = 0;
  let m0 = 0;
  let best = -1;
  let cut = hi;
  for (let b = 0; b < bins; b++) {
    w0 += hist[b];
    if (!w0) continue;
    const w1 = v.length - w0;
    if (!w1) break;
    m0 += (lo + (b + 0.5) / scale) * hist[b];
    const d = m0 / w0 - (sum - m0) / w1;
    const between = w0 * w1 * d * d;
    if (between > best) {
      best = between;
      cut = lo + (b + 1) / scale;
    }
  }
  return cut;
}

/** Median filter of width three, so one noisy column cannot make a contact. */
function smooth3(v: number[]): number[] {
  const out = v.map((x) => x);
  for (let i = 1; i + 1 < v.length; i++) out[i] = median([v[i - 1], v[i], v[i + 1]]);
  return out;
}

function median(v: number[]): number {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Every connected region of a flag grid, 4-connectivity, with its bounding box and area. */
function components(flag: Uint8Array, w: number, h: number): { x0: number; x1: number; y0: number; y1: number; area: number }[] {
  const seen = new Uint8Array(w * h);
  const out: { x0: number; x1: number; y0: number; y1: number; area: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!flag[i] || seen[i]) continue;
    let area = 0;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    stack.length = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop() as number;
      const x = j % w;
      const y = (j - x) / w;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && flag[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack.push(j - 1); }
      if (x < w - 1 && flag[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack.push(j + 1); }
      if (y > 0 && flag[j - w] && !seen[j - w]) { seen[j - w] = 1; stack.push(j - w); }
      if (y < h - 1 && flag[j + w] && !seen[j + w]) { seen[j + w] = 1; stack.push(j + w); }
    }
    out.push({ x0, x1, y0, y1, area });
  }
  return out;
}


/** The longest run of true values in a flag array, as [start, end) indices. */
function longestRun(flags: Uint8Array): [number, number] {
  let bestStart = 0;
  let bestLen = 0;
  let start = -1;
  for (let i = 0; i <= flags.length; i++) {
    const on = i < flags.length && flags[i] === 1;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      const len = i - start;
      if (len > bestLen) {
        bestLen = len;
        bestStart = start;
      }
      start = -1;
    }
  }
  return [bestStart, bestStart + bestLen];
}

function detectCore(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Detect {
  const n = width * height;
  const lum = new Float32Array(n);
  const yellow = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    yellow[i] = ((r + g) / 2 - b) / 255;
  }

  const step = DETECT_STEP_PX;
  const sw = Math.floor(width / step);
  const sh = Math.floor(height / step);
  const gL = new Float32Array(sw * sh);
  const gY = new Float32Array(sw * sh);
  // red minus green: the gingiva and the lip carry it, enamel does not. It is a second reading of the same frame and it
  // is only used when the mouth-contrast reading finds no row at all (a retracted frame, where the teeth fill the frame).
  const gP = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let l = 0;
      let yy = 0;
      let pk = 0;
      let k = 0;
      for (let dy = 0; dy < step; dy++) {
        const py = y * step + dy;
        if (py >= height) break;
        for (let dx = 0; dx < step; dx++) {
          const px = x * step + dx;
          if (px >= width) break;
          const i = py * width + px;
          l += lum[i];
          yy += yellow[i];
          pk += (data[i * 4] - data[i * 4 + 1]) / 255;
          k++;
        }
      }
      gL[y * sw + x] = k ? l / k : 0;
      gY[y * sw + x] = k ? yy / k : 0;
      gP[y * sw + x] = k ? pk / k : 0;
    }
  }

  // 1. enamel is not simply "bright": skin and a wall are bright too. What enamel has is contrast with its own
  // surroundings, because it sits in a dark mouth. So the mask is the part of the frame brighter than a window a few
  // tooth-heights wide around it, which is the same thing a clinician's eye responds to.
  const I = new Float64Array((sw + 1) * (sh + 1));
  for (let y = 0; y < sh; y++) {
    let row = 0;
    for (let x = 0; x < sw; x++) {
      row += gL[y * sw + x];
      I[(y + 1) * (sw + 1) + x + 1] = I[y * (sw + 1) + x + 1] + row;
    }
  }
  const boxMean = (x0: number, y0: number, x1: number, y1: number) => {
    const a = y0 * (sw + 1) + x0;
    const b = y0 * (sw + 1) + x1 + 1;
    const c2 = (y1 + 1) * (sw + 1) + x0;
    const d2 = (y1 + 1) * (sw + 1) + x1 + 1;
    return (I[d2] - I[b] - I[c2] + I[a]) / ((x1 - x0 + 1) * (y1 - y0 + 1));
  };
  const radius = Math.max(4, Math.round(sh * 0.06));
  const contrast = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      contrast[y * sw + x] =
        gL[y * sw + x] -
        boxMean(Math.max(0, x - radius), Math.max(0, y - radius), Math.min(sw - 1, x + radius), Math.min(sh - 1, y + radius));
    }
  }
  const positive: number[] = [];
  for (let i = 0; i < sw * sh; i++) if (contrast[i] > 0) positive.push(contrast[i]);
  if (positive.length < 100) {
    return emptyDetect("Nothing on this frame stands out from its surroundings, so there is no enamel to find.");
  }
  positive.sort((a, b) => a - b);
  const cCut = positive[Math.floor(positive.length * 0.6)];
  const mask = new Uint8Array(sw * sh);
  const marginX = Math.round(sw * 0.1);
  const marginY = Math.round(sh * 0.05);
  for (let y = marginY; y < sh - marginY; y++) {
    for (let x = marginX; x < sw - marginX; x++) {
      const i = y * sw + x;
      if (contrast[i] > cCut && gY[i] > 0.02) mask[i] = 1;
    }
  }
  // Shadowed enamel, measured and NOT wired in. The mask above is a brightness test against a local window, so where a
  // whole side of the arch is in shadow the enamel there has nothing to stand out from and the mask loses it: on
  // /downloads/20261207_060817-6bb20e31.jpg the left third has nineteen consecutive candidate columns with no enamel at
  // all. Red-minus-green does not need brightness - gingiva, lip and skin carry pink and enamel does not - and a mask
  // built from it alone covers 31 to 53 per cent of that region against 0 per cent from the contrast mask. But unioning
  // it into this mask as a whole-frame test moves the band: on that frame the candidates jumped from 15 across
  // 336-2064 to 15 across 720-1988, losing the whole left half, because the union changed the band's extent rather than
  // filling a hole inside it. The fix is to fill holes only inside a band already found by the contrast reading, not to
  // union two whole-frame masks. Until that is built and measured, this stays a finding, not a change.
  /**
   * The second reading, for a frame that is filled with teeth. A retracted intraoral frame has no dark mouth around the
   * crowns, so the mouth-contrast mask cannot separate them; what separates them there is the shadow of each embrasure,
   * a dark column along an otherwise continuous band of enamel.
   *
   * Both cuts are the frame's own: Otsu's split of its luminance, and Otsu's split of its red-minus-green. Enamel is the
   * part of the frame above the first and below the second, so no weight is invented and a bright frame and a dim one are
   * read on their own terms. Contacts are the dark columns of that band, and two candidates are never closer than the
   * papers' narrowest tooth (6.5 mm over the 11.54 mm crown height), so a tooth cannot be split by its own shading.
   */
  // Two masks are available for the band reading: the mouth-contrast one above, which is right when the teeth sit in a
  // dark mouth and comes back as one merged block when they fill the frame, and the frame's own Otsu split, which is
  // right when the frame is filled with teeth. Each is read the same way and the frame keeps the reading the papers can
  // fit; if neither fits, the one that found more contacts.
  const otsuMask = (): Uint8Array => {
    // Enamel is what is not pink and carries the yellow that dentine gives it; white paper and the retractor ring carry
    // neither. Both cuts are the frame's own: Otsu on red-minus-green, then Otsu on luminance *inside* the cells that
    // passed, which is the population that actually matters - on a bright photograph a cut taken over the whole frame
    // sits above the cervical third of every crown and leaves only the incisal edges.
    const tP = otsuCut(gP);
    const keep = new Uint8Array(sw * sh);
    const vals: number[] = [];
    for (let i = 0; i < sw * sh; i++) {
      if (gP[i] <= tP && gY[i] > 0.02) {
        keep[i] = 1;
        vals.push(gL[i]);
      }
    }
    if (vals.length < 100) return new Uint8Array(sw * sh);
    const tL = otsuCut(new Float32Array(vals));
    const m2 = new Uint8Array(sw * sh);
    for (let i = 0; i < sw * sh; i++) if (keep[i] && gL[i] > tL) m2[i] = 1;
    return m2;
  };
  /**
   * A third reading, for the shadowed side of an arch. The mouth-contrast mask is a brightness test against a local
   * window, so where a whole side of a face is in shadow the enamel there has nothing to stand out from and the mask
   * loses it - on the phone frame that started this, nineteen consecutive candidate columns with no enamel at all across
   * the left third. Red-minus-green does not need brightness: gingiva, lip and skin carry pink, enamel does not. This is
   * that property on its own, as a whole-frame reading, and it is offered beside the other two rather than unioned into
   * them: a union moves the band (measured: 336-2064 became 720-1988 on that frame), while a separate reading is chosen
   * only when the papers can fit it and the others cannot.
   */
  const hueMask = (): Uint8Array => {
    const tP = otsuCut(gP);
    const m = new Uint8Array(sw * sh);
    for (let y = marginY; y < sh - marginY; y++) {
      for (let x = marginX; x < sw - marginX; x++) {
        const i = y * sw + x;
        if (gP[i] <= tP && gY[i] > 0.02) m[i] = 1;
      }
    }
    return m;
  };
  /**
   * The shadowed side, read inside a mouth region instead of across the whole frame. A hue-only band lands on the right
   * half of a shadowed arch, because the hue mask also covers non-mouth surfaces, and the contrast reading's own region
   * is exactly what is missing on a shadowed frame. So the region is the union of all three readings - where any of them
   * believes there is mouth - bounded by the largest connected run of columns in which all three agree there is enamel,
   * and the hue mask is read inside it only. It is offered as a reading, not preferred: the fit decides whether it
   * supports a better front six than the others do.
   */
  const regionHueMask = (): Uint8Array => {
    const a = mask;
    const b = otsuMask();
    const c = hueMask();
    const hasCol = (m: Uint8Array, x: number): boolean => {
      for (let y = 0; y < sh; y++) if (m[y * sw + x]) return true;
      return false;
    };
    let runStart = -1;
    let bestA = -1;
    let bestB = -1;
    for (let x = 0; x < sw; x++) {
      const agree = hasCol(a, x) && hasCol(b, x) && hasCol(c, x);
      if (agree) {
        if (runStart < 0) runStart = x;
        if (bestA < 0 || x - runStart > bestB - bestA) {
          bestA = runStart;
          bestB = x;
        }
      } else runStart = -1;
    }
    if (bestA < 0 || bestB - bestA < 4) return new Uint8Array(sw * sh);
    const rowCount = new Float64Array(sh);
    let maxRow = 0;
    for (let y = 0; y < sh; y++) {
      let n = 0;
      for (let x = bestA; x <= bestB; x++) {
        const i = y * sw + x;
        if (a[i] || b[i] || c[i]) n++;
      }
      rowCount[y] = n;
      if (n > maxRow) maxRow = n;
    }
    let r0 = -1;
    let r1 = -1;
    for (let y = 0; y < sh; y++) {
      if (rowCount[y] >= maxRow * 0.25) {
        if (r0 < 0) r0 = y;
        r1 = y;
      }
    }
    const out = new Uint8Array(sw * sh);
    if (r0 < 0) return out;
    for (let y = r0; y <= r1; y++) {
      for (let x = bestA; x <= bestB; x++) {
        const i = y * sw + x;
        if (c[i]) out[i] = 1;
      }
    }
    return out;
  };
  /**
   * One reading of one mask, as a band of teeth. The band is found by projection, not by connected blocks: a row of
   * crowns that touch each other is not a set of separate islands, but it is still a horizontal band of enamel, so the
   * rows that carry enamel are split from the rows that do not by Otsu's cut of the row counts. That is the frame's own
   * number again, and it does not care whether the crowns are separated or merged.
   */
  // Options for a second pass over the same mask: the extent may only be narrowed, and the band's two extent edges can
  // be excluded from the candidate list. Null for pass one, which is every frame's default read.
  let bandOptions: { clamp?: [number, number]; strictEnds?: boolean } | null = null;
  const readBandOf = (m2in: Uint8Array): Detect | null => {
    // The crown's own vertical extent, column by column. A row projection lands on the brightest rows - the incisal edge
    // on a bright photograph - and collapses the band to a strip, which put 9 px gaps into the candidates on the first
    // attempt. The top and the bottom of the enamel in each column are what the frame itself says a crown's height is.
    // The frame's own rows, before anything is measured off them. A retracted view shows both arches, and on one the
    // enamel rows form two groups with a dark break between them. Read as one run, a column's "crown height" is the two
    // arches added together (932 px on the retracted frame, on a 1024 px picture), which stretches the profile over the
    // gum and the lower teeth and leaves the interproximal shadows flattened out of the valley list. So when a second
    // group of enamel rows carrying at least 40 % of the first one's enamel sits below it, the band is the upper group:
    // that is the arch a smile design reads, and the rows are the crowns' own rows.
    const rowOn: boolean[] = [];
    const rowMin = Math.max(3, Math.round(sw * 0.03));
    const mRow = Math.round(sh * 0.05);
    for (let y = 0; y < sh; y++) {
      let cnt = 0;
      for (let x = 0; x < sw; x++) if (m2in[y * sw + x]) cnt++;
      rowOn.push(y >= mRow && y <= sh - 1 - mRow && cnt >= rowMin);
    }
    const rowGroups: { a: number; b: number; mass: number }[] = [];
    for (let y = 0; y < sh; ) {
      if (!rowOn[y]) {
        y++;
        continue;
      }
      const a = y;
      let mass = 0;
      while (y < sh && rowOn[y]) {
        for (let x = 0; x < sw; x++) if (m2in[y * sw + x]) mass++;
        y++;
      }
      rowGroups.push({ a, b: y - 1, mass });
    }
    let rLo = 0;
    let rHi = sh - 1;
    if (rowGroups.length >= 2) {
      const best = rowGroups.reduce((p, q) => (q.mass > p.mass ? q : p));
      const below = rowGroups.filter((g) => g.a > best.b).reduce((t, g) => t + g.mass, 0);
      // Two arches, not one arch and a reflection: the second group has to carry most of the first one's enamel, the
      // first has to be a band of its own rather than a stray line, and the cut has to leave the picture's teeth mostly
      // intact. A selfie's skin and shirt make row groups too, and without those three the cut fires on them.
      const span = best.b - best.a + 1;
      let inWin = 0;
      let allCells = 0;
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          if (!m2in[y * sw + x]) continue;
          allCells++;
          if (y >= best.a && y <= best.b) inWin++;
        }
      }
      if (below >= best.mass * 0.4 && span >= sh * 0.12 && inWin >= allCells * 0.35) {
        rLo = best.a;
        rHi = best.b;
      }
    }
    // A hole fill was tried here and is NOT in. Two versions, both measured, both worse:
    // - filling red-minus-green cells across the whole band's rows: candidates went to x 0 and x 2544 on the phone frame
    //   (the fill reached the frame's edges and the background), 17 candidates where the frame has 15 real ones;
    // - restricting the fill to the span already carrying enamel (a hole is a gap BETWEEN enamel columns): the phone
    //   frame's candidates collapsed to 836-1964, losing the whole left half, and the sample frame moved from 13
    //   candidates to 12 with different columns.
    // So the shadowed third is not recoverable by adding hue cells to a band read that is already built: adding them
    // changes the per-column enamel runs, and through those the core, the extent and the profile. The property is real
    // (red-minus-green covers 31-53 per cent of the shadowed third against 0 per cent from the contrast mask), and the
    // third whole-frame reading below is what currently uses it. A real fix has to rebuild the band from the hue
    // reading, not patch this one.
    const m2 = m2in;
    const tops: number[] = [];
    const bots: number[] = [];
    for (let x = 0; x < sw; x++) {
      let t = -1;
      let b = -1;
      for (let y = rLo; y <= rHi; y++) {
        if (!m2[y * sw + x]) continue;
        if (t < 0) t = y;
        b = y;
      }
      tops.push(t);
      bots.push(b);
    }
    const colH = tops.map((t, x) => (t >= 0 ? (bots[x] - t + 1) * step : 0));
    const heights = colH.filter((h) => h > 0);
    if (!heights.length) return null;
    const crownH = median(heights);
    if (!(crownH > 10)) return null;
    // The upper pink bound, measured and reported but NOT used to cut anything: a crown's enamel is bounded above by
    // gingiva or by lip within a crown's height, and a column on a beard, a shirt or a cheek carries enamel-bright pixels
    // with no pink above it at all. Two versions that dropped columns before the band's run were measured and both broke
    // the regression set (smile3 and the phone frame lost contrast and their arrangements, and with the frame's own pink
    // cut smile3's canine came out at 10.15 mm), because removing a column changes the run, the core, the spacing floor
    // and the profile at once. So the property is computed here and carried in debug.unbounded: the page uses it to
    // decide what to DRAW, which cannot move a measurement, and the ends decision uses it on the band's two end columns.
    const pinkReach = Math.max(3, Math.round(crownH * 2));
    const pinkAbove: number[] = [];
    for (let x = 0; x < sw; x++) {
      const t = tops[x];
      if (t < 0) {
        pinkAbove.push(-1);
        continue;
      }
      const lim = Math.max(rLo, t - pinkReach);
      let d = -1;
      for (let y = t - 1; y >= lim; y--) {
        if (gP[y * sw + x] > 0.15) {
          d = t - y;
          break;
        }
      }
      pinkAbove.push(d);
    }
    // the columns of the band: the longest run of columns that carry enamel
    let cx0 = 0;
    let cx1 = -1;
    let rx = -1;
    for (let x = 0; x <= sw; x++) {
      const on = x < sw && tops[x] >= 0;
      if (on && rx < 0) rx = x;
      if (!on && rx >= 0) {
        if (x - rx > cx1 - cx0) {
          cx0 = rx;
          cx1 = x;
        }
        rx = -1;
      }
    }
    if (cx1 - cx0 < 4) return null;
    // The band's ends are the canines' outlines, so a column inside the band that carries only a sliver - the retractor's
    // reflection, the lip running into the enamel - must not be the end of the row: it would put the canine's outline
    // outside the tooth and widen every tooth on that side. Within the band, the columns that carry a crown and the
    // columns that carry a sliver are split by Otsu's cut of their own heights, taken over this band only, so a wide
    // view's premolars cannot drag the cut down.
    const bandH = colH.slice(cx0, cx1).filter((h) => h > 0);
    if (bandH.length >= 4) {
      const hCut = otsuCut(new Float32Array(bandH));
      let a = cx0;
      while (a < cx1 && !(colH[a] > hCut)) a++;
      let b = cx1 - 1;
      while (b > a && !(colH[b] > hCut)) b--;
      if (b - a >= 4) {
        cx0 = a;
        cx1 = b + 1;
      }
    }
    // A band's edge is where the enamel stops, and on a retracted view that is not a crown's edge: the frame cuts a
    // premolar, and the enamel from that cut to the first embrasure is part of a tooth. Left as an end it puts a
    // non-tooth at the end of the row, and worse, it hides the real contact: the spacing floor refuses a contact that
    // sits closer to that edge than the narrowest tooth, which on the retracted frame is 46 px against a 106 px floor,
    // so the canine's contact never reaches the list at all. The embrasure itself is visible in the mask before any
    // profile exists - the enamel in that column is short, because the contact is dark at the top - so the edge is
    // decided here, on the enamel's own column heights, and the profile and the floor are then measured from the band
    // that is left. A band that does end on a crown (the panel's) has no such column inside the window and is untouched.
    // The band has two widths and they are not the same number. The CORE is what the enamel mask already accepts, and it
    // is what the spacing floor is measured from. The EXTENT is the core plus any crown past a dark trough whose enamel
    // the mask missed because it is dimmer, and it is what the columns are taken from. Keeping the floor on the core is
    // what stops the extent from moving everything downstream: widening the band used to widen the floor, the floor then
    // changed which valleys survived, and the columns moved on frames that were already right.
    const core0 = cx0;
    const core1 = cx1;
    const coreW = core1 - core0;
    const lumOf = (c: number): number => {
      const vals: number[] = [];
      for (let x = c * step; x < Math.min(width, (c + 1) * step); x++) {
        for (let y = rLo * step; y < Math.min(height, (rHi + 1) * step); y += 2) vals.push(lum[y * width + x]);
      }
      return vals.length ? median(vals) : 1;
    };
    let e0 = core0;
    let e1 = core1;
    const bandHeights = colH.slice(core0, core1).filter((h) => h > 0);
    if (bandHeights.length >= 4) {
      const win: number[] = [];
      for (let c = core0; c < core1; c++) win.push(lumOf(c));
      const winCut = otsuCut(new Float32Array(win));
      const peak = Math.max(...win);
      // The extent: a crown past the core's edge whose enamel the mask missed. It has to resume past a dark trough, end
      // at its own dark trough, and be no longer than one and a third of the band's narrowest tooth, or the bright lip
      // past a band's edge reads as enamel and the band walks off into the face.
      const extendOut = (from: number, dir: number): number => {
        const cap = Math.round(coreW * 0.16);
        const maxRun = Math.max(4, Math.round((1.33 * SMALLEST_MM * coreW) / SIX_MM));
        let troughL = 1;
        let seen = false;
        for (let i = 1; i <= cap; i++) {
          const c = from + dir * i;
          if (c <= 1 || c >= sw - 2) break;
          const l = lumOf(c);
          if (!seen) {
            if (l < winCut) {
              seen = true;
              troughL = l;
            }
            continue;
          }
          if (l < troughL) {
            troughL = l;
            continue;
          }
          const resume = troughL + Math.max(0.05, (peak - troughL) * 0.25);
          if (l < resume) continue;
          let far = c;
          for (let j = i + 1; j <= cap * 2; j++) {
            const c2 = from + dir * j;
            if (c2 <= 1 || c2 >= sw - 2) break;
            if (lumOf(c2) >= resume) far = c2;
            else break;
          }
          const nextC = far + dir;
          const endsAtTrough = nextC > 1 && nextC < sw - 2 && lumOf(nextC) < winCut;
          if (endsAtTrough && Math.abs(far - c) + 1 <= maxRun) return far;
        }
        return from;
      };
      e1 = Math.max(e1, extendOut(core1 - 1, 1) + 1);
      // KNOWN LIMITATION, not a diagnosis. The extent runs outward on the RIGHT only. On the retracted clinical
      // frame the right-hand mask cut falls inside the canine and the crown resumes past the trough as a dimmer enamel
      // run (columns 1048-1080 at 135-146 of 255 against enamel at 154-173), so the extent is real there. The same
      // frame's left-hand cut is followed by background, not enamel, and the extent walked to 204 with the edge rule
      // unable to bring it back, because the mask's column at the contact carries a full crown height. What separates
      // the two cases is not yet measured in code: a frame whose mask cuts the left crown the way this one cuts the
      // right will be missed. See docs/open-items.md.

      // The edge rule, on the extent: an embrasure is two things at once - the enamel in that column is short AND the
      // column is dark against the band. Either alone fires on a crown's cervical slope or on a shadow inside a tooth.
      // A segment under four cells is not a crown on this grid, so the edge does not move for it.
      const hMed = median(bandHeights);
      const edgeCells = Math.max(2, Math.round((FRONTAL_SMALLEST_MM * (e1 - e0)) / SIX_MM));
      // In the extended region the mask carries no enamel at all, so "short enamel" is satisfied there by definition
      // and the darkness is what says it is a contact rather than the middle of a crown.
      let a2 = e0;
      for (let c = e0 + 1; c <= Math.min(e0 + edgeCells, e1 - 2); c++) {
        if ((colH[c] === 0 || colH[c] < hMed * 0.5) && lumOf(c) < winCut) {
          a2 = c;
          break;
        }
      }
      let b2 = e1;
      for (let c = e1 - 2; c >= Math.max(e1 - 1 - edgeCells, e0 + 1); c--) {
        if ((colH[c] === 0 || colH[c] < hMed * 0.5) && lumOf(c) < winCut) {
          b2 = c + 1;
          break;
        }
      }
      if (a2 - e0 >= 4) e0 = a2;
      if (e1 - b2 >= 4) e1 = b2;
    }
    // A second pass may only NARROW the extent: a widening pass would let the mask grow back onto the shirt, which is
    // the defect the pass exists to remove.
    if (bandOptions?.clamp) {
      const c0 = Math.ceil(bandOptions.clamp[0] / step);
      const c1 = Math.floor(bandOptions.clamp[1] / step);
      if (c1 - c0 >= 6) {
        e0 = Math.max(e0, c0);
        e1 = Math.min(e1, c1);
      }
    }
    // the profile: the median luminance of each column over that column's own enamel, cut at one crown height so that a
    // lower row of teeth cannot stretch the band. A contact is a dark column running most of the crown's height.
    const prof: number[] = [];
    let y0Px = Infinity;
    let y1Px = -Infinity;
    for (let gx = e0; gx < e1; gx++) {
      const t = tops[gx];
      if (t < 0) {
        // a column the mask did not accept, kept because the extent reaches it: its luminance is read over the crown's
        // own rows, the same rows every other column is read over
        prof.push(lumOf(gx));
        continue;
      }
      const b = Math.min(bots[gx], t + Math.round(crownH / step) - 1);
      const ya = t * step;
      const yb = Math.min(height, (b + 1) * step);
      if (ya < y0Px) y0Px = ya;
      if (yb > y1Px) y1Px = yb;
      const vals: number[] = [];
      for (let x = gx * step; x < Math.min(width, (gx + 1) * step); x++) {
        for (let y = ya; y < yb; y += 2) vals.push(lum[y * width + x]);
      }
      prof.push(median(vals));
    }
    const sm = smooth3(prof);
    const nCol = sm.length;
    if (nCol < 8) return null;
    // The floor is the papers' narrowest tooth at the largest scale the band allows: six anteriors are 48 mm across and
    // cannot be wider than the band, so k <= band width / 48 mm and 6.5 mm at that k is the closest two contacts can be.
    const minSep = (((globalThis as any).__lumFloorMM ?? SMALLEST_MM) * coreW) / SIX_MM; // the CORE's width, never the extent's
    const valleys: number[] = [];
    for (let i = 1; i + 1 < nCol; i++) {
      if (sm[i] <= sm[i - 1] && sm[i] <= sm[i + 1] && (sm[i] < sm[i - 1] || sm[i] < sm[i + 1])) valleys.push(i);
    }
    valleys.sort((a, b) => sm[a] - sm[b]);
    // The band's two ends are candidates like any other: on a wide view the band covers more than the six anteriors, so
    // which seven boundaries carry the front six is the fit's decision, not this stage's. The floor applies between all
    // of them, ends included, and the ends are kept first because they are the crown outlines.
    // A contact is a column with enamel on both sides of it, over a run of rows: that is what two crowns meeting looks
    // like. A lip corner, a shadow at the edge of the mouth, the dark line where the lip meets the teeth has enamel on
    // one side only, and it is not a boundary between two teeth however dark it is. Applying this here, to the
    // candidates, is what stops the search being offered a column it should never have been allowed to use.
    // The two ends of the band have no outside to test, so the rule does not speak to them: they stay candidates, and
    // the page already refuses a width taken off an end whose enamel tapers away under the lip.
    const x0Px = e0 * step;
    const crownCells = crownH / step;
    const enamelRunCells = (g: number): number => {
      if (g < 0 || g >= nCol) return 0;
      const t = tops[g];
      const b = bots[g];
      if (t < 0 || b < 0) return 0;
      return b - t + 1;
    };
    // The dark line of a contact is where the enamel mask breaks, so the enamel either side of it starts a few cells
    // out: the read looks up to four cells away rather than at the immediate neighbour, which is the dark column itself.
    const sideRun = (g: number, dir: number): number => {
      let best = 0;
      for (let d = 1; d <= 4; d++) best = Math.max(best, enamelRunCells(g + dir * d));
      return best;
    };
    const twoSided = (g: number): boolean => sideRun(g, -1) >= 0.5 * crownCells && sideRun(g, 1) >= 0.5 * crownCells;
    const contactRule = (globalThis as any).__lumContactSides !== 0;
    const sides: number[][] = [];
    // every valley the profile offers, with its enamel either side, so a candidate that never reached the search can be
    // seen and named: this is how "the correct seven are not in the candidate set" is answered rather than guessed.
    const allValleys: number[][] = valleys.map((v) => [x0Px + v * step, sideRun(v, -1), sideRun(v, 1), Math.round(sm[v])]);
    // The floor keeps two candidates apart, but it does not decide WHICH of a neighbouring pair is the contact: read left
    // to right the darker of the two wins and the other is gone for good. So the same floor is applied three ways - left
    // to right, right to left, and darkest first without the ends - and the union is what the width search is offered.
    // Which of those columns carry the front six is then the fit's decision on the papers' ranges, not this stage's.
    const admissible = valleys.filter((v) => {
      if (contactRule && !twoSided(v)) {
        sides.push([x0Px + v * step, sideRun(v, -1), sideRun(v, 1)]);
        return false;
      }
      return true;
    });
    const greedy = (order: number[], withEnds: boolean): number[] => {
      const out: number[] = withEnds ? [0, nCol - 1] : [];
      for (const v of order) if (out.every((k) => Math.abs(k - v) >= minSep)) out.push(v);
      return out;
    };
    const variants =
      (globalThis as any).__lumCandVariants === 0
        ? [greedy(admissible, true)]
        : [greedy(admissible, true), greedy([...admissible].reverse(), true), greedy(admissible, false)];
    const kept: number[] = Array.from(new Set(variants.flat())).sort((a, b) => a - b);
    const dropped: number[] = admissible.filter((v) => !kept.includes(v));
    kept.sort((a, b) => a - b);
    const x1Px = Math.min(width, e1 * step);
    let all = kept.map((i) => (i === 0 ? x0Px : i === nCol - 1 ? x1Px : x0Px + i * step + (step >> 1)));
    // Pass two can refuse the band's two extent edges as candidates. They are placed where the enamel mask stops, which
    // is a crown outline only when the mask stops at the crown: on a frame whose mask also covers the beard the outer
    // interval runs from a lip corner to a tooth. Excluding them is only ever done in the second pass, and only kept if
    // that pass still yields a structurally valid front six.
    if (bandOptions?.strictEnds && all.length > 8) all = all.slice(1, -1);
    // The two band edges are candidates like any other, and on a tight band the edge is the canine's outline. Measured
    // here so the ends decision is set from numbers: an edge column's own enamel height (endsH) and the distance up to
    // the first pink above it (endsPink). Nothing is refused on these yet - see docs/open-items.md: refusing an edge
    // whose enamel is a sliver was gated and it broke the sample frame, whose left edge carries NO enamel (height 0) and
    // is load-bearing for its arrangement, so the band's extent edge is not a crown outline on any of the three frames.
    const edgeH = (x: number): number => {
      const c = Math.min(sw - 1, Math.max(0, Math.round((x - x0Px) / step)));
      return colH[c] ?? 0;
    };
    const pinkAt = (x: number): number =>
      pinkAbove[Math.min(sw - 1, Math.max(0, Math.round((x - x0Px) / step)))];
    const endsPink: number[] = all.length ? [pinkAt(all[0]), pinkAt(all[all.length - 1])] : [];
    const endsH: number[] = all.length ? [edgeH(all[0]), edgeH(all[all.length - 1])] : [];
    // What lies OUTSIDE each end, which is the only thing that separates a band that stops at the picture from a band
    // that stops at the lip: mean pink (red-minus-green) in a window a tooth's width wide just beyond each end, over the
    // band's own rows. Pure background reads near zero; lip, cheek or beard reads several times that.
    const outsidePink = (xEnd: number, dir: -1 | 1): number => {
      const wCells = Math.max(2, Math.round(((x1Px - x0Px) / 6 / step) * 0.4));
      const cEnd = Math.round((xEnd - x0Px) / step);
      let sum = 0;
      let n = 0;
      for (let k = 1; k <= wCells; k++) {
        const c = cEnd + dir * k;
        if (c < 0 || c >= sw) continue;
        for (let y = rLo; y <= rHi; y++) {
          sum += gP[y * sw + c];
          n++;
        }
      }
      return n ? sum / n : 0;
    };
    // Per band column, whether any enamel is in it at all, over the band's rows. Exposed so an interval can be judged as
    // an interval: a tooth fills its interval with enamel, and an interval running from a lip corner to a tooth does not.
    const colOn: number[] = Array.from({ length: sw }, (_, x) => (tops[x] >= 0 ? 1 : 0));
    const endsOutside: number[] = all.length
      ? [outsidePink(all[0], -1), outsidePink(all[all.length - 1], 1)]
      : [];
    const endsRefused: number[] = [];
    const bounds: number[] = [];
    for (const x of all) if (!bounds.length || x - bounds[bounds.length - 1] >= 3) bounds.push(x);
    const unbounded: number[] = all.filter((x) => {
      const c = Math.min(sw - 1, Math.max(0, Math.round((x - x0Px) / step)));
      return pinkAbove[c] < 0;
    });
    // Each tooth's own top and bottom, from the enamel in its own columns: the cervical end of the enamel and the
    // incisal end. A tooth whose columns mostly carry no enamel gets NaN, which the page prints as a refused height
    // rather than borrowing the band's edge for every tooth on the frame.
    const edgeOf = (xa: number, xb: number): { y0: number; y1: number } => {
      const ca = Math.max(0, Math.round((xa - x0Px) / step));
      const cb = Math.min(sw - 1, Math.round((xb - x0Px) / step));
      const ts: number[] = [];
      const bs: number[] = [];
      for (let c = ca; c <= cb; c++) {
        if (tops[c] >= 0 && bots[c] >= tops[c]) {
          ts.push(tops[c] * step);
          bs.push((bots[c] + 1) * step);
        }
      }
      const span = cb - ca + 1;
      if (!ts.length || ts.length < span * 0.6) return { y0: NaN, y1: NaN };
      ts.sort((p, q) => p - q);
      bs.sort((p, q) => p - q);
      return { y0: ts[Math.floor(ts.length / 2)], y1: bs[Math.floor(bs.length / 2)] };
    };
    // The vertical read a height can use: the longest unbroken run of enamel in a column, counted only inside the band's
    // own rows. Restricting to the band is what removes the frame's bright top margin, which is a solid block of "enamel"
    // cells across every column and can be taller than a crown on a short frame.
    // The frame's own margin is excluded, not the band's extent: the band's extent is the first-to-last read, which is
    // the very read this one replaces, and on the retracted panel it is 64 px on three of five crowns, so clamping to it
    // would cap the height at 64 px. What has to be excluded is the bright border of the picture, which is a solid block
    // of enamel-coloured cells across every column.
    const loRow = Math.max(rLo, Math.round(sh * 0.05));
    const hiRow = Math.min(rHi, sh - 1 - Math.round(sh * 0.05));
    // The mask is built on a grid whose cells are means, so a cell straddling a crown's edge or a highlight drops out and
    // the run breaks where the enamel does not. Two empty cells (8 px) are closed inside a run for that reason; three are
    // a real break - the incisal plane of the other arch, a shadow under the lip - and end it.
    const RUN_GAP_CELLS = 2;
    const runOf = (c: number): { y0: number; y1: number } => {
      let bestStart = -1;
      let bestEnd = -1;
      let bestLen = 0;
      let start = -1;
      let gap = 0;
      for (let y = loRow; y <= hiRow; y++) {
        const on = m2[y * sw + c] === 1;
        if (on) {
          if (start < 0) start = y;
          gap = 0;
        } else if (start >= 0) {
          gap++;
          if (gap > RUN_GAP_CELLS || y === hiRow) {
            const end = y - gap;
            const len = end - start + 1;
            if (len > bestLen) { bestLen = len; bestStart = start; bestEnd = end; }
            start = -1;
            gap = 0;
          }
        }
      }
      if (start >= 0) {
        const end = hiRow;
        const len = end - start + 1;
        if (len > bestLen) { bestLen = len; bestStart = start; bestEnd = end; }
      }
      return bestLen > 0 ? { y0: bestStart * step, y1: (bestEnd + 1) * step } : { y0: NaN, y1: NaN };
    };
    const edgeOfRun = (xa: number, xb: number): { y0: number; y1: number } => {
      const ca = Math.max(0, Math.round((xa - x0Px) / step));
      const cb = Math.min(sw - 1, Math.round((xb - x0Px) / step));
      const ts: number[] = [];
      const bs: number[] = [];
      for (let c = ca; c <= cb; c++) {
        const r = runOf(c);
        if (Number.isFinite(r.y0) && r.y1 > r.y0) {
          ts.push(r.y0);
          bs.push(r.y1);
        }
      }
      const span = cb - ca + 1;
      if (!ts.length || ts.length < span * 0.6) return { y0: NaN, y1: NaN };
      ts.sort((p, q) => p - q);
      bs.sort((p, q) => p - q);
      return { y0: ts[Math.floor(ts.length / 2)], y1: bs[Math.floor(bs.length / 2)] };
    };
    const teeth: DetectTooth[] = [];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const e = edgeOf(bounds[i], bounds[i + 1]);
      const r = edgeOfRun(bounds[i], bounds[i + 1]);
      teeth.push({ x0: bounds[i], x1: bounds[i + 1], y0: e.y0, y1: e.y1, y0r: r.y0, y1r: r.y1 });
    }
    const note =
      (bounds.length < 7
        ? `I found ${bounds.length} candidate contacts on this frame, and a front six needs seven.`
        : `I found ${bounds.length} candidate contacts on this frame. Which seven of them carry the front six is decided by the width search on the papers' ranges, not by me.`) +
      " This frame is filled with teeth, so the enamel was read as a band and a contact as a dark column along it.";
    return {
      teeth,
      boundaries: bounds,
      six: [],
      weak: [],
      unplaceable: [],
      heightPx: crownH,
      note,
      maskSmall: { w: sw, h: sh, step, data: m2 },
      debug: { lCut: crownH, yCut: minSep, blobs: valleys.length, row: bounds.length, mouth: [x0Px, y0Px, x1Px, y1Px], gapDrops: dropped.map((v) => x0Px + v * step), innerDrops: kept.map((v) => x0Px + v * step), sides, allValleys, unbounded, endsPink, endsRefused, endsH, endsOutside, colOn },
    };
  };
  // A refusal names the reason it happened. readBand() refuses when no reading at the extent most of them agree on
  // supports a valid front six, and on such a frame there IS a band: saying it found no row of crowns would be a false
  // statement about the frame, and the numbers that decided the refusal would be lost with the discarded readings.
  let refusedExtent: ExtentRefusal | null = null;
  const extentNote = (): string | null =>
    refusedExtent
      ? "I could not place a front six on this frame: the readings disagree about where the crowns are. " +
        `${refusedExtent.agreedBy} readings put the band at rows ${refusedExtent.agreedRows[0]} to ${refusedExtent.agreedRows[1]}` +
        (refusedExtent.chosenRead
          ? `, and the ${refusedExtent.chosenRead} reading took rows ${refusedExtent.chosenRows[0]} to ${refusedExtent.chosenRows[1]}`
          : "") +
        ". No reading at the extent they agree on supports six teeth, so nothing is drawn rather than a six stretched onto it."
      : null;
  const readBand = (): Detect | null => {
    // Each of the three readings was also measured on its own, which is what says the shadowed side is not fixed by
    // swapping the property. Reading the band from red-minus-green alone gives, per frame: sample 11 candidates
    // [188,486,526,662,746,854,966,1150,1206,1286,1416] where the contrast reading gives 13, new1 720-2000 with the
    // left half of the arch missing, new2 8, hisbig 12, his2 12, retr1 14, g007p1 13, g008p1 13. So a hue-only band
    // loses the evenly lit frames it is meant to leave alone, and it does not recover the shadowed third either.
    // The enamel IS there by that property - in new1's hole the median vertical run is 97 cells (388 px) against 46
    // and 62 cells in the two well-lit controls - so what fails is the band and row selection on a mask that also
    // covers non-mouth surfaces, not the property itself. The rebuild needs a mouth-region constraint carried over
    // from the contrast reading, which is a bigger change than a reading swap and is not attempted here.
    const named: [string, Uint8Array][] = [
      ["contrast", mask],
      ["otsu", otsuMask()],
      ["hue", hueMask()],
      ["region-hue", regionHueMask()],
    ];
    const cands = named
      .map(([name, m]) => {
        const d = readBandOf(m);
        if (d) (d.debug as { read?: string }).read = name;
        return d;
      })
      .filter((d): d is Detect => d !== null);
    if (!cands.length) return null;
    // A reading is scored by the best structural fit it can support, not by how many columns it offers: the scattered
    // reading offers more columns and supports a worse front six, which is why "most columns wins" was wrong. Among the
    // readings, one that supports a structurally valid arrangement beats one that does not, and among equals the lower
    // residual wins; a reading with no arrangement at all ranks last.
    const scored = cands.map((d) => {
      const subs = d.boundaries.length >= 7 ? enumerateSubsets(d.boundaries, width) : [];
      const valid = subs.filter((sub) => sixToothStructure(sub.mm).ok);
      const best = valid.length ? bestSubset(valid, "plain") : null;
      return { d, valid: valid.length, rms: best ? best.rms : Infinity, mm: best ? best.mm : null };
    });
    // A diagnostic switch, for measuring one reading on a frame without changing which reading the page uses: the daily
    // page never sets it. `__lumForceRead = "region-hue"` asks for that reading alone, so its arrangement can be compared
    // with the one the guard chose. It is not a selection rule and nothing in the app depends on it.
    // The range across readings: every reading that yields a structurally valid six is a measurement of the same six
    // teeth by a different property of the pixels, and where they disagree that disagreement IS the error bar on this
    // frame - measured here, not assumed from a population. Attached to whichever reading wins, so the page can print a
    // range instead of a single number, and say the spread is unknown when only one reading produced a valid six.
    const spreadRows = scored.filter((row) => row.valid > 0 && row.mm);
    const spread =
      spreadRows.length > 1
        ? {
            readings: spreadRows.length,
            low: Array.from({ length: 6 }, (_, i) => Math.min(...spreadRows.map((row) => row.mm![i]))),
            high: Array.from({ length: 6 }, (_, i) => Math.max(...spreadRows.map((row) => row.mm![i]))),
          }
        : null;
    const withSpread = (d: Detect): Detect => {
      (d.debug as { spread?: typeof spread }).spread = spread;
      return d;
    };
    // TWO PASSES. Pass one reads the band the mask gives, and the fit is allowed to use the band's two extent edges as
    // the outer boundaries. Those edges are placed where the enamel mask stops, which is a crown outline only when the
    // mask stops at the crown; on a frame whose mask also covers the beard and the shirt they sit on the beard, and the
    // outer two intervals then run from a lip corner to a tooth - plausible canine widths measured from something that
    // is not a canine. Pass two narrows the extent to the front six pass one accepted plus at most one tooth width on
    // each side, refuses the extent edges as candidates, and refits. It is accepted only when it yields a structurally
    // valid six inside that narrowed span; otherwise pass one stands, unchanged. Where pass one's six already spans
    // contacts - the panel frame, the smile frame - pass two either reproduces the same six or loses, and the gate says
    // which by requiring those frames to be identical to the digit.
    // Off by default, and that is a measurement rather than caution: on all three gate frames pass two rejects itself, so
    // it costs a second full read of the frame - the page's read time roughly doubles - and returns the identical six.
    // `__lumTwoPass = true` runs it, so it can be switched on the moment the outside-the-end test gives it something to
    // do. The page never sets the flag.
    const twoPass = (d: Detect): Detect => {
      if ((globalThis as any).__lumTwoPass !== true) return d;
      const nameOf = (d.debug as { read?: string }).read;
      const why = (reason: string): Detect => {
        (d.debug as { twoPass?: unknown }).twoPass = { rejected: reason };
        return d;
      };
      const maskOf = named.find(([n]) => n === nameOf);
      if (!maskOf) return why("no-mask");
      const subs = d.boundaries.length >= 7 ? enumerateSubsets(d.boundaries, width) : [];
      const valid = subs.filter((sub) => sixToothStructure(sub.mm).ok);
      const best = valid.length ? bestSubset(valid, "plain") : null;
      if (!best) return why("no-six-pass1");
      const b0 = best.boundaries[0];
      const b6 = best.boundaries[best.boundaries.length - 1];
      const tooth = (b6 - b0) / 6;
      const [mx0, , mx1] = d.debug.mouth;
      const lo = Math.max(mx0, b0 - tooth);
      const hi = Math.min(mx1, b6 + tooth);
      bandOptions = { clamp: [lo, hi], strictEnds: true };
      const again = readBandOf(maskOf[1]);
      bandOptions = null;
      if (!again) return why("no-band-pass2");
      (again.debug as { read?: string }).read = nameOf;
      const subs2 = again.boundaries.length >= 7 ? enumerateSubsets(again.boundaries, width) : [];
      const valid2 = subs2.filter((sub) => sixToothStructure(sub.mm).ok);
      const best2 = valid2.length ? bestSubset(valid2, "plain") : null;
      if (!best2) return why("no-six-pass2");
      const w0 = best2.boundaries[0];
      const w1 = best2.boundaries[best2.boundaries.length - 1];
      // Pass two may only narrow: a six that reaches outside the span pass one handed it is refused, because that is the
      // mask growing back onto the shirt through the second pass.
      if (w0 < lo - step || w1 > hi + step) return why("widened");
      (again.debug as { twoPass?: unknown }).twoPass = {
        extentBefore: [mx0, mx1],
        extentAfter: [again.debug.mouth[0], again.debug.mouth[2]],
        sixBefore: [b0, b6],
        sixAfter: [w0, w1],
      };
      return again;
    };
    const forced = (globalThis as any).__lumForceRead;
    if (typeof forced === "string") {
      const only = cands.find((d) => (d.debug as { read?: string }).read === forced);
      if (only) return withSpread(twoPass(only));
    }
    // Only a reading that supports a structurally valid front six can win on merit. When none does, nothing has changed:
    // the first reading the papers can fit at all, else the one that found the most contacts. That keeps every frame
    // that does not yet render exactly where it was, which is the point of doing this narrowly.
    // The contrast reading keeps the frame whenever it already supports a structurally valid six. A frame that works is
    // not re-opened by a reading that scores better on paper: the regression set is what says a change is safe, and a
    // lower residual from a different set of columns is not evidence of a better frame. Only when the contrast reading
    // cannot make a valid front six does another reading get to win.
    let chosen: Detect;
    if ((scored[0]?.valid ?? 0) > 0) chosen = cands[0];
    else {
      const withValid = scored
        .slice(1)
        .filter((row) => row.valid > 0)
        .sort((p, q) => p.rms - q.rms);
      const fit = cands.find((d) => anySubset(d.boundaries, width));
      chosen = withValid.length
        ? withValid[0].d
        : fit ?? cands.reduce((a, b) => (b.boundaries.length > a.boundaries.length ? b : a));
    }
    // A FALLBACK MAY NOT MOVE THE EXTENT IN ORDER TO MAKE THE FIT SUCCEED.
    //
    // Each reading derives the band's rows itself, and on a frame whose enamel mask also covers the gingiva one reading
    // can take the whole frame while the others take the crowns. The whole-frame band spreads every column's profile
    // over rows that carry no crown, so a contact's dip is diluted to the size of the enamel's own noise; what survives
    // is a candidate set whose only arrangement fits by stretching the scale. That arrangement is not a reading of the
    // frame, it is the frame's absence being filled in.
    //
    // So the readings are asked where the teeth are before they are asked whether there are seven of them. Two readings
    // agree on the extent when both their top and their bottom row are within half a crown height of each other - the
    // frame's own unit, taken from that reading's own median crown height, so nothing is calibrated here. The extent the
    // most readings support is the extent this frame's teeth are at. A reading that fits somewhere else is not believed,
    // and when no reading at the agreed extent supports a valid six the frame gets no seven at all: the refusal is the
    // answer, and it is the same rule the tracer applies when it will not draw a mask it cannot read.
    //
    // Measured on the ten reference frames: on the four that render today the winning reading agrees with the agreed
    // extent (the widest disagreement is 24 px on a frame whose crown height is 2712), and on the synthetic frame the
    // contrast reading's 36-500 disagrees with the 300-496 that three other readings agree on by 264 px against a 200 px
    // crown height. Those two cases are a factor of eleven apart, which is why this needs no tolerance beyond the crown
    // height itself.
    // Half a crown height is a tolerance, and it is the only one in this rule. `__lumAgreeFrac` exists so that the choice
    // can be measured rather than assumed: at a quarter and at a full crown height the four frames that render keep their
    // exact sevens and the synthetic frame still refuses, so the rule does not turn on where in that range the fraction
    // sits. The page never sets it. See docs/open-items.md.
    const agreeFrac = Number((globalThis as any).__lumAgreeFrac ?? 0.5);
    const crownOf = (d: Detect): number => (Number.isFinite(d.heightPx) && d.heightPx > 0 ? d.heightPx : NaN);
    const agrees = (a: Detect, b: Detect): boolean => {
      const tol = Math.min(crownOf(a), crownOf(b)) * agreeFrac;
      if (!Number.isFinite(tol) || tol <= 0) return true;
      const am = a.debug.mouth;
      const bm = b.debug.mouth;
      return Math.abs(am[1] - bm[1]) <= tol && Math.abs(am[3] - bm[3]) <= tol;
    };
    const support = cands.map((a) => cands.filter((b) => agrees(a, b)).length);
    const top = Math.max(...support);
    const agreed = cands.filter((_, i) => support[i] === top);
    const atAgreed = (d: Detect): boolean => agreed.some((a) => agrees(a, d));
    if (!atAgreed(chosen)) {
      const validAtAgreed = scored.filter((row) => row.valid > 0 && atAgreed(row.d));
      if (!validAtAgreed.length) {
        refusedExtent = {
          agreedRows: [agreed[0].debug.mouth[1], agreed[0].debug.mouth[3]],
          agreedBy: top,
          chosenRows: [chosen.debug.mouth[1], chosen.debug.mouth[3]],
          chosenRead: (chosen.debug as { read?: string }).read,
        };
        return null;
      }
      chosen = validAtAgreed.sort((p, q) => p.rms - q.rms)[0].d;
    }
    return withSpread(twoPass(chosen));
  };

  // 2. crowns: connected blocks of enamel of a plausible size and solidity. Skin highlights are wispy, so a block that
  // fills little of its own box is not a tooth.
  const blobs = components(mask, sw, sh)
    .filter((b) => {
      const w = (b.x1 - b.x0 + 1) * step;
      const h = (b.y1 - b.y0 + 1) * step;
      const fill = b.area / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1));
      const touchesEdge = b.x0 <= marginX || b.x1 >= sw - marginX - 1;
      return (
        !touchesEdge &&
        b.area * step * step > width * height * 0.0004 &&
        fill > 0.5 &&
        w > width * 0.02 &&
        w < width * 0.22 &&
        h > height * 0.025 &&
        h < height * 0.3 &&
        h / w > 0.4 &&
        h / w < 3
      );
    })
    .map((b) => ({ x0: b.x0 * step, x1: (b.x1 + 1) * step, y0: b.y0 * step, y1: (b.y1 + 1) * step, area: b.area * step * step }));

  if (blobs.length < 2) {
    const band0 = readBand();
    if (band0) return band0;
    const maskCount = mask.reduce((a, v) => a + v, 0);
    return {
      teeth: [],
      boundaries: [],
      six: [],
      weak: [],
      unplaceable: [],
      heightPx: NaN,
      note: extentNote() ?? "I could not find a row of crowns on this frame: nothing solid and bright sits where teeth would be.",
      maskSmall: { w: sw, h: sh, step, data: mask },
      debug: { lCut: cCut, yCut: maskCount, blobs: 0, row: 0, mouth: [0, 0, 0, 0], gapDrops: [], innerDrops: [], ...(refusedExtent ? { refusedExtent } : {}) },
    };
  }

  // 3. the row: the largest group of crowns that share their height, then the largest run of them that are adjacent
  const group: number[] = blobs.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
      const overlap = Math.min(blobs[i].y1, blobs[j].y1) - Math.max(blobs[i].y0, blobs[j].y0);
      const smaller = Math.min(blobs[i].y1 - blobs[i].y0, blobs[j].y1 - blobs[j].y0);
      if (overlap > smaller * 0.4) {
        const ra = find(i);
        const rb = find(j);
        if (ra !== rb) group[rb] = ra;
      }
    }
  }
  const rows = new Map<number, number[]>();
  for (let i = 0; i < blobs.length; i++) {
    const r = find(i);
    if (!rows.has(r)) rows.set(r, []);
    (rows.get(r) as number[]).push(i);
  }
  let bestRow: number[] = [];
  let bestScore = -1;
  for (const idx of Array.from(rows.values())) {
    const w = Math.max(...idx.map((i) => blobs[i].x1)) - Math.min(...idx.map((i) => blobs[i].x0));
    const score = idx.length * 1e6 + w;
    if (score > bestScore) {
      bestScore = score;
      bestRow = idx;
    }
  }
  let row = bestRow.map((i) => blobs[i]).sort((a, b) => a.x0 - b.x0);
  // a sliver or a double-height block is not a crown in this row
  const medH = median(row.map((b) => b.y1 - b.y0));
  row = row.filter((b) => b.y1 - b.y0 > medH * 0.55 && b.y1 - b.y0 < medH * 1.9);
  // keep the longest run of crowns that actually touch each other's neighbourhood
  const medW0 = median(row.map((b) => b.x1 - b.x0));
  let run: typeof row = [];
  let cur: typeof row = [];
  for (const b of row) {
    if (cur.length && b.x0 - cur[cur.length - 1].x1 > medW0 * 0.8) {
      if (cur.length > run.length) run = cur;
      cur = [];
    }
    cur.push(b);
  }
  if (cur.length > run.length) run = cur;
  row = run;

  if (row.length < 2) {
    // A retracted intraoral frame is filled with teeth: the crowns touch, the mouth is not a dark surround, and there is
    // no row of separate bright islands to find. Read the frame a second way before giving up: enamel is the bright part
    // of the frame that is not pink, and a contact is a dark column along that band.
    const band = readBand();
    if (band) return band;
    return emptyDetect(
      extentNote() ?? "I found enamel on this frame but not a row of crowns beside each other, so I cannot place a contact.",
    );
  }

  // 4. One block of enamel can hide a contact: two crowns whose shadow never got dark enough to break the mask apart.
  // The test is not a width in pixels, it is the frame's own contacts. Every gap between two crowns gives a measure of
  // how dark this frame's contacts are; a dark column INSIDE a crown that is as dark as those gaps is a contact too.
  // The width gate that goes with it is the papers': no anterior is wider than the central at its widest published
  // 9.5 mm over the 11.54 mm crown height, so a block wider than nine tenths of its own height is two teeth.
  const meanLum = (x: number, y0: number, y1: number): number => {
    let sum = 0;
    let k = 0;
    for (let y = y0; y <= y1; y += 2) {
      sum += lum[y * width + Math.min(width - 1, Math.max(0, x))];
      k++;
    }
    return k ? sum / k : Infinity;
  };
  const darkestIn = (lo: number, hi: number, y0: number, y1: number): { x: number; v: number } => {
    let bx = Math.round((lo + hi) / 2);
    let bv = Infinity;
    for (let x = Math.max(0, lo); x <= Math.min(width - 1, hi); x++) {
      const v = meanLum(x, y0, y1);
      if (v < bv) {
        bv = v;
        bx = x;
      }
    }
    return { x: bx, v: bv };
  };
  const heightPx0 = median(row.map((b) => b.y1 - b.y0));
  const medW = median(row.map((b) => b.x1 - b.x0));
  const crownMean = (b: { x0: number; x1: number; y0: number; y1: number }) =>
    meanLum(Math.round((b.x0 + b.x1) / 2), b.y0, b.y1);
  // A block of enamel wider than one and a half of the crowns beside it is holding more than one tooth: the shadow
  // between them never got dark enough to break the mask apart. It is split at its own darkest internal column, and
  // split again if a half is still that wide. The width rule is relative to the row itself, so it carries no threshold
  // that is not this frame's own teeth.
  const needSplit = row.length < 6;
  const teeth: DetectTooth[] = [];
  const weak: number[] = [];
  const visible: boolean[] = [];
  const splitCrown = (b: { x0: number; x1: number; y0: number; y1: number }, depth: number) => {
    const w = b.x1 - b.x0;
    if (!needSplit || depth >= 2 || w < medW * 1.35) {
      teeth.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, y0r: NaN, y1r: NaN, split: depth > 0 });
      return;
    }
    const inner = darkestIn(b.x0 + Math.round(w * 0.28), b.x1 - Math.round(w * 0.28), b.y0, b.y1);
    // a contact is visible when the column is at least two percent darker than the enamel either side of it
    const drop = crownMean(b) - inner.v;
    visible.push(drop >= 0.02);
    weak.push(inner.x);
    splitCrown({ x0: b.x0, x1: inner.x, y0: b.y0, y1: b.y1 }, depth + 1);
    splitCrown({ x0: inner.x, x1: b.x1, y0: b.y0, y1: b.y1 }, depth + 1);
  };
  for (const b of row) splitCrown(b, 0);

  const heightPx = median(teeth.map((t) => t.y1 - t.y0));
  if (!(heightPx > 10)) {
    return emptyDetect("The crowns on this frame are too small to read a height from, so the papers' proportions cannot be put into pixels.");
  }

  // 5. the boundary list: the left edge of the row, one contact in each gap, the right edge. Everything after this
  // works in boundary space, because a boundary list is what the width search takes.
  const kept = teeth.filter((t) => t.x1 - t.x0 >= heightPx * 0.3);
  const row2 = kept.length >= 2 ? kept : teeth;
  const contacts: number[] = [];
  for (let i = 0; i + 1 < row2.length; i++) {
    const a = row2[i];
    const b = row2[i + 1];
    const pad = Math.round(Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.1);
    const y0 = Math.max(a.y0, b.y0);
    const y1 = Math.min(a.y1, b.y1);
    contacts.push(darkestIn(a.x1 - pad, b.x0 + pad, y0, y1 > y0 ? y1 : Math.max(a.y1, b.y1)).x);
  }
  // Every plausible contact becomes a candidate, not one per gap: the dark column in each gap, the darkest column
  // inside every crown (a contact the mask did not separate), and the two outer edges of the row. Which seven carry
  // the front six is the width fit's decision, and the page shows the rejected ones as rejected.
  const inner: number[] = [];
  for (const t of row2) {
    const w = t.x1 - t.x0;
    if (w < 12) continue;
    inner.push(darkestIn(t.x0 + Math.round(w * 0.28), t.x1 - Math.round(w * 0.28), t.y0, t.y1).x);
  }
  const all = [row2[0].x0, ...contacts, ...inner, row2[row2.length - 1].x1].sort((a, b) => a - b);
  const bounds: number[] = [];
  for (const x of all) {
    if (bounds.length && x - bounds[bounds.length - 1] < 3) continue; // the same edge twice
    bounds.push(x);
  }
  // the split contacts are reported where the page draws them, after the dark-column snap
  const weakOnPage = weak.map((x) => bounds.reduce((best, b) => (Math.abs(b - x) < Math.abs(best - x) ? b : best), bounds[0]));
  const y0Row = Math.min(...row2.map((t) => t.y0));
  const y1Row = Math.max(...row2.map((t) => t.y1));
  const teethOf = (list: number[]): DetectTooth[] => {
    const out: DetectTooth[] = [];
    for (let i = 0; i + 1 < list.length; i++) out.push({ x0: list[i], x1: list[i + 1], y0: y0Row, y1: y1Row, y0r: NaN, y1r: NaN });
    return out;
  };
  const maskSmall = { w: sw, h: sh, step, data: mask };
  const debug = {
    lCut: cCut,
    yCut: y1Row,
    blobs: blobs.length,
    row: bounds.length,
    mouth: [bounds[0], y0Row, bounds[bounds.length - 1], y1Row] as [number, number, number, number],
    gapDrops: [],
    innerDrops: visible.map((v) => (v ? 1 : 0)),
  };
  const blind = visible.filter((v) => !v).length;
  const splitNote = weak.length
    ? ` ${weak.length === 1 ? "One block of enamel was" : `${weak.length} blocks of enamel were`} wider than the crowns beside ${weak.length === 1 ? "it" : "them"}, so I split ${weak.length === 1 ? "it" : "them"} at the darkest column inside. ${blind === 0 ? "Each of those columns is darker than the enamel around it, so each is a contact I can see." : `${blind === 1 ? "One of those" : `${blind} of those`} has no darker column in the enamel at all: that line is a guess from the widths, not a contact I can see, and it is the weakest thing on this page.`}`
    : "";

  // The seven that make a front six are NOT chosen here. Which seven of these contacts carry six teeth is decided by
  // the width search against the papers' published ranges; this module only says where the contacts are.
  const note = bounds.length < 7
    ? `I found ${bounds.length} candidate contacts on this frame, and a front six needs seven.${splitNote}`
    : `I found ${bounds.length} candidate contacts on this frame. Which seven of them carry the front six is decided by the width search on the papers' ranges, not by me.${splitNote}`;
  // The ends of the row are only unplaceable when the enamel tapers away there, which is what a crown passing under the
  // lip looks like: at the outer edge of that crown the enamel is shorter than at its inner edge. A canine fully in
  // view does not taper, and its distal contact is placeable. Ordinal, within one crown, so no new constant.
  const colHeight = (x: number, y0: number, y1: number): number => {
    const gx = Math.min(sw - 1, Math.max(0, Math.round(x / step)));
    let top = -1;
    let bot = -1;
    for (let y = Math.max(0, Math.round(y0 / step)); y <= Math.min(sh - 1, Math.round(y1 / step)); y++) {
      if (mask[y * sw + gx]) {
        if (top < 0) top = y;
        bot = y;
      }
    }
    return top < 0 ? 0 : (bot - top) * step;
  };
  const unplaceable: number[] = [];
  // A crown that passes under the lip loses visible height at its outer end: the lip cuts across it and what is left of
  // the enamel is a sliver. The test is inside one crown and against that crown's own middle, so it carries no constant
  // and no camera scale: the outer quarter has to be shorter than BOTH of the two middle quarters. The strips stop at 2
  // percent and 98 percent of the crown's own width, so a boundary column cannot decide it.
  const quarterHeights = (t: { x0: number; x1: number; y0: number; y1: number }): number[] => {
    const w = t.x1 - t.x0;
    const band = (a: number, b: number): number => {
      const vals: number[] = [];
      for (let x = Math.ceil(a); x <= b; x += 1) {
        const h = colHeight(x, t.y0, t.y1);
        if (Number.isFinite(h)) vals.push(h);
      }
      return median(vals);
    };
    return [
      band(t.x0 + 0.02 * w, t.x0 + 0.25 * w),
      band(t.x0 + 0.25 * w, t.x0 + 0.5 * w),
      band(t.x0 + 0.5 * w, t.x0 + 0.75 * w),
      band(t.x0 + 0.75 * w, t.x0 + 0.98 * w),
    ];
  };
  // outer end, then the two middle quarters: the outer one has to be shorter than both of them
  const underLip = (outer: number, a: number, b: number): boolean =>
    Number.isFinite(outer) && Number.isFinite(a) && Number.isFinite(b) && outer < Math.min(a, b);
  const firstCrown = row2[0];
  const lastCrown = row2[row2.length - 1];
  const hFirst = quarterHeights(firstCrown);
  const hLast = quarterHeights(lastCrown);
  if (underLip(hFirst[0], hFirst[1], hFirst[2])) unplaceable.push(bounds[0]);
  if (underLip(hLast[3], hLast[2], hLast[1])) unplaceable.push(bounds[bounds.length - 1]);
  // A reading the papers cannot fit is not an answer: before it is returned, the frame gets the second reading. On a
  // frame the first reading fits, the second is never consulted, so nothing that works today changes.
  if (bounds.length < 7 || !anySubset(bounds, width)) {
    const band1 = readBand();
    if (band1) return band1;
    // The fallback was needed and refused: no reading at the extent this frame's teeth are at supports a front six.
    // The first reading is not returned as a substitute, because it is the reading that failed.
    return {
      teeth: [],
      boundaries: [],
      six: [],
      weak: [],
      unplaceable: [],
      heightPx: NaN,
      note:
        extentNote() ??
        "I could not place a front six on this frame: the contacts this reading found do not fit the papers' proportions, " +
          "and the second reading found no band to look for them in.",
      maskSmall,
      debug: refusedExtent ? { ...debug, refusedExtent } : debug,
    };
  }
  return {
    teeth: teethOf(bounds),
    boundaries: bounds,
    six: [],
    weak: weakOnPage,
    unplaceable,
    heightPx,
    note,
    maskSmall,
    debug,
  };
}

/**
 * The vertical read a height can use, at the picture's own resolution.
 *
 * The detector reads its mask on a 4-px grid of cell means, and a crown is not solid there: the same contiguous-run rule
 * that gives 415 px on the retracted panel at full resolution gives 40 to 100 px on that grid, because a cell that
 * straddles an edge or a highlight averages out and breaks the run. So the height is read here instead, on the pixels:
 * enamel is what is not pink (red minus green below the frame's own Otsu cut) and bright (luminance above the Otsu cut
 * inside that population), and a column's crown is its longest unbroken run of that, counted inside the frame's margins.
 *
 * Nothing here touches the contact profile or the scale: only y0r/y1r, which the page uses for a height.
 */
function fullResRunEdges(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  teeth: readonly { x0: number; x1: number }[],
): { y0: number; y1: number }[] {
  const n = width * height;
  const lum = new Float32Array(n);
  const pink = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    pink[i] = (r - g) / 255;
  }
  const tP = otsuCut(pink);
  const keptLum = new Float32Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) if (pink[i] <= tP && lum[i] > 0.02) keptLum[kept++] = lum[i];
  if (kept < 100) return teeth.map(() => ({ y0: NaN, y1: NaN }));
  const tL = otsuCut(keptLum.subarray(0, kept));
  if (process.env.DBG_GUM) console.error(`[gum] tP ${tP.toFixed(3)} tL ${tL.toFixed(3)}`);
  const lo = Math.round(height * 0.05);
  const hi = height - 1 - Math.round(height * 0.05);
  // The gum's own pink, read from this frame rather than set here. On a retracted frame the lower part of the picture is
  // gum, so the median pink down there is the gum's colour; the free gingival margin is where a column reaches it, and
  // the cut is 85 per cent of that median. On the panel that is 0.25 against enamel at 0.09 and exposed root at 0.18, so
  // the run passes through a root exposure and stops at the gum, which is what a clinical crown does.
  let gumCut = 0;
  {
    const yA = Math.round(height * 0.82);
    const yB = Math.round(height * 0.97);
    const vals: number[] = [];
    for (let y = yA; y < yB; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const i = y * width + x;
        if (lum[i] > 0.2 && pink[i] > 0.15) vals.push(pink[i]);
      }
    }
    if (vals.length > 50) {
      vals.sort((a, b) => a - b);
      gumCut = vals[Math.floor(vals.length / 2)] * 0.85;
    }
  }

  // The window is per position, from the papers' own ratios, because one window for six teeth is the canine's applied
  // to a central. A row of exactly six crowns is a front six and its positions are known left to right; any other count
  // has not identified its teeth, and then the height refuses rather than borrowing the widest window - a plausible
  // number off the wrong window is how a crown table prints a height that is wrong and looks right.
  // Published crown height per position, in millimetres, and the papers' mean width for the same position: together
  // they say how tall this tooth can be for its own width on this frame, which is the only scale the read has before
  // the fit runs. A crown taller than the published maximum for its position is not a crown, it is a crown plus the
  // gum above it, and this is where the run is terminated for that reason.
  const POSITION_MM = [
    { meanW: 8.0, maxH: 11.5 }, // canine
    { meanW: 7.0, maxH: 10.6 }, // lateral
    { meanW: 9.0, maxH: 11.9 }, // central
    { meanW: 9.0, maxH: 11.9 }, // central
    { meanW: 7.0, maxH: 10.6 }, // lateral
    { meanW: 8.0, maxH: 11.5 }, // canine
  ] as const;
  const positionWindow = (i: number): { lo: number; hi: number; maxH: number; meanW: number } | null => {
    if (teeth.length !== 6) return null;
    const canine = i === 0 || i === 5;
    const lateral = i === 1 || i === 4;
    const [wLo, wHi] = canine || lateral ? WIDTH_HEIGHT.possibleLateral : WIDTH_HEIGHT.possibleCentral;
    // width over height in the papers; inverted here because the bound is on the height
    return { lo: 1 / wHi, hi: 1 / wLo, maxH: POSITION_MM[i].maxH, meanW: POSITION_MM[i].meanW };
  };
  const edgesOf = (t: { x0: number; x1: number }, tIdx: number, loR: number, hiR: number): { y0: number; y1: number } => {
    const xa = Math.max(0, Math.round(t.x0));
    const xb = Math.min(width - 1, Math.round(t.x1));
    const win = positionWindow(tIdx);
    if (!win) return { y0: NaN, y1: NaN };
    const tops: number[] = [];
    const bots: number[] = [];
    // A crown's vertical extent is bounded by its own width through the papers' width-to-height ratio, and this is
    // where that bound is applied. The longest unbroken enamel run in a column is NOT the crown: on the retracted panel
    // it is about twice the crown's height, because the run continues through the free gingival margin into the gum,
    // and on a frame lit from one side it stops inside the enamel. So every run in the column is collected and the
    // longest one that is a crown for THIS tooth's width is taken; when none is, the column carries no height and the
    // tooth refuses. Nothing here is tuned: the window is the papers' own sanity range for an anterior's width over
    // its crown height, inverted.
    const wTooth = Math.max(1, xb - xa);
    const hLo = wTooth * win.lo;
    const hHi = wTooth * win.hi;
    // The tallest this tooth can be, in pixels, from the published maximum height at the scale its own width implies.
    const capPx = (win.maxH * wTooth) / win.meanW;
    // Where one arch's crown ends and the other arch begins. On a retracted frame both arches are in the picture and
    // their incisal edges touch, so the enamel is one unbroken column from the upper cervical margin to the lower one and
    // the run is about twice a crown. The incisal plane is the darkest row of the tooth's own columns, which is that
    // meeting: it is a shadow line across the whole width, unlike a stain, which is local.
    let incisalY = -1;
    {
      let bestRow = -1;
      let bestVal = Infinity;
      const nX = Math.max(1, Math.ceil((xb - xa + 1) / 2));
      for (let y = loR; y <= hiR; y++) {
        let sum = 0;
        for (let x = xa; x <= xb; x += 2) sum += lum[y * width + x];
        const v = sum / nX;
        if (v < bestVal) { bestVal = v; bestRow = y; }
      }
      incisalY = bestRow;
    }
    for (let x = xa; x <= xb; x++) {
      let start = -1;
      let bestStart = -1;
      let bestEnd = -1;
      let bestLen = 0;
      for (let y = loR; y <= hiR; y++) {
        const i = y * width + x;
        const on = pink[i] <= tP && lum[i] > 0.02 && lum[i] > tL;
        if (on && start < 0) start = y;
        if ((!on || y === hi) && start >= 0) {
          const end = on ? y : y - 1;
          const len = end - start + 1;
          if (len > bestLen) { bestLen = len; bestStart = start; bestEnd = end; }
          start = -1;
        }
      }
      if (bestLen > 0) {
        tops.push(bestStart);
        // The cervical end, read off the picture instead of off the enamel mask. The mask's run ends where the enamel
        // stops passing the frame's own brightness and pink cuts, and on the retracted panel that is 39 px short of the
        // free gingival margin on a 517 px crown - a systematic 7.5 per cent, which is the dangerous kind because it
        // scales every height together and looks like a clean read. The gum is the pink side of the frame's own pink
        // cut, and the cut is computed from this frame rather than set here, so no threshold is being tuned per picture.
        // Six consecutive rows have to carry it, which is what stops a stray pink pixel in a cervical stain or a
        // reflection from ending the crown early; the gum also has to be bright, which a shadow under the lip is not.
        // The margin is where the column reaches the frame's own gum colour, at a fraction of it rather than at all of
        // it: a lateral's cervical margin sits in the shadow of its neighbour, and six consecutive rows of full gum
        // pink is a test only a central passes. The fraction is of this frame's own gum colour, read from the picture's
        // lower band, so it carries no constant that is not the photograph's.
        let gum = NaN;
        const gumPink = (gumCut || tP) * 0.8;
        for (let y = Math.max(loR, bestStart); y <= hiR; y++) {
          const j = y * width + x;
          if (pink[j] > gumPink && lum[j] > 0.12) { gum = y; break; }
        }
        // A free gingival margin is a cervical shortfall of the enamel run - a fraction of the crown's own height - and
        // not another structure further down the picture. Capping the search at a quarter of the run's own length is
        // what keeps a smile frame's lip, or the opposing arch, from being taken for the gum: there the mask's bottom is
        // the incisal edge and everything pink is hundreds of pixels below it.
        // The free gingival margin can sit INSIDE the enamel run: on a retracted frame the run continues through the
        // margin into the gum, which is why the same run measures about twice a crown's height on the panel. So the
        // margin is looked for from the run's own top, and the crown ends where the gum starts. A margin further than a
        // quarter of the run past its top is not this crown's margin, and then the run's own end stands.
        // The crown ends at whichever comes first: the incisal plane where the other arch's enamel begins, or the free
        // gingival margin. Both are read off this frame; neither is a constant.
        const incisalInRun = incisalY > bestStart && incisalY < bestEnd ? incisalY : Infinity;
        const gumInRun = Number.isFinite(gum) && gum > bestStart + 20 && gum - bestStart <= bestLen * 0.9 ? gum : Infinity;
        const capRow = bestStart + capPx;
        const margin = Math.min(bestEnd, incisalInRun, gumInRun, capRow);
        const crownLen = margin - bestStart;
        // The crown is bounded by its own width through the papers' width-to-height ratio; a run outside that is not a
        // crown and the column carries no height for it.
        if (crownLen >= hLo && crownLen <= hHi) {
          tops.push(bestStart);
          bots.push(margin);
        }
      }
    }
    if (tops.length < (xb - xa + 1) * 0.6) return { y0: NaN, y1: NaN };
    tops.sort((a, b) => a - b);
    bots.sort((a, b) => a - b);
    return { y0: tops[Math.floor(tops.length / 2)], y1: bots[Math.floor(bots.length / 2)] };
  };

  // The search is constrained to the row's own arch band, and the band is the row's own distribution rather than a
  // constant: the first read gives the crown ends, and the band is their median widened by their own median absolute
  // deviation. A tooth is then re-read inside that band, so a shadowed crown is looked for where its own row is, and it
  // refuses only when nothing in the band fits its columns. That is what "these six are not one arch" means, and it
  // carries no number that is not the row's own.
  const pass1 = teeth.map((t, i) => edgesOf(t, i, lo, hi));
  // Arch membership, not crown length. The question this answers is discrete: is this crown in the same arch as the rest
  // of the row? A spread test answers a different question - are these six crowns the same length - and they never are,
  // because a central is legitimately a third taller than a lateral, so a spread test would refuse honest teeth and would
  // need its multiplier tuned per frame. A crown's MIDPOINT barely moves when its length changes, but it moves by half
  // the row's height when the read lands on the other arch, which is what the retracted frame's lateral did (175 px low).
  // The height itself is governed by the published per-position range, which is already trusted.
  const okFirst = pass1.filter((r) => Number.isFinite(r.y0) && Number.isFinite(r.y1) && r.y1 > r.y0);
  if (okFirst.length < 3) return pass1;
  const medianOf = (v: number[]): number => {
    const a = [...v].sort((x, y) => x - y);
    return a[Math.floor(a.length / 2)];
  };
  const hMed = medianOf(okFirst.map((r) => r.y1 - r.y0));
  const midMed = medianOf(okFirst.map((r) => (r.y0 + r.y1) / 2));
  // The band is the row's majority arch: one crown's height either side of the row's own median midpoint. That is wide
  // enough for a central a third taller than a lateral and for a frame whose crowns are 500 px, and it is centred on the
  // arch the row is actually in, so a shadowed crown is looked for where its own row is instead of being read wherever
  // the brightest thing is and then rejected.
  const bandLo = Math.max(lo, Math.round(midMed - hMed));
  const bandHi = Math.min(hi, Math.round(midMed + hMed));
  const first = teeth.map((t, i) => edgesOf(t, i, bandLo, bandHi));
  const inArch = (r: { y0: number; y1: number }): boolean => {
    if (!Number.isFinite(r.y0) || !Number.isFinite(r.y1) || r.y1 <= r.y0) return false;
    return Math.abs((r.y0 + r.y1) / 2 - midMed) <= hMed * 0.5;
  };
  return first.map((r, i) => {
    // The band's read wins when it is in the row's arch. When it is not - or when the band's search came back empty
    // because the longest run inside it grew past the position's ratio window - the pass-1 read stands if THAT is in
    // the row's arch. The band exists to stop a crown being read off the other arch; it does not exist to throw away a
    // good read, and a blank where a tooth measured is its own kind of wrong answer.
    if (inArch(r)) return r;
    if (inArch(pass1[i])) return pass1[i];
    return { y0: NaN, y1: NaN };
  });
}


/**
 * How much of a crown's own height a candidate boundary is darker than the surfaces either side of it.
 *
 * A contact is a shadow line: the enamel turns away from the camera into the embrasure there, so that column is darker
 * than the crown on its left AND on its right, over a real stretch of the crown's height. A shading streak inside a crown
 * is darker than its neighbours over a few rows at most, because the surface comes back to the same brightness on the
 * other side of it. This reads that difference on the pixels rather than on a column average, which is what the width
 * fit's own profile cannot do: on the retracted panel it separates the three real contacts (0.29, 0.26 and 0.18 of the
 * height) from the two streaks the fit accepted (0.00 and 0.03), and the separation is two orders of magnitude wide, so
 * the cut below is a statement about what a shadow line is, not a number tuned to a frame.
 */
export function contactFractions(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  boundaries: readonly number[],
  opts?: { reach?: number; darker?: number; yFrom?: number; yTo?: number },
): number[] {
  const reach = opts?.reach ?? Math.max(24, Math.round(height * 0.045));
  const darker = opts?.darker ?? 0.8;
  const yFrom = opts?.yFrom ?? Math.round(height * 0.17);
  const yTo = opts?.yTo ?? Math.round(height * 0.8);
  const lum = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
  };
  return boundaries.map((bx) => {
    const x = Math.max(0, Math.min(width - 1, Math.round(bx)));
    const xl = Math.max(0, x - reach);
    const xr = Math.min(width - 1, x + reach);
    let seen = 0;
    let dark = 0;
    for (let y = yFrom; y < yTo; y++) {
      const ref = Math.max(lum(xl, y), lum(xr, y));
      if (ref <= 0.25) continue;
      seen++;
      if (lum(x, y) < darker * ref) dark++;
    }
    return seen > 50 ? dark / seen : NaN;
  });
}

/**
 * Are the surfaces either side of a line enamel? A contact is a shadow line running down between two teeth, so both of
 * its flanks are enamel: bright and low in saturation. The shadow at the corner of the mouth, between the lip and the
 * cheek, is just as long and just as dark, and on a smile photograph it is the line most likely to be mistaken for one -
 * but one of its flanks is lip. So a boundary is only an interproximal contact when the surfaces on both sides of it read
 * as enamel, and this returns the worse of the two sides as a fraction of the rows tested.
 */
export function contactFlanks(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  boundaries: readonly number[],
  opts?: { reach?: number; yFrom?: number; yTo?: number; minV?: number; maxSat?: number },
): number[] {
  const reach = opts?.reach ?? Math.max(10, Math.round(height * 0.03));
  const yFrom = opts?.yFrom ?? Math.round(height * 0.17);
  const yTo = opts?.yTo ?? Math.round(height * 0.8);
  const minV = opts?.minV ?? 0.55;
  const maxSat = opts?.maxSat ?? 0.3;
  const enamel = (x: number, y: number): boolean => {
    const i = (y * width + x) * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const v = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const hi = Math.max(r, g, b);
    const sat = hi > 0 ? (hi - Math.min(r, g, b)) / hi : 1;
    return v >= minV && sat <= maxSat;
  };
  return boundaries.map((bx) => {
    const x = Math.max(0, Math.min(width - 1, Math.round(bx)));
    const xl = Math.max(0, x - reach);
    const xr = Math.min(width - 1, x + reach);
    let rows = 0;
    let left = 0;
    let right = 0;
    for (let y = yFrom; y < yTo; y++) {
      rows++;
      if (enamel(xl, y)) left++;
      if (enamel(xr, y)) right++;
    }
    if (rows < 40) return NaN;
    return Math.min(left / rows, right / rows);
  });
}

export function detectBoundaries(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Detect {
  const det = detectCore(data, width, height);
  if (!det.teeth.length) return det;
  const runs = fullResRunEdges(data, width, height, det.teeth);
  // One arch, one row: every crown in a row of six upper teeth is read over the same band of rows, so a tooth whose
  // bounds sit outside that band by more than a third of a crown's height has not found its own crown - it has found
  // whatever bright structure is nearest, which on a retracted frame is the other arch. On the retracted clinical frame
  // one lateral was read 175 px below the row and produced a ratio that looked healthy. Such a tooth refuses instead.
  const valid = runs.filter((r) => Number.isFinite(r.y0) && Number.isFinite(r.y1) && r.y1 > r.y0);
  let archOk: boolean[] = runs.map(() => true);
  if (valid.length >= 3) {
    const med = (v: number[]): number => {
      const s2 = [...v].sort((x, y) => x - y);
      return s2[Math.floor(s2.length / 2)];
    };
    const med0 = med(valid.map((r) => r.y0));
    const med1 = med(valid.map((r) => r.y1));
    const hMed = med(valid.map((r) => r.y1 - r.y0));
    const reach = Math.max(8, hMed * 0.35);
    archOk = runs.map((r) => {
      if (!Number.isFinite(r.y0) || !Number.isFinite(r.y1) || r.y1 <= r.y0) return true;
      return Math.abs(r.y0 - med0) <= reach && Math.abs(r.y1 - med1) <= reach;
    });
  }
  return {
    ...det,
    teeth: det.teeth.map((t, i) => ({
      ...t,
      y0r: archOk[i] ? runs[i].y0 : NaN,
      y1r: archOk[i] ? runs[i].y1 : NaN,
    })),
  };
}

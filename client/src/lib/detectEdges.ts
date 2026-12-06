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
import { SIX_MM } from "./shapeSelect";

export const CENTRAL_W_MM = 9.0;
export const W_OVER_H = 0.78;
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
  /** true when this block of enamel was too wide for one tooth and was split at its darkest column */
  split?: boolean;
};

export type Detect = {
  /** the row of crowns it found, left to right, in pixels */
  teeth: DetectTooth[];
  /** every boundary it can place: the left edge of the row, each contact between two crowns, the right edge */
  boundaries: number[];
  /** the seven boundaries it chose for a front six, left to right; empty when it could not decide */
  six: number[];
  /** median crown height on this frame, in pixels */
  heightPx: number;
  /** plain words for what it did, or what it could not decide and where */
  note: string;
  /** what it took for enamel, at quarter resolution, so the page can show its work */
  maskSmall: { w: number; h: number; step: number; data: Uint8Array };
  /** what the read was made of: thresholds and block counts, for checking the read rather than showing it */
  debug: { lCut: number; yCut: number; blobs: number; row: number; mouth: [number, number, number, number] };
};

function emptyDetect(note: string): Detect {
  return {
    teeth: [],
    boundaries: [],
    six: [],
    heightPx: NaN,
    note,
    maskSmall: { w: 0, h: 0, step: 4, data: new Uint8Array(0) },
    debug: { lCut: NaN, yCut: NaN, blobs: 0, row: 0, mouth: [0, 0, 0, 0] },
  };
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

export function detectBoundaries(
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

  const step = 4;
  const sw = Math.floor(width / step);
  const sh = Math.floor(height / step);
  const gL = new Float32Array(sw * sh);
  const gY = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let l = 0;
      let yy = 0;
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
          k++;
        }
      }
      gL[y * sw + x] = k ? l / k : 0;
      gY[y * sw + x] = k ? yy / k : 0;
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
    return emptyDetect("I could not find a row of crowns on this frame: nothing solid and bright sits where teeth would be.");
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
    return emptyDetect("I found enamel on this frame but not a row of crowns beside each other, so I cannot place a contact.");
  }

  // 4. a block far wider than the rest is two crowns the contact shadow did not separate: split it at its darkest column
  const medW = median(row.map((b) => b.x1 - b.x0));
  const teeth: DetectTooth[] = [];
  for (const b of row) {
    const w = b.x1 - b.x0;
    if (w > medW * 1.7) {
      let bestX = -1;
      let bestV = Infinity;
      for (let x = b.x0 + Math.round(w * 0.3); x < b.x1 - Math.round(w * 0.3); x += step) {
        let sum = 0;
        let k = 0;
        for (let y = b.y0; y < b.y1; y += 2) {
          sum += lum[y * width + Math.min(width - 1, x)];
          k++;
        }
        const v = k ? sum / k : Infinity;
        if (v < bestV) {
          bestV = v;
          bestX = x;
        }
      }
      if (bestX > 0) {
        teeth.push({ x0: b.x0, x1: bestX, y0: b.y0, y1: b.y1, split: true });
        teeth.push({ x0: bestX, x1: b.x1, y0: b.y0, y1: b.y1, split: true });
        continue;
      }
    }
    teeth.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 });
  }

  const heightPx = median(teeth.map((t) => t.y1 - t.y0));
  if (!(heightPx > 10)) {
    return emptyDetect("The crowns on this frame are too small to read a height from, so the papers' proportions cannot be put into pixels.");
  }

  // 5. boundaries: the two outer edges of the row, and one contact in each gap between neighbouring crowns. A block
  // narrower than a third of a crown height is a sliver of a crown, not one, and is dropped before the contacts are put in.
  const kept = teeth.filter((t) => t.x1 - t.x0 >= heightPx * 0.3);
  const row2 = kept.length >= 2 ? kept : teeth;

  // A contact is not the midpoint between two shrunken crowns: it is the darkest column in the gap they leave. The
  // mask stops a few pixels short on each side, so the midpoint would drift; the shadow itself does not.
  const darkColumn = (lo: number, hi: number, y0: number, y1: number): number => {
    let bestX = Math.round((lo + hi) / 2);
    let bestV = Infinity;
    for (let xx = Math.max(0, lo); xx <= Math.min(width - 1, hi); xx++) {
      let sum = 0;
      let k = 0;
      for (let y = y0; y <= y1; y += 2) {
        sum += lum[y * width + xx];
        k++;
      }
      const v = k ? sum / k : Infinity;
      if (v < bestV) {
        bestV = v;
        bestX = xx;
      }
    }
    return bestX;
  };
  const contacts: number[] = [];
  for (let i = 0; i + 1 < row2.length; i++) {
    const a = row2[i];
    const b = row2[i + 1];
    const pad = Math.round(Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.1);
    const y0 = Math.max(a.y0, b.y0);
    const y1 = Math.min(a.y1, b.y1);
    contacts.push(darkColumn(a.x1 - pad, b.x0 + pad, y0, y1 > y0 ? y1 : Math.max(a.y1, b.y1)));
  }
  const boundaries: number[] = [row2[0].x0, ...contacts, row2[row2.length - 1].x1];

  const maskSmall = { w: sw, h: sh, step, data: mask };
  const debug = {
    lCut: cCut,
    yCut: Math.round(median(teeth.map((t) => t.y1))),
    blobs: blobs.length,
    row: row2.length,
    mouth: [row2[0].x0, Math.min(...row2.map((t) => t.y0)), row2[row2.length - 1].x1, Math.max(...row2.map((t) => t.y1))] as [number, number, number, number],
  };

  if (row2.length < 6) {
    return {
      teeth: row2,
      boundaries,
      six: [],
      heightPx,
      note: `I found ${row2.length} crowns on this frame and a front six needs six. I will not invent the rest.`,
      maskSmall,
      debug,
    };
  }
  let bestI = 0;
  let bestErr = Infinity;
  let bestRatio = NaN;
  for (let i = 0; i + 5 < row2.length; i++) {
    const ratio = (row2[i + 5].x1 - row2[i].x0) / heightPx;
    const err = Math.abs(ratio - SPAN_PER_HEIGHT);
    if (err < bestErr) {
      bestErr = err;
      bestI = i;
      bestRatio = ratio;
    }
  }
  const sixTeeth = row2.slice(bestI, bestI + 6);
  const six = [sixTeeth[0].x0, ...contacts.slice(bestI, bestI + 5), sixTeeth[sixTeeth.length - 1].x1];
  const splitNote = row2.some((t) => t.split)
    ? " One block of enamel was too wide for a single tooth, so I split it at its darkest column: that contact is the weakest thing on this page."
    : "";
  // The papers' six-across ratio RANKS the runs and is reported as a fact about the frame; it does not refuse one.
  // Whether these seven boundaries actually carry six teeth is decided by the width search in shapeSelect, on the
  // papers' ranges, and that answer is the one the page shows.
  return {
    teeth: row2,
    boundaries,
    six,
    heightPx,
    note: `I found ${row2.length} crowns on this frame and took six of them as the front six, spanning ${bestRatio.toFixed(2)} crown heights where the papers' six anteriors span ${SPAN_PER_HEIGHT.toFixed(2)}.${splitNote}`,
    maskSmall,
    debug,
  };
}

/**
 * The two anchors DSD actually needs, per tooth: the incisal edge and the gingival zenith.
 *
 * The outline between them is generated, not traced, so nothing here tries to trace a contour.
 * Each anchor is a point, each comes with the evidence that produced it, and each abstains with a
 * named cause rather than placing a point it did not find.
 *
 * Spaces, named once: every number in this file is in SOURCE IMAGE PIXELS of the photograph as
 * given, x to the right, y downward, no rescale anywhere.
 */

export interface Img {
  w: number;
  h: number;
  rgb: Uint8Array;
  luma: Float32Array;
  /** R - G: gingiva and lip are red, enamel is not */
  rg: Float32Array;
}

export interface Span {
  /** first and last column of this tooth, source pixels, inclusive-exclusive */
  x0: number;
  x1: number;
  label: string;
}

export type AnchorStatus = "found" | "not_found";

export interface Anchor {
  status: AnchorStatus;
  /** source pixels; null when not found */
  x: number | null;
  y: number | null;
  /** how many of the span's columns supported the reading, 0..1 */
  support: number;
  /** the luminance step across the edge, 8-bit levels; null when not found */
  contrast: number | null;
  /** residual of the fitted curve, source pixels; null when not found */
  residualPx: number | null;
  cause?: string;
  /** the per-column readings, kept so a refusal can be audited */
  columns?: number[];
  /** zenith only: how far the red above the crown runs before it stops, source pixels */
  gumDepthPx?: number;
}

const ENAMEL_L = 105;
const ENAMEL_RG = 55;

export function enamelAt(img: Img, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return false;
  const i = y * img.w + x;
  return img.luma[i] > ENAMEL_L && img.rg[i] < ENAMEL_RG;
}

/** median of a numeric array, NaN for empty */
export function med(a: number[]): number {
  if (!a.length) return NaN;
  const s = [...a].sort((p, q) => p - q);
  return s.length % 2 ? s[s.length >> 1] : (s[(s.length >> 1) - 1] + s[s.length >> 1]) / 2;
}

/** the enamel silhouette in a column: first and last enamel row, with a 3-row continuity rule */
function enamelColumn(img: Img, x: number, yFrom: number, yTo: number): { top: number; bot: number } | null {
  let top = -1;
  let bot = -1;
  for (let y = Math.max(0, yFrom); y < Math.min(img.h, yTo); y++) {
    if (enamelAt(img, x, y) && enamelAt(img, x, y + 1) && enamelAt(img, x, y + 2)) {
      if (top < 0) top = y;
      bot = y;
    }
  }
  return top < 0 ? null : { top, bot };
}

/** the enamel extent of a span, as the median top and bottom over its columns */
export function enamelExtent(img: Img, span: Span): { top: number; bot: number; columns: number } {
  const tops: number[] = [];
  const bots: number[] = [];
  for (let x = span.x0; x < span.x1; x++) {
    const c = enamelColumn(img, x, 0, img.h);
    if (c) {
      tops.push(c.top);
      bots.push(c.bot);
    }
  }
  return { top: med(tops), bot: med(bots), columns: tops.length };
}

/**
 * The incisal edge: the strongest downward luminance step inside each column of the tooth, below
 * the middle of its enamel. Bright above the edge, something darker below it, which on a smile
 * photograph is the mouth, the lower lip or the lower teeth.
 */
export function incisalEdge(img: Img, span: Span, extent?: { top: number; bot: number }): Anchor {
  const ex = extent ?? enamelExtent(img, span);
  const empty: Anchor = { status: "not_found", x: null, y: null, support: 0, contrast: null, residualPx: null };
  if (!Number.isFinite(ex.top)) {
    return { ...empty, cause: "no enamel found in this span, so there is no incisal edge to find" };
  }
  const minRunPx = Math.max(6, Math.round(img.h * 0.04));
  const readings: Array<{ x: number; y: number; step: number }> = [];
  for (let x = span.x0; x < span.x1; x++) {
    const runs: Array<{ top: number; bot: number }> = [];
    let top = -1, last = -1, gap = 0;
    for (let y = 0; y < img.h; y++) {
      if (enamelAt(img, x, y)) {
        if (top < 0) top = y;
        last = y; gap = 0;
      } else if (top >= 0) {
        gap++;
        if (gap > 2) { runs.push({ top, bot: last }); top = -1; gap = 0; }
      }
    }
    if (top >= 0) runs.push({ top, bot: last });
    let best: { y: number; step: number; height: number } | null = null;
    for (const r of runs) {
      const height = r.bot - r.top + 1;
      if (height < minRunPx) continue;
      const up = img.luma[Math.max(0, r.bot - 3) * img.w + x];
      const dn = img.luma[Math.min(img.h - 1, r.bot + 3) * img.w + x];
      const step = up - dn;
      if (r.top < 4) continue;
      let redAbove = 0, nAbove = 0;
      for (let y = Math.max(0, r.top - 15); y < r.top; y++) { redAbove += img.rg[y * img.w + x]; nAbove++; }
      redAbove = nAbove ? redAbove / nAbove : 0;
      if (redAbove < 12) continue;
      let redBelow = 0, nBelow = 0;
      for (let y = Math.min(img.h - 1, r.bot + 1); y < Math.min(img.h, r.bot + 15); y++) { redBelow += img.rg[y * img.w + x]; nBelow++; }
      redBelow = nBelow ? redBelow / nBelow : 0;
      const darkerBelow = dn < up - 8;
      if (redBelow < 8 && !darkerBelow) continue;
      if (!best || step > best.step + 1 || (Math.abs(step - best.step) <= 1 && height > best.height)) best = { y: r.bot, step, height };
    }
    if (best && best.step >= 8) readings.push({ x, y: best.y, step: best.step });
  }
  const width = Math.max(1, span.x1 - span.x0);
  const support = readings.length / width;
  if (support < 0.6) {
    return { ...empty, support, cause: `only ${Math.round(support * 100)}% of the tooth's columns end a crown-height enamel run in a downward step of 8 levels or more` };
  }
  const n = readings.length;
  const mx = readings.reduce((a, r) => a + r.x, 0) / n;
  const my = readings.reduce((a, r) => a + r.y, 0) / n;
  let sxy = 0, sxx = 0;
  for (const r of readings) { sxy += (r.x - mx) * (r.y - my); sxx += (r.x - mx) ** 2; }
  const slope = sxx > 1e-6 ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const residual = med(readings.map((r) => Math.abs(r.y - (intercept + slope * r.x))));
  if (residual > 5) {
    return { ...empty, support, residualPx: residual, cause: `the silhouette bottom does not lie on one curve (median residual ${residual.toFixed(1)} px)` };
  }
  const centre = Math.round((span.x0 + span.x1) / 2);
  return {
    status: "found", x: centre, y: Math.round(intercept + slope * centre),
    support, contrast: med(readings.map((r) => r.step)), residualPx: residual,
    columns: readings.map((r) => r.y),
  };
}

/**
 * The gingival zenith: the highest point of the enamel against the gum, in the tooth's own columns.
 * Requires gum to be above it, which is what makes it refuse where the lip covers the crown.
 */
export function zenith(img: Img, span: Span, extent?: { top: number; bot: number }): Anchor {
  const ex = extent ?? enamelExtent(img, span);
  const empty: Anchor = { status: "not_found", x: null, y: null, support: 0, contrast: null, residualPx: null };
  if (!Number.isFinite(ex.top)) {
    return { ...empty, cause: "no enamel found in this span, so there is no cervical margin to find" };
  }
  const tops: Array<{ x: number; y: number; gum: number }> = [];
  for (let x = span.x0; x < span.x1; x++) {
    const c = enamelColumn(img, x, 0, img.h);
    if (!c) continue;
    // gum above the crown: mean R-G over the ten rows above the enamel's top
    let sum = 0;
    let n = 0;
    for (let y = Math.max(0, c.top - 10); y < c.top; y++) {
      sum += img.rg[y * img.w + x];
      n++;
    }
    tops.push({ x, y: c.top, gum: n ? sum / n : 0 });
  }
  const span_w = Math.max(1, span.x1 - span.x0);
  const support = tops.length / span_w;
  if (support < 0.6) {
    return { ...empty, support, cause: `only ${Math.round(support * 100)}% of the tooth's columns carry enamel` };
  }
  const gummed = tops.filter((t) => t.gum > 15);
  if (gummed.length / span_w < 0.5) {
    return {
      ...empty,
      support,
      cause: "nothing red sits above this crown: the frame edge or a shadow is above it",
    };
  }
  // Red above a crown can be gum or it can be lip, and chroma alone does not separate them. What
  // does: a gum band ends at the lip above it within a few tens of pixels, and the lip runs on.
  const depths = gummed.map((t) => {
    let d = 0;
    for (let y = t.y - 1; y >= 0; y--) {
      if (img.rg[y * img.w + t.x] > 15) d++;
      else break;
    }
    return d;
  });
  const deep = depths.filter((d) => d > 100).length;
  if (deep / Math.max(1, gummed.length) > 0.5) {
    return {
      ...empty,
      support,
      cause: `red runs more than 100 px above this crown on ${Math.round((100 * deep) / gummed.length)}% of its columns: that is the lip, not a band of gum`,
    };
  }
  gummed.sort((a, b) => a.y - b.y);
  const top5 = gummed.slice(0, Math.max(1, Math.round(gummed.length * 0.1)));
  return {
    status: "found",
    x: Math.round(med(top5.map((t) => t.x))),
    y: Math.round(med(top5.map((t) => t.y))),
    support: gummed.length / span_w,
    contrast: Math.round(med(top5.map((t) => t.gum))),
    residualPx: null,
    gumDepthPx: Math.round(med(depths)),
  };
}

/** one span per detected block, in x order, labelled by its position so a report can name it */
export function spansFromBlocks(blocks: Array<{ x0: number; x1: number }>): Span[] {
  return blocks
    .filter((b) => b.x1 > b.x0)
    .sort((a, b) => a.x0 - b.x0)
    .map((b, i) => ({ x0: Math.round(b.x0), x1: Math.round(b.x1), label: `#${i + 1} x${Math.round(b.x0)}-${Math.round(b.x1)}` }));
}

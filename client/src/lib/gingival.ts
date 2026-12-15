/**
 * Gingival margin by colour step: down the middle of a tooth box, the Lab a* (redness) profile drops from gum to tooth.
 * Checked on one hand-labelled photo only (ex6, 7 teeth): median error 8 to 9% of box height against 16% for the box top.
 * One photo cannot support a leave-one-out check, so this is used as a cross-check on the box top, never as the only value.
 */
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const aStar = (r: number, g: number, b: number) => {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  return 500 * (f(X) - f(Y));
};
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

/** Returns the image y of the gum-to-tooth step for a tooth box (canvas pixels), or null when the profile is flat. */
export function gingivalTop(cv: HTMLCanvasElement, bx: number, bw: number, by: number, bh: number): number | null {
  const x0 = Math.max(0, Math.round(bx + bw * 0.25)), x1 = Math.min(cv.width, Math.round(bx + bw * 0.75));
  const y0 = Math.max(0, Math.round(by - 0.25 * bh)), y1 = Math.min(cv.height, Math.round(by + 0.7 * bh));
  if (x1 - x0 < 3 || y1 - y0 < 8) return null;
  const d = cv.getContext("2d")!.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  const w = x1 - x0, rows: number[] = [];
  for (let y = 0; y < y1 - y0; y++) {
    const col: number[] = [];
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; col.push(aStar(d[i], d[i + 1], d[i + 2])); }
    rows.push(pct(col, 0.5));
  }
  const sm = rows.map((_, i) => { let s = 0, n = 0; for (let k = -2; k <= 2; k++) if (rows[i + k] !== undefined) { s += rows[i + k]; n++; } return s / n; });
  const lo = pct(sm, 0.1), hi = pct(sm, 0.9);
  if (hi - lo < 4) return null; // no gum-to-tooth contrast
  const thr = lo + 0.4 * (hi - lo);
  let seen = false;
  for (let i = 0; i < sm.length; i++) {
    if (sm[i] >= thr) seen = true;
    else if (seen && i > 3) return y0 + i;
  }
  return null;
}

/**
 * The cervical margin as a per-column colour gradient, not a yes/no test and not a constant offset.
 *
 * Going from gingiva into enamel the pixel changes in three ways at once: redness (R - (G+B)/2) falls, saturation falls and
 * luminance rises. Scoring those three together, per column, down a narrow band under the traced crown edge, finds the scalloped
 * cervical line on his own photos where a level estimate could not: on image-6a3328bb the mask top sits a median 17 px above it,
 * on image-3ec59bb9 the mask top is already on it. One constant cannot serve both, which is why the offset has to be measured.
 *
 * The band is the top 35% of the crown and never the whole frame; the columns are the middle 60% of the crown width; a low-order
 * fit across those columns keeps the papillae and the highlights out of the answer. Returns null when the columns do not agree,
 * and the caller then leaves the traced edge exactly where it is.
 */
export interface CervicalCurve {
  /** the fitted margin at the crown's centre column, image y */
  y: number;
  /** robust spread of the accepted columns, px */
  spreadPx: number;
  /** how many columns produced an accepted candidate */
  used: number;
}

export const CERVICAL_BAND = 0.35; // share of crown height searched below the traced edge
export const CERVICAL_COLUMNS = 0.6; // middle share of the crown width used
export const CERVICAL_MIN_USED = 0.5; // share of those columns that must agree
export const CERVICAL_MAX_SPREAD = 0.14; // accepted-column p10 to p90, share of crown height

const red = (r: number, g2: number, b: number) => r - (g2 + b) / 2;
const sat = (r: number, g2: number, b: number) => { const mx = Math.max(r, g2, b), mn = Math.min(r, g2, b); return mx <= 0 ? 0 : (mx - mn) / mx; };
const lum = (r: number, g2: number, b: number) => 0.299 * r + 0.587 * g2 + 0.114 * b;

export function cervicalCurve(cv: HTMLCanvasElement, bx: number, bw: number, by: number, bh: number, topY: number): CervicalCurve | null {
  const x0 = Math.max(0, Math.round(bx + bw * (0.5 - CERVICAL_COLUMNS / 2)));
  const x1 = Math.min(cv.width, Math.round(bx + bw * (0.5 + CERVICAL_COLUMNS / 2)));
  const yTop = Math.max(2, Math.round(topY - 2));
  const yBot = Math.min(cv.height - 3, Math.round(topY + CERVICAL_BAND * bh));
  const w = x1 - x0, h = yBot - yTop;
  if (w < 5 || h < 8) return null;
  const d = cv.getContext("2d")!.getImageData(x0, yTop, w, h).data;
  const px = (x: number, y: number) => { const i = (y * w + x) * 4; return { r: d[i], g: d[i + 1], b: d[i + 2] }; };
  const cand: { x: number; y: number; s: number }[] = [];
  for (let x = 0; x < w; x++) {
    let bestY = -1, bestS = 0;
    for (let y = 3; y < h - 2; y++) {
      const a = px(x, y - 2), b2 = px(x, y + 2);
      // the discriminator is what sits ABOVE the candidate, not the size of the step: at a real cervical margin the band above is
      // gingiva, which is reddish and saturated; at an incisal edge meeting the interocclusal shadow it is shadow or enamel, which
      // is not. Without this test the detector locks onto the incisal plane, a tight and coherent curve on the wrong boundary.
      const above = [px(x, y - 3), px(x, y - 5), px(x, y - 7)];
      const gumAbove = above.filter((q) => red(q.r, q.g, q.b) > 15 && sat(q.r, q.g, q.b) > 0.25).length;
      if (gumAbove < 2) continue;
      const s = (red(a.r, a.g, a.b) - red(b2.r, b2.g, b2.b)) + 40 * (sat(a.r, a.g, a.b) - sat(b2.r, b2.g, b2.b)) + 0.5 * (lum(b2.r, b2.g, b2.b) - lum(a.r, a.g, a.b));
      if (s > bestS) { bestS = s; bestY = y; }
    }
    if (bestY >= 0 && bestS > 12) cand.push({ x: x0 + x, y: yTop + bestY, s: bestS });
  }
  if (cand.length < CERVICAL_MIN_USED * w) return null;
  const ys = cand.map((c) => c.y).sort((a, b) => a - b);
  const q = (f: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.round(f * (ys.length - 1))))];
  // a bimodal set of candidates (two boundaries in the band) is not a margin, however clean either cluster looks
  if (q(0.9) - q(0.1) > CERVICAL_MAX_SPREAD * bh) return null;
  const med = ys[Math.floor(ys.length / 2)];
  const kept = cand.filter((c) => Math.abs(c.y - med) <= CERVICAL_MAX_SPREAD * bh);
  if (kept.length < CERVICAL_MIN_USED * w) return null;
  // least-squares line across the accepted columns of this one tooth
  const n = kept.length;
  const mx = kept.reduce((a, c) => a + c.x, 0) / n, my = kept.reduce((a, c) => a + c.y, 0) / n;
  const sxy = kept.reduce((a, c) => a + (c.x - mx) * (c.y - my), 0);
  const sxx = kept.reduce((a, c) => a + (c.x - mx) ** 2, 0);
  const k = sxx ? sxy / sxx : 0;
  const centre = x0 + w / 2;
  const ky = kept.map((c) => c.y).sort((a, b) => a - b);
  return { y: my + k * (centre - mx), spreadPx: ky[Math.floor(0.9 * (n - 1))] - ky[Math.floor(0.1 * (n - 1))], used: n };
}

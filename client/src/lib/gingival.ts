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

/** Gum colour, the same test the tooth tracer uses: a warm red well above its green and blue. */
const isGum = (r: number, g: number, b: number) => r > 80 && r > g * 1.3 && r > b * 1.15;

export const CERVICAL_MIN_COLUMNS = 0.6; // share of the box's middle columns that must find the step
export const CERVICAL_MAX_SPREAD = 0.12; // p10 to p90 of the step, as a share of the box height

/**
 * The cervical margin as a colour step, per column: down the middle of a tooth box, find the row where the gum ends and the
 * tooth begins, then take the median across columns. This replaces the a* profile above as the margin for the design layer:
 * on image-6a3328bb the a* profile returned a level close to the mask top, and the drawn crowns sat a median 17 px above the
 * gum-to-tooth step the eye sees.
 *
 * It is still a colour test, so it refuses rather than guesses: if fewer than CERVICAL_MIN_COLUMNS of the columns find a step,
 * or the steps spread more than CERVICAL_MAX_SPREAD of the box height, it returns null and the caller falls back to the
 * per-position bias. A margin that jumps is worse than one that is consistently high, because a dentist can correct a
 * consistent bias and cannot correct a random one.
 */
export function cervicalLine(cv: HTMLCanvasElement, bx: number, bw: number, by: number, bh: number): number | null {
  const x0 = Math.max(0, Math.round(bx + bw * 0.2)), x1 = Math.min(cv.width, Math.round(bx + bw * 0.8));
  const yTop = Math.max(0, Math.round(by - 0.2 * bh)), yBot = Math.min(cv.height, Math.round(by + 0.6 * bh));
  const w = x1 - x0, h = yBot - yTop;
  if (w < 4 || h < 8) return null;
  const d = cv.getContext("2d")!.getImageData(x0, yTop, w, h).data;
  const ys: number[] = [];
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (isGum(d[i], d[i + 1], d[i + 2])) run++;
      else {
        if (run >= 3) { ys.push(yTop + y); break; } // the gum ended here: the tooth starts
        run = 0;
      }
    }
  }
  if (ys.length < CERVICAL_MIN_COLUMNS * w) return null;
  ys.sort((a, b) => a - b);
  const at = (q: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.round(q * (ys.length - 1))))];
  if (at(0.9) - at(0.1) > CERVICAL_MAX_SPREAD * bh) return null;
  return at(0.5);
}

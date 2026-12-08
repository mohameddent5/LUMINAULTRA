/**
 * The gum margin, in the app: the rule validated in script/gum-margin-rule.py, ported without a change.
 *
 * WHY THIS EXISTS. The app's gum line is the mask top. On clinical-sample the validated margin sits 10 to 45
 * rows below it, so every crown height and every width/height ratio in the product is built on the wrong row.
 * This module is the validated rule itself, so the number the app uses can be the number that was scored.
 *
 * THE RULE, unchanged from the Python and from the renderer it was transcribed from:
 *
 *     V(y) = (R + G + B) / 3              eight-bit units, the arithmetic MEAN (not luma, not max)
 *     E(y) = (R - G <= 72) and (V >= 120)
 *     scan y from top - 6 down to top + 0.8 * (bot - top):
 *         the row is the first y where E holds on y..y+3 and fails on y-1
 *
 * THE REFUSALS, which are the point of the module as much as the row is. Each one is a statement about the
 * photograph, and the per-column shares travel with the refusal so a reader can see how far off it was rather
 * than only that it said no:
 *
 *     colour test saturated            the colour test holds on more than 90 per cent of the first 12 rows
 *                                      (the gum the margin has to be found against)
 *     floor test saturated             the brightness floor holds on more than 90 per cent of the scan window
 *     colour test does not determine the row
 *                                      the mean successive R-G difference over +-5 rows is under 0.35 levels
 *                                      per row, so a 2-level uncertainty in colour balance moves the row by
 *                                      more than 5 rows
 *     no crossing                      no row satisfies the four-row rule in the window
 *     short window                     fewer than 8 rows to scan
 *
 * WHAT AGREEMENT WITH THE TRACE PROVES: transcription, not anatomy, and it is frame-specific. The 72 sits
 * inside clinical-sample's own R-G distribution and above the 95th percentile on the img frames, so there it
 * admits everything; frameColourCheck is the frame-level statement of that and it is a separate refusal.
 */

/**
 * WHAT IS NOT WIRED. Checked at 27462ee, 8 December 2026, because this file is what made a sentence offering hand placement
 * feel true. Read this before adding a caller.
 *
 *   THE RULE IS VALIDATED AND NOTHING IN THE APP CALLS IT. The only importers in the repo are
 *   script/gum-margin-before-after.ts and script/test-gum-margin.ts.
 *
 *   NO CONTROL PLACES A MARGIN. ContourEditor.tsx drags a traced outline (setManualContours -> designDraw.ts:269-324), which
 *   changes what is drawn and never what is measured. RefLinesEditor.tsx places five whole-photo lines (eye line, facial
 *   midline, mouth corners, dental midline, incisal plane) and no per-tooth cervical line. The gum line on studio.tsx:1988 is a
 *   check over detected tops, not a control.
 *
 *   SO CROWN HEIGHT IS NOT CURRENTLY MEASURED BY ANY ROUTE. It is the enamel run's own top or nothing: design-page.tsx:552
 *   reads cervicalY from own.y0r, detectEdges.ts:1674 sets y0r from the enamel run, and detectEdges.ts:1190 gives a tooth the
 *   editor adds or splits a y0r of NaN. A dentist who drags a contour down to the gum changes the picture and no number.
 *
 *   WHAT EXISTS FOR THE WORK: this rule; the per-tooth drag with undo and an audit log (ContourEditor); crownHeight.ts:122,
 *   which already takes a cervical row from outside and refuses on a null one.
 *   WHAT DOES NOT: a per-tooth cervical row in the design's tooth type carried through autoDesign into cervicalY; a control
 *   that places and drags it on a named tooth; a refusal when the placed row contradicts the enamel top by more than the free
 *   gingival margin allows; and a rule for what the report prints when the placed row and the detected row disagree.
 *
 *   That is a feature with its own measurement, not a one-line change, and it is not started. The capture-protocol frames
 *   decide it: if a retracted, cross-polarised, fixed-distance frame puts the gum on the enamel in most frames, the control is
 *   unnecessary; if it does not, it is built then, with that measurement and not before.
 */

export const GUM_RG = 72;
export const GUM_V = 120;
export const SLOPE_MIN = 0.35;
export const SLOPE_WINDOW = 5;
export const SAT_MAX = 0.9;
export const ROWS_PER_LEVEL = 1.5;
export const FRAME_SPAN: [number, number] = [0.05, 0.95];

export type MarginRefusal =
  | "short window"
  | "colour test saturated"
  | "floor test saturated"
  | "colour test does not determine the row"
  | "no crossing";

export interface MarginShares {
  /** share of the first 12 scanned rows where the colour test holds */
  gumColourShare: number;
  /** share of the whole scan window where the brightness floor holds */
  floorShare: number;
  /** rows actually scanned */
  window: number;
}

export type MarginReading =
  | {
      ok: true;
      row: number;
      /** which half of the test decided the row */
      binding: "colour" | "floor" | "both";
      slope: number;
      /** levels between the row's R-G and the threshold */
      levels: number;
      /** confidence in rows, at ROWS_PER_LEVEL per level */
      confRows: number;
      shares: MarginShares;
    }
  | { ok: false; reason: MarginRefusal; shares: MarginShares };

const mean = (px: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4;
  return (px[i] + px[i + 1] + px[i + 2]) / 3;
};
const rg = (px: Uint8ClampedArray, w: number, x: number, y: number) => {
  const i = (y * w + x) * 4;
  return px[i] - px[i + 1];
};

export function scanBounds(h: number, top: number, bot: number): { y0: number; y1: number } {
  return { y0: Math.max(1, Math.trunc(top) - 6), y1: Math.min(h - 4, Math.trunc(top + 0.8 * (bot - top))) };
}

/** The margin row for one column, or the reason it cannot be given. */
export function gumMargin(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  top: number,
  bot: number
): MarginReading {
  if (x < 0 || x >= w) throw new Error(`column ${x} outside frame 0-${w}`);
  const { y0, y1 } = scanBounds(h, top, bot);
  const n = y1 - y0;
  if (n < 8) return { ok: false, reason: "short window", shares: { gumColourShare: 0, floorShare: 0, window: Math.max(0, n) } };
  const colour = (y: number) => rg(px, w, x, y) <= GUM_RG;
  const floor = (y: number) => mean(px, w, x, y) >= GUM_V;

  const gumN = Math.min(12, n);
  let gumHits = 0;
  for (let y = y0; y < y0 + gumN; y++) if (colour(y)) gumHits++;
  const gumColourShare = gumHits / gumN;
  let floorHits = 0;
  for (let y = y0; y < y1; y++) if (floor(y)) floorHits++;
  const floorShare = floorHits / n;
  const shares: MarginShares = { gumColourShare, floorShare, window: n };

  if (gumColourShare > SAT_MAX) return { ok: false, reason: "colour test saturated", shares };
  if (floorShare > SAT_MAX) return { ok: false, reason: "floor test saturated", shares };

  for (let y = y0; y < y1; y++) {
    if (
      colour(y) && floor(y) &&
      colour(y + 1) && floor(y + 1) &&
      colour(y + 2) && floor(y + 2) &&
      colour(y + 3) && floor(y + 3) &&
      !(colour(y - 1) && floor(y - 1))
    ) {
      // the slope estimator is the MEAN of successive differences over an 11-row window, printed beside
      // every row it produces: a median of whole-level differences is quantised by construction
      const from = Math.max(y0, y - SLOPE_WINDOW);
      const to = Math.min(y1, y + SLOPE_WINDOW + 1);
      let sum = 0;
      let count = 0;
      for (let k = from; k < to; k++) {
        sum += rg(px, w, x, k + 1) - rg(px, w, x, k);
        count++;
      }
      const slope = count ? sum / count : 0;
      if (Math.abs(slope) < SLOPE_MIN) return { ok: false, reason: "colour test does not determine the row", shares };
      const prevColour = colour(y - 1);
      const prevFloor = floor(y - 1);
      const binding: "colour" | "floor" | "both" = !prevColour && prevFloor ? "colour" : prevColour && !prevFloor ? "floor" : "both";
      const levels = GUM_RG - rg(px, w, x, y);
      return { ok: true, row: y, binding, slope, levels, confRows: ROWS_PER_LEVEL * Math.max(levels, 0), shares };
    }
  }
  return { ok: false, reason: "no crossing", shares };
}

/**
 * The frame-level colour check: the 72 must sit inside the frame's own R-G distribution over the tooth band,
 * or the rule cannot serve this photograph at all. Independent of every margin row, which is why it is worth
 * having beside the per-column saturation share.
 */
export function frameColourCheck(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  teeth: { X0: number; X1: number; top: number; bot: number }[]
): { median: number; lo: number; hi: number; inside: boolean } | null {
  const vals: number[] = [];
  for (const t of teeth) {
    const { y0, y1 } = scanBounds(h, t.top, t.bot);
    for (let x = Math.trunc(t.X0); x <= Math.trunc(t.X1); x++) {
      if (x < 0 || x >= w) continue;
      for (let y = y0; y < y1; y++) vals.push(rg(px, w, x, y));
    }
  }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  const q = (f: number) => vals[Math.trunc(f * (vals.length - 1))];
  const lo = q(FRAME_SPAN[0]);
  const hi = q(FRAME_SPAN[1]);
  return { median: q(0.5), lo, hi, inside: lo <= GUM_RG && GUM_RG <= hi };
}

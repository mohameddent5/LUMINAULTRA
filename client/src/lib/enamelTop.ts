/**
 * Where the enamel actually starts, read from the photograph rather than assumed.
 *
 * The panel needs one number per crown - the highest row on which the photograph shows enamel - and until now it was given
 * either the trace's own box top or the tooth type's anatomical height. Both are shapes wearing a measurement's clothes: the box
 * top is the top of a segmentation, and the type's height is a norm. This reads the boundary itself.
 *
 * The measurement is the same one that survived where three edge-picking heuristics did not: enamel is bright, lip is dark, so
 * walking down a crown's own columns the enamel begins where the brightness steps up and stays up. It is applied to the middle
 * columns of the crown only. On the interproximal walls the neighbouring crown is also bright enamel, so a step there says nothing
 * about where the gum is - the same reason the drop measure is not trusted on the walls.
 *
 * It returns null when no column shows a transition, and null is the answer the caller must pass on: a crown whose enamel top was
 * not found is a crown the panel does not draw. It never falls back to the box top.
 */
export type EnamelTop = { fdi: number; y: number; columns: number; total: number };

/** Enamel must be this much brighter than the lip above it, in luma units, before the row counts as the transition. */
const STEP = 18;
/** How far above and below a candidate row the step is measured. */
const SPAN = 4;
/** How many rows below the candidate must stay bright before the step counts as enamel rather than a highlight. */
const HOLD = 6;
/** Enamel must be at least this bright in absolute terms: a step inside a shadow is not enamel. */
const BRIGHT = 120;

const lumaAt = (lum: Float32Array, w: number, h: number, x: number, y: number) => {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= w || yi >= h) return null;
  return lum[yi * w + xi];
};

/**
 * `pts` is the traced contour in the frame's own pixels; `lum` is the frame's luma. The columns searched are the middle 60 per
 * cent of the contour's width, and the rows from the contour's own top down to its middle: below that the crown is certainly
 * enamel, so there is nothing left to find.
 */
export function enamelTopOf(fdi: number, pts: { x: number; y: number }[], lum: Float32Array, w: number, h: number): EnamelTop | null {
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < 12 || bh < 12) return null;
  const cxa = x0 + bw * 0.2, cxb = x1 - bw * 0.2;
  const found: number[] = [];
  let total = 0;
  for (let x = Math.ceil(cxa); x <= Math.floor(cxb); x++) {
    total++;
    for (let y = Math.ceil(y0) + SPAN; y <= Math.floor(y0 + bh * 0.55); y++) {
      const above = lumaAt(lum, w, h, x, y - SPAN), below = lumaAt(lum, w, h, x, y + SPAN), here = lumaAt(lum, w, h, x, y);
      if (above === null || below === null || here === null) continue;
      if (below - above < STEP || below < BRIGHT) continue;
      // it has to stay bright below the step, or it is a highlight with lip under it rather than enamel
      let held = 0;
      for (let k = 1; k <= HOLD; k++) {
        const v = lumaAt(lum, w, h, x, y + k);
        if (v !== null && v >= BRIGHT) held++;
      }
      if (held < HOLD) continue;
      found.push(y);
      break;
    }
  }
  if (!found.length) return null;
  // The highest point the photograph shows enamel on this crown, which is what the panel draws down from.
  return { fdi, y: Math.round(Math.min(...found)), columns: found.length, total };
}

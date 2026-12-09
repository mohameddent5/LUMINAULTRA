/**
 * THE DESIGN PANEL: per-tooth contours plus a clinical photograph, drawn at the level of the reference plates.
 *
 * Input is what the tracer hands over: for each tooth, a closed polyline through sampled points on the crown. Drawn
 * raw, that polyline reads as a polygon with visible straight segments, which is the defect this module exists to
 * remove. Everything below is in the drawing, not in the trace: the contour is resampled by arc length, smoothed in
 * arc-length space with a kernel measured in pixels, and stroked as one smooth closed cubic. Nothing moves a contour to
 * a place the trace did not put it; the smoothing is local and it removes the sampling, not the anatomy.
 *
 * What the panel carries, in draw order:
 *   1. the photograph, dimmed and slightly desaturated, so the line work reads over enamel;
 *   2. the crown's own surface anatomy inside each outline, as fine lines (lobes, the incisal mamelons, the mesial ridge);
 *   3. one smooth closed outline per crown, constant weight;
 *   4. each crown's long axis, short and subordinate: the reference the lean is read against;
 *   5. a vertical contact line in each interproximal the detection placed a boundary on, solid, as far as the band it was
 *      scored over;
 *   6. a dashed incisal line through the incisal edges of the crowns that are drawn, labelled provisional, whose angle to
 *      this image's horizontal is stated in degrees and never as a clinical cant;
 *   7. the midline, dotted, and dropped where it falls on a contact;
 *   8. the lean tick on a crown whose fitted lean is not repeatable, and the one sentence at the foot of the panel.
 *
 * NO NUMBERS. No millimetres, no rulers, no percentages, no offsets. This panel is a drawing.
 */

import type { CrownFit, CrownKind, ShapeLimits } from "./crownShape";
import { refineTilt, tiltSpreadDeg, wallTiltDeg, wallTiltSpreadDeg, traceShape, crownPoly, fitCrown, shapeWithinLimits } from "./crownShape";

export type Pt = { x: number; y: number };

export type ToothContour = {
  fdi: number;
  points: Pt[];
  /**
   * The detection side's verdict on this placement. true = verified, false = refused, undefined = no verdict was
   * captured. A refused crown is drawn as nothing at all: no outline, no dashed trace, no faint version, no tint, no mark.
   * An outline is a finding and a dashed one is still an outline, so the photograph is left alone where the panel has no
   * finding and the refusal is stated in the expansion by FDI. See crownIsDrawn.
   */
  refused?: boolean;
  /**
   * The highest point on this tooth where the photograph actually shows enamel, in source pixels. Everything above it is
   * lip or gum, and the outline is drawn broken there. It comes from the same detection that refuses the height, because
   * the panel cannot read it off a contour: a lip over the margin looks like a margin in the trace. When it is absent the
   * whole outline is drawn broken, because then nothing is known about where this tooth's gum is.
   */
  enamelTopY?: number | null;
  /** true when the enamel top above is the trace's own box top standing in for the detection's value */
  enamelTopFromTrace?: boolean;
  /**
   * The frame does not show this crown's cervical margin: the lip covers it, or it is off the edge of the picture. The
   * panel then draws the cervical end of the form broken, because a solid cervical line there would be a margin the
   * photograph never showed. Set by whoever looked at the frame; the panel never guesses it.
   */
  cervicalTruncated?: boolean;
  /**
   * The detection's verdict on this contour against the enamel boundary. `verified` means the trace follows the enamel edge
   * closely enough that a width taken off it is evidence; `partial` means it follows it in places; `unverified` means the
   * trace is not evidence of that edge. The panel does not decide this and never guesses it: absent means unverified.
   */
  widthVerification?: WidthVerification;
  /**
   * The row state's own words when this crown's number may not be printed, and null when it may. Decided by the caller that
   * resolved the case (numberStateOf), never here: the panel prints a number the row state allows and says why where it does
   * not, so the card and the table cannot disagree about one tooth.
   */
  numberWithheldReason?: string | null;
  /** Why no form is drawn for this crown, in the words the row state uses where it refuses the tooth. Printed, not decided. */
  notDrawnReason?: string | null;
};

/**
 * How far a traced contour can be trusted as the enamel boundary, which is what a width is taken against:
 *   verified   - the trace follows the enamel edge; a width off it is evidence
 *   partial    - it follows the edge in places
 *   unverified - the trace is not evidence of that edge
 */
export type WidthVerification = "verified" | "partial" | "unverified";

/**
 * How the card shows this canvas, so the caption can be sized in the pixels a reader sees rather than the pixels it is
 * drawn at. `cssPx` is the card's body font size and `displayWidth` is the CSS width the card gives the canvas: the card
 * scales the drawing by `displayWidth / width`, so a caption that has to read at 16 CSS px on a canvas 1572 wide shown 848
 * wide is drawn at 30. The card measures both and passes them, the way it passes `colours.band`, because the ratio is a
 * fact about the card and not something the renderer can know.
 *
 * Without it the caption is sized as a fraction of the drawn width, which is the same arithmetic with the ratio guessed,
 * and a guess that lands under body size is small print on the one sentence that must never be small print.
 */
export type DisplayScale = { cssPx: number; displayWidth: number };

export type PanelStyle = {
  /** Output width in px. The frame keeps the photograph's own aspect. */
  width: number;
  height: number;
  /** how the card displays this canvas, when the caller knows it: the caption is then sized from the CSS size it must read at */
  body?: DisplayScale;
  /** One line weight for every outline, in px, at the output width. */
  lineWidth: number;
  photo: { saturate: number; brightness: number; contrast: number };
  colours: {
    outline: string;
    arc: string;
    contact: string;
    midline: string;
    anatomy: string;
    zenith: string;
    /** the width mark: this crown's width is traced but not verified against the enamel boundary */
    verify: string;
    /** each crown's long axis: the tilt the form was placed at, and the line the lean ticks are drawn parallel to */
    axis: string;
    /** the caption's ink: the card's body colour, because the caption is read as text on the card, not as ink on a tooth */
    caption: string;
    /** the band's surface, below the frame: the card's own background, so no text pixel ever lands on the photograph */
    band: string;
    /** the tag's ink, the colour of the line it labels but dark enough to read on the band */
    bandTag: string;
  };
};

export const DEFAULT_STYLE: PanelStyle = {
  width: 1572,
  height: 735,
  lineWidth: 2.4,
  photo: { saturate: 0.3, brightness: 0.74, contrast: 0.98 },
  colours: {
    outline: "#ffffff",
    arc: "#b6e39a",
    contact: "#ffffff",
    midline: "#cfeff3",
    anatomy: "#ffffff",
    zenith: "#2f3a86",
    verify: "#eda63a",
    /** each crown's long axis: a reference the lean is read against, so a cool slate that holds against enamel and still
     * sits under the white outline rather than competing with it */
    axis: "#41616f",
    caption: "#1f2933",
    band: "#ffffff",
    bandTag: "#7a4f00",
  },
};

const TAU = Math.PI * 2;

/** Resample a closed polyline to n points, evenly spaced by arc length. */
export function resampleClosed(pts: Pt[], n: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    seg.push(l);
    total += l;
  }
  if (total === 0) return pts.slice();
  const out: Pt[] = [];
  let j = 0;
  let acc = seg[0];
  for (let k = 0; k < n; k++) {
    const target = (total * k) / n;
    while (acc < target && j < pts.length - 1) {
      j += 1;
      acc += seg[j];
    }
    const a = pts[j];
    const b = pts[(j + 1) % pts.length];
    const l = seg[j];
    const t = l === 0 ? 0 : 1 - (acc - target) / l;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/** Circular Gaussian smoothing of a closed ring, with sigma given in pixels of the frame. */
export function smoothRing(ring: Pt[], sigmaPx: number): Pt[] {
  const n = ring.length;
  if (n < 8 || sigmaPx <= 0) return ring.slice();
  let perim = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const ds = perim / n;
  const sigma = Math.max(0.6, sigmaPx / ds);
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel: number[] = [];
  let sum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel.push(w);
    sum += w;
  }
  const out: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let x = 0;
    let y = 0;
    for (let k = -radius; k <= radius; k++) {
      const p = ring[(i + k + n * 4) % n];
      const w = kernel[k + radius] / sum;
      x += p.x * w;
      y += p.y * w;
    }
    out[i] = { x, y };
  }
  return out;
}

/**
 * A periodic uniform cubic B-spline fitted to a closed contour by least squares, with as few control points as the contour
 * allows: the smallest count whose worst deviation from the trace stays under tol.
 *
 * This is what turns a rounded rectangle into a crown. A spline through every sampled point reproduces whatever the trace
 * did, straight segment and all, because the trace's own corners are data to it; a B-spline with a handful of controls
 * cannot represent a long straight run, so the curvature is spread over the crown the way it is spread over a real one.
 * The fit is bounded: it is only accepted while it stays within tol of the contour it was given, so the line does not
 * wander off the crown to look pretty.
 */
export function fitBSpline(ring: Pt[], tol: number): { ctrl: Pt[]; maxDev: number } | null {
  const m = 240;
  const samples = resampleClosed(ring, m);
  const basis = (t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      (1 - 3 * t + 3 * t2 - t3) / 6,
      (4 - 6 * t2 + 3 * t3) / 6,
      (1 + 3 * t + 3 * t2 - 3 * t3) / 6,
      t3 / 6,
    ];
  };
  const evaluate = (ctrl: Pt[], u: number): Pt => {
    const n = ctrl.length;
    const x = ((u % n) + n) % n;
    const i = Math.floor(x);
    const t = x - i;
    const w = basis(t);
    let px = 0;
    let py = 0;
    for (let k = 0; k < 4; k++) {
      const c = ctrl[(i - 1 + k + n * 2) % n];
      px += c.x * w[k];
      py += c.y * w[k];
    }
    return { x: px, y: py };
  };
  for (const n of [10, 14, 18, 24, 32, 48]) {
    if (n > m / 4) break;
    // normal equations: A^T A c = A^T b, solved per axis by Gaussian elimination
    const ata: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    const atbx = new Array(n).fill(0);
    const atby = new Array(n).fill(0);
    for (let s = 0; s < m; s++) {
      const u = (s * n) / m;
      const i = Math.floor(u);
      const t = u - i;
      const w = basis(t);
      const idx = [0, 1, 2, 3].map((k) => (i - 1 + k + n * 2) % n);
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 4; b++) ata[idx[a]][idx[b]] += w[a] * w[b];
        atbx[idx[a]] += w[a] * samples[s].x;
        atby[idx[a]] += w[a] * samples[s].y;
      }
    }
    const solve = (a0: number[][], rhs: number[]): number[] | null => {
      const a = a0.map((r) => r.slice());
      const x = rhs.slice();
      for (let col = 0; col < n; col++) {
        let piv = col;
        for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
        if (Math.abs(a[piv][col]) < 1e-9) return null;
        [a[col], a[piv]] = [a[piv], a[col]];
        [x[col], x[piv]] = [x[piv], x[col]];
        for (let r = 0; r < n; r++) {
          if (r === col) continue;
          const f = a[r][col] / a[col][col];
          if (!f) continue;
          for (let c = col; c < n; c++) a[r][c] -= f * a[col][c];
          x[r] -= f * x[col];
        }
      }
      return x.map((v, i) => v / a[i][i]);
    };
    const cx = solve(ata, atbx);
    const cy = solve(ata, atby);
    if (!cx || !cy) continue;
    const ctrl = cx.map((v, i) => ({ x: v, y: cy[i] }));
    let maxDev = 0;
    for (let s = 0; s < m; s++) {
      const p = evaluate(ctrl, (s * n) / m);
      maxDev = Math.max(maxDev, Math.hypot(p.x - samples[s].x, p.y - samples[s].y));
    }
    if (maxDev <= tol) return { ctrl, maxDev };
  }
  return null;
}

/** The fitted B-spline stroked as cubic beziers: one continuous curve, no segment of it a straight line. */
export function pathBSpline(ctx: CanvasRenderingContext2D, ctrl: Pt[]) {
  const n = ctrl.length;
  if (n < 4) return;
  const at = (i: number) => ctrl[((i % n) + n) % n];
  const p0 = { x: (at(-1).x + 4 * at(0).x + at(1).x) / 6, y: (at(-1).y + 4 * at(0).y + at(1).y) / 6 };
  ctx.moveTo(p0.x, p0.y);
  for (let i = 0; i < n; i++) {
    const b0 = at(i - 1);
    const b1 = at(i);
    const b2 = at(i + 1);
    const b3 = at(i + 2);
    const c1 = { x: (2 * b1.x + b2.x) / 3, y: (2 * b1.y + b2.y) / 3 };
    const c2 = { x: (b1.x + 2 * b2.x) / 3, y: (b1.y + 2 * b2.y) / 3 };
    const p3 = { x: (b1.x + 4 * b2.x + b3.x) / 6, y: (b1.y + 4 * b2.y + b3.y) / 6 };
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p3.x, p3.y);
  }
  ctx.closePath();
}

/** One smooth cubic through the points (Catmull-Rom to bezier handles). No straight segments. */
export function pathThrough(ctx: CanvasRenderingContext2D, pts: Pt[], closed: boolean, tension = 1) {
  const n = pts.length;
  if (n < 3) return;
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  ctx.moveTo(pts[0].x, pts[0].y);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + ((p2.x - p0.x) / 6) * tension, y: p1.y + ((p2.y - p0.y) / 6) * tension };
    const c2 = { x: p2.x - ((p3.x - p1.x) / 6) * tension, y: p2.y - ((p3.y - p1.y) / 6) * tension };
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
  }
  if (closed) ctx.closePath();
}

/** The horizontal span of a closed ring at height y: the crown's own width there, or null. */
export function spanAtY(ring: Pt[], y: number): { x0: number; x1: number } | null {
  let lo = Infinity;
  let hi = -Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
      const t = (y - a.y) / (b.y - a.y);
      const x = a.x + (b.x - a.x) * t;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
  }
  return lo < hi ? { x0: lo, x1: hi } : null;
}

export type Crown = {
  fdi: number;
  /** the proposed crown form, which is what the panel draws */
  ring: Pt[];
  /** the traced contour this proposal was fitted to, drawn only when the crown is refused or has no form */
  measured: Pt[];
  /** false when this crown is drawn as its own trace because there is no proposal for it */
  proposed: boolean;
  refused: boolean;
  /** the row state's own words when this crown's number may not be printed; null when it may */
  numberWithheldReason?: string | null;
  /** why no form is drawn for this crown, in the row state's own words where the row state refuses it */
  notDrawnReason?: string | null;
  /** the detection's verdict on the contour this crown came from, carried through to the width mark and the expansion */
  widthVerification: WidthVerification;
  /** unit vector along the tooth's own long axis, pointing to the incisal edge */
  normal: Pt;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  cx: number;
  cy: number;
  axis: Pt;
  incisal: Pt;
  cervical: Pt;
  height: number;
  width: number;
  axisLength: number;
  kind: "central" | "lateral" | "canine" | "other";
  /** which ends of the form the frame does not show, so the outline there is broken instead of solid */
  truncated: { cervical: boolean; incisal: boolean };
  /** the fitted box the form was placed in, kept so the corner asymmetry can be set once the midline is known */
  formFit: CrownFit | null;
  /**
   * The control polygon of a ring that came from a hand edit rather than a fit, so a caller that edits a ring can keep the
   * polygon it was edited with. The panel never fills it in: every ring it draws comes from a fit, and writing a fitted
   * polygon here would claim a hand edit that did not happen.
   */
  ctrl?: Pt[] | null;
  /** the crown's height is anatomical, not measured: the frame never resolved its cervical margin */
  unresolvedHeight: boolean;
  /** too little of this crown is in the frame for a form to be anything but invention, so none is drawn */
  tooTruncated: boolean;
  /**
   * The fitted lean is at the limit the fit accepts, so the angle drawn is the most the fit will believe rather than the
   * tooth's measured lean. The form is still drawn, at that angle: refusing the number, keeping the drawing, naming the tier.
   */
  /** the lean estimate did not survive being traced again: drawn at the estimate, marked, never reported as a number */
  leanUnresolved: boolean;
  /** the tilt estimate in the frame's own coordinates, before any midline correction; measured from the walls */
  tiltEstimateDeg: number;
  /** the principal-axis estimate, kept as a cross-check on the wall estimate rather than as the number */
  tiltMomentDeg: number;
  /** the same estimate measured from the dental midline, which is what decides whether it is believable */
  tiltFromMidlineDeg: number;
  /** a long axis so far from the midline that the mask, not the tooth, is what leans: no form is drawn */
  maskUnusable: boolean;
  /** the shape the fit asked for is outside what this tooth type can be: no form is drawn, its trace is */
  shapeImplausible: boolean;
  /** where the widest point was taken from: the traced contour, or the anatomy table */
  shapeFromTrace: boolean;
  /** the widest point actually drawn, share of the crown height above the incisal edge */
  widestAtUsed: number;
  /** what the anatomy table would have used, for the disagreement */
  widestAtTable: number;
  /** how far the measured widest point moved when the contour was redrawn; null when it could not be measured */
  widestSpread: number | null;
  /** highest point of visible enamel on this tooth, source px; null when the caller did not supply one */
  enamelTop: number | null;
  /** true when that point is the trace's box top standing in for the detection's value */
  enamelTopProvisional: boolean;
  /** full spread of the tilt estimate over redrawn contours, degrees; the tilt is only a measurement if this is small */
  tiltSpread: number | null;
  /** outside the design set (FDI 11-23): drawn as its own trace, never as a form */
  outsideDesignSet: boolean;
  /** the top and bottom of the part of the crown the frame actually shows */
  visibleTop: number;
  visibleBottom: number;
  /** what this crown was built from, so it can be rebuilt once the midline is known */
  contour: Pt[];
  cervicalFlag: boolean;
};

/**
 * The silhouette of each tooth type, as shares of its own height and width. This is the drawing's proposal and it comes
 * from anatomy, not from the trace: a central is a tapered shield whose sides converge to a narrower neck, widest near the
 * junction of the middle and incisal thirds, with a domed incisal edge; a lateral is narrower and more rounded; a canine
 * comes to a point with a distal slope. The measured width and height only set the scale and the placement.
 */
/** The lean the fit will believe, in degrees. crownShape clamps to this; within half a degree of it the drawn angle is the clamp. */
/* the tilt clamp itself lives in crownShape.fitCrown: a ragged mask must not be able to send the form sideways */

const ANATOMY: Record<
  Crown["kind"],
  {
    widestAt: number;
    edgeHalf: number;
    taper: number;
    dome: number;
    ratio: number;
    edgeExp: number;
    shearGain: number;
    waistAt: number;
    waistDepth: number;
    waistSpread: number;
    /** what this tooth type can plausibly be: a shape outside this envelope is not resolved and is not drawn as a form */
    limits: ShapeLimits;
  }
> = {
  // ratio = width over height for that tooth type. It sets the height from the measured width, so a crown whose margin is
  // hidden does not get squeezed into a box shaped by the part of it the frame happens to show.
  // The shape numbers for all three types are fitted to his own drawings, not taken from a textbook. Two of his plates
  // carry outlines: image-d4acdf68, six white outlines on one arch, and image-b073d815, nine coloured ones on another. The
  // fit compares the form's own rendered width profile, measured through this code path so the ring smoothing is inside it,
  // with the profile he draws at six heights from the cervical end to the incisal edge.
  // Sample sizes, because they are small and it matters: 4 centrals (both centrals of the white plate, and the two on the
  // coloured plate that straddle the middle of the photograph), 1 lateral (the crown immediately mesial to a central on the
  // coloured plate), 2 canines (the two narrowest, at the ends of that arch). The lateral rests on a single drawing.
  // What the fit says: his incisal edge is broad and nearly flat across and turns down only at the corners (edgeExp 2.8 on
  // a central), his necks are much narrower than the table held (taper 0.35 central, 0.50 canine), and his canines are not
  // the sharp point the old constants assumed: a narrow neck, a shallow cusp and a comparatively broad incisal end
  // (edgeHalf 0.60, dome 0.08, edgeExp 1.2). Worst residual against his line, in points of the crown width: 6 to 11 on the
  // centrals and the lateral, 7 to 10 on the canines.
  // The waist term is small on purpose. His white-plate centrals narrow to 0.90 and 0.86 of their widest width at six
  // tenths of the height and widen again toward the edge, which is the shape a single bell cannot make; his coloured-plate
  // centrals read 0.99 and 0.97 there, with no waist at all. The fitted depth of 0.04 is what the four drawings support
  // between them, and the form still reads 0.96 where the white plate draws 0.86.
  // Not fitted here: the width-to-height ratio, the corner shear and the mesial asymmetry, which need more drawings than
  // these three plates carry.
  central: { widestAt: 0.52, edgeHalf: 0.88, taper: 0.35, dome: 0.08, ratio: 0.8, edgeExp: 2.8, shearGain: 0.22, waistAt: 0.31, waistDepth: 0.04, waistSpread: 0.16,
    limits: { widestAt: [0.30, 0.72], edgeHalf: [0.70, 0.97], taper: [0.15, 0.48], dome: [0.02, 0.22], edgeExp: [1.6, 3.0] } },
  lateral: { widestAt: 0.28, edgeHalf: 0.85, taper: 0.31, dome: 0.14, ratio: 0.73, edgeExp: 2.2, shearGain: 0.14, waistAt: 0.27, waistDepth: 0.01, waistSpread: 0.16,
    limits: { widestAt: [0.22, 0.72], edgeHalf: [0.62, 0.95], taper: [0.12, 0.50], dome: [0.03, 0.26], edgeExp: [1.3, 3.0] } },
  canine: { widestAt: 0.38, edgeHalf: 0.60, taper: 0.50, dome: 0.08, ratio: 0.76, edgeExp: 1.1, shearGain: 0.55, waistAt: 0.41, waistDepth: 0.00, waistSpread: 0.16,
    limits: { widestAt: [0.18, 0.65], edgeHalf: [0.25, 0.80], taper: [0.22, 0.65], dome: [0.02, 0.38], edgeExp: [0.85, 2.8] } },
  other: { widestAt: 0.38, edgeHalf: 0.8, taper: 0.16, dome: 0.12, ratio: 0.82, edgeExp: 2.0, shearGain: 0.2, waistAt: 0.4, waistDepth: 0.06, waistSpread: 0.16,
    limits: { widestAt: [0.10, 0.90], edgeHalf: [0.40, 0.99], taper: [0.02, 0.60], dome: [0.00, 0.40], edgeExp: [0.85, 3.0] } },
};

function kindOf(fdi: number): Crown["kind"] {
  const t = fdi % 10;
  if (t === 1) return "central";
  if (t === 2) return "lateral";
  if (t === 3) return "canine";
  return "other";
}

/**
 * The crown as the drawing needs it: a proposed crown form placed on the measured crown, its box, its own long axis and
 * the two ends of that axis.
 *
 * The contour is not the outline. It supplies the tooth's position and extent - where the crown sits, how wide it is, how
 * tall from the gingival margin to the incisal edge, which way it leans - and the outline is a crown form of that tooth's
 * own type fitted to those numbers: a central, a lateral and a canine each taper and dome differently. That is what the
 * reference plates draw, and it is why they read as teeth rather than as traced boxes. A refused crown gets no proposal
 * and is not drawn at all: no outline, no dashed trace, no faint version. The refusal is a row in the expansion by FDI.
 */
export function crownOf(
  fdi: number,
  contour: Pt[],
  sigmaPx: number,
  refused = false,
  cervicalTruncated = false,
  mesial = 0,
  enamelTopY: number | null = null,
  enamelTopFromTrace = false,
  rollDeg = 0,
  widthVerification: WidthVerification = "unverified",
): Crown | null {
  if (!contour || contour.length < 5) return null;
  const measured = smoothRing(resampleClosed(contour, 288), sigmaPx);
  const kind = kindOf(fdi);
  const fit = refused || kind === "other" || !inDesignSet(fdi) ? null : fitCrown(contour);
  let ring = measured;
  let proposed = false;
  let placedFit: Crown["formFit"] = null;
  let unresolvedHeight = false;
  let tooTruncated = false;
  let leanUnresolved = false;
  let tiltSpread: number | null = null;
  let tiltEstimate = 0;
  let tiltMoment = 0;
  let tiltFromMidline = 0;
  let maskUnusable = false;
  let shapeImplausible = false;
  let shapeFromTrace = false;
  let widestAtUsed = 0;
  let widestAtTable = 0;
  let widestSpread: number | null = null;
  if (fit) {
    // the form is placed inside the measured crown exactly: width from the contacts, height from the gingival margin to
    // the incisal edge. Its proportions are not "corrected" here, because a corrected height is a proposal growing into
    // the lip or over the lower teeth, which is a line in the wrong place.
    // the form's proportions come from the tooth type, not from the trace: reading the widest point and the edge width
    // off a boxy contour reproduces the box. The trace supplies position and extent; the type supplies the shape.
    // SHAPE FROM ANATOMY, SIZE FROM MEASUREMENT. The contour sets position, width, height and lean; the silhouette is
    // what that tooth type looks like. Nothing about the silhouette is read off the trace, because the trace is a box
    // and following it is what produced boxes: the form tapers to its neck even where the trace does not.
    // the measured height is a lower bound wherever the frame did not resolve the cervical margin, so the form takes the
    // anatomical height for the measured width when that is taller, and the part above the measured crown is drawn as not
    // resolved rather than as a solid edge
    const anat = ANATOMY[kind];
    // the frame reports no crown height for these teeth: what it traced is the VISIBLE part of the crown, and its top edge
    // is the lip, not the gingival margin. So the height comes from the tooth type at the measured width, anchored on the
    // incisal edge, and everything above the visible crown is drawn as not resolved. This is not a correction to a
    // measurement: there is no measurement of the crown's height here to correct.
    const formH = fit.w / anat.ratio;
    const grown = Math.max(0, formH - fit.h);
    unresolvedHeight = grown > Math.max(2, fit.h * 0.02);
    // the form is drawn whatever share of the crown the frame resolved: a capture that cannot measure is not a reason to
    // stop drawing, it is a reason to say on the panel which parts are measured and which are proposed. What is forbidden
    // is a number that was not measured, not the drawing.
    {
      const base = unresolvedHeight ? { ...fit, h: formH, cy: fit.cy + (fit.h - formH) / 2 } : { ...fit };
      // the lean comes from the two side walls, which are the best-detected part of a contour, rather than from a principal
      // axis that takes the lip in with everything else. The moments estimate is kept as a cross-check.
      const wallLean = wallTiltDeg(contour);
      tiltMoment = fit.tiltPrincipalDeg;
      tiltEstimate = wallLean === null ? tiltMoment : wallLean;
      base.tiltDeg = tiltEstimate;
      // measured from the dental midline, not from the image edge: a rolled head rotates every crown by the same amount,
      // and that shared rotation is not lean
      tiltFromMidline = tiltEstimate - rollDeg;
      // a long axis more than twenty degrees off the midline is a mask that took in the lip rather than a tooth that leans,
      // and that belongs to the trace tier instead of being drawn as a lean
      maskUnusable = Math.abs(tiltFromMidline) > 20;
      if (!maskUnusable) {
        // where the trace itself puts the widest point, with its own repeatability. Anything about the silhouette the frame
        // can show comes from the measurement; the table only supplies what the frame cannot. The widest point of a visible
        // crown is a turning point in its width profile, well below the lip, so it needs neither the margin nor a scale.
        const shape = traceShape(contour, tiltEstimate, formH);
        widestAtTable = anat.widestAt;
        const prof = { ...anat, mesial };
        if (shape && !shape.cutByTop && shape.widestSpread < 0.05) {
          prof.widestAt = shape.widestAt;
          shapeFromTrace = true;
        }
        widestSpread = shape ? shape.widestSpread : null;
        widestAtUsed = prof.widestAt;
        // the numbers are fitted, but a fit is not a licence: a shape outside what this tooth type can be is not drawn as a
        // form. Drawing it would state a wrong shape with the panel's full confidence, which is worse than saying the shape
        // is unresolved and leaving the trace.
        shapeImplausible = !shapeWithinLimits(prof, anat.limits);
        if (!shapeImplausible) {
          // the tilt the form is drawn at: the principal-axis estimate, refined inside a two-degree window
          const refined = refineTilt(base, kind as CrownKind, prof, measured);
          // the estimate has to survive being traced again: a tilt that moves more than three degrees under a pixel or two of
          // tracing noise is not a measurement, whatever it does to the drawing
          tiltSpread = wallLean === null ? tiltSpreadDeg(contour) : wallTiltSpreadDeg(contour);
          const formFit = { ...base, tiltDeg: refined.tiltDeg };
          const poly = crownPoly(formFit, kind as CrownKind, 16, prof);
          if (poly.length > 8) {
            ring = smoothRing(resampleClosed(poly, 288), sigmaPx);
            proposed = true;
            placedFit = formFit;
            // the mark means UNSTABLE: a tilt whose stability cannot be measured at all is not a measurement either
            leanUnresolved = tiltSpread === null || tiltSpread > 3;
          }
        }
      }
      // past this share the form is mostly proposal, which the caption says in words rather than hiding
      tooTruncated = grown > formH * 0.4;
    }
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  let sx = 0;
  let sy = 0;
  for (const p of ring) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
    sx += p.x;
    sy += p.y;
  }
  const cx = sx / ring.length;
  const cy = sy / ring.length;
  // the tooth's own long axis: the line through the crown's own width midpoints, height by height. A principal-component
  // direction is wrong on an incisor, because an anterior crown is wider than it is tall, so the major axis of the shape
  // is horizontal and the "long axis" would be drawn across the tooth.
  const mids: { y: number; x: number }[] = [];
  for (let y = y0 + 2; y <= y1 - 2; y += 2) {
    const sp = spanAtY(ring, y);
    if (sp) mids.push({ y, x: (sp.x0 + sp.x1) / 2 });
  }
  let axis = { x: 0, y: 1 };
  if (mids.length >= 4) {
    const my = mids.reduce((a, m) => a + m.y, 0) / mids.length;
    const mx = mids.reduce((a, m) => a + m.x, 0) / mids.length;
    let num = 0;
    let den = 0;
    for (const m of mids) {
      num += (m.y - my) * (m.x - mx);
      den += (m.y - my) * (m.y - my);
    }
    const slope = den > 0 ? num / den : 0;
    const len = Math.hypot(slope, 1);
    axis = { x: slope / len, y: 1 / len };
  }
  if (axis.y < 0) axis = { x: -axis.x, y: -axis.y };
  // the two ends of the crown along that axis: the means of the points nearest each end, so a single stray point or a
  // cusp tip does not drag the arc
  let pmin = Infinity;
  let pmax = -Infinity;
  for (const p of ring) {
    const t = (p.x - cx) * axis.x + (p.y - cy) * axis.y;
    if (t < pmin) pmin = t;
    if (t > pmax) pmax = t;
  }
  const span = pmax - pmin;
  const near = (target: number) => {
    let mx = 0;
    let my = 0;
    let c = 0;
    for (const p of ring) {
      const t = (p.x - cx) * axis.x + (p.y - cy) * axis.y;
      if (Math.abs(t - target) < span * 0.1) {
        mx += p.x;
        my += p.y;
        c += 1;
      }
    }
    return c ? { x: mx / c, y: my / c } : { x: cx + axis.x * target, y: cy + axis.y * target };
  };
  return {
    fdi,
    ring,
    measured,
    proposed,
    refused,
    widthVerification,
    normal: { x: -axis.y, y: axis.x },
    x0,
    x1,
    y0,
    y1,
    cx,
    cy,
    axis,
    incisal: near(pmax),
    cervical: near(pmin),
    height: y1 - y0,
    width: x1 - x0,
    axisLength: span,
    kind: kindOf(fdi),
    truncated: { cervical: cervicalTruncated || unresolvedHeight, incisal: false },
    formFit: proposed ? placedFit : null,
    unresolvedHeight: proposed && unresolvedHeight,
    tooTruncated,
    leanUnresolved,
    tiltEstimateDeg: tiltEstimate,
    tiltMomentDeg: tiltMoment,
    tiltFromMidlineDeg: tiltFromMidline,
    maskUnusable,
    shapeImplausible,
    shapeFromTrace,
    widestAtUsed,
    widestAtTable,
    widestSpread,
    enamelTop: enamelTopFromTrace ? Math.min(...measured.map((q) => q.y)) : enamelTopY,
    enamelTopProvisional: enamelTopFromTrace,
    tiltSpread,
    outsideDesignSet: !inDesignSet(fdi),
    visibleTop: fit ? fit.cy - fit.h / 2 : y0,
    visibleBottom: fit ? fit.cy + fit.h / 2 : y1,
    contour,
    cervicalFlag: cervicalTruncated,
  };
}

/**
 * The design set: the six front crowns, FDI 11 to 23. A tooth outside it is drawn as its own trace and never as a form -
 * the form is a proposal about a front crown, and drawing one on a first premolar would put a design on a tooth nobody
 * asked to design.
 */
export const DESIGN_SET = [11, 12, 13, 21, 22, 23];
function inDesignSet(fdi: number): boolean {
  return DESIGN_SET.includes(fdi);
}

/**
 * Cut a closed ring at one height into runs that each lie entirely above or below it. Used to draw the outline solid over
 * enamel the photograph shows and broken above it: the break has to happen where the enamel ends, on the two walls, not
 * as a horizontal cut across the crown.
 */
function cutRuns(ring: Pt[], yLevel: number): { pts: Pt[]; below: boolean }[] {
  const n = ring.length;
  const seq: { p: Pt; below: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const ab = a.y >= yLevel, bb = b.y >= yLevel;
    seq.push({ p: a, below: ab });
    if (ab !== bb) {
      const t = (yLevel - a.y) / (b.y - a.y);
      const c = { x: a.x + t * (b.x - a.x), y: yLevel };
      seq.push({ p: c, below: ab });
      seq.push({ p: c, below: bb });
    }
  }
  const runs: { pts: Pt[]; below: boolean }[] = [];
  for (const s of seq) {
    const last = runs[runs.length - 1];
    if (last && last.below === s.below) last.pts.push(s.p);
    else runs.push({ pts: [s.p], below: s.below });
  }
  if (runs.length > 1 && runs[0].below === runs[runs.length - 1].below) {
    const last = runs.pop() as { pts: Pt[]; below: boolean };
    runs[0].pts = [...last.pts, ...runs[0].pts];
  }
  return runs;
}

/** The photograph, dimmed and slightly desaturated, so white line work reads over enamel without competing with it. */
export function drawPhoto(ctx: CanvasRenderingContext2D, img: CanvasImageSource, style: PanelStyle) {
  const p = style.photo;
  ctx.save();
  ctx.filter = `saturate(${p.saturate}) brightness(${p.brightness}) contrast(${p.contrast})`;
  ctx.drawImage(img, 0, 0, style.width, style.height);
  ctx.restore();
}

/**
 * A crown is drawn only when the design covers it and the detection gave a verdict to draw it. An outline is a finding, so
 * the panel draws findings and leaves the photograph alone where it has none: no outline, no dashed trace, no faint
 * version, nothing on the tooth. The reason is in the expansion by FDI, so nothing is lost by leaving it bare.
 */
export function crownIsDrawn(c: Crown): boolean {
  return (
    c.proposed &&
    !c.outsideDesignSet &&
    !c.refused &&
    !c.maskUnusable &&
    !c.shapeImplausible &&
    c.widthVerification === "verified"
  );
}

/** One crown's outline: a single smooth closed curve at constant weight, with a faint dark edge so it holds on enamel. */
export function drawOutline(ctx: CanvasRenderingContext2D, c: Crown, style: PanelStyle) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // no branch for a crown the panel does not draw: a refused or unproposed crown is drawn as nothing at all, and the
  // dashed trace that used to stand in for it is gone rather than left here for a caller to reach. The only caller is
  // renderPanel, and it passes drawn crowns only, so this is the one path and it has nothing to fall back to.
  if (!crownIsDrawn(c)) {
    ctx.restore();
    return;
  }
  ctx.strokeStyle = style.colours.outline;
  ctx.lineWidth = style.lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = style.lineWidth * 0.8;
  // the ring is already resampled and smoothed, so it is drawn as it is. Drawing the fitted B-spline's control polygon
  // instead rounded the neck away and gave back the box: the curve followed the control points, not the crown.
  const stroke = () => {
    ctx.beginPath();
    pathThrough(ctx, c.ring, true, 0.9);
    ctx.stroke();
  };
  const dash = [style.lineWidth * 3.4, style.lineWidth * 2.8];
  const strokeRun = (pts: Pt[], solid: boolean, clip?: [number, number, number, number]) => {
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip[0], clip[1], clip[2], clip[3]);
      ctx.clip();
    }
    ctx.globalAlpha = solid ? 1 : 0.5;
    ctx.setLineDash(solid ? [] : dash);
    ctx.beginPath();
    pathThrough(ctx, pts, false, 0.9);
    ctx.stroke();
    ctx.restore();
  };
  // a form is solid only over enamel the photograph actually shows. Above the highest point on THIS tooth where enamel is
  // visible the outline is broken: a solid line up there asserts a gum line the frame never resolved, which is the same
  // defect as printing a height. Where the caller supplied no such point, nothing is known about this tooth's gum, so the
  // whole outline is broken rather than guessed.
  // SOLID MEANS VERIFIED, DASHED MEANS NOT, with one exception the other way: the incisal edge is always solid, because it
  // is the one thing this panel measures. So the outline is solid from the incisal edge up to the highest visible enamel
  // point, and broken above it - and where no enamel point was supplied the incisal edge is still solid, with everything
  // above it broken, because nothing else about that crown is verified.
  const incisalSolidY = c.y1 - Math.max(2, c.height * 0.1);
  const topY = c.enamelTop === null ? incisalSolidY : Math.min(c.enamelTop, incisalSolidY);
  // the form is built to the tooth type's height at the measured width, which on a frame where the lip covers the margin
  // can be most of a crown taller than the part the photograph shows. Drawing all of it put an outline and its anatomy on
  // the upper lip and doubled the apparent height of those crowns; a reader who called that wrong was right.
  // and it stops there. No stub, no dashes, nothing across the crown above that line: a flat broken line over a crown
  // reads as a gingival margin, and the margin being unknown is the one thing this panel must not imply. An open top
  // cannot be misread - it says the drawing stops where the photograph stops - and the expansion carries the height.
  const runs = cutRuns(c.ring, topY);
  // the incisal end can still run off the picture, and that end is broken too
  const solidParts: Pt[][] = [];
  for (const r of runs) {
    if (!r.below) continue;
    if (!c.truncated.incisal) solidParts.push(r.pts);
    else for (const q of cutRuns(r.pts, c.visibleBottom)) if (!q.below) solidParts.push(q.pts);
  }
  for (const pts of solidParts) strokeRun(pts, true);
  ctx.restore();
}

/** A fine line inside the crown, used for every piece of surface anatomy. */
function fineLine(ctx: CanvasRenderingContext2D, pts: Pt[], style: PanelStyle, alpha: number) {
  ctx.save();
  ctx.strokeStyle = style.colours.anatomy;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(0.6, style.lineWidth * 0.3);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  if (pts.length === 2) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    pathThrough(ctx, pts, false);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * The crown's surface anatomy, drawn inside the outline and scaled to the crown's own width at each height: the two
 * labial lobes with their rounded apex, the incisal mamelons, and the mesial marginal ridge. A central carries the full
 * set; a lateral carries its single long labial line with the short fork at the cervical third; a canine carries the
 * labial ridge that runs to its cusp. Nothing is drawn outside the contour.
 */
export function drawAnatomy(ctx: CanvasRenderingContext2D, c: Crown, style: PanelStyle, midline: number) {
  // in the tooth's own frame: f runs from the cervical end to the incisal end along the long axis, u across the crown
  // between its two walls at that height, so the anatomy follows a tilted tooth and never leaves the outline
  const at = (f: number) => spanAtT(c, f);
  // quieter than the boundary: the outline is a finding, the surface lines are a description of it
  const alpha = 0.34;
  ctx.save();
  ctx.beginPath();
  pathThrough(ctx, c.ring, true);
  ctx.clip();
  // the anatomy is laid out in the crown's own frame, which runs the whole proposed height, and only the part the frame
  // shows may be drawn: the same line the outline goes broken at stops the anatomy too
  const shownTop =
    c.enamelTop === null ? c.y1 - Math.max(2, c.height * 0.1) : Math.min(c.enamelTop, c.y1 - Math.max(2, c.height * 0.1));
  ctx.beginPath();
  ctx.rect(0, shownTop, style.width, style.height - shownTop);
  ctx.clip();

  // the crown's widest point: the lobes are placed against it, not against the (narrower) width at the incisal third,
  // which is what keeps them wide and reading as lobes instead of pinching into a leaf
  let halfMax = 0;
  for (let f = 0.1; f <= 0.9; f += 0.1) {
    const s = at(f);
    if (s) halfMax = Math.max(halfMax, (s.v1 - s.v0) / 2);
  }
  const mid = (f: number) => {
    const s = at(f);
    return s ? { c: (s.v0 + s.v1) / 2, half: (s.v1 - s.v0) / 2 } : null;
  };
  const lobe = (f: number, u: number): Pt | null => {
    const m = mid(f);
    if (!m) return null;
    // u is the share of the crown's own width at this height: 0.1 is a tenth in from one wall, 0.9 a tenth in from the
    // other. Measuring against the width here, not against the widest width, is what keeps the anatomy inside a crown
    // that narrows: against the widest width the lobes pinched to a steeple in the middle.
    const v = m.c + (u - 0.5) * 2 * m.half;
    return {
      x: c.cervical.x + c.axis.x * (f * c.axisLength) + c.normal.x * v,
      y: c.cervical.y + c.axis.y * (f * c.axisLength) + c.normal.y * v,
    };
  };
  const poly = (spec: [number, number][]): Pt[] => {
    const out: Pt[] = [];
    for (const [f, u] of spec) {
      const p = lobe(f, u);
      if (p) out.push(p);
    }
    return out;
  };

  if (c.kind === "central" || c.kind === "lateral") {
    // the two labial lobes: apexes just above the middle, the legs splaying down and out to the incisal corners
    // each lobe is one arch: up its outer edge to its own apex, back down its inner edge. Two arches, not one V.
    // the outer leg runs close to the wall all the way up, so the lobe line reads as following the outline rather than
    // converging on the middle of the crown
    const arch: [number, number][] = [
      [0.97, 0.1], [0.86, 0.13], [0.7, 0.18], [0.55, 0.25], [0.42, 0.33],
      [0.55, 0.34], [0.7, 0.3], [0.86, 0.27], [0.97, 0.25],
    ];
    fineLine(ctx, poly(arch), style, alpha);
    fineLine(ctx, poly(arch.map(([f, u]) => [f, 1 - u] as [number, number])), style, alpha);
    // a second, smaller pair inside them, and a fine line down each lobe's outer wall: the reference draws the surface as
    // a set of close lines, not as two heavy strokes
    const inner: [number, number][] = [
      [0.97, 0.26], [0.86, 0.3], [0.72, 0.36], [0.58, 0.44], [0.5, 0.48],
      [0.62, 0.5], [0.78, 0.46], [0.9, 0.42], [0.97, 0.4],
    ];
    fineLine(ctx, poly(inner), style, alpha * 0.85);
    fineLine(ctx, poly(inner.map(([f, u]) => [f, 1 - u] as [number, number])), style, alpha * 0.85);
    fineLine(ctx, poly([[0.9, 0.14], [0.6, 0.2], [0.34, 0.26]]), style, alpha * 0.6);
    fineLine(ctx, poly([[0.9, 0.86], [0.6, 0.8], [0.34, 0.74]]), style, alpha * 0.6);
    // the short stroke across the cervical third, which the reference carries on every anterior
    fineLine(ctx, poly([[0.2, 0.26], [0.2, 0.74]]), style, alpha * 0.8);
  }
  if (c.kind === "central") {
    // the incisal mamelons: three short strokes standing off the incisal edge
    for (const u of [0.4, 0.45, 0.5, 0.55, 0.6]) fineLine(ctx, poly([[0.97, u], [0.87, u]]), style, alpha * 0.8);
    // the mesial marginal ridge, on the side facing the midline
    const mesial = c.cx < midline ? 0.13 : 0.87;
    fineLine(ctx, poly([[0.3, mesial], [0.62, mesial]]), style, alpha * 0.75);
  }
  if (c.kind === "lateral") {
    // one long labial line with the short fork at the cervical third, as the reference draws a lateral
    fineLine(ctx, poly([[0.2, 0.5], [0.45, 0.47], [0.7, 0.44], [0.9, 0.42]]), style, alpha);
    fineLine(ctx, poly([[0.42, 0.5], [0.5, 0.36], [0.6, 0.28]]), style, alpha * 0.8);
  }
  if (c.kind === "canine") {
    // the labial ridge running from the cervical third to the cusp, and the two short strokes either side of it
    fineLine(ctx, poly([[0.14, 0.5], [0.4, 0.5], [0.66, 0.5], [0.88, 0.5]]), style, alpha);
    fineLine(ctx, poly([[0.42, 0.34], [0.6, 0.3], [0.74, 0.3]]), style, alpha * 0.7);
    fineLine(ctx, poly([[0.42, 0.66], [0.6, 0.7], [0.74, 0.7]]), style, alpha * 0.7);
  }
  ctx.restore();
}

/** The crown's width at fraction f of its long axis: the span between its two walls in the tooth's own frame. */
export function spanAtT(c: Crown, f: number): { v0: number; v1: number } | null {
  const u = f * c.axisLength;
  let lo = Infinity;
  let hi = -Infinity;
  const n = c.ring.length;
  const proj = (p: Pt) => ({
    u: (p.x - c.cervical.x) * c.axis.x + (p.y - c.cervical.y) * c.axis.y,
    v: (p.x - c.cervical.x) * c.normal.x + (p.y - c.cervical.y) * c.normal.y,
  });
  for (let i = 0; i < n; i++) {
    const a = proj(c.ring[i]);
    const b = proj(c.ring[(i + 1) % n]);
    if ((a.u <= u && b.u > u) || (b.u <= u && a.u > u)) {
      const t = (u - a.u) / (b.u - a.u);
      const v = a.v + (b.v - a.v) * t;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  return lo < hi ? { v0: lo, v1: hi } : null;
}

/**
 * The two marks the reference carries on every crown: a short red stroke along the incisal edge, and a short dark dash
 * above the cervical margin at the zenith. They are drawn from the crown's own frame, so they follow a tilted tooth.
 */
export function drawMarks(ctx: CanvasRenderingContext2D, c: Crown, style: PanelStyle) {
  if (!c.proposed) return;
  const span = (f: number) => spanAtT(c, f);
  const at = (f: number, u: number, out = 0): Pt | null => {
    const s = span(f);
    if (!s) return null;
    const v = s.v0 + (s.v1 - s.v0) * u;
    return {
      x: c.cervical.x + c.axis.x * (f * c.axisLength) + c.normal.x * v + c.axis.x * out,
      y: c.cervical.y + c.axis.y * (f * c.axisLength) + c.normal.y * v + c.axis.y * out,
    };
  };
  ctx.save();
  ctx.lineCap = "round";
  // no per-crown mark and no second copy of the edge: the contour IS the traced edge on this panel, so a curve along it in
  // another colour draws the same shape twice and replaces the white bottom edge rather than sitting beside it. When the
  // proposal becomes a second shape on the page, an arc that differs from it earns its place; until then it is the outline
  // in green.
  // the dark dash above the zenith, only where the frame shows that margin
  if (c.truncated.cervical) {
    ctx.restore();
    return;
  }
  const z0 = at(-0.02, 0.38, -style.lineWidth * 2.2);
  const z1 = at(-0.02, 0.62, -style.lineWidth * 2.2);
  if (z0 && z1) {
    ctx.strokeStyle = style.colours.zenith;
    ctx.lineWidth = style.lineWidth * 1.6;
    ctx.beginPath();
    ctx.moveTo(z0.x, z0.y);
    ctx.lineTo(z1.x, z1.y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The lean mark: two short ticks across the ends of a crown whose fitted lean is at the fit's limit. It says the angle drawn
 * is the most the fit will believe, not the tooth's measured lean. It is a mark on the tooth, not on the panel, so one
 * leaning crown does not put a warning on its neighbours.
 */
export function drawLeanLimit(
  ctx: CanvasRenderingContext2D,
  c: Crown,
  style: PanelStyle,
  showTicks = true,
  contacts: ContactLine[] = [],
) {
  if (!c.leanUnresolved || !c.proposed || !showTicks) return;
  const half = Math.max(4, c.height * 0.045);
  const ticks = leanTickPositions(c, style, contacts);
  if (!ticks.length) return;
  ctx.save();
  ctx.strokeStyle = style.colours.zenith;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = style.lineWidth * 1.2;
  ctx.lineCap = "round";
  for (const t of ticks) {
    ctx.beginPath();
    ctx.moveTo(t.x - c.axis.x * half, t.y - c.axis.y * half);
    ctx.lineTo(t.x + c.axis.x * half, t.y + c.axis.y * half);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Where the two lean ticks go: at each side wall, inside it rather than on it, and clear of any contact line in the way.
 * A tick on a shared wall would sit in the same column as the neighbour's outline and the contact line, and nothing on the
 * panel would say which of the three the blue belongs to, so the tick moves to the far side of the line by the two
 * strokes' half-widths plus a pixel of air. The gap is computed from the marks, never guessed at, and it is a function of
 * its own so a harness can assert the separation without reading the pixels.
 */
export function leanTickPositions(c: Crown, style: PanelStyle, contacts: ContactLine[] = []): Pt[] {
  const span = spanAtT(c, 0.78);
  if (!span) return [];
  const inset = Math.max(2.5, style.lineWidth * 1.6);
  const clearance = (style.lineWidth * 1.2) / 2 + Math.max(1.2, style.lineWidth * 0.7) / 2 + 2;
  const segments = contactSegments(contacts, [c]);
  const out: Pt[] = [];
  // one short tick across each side wall in the incisal third, along the tooth's own axis: that is where the embrasure
  // opens and the walls stand clear of the contacts, so the mark touches neither the contacts nor the incisal line
  for (const v of [span.v0, span.v1]) {
    const wx = c.cervical.x + c.axis.x * (0.78 * c.axisLength) + c.normal.x * v;
    const y = c.cervical.y + c.axis.y * (0.78 * c.axisLength) + c.normal.y * v;
    const dir = c.cx >= wx ? 1 : -1;
    let x = wx + dir * inset;
    for (const seg of segments) if (Math.abs(seg.x - x) < clearance) x = seg.x + dir * clearance;
    out.push({ x, y });
  }
  return out;
}

/**
 * The fraction of the crown's axis, from the cervical end, where the ring it is drawn with is widest: the level the width
 * mark sits at. Read off the drawn ring, so it is the same question for a proposed form and for a bare trace.
 */
export function widestBand(c: Crown): number {
  let best = 0.4;
  let widest = -1;
  for (let i = 0; i <= 12; i++) {
    const f = 0.15 + (0.6 * i) / 12;
    const s = spanAtT(c, f);
    if (s && s.v1 - s.v0 > widest) {
      widest = s.v1 - s.v0;
      best = f;
    }
  }
  return best;
}

/**
 * NOT DRAWN ON THE PANEL any more: a crown whose width is unverified is not drawn at all, so the bar has nothing to sit
 * on. Kept because it is the record of what the mark was, and the mark itself is gone from the surface.
 *
 * The width mark: one short bar across the crown at its widest band, along the crown's own width, where the lean mark is
 * two ticks along its axis at each wall. It says this crown's width is traced but not verified against the enamel
 * boundary: the trace is not evidence of that edge, so the width drawn off it is a proposal's width, not a measurement.
 * A bar on the crown rather than a clause on the panel, so a reader sees which widths to distrust without reading
 * anything, and the expansion names the reason.
 */
export function drawWidthLimit(ctx: CanvasRenderingContext2D, c: Crown, style: PanelStyle, showTicks = true) {
  // outside the design set there is no design width to verify, and a crown the panel does not draw carries no mark at all:
  // the width state is a row in the expansion, which is where a state on a bare crown belongs
  if (c.outsideDesignSet || c.widthVerification === "verified" || !showTicks) return;
  const f = widestBand(c);
  const span = spanAtT(c, f);
  if (!span) return;
  ctx.save();
  ctx.strokeStyle = style.colours.verify;
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = style.lineWidth * 1.2;
  ctx.lineCap = "round";
  const at = (u: number): Pt => {
    const v = span.v0 + (span.v1 - span.v0) * u;
    return {
      x: c.cervical.x + c.axis.x * (f * c.axisLength) + c.normal.x * v,
      y: c.cervical.y + c.axis.y * (f * c.axisLength) + c.normal.y * v,
    };
  };
  const a = at(0.3);
  const b = at(0.7);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Each crown's long axis, inside its outline: the tilt its form was placed at, which is the line the lean ticks are drawn
 * parallel to. Short and subordinate, because it is the reference a lean is read against and not a finding of its own, and
 * ungraduated: the reference plates carry a ruler along this line because they have a scale in the frame, and this panel
 * has none to put on one. A crown with no form has no axis, and no lean to read off it.
 */
export function drawAxes(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  ctx.save();
  ctx.strokeStyle = style.colours.axis;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = Math.max(1.3, style.lineWidth * 0.62);
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  for (const c of crowns) {
    const from = { x: c.cervical.x + c.axis.x * c.axisLength * 0.25, y: c.cervical.y + c.axis.y * c.axisLength * 0.25 };
    const to = { x: c.cervical.x + c.axis.x * c.axisLength * 0.85, y: c.cervical.y + c.axis.y * c.axisLength * 0.85 };
    const capY = enamelCapY(c);
    ctx.save();
    ctx.beginPath();
    pathThrough(ctx, c.ring, true);
    ctx.clip();
    // the form is open at the top because the margin is unknown, so the axis has no visible end there either: it stops
    // where the enamel stops, like every other mark on the panel. Clipping to the ring alone is not enough, because the
    // ring runs up past the enamel line to the top of the crown's box.
    ctx.beginPath();
    ctx.rect(0, capY, style.width, style.height - capY);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * The highest point on this crown where the photograph shows enamel: the line nothing on this panel may be drawn above,
 * because the margin above it is unknown and a line there would imply one. One function, so every mark that has to stop
 * there stops at the same place.
 */
export function enamelCapY(c: Crown): number {
  const incisalSolidY = c.y1 - Math.max(2, c.height * 0.1);
  return c.enamelTop === null || c.enamelTop === undefined ? incisalSolidY : Math.min(c.enamelTop, incisalSolidY);
}

/**
 * A contact line: where two crowns meet, as the detection placed it. `x` and the band are in the frame's own pixels, and
 * `fdi` names the crowns whose walls the boundary was found on. The band is the rows the detector scored, not a measured
 * length of contact, so the line says where the boundary is and never how far it runs.
 */
export type ContactLine = { x: number; y0: number; y1: number; fdi: number[] };

/** A side of a drawn crown where the detection found no contact, and what it found instead. */
export type ContactGap = { fdi: number; side: "mesial" | "distal"; reason: "ridge" | "step" | "none" };

/**
 * The rows a contact line may cover: the band it was found over, held inside the drawn crowns it belongs to, so a line
 * never runs out of the crown that owns it. A boundary with no drawn crown on either side has no line.
 */
export function contactSegments(contacts: ContactLine[], crowns: Crown[]): ContactLine[] {
  const out: ContactLine[] = [];
  for (const line of contacts) {
    const own = crowns.filter((c) => crownIsDrawn(c) && line.fdi.includes(c.fdi));
    // a boundary needs both of its crowns on the page: a line with a drawn crown on one side and bare photograph on the
    // other floats on the gum with nothing to be a boundary with, and reads as an artifact of the drawing. The contact is
    // real and the expansion says so; the line is what waits for the neighbour.
    if (own.length < 2) continue;
    const y0 = Math.max(line.y0, Math.min(...own.map((c) => c.y0)) + 2);
    const y1 = Math.min(line.y1, Math.max(...own.map((c) => c.y1)) - 2);
    if (y1 - y0 < 6) continue;
    out.push({ x: line.x, y0, y1, fdi: line.fdi.filter((f) => own.some((c) => c.fdi === f)).sort((a, b) => a - b) });
  }
  return out;
}

/**
 * A vertical contact line in each interproximal: where the detection placed the boundary, and only as far as the band it
 * was scored over. Solid, so it is not the dotted midline, and in the guide's own colour so it never reads as an outline -
 * an outline is a finding about a tooth, and this is a boundary between two.
 */
export function drawContactLines(ctx: CanvasRenderingContext2D, contacts: ContactLine[], crowns: Crown[], style: PanelStyle) {
  const segments = contactSegments(contacts, crowns);
  if (!segments.length) return;
  ctx.save();
  ctx.strokeStyle = style.colours.midline;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = Math.max(1.2, style.lineWidth * 0.7);
  ctx.lineCap = "butt";
  for (const s of segments) {
    ctx.beginPath();
    ctx.moveTo(s.x, s.y0);
    ctx.lineTo(s.x, s.y1);
    ctx.stroke();
  }
  ctx.restore();
}

/** Every incisal edge point of a drawn crown: the ring points inside the incisal sixth of its height. */
export function incisalEdgePoints(c: Crown): Pt[] {
  const proj = c.ring.map((p) => (p.x - c.cx) * c.axis.x + (p.y - c.cy) * c.axis.y);
  let peak = 0;
  for (let i = 1; i < proj.length; i++) if (proj[i] > proj[peak]) peak = i;
  const cut = proj[peak] - c.height * 0.06;
  return c.ring.filter((_, i) => proj[i] >= cut);
}

/** Least squares through a set of points, as a slope and an intercept in panel pixels (y grows downwards). */
function fitLine(pts: Pt[]): { m: number; b: number } | null {
  const n = pts.length;
  if (n < 2) return null;
  const sx = pts.reduce((a, p) => a + p.x, 0);
  const sy = pts.reduce((a, p) => a + p.y, 0);
  const sxx = pts.reduce((a, p) => a + p.x * p.x, 0);
  const sxy = pts.reduce((a, p) => a + p.x * p.y, 0);
  const den = n * sxx - sx * sx;
  if (!den) return null;
  const m = (n * sxy - sx * sy) / den;
  return { m, b: (sy - m * sx) / n };
}

/**
 * The incisal line the panel draws, fitted by least squares to every incisal edge point of the crowns that are drawn - not
 * to two corners, because a line through two arbitrary corners is not a fit: choose different corners and the angle
 * changes. The span is the fit's own data, the leftmost edge point to the rightmost.
 *
 * Its angle is stated against this image's horizontal, because that is the only reference the frame carries. It is not a
 * clinical incisal plane: a cant in the clinical sense is measured against the interpupillary line or the facial midline,
 * and this view has no verified eye line to measure against.
 */
export function incisalPlaneFit(crowns: Crown[]): { m: number; b: number; count: number; x0: number; x1: number } | null {
  const pts = crowns.flatMap((c) => incisalEdgePoints(c));
  const fit = fitLine(pts);
  if (!fit) return null;
  return {
    ...fit,
    count: pts.length,
    x0: Math.min(...pts.map((p) => p.x)),
    x1: Math.max(...pts.map((p) => p.x)),
  };
}

/** The line's angle in degrees, positive when it rises to the right of this image's horizontal. Degrees need no scale in the
 * frame; the reference is the image's own horizontal, not the face. */
export function incisalPlaneCant(crowns: Crown[]): number | null {
  const fit = incisalPlaneFit(crowns);
  if (!fit) return null;
  return (-Math.atan(fit.m) * 180) / Math.PI;
}

/**
 * The same angle by the two-midpoint method: one midpoint per drawn crown's incisal edge, and the line through them. It is
 * the usual way a clinical incisal plane is stated, and it is here only as a check on the fit, against the same reference -
 * this image's horizontal. Reported beside the fitted angle when the two differ, because a number that moves with the
 * method is worth knowing before anyone quotes it.
 */
export function incisalPlaneCantByMidpoints(crowns: Crown[]): number | null {
  const mids: Pt[] = [];
  for (const c of crowns) {
    const pts = incisalEdgePoints(c);
    if (!pts.length) continue;
    mids.push({
      x: pts.reduce((a, p) => a + p.x, 0) / pts.length,
      y: pts.reduce((a, p) => a + p.y, 0) / pts.length,
    });
  }
  const fit = fitLine(mids);
  if (!fit) return null;
  return (-Math.atan(fit.m) * 180) / Math.PI;
}

/**
 * The incisal line: one line through the incisal edges of the crowns that are drawn, in its own colour.
 *
 * It is dashed because it is provisional - a line drawn from traced edges, not a plane measured on the patient - and it
 * runs between the badges and stops there, because past the last drawn crown there is no edge it is a line through. It
 * carries the word as well as the dash: the dash says it to anyone who knows the convention, and the word says it to
 * everyone else. A guide is not a tooth, so the rule against drawing what the frame did not verify does not reach it.
 */
export function drawIncisalArc(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  const ordered = [...crowns].sort((a, b) => a.cx - b.cx);
  // two edges are enough for a plane; the spline needs three, so two drawn crowns get the straight line between them
  if (ordered.length < 2) return;
  const fit = incisalPlaneFit(ordered);
  if (!fit) return;
  // across the fit's own span, from its leftmost edge point to its rightmost, pulled in a couple of pixels at each end so
  // the line does not sit on the outline it starts from. It stays inside the drawn set.
  const inset = Math.max(2, style.lineWidth * 1.1);
  const xa = fit.x0 + inset;
  const xb = fit.x1 - inset;
  const pts = [
    { x: xa, y: fit.m * xa + fit.b },
    { x: xb, y: fit.m * xb + fit.b },
  ];
  ctx.save();
  ctx.strokeStyle = style.colours.arc;
  ctx.lineWidth = Math.max(1.4, style.lineWidth * 0.85);
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  ctx.globalAlpha = 0.95;
  ctx.setLineDash([style.lineWidth * 3.2, style.lineWidth * 2.6]);
  ctx.beginPath();
  if (pts.length === 2) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    pathThrough(ctx, pts, false, 0.65);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // the word that labels this line is not drawn here: it goes in the band below the frame, where text cannot land on a
  // tooth or collide with a mark. Nothing about the photograph carries type any more.
  ctx.restore();
}

/** The x of the dental midline: the contact between the two centrals, or null when the frame does not carry both. */
export function midlineX(crowns: Crown[]): number | null {
  const centrals = crowns.filter((c) => c.fdi === 11 || c.fdi === 21);
  if (centrals.length < 2) return null;
  const a = centrals[0];
  const b = centrals[1];
  let best = Infinity;
  let bx = (a.cx + b.cx) / 2;
  for (const p of a.ring) {
    for (const q of b.ring) {
      const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
      if (d < best) {
        best = d;
        bx = (p.x + q.x) / 2;
      }
    }
  }
  return bx;
}

/**
 * The midline, dotted and confined to the crowns it is a midline between. A solid pale line the full height of the frame
 * runs over the upper lip, the contact, the lower lip and the chin, and reads as a crease down a photograph of a face -
 * the first thing the eye lands on, and not something this panel is saying.
 */
export function drawMidline(
  ctx: CanvasRenderingContext2D,
  crowns: Crown[],
  style: PanelStyle,
  contacts: ContactLine[] = [],
) {
  const bx = midlineX(crowns);
  if (bx === null || !crowns.length) return;
  // a nominal reference and a measured boundary in the same column are not two lines: where the midline falls on a contact
  // the contact line is drawn in its place, and the expansion says so. Dropped, not nudged, faded or offset.
  if (contactSegments(contacts, crowns).some((s) => Math.abs(s.x - bx) <= 1.5)) return;
  let top = Infinity;
  let bottom = -Infinity;
  for (const c of crowns) {
    top = Math.min(top, enamelCapY(c));
    bottom = Math.max(bottom, c.y1);
  }
  if (!isFinite(top) || !isFinite(bottom)) return;
  const pad = style.lineWidth * 1.5;
  ctx.save();
  ctx.strokeStyle = style.colours.midline;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, style.lineWidth * 0.5);
  ctx.lineCap = "butt";
  ctx.setLineDash([Math.max(2, style.lineWidth * 1.1), Math.max(3, style.lineWidth * 2.2)]);
  ctx.beginPath();
  ctx.moveTo(bx, top - pad);
  ctx.lineTo(bx, bottom + pad);
  ctx.stroke();
  ctx.restore();
}

/** The whole panel: photograph, then every piece of line work, in the order a dentist reads it. */
/**
 * How much of a sentence the panel is entitled to:
 *   measured   - a length in millimetres against a scale in the frame, or an angle in degrees read off the frame's own
 *                pixels, which needs no scale. No length in millimetres is on this panel yet: there is no scale, so that
 *                half of the tier is what the panel earns the day one arrives, and it is never a synonym for a trace
 *   traced     - read off this frame's own trace, in the frame's pixels
 *   anatomical - supplied by the tooth type, because the frame cannot show it
 *   proposal   - the design itself, which is not a measurement of this patient
 *   unresolved - the frame or the detection could not resolve it, so the drawing substitutes or refuses
 *   method     - how a value was arrived at, where the obvious reading of it would be wrong
 */
export type CaveatTier = "measured" | "traced" | "anatomical" | "proposal" | "unresolved" | "method";

/**
 * One line of the expansion. This shape is the contract a screen reads to fill its "how this was made" panel: a stable
 * `id` per line, the tier that says how much the panel is entitled to it, the sentence, and the crowns it is about (empty
 * means the whole panel). A line is added for a new caveat and removed when it stops being true, never renumbered, and
 * `text` is written to be shown to a clinician as it stands.
 */
export interface PanelCaveat {
  id: string;
  tier: CaveatTier;
  /** the sentence, in words a clinician reads once */
  text: string;
  /** the crowns it is about, by FDI, ascending; empty when it is about the whole panel */
  fdi: number[];
}

/**
 * The sentence the canvas carries: what kind of number this is, what the marks mean, and the single thing that would turn
 * it into a measurement. Those are the three things a reader needs before trusting any line on the panel. It carries no
 * per-crown detail and no number - the crowns carry their own marks, the expansion carries the reasons.
 *
 * "Traced", not "measured": a width off this frame is read in the frame's own pixels, and measured is kept for millimetres
 * against a scale. Saying measured here would spend a word the panel will need later.
 */
// the angle is stated with what it is measured against, in the band as well as in the long form: an angle with no reference
// travels out of this card, in an exported PNG or SVG, as a number a reader cannot place. "Off this frame's own pixels" said
// where the numbers came from and never what they were taken against, which is the same gap as a measurement with no axis.
const ANGLE_CLAUSE = "The incisal angle is in degrees from this frame's horizontal, taken from its own pixel coordinates, which need no scale.";
/**
 * HIS RULING: the height is a design constant and it is labelled on the drawing itself, not only in the table. The band is
 * the drawing's own text surface, so the constant is named there, in the same sentence as the other limits.
 */
const HEIGHT_CONSTANT = "Crown height here is a design constant, the traced width divided by 0.78, not a measurement.";

/**
 * WHAT THE READER IS HOLDING, IN ONE STRING, CHOSEN BY THE SAME BOOLEAN THE BAR AND THE TITLES READ.
 *
 * This clause has been wrong in both directions. It said millimetres were absent on a frame with no scale while the file
 * printed 9.5 mm, and it said the same on a calibrated frame whose file also printed mm. The frame never changed: the clause
 * was describing the frame's anchor when the reader needs to know what the file did with it. So it is derived from the one
 * boolean that decides the bar and every title, and it names what is in the document the reader is holding.
 */
export const scaleSentence = (calibrated: boolean): string =>
  calibrated
    ? "Sizes are in millimetres, calibrated against the 10 mm bar."
    : "No millimetre scale was declared for this frame, so every size is in pixels.";

/** the sentence where no incisal line is drawn: there is no angle to report, and the sentence must not imply one */
const noAngleSentence = (calibrated: boolean) =>
  "A proposal at the traced width, not a measurement. " + scaleSentence(calibrated) + " Crowns it did not resolve are not drawn. " + HEIGHT_CONSTANT;
/** the sentence where a line is drawn: the angle's reference is stated, and the scale clause follows it */
const angleSentence = (calibrated: boolean) =>
  "A proposal at the traced width, not a measurement. " + ANGLE_CLAUSE + " " + scaleSentence(calibrated) + " Crowns it did not resolve are not drawn. " + HEIGHT_CONSTANT;

const NO_ANGLE = noAngleSentence(false);

export const CANVAS_SENTENCE = angleSentence(false);

export const CANVAS_SENTENCE_NO_ANGLE = NO_ANGLE;

/**
 * The same four claims at full length, for the page's "How this was made" disclosure. The band gets the short form: it is a
 * band, not a document, and the long form is one disclosure away for the reader who wants the whole of it. The band's share
 * of the frame is reported on every render and is not a limit, so the short form is not shortened to fit anything.
 */
export const CANVAS_SENTENCE_LONG =
  "An anatomical proposal at the traced width, not a measurement of the tooth; the drawn incisal line's angle to this image's horizontal is measured in degrees from this frame's own pixels, which need no scale; millimetres are absent because the frame has none, and the crowns it did not resolve are not drawn; the crown height is a design constant, the traced width divided by 0.78, not a measurement.";

/** What the canvas says when the frame supported no form at all: the sentence above would be a claim about a drawing that
 * is not there. */
export const CANVAS_SENTENCE_NONE =
  "Nothing on this frame could be proposed: no crown here carried a verdict to be drawn, and the expansion says what stopped each one.";

/** Every crown in the design set carries the width mark, so the mark has stopped being a distinction. */
export function everyCrownWidthMarked(crowns: Crown[]): boolean {
  const inSet = crowns.filter((c) => !c.outsideDesignSet);
  const marked = inSet.filter((c) => c.widthVerification !== "verified");
  return marked.length > 1 && marked.length === inSet.length;
}

/** Every drawn crown carries the lean mark, so the mark has stopped being a distinction. */
export function everyCrownLeanMarked(proposed: Crown[]): boolean {
  const marked = proposed.filter((c) => c.leanUnresolved);
  return marked.length > 1 && marked.length === proposed.length && proposed.length > 1;
}

/**
 * The sentence for this panel: the standing one, plus the fact the marks cannot state when every crown would carry them.
 * Never a paragraph - at most the sentence and two short clauses - and it says the same thing the suppressed marks said.
 */
export function canvasSentence(crowns: Crown[], calibrated = false): string {
  const proposed = crowns.filter((c) => c.proposed);
  // three kinds of thing, and the sentence says which is which: the form is a proposal, the drawn line's angle is a
  // measurement that needs no scale and names its reference, and the millimetres are absent for want of one. A blanket "not a
  // measurement" would tell a reader to distrust the one number on the panel that is sound. The angle clause only appears
  // where the line is drawn.
  const base = proposed.length ? (crowns.filter(crownIsDrawn).length >= 2 ? angleSentence(calibrated) : noAngleSentence(calibrated)) : CANVAS_SENTENCE_NONE;
  const clauses: string[] = [];
  if (everyCrownLeanMarked(proposed)) clauses.push("the lean is not repeatable on any crown here");
  // EVERY TOOTH ON THE CARD IS NAMED ONCE, in one of three states: drawn with its width printed, drawn with its width withheld,
  // or not drawn with the reason. A tooth the panel did not draw used to go unmentioned, which reads as a tooth this case does
  // not have rather than one the frame could not confirm. The words are the row state's own, passed in by the caller that
  // resolved the case, so the card and the table cannot describe one tooth in two ways. "Width printed" and not "measured":
  // the width is traced from this frame, and the card's own sentence says so.
  const named = crowns
    .slice()
    .sort((a, b) => a.fdi - b.fdi)
    .map((c) =>
      !crownIsDrawn(c)
        ? `#${c.fdi} not drawn${c.notDrawnReason ? `, ${c.notDrawnReason}` : ""}`
        : c.numberWithheldReason
          ? `#${c.fdi} a form is proposed and its width is withheld, ${c.numberWithheldReason}`
          : `#${c.fdi} drawn, width printed`,
    );
  const perTooth = named.length ? ` Per tooth: ${named.join("; ")}.` : "";
  if (!clauses.length) return base + perTooth;
  return base.replace(/\.\s*$/, "") + ", and " + clauses.join(", and ") + "." + perTooth;
}

/**
 * What a caller that already holds the panel's per-tooth facts passes in. The app's design panel has the contour it drew,
 * whether a form was drawn for that crown, and the tier facts the renderer recorded; that is the whole input the expansion
 * needs, so the app can read the same caveat list the PNG was built from without running the drawing again.
 */
export type PanelCrownInput = {
  fdi: number;
  /** the traced contour this crown was drawn from, when the caller has it; only its extent is used here */
  contour?: Pt[];
  /** true when a form was drawn for this crown */
  proposed?: boolean;
  refused?: boolean;
  widthVerification?: WidthVerification;
  leanUnresolved?: boolean;
  unresolvedHeight?: boolean;
  tooTruncated?: boolean;
  shapeImplausible?: boolean;
  shapeFromTrace?: boolean;
  maskUnusable?: boolean;
  /** where the shape took its widest point: the trace's value, the table's, and how far the trace's moved */
  widestAtUsed?: number;
  widestAtTable?: number;
  widestSpread?: number | null;
  enamelTopProvisional?: boolean;
  /** the ends of this crown the frame does not show */
  truncated?: { cervical?: boolean; incisal?: boolean };
};

/**
 * Wrap the app's per-tooth facts as Crowns so panelCaveats() can read them. The crowns this returns carry the facts the
 * expansion is built from and no geometry: they are for the caveat list, never for drawing, and a caller that wants to
 * draw calls renderPanel instead. Nothing is derived here - a fact the caller does not state takes the conservative
 * default, so a caller that forgets one gets an extra line in the expansion rather than a missing one.
 */
export function crownsFromPanel(input: PanelCrownInput[]): Crown[] {
  return input.map((t) => {
    const contour = t.contour ?? [];
    const xs = contour.map((p) => p.x);
    const ys = contour.map((p) => p.y);
    const x0 = xs.length ? Math.min(...xs) : 0;
    const x1 = xs.length ? Math.max(...xs) : 0;
    const y0 = ys.length ? Math.min(...ys) : 0;
    const y1 = ys.length ? Math.max(...ys) : 0;
    return {
      fdi: t.fdi,
      ring: contour,
      measured: contour,
      proposed: t.proposed === true,
      refused: t.refused === true,
      widthVerification: t.widthVerification ?? "unverified",
      normal: { x: 0, y: 1 },
      x0,
      x1,
      y0,
      y1,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      axis: { x: 0, y: 1 },
      incisal: { x: (x0 + x1) / 2, y: y1 },
      cervical: { x: (x0 + x1) / 2, y: y0 },
      height: y1 - y0,
      width: x1 - x0,
      axisLength: y1 - y0,
      kind: kindOf(t.fdi),
      truncated: { cervical: t.truncated?.cervical === true, incisal: t.truncated?.incisal === true },
      formFit: null,
      unresolvedHeight: t.unresolvedHeight === true,
      tooTruncated: t.tooTruncated === true,
      leanUnresolved: t.leanUnresolved === true,
      tiltEstimateDeg: 0,
      tiltMomentDeg: 0,
      tiltFromMidlineDeg: 0,
      maskUnusable: t.maskUnusable === true,
      shapeImplausible: t.shapeImplausible === true,
      shapeFromTrace: t.shapeFromTrace === true,
      widestAtUsed: t.widestAtUsed ?? 0,
      widestAtTable: t.widestAtTable ?? 0,
      widestSpread: t.widestSpread ?? null,
      enamelTop: null,
      enamelTopProvisional: t.enamelTopProvisional === true,
      tiltSpread: null,
      outsideDesignSet: !inDesignSet(t.fdi),
      visibleTop: y0,
      visibleBottom: y1,
      contour,
      cervicalFlag: false,
    };
  });
}

/** the two rows that state the fitted line's angle: they are fitted to the ring the panel draws, so they need a drawing to exist */
const INCISAL_PLANE_ROWS = ["incisal-plane-from-drawn", "incisal-plane-cant"];

/**
 * The expansion for a screen that holds the panel's facts and not the drawing. `contacts` and `contactGaps` are the
 * detection's, and in practice they are not optional: without them the contact rows are absent and the screen is showing
 * less than the PNG does about the same crowns.
 *
 * It agrees with `renderPanel`'s own list on every row except the fitted line's angle, and there it reports no angle rather
 * than a different one. The line is fitted to the incisal edge of the ring the panel DREW, so a caller holding only the
 * traced contour has a different point set and a different long axis and would fit a different line. A screen quoting that
 * second angle while the panel draws the first would be worse than either alone: a reader does not check which of two angles
 * came from the drawing, he sees the app say two things about one mouth and stops believing both. So the two angle rows are
 * dropped here and one sentence takes their place, saying the angle belongs to the drawing and this view has none. A screen
 * that draws must take its list from `renderPanel`, which is the same call that drew the line, and a harness compares the
 * two lists on every render so the rest of them cannot drift. The counts and the angles themselves are printed by
 * --compare-paths rather than repeated here, because a number in a comment goes stale in silence.
 */
export function caveatsFromPanel(
  input: PanelCrownInput[],
  contacts: ContactLine[] = [],
  contactGaps: ContactGap[] = [],
): PanelCaveat[] {
  const crowns = crownsFromPanel(input);
  const all = panelCaveats(crowns, contacts, contactGaps);
  const at = all.findIndex((c) => INCISAL_PLANE_ROWS.includes(c.id));
  if (at < 0) return all;
  const kept = all.filter((c) => !INCISAL_PLANE_ROWS.includes(c.id));
  kept.splice(at, 0, {
    id: "incisal-plane-needs-drawing",
    tier: "method",
    text: "The drawn incisal line's angle to this image's horizontal is fitted to the outline the panel draws, and this view has no drawing, so no angle is quoted here.",
    fdi: crowns
      .filter(crownIsDrawn)
      .map((c) => c.fdi)
      .sort((a, b) => a - b),
  });
  return kept;
}

export type PanelMarks = {
  /** crowns carrying the width bar, by FDI, ascending */
  width: number[];
  /** crowns carrying the lean ticks, by FDI, ascending */
  lean: number[];
  /** crowns drawn with a form, which is what carries the incisal mark, by FDI, ascending */
  form: number[];
};

/**
 * What the panel puts on its crowns, by FDI, from the same rules the drawing uses: renderPanel draws from this, so the
 * drawing and this list cannot disagree. A harness checks the PNG's pixels against it, and a screen can show it without
 * reading pixels. The density rule is applied here - a mark that would land on every crown comes off the crowns, and the
 * canvas sentence carries the line instead.
 */
export function panelMarks(crowns: Crown[]): PanelMarks {
  // a mark qualifies a crown that is drawn: on a crown the panel leaves as bare photograph there is nothing to qualify,
  // and the state it carried is a row in the expansion instead
  const drawn = crowns.filter(crownIsDrawn);
  const fdis = (cs: Crown[]) =>
    cs
      .map((c) => c.fdi)
      .sort((a, b) => a - b);
  // always empty, and kept in the shape so a caller reading this contract does not break: a crown whose width is not
  // verified is not drawn, and a mark on a crown that is not drawn has nothing to qualify
  const width: number[] = [];
  const lean = everyCrownLeanMarked(drawn) ? [] : fdis(drawn.filter((c) => c.leanUnresolved));
  return { width, lean, form: fdis(drawn) };
}

/**
 * The expansion: every sentence the panel can say about itself, each with its tier, so nothing true about the drawing is
 * lost by keeping the canvas to one sentence. A line appears only when it is true of a crown on this panel.
 */
export function panelCaveats(crowns: Crown[], contacts: ContactLine[] = [], gaps: ContactGap[] = []): PanelCaveat[] {
  const fdiOf = (f: (c: Crown) => boolean) =>
    crowns
      .filter(f)
      .map((c) => c.fdi)
      .sort((a, b) => a - b);
  const drawn = crowns.filter(crownIsDrawn);
  const inSet = crowns.filter((c) => !c.outsideDesignSet);
  const out: PanelCaveat[] = [
    {
      id: "proposal",
      tier: "proposal",
      text: "This panel is a proposal built from anatomy at the width traced from this frame, not a measurement of this patient.",
      fdi: [],
    },
    {
      id: "what-would-make-it-a-measurement",
      tier: "proposal",
      text: "What would make it a measurement: a detected gingival margin and a scale in the frame.",
      fdi: [],
    },
  ];
  if (drawn.length) {
    out.push({
      id: "traced-width-and-edge",
      tier: "traced",
      text: "Width and incisal edge are traced from this frame, in the frame's own pixels. Nothing here is measured in millimetres.",
      fdi: drawn.map((c) => c.fdi).sort((a, b) => a - b),
    });
    out.push({
      id: "tilt-from-midline",
      tier: "method",
      text: "Tilt is measured from the dental midline, not the image edge, so a rolled head is not read as lean on every tooth at once.",
      fdi: [],
    });
  }
  if (drawn.length >= 2) {
    const words = ["none", "one", "two", "three", "four", "five", "six"];
    const fit = incisalPlaneFit(drawn);
    out.push({
      id: "incisal-plane-from-drawn",
      tier: "method",
      text:
        "The incisal line the panel draws is fitted by least squares to all " +
        (fit ? fit.count : 0) +
        " incisal edge points of the " +
        (words[drawn.length] ?? String(drawn.length)) +
        " crowns that are drawn, not to two corners: a line through two corners moves when you choose different ones.",
      fdi: drawn.map((c) => c.fdi).sort((a, b) => a - b),
    });
    const cant = incisalPlaneCant(drawn);
    const mid = incisalPlaneCantByMidpoints(drawn);
    if (cant !== null) {
      const deg = Math.abs(cant);
      const head =
        deg < 0.05
          ? "The incisal line the panel draws runs level with this image's horizontal across the crowns that are drawn, from that fit."
          : "The incisal line the panel draws runs " + deg.toFixed(1) + " degrees " + (cant > 0 ? "up" : "down") + " to the right of this image's horizontal, from that fit.";
      const tail =
        mid === null
          ? ""
          : Math.abs(mid - cant) >= 0.3
            ? " By the two-midpoint method, one midpoint per crown, the same line comes out at " +
              Math.abs(mid).toFixed(1) +
              " degrees " +
              (mid > 0 ? "up" : "down") +
              " to the right of the same reference; the two differ, which is worth knowing before quoting either."
            : " The two-midpoint method, one midpoint per crown, gives the same angle against the same reference.";
      out.push({
        id: "incisal-plane-cant",
        tier: "measured",
        text:
          head +
          tail +
          " Degrees need no scale in the frame, which is why this number assumes nothing about scale. It does rest on the outlines as they are drawn and fitted here, and it is no better than they are. It is the drawn line's angle to this image, not a cant measured against the face: this frame carries no verified eye line.",
        fdi: drawn.map((c) => c.fdi).sort((a, b) => a - b),
      });
    }
  }
  const partlyVerified = inSet.filter((c) => c.widthVerification === "partial").map((c) => c.fdi).sort((a, b) => a - b);
  if (partlyVerified.length)
    out.push({
      id: "width-partly-verified",
      tier: "unresolved",
      text: "The contour on this crown follows the enamel edge only in places, so its width is traced rather than verified, and the crown is not drawn.",
      fdi: partlyVerified,
    });
  const unverified = inSet.filter((c) => c.widthVerification === "unverified").map((c) => c.fdi).sort((a, b) => a - b);
  if (unverified.length)
    out.push({
      id: "width-not-verified",
      tier: "unresolved",
      text: "The detection could not verify these contours against the enamel edge, so their widths are traced rather than verified, and none of these crowns is drawn.",
      fdi: unverified,
    });
  const height = fdiOf((c) => crownIsDrawn(c) && c.unresolvedHeight);
  if (height.length)
    out.push({
      id: "height-anatomical",
      tier: "anatomical",
      text: "Crown height on these crowns is the tooth type's, not the photograph's: the frame does not show their gingival margin, and the part of the form above the visible enamel is the type's, not this tooth's.",
      fdi: height,
    });
  const far = fdiOf((c) => c.tooTruncated);
  if (far.length)
    out.push({
      id: "too-little-in-frame",
      tier: "unresolved",
      text: "The frame shows too little of these crowns to measure their height at all; what is drawn above the visible part is the tooth type's.",
      fdi: far,
    });
  const broken = fdiOf((c) => crownIsDrawn(c) && c.truncated.incisal);
  if (broken.length)
    out.push({
      id: "ends-broken",
      tier: "method",
      text: "These crowns run off the edge of the frame; the end the frame does not show is drawn broken, never closed.",
      fdi: broken,
    });
  // the contacts: where the detection placed a boundary between two crowns, and where it could not
  const segments = contactSegments(contacts, crowns);
  for (const s of segments)
    out.push({
      id: "contact-" + s.fdi.join("-"),
      tier: "traced",
      text: "The boundary between these crowns is a detected candidate for a contact: a dark valley with enamel brighter on both sides, and both walls put it at the same column. The line spans the rows both walls were scored over, which is the band the detector searched, not a measured length of contact.",
      fdi: s.fdi,
    });
  // a contact against a crown this frame does not draw: stated, never drawn, because a mark whose other side is missing
  // reads as a mark on the gum rather than as a boundary
  const drawnFdis = new Set(drawn.map((c) => c.fdi));
  for (const line of contacts) {
    const mine = line.fdi.filter((f) => drawnFdis.has(f));
    const elsewhere = line.fdi.filter((f) => !drawnFdis.has(f));
    if (mine.length !== 1 || !elsewhere.length) continue;
    if (segments.some((s) => Math.abs(s.x - line.x) < 1.5)) continue;
    out.push({
      id: "contact-" + mine[0] + "-against-undrawn",
      tier: "traced",
      text:
        "A contact was detected between " + mine[0] + " and " + elsewhere[0] + " at " + mine[0] + "'s own wall, and this frame does not draw " + elsewhere[0] + ", so no contact line is drawn there: a boundary with nothing on its other side would read as a mark on the gum.",
      fdi: [mine[0]],
    });
  }
  for (const g of gaps) {
    if (!drawn.some((c) => c.fdi === g.fdi)) continue;
    const found =
      g.reason === "ridge"
        ? "enamel brighter on one side only, which is a specular streak rather than a boundary"
        : g.reason === "step"
          ? "a step that more than one edge in the window could explain, so it does not resolve to a boundary"
          : "nothing above the noise floor";
    out.push({
      id: "contact-" + g.fdi + "-" + g.side + "-unresolved",
      tier: "unresolved",
      text:
        "The " + g.side + " wall of " + g.fdi + " is not confirmed as a contact: " + found + ". No contact line is drawn on that side and no notch is placed on it.",
      fdi: [g.fdi],
    });
  }
  const midX = midlineX(drawn);
  const onContact = midX === null ? null : segments.find((s) => Math.abs(s.x - midX) <= 1.5);
  if (onContact)
    out.push({
      id: "midline-on-contact",
      tier: "method",
      text:
        "The dental midline falls on the detected contact between these crowns to within about a pixel, so the contact line is drawn in its place and the midline is not drawn there as a second line.",
      fdi: onContact.fdi,
    });
  const lean = fdiOf((c) => crownIsDrawn(c) && c.leanUnresolved);
  if (lean.length)
    out.push({
      id: "lean-not-repeatable",
      tier: "unresolved",
      text: "The lean did not repeat when the contour was traced again, so the angle drawn is the most the fit will believe; the crown carries a mark at each wall.",
      fdi: lean,
    });
  if (drawn.length)
    out.push({
      id: "lean-axis",
      tier: "method",
      text: "The short line inside each crown is its long axis, the tilt its form was placed at, and it is what the lean is read against: the lean ticks are drawn parallel to it. It carries no ruler, because the frame carries no scale to put on one.",
      fdi: [],
    });
  const leanResolved = fdiOf((c) => crownIsDrawn(c) && !c.leanUnresolved);
  if (leanResolved.length)
    out.push({
      id: "lean-resolved",
      tier: "method",
      text: "On these crowns the lean repeated when the contour was traced again, so the axis drawn is the measured one and there is no tick at the walls. A crown with no tick has a measured lean; a crown with ticks has a lean the fit would not stand behind.",
      fdi: leanResolved,
    });
  const traceWidest = fdiOf((c) => crownIsDrawn(c) && c.shapeFromTrace && Math.abs(c.widestAtUsed - c.widestAtTable) > 0.1);
  if (traceWidest.length)
    out.push({
      id: "widest-point-from-trace",
      tier: "method",
      text: "On these crowns the widest point of the shape comes from the trace rather than the tooth type.",
      fdi: traceWidest,
    });
  const tableWidest = fdiOf((c) => crownIsDrawn(c) && !c.shapeFromTrace && c.widestSpread !== null);
  if (tableWidest.length)
    out.push({
      id: "widest-point-from-table",
      tier: "method",
      text: "The widest point of these crowns did not repeat between redraws, so the tooth type's shape is used rather than this tooth's.",
      fdi: tableWidest,
    });
  const unknownWidest = fdiOf((c) => crownIsDrawn(c) && !c.shapeFromTrace && c.widestSpread === null);
  if (unknownWidest.length)
    out.push({
      id: "widest-point-unmeasured",
      tier: "method",
      text: "The widest point of these crowns could not be measured off the trace at all, so the tooth type's shape is used.",
      fdi: unknownWidest,
    });
  const implausible = fdiOf((c) => c.shapeImplausible);
  if (implausible.length)
    out.push({
      id: "shape-not-possible",
      tier: "unresolved",
      text: "The shape the fit asked for on these crowns is not one that tooth can be, so none of them is drawn, and none takes part in the arc, the contacts or the midline.",
      fdi: implausible,
    });
  const standIn = fdiOf((c) => crownIsDrawn(c) && c.enamelTopProvisional);
  if (standIn.length)
    out.push({
      id: "enamel-from-trace",
      tier: "method",
      text: "The enamel line on these crowns is the trace's own top, not the detection's.",
      fdi: standIn,
    });
  const refused = fdiOf((c) => c.refused);
  if (refused.length)
    out.push({
      id: "refused",
      tier: "unresolved",
      text: "The detection refused these crowns; none of them is drawn, and none takes part in the arc, the contacts or the midline.",
      fdi: refused,
    });
  const masked = fdiOf((c) => c.maskUnusable);
  if (masked.length)
    out.push({
      id: "axis-unusable",
      tier: "unresolved",
      text: "The long axis of these crowns is too far from the midline to be a tooth's lean, so the frame supports only their trace and the crown is not drawn.",
      fdi: masked,
    });
  const outside = fdiOf((c) => c.outsideDesignSet);
  if (outside.length)
    out.push({
      id: "outside-design-set",
      tier: "unresolved",
      text: "These teeth are outside the design set (FDI 11 to 23), so they are not drawn.",
      fdi: outside,
    });
  return out;
}

/** Break a sentence into rows that each fit `avail`, at whole words. A word wider than the row keeps a row to itself. */
function wrapToWidth(ctx: CanvasRenderingContext2D, text: string, avail: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = row ? row + " " + word : word;
    if (!row || ctx.measureText(next).width <= avail) row = next;
    else {
      rows.push(row);
      row = word;
    }
  }
  if (row) rows.push(row);
  return rows;
}

/** the word that labels the dashed incisal line. It lives in the band below the frame, never on the photograph. */
export const INCISAL_TAG = "provisional";

const captionFont = (size: number) => `${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
const tagFont = (size: number) => `600 ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;

/**
 * Where everything on the panel goes, in pixels: the traced frame at the top, untouched, and a band below it carrying the
 * caption and the tag.
 *
 * The band exists because the caption used to be drawn over the photograph. It ran across the crowns and the marks, and on
 * a crop it collided with the tag, two strings in the same pixels. The incisal edges are the drawing, so nothing may be
 * scrimmed or written over them: the caption gets its own surface below the frame instead, in the card's body ink on the
 * card's own background, where a reader reads it as text rather than as ink on a tooth.
 *
 * A caller sizes its canvas from this, and from what `renderPanel` returns, never from the frame: the panel is taller than
 * the frame by the band, and a canvas cut to the frame clips the sentence that makes the drawing honest.
 */
/**
 * The share of the frame's height the band is reported against, as information. It is not a limit and nothing fails on it:
 * the panel is width-driven, with no max-height and no clipping, so a taller band makes the page longer instead of taking
 * pixels off the photograph. It stays because the share is worth knowing - it is what the band costs in page length - and
 * because a caption that needs three rows where it used to need two should be visible, not silent.
 */
export const BAND_REFERENCE_SHARE = 0.25;

export type PanelLayout = {
  width: number;
  height: number;
  frameHeight: number;
  bandHeight: number;
  /** what the band costs in page length: its height as a share of the frame's height. Information, never a limit. */
  bandShare: number;
  /** BAND_REFERENCE_SHARE of the frame's height, in px, for reporting the share against */
  bandReference: number;
  pad: number;
  captionSize: number;
  /** the size the caption actually reads at once the card scales the canvas, when the caller gave a display scale */
  cssCaptionPx: number | null;
  lineHeight: number;
  rows: string[];
  tag: string | null;
  tagSize: number;
};

export function panelLayout(
  ctx: CanvasRenderingContext2D,
  style: PanelStyle,
  sentence = CANVAS_SENTENCE,
  tag: string | null = null,
): PanelLayout {
  // the band's padding follows the frame's height, not its width: the band sits under the photograph, so the space around the
  // caption is a share of the photograph rather than of the card, which keeps it from looking loose on a wide, short frame
  const pad = Math.max(10, Math.round(style.height * 0.023));
  const avail = style.width - pad * 2;
  // body size on the card, in the pixels the reader actually gets: the panel is drawn at the frame's own resolution and shown
  // at the card's width, so the number that decides whether this reads as body text or small print is the size after the
  // card scales it. Given the scale, the caption is drawn at the CSS size divided by it; without one it falls back to a
  // fraction of the drawn width, which is that same arithmetic with the scale guessed.
  // It does not shrink to fit a shorter band and the sentence is not cut to buy rows: the panel is width-driven and a taller
  // band lengthens the page, so the caption is the one thing on the card that is never traded away.
  const cardScale = style.body && style.body.displayWidth > 0 ? style.body.displayWidth / style.width : null;
  const captionSize =
    style.body && cardScale && style.body.cssPx > 0
      ? Math.max(13, Math.round(style.body.cssPx / cardScale))
      : Math.max(13, Math.round(style.width * 0.0155));
  const cssCaptionPx = cardScale === null ? null : captionSize * cardScale;
  ctx.font = captionFont(captionSize);
  const rows = wrapToWidth(ctx, sentence, avail);
  const lineHeight = Math.round(captionSize * 1.35);
  const tagSize = Math.max(12, Math.round(captionSize * 0.85));
  const tagBlock = tag ? Math.round(tagSize * 0.4) + Math.round(tagSize * 1.4) : 0;
  const bandHeight = pad + rows.length * lineHeight + tagBlock + pad;
  const bandReference = Math.round(style.height * BAND_REFERENCE_SHARE);
  return {
    width: style.width,
    height: style.height + bandHeight,
    frameHeight: style.height,
    bandHeight,
    bandShare: bandHeight / style.height,
    bandReference,
    pad,
    captionSize,
    cssCaptionPx,
    lineHeight,
    rows,
    tag,
    tagSize,
  };
}

/**
 * The band: the card's surface, the caption wrapped into it, and the tag on its own row at the right.
 *
 * It returns the layout it drew, so a caller can size its canvas from the return, and a harness can assert the four things
 * that went wrong when this was drawn on the photograph: text inside the band, no text over the frame, contrast against the
 * surface, and no two runs sharing pixels.
 */
export function drawCanvasSentence(
  ctx: CanvasRenderingContext2D,
  style: PanelStyle,
  sentence = CANVAS_SENTENCE,
  tag: string | null = null,
): PanelLayout {
  const layout = panelLayout(ctx, style, sentence, tag);
  ctx.save();
  ctx.fillStyle = style.colours.band;
  ctx.fillRect(0, layout.frameHeight, layout.width, layout.bandHeight);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = captionFont(layout.captionSize);
  ctx.fillStyle = style.colours.caption;
  let y = layout.frameHeight + layout.pad + layout.captionSize;
  for (const row of layout.rows) {
    ctx.fillText(row, layout.pad, y);
    y += layout.lineHeight;
  }
  if (layout.tag) {
    ctx.font = tagFont(layout.tagSize);
    ctx.textAlign = "right";
    ctx.fillStyle = style.colours.bandTag;
    ctx.fillText(layout.tag, layout.width - layout.pad, layout.height - layout.pad);
  }
  ctx.restore();
  return layout;
}

export function renderPanel(
  ctx: CanvasRenderingContext2D,
  opts: {
    image: CanvasImageSource;
    teeth: ToothContour[];
    style?: Partial<PanelStyle>;
    /** called with the crowns the panel placed, once they are drawn: for a harness that checks the pixels against them */
    onCrowns?: (crowns: Crown[]) => void;
    /**
     * The contacts the detection placed, in the frame's own pixels. Nothing is derived from where two outlines come
     * closest: the height of a contact is not a thing this panel can read off a drawing, and the boundary is the
     * detector's to place. A side with no contact here is a row in the expansion, never a line.
     */
    contacts?: ContactLine[];
    /** the drawn crowns' sides where the detection found no contact, so the expansion can say so in words */
    contactGaps?: ContactGap[];
    /**
     * The frame carries a declared millimetre anchor (the caliper). The band's scale clause is chosen by this and by nothing
     * else, so the sentence on the card and the numbers in the export beside it cannot describe two different documents.
     */
    calibrated?: boolean;
  },
): PanelLayout & { caveats: PanelCaveat[] } {
  const style: PanelStyle = { ...DEFAULT_STYLE, ...(opts.style ?? {}) };
  ctx.clearRect(0, 0, style.width, style.height);
  drawPhoto(ctx, opts.image, style);
  const sigma = Math.max(3, style.width * 0.008);
  const built = opts.teeth
    .map((t) =>
      crownOf(
        t.fdi,
        t.points,
        sigma,
        t.refused === true,
        t.cervicalTruncated === true,
        0,
        t.enamelTopY ?? null,
        t.enamelTopFromTrace === true,
        0,
        t.widthVerification ?? "unverified",
      ),
    )
    .filter((c): c is Crown => !!c)
    .sort((a, b) => a.cx - b.cx);
  // the corner asymmetry needs the midline, which is only known once every crown is placed, so the proposed crowns are
  // rebuilt once with their mesial side set. Everything about them - outline, axis, anatomy, marks - comes out of the same
  // ring, so nothing is positioned against a box the form no longer fills.
  const mid0 = midlineX(built.filter((c) => c.proposed));
  // the reference the lean is measured from: the dental midline, taken as the mean of the two centrals' own long axes. A
  // rolled head rotates every crown by the same amount, so a lean measured against the image edge would report the head's
  // roll as lean on every tooth at once.
  const centrals = built.filter((c) => c.fdi === 11 || c.fdi === 21);
  const rollDeg = centrals.length ? centrals.reduce((a, c) => a + c.tiltEstimateDeg, 0) / centrals.length : 0;
  const crowns = built.map((c) => {
    const side = c.cx < (mid0 ?? c.cx) ? -1 : 1;
    return (
      crownOf(
        c.fdi,
        c.contour,
        sigma,
        c.refused,
        c.cervicalFlag,
        side,
        c.enamelTop,
        c.enamelTopProvisional,
        rollDeg,
        c.widthVerification,
      ) ?? c
    );
  });
  // WHETHER A NUMBER MAY BE PRINTED, AND WHY NO FORM IS DRAWN, TRAVEL WITH THE CONTOUR. The caller resolved both from the row
  // state; the panel prints them and never decides them, so the card names a tooth in the same words the table uses and no tooth
  // the case carries is silently absent from the card.
  const reasons = new Map(opts.teeth.map((t) => [t.fdi, t]));
  for (const c of crowns) {
    const t = reasons.get(c.fdi);
    c.numberWithheldReason = t?.numberWithheldReason ?? null;
    c.notDrawnReason = t?.notDrawnReason ?? null;
  }
  if (crowns.length === 0) {
    // nothing to draw, but the band still says so: an empty drawing with no sentence is a panel that looks broken rather
    // than one that states what stopped it
    const empty = drawCanvasSentence(ctx, style, canvasSentence(crowns, opts.calibrated === true), null);
    opts.onCrowns?.(crowns);
    return { ...empty, caveats: panelCaveats(crowns, opts.contacts ?? [], opts.contactGaps ?? []) };
  }
  // a crown whose box runs into the picture's edge is cut by the frame, not by the tooth: mark that end truncated
  for (const c of crowns) {
    if (c.y1 >= style.height - 3 || c.x0 <= 3 || c.x1 >= style.width - 3) c.truncated.incisal = true;
    if (c.y0 <= 3) c.truncated.cervical = true;
  }
  // only a crown that carries a proposal takes part in the arc, the contacts, the midline and the anatomy: a refused
  // placement is not part of a design, and one wrong line through it is worse than a gap
  const proposed = crowns.filter((c) => c.proposed);
  // one weight for every outline, set against the crowns themselves: the reference draws a line about 1% of crown height
  const heights = (proposed.length ? proposed : crowns).map((c) => c.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)];
  style.lineWidth = Math.min(3, Math.max(1.2, medianHeight * 0.0105));
  // the midline is needed by the anatomy (which side the mesial ridge sits on), so it is resolved before drawing and
  // drawn last, over the outlines
  const midline = midlineX(proposed);
  // second pass: the corner asymmetry needs the midline, which is only known once every crown is placed. The mesio-incisal
  // corner is the sharper one, so which corner that is depends on which side of the midline the tooth sits.
  for (const c of proposed) {
    if (!c.formFit) continue;
    const mesial = c.cx < (midline ?? c.cx) ? -1 : 1;
    const poly = crownPoly(c.formFit, c.kind as CrownKind, 16, { ...ANATOMY[c.kind], mesial });
    if (poly.length > 8) c.ring = smoothRing(resampleClosed(poly, 288), sigma);
  }
  // a crown the frame did not resolve is not drawn at all, so it takes no part in the arc, the anatomy, the contacts or
  // the midline: one wrong line through a tooth is worse than the bare photograph
  const drawn = crowns.filter(crownIsDrawn);
  drawIncisalArc(ctx, drawn, style);
  for (const c of drawn) drawAnatomy(ctx, c, style, midline ?? c.cx);
  for (const c of drawn) drawOutline(ctx, c, style);
  drawAxes(ctx, drawn, style);
  for (const c of drawn) drawMarks(ctx, c, style);
  // a mark on every crown is not a distinction: when the lean is unresolved on every drawn crown the per-crown ticks come
  // off, and they go back on the moment it is unresolved on some and not others. A one-crown panel keeps them, because
  // that is a fixture and its whole job is to show the mark.
  // one rule for both marks, computed once: panelMarks is the same function a harness checks the pixels against, so the
  // drawing and the reported marks cannot disagree
  const marks = panelMarks(crowns);
  const leanSet = new Set(marks.lean);
  for (const c of drawn) drawLeanLimit(ctx, c, style, leanSet.has(c.fdi), opts.contacts ?? []);
  // no width bar: a crown whose width is unverified is not drawn, so the bar has nothing to sit on. The state is a row in
  // the expansion, which is where a state on a crown that is not drawn belongs.
  drawContactLines(ctx, opts.contacts ?? [], drawn, style);
  drawMidline(ctx, drawn, style, opts.contacts ?? []);
  // the canvas carries one sentence - what kind of number this is, what the marks mean, and the one thing that would
  // make it a measurement - and nothing else. Every per-crown caveat is a mark on that crown, and every reason behind a
  // mark is in the expansion, so a reader is not handed a paragraph to decode at the foot of the drawing.
  // the tag labels the dashed incisal line, so it appears exactly when that line does, and it appears in the band
  const layout = drawCanvasSentence(ctx, style, canvasSentence(crowns, opts.calibrated === true), drawn.length >= 2 && incisalPlaneFit(drawn) ? INCISAL_TAG : null);
  opts.onCrowns?.(crowns);
  return { ...layout, caveats: panelCaveats(crowns, opts.contacts ?? [], opts.contactGaps ?? []) };
}

import { CENTRAL_W_OVER_H_TARGET } from "./proportionTargets";

/**
 * The design layer: one closed outline per anterior tooth, generated from two anchors per tooth and a library of
 * canonical forms, with every millimetre figure declared rather than measured.
 *
 * WHAT THIS IS. DSD does not draw separators. It draws one closed outline per tooth - cervical margin on top, mesial and
 * distal contours down the sides, incisal edge along the bottom - and the contacts are where two neighbouring outlines
 * touch. The two points that carry a tooth are its gingival zenith (where the gum meets the crown) and its incisal edge.
 * This module places those two points and draws the outline between them. It does not find them on a photograph: that is
 * the detector's job and level 2. Everything here is a proportion, and every output says so.
 *
 * THE THREE LEVELS, and which one this is. See docs/levels.md. This module is level 1: live and adaptive, outlines from
 * declared proportions, and nothing it prints claims to be a measurement of the patient in front of the camera. A trace
 * outline (an outline on the real crown) needs the anchors found on the frame, which is level 2, so `mode: "trace"` here
 * reports that it cannot be drawn rather than drawing a proportion and calling it a trace.
 *
 * WHERE THE NUMBERS COME FROM.
 *  - Declared central width 8.5 mm: the DSD anchor stated on the drawing. It is the unit for every other width, not a
 *    measurement of the central in front of the camera.
 *  - Width ratio 1 : 0.75 : 0.5625 (central : lateral : canine, red proportion 75% per step): dsdProtocol.ts RED_PROPORTION.
 *  - Width / height 0.78: a labelled design constant, the same one detectEdges.ts draws with (W_OVER_H). Not anatomy.
 *  - Per-kind height ratio 0.93 / 0.96 / 1: the lateral sits a little shorter, the canine a little longer, as his plates
 *    draw them. Design constants.
 *  - The forms themselves are a library (FORMS below), one canonical outline per tooth type, scaled - not a formula that
 *    invents a shape from a width.
 */

export type Pt = { x: number; y: number };
export type ToothKind = "central" | "lateral" | "canine";

/** The declared anchor: the central incisor is 8.5 mm in the design's own units. Stated on the drawing, never implied. */
export const DECLARED_CENTRAL_MM = 8.5;
/** Design constant: a central's width is 0.78 of its height. Labelled as a constant wherever it is printed. */
// The central's width/height target, named and sourced in proportionTargets.ts. The sides are drawn from the central
// height times HEIGHT_RATIO, not from this value: see that file's header for the open decision.
export const DECLARED_W_OVER_H = CENTRAL_W_OVER_H_TARGET.value;
/** Red proportion, 75% per step out from the central. */
export const RED_RATIO = [0.5625, 0.75, 1, 1, 0.75, 0.5625] as const;
/** Right canine to left canine as the page lists them. */
export const KIND_ORDER: ToothKind[] = ["canine", "lateral", "central", "central", "lateral", "canine"];
/** Height ratio per position, the lateral a little shorter and the canine a little longer than the central. */
export const HEIGHT_RATIO = [0.93, 0.96, 1, 1, 0.96, 0.93] as const;

/** The exact words that must sit on any drawing that carries a millimetre figure. */
export const DECLARED_SCALE_LINE =
  "Declared scale: central incisor 8.5 mm. Every width here is a proportion of it, not a measurement of this patient.";

/** The same statement, short enough to sit on a live overlay without covering the smile. */
export const DECLARED_SCALE_SHORT =
  "LEVEL 1 PROPOSE. Declared scale: central 8.5 mm; every width is a proportion, not a measurement of this patient.";

/**
 * The same statement for a frame where at least one cervical margin was found on it. The widths are still proportions; the
 * margins are not, and the overlay has to say which is which rather than letting the millimetres imply the whole tooth
 * came off the photo.
 */
export const DECLARED_SCALE_SHORT_MARGIN =
  "LEVEL 1 PROPOSE. Declared scale: central 8.5 mm; every width is a proportion, not a measurement of this patient. Cervical margins are this patient's, found on the frame.";

/**
 * The form library. Each entry is the canonical outline of one tooth type in its own normalised space: x across the
 * crown in [-1, 1], y from the incisal edge (0) to the cervical margin (1). A tooth on the page is one of these forms
 * scaled to its width and height and rotated onto its axis. The parameters are the anatomy the form carries:
 *   neck     half-width at the cervical margin, as a share of the widest half-width
 *   widest   where down the crown the widest point sits, 0 incisal to 1 cervical
 *   edge     half-width at the incisal edge, as a share of the widest half-width
 *   dip      how far the incisal edge's centre sits below its corners, as a share of the crown's height (a canine's cusp)
 *   corner   how square the incisal corners are, 0 round to 1 square
 *   scallop  how far the cervical margin's centre rises above its corners, as a share of height
 */
export interface FormParams {
  /** half-width at the cervical margin, as a share of the widest half-width: a crown narrows toward the gum */
  neck: number;
  /** where down the crown the widest point sits, 0 at the incisal edge, 1 at the cervical margin */
  widest: number;
  /** half-width at the incisal edge, as a share of the widest half-width */
  edge: number;
  /** how far the incisal edge's centre sits below its corners, as a share of the crown's height (a canine's cusp) */
  dip: number;
  /** how square the incisal corners are, 0 round to 1 square */
  corner: number;
  /** how far the cervical margin's centre rises above its corners, as a share of height */
  scallop: number;
  /**
   * How steeply the proximal surface leaves the contact on its way to the cervical margin, as a slope in normalised crown
   * height. 1.0 would be a straight taper; above 1 the surface tucks in just under the contact and then flattens as it meets
   * the cervical line, which is the S a real crown has through the contact rather than a straight line with a corner. It is
   * a shape, not a fit to any frame.
   */
  col: number;
  /**
   * How much higher the DISTAL incisal corner sits than the mesial one, as a share of the crown's height. A central's
   * distal corner is the shorter of the two, and the same asymmetry runs the other way round on the other side of the
   * midline, which is why the form is placed with a distal side rather than mirrored by the caller.
   */
  skew: number;
}

export const FORMS: Record<ToothKind, FormParams> = {
  // A central: widest just above the contacts, narrowing to about three quarters of the incisal width at the gum, a
  // broad curved incisal edge, the distal corner the shorter of the two.
  central: { neck: 0.7, widest: 0.26, edge: 0.92, dip: 0.09, corner: 0.85, scallop: 0.09, col: 1.7, skew: 0.05 },
  // A lateral: slimmer at the gum, a more curved edge, and a stronger corner asymmetry.
  lateral: { neck: 0.64, widest: 0.3, edge: 0.84, dip: 0.14, corner: 0.6, scallop: 0.1, col: 1.7, skew: 0.08 },
  // A canine: strongly tapered to a single cusp well below the corners, the edge much narrower than the body.
  canine: { neck: 0.55, widest: 0.34, edge: 0.42, dip: 0.3, corner: 0.35, scallop: 0.12, col: 1.6, skew: 0.04 },
};

/**
 * Half-width at height t (0 incisal, 1 cervical) for a form, in units of the widest half-width. Exported so the checks can
 * ask the shape itself rather than a sampled polygon: the peak of the width is not on a sample point, and a slope measured
 * off the nearest sample says more about the sampling than about the shape.
 */
export function halfAt(p: FormParams, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  if (c <= p.widest) {
    const u = p.widest > 1e-6 ? c / p.widest : 1;
    // incisal edge -> widest: ease out from `edge` to 1
    const s = u * u * (3 - 2 * u);
    return p.edge + (1 - p.edge) * s;
  }
  const u = p.widest < 1 - 1e-6 ? (c - p.widest) / (1 - p.widest) : 1;
  // ABOVE THE CONTACT the surface is not a straight taper. It leaves the contact steeply, tucks in toward the embrasure, and
  // then flattens as it meets the cervical line: that is the S a real crown has through the contact. A cubic Hermite with a
  // steep start slope (col) and a shallow end slope (0.2) gives it, stays monotone, and joins the widest point and the
  // cervical margin without a kink. A straight taper is col = 1, and a smoothstep (the previous shape) is col = 0.
  const startSlope = p.col;
  const endSlope = 0.2;
  const s =
    startSlope * (u * u * u - 2 * u * u + u) + (-2 * u * u * u + 3 * u * u) + endSlope * (u * u * u - u * u);
  return 1 + (p.neck - 1) * s;
}

/**
 * One form, sampled into a closed outline in its own normalised space. The polygon runs the incisal edge left to right,
 * up the distal side to the cervical margin, across it right to left, and back down the mesial side, so it closes on
 * itself with no repeated point.
 */
export function formOutline(kind: ToothKind, n = 12, distalSide: -1 | 1 = 1): Pt[] {
  const p = FORMS[kind];
  const out: Pt[] = [];
  // The height normaliser: the cervical margin's centre sits this far from the incisal plane in form space, and y is divided
  // by it at the end so that 1 is the highest point of the margin. The incisal edge's own dip and skew are multiplied by it
  // first, so those two stay exact shares of the crown's height rather than shares of the height less the scallop.
  const my = 1 + p.scallop;
  // The incisal edge: a curve that dips below its corners, with the distal corner raised by the form's skew. At the
  // mesial corner the edge sits on the incisal plane; at the distal corner it is skew of the crown's height above it.
  const edgeY = (u: number): number => {
    const dip = -p.dip * (1 - Math.pow(Math.abs(u), 2 / Math.max(0.15, p.corner)));
    const raise = p.skew * ((u * distalSide + 1) / 2);
    return (dip + raise) * my;
  };
  // 1. incisal edge, left to right
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    out.push({ x: u * halfAt(p, 0), y: edgeY(u) });
  }
  // 2. up the right side, incisal to cervical
  for (let i = 1; i <= n * 2; i++) {
    const t = i / (n * 2);
    out.push({ x: halfAt(p, t), y: t });
  }
  // 3. cervical margin, right to left, its centre higher (in form space, further from the incisal edge) by the form's own
  // scallop, which is the arc up toward the root rather than a flat line across the tooth
  for (let i = 1; i <= n; i++) {
    const u = 1 - (2 * i) / n;
    out.push({ x: u * halfAt(p, 1), y: 1 + p.scallop * (1 - u * u) });
  }
  // 4. down the left side, cervical to incisal
  for (let i = n * 2 - 1; i >= 1; i--) {
    const t = i / (n * 2);
    out.push({ x: -halfAt(p, t), y: t });
  }
  // The sampled widest point can land a hair inside 1, so the form is normalised to span exactly [-1, 1] across. The height
  // is normalised the same way: divided by the margin's own rise so that y runs from the incisal plane (0) to the highest
  // point of the cervical margin (1). Every parameter above is then exactly the share of the crown's height it says it is,
  // which is what lets a test compare a dip or a skew against `height` and mean it.
  const mx = Math.max(...out.map((q) => Math.abs(q.x)));
  return mx > 0 ? out.map((q) => ({ x: q.x / mx, y: q.y / my })) : out;
}

/** Normalised bounds of a form: the box a scaled copy fills exactly. */
export function formBox(kind: ToothKind, n = 12): { x0: number; x1: number; y0: number; y1: number } {
  const pts = formOutline(kind, n);
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/**
 * Place a form on the page: scale it to the tooth's width and height, rotate it onto the tooth's axis, and put its
 * INCISAL PLANE on the incisal anchor - the plane through the mesial corner, not the deepest point of the edge. A cusp or
 * a dome therefore hangs below the anchor by the form's own dip, which is what makes the smile curve run through the
 * corners of every tooth and dip under a canine's cusp rather than sitting under the whole arch.
 *
 * The form's own units are (half-width, crown height), so the placed outline spans exactly `width` across and reaches
 * exactly `height` above the anchor.
 */
export function placeForm(
  kind: ToothKind,
  o: { incisal: Pt; width: number; height: number; axisRad: number; n?: number; distalSide?: -1 | 1 },
): Pt[] {
  const n = o.n ?? 12;
  const pts = formOutline(kind, n, o.distalSide ?? 1);
  const sx = o.width / 2;
  // `height` is the crown's full height, from the incisal plane to the highest point of the cervical margin. The form's own
  // y is already normalised to that span (formOutline divides out the cervical scallop), so the scale is the height itself.
  const sy = o.height;
  const cs = Math.cos(o.axisRad);
  const sn = Math.sin(o.axisRad);
  return pts.map((q) => {
    // form space -> local px: across by the half-width, up the crown by the height, with the incisal plane at the anchor
    const lx = q.x * sx;
    const ly = -q.y * sy;
    return { x: o.incisal.x + lx * cs - ly * sn, y: o.incisal.y + lx * sn + ly * cs };
  });
}

/**
 * One axis per tooth, from the arch. The axis is the normal to the arch at that tooth's position, which is what makes the
 * laterals and canines fan out instead of standing vertical: on a real photograph the arch turns away at the corners and
 * the teeth follow it. The arch is fitted through the incisal anchors (a parabola in x), and its normal at a point is the
 * perpendicular to its tangent there. A vertical arch gives vertical axes, so a flat arrangement is a special case of the
 * same rule rather than a different mode.
 */
export function archAxes(points: readonly Pt[], midX?: number): number[] {
  if (points.length < 3) return points.map(() => 0);
  // The axes are the design's structure, and the design is symmetric about the dental midline, so the arch they are read
  // from is fitted with its apex ON that midline - one shape parameter, not three. That is not a convenience: with a free
  // parabola a pixel of landmark noise tips one canine and not the other, and the fan stops being a fan. The smile curve
  // is fitted freely, because that one follows the teeth rather than the design.
  let slopeAt: ((x: number) => number) | null = null;
  if (midX === undefined) {
    const f = parabola(points);
    if (f) slopeAt = (x: number) => 2 * f.a * (x - f.mx) + f.b;
  } else {
    const f = parabolaApex(points, midX);
    if (f) slopeAt = (x: number) => 2 * f.a * (x - f.apexX);
  }
  if (!slopeAt) return points.map(() => 0);
  // the axis is perpendicular to the tangent: a tangent of (1, slope) has a normal of (-slope, 1) or (slope, -1);
  // measured as an angle from straight up (0, -1), so a vertical arch gives 0.
  return points.map((q) => Math.atan(slopeAt!(q.x)));
}

/** A parabola whose apex is fixed on the midline: y = c + a (x - apexX)^2, two parameters by least squares. */
export function parabolaApex(points: readonly Pt[], apexX: number): { a: number; apexX: number; worst: number } | null {
  const n = points.length;
  if (n < 3) return null;
  // centre the quadratic term so the normal equations are two by two
  let s2 = 0, s4 = 0, t0 = 0, t2 = 0;
  for (const q of points) {
    const u = q.x - apexX;
    const u2 = u * u;
    s2 += u2;
    s4 += u2 * u2;
    t0 += q.y;
    t2 += u2 * q.y;
  }
  const det = n * s4 - s2 * s2;
  if (Math.abs(det) < 1e-9) return null;
  const c = (t0 * s4 - s2 * t2) / det;
  const a = (n * t2 - s2 * t0) / det;
  let worst = 0;
  for (const q of points) worst = Math.max(worst, Math.abs(q.y - (c + a * (q.x - apexX) * (q.x - apexX))));
  return { a, apexX, worst };
}

export interface Parabola {
  a: number;
  b: number;
  c: number;
  /** the x the fit was centred on; the slope is 2a(x - mx) + b, not 2a x + b */
  mx: number;
  at: (x: number) => number;
  /** largest |y - at(x)| over the points it was fitted to, in px */
  worst: number;
}

/**
 * Least-squares parabola y = a x^2 + b x + c through the points, in the frame's own pixel space (y grows downward). The
 * smile curve is this fit: it runs through the incisal edges and continues out past the last tooth to the corners of the
 * smile, so a design can meet it at the canines and still be a curve rather than a polyline.
 */
export function parabola(points: readonly Pt[]): Parabola | null {
  const n = points.length;
  if (n < 3) return null;
  // A flat set is a parabola with a = b = 0, and the normal equations are singular for it: answer it directly rather than
  // handing a caller NaN.
  const y0 = points[0].y;
  if (points.every((q) => Math.abs(q.y - y0) < 1e-9)) {
    return { a: 0, b: 0, c: y0, mx: points.reduce((s2, q) => s2 + q.x, 0) / n, at: () => y0, worst: 0 };
  }
  // Centre x before fitting, for conditioning: a frame 1500 px wide gives x^4 terms of order 1e12 otherwise.
  const mx = points.reduce((s, q) => s + q.x, 0) / n;
  let s0 = n, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (const q of points) {
    const x = q.x - mx;
    const x2 = x * x;
    s1 += x;
    s2 += x2;
    s3 += x2 * x;
    s4 += x2 * x2;
    t0 += q.y;
    t1 += x * q.y;
    t2 += x2 * q.y;
  }
  // normal equations for [c, b, a] with the constant column first
  const A = [
    [s0, s1, s2],
    [s1, s2, s3],
    [s2, s3, s4],
  ];
  const v = [t0, t1, t2];
  const sol = solve3(A, v);
  if (!sol) return null;
  const [c, b, a] = sol;
  const at = (x: number) => a * (x - mx) * (x - mx) + b * (x - mx) + c;
  let worst = 0;
  for (const q of points) worst = Math.max(worst, Math.abs(q.y - at(q.x)));
  return { a, b, c, mx, at, worst };
}

function solve3(A: number[][], v: number[]): number[] | null {
  const m = A.map((row, i) => [...row, v[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    if (Math.abs(m[p][i]) < 1e-12) return null;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

export type DesignMode = "trace" | "propose";

/** What the drawing is allowed to say it is. */
export interface DesignBasis {
  /** every outline here was placed from declared proportions, not from anything found on the frame */
  basis: "proportion";
  /** the sentence that has to be printed beside a millimetre figure */
  declared: string;
}

export const PROPORTION_BASIS: DesignBasis = { basis: "proportion", declared: DECLARED_SCALE_LINE };

export interface DesignedTooth {
  slot: number;
  kind: ToothKind;
  /** the two anchors: where the gum meets the crown, and the incisal edge */
  zenith: Pt;
  incisal: Pt;
  axisRad: number;
  widthMm: number;
  widthPx: number;
  /** the crown height actually drawn: the declared height, or less when a margin on the frame cut it short */
  heightPx: number;
  /** the height the declared proportion asks for, whether or not a margin cut the drawing short */
  declaredHeightPx: number;
  /** where the zenith came from: the declared proportion, or a margin found on the frame */
  zenithSource: "declared" | "margin";
  outline: Pt[];
  basis: DesignBasis["basis"];
}

export interface Design {
  mode: DesignMode;
  teeth: DesignedTooth[];
  /** the smile curve, fitted through the incisal edges and carried out to the smile's own width */
  curve: Parabola | null;
  /** the curve's own ends, in px, so a drawing can run it past the last tooth */
  curveFrom: Pt | null;
  curveTo: Pt | null;
  declared: string;
  notes: string[];
}

/** A point on a polyline sorted by x, interpolated: the incisal anchor's height under each tooth. */
export function lerpAt(pts: readonly Pt[], x: number): number {
  if (!pts.length) return 0;
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].x) {
      const t = (x - pts[i - 1].x) / (pts[i].x - pts[i - 1].x || 1);
      return pts[i - 1].y + t * (pts[i].y - pts[i - 1].y);
    }
  }
  return pts[pts.length - 1].y;
}

/** What the face gives the design: the mouth's two corners, the inner lower lip, a midline point, the lip opening. */
export interface MouthLandmarks {
  cornerR: Pt;
  cornerL: Pt;
  /**
   * Points along the inner lower lip, in any order, px. This is the level-1 stand-in for the incisal edges and it is not
   * them: see FrameRefs.incisal. It is the lip's position, and it is wrong in both directions depending on the face.
   */
  lowerLip: Pt[];
  /** a point on the facial midline at the height of the mouth, px */
  midline: Pt;
  /**
   * The inner lip opening, px: the stand-in anchors are lifted off the lower lip by a fixed share of it. It measures the
   * lip, not the teeth, and it exists only because nothing here knows where the teeth are.
   */
  opening: number;
  /** the smile's own half-width, px, so the curve can be carried past the last tooth */
  smileHalfPx: number;
}

/** The mouth's own frame: the corner line's angle, and the two coordinate changes the drawing needs. */
export interface MouthFrame {
  refs: FrameRefs;
  /** the mouth-corner line's angle in the frame, radians */
  angle: number;
  /** frame px -> the mouth's local frame (x along the corner line, y down it) */
  local: (q: Pt) => Pt;
  /** the mouth's local frame -> frame px */
  toCanvas: (q: Pt) => Pt;
  /** the lower lip's points in the local frame, sorted across */
  lowerLipLocal: Pt[];
}

/**
 * Derive the design's references from the mouth, which is the only place the two are joined: the overlay calls this with
 * live landmarks, and the offscreen proof calls it with the same landmarks moved. One derivation, so what the proof shows
 * is what the overlay draws.
 */
export function mouthRefs(m: MouthLandmarks): MouthFrame {
  const th = Math.atan2(m.cornerL.y - m.cornerR.y, m.cornerL.x - m.cornerR.x);
  const o0 = { x: (m.cornerR.x + m.cornerL.x) / 2, y: (m.cornerR.y + m.cornerL.y) / 2 };
  const cs = Math.cos(-th);
  const sn = Math.sin(-th);
  const local = (q: Pt): Pt => ({ x: (q.x - o0.x) * cs - (q.y - o0.y) * sn, y: (q.x - o0.x) * sn + (q.y - o0.y) * cs });
  const c = Math.cos(th);
  const s2 = Math.sin(th);
  const toCanvas = (q: Pt): Pt => ({ x: o0.x + q.x * c - q.y * s2, y: o0.y + q.x * s2 + q.y * c });
  const lowerLipLocal = m.lowerLip.map(local).sort((a, b) => a.x - b.x);
  const mid = local(m.midline);
  const iw = Math.hypot(m.cornerL.x - m.cornerR.x, m.cornerL.y - m.cornerR.y);
  const span = iw * 0.88;
  const wc = span / (2 * (RED_RATIO[0] + RED_RATIO[1] + RED_RATIO[2]));
  const xs: number[] = [];
  let acc = mid.x - wc * (RED_RATIO[0] + RED_RATIO[1] + RED_RATIO[2]);
  RED_RATIO.forEach((r) => {
    xs.push(acc + (r * wc) / 2);
    acc += r * wc;
  });
  return {
    refs: {
      midX: mid.x,
      // The stand-in: the lower lip's own line, lifted by 4 per cent of the opening. Not an incisal edge, and labelled so at
      // the type. A detector's measured edges replace these six points and nothing else here changes.
      incisal: xs.map((x) => ({ x, y: lerpAt(lowerLipLocal, x) - m.opening * 0.04 })),
      pxPerMm: wc / DECLARED_CENTRAL_MM,
      smileHalfPx: m.smileHalfPx,
    },
    angle: th,
    local,
    toCanvas,
    lowerLipLocal,
  };
}

export interface FrameRefs {
  /** the dental midline at the height of the incisal edges, px */
  midX: number;
  /**
   * The incisal anchors the design is built on, one per slot, right to left in KIND_ORDER.
   *
   * AT LEVEL 1 THESE ARE THE LIP'S LINE, NOT THE TEETH'S. The only source available is the inner lower lip, and the inner
   * lip line is not the incisal edge: when the lip is up it sits below the edges, and when the lip is down over the teeth
   * the edges sit behind it and the line is wherever the lip happens to be, which on that frame is above them. So these
   * anchors are the lip's position and they are wrong in both directions depending on the face.
   *
   * That is a stand-in, and it is exactly why this layer is level 1. Finding the real incisal edges is the detector's job.
   * When it supplies them, this input is swapped for the measured ones and nothing else in the layer has to move: everything
   * downstream takes points and does not care where they came from.
   */
  incisal: Pt[];
  /**
   * The gingival margin FOUND on the frame, one per slot in KIND_ORDER, optional per tooth, in this same local frame as
   * `incisal`. Absent, undefined or null for a slot means no margin was found there, and that tooth keeps the declared
   * proportion.
   *
   * THE ZENITH IS THE PATIENT'S WHERE THIS IS SUPPLIED. A found margin is a hard limit: the crown is drawn up to it and no
   * further, so the tooth is as tall as the patient's own crown allows instead of as tall as the proportion asks. The design
   * lengthens a short crown by moving its incisal edge, never by raising the gum, because a zenith drawn inside the gum is
   * not a proposal, it is a different patient: it cannot be waxed up, mocked up or stented.
   *
   * Nothing supplies this yet. It is the socket the detector's margin arrives in, and with it absent this layer behaves
   * exactly as level 1 does today.
   */
  margin?: (Pt | null | undefined)[];
  /** declared px per millimetre for this frame: the central's drawn width divided by DECLARED_CENTRAL_MM */
  pxPerMm: number;
  /** the smile's own half-width in px, so the curve can be carried past the last tooth to the corners */
  smileHalfPx: number;
}

/**
 * The level 1 design: six outlines from declared proportions, placed on the incisal anchors, each on its own arch axis,
 * with the incisal edges brought onto the fitted smile curve when the mode is "propose".
 *
 * In "propose" mode the edges move onto the curve - that is the design's whole point, a short central is lengthened to
 * meet the line. In "trace" mode the edges stay where they were given and the curve is only drawn: a trace of a real
 * crown needs the anchors found on the frame, which is level 2, so a caller that has not found them must not ask for
 * "trace" and print it as one. That is what `traceNeedsDetection` reports.
 */
export function designFromRefs(refs: FrameRefs, mode: DesignMode = "propose"): Design {
  const notes: string[] = [];
  const centralPx = DECLARED_CENTRAL_MM * refs.pxPerMm;
  const edges = KIND_ORDER.map((_, i) => {
    const given = refs.incisal[i];
    if (given) return given;
    // A short incisal array is a contract violation (six entries, null for a tooth that was not found), but a drawing with a
    // hole in it is worse than a stated default: the slot is filled from the last anchor at the midline and the note says so,
    // rather than the caller's missing tooth quietly becoming a tooth.
    notes.push(`Slot ${i} (${KIND_ORDER[i]}): no incisal anchor was supplied for this slot, so it is placed at the midline at the last anchor's height and is not on any edge of this frame.`);
    return { x: refs.midX, y: refs.incisal[refs.incisal.length - 1]?.y ?? 0 };
  });
  const curve = parabola(edges);
  if (mode === "trace") {
    notes.push("Trace needs the two anchors found on this frame, which is level 2 and not built: these outlines are proportions, so they are not a trace of these crowns.");
  }
  const placed = edges.map((q) => ({ ...q }));
  if (mode === "propose" && curve) {
    for (const q of placed) q.y = curve.at(q.x);
    notes.push("Incisal edges moved onto the fitted smile curve; that is the proposal, not the tooth that is there.");
  }
  const axes = archAxes(placed, refs.midX);
  // Height is the declared central height, not each tooth's own width over the constant: the constant is a central's
  // width to height, and a canine 0.56 of a central's width is not 0.56 of its height - it is nearly as tall and comes to
  // a cusp. So every tooth is the central's height times its own height ratio, and carries its own width separately.
  const centralHeightPx = (DECLARED_CENTRAL_MM * refs.pxPerMm) / DECLARED_W_OVER_H;
  const teeth: DesignedTooth[] = KIND_ORDER.map((kind, i) => {
    const widthMm = DECLARED_CENTRAL_MM * RED_RATIO[i];
    const widthPx = widthMm * refs.pxPerMm;
    const declaredHeightPx = centralHeightPx * HEIGHT_RATIO[i];
    const incisal = placed[i];
    const axisRad = axes[i];
    let heightPx = declaredHeightPx;
    let zenithSource: "declared" | "margin" = "declared";
    // THE ZENITH IS THE PATIENT'S WHERE A MARGIN WAS FOUND. The design lengthens a short crown by moving its incisal edge,
    // never by raising the gum, so a found margin is a hard limit: the crown is drawn up to it and no further. With no
    // margin supplied (level 1 as it stands) none of this runs and the crown stays at the declared proportion.
    const margin = refs.margin?.[i] ?? null;
    if (margin) {
      // the height available from the incisal anchor up to the margin, measured along the tooth's own axis
      const upX = -Math.sin(axisRad);
      const upY = -Math.cos(axisRad);
      const available = (margin.x - incisal.x) * upX + (margin.y - incisal.y) * upY;
      if (!(available > 0)) {
        notes.push(`Slot ${i} (${kind}): the margin given sits at or below the incisal edge, so it cannot be a cervical margin and was not used.`);
      } else if (available < declaredHeightPx) {
        heightPx = available;
        zenithSource = "margin";
        notes.push(
          `Slot ${i} (${kind}): the crown is drawn ${available.toFixed(1)} px tall, the height the margin found on the frame leaves, against the ${declaredHeightPx.toFixed(1)} px the declared proportion asks for. The gum is the patient's and the design does not raise it.`,
        );
      }
    }
    const zenith = { x: incisal.x - Math.sin(axisRad) * heightPx, y: incisal.y - Math.cos(axisRad) * heightPx };
    return {
      slot: i,
      kind,
      zenith,
      incisal,
      axisRad,
      widthMm,
      widthPx,
      heightPx,
      declaredHeightPx,
      zenithSource,
      // The distal side is away from the midline: slots 0-2 are the patient's right, so their distal corner is on the
      // screen-left side of each tooth, and the other three mirror it.
      outline: placeForm(kind, { incisal, width: widthPx, height: heightPx, axisRad, distalSide: i < 3 ? -1 : 1 }),
      basis: "proportion" as const,
    };
  });
  const from = curve && refs.smileHalfPx > 0 ? { x: refs.midX - refs.smileHalfPx, y: curve.at(refs.midX - refs.smileHalfPx) } : null;
  const to = curve && refs.smileHalfPx > 0 ? { x: refs.midX + refs.smileHalfPx, y: curve.at(refs.midX + refs.smileHalfPx) } : null;
  if (curve && curve.worst > 1) notes.push(`The smile curve does not pass within 1 px of every incisal edge (worst ${curve.worst.toFixed(1)} px): the arch is not a parabola on this face, and the edges were moved onto the fit anyway.`);
  return { mode, teeth, curve, curveFrom: from, curveTo: to, declared: DECLARED_SCALE_LINE, notes };
}

/** True when a caller asks for a trace of real crowns that this level cannot draw. */
export function traceNeedsDetection(mode: DesignMode): boolean {
  return mode === "trace";
}

/** Ray casting: is a point inside a polygon? Closed polygons only, either winding. */
export function insidePolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * How the six crowns sit against the mouth aperture. Nothing is drawn outside the aperture: a line on a lip reads as a
 * line on a tooth and the dentist can no longer tell what is proposed from what is real. Where a crown continues behind the
 * lip it is clipped and the overlay says the crown is not fully visible rather than pretending it is.
 *
 * `clipped` are the slots with part of their outline inside the aperture and part outside: those are drawn short and the
 * overlay names them. `outside` are the slots with nothing inside at all, which is a different fault - the anchors put the
 * tooth where the mouth is not - and is reported rather than drawn. An aperture of fewer than three points is no aperture
 * and reports nothing.
 */
export function apertureSplit(
  teeth: readonly DesignedTooth[],
  aperture: readonly Pt[],
): { clipped: number[]; outside: number[] } {
  const clipped: number[] = [];
  const outside: number[] = [];
  if (aperture.length < 3) return { clipped, outside };
  for (const t of teeth) {
    const inCount = t.outline.filter((q) => insidePolygon(q, aperture)).length;
    if (inCount === 0) outside.push(t.slot);
    else if (inCount < t.outline.length) clipped.push(t.slot);
  }
  return { clipped, outside };
}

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
export const DECLARED_W_OVER_H = 0.78;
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
  neck: number;
  widest: number;
  edge: number;
  dip: number;
  corner: number;
  scallop: number;
}

export const FORMS: Record<ToothKind, FormParams> = {
  // A central: nearly straight sides, widest in the cervical third, a broad flat-ish incisal curve with rounded corners.
  central: { neck: 0.9, widest: 0.74, edge: 0.94, dip: 0.05, corner: 0.85, scallop: 0.03 },
  // A lateral: narrower, shoulders that round off earlier, a more curved incisal edge, a slightly slimmer neck.
  lateral: { neck: 0.84, widest: 0.68, edge: 0.86, dip: 0.1, corner: 0.6, scallop: 0.04 },
  // A canine: tapered to a single cusp, the edge much narrower than the body, the cusp well below the corners.
  canine: { neck: 0.72, widest: 0.6, edge: 0.45, dip: 0.26, corner: 0.3, scallop: 0.05 },
};

/** Half-width at height t (0 incisal, 1 cervical) for a form, in units of the widest half-width. */
function halfAt(p: FormParams, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  if (c <= p.widest) {
    const u = p.widest > 1e-6 ? c / p.widest : 1;
    // incisal edge -> widest: ease out from `edge` to 1
    const s = u * u * (3 - 2 * u);
    return p.edge + (1 - p.edge) * s;
  }
  const u = p.widest < 1 - 1e-6 ? (c - p.widest) / (1 - p.widest) : 1;
  const s = u * u * (3 - 2 * u);
  return 1 + (p.neck - 1) * s;
}

/**
 * One form, sampled into a closed outline in its own normalised space. The polygon runs the incisal edge left to right,
 * up the distal side to the cervical margin, across it right to left, and back down the mesial side, so it closes on
 * itself with no repeated point.
 */
export function formOutline(kind: ToothKind, n = 12): Pt[] {
  const p = FORMS[kind];
  const out: Pt[] = [];
  const edgeY = (u: number): number => -p.dip * (1 - Math.pow(Math.abs(u), 2 / Math.max(0.15, p.corner)));
  // 1. incisal edge, left to right (x = u, y = edgeY(u) with the corners at 0 and the centre dipped below them)
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    out.push({ x: u * halfAt(p, 0) * 1, y: edgeY(u) });
  }
  // 2. up the right side, incisal to cervical
  for (let i = 1; i <= n * 2; i++) {
    const t = i / (n * 2);
    out.push({ x: halfAt(p, t), y: t });
  }
  // 3. cervical margin, right to left, its centre higher (in normalised y, further from the incisal edge)
  for (let i = 1; i <= n; i++) {
    const u = 1 - (2 * i) / n;
    out.push({ x: u * halfAt(p, 1), y: 1 + p.scallop * (1 - u * u) });
  }
  // 4. down the left side, cervical to incisal
  for (let i = n * 2 - 1; i >= 1; i--) {
    const t = i / (n * 2);
    out.push({ x: -halfAt(p, t), y: t });
  }
  // The sampled widest point can land a hair inside 1, so the form is normalised to span exactly [-1, 1]: the library's
  // own space is the box, and a placed form then fills the width it was given rather than 0.999 of it.
  const mx = Math.max(...out.map((q) => Math.abs(q.x)));
  return mx > 0 ? out.map((q) => ({ x: q.x / mx, y: q.y })) : out;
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
 * incisal edge midpoint on the incisal anchor. The outline fills the box (width x height) exactly, so the width printed
 * under a tooth is the width that was drawn.
 */
export function placeForm(
  kind: ToothKind,
  o: { incisal: Pt; width: number; height: number; axisRad: number; n?: number },
): Pt[] {
  const n = o.n ?? 12;
  const box = formBox(kind, n);
  const pts = formOutline(kind, n);
  const sx = o.width / Math.max(1e-9, box.x1 - box.x0);
  const sy = o.height / Math.max(1e-9, box.y1 - box.y0);
  const cs = Math.cos(o.axisRad);
  const sn = Math.sin(o.axisRad);
  return pts.map((q) => {
    // form space -> local px, with the incisal edge's own centre at the origin and the crown going up (-y)
    const lx = (q.x - (box.x0 + box.x1) / 2) * sx;
    const ly = -(q.y - box.y0) * sy;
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
export function archAxes(points: readonly Pt[]): number[] {
  if (points.length < 3) return points.map(() => 0);
  const fit = parabola(points);
  if (!fit) return points.map(() => 0);
  return points.map((q) => {
    const slope = 2 * fit.a * (q.x - fit.mx) + fit.b; // dy/dx of the arch, in the variable the fit was centred on
    // the axis is perpendicular to the tangent: a tangent of (1, slope) has a normal of (-slope, 1) or (slope, -1);
    // measured as an angle from straight up (0, -1), so a vertical arch gives 0.
    return Math.atan(slope);
  });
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
  heightPx: number;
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

export interface FrameRefs {
  /** the dental midline at the height of the incisal edges, px */
  midX: number;
  /** the incisal anchors the design is built on, one per slot, right to left in KIND_ORDER */
  incisal: Pt[];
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
  const edges = KIND_ORDER.map((_, i) => refs.incisal[i] ?? { x: refs.midX, y: refs.incisal[refs.incisal.length - 1]?.y ?? 0 });
  const curve = parabola(edges);
  if (mode === "trace") {
    notes.push("Trace needs the two anchors found on this frame, which is level 2 and not built: these outlines are proportions, so they are not a trace of these crowns.");
  }
  const placed = edges.map((q) => ({ ...q }));
  if (mode === "propose" && curve) {
    for (const q of placed) q.y = curve.at(q.x);
    notes.push("Incisal edges moved onto the fitted smile curve; that is the proposal, not the tooth that is there.");
  }
  const axes = archAxes(placed);
  // Height is the declared central height, not each tooth's own width over the constant: the constant is a central's
  // width to height, and a canine 0.56 of a central's width is not 0.56 of its height - it is nearly as tall and comes to
  // a cusp. So every tooth is the central's height times its own height ratio, and carries its own width separately.
  const centralHeightPx = (DECLARED_CENTRAL_MM * refs.pxPerMm) / DECLARED_W_OVER_H;
  const teeth: DesignedTooth[] = KIND_ORDER.map((kind, i) => {
    const widthMm = DECLARED_CENTRAL_MM * RED_RATIO[i];
    const widthPx = widthMm * refs.pxPerMm;
    const heightPx = centralHeightPx * HEIGHT_RATIO[i];
    const incisal = placed[i];
    const axisRad = axes[i];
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
      outline: placeForm(kind, { incisal, width: widthPx, height: heightPx, axisRad }),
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

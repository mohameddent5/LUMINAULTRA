/**
 * Crown-shaped outline for the design layer. Our own code: no model, no weights.
 *
 * Why this exists: the clean design outline used to be a spline through the raw tooth mask. On a real photo the mask
 * is deformed by a dark interproximal gap, a merged neighbour or a soft gingival edge, and the spline turned each
 * crown into a pointed balloon. Mohamed's reference images show the opposite: sides that follow the proximal contacts,
 * a flat incisal edge with rounded corners, and a scalloped top.
 *
 * So the mask is used for what it is good at - position, width, height and tilt - and the outline is drawn from a
 * crown model fitted to those four numbers. Nothing here measures anything: it shapes a drawing.
 */

export interface P2 {
  x: number;
  y: number;
}

export interface CrownFit {
  /** centre of the fitted crown, photo px */
  cx: number;
  cy: number;
  /** crown width and height, photo px */
  w: number;
  h: number;
  /**
   * THE ROTATION THE OUTLINE IS DRAWN AT, in degrees, positive = clockwise on screen, which is the incisal end leaning
   * image-LEFT. It is not the clinical tilt and it is not printed: crownPoly and profileOf rotate by this value, and the
   * drawn crown's incisal end has to land where the mask's does (measured: mask rotated +4 deg puts its incisal end 1.14 px
   * left of centre, the drawn outline 0.40 px left). Negating it to "fix the sign" mirrors every drawn crown, so the sign
   * here is the drawing's, and the number a dentist reads is axisDeg on the traced row (autoDesign.ts), which carries the
   * opposite sign on purpose. Not clamped: a bound that caps a number we can repeat is worse than the runaway it was
   * guarding against. Whether the estimate is believable is decided by its own repeatability and by a sanity bound, not here.
   */
  tiltDeg: number;
  /** the same estimate, kept as its own field so a caller that wants a clamped value can apply its own rule; same sign as tiltDeg */
  tiltPrincipalDeg: number;
}

export type CrownKind = "central" | "lateral" | "canine";

/** Corner rounding at the incisal corners, share of the crown width. */
export const CROWN_CORNER = 0.16;
/** How much narrower the crown is at the gingival end than at its widest point, share of the width. */
export const CROWN_CERVICAL_TAPER = 0.13;
/** Height of the widest point above the incisal edge, share of the crown height. Low, as the references show. */
export const CROWN_WIDEST_AT = 0.26;
/** Width of the incisal edge, share of the crown's widest width. The references dome the edge in. */
export const CROWN_EDGE_HALF = 0.87;
/**
 * Depth of the cervical scallop on the drawn crown, share of the crown height: the outline's top edge is highest at the
 * middle of the tooth and drops toward both corners, the way the gum sits between two teeth. His plates show it at about
 * a tenth of the crown height; the 4% used by the silhouette path was invisible on a 30 px crown.
 */
export const CROWN_CERVICAL_SCALLOP = 0.11;
/** A canine's cusp: how far its tip reaches below the corners, share of the crown height, and how wide its edge is as a
 * share of the crown's widest width. Narrower and deeper than a central, which is what reads as a point. */
export const CROWN_CANINE_DIP = 0.26;
export const CROWN_CANINE_EDGE_HALF = 0.58;
/** Incisal edge curvature depth (centre below the corners), share of the crown height. A canine gets a cusp instead. */
export const CROWN_EDGE_CURVE = 0.05;

const DEG = Math.PI / 180;

/**
 * The crown's own long-axis tilt, in degrees from vertical, from the second-moment principal axes of the filled
 * contour. Positive = the incisal end leans image-right.
 *
 * This is the number the form is stood on, so it has to be defined on any closed contour and cheap. Two things make it
 * behave: the moments are area moments of the FILLED contour, so a ragged edge counts by the area it encloses rather than
 * by where its vertices happen to land, and the long axis is the axis PERPENDICULAR to the major one whenever the crown
 * is wider than it is tall. That second point is not a detail: an anterior crown is wider than it is tall, so its major
 * axis lies ACROSS the tooth, and taking the major axis as the long axis measured a horizontal line and called it a
 * vertical one, which is why every crown used to come back at the clamp.
 */
export function principalTiltDeg(pts: readonly P2[]): number | null {
  if (!pts || pts.length < 8) return null;
  const n = pts.length;
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const cr = p.x * q.y - q.x * p.y;
    A += cr;
    cx += (p.x + q.x) * cr;
    cy += (p.y + q.y) * cr;
  }
  A *= 0.5;
  if (Math.abs(A) < 1e-6) return null;
  cx /= 6 * A;
  cy /= 6 * A;
  let ixx = 0, iyy = 0, ixy = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const cr = p.x * q.y - q.x * p.y;
    ixx += (p.y * p.y + p.y * q.y + q.y * q.y) * cr;
    iyy += (p.x * p.x + p.x * q.x + q.x * q.x) * cr;
    ixy += (p.x * q.y + 2 * p.x * p.y + 2 * q.x * q.y + q.x * p.y) * cr;
  }
  ixx /= 12 * A;
  iyy /= 12 * A;
  ixy /= 24 * A;
  const cxx = iyy - cx * cx;
  const cyy = ixx - cy * cy;
  const cxy = ixy - cx * cy;
  const major = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (const p of pts) {
    if (p.x < bx0) bx0 = p.x;
    if (p.x > bx1) bx1 = p.x;
    if (p.y < by0) by0 = p.y;
    if (p.y > by1) by1 = p.y;
  }
  const longAxis = bx1 - bx0 >= by1 - by0 ? major + Math.PI / 2 : major;
  let tilt = longAxis / DEG - 90;
  while (tilt > 90) tilt -= 180;
  while (tilt <= -90) tilt += 180;
  return tilt;
}

/** Fit a crown to a closed contour: rotated bounding box for position and size, principal axis (clamped) for tilt. */
export function fitCrown(pts: readonly P2[], rowAngleDeg = 0): CrownFit | null {
  if (!pts || pts.length < 8) return null;
  const a = -rowAngleDeg * DEG, ca = Math.cos(a), sa = Math.sin(a);
  const rot = pts.map((p) => ({ x: p.x * ca - p.y * sa, y: p.x * sa + p.y * ca }));
  const xs = rot.map((p) => p.x), ys = rot.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 2 && h > 2)) return null;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const principal = principalTiltDeg(rot);
  const tilt = principal === null ? 0 : principal;
  // back to photo coordinates
  const b = rowAngleDeg * DEG, cb = Math.cos(b), sb = Math.sin(b);
  return {
    cx: mx * cb - my * sb,
    cy: mx * sb + my * cb,
    w,
    h,
    tiltDeg: tilt,
    tiltPrincipalDeg: tilt,
  };
}

/**
 * How far the tilt estimate moves when the contour is redrawn the way a real trace would be: a pixel or two of jitter on
 * every boundary point, and the whole boundary sitting a pixel or two further in or out as a threshold setting changes.
 * Returns the full spread in degrees over those draws, or null when the contour is too small to measure.
 *
 * A principal axis is ill-conditioned on a shape that is close to isotropic, and a mask that takes in some lip is close
 * to isotropic. So the estimate is only worth drawing if it survives being traced again: this is the number that says
 * whether the tilt is a measurement or an artefact of where the mask happened to stop.
 */
export function tiltSpreadDeg(pts: readonly P2[], draws = 12, jitterPx = 1.5, offsetPx = 2): number | null {
  if (!pts || pts.length < 8) return null;
  const base = principalTiltDeg(pts);
  if (base === null) return null;
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  // a fixed seed: the same contour must give the same spread every time it is drawn, or the panel would change on reload
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const gauss = () => {
    const u = Math.max(1e-9, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  let lo = base, hi = base;
  for (let d = 0; d < draws; d++) {
    // a threshold change moves the whole boundary in or out; tracing noise moves each point on its own
    const offset = (rnd() * 2 - 1) * offsetPx;
    const jitter = jitterPx * (0.5 + rnd());
    const moved = pts.map((p) => {
      const dx = p.x - cx, dy = p.y - cy;
      const len = Math.max(1e-6, Math.hypot(dx, dy));
      const k = (len + offset) / len;
      return { x: cx + dx * k + gauss() * jitter, y: cy + dy * k + gauss() * jitter };
    });
    const t = principalTiltDeg(moved);
    if (t === null) continue;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  return hi - lo;
}

/** The midpoint between the two walls at each height, from the incisal end up over `bandShare` of the visible crown. */
function wallMidpoints(pts: readonly P2[], bandShare: number): { y: number; x: number }[] {
  const ys = pts.map((p) => p.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const visible = y1 - y0;
  if (!(visible > 4)) return [];
  const rows: { y: number; x: number }[] = [];
  const n = pts.length;
  for (let y = y1 - 2; y >= y0 + 2 + visible * (1 - bandShare); y -= 2) {
    const cross: number[] = [];
    for (let j = 0; j < n; j++) {
      const a = pts[j], b = pts[(j + 1) % n];
      if (a.y <= y !== b.y <= y) {
        const t = (y - a.y) / (b.y - a.y);
        cross.push(a.x + t * (b.x - a.x));
      }
    }
    if (cross.length >= 2) rows.push({ y, x: (Math.min(...cross) + Math.max(...cross)) / 2 });
  }
  return rows;
}

/**
 * The crown's lean taken from its two side walls: for each height, the midpoint between the left and right wall, and the
 * slope of those midpoints against height is the lean.
 *
 * The walls are the best-detected part of a contour and the top boundary is the lip, which is the worst. A principal axis
 * takes the whole shape in, lip included, and on a crown that is nearly square - a mask that runs from the incisal edge up
 * to the lip - that axis is ill-conditioned. So the lean is measured from the walls, over the lower share of the visible
 * crown only, and the moments estimate is kept as a cross-check rather than as the number.
 */
export function wallTiltDeg(pts: readonly P2[], bandShare = 0.75): number | null {
  if (!pts || pts.length < 8) return null;
  const rows = wallMidpoints(pts, bandShare);
  if (rows.length < 6) return null;
  const my = rows.reduce((a, r) => a + r.y, 0) / rows.length;
  const mx = rows.reduce((a, r) => a + r.x, 0) / rows.length;
  let num = 0, den = 0;
  for (const r of rows) {
    num += (r.y - my) * (r.x - mx);
    den += (r.y - my) * (r.y - my);
  }
  if (!(den > 0)) return null;
  return Math.atan(num / den) / DEG;
}

/** How far the wall-based lean moves when the contour is redrawn, in degrees: the same noise model as the tilt spread. */
export function wallTiltSpreadDeg(
  pts: readonly P2[],
  draws = 10,
  jitterPx = 1.5,
  offsetPx = 2,
  bandShare = 0.75,
): number | null {
  const base = wallTiltDeg(pts, bandShare);
  if (base === null) return null;
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let seed = 0x7a1c3d;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const gauss = () => {
    const u = Math.max(1e-9, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  let lo = base, hi = base;
  for (let d = 0; d < draws; d++) {
    const offset = (rnd() * 2 - 1) * offsetPx;
    const jitter = jitterPx * (0.5 + rnd());
    const moved = pts.map((p) => {
      const dx = p.x - cx, dy = p.y - cy;
      const len = Math.max(1e-6, Math.hypot(dx, dy));
      const k = (len + offset) / len;
      return { x: cx + dx * k + gauss() * jitter, y: cy + dy * k + gauss() * jitter };
    });
    const t = wallTiltDeg(moved, bandShare);
    if (t === null) continue;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  return hi - lo;
}

/** What the traced contour itself says about the crown's silhouette, in the crown's own frame. */
export interface TraceShape {
  /** height of the widest point above the incisal end, as a share of the crown height the form will be drawn at */
  widestAt: number;
  /** how far that share moved when the contour was redrawn, same units */
  widestSpread: number;
  /** height above the incisal end where the wall first reaches nine tenths of its full width, share of crown height */
  shoulder: number;
  /** how far the shoulder moved when the contour was redrawn */
  shoulderSpread: number;
  /** true when the widest point sits so near the top of the visible crown that the lip may have cut it off */
  cutByTop: boolean;
}

/** The width profile of a contour in its own frame: where it is widest and where the wall reaches full width. */
function profileOf(pts: readonly P2[], tiltDeg: number, crownHeight: number): { widestAt: number; shoulder: number; cutByTop: boolean } | null {
  if (!pts || pts.length < 8 || !(crownHeight > 1)) return null;
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  const a = -tiltDeg * DEG, ca = Math.cos(a), sa = Math.sin(a);
  const rot = pts.map((p) => ({ x: (p.x - cx) * ca - (p.y - cy) * sa, y: (p.x - cx) * sa + (p.y - cy) * ca }));
  let y0 = Infinity, y1 = -Infinity;
  for (const p of rot) {
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const visible = y1 - y0;
  if (!(visible > 4)) return null;
  const bands: { d: number; w: number }[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const d = (visible * i) / steps;
    const y = y1 - d;
    const cross: number[] = [];
    for (let j = 0, k = rot.length - 1; j < rot.length; k = j++) {
      const p = rot[j], q = rot[k];
      if (p.y <= y !== q.y <= y) {
        const t = (y - p.y) / (q.y - p.y);
        cross.push(p.x + t * (q.x - p.x));
      }
    }
    if (cross.length >= 2) bands.push({ d, w: Math.max(...cross) - Math.min(...cross) });
  }
  if (bands.length < 8) return null;
  let widest = bands[0];
  for (const b of bands) if (b.w > widest.w) widest = b;
  if (!(widest.w > 1)) return null;
  let shoulder = widest.d;
  for (const b of bands) {
    if (b.w >= widest.w * 0.9) {
      shoulder = b.d;
      break;
    }
  }
  return { widestAt: widest.d / crownHeight, shoulder: shoulder / crownHeight, cutByTop: widest.d > visible * 0.85 };
}

/**
 * Where the traced crown is actually widest, and where its wall reaches full width, with the repeatability of both.
 *
 * The widest point of a visible crown is a turning point in its width profile. It sits well below the lip on an anterior,
 * so it needs neither the gingival margin nor a scale, and it is measurable: anything about the silhouette that the frame
 * can show should come from the measurement, and the anatomy table should only supply what the frame cannot.
 */
export function traceShape(
  pts: readonly P2[],
  tiltDeg: number,
  crownHeight: number,
  draws = 10,
  jitterPx = 1.5,
  offsetPx = 2,
): TraceShape | null {
  const base = profileOf(pts, tiltDeg, crownHeight);
  if (!base) return null;
  let cx = 0, cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let seed = 0x51f3a7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const gauss = () => {
    const u = Math.max(1e-9, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  let wLo = base.widestAt, wHi = base.widestAt, sLo = base.shoulder, sHi = base.shoulder;
  for (let d = 0; d < draws; d++) {
    const offset = (rnd() * 2 - 1) * offsetPx;
    const jitter = jitterPx * (0.5 + rnd());
    const moved = pts.map((p) => {
      const dx = p.x - cx, dy = p.y - cy;
      const len = Math.max(1e-6, Math.hypot(dx, dy));
      const k = (len + offset) / len;
      return { x: cx + dx * k + gauss() * jitter, y: cy + dy * k + gauss() * jitter };
    });
    const r = profileOf(moved, tiltDeg, crownHeight);
    if (!r) continue;
    if (r.widestAt < wLo) wLo = r.widestAt;
    if (r.widestAt > wHi) wHi = r.widestAt;
    if (r.shoulder < sLo) sLo = r.shoulder;
    if (r.shoulder > sHi) sHi = r.shoulder;
  }
  return { ...base, widestSpread: wHi - wLo, shoulderSpread: sHi - sLo };
}

/** Inside a closed polygon, by ray casting. */
function insidePoly(poly: readonly P2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Refine the tilt inside a small window around the principal-axis estimate: the tilt whose form covers the traced crown
 * best wins. The search is deliberately not allowed to wander. If the best tilt sits on the edge of the window, the trace
 * and the form disagree about the lean by more than the window, so the caller reports the lean unresolved instead of
 * drawing a number the evidence did not give. A flat optimum inside the window is a resolved tilt: a symmetric crown
 * genuinely has almost no lean, and saying so is the point.
 */
export function refineTilt(
  fit: CrownFit,
  kind: CrownKind,
  prof: CrownProportions | undefined,
  measured: readonly P2[],
  windowDeg = 2,
): { tiltDeg: number; refinedDeg: number; atWindowEdge: boolean } {
  const principal = fit.tiltDeg;
  const lo = principal - windowDeg;
  const hi = principal + windowDeg;
  const flat = { tiltDeg: principal, refinedDeg: principal, atWindowEdge: false };
  if (!(hi > lo)) return flat;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of measured) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  const cells: P2[] = [];
  const nx = 34, ny = 34;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / nx;
      const y = y0 + ((j + 0.5) * (y1 - y0)) / ny;
      if (insidePoly(measured, x, y)) cells.push({ x, y });
    }
  }
  if (cells.length < 20) return flat;
  const n = Math.max(4, Math.round((hi - lo) / 0.25));
  let best = principal, bestScore = -1, bestIdx = -1;
  let bestInner = -1;
  for (let i = 0; i <= n; i++) {
    const t = lo + ((hi - lo) * i) / n;
    const poly = crownPoly({ ...fit, tiltDeg: t }, kind, 16, prof);
    let hit = 0;
    for (const c of cells) if (insidePoly(poly, c.x, c.y)) hit += 1;
    const score = hit / cells.length;
    if (i > 0 && i < n && score > bestInner) bestInner = score;
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = t;
      bestIdx = i;
    }
  }
  // only an edge that is clearly better than every interior tilt counts as a disagreement; a flat optimum that happens to
  // peak on the boundary by a hair is a resolved tilt
  const atEdge = (bestIdx === 0 || bestIdx === n) && bestScore - bestInner > 0.004;
  return { tiltDeg: atEdge ? principal : best, refinedDeg: best, atWindowEdge: atEdge };
}

/**
 * Width-to-height ratio a central incisor is held to, as width / height. A maxillary central sits near 0.78-0.80; the
 * bounds leave room for a worn or a long crown and only pull in what the mask cannot be telling us.
 */
export const CENTRAL_WH_RANGE: [number, number] = [0.70, 0.88];

/**
 * Hold a central's width-to-height ratio inside CENTRAL_WH_RANGE. A mask that runs short of the gum or swallows a
 * neighbour's shadow gives a central that is wider than tall (his own marks read up to 1.06) or a tall narrow one; the
 * width comes from the contacts and is kept, the height is what changes, and the biting edge stays where it is so the
 * crown grows or shrinks toward the gum. Returns true when the fit was changed.
 */
export function clampCrownRatio(f: CrownFit, kind: CrownKind, range: [number, number] = CENTRAL_WH_RANGE): boolean {
  if (kind !== "central") return false;
  if (!(f.w > 2 && f.h > 2)) return false;
  const r = f.w / f.h;
  const target = Math.max(range[0], Math.min(range[1], r));
  if (Math.abs(target - r) < 0.01) return false;
  const hNew = f.w / target;
  if (Math.abs(hNew - f.h) > 0.45 * f.h) return false; // too far to be a proportion fix; leave the mask alone
  const bottom = f.cy + f.h / 2;
  f.h = hNew; f.cy = bottom - hNew / 2;
  return true;
}

/** Where a crown is widest and how wide its incisal edge is, as shares of its own height and width. */
export interface CrownProportions {
  /** height of the widest point above the incisal edge, share of the crown height */
  widestAt: number;
  /** width of the incisal edge, share of the crown's widest width */
  edgeHalf: number;
  /** how much narrower the cervical neck is than the widest point, share of the widest half-width; default keeps the plate */
  taper?: number;
  /** depth of the incisal dome below the edge's corners, share of the crown height; default keeps the plate */
  dome?: number;
  /** exponent of the incisal edge curve: 2 is a parabola, higher is flatter in the middle with tighter corners */
  edgeExp?: number;
  /** how strongly the mesio-incisal corner is sharpened against the disto-incisal one (default 0.28) */
  shearGain?: number;
  /**
   * A slight waist: how much narrower the crown is at one height than the bell alone would make it, as a share of the
   * widest width, and where that height sits (0 at the incisal edge, 1 at the cervical end). His plates show it on every
   * tooth he draws - widest at the contacts, a little narrower below them, then broad again at the incisal edge - and a
   * single skewed bell cannot make that shape, which is why the forms read as rounded tiles.
   */
  waistDepth?: number;
  waistAt?: number;
  /** how wide the waist is, share of the crown height; a narrow waist reads as a pinch, a wide one as a long taper */
  waistSpread?: number;
  /**
   * Which way the mesial side lies across the crown: -1 toward -x, +1 toward +x, 0 for a symmetric edge. The mesio-incisal
   * corner is the sharper of the two and the disto-incisal corner rounder and slightly higher, and that asymmetry is the
   * strongest single cue that separates a tooth from a box.
   */
  mesial?: number;
}

/** Bounds for the per-tooth fit: outside these a mask is telling us about a shadow or a neighbour, not about a crown. */
// The upper bound on the widest point used to be 0.45, and that cap is what put the form's widest point below his: his two
// drawn centrals put it 0.57 and 0.71 of the height above the incisal edge, so a trace that reads it there was being pulled
// back down to 0.45. A cap that rewrites a reading is worse than a wide range, so the range now covers what his plates show.
export const WIDEST_AT_RANGE: [number, number] = [0.18, 0.75];
export const EDGE_HALF_RANGE: [number, number] = [0.70, 0.98];
/**
 * Exponent of the incisal edge curve. It used to stop at 1.2, and his drawn canines fitted onto that stop, which means the
 * bound was shaping the drawing rather than guarding it. Below 1 the edge turns down more sharply from its centre, which is
 * what a cusp does. What keeps a bad contour from exploiting the wider range is not this number but the per-type
 * plausibility envelope below: a shape outside it is not drawn at all.
 */
export const EDGE_EXP_RANGE: [number, number] = [0.9, 3.0];

/** The envelope a tooth type's shape is allowed to sit in. */
export interface ShapeLimits {
  widestAt: [number, number];
  edgeHalf: [number, number];
  taper: [number, number];
  dome: [number, number];
  edgeExp: [number, number];
}

/**
 * Whether a shape is one this tooth type could actually be. The form's numbers are fitted to his drawings, but a fit is not
 * a licence: if what the fit asks for lands outside the envelope for that tooth, the shape is unresolved and the caller
 * draws the trace instead of a form that would be a wrong drawing stated with confidence.
 */
export function shapeWithinLimits(prof: CrownProportions, limits: ShapeLimits): boolean {
  const ok = (v: number | undefined, r: [number, number]) => typeof v === "number" && Number.isFinite(v) && v >= r[0] && v <= r[1];
  return (
    ok(prof.widestAt, limits.widestAt) &&
    ok(prof.edgeHalf, limits.edgeHalf) &&
    ok(prof.taper, limits.taper) &&
    ok(prof.dome, limits.dome) &&
    ok(prof.edgeExp, limits.edgeExp)
  );
}

/**
 * Read the two proportions the shape can vary by off the traced mask's own width profile: the height at which the mask is
 * widest, and how wide the mask still is in its incisal band. A worn central and a long lateral then keep their own
 * shape instead of one template. Both values are clamped; a mask too small or too ragged to read returns null and the
 * default proportions are used.
 */
export function crownProportions(pts: readonly P2[], bands = 16): CrownProportions | null {
  if (!pts || pts.length < 12) return null;
  const ys = pts.map((p) => p.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys), h = y1 - y0;
  if (!(h > 8)) return null;
  const at = (y: number) => Math.min(bands - 1, Math.max(0, Math.floor(((y - y0) / h) * bands)));
  const L: (number | null)[] = Array(bands).fill(null), R: (number | null)[] = Array(bands).fill(null);
  for (const p of pts) { const i = at(p.y); L[i] = L[i] === null ? p.x : Math.min(L[i]!, p.x); R[i] = R[i] === null ? p.x : Math.max(R[i]!, p.x); }
  for (let i = 0; i < bands; i++) if (L[i] === null) { const j = i === 0 ? 1 : -1; L[i] = L[i + j]; R[i] = R[i + j]; }
  if (L.some((x) => x === null) || R.some((x) => x === null)) return null;
  const W = R.map((r, i) => r! - L[i]!);
  const wMax = Math.max(...W);
  if (!(wMax > 4)) return null;
  const iMax = W.indexOf(wMax);
  const widestAt = Math.max(WIDEST_AT_RANGE[0], Math.min(WIDEST_AT_RANGE[1], (bands - 1 - iMax) / (bands - 1)));
  const iEdge = Math.max(0, Math.floor(bands * 0.8));
  const edgeHalf = Math.max(EDGE_HALF_RANGE[0], Math.min(EDGE_HALF_RANGE[1], Math.max(...W.slice(iEdge)) / wMax));
  return { widestAt, edgeHalf };
}

/**
 * The crown outline for a fitted crown, as a closed polygon in photo coordinates.
 * Shape, from the reference plates (image-5e52f7c6): the widest point sits low, about a third of the height above the
 * incisal edge; below it the sides come in to a domed incisal edge that is narrower than the body; above it the sides
 * taper to the cervical neck, and the cervical end is scalloped with the zenith at the centre. That is what stops the
 * outline reading as a box: a box is widest all the way down and flat across the edge.
 * Everything is built in crown-local units (y from 0 at the edge to -h at the top), normalised to exactly the fitted
 * box, then tilted and placed.
 */
export function crownPoly(f: CrownFit, kind: CrownKind = "central", n = 10, prof?: CrownProportions): P2[] {
  const { w, h } = f;
  const hw = w / 2;
  const tp = prof && typeof prof.taper === "number" ? Math.max(0.05, Math.min(0.45, prof.taper)) : CROWN_CERVICAL_TAPER;
  // the incisal dip: a canine's cusp by default, but the tooth type's own value when the table supplies one. The constant is
  // the fallback for callers that draw a crown without a table entry (the test harness, a shape probe), not an override.
  const dip =
    (prof && typeof prof.dome === "number" ? prof.dome : kind === "canine" ? CROWN_CANINE_DIP : CROWN_EDGE_CURVE * 2) * h;
  // half-width at height t (t = 0 at the incisal edge, 1 at the cervical end), in units of the half-width
  const widestAt = prof ? Math.max(WIDEST_AT_RANGE[0], Math.min(WIDEST_AT_RANGE[1], prof.widestAt)) : CROWN_WIDEST_AT;
  // a canine ends in a single cusp: its edge is much narrower than the body, and the cusp reaches further down than a
  // central's dome. His plates draw 13 and 23 that way; with the shared proportions they came out as rounded corners.
  const edgeHalfRaw = prof ? Math.max(EDGE_HALF_RANGE[0], Math.min(EDGE_HALF_RANGE[1], prof.edgeHalf)) : CROWN_EDGE_HALF;
  const edgeHalf = prof ? edgeHalfRaw : kind === "canine" ? Math.min(edgeHalfRaw, CROWN_CANINE_EDGE_HALF) : edgeHalfRaw;
  // ONE continuous width profile over the height, with no piecewise join. A skewed bell: the max sits where the anatomy
  // puts it, and its two tails are set by the two anatomical widths - the incisal edge and the neck - so the silhouette
  // has no straight band and no seam where the curvature changes.
  //   w(t) = exp(-0.5 * ((t - peak) / s(t))^2),  t = 0 at the incisal edge, 1 at the neck
  // Solving each tail for the width it must reach gives s from the proportions themselves.
  const peak = Math.min(0.95, Math.max(0.05, widestAt));
  const s1 = peak / Math.sqrt(2 * Math.log(1 / Math.max(0.05, Math.min(0.99, edgeHalf))));
  const s2 = (1 - peak) / Math.sqrt(2 * Math.log(1 / Math.max(0.05, Math.min(0.99, 1 - tp))));
  const smoothstep = (x: number) => {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  };
  const waistDepth = prof && typeof prof.waistDepth === "number" ? Math.max(0, Math.min(0.30, prof.waistDepth)) : 0;
  const waistAt = prof && typeof prof.waistAt === "number" ? Math.max(0.05, Math.min(0.90, prof.waistAt)) : 0.40;
  const waistSpread = prof && typeof prof.waistSpread === "number" ? Math.max(0.08, Math.min(0.35, prof.waistSpread)) : 0.16;
  const halfAt = (t: number) => {
    // the falloff is itself a smooth function of t, so the profile is smooth across the peak as well as at the ends
    const sg = s1 + (s2 - s1) * smoothstep(t);
    const bell = Math.exp(-0.5 * Math.pow((t - peak) / Math.max(1e-4, sg), 2));
    // and one more term on top of it: the waist. A bell is monotonic either side of its peak, so it cannot be widest at
    // the contacts, narrower just below them, and broad again at the incisal edge. His drawn centrals are exactly that,
    // and without this term the form is 0.97 of its widest width where he draws 0.90 and 0.86.
    if (!(waistDepth > 0)) return bell;
    const waist = 1 - waistDepth * Math.exp(-0.5 * Math.pow((t - waistAt) / waistSpread, 2));
    return bell * waist;
  };
  const local: P2[] = [];
  // 1. incisal edge, left to right: a dome, its centre below the corners
  const mesial = prof && typeof prof.mesial === "number" ? Math.max(-1, Math.min(1, prof.mesial)) : 0;
  const edgeExp = prof && typeof prof.edgeExp === "number" ? Math.max(EDGE_EXP_RANGE[0], Math.min(EDGE_EXP_RANGE[1], prof.edgeExp)) : 1.5;
  const shearGain = prof && typeof prof.shearGain === "number" ? Math.max(0, Math.min(1, prof.shearGain)) : 0.28;
  for (let i = 0; i <= n; i++) {
    const u = -1 + (2 * i) / n;
    // the dome, sheared so the corner on the mesial side sits sharper (lower) and the distal corner higher and rounder
    const shear = mesial * shearGain * u;
    // the edge is a flatter curve that turns down more steeply at its ends (a superellipse, exponent 1.5) instead of a
    // parabola, so each incisal corner reads as a corner with a radius rather than as a wall meeting a flat edge
    const dome = dip * (1 - Math.pow(Math.abs(u), edgeExp));
    local.push({ x: u * edgeHalf * hw, y: dome * (1 - shear) - mesial * 0.035 * h * u });
  }
  // 2. up the right side: out to the widest point, then in to the cervical neck
  for (let i = 1; i <= n * 2; i++) { const t = i / (n * 2); local.push({ x: halfAt(t) * hw, y: -h * t }); }
  // 3. cervical end, right to left, highest at the centre (the zenith)
  for (let i = 1; i <= n; i++) { const u = 1 - (2 * i) / n; local.push({ x: u * halfAt(1) * hw, y: -h - (1 - u * u) * CROWN_CERVICAL_SCALLOP * h }); }
  // 4. down the left side, cervical neck to the widest point, then in to the incisal corner
  for (let i = n * 2 - 1; i >= 1; i--) { const t = i / (n * 2); local.push({ x: -halfAt(t) * hw, y: -h * t }); }
  // normalise to exactly the fitted box, then tilt and place
  const xs = local.map((q) => q.x), ys = local.map((q) => q.y);
  const sx = w / Math.max(1e-6, Math.max(...xs) - Math.min(...xs));
  const sy = h / Math.max(1e-6, Math.max(...ys) - Math.min(...ys));
  const ox = (Math.max(...xs) + Math.min(...xs)) / 2, oy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const t0 = f.tiltDeg * DEG, ct = Math.cos(t0), st = Math.sin(t0);
  return local.map((q) => {
    const x = (q.x - ox) * sx, y = (q.y - oy) * sy;
    return { x: f.cx + x * ct - y * st, y: f.cy + x * st + y * ct };
  });
}

/** How much narrower the silhouette is at the gingival end, share of its own width, when the mask is followed directly. */
export const CROWN_SIL_TAPER = 0.10;
/** Depth of the gingival scallop at the centre of the facial surface, share of the crown height. */
export const CROWN_SIL_SCALLOP = 0.04;

export interface CrownBounds { left?: number | null; right?: number | null }

/**
 * The crown outline that follows the traced mask's own silhouette, with the crown model correcting only what the mask
 * gets wrong: the incisal corners (rounded by a short smoothing pass), the cervical third (narrowed toward the gum) and
 * the gingival end (a shallow scallop, highest at the centre). Left and right edges are read per horizontal band off
 * the contour, so the outline hugs the tooth and meets its neighbour where the mask does.
 *
 * Returns null when the mask cannot be a single crown - merged with a neighbour at the gum, pointed at the incisal end,
 * or ragged - and the caller then draws the plain crown polygon, which is regular but boxier.
 */
export function crownSilhouette(pts: readonly P2[], bounds: CrownBounds = {}, bands = 26): P2[] | null {
  if (!pts || pts.length < 12) return null;
  const ys = pts.map((p) => p.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys), h = y1 - y0;
  if (!(h > 6)) return null;
  const at = (y: number) => Math.min(bands - 1, Math.max(0, Math.floor(((y - y0) / h) * bands)));
  const L: (number | null)[] = Array(bands).fill(null), R: (number | null)[] = Array(bands).fill(null);
  for (const p of pts) { const i = at(p.y); L[i] = L[i] === null ? p.x : Math.min(L[i]!, p.x); R[i] = R[i] === null ? p.x : Math.max(R[i]!, p.x); }
  // a band with no contour point takes the nearest filled band's edges
  for (let i = 0; i < bands; i++) if (L[i] === null) { let j = 1; while (j < bands && L[i - j] === null && L[i + j] === null) j++; const a = L[i - j] ?? null, b = L[i + j] ?? null; L[i] = a ?? b; R[i] = R[i - j] ?? R[i + j] ?? null; }
  if (L.some((x) => x === null) || R.some((x) => x === null)) return null;
  const sm = (arr: number[]) => { let a = arr; for (let k = 0; k < 2; k++) a = a.map((v, i) => (a[Math.max(0, i - 1)] + 2 * v + a[Math.min(a.length - 1, i + 1)]) / 4); return a; };
  let lf = sm(L as number[]), rf = sm(R as number[]);
  const W = rf.map((r, i) => r - lf[i]);
  const wMax = Math.max(...W);
  if (!(wMax > 4)) return null;
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const wTop = avg(W.slice(0, 3)), wBot = avg(W.slice(-3));
  if (wTop > 1.12 * wMax) return null; // the gum end is wider than the body: merged with a neighbour
  if (wBot < 0.55 * wMax) return null; // pinched at the incisal end: a balloon, not a crown
  let jump = 0;
  for (let i = 1; i < bands; i++) jump = Math.max(jump, Math.abs(lf[i] - lf[i - 1]), Math.abs(rf[i] - rf[i - 1]));
  if (jump > 0.22 * wMax) return null; // ragged edge
  // contacts: where the neighbours nearly touch, this crown ends on the shared boundary
  if (bounds.left != null || bounds.right != null) {
    for (let i = 0; i < bands; i++) { if (bounds.left != null) lf[i] = Math.max(lf[i], bounds.left); if (bounds.right != null) rf[i] = Math.min(rf[i], bounds.right); }
  }
  // cervical third: narrow toward the gum about the band's own centre
  const zone = Math.max(2, Math.round(bands * 0.3));
  for (let i = 0; i < zone; i++) {
    const k = i / zone, shrink = 1 - CROWN_SIL_TAPER * (1 - k), c = (lf[i] + rf[i]) / 2, half = ((rf[i] - lf[i]) / 2) * shrink;
    lf[i] = c - half; rf[i] = c + half;
  }
  const yAt = (i: number) => y0 + (h * (i + 0.5)) / bands;
  const out: P2[] = [];
  for (let i = bands - 1; i >= 0; i--) out.push({ x: rf[i], y: yAt(i) }); // up the right side, incisal to cervical
  const cxT = (lf[0] + rf[0]) / 2, hT = (rf[0] - lf[0]) / 2, dep = CROWN_SIL_SCALLOP * h;
  for (let i = 1; i <= 6; i++) { const u = 1 - (2 * i) / 7; out.push({ x: cxT + u * hT, y: y0 - dep * (1 - u * u) }); } // gingival scallop
  for (let i = 0; i < bands; i++) out.push({ x: lf[i], y: yAt(i) }); // down the left side
  const low = pts.filter((p) => p.y > y1 - 0.12 * h).sort((a, b) => a.x - b.x)
    .map((p) => ({ x: Math.min(bounds.right ?? Infinity, Math.max(bounds.left ?? -Infinity, p.x)), y: p.y }));
  if (low.length >= 3) { const step = Math.max(1, Math.floor(low.length / 8)); for (let i = 0; i < low.length; i += step) out.push({ x: low[i].x, y: low[i].y }); }
  else { out.push({ x: lf[bands - 1], y: y1 }, { x: rf[bands - 1], y: y1 }); }
  // one short smoothing pass rounds the incisal corners without flattening the edge
  const n = out.length;
  return out.map((q, i) => ({ x: (out[(i + n - 1) % n].x + 2 * q.x + out[(i + 1) % n].x) / 4, y: (out[(i + n - 1) % n].y + 2 * q.y + out[(i + 1) % n].y) / 4 }));
}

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
  /** long-axis tilt, degrees, positive = incisal end leans image-right. Limited to +-6 deg so a ragged mask cannot send it sideways. */
  tiltDeg: number;
}

export type CrownKind = "central" | "lateral" | "canine";

/** Corner rounding at the incisal corners, share of the crown width. */
export const CROWN_CORNER = 0.16;
/** How much narrower the crown is at the gingival end than at its widest point, share of the width. */
export const CROWN_CERVICAL_TAPER = 0.18;
/** Height of the widest point above the incisal edge, share of the crown height. */
export const CROWN_WIDEST_AT = 0.62;
/** Incisal edge curvature depth (centre below the corners), share of the crown height. A canine gets a cusp instead. */
export const CROWN_EDGE_CURVE = 0.05;

const DEG = Math.PI / 180;

/** Fit a crown to a closed contour: rotated bounding box for position and size, principal axis (clamped) for tilt. */
export function fitCrown(pts: readonly P2[], rowAngleDeg = 0): CrownFit | null {
  if (!pts || pts.length < 8) return null;
  const a = -rowAngleDeg * DEG, ca = Math.cos(a), sa = Math.sin(a);
  const rot = pts.map((p) => ({ x: p.x * ca - p.y * sa, y: p.x * sa + p.y * ca }));
  const xs = rot.map((p) => p.x), ys = rot.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 2 && h > 2)) return null;
  // principal axis in the rotated frame; +y is "down" (toward the incisal edge) in photo coordinates
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of rot) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  let th = 0.5 * Math.atan2(2 * sxy, sxx - syy); // angle of the major axis from +x
  let ax = Math.cos(th), ay = Math.sin(th);
  if (ay < 0) { ax = -ax; ay = -ay; } // point "down" in photo space
  const tilt = Math.max(-6, Math.min(6, Math.atan2(ax, ay) / DEG));
  // back to photo coordinates
  const b = rowAngleDeg * DEG, cb = Math.cos(b), sb = Math.sin(b);
  return { cx: mx * cb - my * sb, cy: mx * sb + my * cb, w, h, tiltDeg: tilt };
}

/**
 * The crown outline for a fitted crown, as a closed polygon in photo coordinates.
 * Walk: incisal edge left to right, up the right side to the widest point and on to the cervical corner,
 * across the gingival end, then down the left side back to the edge.
 * Everything is built in crown-local units (x in [-w/2, w/2], y from 0 at the edge to -h at the top), normalised to
 * exactly the fitted box, then tilted and placed.
 */
export function crownPoly(f: CrownFit, kind: CrownKind = "central", n = 6): P2[] {
  const { w, h } = f;
  const hw = w / 2;
  const r = Math.min(CROWN_CORNER * w, 0.45 * hw, 0.3 * h);
  const tp = CROWN_CERVICAL_TAPER;
  const dip = (kind === "canine" ? 0.14 : CROWN_EDGE_CURVE * 2) * h;
  const edge = (u: number) => dip * (1 - u * u) - dip * 0.15; // u in [-1,1]; +y is down, so the centre sits lower
  const local: P2[] = [];
  const cu = 1 - r / hw;
  // 1. incisal edge, left to right
  for (let i = 0; i <= n; i++) { const u = -cu + (2 * cu * i) / n; local.push({ x: u * hw, y: edge(u) }); }
  // 2. right incisal corner, then the right side out to the widest point and in to the cervical corner
  local.push({ x: hw, y: -r * 0.35 });
  const yWide = -h * CROWN_WIDEST_AT;
  for (let i = 1; i <= n; i++) { const t = i / n; local.push({ x: hw, y: -r * 0.35 + (yWide + r * 0.35) * t }); }
  for (let i = 1; i <= n; i++) { const t = i / n; local.push({ x: hw * (1 - tp * t), y: yWide + (-h - yWide) * t }); }
  // 3. gingival end, right to left, highest at the centre (the zenith)
  for (let i = 0; i <= n; i++) { const u = 1 - (2 * i) / n; local.push({ x: u * hw * (1 - tp), y: -h - (1 - u * u) * 0.04 * h }); }
  // 4. left side down to the widest point, then to the incisal corner
  for (let i = 1; i <= n; i++) { const t = i / n; local.push({ x: -hw * (1 - tp * (1 - t)), y: -h + (h + yWide) * t }); }
  for (let i = 1; i <= n; i++) { const t = i / n; local.push({ x: -hw, y: yWide + (-r * 0.35 - yWide) * t }); }
  local.push({ x: -hw, y: -r * 0.35 });
  // normalise to exactly the fitted box, then tilt and place
  const xs = local.map((q) => q.x), ys = local.map((q) => q.y);
  const sx = w / Math.max(1e-6, Math.max(...xs) - Math.min(...xs));
  const sy = h / Math.max(1e-6, Math.max(...ys) - Math.min(...ys));
  const ox = (Math.max(...xs) + Math.min(...xs)) / 2, oy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const t = f.tiltDeg * DEG, ct = Math.cos(t), st = Math.sin(t);
  return local.map((q) => {
    const x = (q.x - ox) * sx, y = (q.y - oy) * sy;
    return { x: f.cx + x * ct - y * st, y: f.cy + x * st + y * ct };
  });
}

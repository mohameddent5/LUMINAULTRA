/**
 * Per-tooth contour editing engine (B3.6, M5.1, M2.3). Pure geometry, no DOM.
 * A traced outline is reduced to a few control points; the user moves one, the
 * outline is rebuilt, and overlap with the neighbours is re-checked after every
 * edit. The automatic outline is kept untouched next to the edited one, and each
 * edit is logged with how far it moved the outline (max and mean px).
 * Status: engine and tests only. No screen uses it yet.
 */
export interface Pt { x: number; y: number }

const perim = (p: Pt[]) => p.reduce((s, q, i) => s + Math.hypot(p[(i + 1) % p.length].x - q.x, p[(i + 1) % p.length].y - q.y), 0);

/** k control points spaced evenly along the closed outline. */
export function controlPoints(poly: Pt[], k = 12): Pt[] {
  if (poly.length < 3) return poly.slice();
  const L = perim(poly), out: Pt[] = [];
  let acc = 0, seg = 0, next = 0;
  for (let c = 0; c < k; c++) {
    next = (L * c) / k;
    while (acc + Math.hypot(poly[(seg + 1) % poly.length].x - poly[seg].x, poly[(seg + 1) % poly.length].y - poly[seg].y) < next && seg < poly.length - 1) { acc += Math.hypot(poly[(seg + 1) % poly.length].x - poly[seg].x, poly[(seg + 1) % poly.length].y - poly[seg].y); seg++; }
    const a = poly[seg], b = poly[(seg + 1) % poly.length], d = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = Math.max(0, Math.min(1, (next - acc) / d));
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/** Closed Catmull-Rom through the control points. */
export function toPolygon(cp: Pt[], per = 6): Pt[] {
  const n = cp.length, out: Pt[] = [];
  if (n < 3) return cp.slice();
  for (let i = 0; i < n; i++) {
    const p0 = cp[(i + n - 1) % n], p1 = cp[i], p2 = cp[(i + 1) % n], p3 = cp[(i + 2) % n];
    for (let u = 0; u < per; u++) {
      const s = u / per, s2 = s * s, s3 = s2 * s;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * s + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * s2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * s3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * s + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * s2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * s3),
      });
    }
  }
  return out;
}

export function moveControlPoint(cp: Pt[], i: number, to: Pt): Pt[] { return cp.map((q, j) => (j === i ? { x: to.x, y: to.y } : q)); }

const inside = (p: Pt, poly: Pt[]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const area = (p: Pt[]) => Math.abs(p.reduce((s, q, i) => s + (q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y), 0)) / 2;

/** Overlap area of two outlines as a fraction of the smaller one (grid estimate, 1 px steps). */
export function overlapFraction(a: Pt[], b: Pt[]): number {
  const x0 = Math.max(Math.min(...a.map((p) => p.x)), Math.min(...b.map((p) => p.x))), x1 = Math.min(Math.max(...a.map((p) => p.x)), Math.max(...b.map((p) => p.x)));
  const y0 = Math.max(Math.min(...a.map((p) => p.y)), Math.min(...b.map((p) => p.y))), y1 = Math.min(Math.max(...a.map((p) => p.y)), Math.max(...b.map((p) => p.y)));
  if (x1 <= x0 || y1 <= y0) return 0;
  let c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const p = { x: x + 0.5, y: y + 0.5 }; if (inside(p, a) && inside(p, b)) c++; }
  return c / Math.max(1, Math.min(area(a), area(b)));
}

export interface OverlapFlag { a: number; b: number; fraction: number }
/** M2 re-check over neighbouring teeth (sorted left to right). Real overlap is reported as crowding, never silently removed. */
export function recheckOverlaps(polys: Pt[][], flagAbove = 0.01): OverlapFlag[] {
  const out: OverlapFlag[] = [];
  for (let i = 0; i + 1 < polys.length; i++) { const f = overlapFraction(polys[i], polys[i + 1]); if (f > flagAbove) out.push({ a: i, b: i + 1, fraction: Math.round(f * 1000) / 1000 }); }
  return out;
}

export interface EditLogEntry { tooth: number; point: number; maxShiftPx: number; meanShiftPx: number; overlaps: OverlapFlag[] }
/** Apply one edit: returns the new outline, the check result and an append-only log entry. The automatic outline is passed in and never modified. */
export function applyEdit(auto: Pt[], current: Pt[], toothIndex: number, point: number, to: Pt, neighbours: { left?: Pt[]; right?: Pt[] }, k = 12, currentCp?: Pt[]) {
  // The grabbed handle is an edge: it lands exactly on the pointer, and the control points next to it travel with it
  // (full shift for the two neighbours, less beyond), so the tooth keeps its shape instead of leaving the neighbours behind.
  const cp0 = currentCp && currentCp.length >= 3 ? currentCp : controlPoints(current, k), n0 = cp0.length;
  const W = [1, 1, 0.6, 0.25], dx = to.x - cp0[point].x, dy = to.y - cp0[point].y;
  const cp = cp0.map((q, j) => { const o = Math.min((j - point + n0) % n0, (point - j + n0) % n0), w = o < W.length ? W[o] : 0; return o === 0 ? { x: to.x, y: to.y } : w ? { x: q.x + dx * w, y: q.y + dy * w } : q; }), poly = toPolygon(cp);
  const base = toPolygon(controlPoints(auto, k));
  const sh = poly.map((p, i) => Math.hypot(p.x - base[i].x, p.y - base[i].y));
  const list = [neighbours.left, poly, neighbours.right].filter(Boolean) as Pt[][];
  const overlaps = recheckOverlaps(list);
  const entry: EditLogEntry = { tooth: toothIndex, point, maxShiftPx: Math.round(Math.max(...sh) * 10) / 10, meanShiftPx: Math.round((sh.reduce((s, v) => s + v, 0) / sh.length) * 10) / 10, overlaps };
  return { poly, controlPoints: cp, entry };
}

/** Ray-cast point-in-outline test. */
export function pointInPoly(p: Pt, poly: Pt[]): boolean { return inside(p, poly); }

/** Distance from a point to the nearest outline edge, in px. */
export function distToPoly(p: Pt, poly: Pt[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return d;
}

/** Signed-area magnitude of an outline, px squared. */
export function polyArea(poly: Pt[]): number { return area(poly); }

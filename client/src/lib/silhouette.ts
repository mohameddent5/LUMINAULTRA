/**
 * The drawing itself: a smooth crown silhouette and the line work a dentist reads, from the traced contour.
 *
 * The traced contour is a polyline through sampled points, so drawn directly it reads as a polygon with visible straight
 * segments. This module resamples it, closes it, and strokes it as one smooth closed cubic through Catmull-Rom control points,
 * so the line follows the tooth's own mesial and distal convexity, its cervical curvature and its incisal edge without corners.
 * It adds the lines a design carries: each tooth's long axis, the interproximal contact lines, one incisal arc through the
 * actual incisal edges, the midline, and the crown's own surface anatomy inside the outline.
 *
 * Nothing here measures anything. It draws what the contour says, smoothly.
 */
export type Pt = { x: number; y: number };

/** Resample a closed polyline to n points, evenly spaced by arc length. */
export function resampleClosed(pts: Pt[], n = 64): Pt[] {
  if (pts.length < 3) return pts.slice();
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    seg.push(l); total += l;
  }
  if (total === 0) return pts.slice();
  const out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const target = (total * k) / n;
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      if (acc + seg[i] >= target) {
        const t = seg[i] === 0 ? 0 : (target - acc) / seg[i];
        const a = pts[i], b = pts[(i + 1) % pts.length];
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        break;
      }
      acc += seg[i];
    }
  }
  return out;
}

/** One smooth closed cubic through the points: Catmull-Rom converted to bezier handles. No straight segments anywhere. */
export function splineThrough(ctx: CanvasRenderingContext2D, pts: Pt[], closed = true) {
  const n = pts.length;
  if (n < 3) return;
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  ctx.moveTo(pts[0].x, pts[0].y);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
  }
  if (closed) ctx.closePath();
}

export type ToothShape = { fdi: number; pts: Pt[]; x0: number; x1: number; y0: number; y1: number; cx: number; incisalY: number; cervicalY: number };

/** The contour, smoothed and measured only in its own box, ready to draw. */
export function shapeOf(fdi: number, contour: Pt[]): ToothShape {
  const pts = resampleClosed(contour, 56);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { fdi, pts, x0, x1, y0, y1, cx: (x0 + x1) / 2, incisalY: y1, cervicalY: y0 };
}

/**
 * One crown, drawn the way the reference draws it: the silhouette as a single smooth white curve, its long axis as a thin line
 * from the cervical margin to the incisal edge, and the crown's surface anatomy as two faint lines running down the labial
 * face, which is what makes a drawn tooth read as a tooth rather than a bubble.
 */
export function drawCrown(ctx: CanvasRenderingContext2D, t: ToothShape, o: { color: string; lw: number; anatomy?: boolean; axis?: boolean }) {
  ctx.save();
  ctx.strokeStyle = o.color; ctx.lineWidth = o.lw; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.beginPath(); splineThrough(ctx, t.pts, true); ctx.stroke();
  if (o.axis !== false) {
    ctx.beginPath();
    const h = t.y1 - t.y0, w = t.x1 - t.x0;
    // The axis is the tooth's own long axis, taken from the contour's principal direction, not a vertical line dropped in.
    let sxx = 0, sxy = 0, syy = 0;
    for (const p of t.pts) { const dx = p.x - t.cx, dy = p.y - (t.y0 + h / 2); sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2;
    const dx = Math.cos(ang) * h * 0.52, dy = Math.sin(ang) * h * 0.52;
    ctx.globalAlpha = 0.75; ctx.lineWidth = Math.max(1, o.lw * 0.7);
    ctx.moveTo(t.cx - dx, t.y0 + h / 2 - dy); ctx.lineTo(t.cx + dx, t.y0 + h / 2 + dy); ctx.stroke();
    ctx.globalAlpha = 1;
    void w;
  }
  if (o.anatomy !== false) {
    // Two labial lobes and the incisal third: drawn from the contour's own width, not from a fixed template.
    const h = t.y1 - t.y0, w = t.x1 - t.x0;
    ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(1, o.lw * 0.6);
    for (const f of [0.34, 0.66]) {
      ctx.beginPath();
      const x = t.x0 + w * f;
      ctx.moveTo(x, t.y0 + h * 0.18);
      ctx.bezierCurveTo(x - w * 0.03, t.y0 + h * 0.45, x - w * 0.02, t.y0 + h * 0.7, x, t.y1 - h * 0.12);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(t.x0 + w * 0.2, t.y0 + h * 0.62);
    ctx.bezierCurveTo(t.x0 + w * 0.42, t.y0 + h * 0.58, t.x0 + w * 0.62, t.y0 + h * 0.58, t.x0 + w * 0.8, t.y0 + h * 0.62);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** The incisal arc: one smooth curve through each crown's incisal-most point, drawn as a curve and not a polyline. */
export function drawIncisalArc(ctx: CanvasRenderingContext2D, teeth: ToothShape[], o: { color: string; lw: number }) {
  const ordered = [...teeth].sort((a, b) => a.cx - b.cx).map((t) => ({ x: t.cx, y: t.incisalY }));
  if (ordered.length < 3) return;
  ctx.save(); ctx.strokeStyle = o.color; ctx.lineWidth = o.lw; ctx.lineJoin = "round";
  ctx.beginPath(); splineThrough(ctx, ordered, false); ctx.stroke(); ctx.restore();
}

/** A contact line at each interproximal, drawn between the two crowns rather than across them. */
export function drawContacts(ctx: CanvasRenderingContext2D, teeth: ToothShape[], o: { color: string; lw: number }) {
  const ordered = [...teeth].sort((a, b) => a.cx - b.cx);
  ctx.save(); ctx.strokeStyle = o.color; ctx.lineWidth = o.lw;
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i], b = ordered[i + 1];
    const x = (a.x1 + b.x0) / 2;
    const yTop = Math.max(a.cervicalY, b.cervicalY) + (Math.min(a.incisalY, b.incisalY) - Math.max(a.cervicalY, b.cervicalY)) * 0.18;
    const yBot = Math.min(a.incisalY, b.incisalY) - 2;
    if (yBot - yTop < 4) continue;
    ctx.beginPath(); ctx.moveTo(x, yTop); ctx.lineTo(x, yBot); ctx.stroke();
  }
  ctx.restore();
}

/** The midline, at the contact between the two centrals, full height of the drawing. */
export function drawMidline(ctx: CanvasRenderingContext2D, teeth: ToothShape[], o: { color: string; lw: number; y0: number; y1: number }) {
  const cs = teeth.filter((t) => t.fdi === 11 || t.fdi === 21);
  if (cs.length < 2) return;
  const x = (Math.max(cs[0].x1, cs[1].x1) + Math.min(cs[0].x0, cs[1].x0)) / 2;
  ctx.save(); ctx.strokeStyle = o.color; ctx.lineWidth = o.lw; ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.moveTo(x, o.y0); ctx.lineTo(x, o.y1); ctx.stroke(); ctx.restore();
}

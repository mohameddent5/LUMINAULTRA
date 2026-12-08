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
 *   4. each tooth's long axis, inside the crown;
 *   5. a vertical contact line in each interproximal, between the two outlines;
 *   6. one smooth incisal arc through the actual incisal edges, in its own colour;
 *   7. the midline.
 *
 * NO NUMBERS. No millimetres, no rulers, no percentages, no offsets. This panel is a drawing.
 */

export type Pt = { x: number; y: number };

export type ToothContour = { fdi: number; points: Pt[] };

export type PanelStyle = {
  /** Output width in px. The frame keeps the photograph's own aspect. */
  width: number;
  height: number;
  /** One line weight for every outline, in px, at the output width. */
  lineWidth: number;
  photo: { saturate: number; brightness: number; contrast: number };
  colours: { outline: string; arc: string; contact: string; midline: string; axis: string; anatomy: string };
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
    axis: "#ffffff",
    anatomy: "#ffffff",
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

type Crown = {
  fdi: number;
  ring: Pt[];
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
};

function kindOf(fdi: number): Crown["kind"] {
  const t = fdi % 10;
  if (t === 1) return "central";
  if (t === 2) return "lateral";
  if (t === 3) return "canine";
  return "other";
}

/** The crown as the drawing needs it: its smoothed ring, its box, its own long axis and the two ends of that axis. */
export function crownOf(fdi: number, contour: Pt[], sigmaPx: number): Crown | null {
  if (!contour || contour.length < 5) return null;
  const dense = resampleClosed(contour, 288);
  const ring = smoothRing(dense, sigmaPx);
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
  };
}

/** The photograph, dimmed and slightly desaturated, so white line work reads over enamel without competing with it. */
export function drawPhoto(ctx: CanvasRenderingContext2D, img: CanvasImageSource, style: PanelStyle) {
  const p = style.photo;
  ctx.save();
  ctx.filter = `saturate(${p.saturate}) brightness(${p.brightness}) contrast(${p.contrast})`;
  ctx.drawImage(img, 0, 0, style.width, style.height);
  ctx.restore();
}

/** One crown's outline: a single smooth closed curve at constant weight, with a faint dark edge so it holds on enamel. */
export function drawOutline(ctx: CanvasRenderingContext2D, c: Crown, style: PanelStyle) {
  ctx.save();
  ctx.strokeStyle = style.colours.outline;
  ctx.lineWidth = style.lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = style.lineWidth * 0.8;
  ctx.beginPath();
  pathThrough(ctx, c.ring, true, 0.9);
  ctx.stroke();
  ctx.restore();
}

/** A fine line inside the crown, used for every piece of surface anatomy. */
function fineLine(ctx: CanvasRenderingContext2D, pts: Pt[], style: PanelStyle, alpha: number) {
  ctx.save();
  ctx.strokeStyle = style.colours.anatomy;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(0.8, style.lineWidth * 0.55);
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
  const alpha = 0.5;
  ctx.save();
  ctx.beginPath();
  pathThrough(ctx, c.ring, true);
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
    const v = m.c + (u - 0.5) * 2 * halfMax;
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
    // the outer lobes: one apex in the cervical third, the legs running down and splaying to the incisal third
    fineLine(ctx, poly([[0.13, 0.5], [0.28, 0.42], [0.5, 0.34], [0.72, 0.3], [0.9, 0.28]]), style, alpha);
    fineLine(ctx, poly([[0.13, 0.5], [0.28, 0.58], [0.5, 0.66], [0.72, 0.7], [0.9, 0.72]]), style, alpha);
    // the inner pair: the mesial and distal lobes' own edges, narrower and lower, as the reference draws them
    fineLine(ctx, poly([[0.34, 0.5], [0.52, 0.45], [0.72, 0.42], [0.88, 0.4]]), style, alpha * 0.85);
    fineLine(ctx, poly([[0.34, 0.5], [0.52, 0.55], [0.72, 0.58], [0.88, 0.6]]), style, alpha * 0.85);
  }
  if (c.kind === "central") {
    // the incisal mamelons: the band and the strokes across it, in the incisal third
    fineLine(ctx, poly([[0.56, 0.38], [0.56, 0.62]]), style, alpha * 0.9);
    fineLine(ctx, poly([[0.5, 0.38], [0.5, 0.62]]), style, alpha * 0.9);
    for (const u of [0.44, 0.5, 0.56]) fineLine(ctx, poly([[0.46, u], [0.72, u]]), style, alpha * 0.9);
    // the mesial marginal ridge, on the side facing the midline
    const mesial = c.cx < midline ? 0.1 : 0.9;
    fineLine(ctx, poly([[0.3, mesial], [0.55, mesial]]), style, alpha * 0.8);
  }
  if (c.kind === "lateral") {
    // one long labial line with the short fork at the cervical third, as the reference draws a lateral
    fineLine(ctx, poly([[0.18, 0.5], [0.4, 0.48], [0.62, 0.45], [0.85, 0.43]]), style, alpha);
    fineLine(ctx, poly([[0.34, 0.5], [0.42, 0.4], [0.52, 0.35]]), style, alpha * 0.8);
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

/** Each tooth's long axis, drawn inside the crown from the cervical margin to just past the incisal edge. */
export function drawAxes(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  ctx.save();
  ctx.beginPath();
  for (const c of crowns) pathThrough(ctx, c.ring, true);
  ctx.clip();
  ctx.strokeStyle = style.colours.axis;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = Math.max(0.8, style.lineWidth * 0.5);
  ctx.setLineDash([6, 6]);
  for (const c of crowns) {
    const from = { x: c.cervical.x, y: c.cervical.y };
    const to = { x: c.cervical.x + c.axis.x * c.axisLength, y: c.cervical.y + c.axis.y * c.axisLength };
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/** A vertical contact line in each interproximal: between the two outlines, never across them. */
export function drawContacts(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  const ordered = [...crowns].sort((a, b) => a.cx - b.cx);
  ctx.save();
  ctx.strokeStyle = style.colours.contact;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(0.9, style.lineWidth * 0.6);
  ctx.lineCap = "round";
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    // the contact is where the two outlines come closest
    let best = Infinity;
    let bx = (a.x1 + b.x0) / 2;
    let by = (a.y0 + a.y1) / 2;
    for (const p of a.ring) {
      for (const q of b.ring) {
        const d = (p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y);
        if (d < best) {
          best = d;
          bx = (p.x + q.x) / 2;
          by = (p.y + q.y) / 2;
        }
      }
    }
    const incisal = Math.min(a.incisal.y, b.incisal.y);
    const top = by + (incisal - by) * 0.08;
    const bot = incisal - (incisal - by) * 0.1;
    if (bot - top < 6) continue;
    ctx.beginPath();
    ctx.moveTo(bx, top);
    ctx.lineTo(bx, bot);
    ctx.stroke();
  }
  ctx.restore();
}

/** One smooth incisal arc through the actual incisal edges, in its own colour. */
export function drawIncisalArc(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  const pts = [...crowns].sort((a, b) => a.cx - b.cx).map((c) => c.incisal);
  if (pts.length < 3) return;
  ctx.save();
  ctx.strokeStyle = style.colours.arc;
  ctx.lineWidth = Math.max(1.4, style.lineWidth * 0.85);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  pathThrough(ctx, pts, false, 0.65);
  ctx.stroke();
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

/** The midline: one vertical line at the dental midline. */
export function drawMidline(ctx: CanvasRenderingContext2D, crowns: Crown[], style: PanelStyle) {
  const bx = midlineX(crowns);
  if (bx === null) return;
  ctx.save();
  ctx.strokeStyle = style.colours.midline;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1, style.lineWidth * 0.5);
  ctx.beginPath();
  ctx.moveTo(bx, 0);
  ctx.lineTo(bx, style.height);
  ctx.stroke();
  ctx.restore();
}

/** The whole panel: photograph, then every piece of line work, in the order a dentist reads it. */
export function renderPanel(
  ctx: CanvasRenderingContext2D,
  opts: { image: CanvasImageSource; teeth: ToothContour[]; style?: Partial<PanelStyle> },
) {
  const style: PanelStyle = { ...DEFAULT_STYLE, ...(opts.style ?? {}) };
  ctx.clearRect(0, 0, style.width, style.height);
  drawPhoto(ctx, opts.image, style);
  const sigma = Math.max(3, style.width * 0.008);
  const crowns = opts.teeth
    .map((t) => crownOf(t.fdi, t.points, sigma))
    .filter((c): c is Crown => !!c)
    .sort((a, b) => a.cx - b.cx);
  if (crowns.length === 0) return;
  // one weight for every outline, set against the crowns themselves: the reference draws a line about 1% of crown height
  const heights = crowns.map((c) => c.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)];
  style.lineWidth = Math.min(3, Math.max(1.2, medianHeight * 0.0105));
  // the midline is needed by the anatomy (which side the mesial ridge sits on), so it is resolved before drawing and
  // drawn last, over the outlines
  const midline = midlineX(crowns);
  drawIncisalArc(ctx, crowns, style);
  for (const c of crowns) drawAnatomy(ctx, c, style, midline ?? c.cx);
  for (const c of crowns) drawOutline(ctx, c, style);
  drawAxes(ctx, crowns, style);
  drawContacts(ctx, crowns, style);
  drawMidline(ctx, crowns, style);
}

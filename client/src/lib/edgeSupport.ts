/**
 * Edge support: does a traced outline actually lie on the tooth it claims?
 *
 * The identity check used to compare each traced outline with the design's own proposal polygon. That can only ever agree with
 * itself: when the finder places the whole row off the crowns, the outline and the proposal are wrong together and both pass.
 * This check asks the photo instead. For each contour sample it measures the distance to the nearest strong image edge and
 * reports the fraction of samples inside a stated tolerance. A contour that does not sit on an image edge is not verified,
 * whatever the proposal says.
 *
 * The operator is stated with the number it produces: Sobel gradient magnitude on the luma channel, normalised by 4, an edge
 * at or above the threshold, and a chamfer 3-4 distance field (unit weights 1 and 1.414) from every pixel to the nearest edge
 * pixel. Tolerances are reported in pixels at the analysis resolution of the canvas that was measured.
 */

export type Gray = { data: Uint8Array; width: number; height: number };
export type Pt = { x: number; y: number };

/** Luma, integer 0-255. The same weights the browser uses for canvas greyscale, so a node test and the page agree. */
export function toGray(img: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }): Gray {
  const n = img.width * img.height;
  const out = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const d = img.data;
    out[i] = d[j + 3] === 0 ? 0 : (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  }
  return { data: out, width: img.width, height: img.height };
}

/** Sobel magnitude, normalised by 4 so a step edge of full contrast reads about 255. */
export function sobel(g: Gray): Float32Array {
  const { data: p, width: w, height: h } = g;
  const m = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = p[i - w - 1], b = p[i - w], c = p[i - w + 1], d = p[i - 1], f = p[i + 1], gg = p[i + w - 1], hh = p[i + w], k = p[i + w + 1];
      const gx = a + 2 * d + gg - (c + 2 * f + k);
      const gy = a + 2 * b + c - (gg + 2 * hh + k);
      m[i] = Math.sqrt(gx * gx + gy * gy) / 4;
    }
  }
  return m;
}

/** The stated threshold: strong edges only, so a soft shadow inside a crown is not counted as the crown's border. */
export const EDGE_THRESHOLD = 40;

export function edgeMask(mag: Float32Array, threshold = EDGE_THRESHOLD): Uint8Array {
  const out = new Uint8Array(mag.length);
  for (let i = 0; i < mag.length; i++) out[i] = mag[i] >= threshold ? 1 : 0;
  return out;
}

/** Chamfer 3-4 distance from every pixel to the nearest edge pixel, in pixels. */
export function distanceField(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  const D = 1, DG = Math.SQRT2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + D);
      if (y > 0) {
        v = Math.min(v, d[i - w] + D);
        if (x > 0) v = Math.min(v, d[i - w - 1] + DG);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + DG);
      }
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + D);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + D);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + DG);
        if (x > 0) v = Math.min(v, d[i + w - 1] + DG);
      }
      d[i] = v;
    }
  }
  return d;
}

export type Support = { n: number; frac: Record<string, number>; medianPx: number };

/** Resample a contour to roughly even spacing so a dense stretch of points cannot outvote a sparse one. */
export function resample(pts: Pt[], count = 120): Pt[] {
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
  let target = 0, acc = 0;
  for (let k = 0; k < count; k++) {
    target = (total * k) / count;
    acc = 0;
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

/** Fraction of the contour's samples within each tolerance of a strong edge, and the median distance. */
export function support(pts: Pt[], dist: Float32Array, w: number, h: number, tols: number[] = [2, 3, 5, 8]): Support {
  const s = resample(pts, 120);
  const ds: number[] = [];
  for (const p of s) {
    const x = Math.max(0, Math.min(w - 1, Math.round(p.x)));
    const y = Math.max(0, Math.min(h - 1, Math.round(p.y)));
    ds.push(dist[y * w + x]);
  }
  ds.sort((a, b) => a - b);
  const frac: Record<string, number> = {};
  for (const t of tols) frac[`within${t}`] = ds.length ? ds.filter((d) => d <= t).length / ds.length : 0;
  return { n: ds.length, frac, medianPx: ds.length ? ds[Math.floor(ds.length / 2)] : 0 };
}

/** Everything above, from a source canvas, ready to hand to support(). */
export function edgeField(canvas: HTMLCanvasElement | { data: Uint8ClampedArray; width: number; height: number }) {
  const img = "getContext" in canvas ? (canvas as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height) : canvas;
  const g = toGray(img as { data: Uint8ClampedArray; width: number; height: number });
  return { dist: distanceField(edgeMask(sobel(g)), g.width, g.height), width: g.width, height: g.height };
}

/**
 * Where the nearest edge lies, side by side, so a contour that sits on the gum is named rather than averaged away. The four
 * sides are taken from the contour's own box: the cervical third, the incisal third, and the mesial and distal thirds. A single
 * fraction over the whole contour cannot tell a contour on the gum from one on the crown, because the gum edge is a strong edge.
 */
export type Sides = { cervical: number; incisal: number; mesial: number; distal: number };
/** The same three sides as fractions within a tolerance, because a median distance alone hides a wall that is only half on. */
export type SideFrac = { left: number; right: number; top: number; tol: number };
export function wallSupport(pts: Pt[], dist: Float32Array, w: number, h: number, tol = 3): SideFrac {
  const s = resample(pts, 160);
  const xs = s.map((p) => p.x), ys = s.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  const at = (p: Pt) => dist[Math.max(0, Math.min(h - 1, Math.round(p.y))) * w + Math.max(0, Math.min(w - 1, Math.round(p.x)))];
  const frac = (sel: Pt[]) => (sel.length ? sel.filter((p) => at(p) <= tol).length / sel.length : 0);
  return {
    left: frac(s.filter((p) => p.x <= x0 + bw * 0.3)),
    right: frac(s.filter((p) => p.x >= x1 - bw * 0.3)),
    top: frac(s.filter((p) => p.y <= y0 + bh * 0.3)),
    tol,
  };
}

export function supportSides(pts: Pt[], dist: Float32Array, w: number, h: number): Sides {
  const s = resample(pts, 160);
  const xs = s.map((p) => p.x), ys = s.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  const at = (p: Pt) => dist[Math.max(0, Math.min(h - 1, Math.round(p.y))) * w + Math.max(0, Math.min(w - 1, Math.round(p.x)))];
  const med = (a: number[]) => (a.length ? a.sort((m, n) => m - n)[Math.floor(a.length / 2)] : NaN);
  const band = (lo: number, hi: number, key: (p: Pt) => number) => med(s.filter((p) => key(p) >= lo && key(p) <= hi).map(at));
  return {
    cervical: band(y0, y0 + bh * 0.3, (p) => p.y),
    incisal: band(y1 - bh * 0.3, y1, (p) => p.y),
    mesial: band(x0, x0 + bw * 0.3, (p) => p.x),
    distal: band(x1 - bw * 0.3, x1, (p) => p.x),
  };
}

/**
 * The crown's visible width at the contour's incisal third, measured from the image alone: a horizontal scanline, the strong
 * vertical-gradient edges on it, and the outermost pair that brackets the contour's own centre. Compared with the contour's own
 * span there, this is what separates a contour on a crown from one on the gum above it - a contour on the gum has a crown's
 * width of nothing underneath it at that height.
 */
export function incisalSpan(pts: Pt[], mag: Float32Array, w: number, h: number): { contourPx: number; imagePx: number; ratio: number; y: number } {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const y = Math.round(y1 - (y1 - y0) * 0.2);
  const cx = (x0 + x1) / 2;
  const span = (row: number) => {
    const lo = Math.max(0, Math.round(x0 - (x1 - x0) * 0.5)), hi = Math.min(w - 1, Math.round(x1 + (x1 - x0) * 0.5));
    let left = -1, right = -1;
    for (let x = Math.round(cx); x >= lo; x--) if (mag[row * w + x] >= EDGE_THRESHOLD) { left = x; break; }
    for (let x = Math.round(cx); x <= hi; x++) if (mag[row * w + x] >= EDGE_THRESHOLD) { right = x; break; }
    // The contour's own edges are themselves strong, so walk past them to the crown's border: the outermost strong edge inside
    // half a contour width of the box is the border, not the contour line.
    for (let x = left; x >= lo; x--) if (mag[row * w + x] >= EDGE_THRESHOLD && Math.abs(x - left) > 4) { left = x; break; }
    for (let x = right; x <= hi; x++) if (mag[row * w + x] >= EDGE_THRESHOLD && Math.abs(x - right) > 4) { right = x; break; }
    return right > left ? right - left : NaN;
  };
  const imagePx = span(Math.max(0, Math.min(h - 1, y)));
  const contourPx = x1 - x0;
  return { contourPx, imagePx, ratio: imagePx / contourPx, y };
}

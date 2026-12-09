/**
 * ADOPTED from the dental_kb reference package, `ts/src/propagate.ts`. Their code; two divergences, marked WHERE WE
 * DIFFER: the covariance floor is named PLACEHOLDER_SD_FLOOR_PX (it is their default, not calibrated on our data), and
 * lengthMm propagates the added `estimated_no_sd` scale state instead of dropping to not_observable.
 */
import { type Measurement, type Unit, measured, estimated, estimatedNoSd, notObservable, hasNumber } from './measurement';

export type Vec = readonly number[];
export type Mat = readonly (readonly number[])[];
export interface Pt { readonly x: number; readonly y: number }

/** WHERE WE DIFFER: named. Half a pixel of annotator and rasterisation slack, the reference package's own default. */
export const PLACEHOLDER_SD_FLOOR_PX = 0.5;
export const PLACEHOLDER_NOTE = 'the covariance floor is the reference package default, not calibrated on our data';

const matMul = (A: Mat, B: Mat): number[][] =>
  A.map((row) => B[0]!.map((_, j) => row.reduce((s, a, k) => s + a * B[k]![j]!, 0)));
const transpose = (A: Mat): number[][] => A[0]!.map((_, j) => A.map((r) => r[j]!));

/** First-order propagation Sigma_y = J Sigma_x J^T with central-difference Jacobian (GUM). */
export function propagate(f: (x: number[]) => number[], x: Vec, cov: Mat): { y: number[]; cov: number[][] } {
  const y0 = f([...x]);
  const J: number[][] = y0.map(() => new Array<number>(x.length).fill(0));
  x.forEach((xi, i) => {
    const h = 1e-6 * Math.max(1, Math.abs(xi));
    const xp = [...x]; xp[i] = xi + h;
    const xm = [...x]; xm[i] = xi - h;
    const yp = f(xp), ym = f(xm);
    yp.forEach((_, r) => { J[r]![i] = (yp[r]! - ym[r]!) / (2 * h); });
  });
  return { y: y0, cov: matMul(matMul(J, cov), transpose(J)) };
}

/** Sample covariance of repeated landmark predictions (TTA, ensemble, annotators) plus a floor in px. */
export function covFromSamples(samples: readonly Pt[], floorPx = PLACEHOLDER_SD_FLOOR_PX): number[][] {
  if (samples.length < 3) throw new RangeError('need >= 3 samples to estimate a landmark covariance');
  const n = samples.length;
  const mx = samples.reduce((s, p) => s + p.x, 0) / n;
  const my = samples.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of samples) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) ** 2; }
  const f2 = floorPx * floorPx;
  return [[sxx / (n - 1) + f2, sxy / (n - 1)], [sxy / (n - 1), syy / (n - 1) + f2]];
}

const dist = (v: number[]): number[] => [Math.hypot(v[0]! - v[2]!, v[1]! - v[3]!)];

/** Distance between two landmarks in px with sd from their covariances (independent). */
export function distancePx(a: Pt, b: Pt, covA: Mat, covB: Mat): { value: number; sd: number } {
  const cov: number[][] = [
    [covA[0]![0]!, covA[0]![1]!, 0, 0], [covA[1]![0]!, covA[1]![1]!, 0, 0],
    [0, 0, covB[0]![0]!, covB[0]![1]!], [0, 0, covB[1]![0]!, covB[1]![1]!],
  ];
  const r = propagate(dist, [a.x, a.y, b.x, b.y], cov);
  return { value: r.y[0]!, sd: Math.sqrt(Math.max(r.cov[0]![0]!, 0)) };
}

/**
 * Width/height ratio from pixel distances. SCALE-FREE: no calibration needed, so it can be a
 * 'measured' ratio even when millimetres are impossible. Valid only if both lie in one plane and
 * the camera is close to frontal; use yaw gating upstream.
 */
export function ratioFromPx(w: { value: number; sd: number }, h: { value: number; sd: number }, source: string): Measurement {
  if (!(w.value > 0) || !(h.value > 0)) return notObservable('ratio', 'non-positive pixel length');
  const r = w.value / h.value;
  const sd = r * Math.sqrt((w.sd / w.value) ** 2 + (h.sd / h.value) ** 2);
  return measured(r, sd, 'ratio', source);
}

/**
 * Pixel length to millimetres. Result is 'measured' only if the scale is measured;
 * an estimated scale (e.g. iris) makes the length 'estimated'. Unobserved scale gives not_observable.
 * Relative variances add because length and scale errors are independent.
 * WHERE WE DIFFER: an estimated scale with no sd carries that gap into the length, with the same named reason.
 */
export function lengthMm(px: { value: number; sd: number }, scale: Measurement, source: string): Measurement {
  if (!hasNumber(scale) || scale.status === 'censored_lower' || scale.unit !== 'mm_per_px') {
    return notObservable('mm', 'no usable metric scale');
  }
  const v = px.value * scale.value;
  if (scale.status === 'estimated_no_sd') {
    return estimatedNoSd(v, 'mm', source, `scale from ${scale.status}: ${scale.source}`, scale.sdUnknown);
  }
  const sd = v * Math.sqrt((px.sd / px.value) ** 2 + (scale.sd / scale.value) ** 2);
  return scale.status === 'measured'
    ? measured(v, sd, 'mm', source)
    : estimated(v, sd, 'mm' as Unit, source, `scale from ${scale.status}: ${scale.source}`);
}

/**
 * Offset band around a closed outline: each vertex moves +/- k*sd along its normal.
 * Draw as two polylines or a filled ribbon. sd per vertex in the same units as the points.
 */
export function outlineBand(points: readonly Pt[], sd: readonly number[], k = 1.96): { outer: Pt[]; inner: Pt[] } {
  if (points.length !== sd.length || points.length < 3) throw new RangeError('need >= 3 points with one sd each');
  const n = points.length;
  let area2 = 0;
  for (let i = 0; i < n; i++) { const p = points[i]!, q = points[(i + 1) % n]!; area2 += p.x * q.y - q.x * p.y; }
  const ccw = area2 > 0;
  const outer: Pt[] = [], inner: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = points[(i + n - 1) % n]!, b = points[(i + 1) % n]!, p = points[i]!;
    let tx = b.x - a.x, ty = b.y - a.y;
    const L = Math.hypot(tx, ty) || 1;
    tx /= L; ty /= L;
    // outward normal for CCW polygon is the tangent rotated by -90deg
    const nx = ccw ? ty : -ty, ny = ccw ? -tx : tx;
    const d = k * sd[i]!;
    outer.push({ x: p.x + nx * d, y: p.y + ny * d });
    inner.push({ x: p.x - nx * d, y: p.y - ny * d });
  }
  return { outer, inner };
}

/**
 * Error bars for the numbers the panel draws: an sd from repeated predictions, and its first-order propagation.
 *
 * Nothing here measures anything by itself. It turns repeats we already have into an sd, and it moves that sd into a
 * derived number (width, height) the way the dental_kb reference package's ALG-10 does: Sigma_y = J Sigma_x J^T.
 *
 * What is NOT in here: a real repeat source. Today the app has one, the M14 stability re-reads (stability.ts runs the
 * photo through four photometric variants and the original), but it returns tooth counts, not per-tooth boxes, so no
 * caller feeds repeats into this module yet. Until one does, every tooth is drawn with no interval and the panel shows
 * none: an interval that nobody measured would be a picture of a confidence we do not have.
 *
 * The floor and the tolerance are PLACEHOLDERS. They are named with PLACEHOLDER in them and printed with
 * PLACEHOLDER_NOTE wherever a surface depends on them, so a number that came from them cannot be read as calibrated.
 */

export interface Pt {
  x: number;
  y: number;
}

/** PLACEHOLDER: half a pixel of annotator and rasterisation slack, the reference package's own default floor_px = 0.5. */
export const PLACEHOLDER_SD_FLOOR_PX = 0.5;
/** PLACEHOLDER: one pixel of width, the reference package's own default decision tolerance. Not a clinical tolerance. */
export const PLACEHOLDER_DECISION_TOL_PX = 1.0;
export const PLACEHOLDER_NOTE = "floor and tolerance are placeholders from the reference package, not calibrated on our data";

/**
 * sd of a repeated prediction, combined in quadrature with the floor. Needs at least three repeats: two numbers cannot
 * separate spread from noise, and one cannot show spread at all, so fewer than three throws instead of returning a
 * number that looks like an error bar.
 */
export function sdFromRepeats(samples: readonly number[], floorPx = PLACEHOLDER_SD_FLOOR_PX): number {
  if (samples.length < 3) throw new Error(`need at least 3 repeats to state an sd, got ${samples.length}`);
  if (!samples.every((v) => Number.isFinite(v))) throw new Error("repeats must be finite numbers");
  const n = samples.length;
  const mean = samples.reduce((a, b) => a + b, 0) / n;
  const varSample = samples.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1);
  return Math.sqrt(varSample + floorPx * floorPx);
}

/** Per-coordinate sd from repeated point predictions, same rule as sdFromRepeats. */
export function sdFromRepeatedPoints(points: readonly Pt[], floorPx = PLACEHOLDER_SD_FLOOR_PX): { sdX: number; sdY: number } {
  if (points.length < 3) throw new Error(`need at least 3 repeated points, got ${points.length}`);
  return {
    sdX: sdFromRepeats(points.map((p) => p.x), floorPx),
    sdY: sdFromRepeats(points.map((p) => p.y), floorPx),
  };
}

export const combineSd = (...sds: readonly number[]): number => Math.sqrt(sds.reduce((a, s) => a + s * s, 0));

/** Central-difference Jacobian, as in the reference package's numerical_jacobian. */
export function numericalJacobian(f: (x: readonly number[]) => readonly number[], x: readonly number[], h = 1e-5): number[][] {
  const y0 = f(x);
  const J: number[][] = y0.map(() => new Array(x.length).fill(0));
  for (let i = 0; i < x.length; i++) {
    const step = h * Math.max(1, Math.abs(x[i]));
    const xp = x.slice();
    const xm = x.slice();
    xp[i] += step;
    xm[i] -= step;
    const yp = f(xp);
    const ym = f(xm);
    for (let r = 0; r < y0.length; r++) J[r][i] = (yp[r] - ym[r]) / (2 * step);
  }
  return J;
}

const matmul = (A: number[][], B: number[][]): number[][] =>
  A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => s + v * B[k][j], 0)));

/** First-order propagation: y = f(x), cov_y = J cov_x J^T. */
export function propagate(
  f: (x: readonly number[]) => readonly number[],
  x: readonly number[],
  cov: readonly (readonly number[])[],
): { y: number[]; cov: number[][] } {
  const J = numericalJacobian(f, x);
  const C = cov.map((r) => r.slice());
  const JC = matmul(J, C);
  const JT = J[0].map((_, i) => J.map((row) => row[i]));
  return { y: Array.from(f(x)), cov: matmul(JC, JT) };
}

/** Monte Carlo check for the nonlinear cases, as in the reference package's monte_carlo. */
export function monteCarlo(
  f: (x: readonly number[]) => readonly number[],
  x: readonly number[],
  cov: readonly (readonly number[])[],
  n = 20000,
  seed = 0,
): { mean: number[]; cov: number[][] } {
  let state = seed || 1;
  const rnd = () => ((state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const gauss = () => {
    const u = Math.max(rnd(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  };
  // Cholesky on the (small) covariance so the draws carry the correlation, not just the diagonal
  const d = x.length;
  const L: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
  for (let i = 0; i < d; i++) {
    for (let j = 0; j <= i; j++) {
      let s = cov[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(s, 0)) : s / (L[j][j] || 1);
    }
  }
  const ys: number[][] = [];
  for (let it = 0; it < n; it++) {
    const z = Array.from({ length: d }, gauss);
    const draw = x.map((v, i) => v + L[i].reduce((s, l, k) => s + l * z[k], 0));
    ys.push(Array.from(f(draw)));
  }
  const m = ys[0].length;
  const mean = Array.from({ length: m }, (_, j) => ys.reduce((s, y) => s + y[j], 0) / n);
  const out: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let a = 0; a < m; a++)
    for (let b = 0; b < m; b++)
      out[a][b] = ys.reduce((s, y) => s + (y[a] - mean[a]) * (y[b] - mean[b]), 0) / (n - 1);
  return { mean, cov: out };
}

/**
 * Two polylines at +-k sd from a closed outline, offset along the local normal. This is what an interval looks like on an
 * outline; it draws nothing when there is no sd, and the caller is expected to pass null in that case.
 */
export function bandPolyline(points: readonly Pt[], sdPx: number | null, k = 1.96): { inner: Pt[]; outer: Pt[] } | null {
  if (sdPx === null || !Number.isFinite(sdPx) || sdPx <= 0 || points.length < 3) return null;
  const n = points.length;
  const inner: Pt[] = [];
  const outer: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = points[(i - 1 + n) % n];
    const b = points[(i + 1) % n];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    const d = k * sdPx;
    inner.push({ x: points[i].x - nx * d, y: points[i].y - ny * d });
    outer.push({ x: points[i].x + nx * d, y: points[i].y + ny * d });
  }
  return { inner, outer };
}

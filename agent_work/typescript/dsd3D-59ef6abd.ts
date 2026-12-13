/**
 * dsd3D.ts — beats the 2D limits by refusing to stay 2D.
 *
 * THE IDEA
 *  The maxillary teeth are rigid with the skull. When the head turns a few degrees, the same
 *  rigid arch is seen from several angles. Tooth landmarks tracked across a short clip
 *  (smile -> "ahh" -> turn left -> turn right, 5-10 seconds) satisfy a rank-3 constraint
 *  (Tomasi-Kanade factorization). Solving it returns the arch in 3D, so:
 *
 *   1. FORESHORTENING: true mesiodistal widths come from 3D distances. Laterals and canines
 *      stop being "not proposed" because the cosine is measured, not guessed.
 *   2. OCCLUSION: the lower teeth hide the upper incisal edges in a smile frame. The edge is
 *      located in 3D from the frames where it IS visible, then re-projected into the smile
 *      frame by fitting the arch pose to the landmarks that remain visible.
 *   3. NOISE: the part of the data the rank-3 model cannot explain IS the landmark noise.
 *      So noise is measured from the data instead of assumed (the old "2.5 px").
 *   5. SCALE: an optional credit card (ISO 7810 ID-1, 85.60 mm wide) held at the lips gives a
 *      measured scale where the iris (±6%) or an assumed tooth width would not.
 *
 * HONEST LIMITS (printed by the code, not hidden)
 *  - Weak-perspective model. Error grows when the camera is close (selfie distance). The
 *    self-test measures this; see PERSPECTIVE in the output. Film from >= 50 cm and zoom in.
 *  - Needs view diversity: yaw span >= ~15 deg AND some pitch. viewSpread() checks it.
 *  - Landmarks are still 2D detections. Garbage landmarks give a clean-looking wrong arch;
 *    the residual-noise estimate is the alarm for that.
 *  - 3D distances are exact up to ONE global scale. Scale provenance is carried forward.
 */
import type { Observation, ToothId, ToothObs, FaceObs, Scale } from "./dsdRules";
import type { Pt } from "./dsdEyes";

type Mat = number[][];
const zeros = (r: number, c: number): Mat => Array.from({ length: r }, () => new Array(c).fill(0));
const eye = (n: number): Mat => { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; };
const T = (A: Mat): Mat => A[0].map((_, j) => A.map(r => r[j]));
const mul = (A: Mat, B: Mat): Mat => {
  const C = zeros(A.length, B[0].length);
  for (let i = 0; i < A.length; i++) for (let k = 0; k < B.length; k++) { const a = A[i][k]; if (a) for (let j = 0; j < B[0].length; j++) C[i][j] += a * B[k][j]; }
  return C;
};

function jacobi(A0: Mat) {
  const n = A0.length, A = A0.map(r => [...r]), V = eye(n);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - s * y; A[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - s * y; A[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  const idx = A.map((_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
  return { values: idx.map(i => A[i][i]), vectors: idx.map(i => V.map(r => r[i])) }; // vectors[k] = k-th eigenvector
}

function solve(A0: Mat, b0: number[]): number[] {
  const n = b0.length, A = A0.map((r, i) => [...r, b0[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / d; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / (A[i][i] || 1e-12); }
  return x;
}

// ───────────── layout ─────────────

export const TOOTH_ORDER: ToothId[] = ["t13", "t12", "t11", "t21", "t22", "t23"]; // image left -> right
export const LM = { M: 0, D: 1, I: 2, Z: 3 } as const; // mesial contact, distal contact, incisal edge midpoint, gingival zenith
export const pointIndex = (tooth: number, k: number) => tooth * 4 + k;

export type Frame = (Pt | null)[];        // length = 4 * teeth; null = not visible (occluded / not detected)

// ───────────── fusion ─────────────

export interface Fusion3D {
  /** 3 x P, arch landmarks in the aligned frame (units = pixels at the mean view scale). */
  S: Mat;
  P: number;
  /** For each COMPLETE frame used: 2x3 projection (rows in aligned coords) and centroid. */
  usedFrames: number[];
  noiseSigmaPx: number;
  /** Fraction of variance the rank-3 model leaves unexplained. High = bad landmarks or non-rigid data. */
  unexplained: number;
  yawSpreadDeg: number;
  pitchSpreadDeg: number;
  warnings: string[];
}

export function fuseViews(frames: Frame[], minFrames = 4): Fusion3D {
  const complete = frames.map((f, i) => ({ f, i })).filter(x => x.f.every(p => p !== null));
  if (complete.length < minFrames) throw new Error(`need >= ${minFrames} frames with every landmark visible, got ${complete.length}`);
  const F = complete.length, P = complete[0].f.length;

  // registered measurement matrix W (2F x P)
  const W = zeros(2 * F, P);
  complete.forEach(({ f }, fi) => {
    const mx = f.reduce((s, p) => s + p!.x, 0) / P, my = f.reduce((s, p) => s + p!.y, 0) / P;
    f.forEach((p, j) => { W[2 * fi][j] = p!.x - mx; W[2 * fi + 1][j] = p!.y - my; });
  });

  // rank-3 factorization through the P x P Gram matrix
  const G = mul(T(W), W);
  const { values, vectors } = jacobi(G);
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  const resid = values.slice(3).reduce((s, v) => s + Math.max(0, v), 0);
  const sig = [0, 1, 2].map(k => Math.sqrt(Math.max(values[k], 1e-12)));
  const V3 = [0, 1, 2].map(k => vectors[k]);                    // 3 x P
  const Mh = zeros(2 * F, 3), Sh = zeros(3, P);
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < P; j++) Sh[k][j] = Math.sqrt(sig[k]) * V3[k][j];
    for (let r = 0; r < 2 * F; r++) { let s = 0; for (let j = 0; j < P; j++) s += W[r][j] * V3[k][j]; Mh[r][k] = s / Math.sqrt(sig[k]); }
  }

  // metric upgrade: rows of M must be orthogonal with equal scale -> solve L = Q Q^T linearly
  const bil = (a: number[], b: number[]) => [a[0] * b[0], a[0] * b[1] + a[1] * b[0], a[0] * b[2] + a[2] * b[0], a[1] * b[1], a[1] * b[2] + a[2] * b[1], a[2] * b[2]];
  const rows: number[][] = [], rhs: number[] = [];
  let normRow = new Array(6).fill(0);
  for (let f = 0; f < F; f++) {
    const i = Mh[2 * f], j = Mh[2 * f + 1];
    const ii = bil(i, i), jj = bil(j, j), ij = bil(i, j);
    rows.push(ii.map((v, k) => v - jj[k])); rhs.push(0);
    rows.push(ij); rhs.push(0);
    normRow = normRow.map((v, k) => v + ii[k] + jj[k]);
  }
  rows.push(normRow); rhs.push(2 * F);
  const AtA = zeros(6, 6), Atb = new Array(6).fill(0);
  rows.forEach((r, n) => { for (let a = 0; a < 6; a++) { Atb[a] += r[a] * rhs[n]; for (let b = 0; b < 6; b++) AtA[a][b] += r[a] * r[b]; } });
  const l = solve(AtA, Atb);
  const L = [[l[0], l[1], l[2]], [l[1], l[3], l[4]], [l[2], l[4], l[5]]];
  const eg = jacobi(L);
  const warnings: string[] = [];
  if (eg.values[2] <= 1e-9) warnings.push("metric upgrade is near-degenerate: views too similar (need more yaw AND pitch variety)");
  const lam = eg.values.map(v => Math.max(v, 1e-9));
  const Q = zeros(3, 3), Qinv = zeros(3, 3);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    Q[r][c] = eg.vectors[c][r] * Math.sqrt(lam[c]);          // Q = V sqrt(Lambda)
    Qinv[c][r] = eg.vectors[c][r] / Math.sqrt(lam[c]);       // Q^-1 = sqrt(Lambda)^-1 V^T
  }
  const M = mul(Mh, Q);
  let S = mul(Qinv, Sh);

  // align to frame 0: x,y = image axes of the first complete frame, z = depth
  const i0 = M[0], j0 = M[1];
  const n = (v: number[]) => { const m = Math.hypot(...v); return v.map(x => x / m); };
  const a = n(i0);
  const bt = (() => { const d = j0[0] * a[0] + j0[1] * a[1] + j0[2] * a[2]; return n(j0.map((x, k) => x - d * a[k])); })();
  const c = [a[1] * bt[2] - a[2] * bt[1], a[2] * bt[0] - a[0] * bt[2], a[0] * bt[1] - a[1] * bt[0]];
  const R0 = [a, bt, c];
  S = mul(R0, S);

  // view diversity measured from the recovered poses
  const yaws: number[] = [], pitches: number[] = [];
  for (let f = 0; f < F; f++) {
    const fi = n(mul([M[2 * f]], T(R0))[0]), fj = n(mul([M[2 * f + 1]], T(R0))[0]);
    yaws.push((Math.asin(Math.max(-1, Math.min(1, fi[2]))) * 180) / Math.PI);
    pitches.push((Math.asin(Math.max(-1, Math.min(1, fj[2]))) * 180) / Math.PI);
  }
  const span = (v: number[]) => Math.max(...v) - Math.min(...v);
  const dof = Math.max(1, (2 * F - 3) * (P - 4));
  const yawSpread = span(yaws), pitchSpread = span(pitches);
  if (yawSpread < 15) warnings.push(`yaw span ${yawSpread.toFixed(0)}° < 15°: depth poorly constrained`);
  if (pitchSpread < 4) warnings.push(`pitch span ${pitchSpread.toFixed(0)}° < 4°: add a slight nod`);
  const unexplained = resid / Math.max(total, 1e-12);
  if (unexplained > 0.01) warnings.push(`rank-3 model leaves ${(unexplained * 100).toFixed(1)}% unexplained: landmarks noisy, mis-tracked, or head/arch not rigid`);
  return {
    S, P, usedFrames: complete.map(x => x.i),
    noiseSigmaPx: Math.sqrt(resid / dof), unexplained,
    yawSpreadDeg: yawSpread, pitchSpreadDeg: pitchSpread, warnings,
  };
}

// ───────────── occlusion: locate hidden landmarks in any frame ─────────────

export interface Completed { points: Pt[]; scale: number; rmsPx: number; predSigmaPx: number; nVisible: number }

/** Fit the arch pose (affine, weak perspective) to whatever is visible, then project everything. */
export function completeHidden(fu: Fusion3D, frame: Frame, minVisible = 8): Completed {
  const vis = frame.map((p, i) => (p && Number.isFinite(fu.S[0][i]) ? i : -1)).filter(i => i >= 0);
  if (vis.length < minVisible) throw new Error(`only ${vis.length} landmarks visible; need ${minVisible}`);
  const A = vis.map(i => [fu.S[0][i], fu.S[1][i], fu.S[2][i], 1]);
  const AtA = zeros(4, 4);
  A.forEach(r => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) AtA[a][b] += r[a] * r[b]; });
  for (let d = 0; d < 3; d++) AtA[d][d] += 1e-6;
  const fit = (get: (p: Pt) => number) => {
    const Atb = [0, 0, 0, 0];
    A.forEach((r, n) => { const v = get(frame[vis[n]]!); for (let a = 0; a < 4; a++) Atb[a] += r[a] * v; });
    return solve(AtA, Atb);
  };
  const px = fit(p => p.x), py = fit(p => p.y);
  const proj = (i: number): Pt => ({
    x: px[0] * fu.S[0][i] + px[1] * fu.S[1][i] + px[2] * fu.S[2][i] + px[3],
    y: py[0] * fu.S[0][i] + py[1] * fu.S[1][i] + py[2] * fu.S[2][i] + py[3],
  });
  let ss = 0;
  vis.forEach(i => { const q = proj(i), p = frame[i]!; ss += (q.x - p.x) ** 2 + (q.y - p.y) ** 2; });
  const rms = Math.sqrt(ss / (2 * vis.length));
  const points = frame.map((p, i) => (p ?? proj(i)));
  // prediction error: fit residual inflated by the model's own noise and the 8-parameter fit
  const predSigma = Math.hypot(rms, fu.noiseSigmaPx) * Math.sqrt(1 + 4 / vis.length);
  return { points, scale: (Math.hypot(px[0], px[1], px[2]) + Math.hypot(py[0], py[1], py[2])) / 2, rmsPx: rms, predSigmaPx: predSigma, nVisible: vis.length };
}

// ───────────── 3D anatomy ─────────────

export interface ToothGeom {
  id: ToothId;
  trueWidth: number;        // 3D mesial-distal distance (units: px at mean view scale)
  frontalWidth: number;     // that width projected on the arch's transverse axis, as a frontal photo would see it
  trueLength: number;       // 3D edge-to-zenith distance
  foreshorteningLoss: number; // 1 - frontalWidth/trueWidth
}

export function toothGeometry(fu: Fusion3D, layout: ToothId[] = TOOTH_ORDER): ToothGeom[] {
  const pt = (i: number) => [fu.S[0][i], fu.S[1][i], fu.S[2][i]];
  const sub = (a: number[], b: number[]) => a.map((v, k) => v - b[k]);
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a: number[]) => Math.hypot(a[0], a[1], a[2]);
  // a tooth is usable only if all four of its landmarks were recovered
  const ok = layout.map((_, t) => [0, 1, 2, 3].every(k => pt(pointIndex(t, k)).every(Number.isFinite)));
  const use = layout.map((_, t) => t).filter(t => ok[t]);
  if (use.length < 2) return [];
  // up-down axis: mean zenith->edge direction over usable teeth
  let u = [0, 0, 0];
  use.forEach(t => { const d = sub(pt(pointIndex(t, LM.I)), pt(pointIndex(t, LM.Z))); u = u.map((v, k) => v + d[k]); });
  const un = norm(u); u = u.map(v => v / un);
  // transverse axis: principal direction of tooth centres, made orthogonal to u
  const cen = use.map(t => [0, 1, 2, 3].map(k => pt(pointIndex(t, k))).reduce((s, p) => s.map((v, q) => v + p[q] / 4), [0, 0, 0]));
  const mean = cen.reduce((s, c) => s.map((v, k) => v + c[k] / cen.length), [0, 0, 0]);
  const C = zeros(3, 3);
  cen.forEach(c => { const d = sub(c, mean); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; });
  const P = eye(3).map((r, a) => r.map((v, b) => v - u[a] * u[b]));
  const Cp = mul(mul(P, C), P);
  let e = jacobi(Cp).vectors[0];
  const dd = dot(e, u); e = e.map((v, k) => v - dd * u[k]); const en = norm(e); e = e.map(v => v / en);
  return use.map(t => {
    const w = sub(pt(pointIndex(t, LM.D)), pt(pointIndex(t, LM.M)));
    const len = sub(pt(pointIndex(t, LM.I)), pt(pointIndex(t, LM.Z)));
    const tw = norm(w), fw = Math.abs(dot(w, e));
    return { id: layout[t], trueWidth: tw, frontalWidth: fw, trueLength: norm(len), foreshorteningLoss: 1 - fw / tw };
  });
}

// ───────────── scale ─────────────

export const ID1_CARD_WIDTH_MM = 85.6; // ISO/IEC 7810 ID-1 (credit/bank card)

/** Card held flat against the incisors, facing the camera: its pixel width in a frame gives mm per pixel. */
export function scaleFromCard(cardWidthPx: number, relSigma = 0.03): Scale & { relSigma: number } {
  return {
    mmPerPx: ID1_CARD_WIDTH_MM / cardWidthPx,
    provenance: "MEASURED",
    anchorNote: `scale from an ID-1 card (85.60 mm) held at the incisors, ±${(relSigma * 100).toFixed(0)}%; depth mismatch adds error`,
    relSigma,
  };
}

// ───────────── bridge to the rule engine ─────────────

export function observationFromFusion(
  fu: Fusion3D, frame: Frame, face: FaceObs, scale: Scale,
  opts: { basis?: "ANATOMICAL" | "FRONTAL"; layout?: ToothId[] } = {}
): { obs: Observation; completed: Completed; geom: ToothGeom[] } {
  const layout = opts.layout ?? TOOTH_ORDER;
  const basis = opts.basis ?? "FRONTAL";
  const completed = completeHidden(fu, frame);
  const geom = toothGeometry(fu, layout);
  const teeth: Observation["teeth"] = {};
  layout.forEach((id, t) => {
    const g = geom.find(x => x.id === id);
    if (!g) return;                                           // landmarks for this tooth were not recoverable
    const p = (k: number) => completed.points[pointIndex(t, k)];
    const w = basis === "ANATOMICAL" ? g.trueWidth : g.frontalWidth;
    teeth[id] = {
      id, visible: true,
      widthPx: w * completed.scale,
      lengthPx: g.trueLength * completed.scale,
      incisalY: p(LM.I).y, zenithY: p(LM.Z).y,
      centerX: (p(LM.M).x + p(LM.D).x) / 2,
    } satisfies ToothObs;
  });
  const hiddenSigma = frame.some(p => p === null) ? completed.predSigmaPx : 0;
  return {
    obs: {
      teeth, scale,
      face: { ...face, headYawDeg: 0 },                       // widths are 3D-corrected, so the yaw gate no longer applies
      landmarkNoisePx: Math.hypot(fu.noiseSigmaPx, hiddenSigma),
    },
    completed, geom,
  };
}

// ───────────── tracking: follow landmarks through the clip ─────────────

export interface Gray { w: number; h: number; d: Float32Array }   // intensities 0..1

/** Browser helper: ImageData -> Gray (Rec. 601 luma). */
export function grayFromRGBA(data: ArrayLike<number>, w: number, h: number): Gray {
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = (0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]) / 255;
  return { w, h, d };
}

function bil(g: Gray, x: number, y: number): number {
  if (x < 0) x = 0; if (y < 0) y = 0;
  if (x > g.w - 1.001) x = g.w - 1.001; if (y > g.h - 1.001) y = g.h - 1.001;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * g.w + x0;
  return g.d[i] * (1 - fx) * (1 - fy) + g.d[i + 1] * fx * (1 - fy) + g.d[i + g.w] * (1 - fx) * fy + g.d[i + g.w + 1] * fx * fy;
}
function half(g: Gray): Gray {
  const w = g.w >> 1, h = g.h >> 1, d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 2 * y * g.w + 2 * x;
    d[y * w + x] = (g.d[i] + g.d[i + 1] + g.d[i + g.w] + g.d[i + g.w + 1]) / 4;
  }
  return { w, h, d };
}
export function buildPyramid(g: Gray, levels: number): Gray[] {
  const out = [g];
  for (let l = 1; l < levels; l++) out.push(half(out[l - 1]));
  return out;
}

export interface TrackOpts { win?: number; levels?: number; iters?: number; fbMaxPx?: number; maxErr?: number }

/** Pyramidal Lucas-Kanade for one point. Returns null when the patch has no texture to lock onto. */
export function lkTrack(A: Gray[], B: Gray[], p: Pt, o: TrackOpts = {}, guess?: Pt): { pt: Pt; err: number } | null {
  const win = o.win ?? 10, levels = Math.min(o.levels ?? 3, A.length), iters = o.iters ?? 30;
  const n = (2 * win + 1) ** 2;
  // start from the expected motion (previous displacement), so only the change in motion must be found
  let gx = (guess?.x ?? 0) / 2 ** (levels - 1), gy = (guess?.y ?? 0) / 2 ** (levels - 1);
  for (let L = levels - 1; L >= 0; L--) {
    const sc = 2 ** L, px = p.x / sc, py = p.y / sc, a = A[L], b = B[L];
    const Tm = new Float32Array(n), Ix = new Float32Array(n), Iy = new Float32Array(n);
    let gxx = 0, gxy = 0, gyy = 0, k = 0;
    for (let j = -win; j <= win; j++) for (let i = -win; i <= win; i++, k++) {
      const x = px + i, y = py + j;
      Tm[k] = bil(a, x, y);
      Ix[k] = (bil(a, x + 1, y) - bil(a, x - 1, y)) / 2;
      Iy[k] = (bil(a, x, y + 1) - bil(a, x, y - 1)) / 2;
      gxx += Ix[k] * Ix[k]; gxy += Ix[k] * Iy[k]; gyy += Iy[k] * Iy[k];
    }
    const det = gxx * gyy - gxy * gxy;
    if (det < 1e-4) return null;
    let dx = gx, dy = gy, err = 0;
    for (let it = 0; it < iters; it++) {
      let bx = 0, by = 0; err = 0; k = 0;
      for (let j = -win; j <= win; j++) for (let i = -win; i <= win; i++, k++) {
        const e = bil(b, px + i + dx, py + j + dy) - Tm[k];
        bx += Ix[k] * e; by += Iy[k] * e; err += Math.abs(e);
      }
      const ddx = (gyy * bx - gxy * by) / det, ddy = (-gxy * bx + gxx * by) / det;
      dx -= ddx; dy -= ddy;
      if (Math.abs(ddx) + Math.abs(ddy) < 0.005) break;
    }
    if (L === 0) return { pt: { x: p.x + dx, y: p.y + dy }, err: err / n };
    gx = 2 * dx; gy = 2 * dy;
  }
  return null;
}

/**
 * Follow `init` (landmarks in image 0) through the images. A point is dropped (null, and it stays null)
 * when the patch is untextured, the match is poor, or tracking it back does not return to where it started.
 */
export function trackLandmarks(images: Gray[], init: Pt[], o: TrackOpts = {}): { frames: Frame[]; lost: number } {
  const pyr = images.map(g => buildPyramid(g, o.levels ?? 3));
  const fbMax = o.fbMaxPx ?? 0.6, maxErr = o.maxErr ?? 0.1;
  const frames: Frame[] = [init.map(p => ({ ...p }))];
  for (let k = 1; k < images.length; k++) {
    const prev = frames[k - 1], before = k >= 2 ? frames[k - 2] : null;
    frames.push(prev.map((p, i) => {
      if (!p) return null;
      const b0 = before?.[i];
      const guess = b0 ? { x: p.x - b0.x, y: p.y - b0.y } : undefined;
      const f = lkTrack(pyr[k - 1], pyr[k], p, o, guess);
      if (!f || f.err > maxErr) return null;
      const back = lkTrack(pyr[k], pyr[k - 1], f.pt, o, { x: p.x - f.pt.x, y: p.y - f.pt.y });
      if (!back || Math.hypot(back.pt.x - p.x, back.pt.y - p.y) > fbMax) return null;
      return f.pt;
    }));
  }
  return { frames, lost: frames.flat().filter(p => p === null).length };
}

// ───────────── rigid-geometry screen: reject observations that cannot belong to one rigid arch ─────────────

function affineFit(S: Mat, idx: number[], pts: Pt[]) {
  const A = idx.map(i => [S[0][i], S[1][i], S[2][i], 1]);
  const AtA = zeros(4, 4);
  A.forEach(r => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) AtA[a][b] += r[a] * r[b]; });
  for (let d = 0; d < 3; d++) AtA[d][d] += 1e-6;
  const f = (get: (p: Pt) => number) => {
    const Atb = [0, 0, 0, 0];
    A.forEach((r, n) => { const v = get(pts[n]); for (let a = 0; a < 4; a++) Atb[a] += r[a] * v; });
    return solve(AtA, Atb);
  };
  return { px: f(p => p.x), py: f(p => p.y) };
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

export interface ScreenReport { dropped: number; coreSize: number; thresholdPx: number; unrecoverable: number[]; warnings: string[] }

export function screenTracks(input: Frame[], minCore = 8, thresholdOverride?: number): { frames: Frame[]; report: ScreenReport; fusion?: Fusion3D } {
  const frames: Frame[] = input.map(f => f.map(p => (p ? { ...p } : null)));
  const P = frames[0].length, F = frames.length;
  const warnings: string[] = [];
  let core = [...Array(P).keys()].filter(p => frames.every(f => f[p] !== null));
  if (core.length < minCore) return { frames, report: { dropped: 0, coreSize: core.length, thresholdPx: NaN, unrecoverable: [], warnings: ["too few always-tracked landmarks to screen"] } };

  let fu!: Fusion3D, thr = 1, poses: { px: number[]; py: number[] }[] = [], pool: number[] = [];
  for (let iter = 0; iter < 8; iter++) {
    fu = fuseViews(frames.map(f => core.map(p => f[p])), 4);
    poses = frames.map(f => affineFit(fu.S, core.map((_, i) => i), core.map(p => f[p]!)));
    const rms = core.map((p, i) => {
      let ss = 0;
      for (let f = 0; f < F; f++) {
        const q = frames[f][p]!, pf = poses[f];
        const x = pf.px[0] * fu.S[0][i] + pf.px[1] * fu.S[1][i] + pf.px[2] * fu.S[2][i] + pf.px[3];
        const y = pf.py[0] * fu.S[0][i] + pf.py[1] * fu.S[1][i] + pf.py[2] * fu.S[2][i] + pf.py[3];
        ss += (x - q.x) ** 2 + (y - q.y) ** 2;
      }
      return Math.sqrt(ss / (2 * F));
    });
    thr = thresholdOverride ?? Math.max(3 * median(rms) * 1.2, 1.0);
    const w = rms.indexOf(Math.max(...rms));
    if (rms[w] > thr && core.length > minCore) { pool.push(core[w]); core = core.filter((_, i) => i !== w); } else break;
  }
  // everything outside the clean core is triangulated from the core's poses; bad observations are dropped
  const rest = [...Array(P).keys()].filter(p => !core.includes(p));
  let dropped = 0;
  const Sfull = zeros(3, P).map(r => r.map(() => NaN));
  core.forEach((p, i) => { for (let k = 0; k < 3; k++) Sfull[k][p] = fu.S[k][i]; });
  const unrecoverable: number[] = [];
  for (const p of rest) {
    let obs = frames.map((f, i) => (f[p] ? i : -1)).filter(i => i >= 0);
    let X: number[] = [0, 0, 0];
    for (;;) {
      if (obs.length < 3) { obs.forEach(i => { frames[i][p] = null; dropped++; }); obs = []; unrecoverable.push(p); break; }
      const AtA = zeros(3, 3), Atb = [0, 0, 0];
      obs.forEach(i => {
        const q = frames[i][p]!, pf = poses[i];
        for (const [row, v] of [[pf.px, q.x - pf.px[3]], [pf.py, q.y - pf.py[3]]] as [number[], number][])
          for (let a = 0; a < 3; a++) { Atb[a] += row[a] * v; for (let b = 0; b < 3; b++) AtA[a][b] += row[a] * row[b]; }
      });
      for (let d = 0; d < 3; d++) AtA[d][d] += 1e-9;
      X = solve(AtA, Atb);
      const res = obs.map(i => {
        const q = frames[i][p]!, pf = poses[i];
        return Math.hypot(pf.px[0] * X[0] + pf.px[1] * X[1] + pf.px[2] * X[2] + pf.px[3] - q.x,
                          pf.py[0] * X[0] + pf.py[1] * X[1] + pf.py[2] * X[2] + pf.py[3] - q.y);
      });
      const w = res.indexOf(Math.max(...res));
      if (res[w] > thr) { frames[obs[w]][p] = null; dropped++; obs = obs.filter((_, k) => k !== w); } else { for (let k = 0; k < 3; k++) Sfull[k][p] = X[k]; break; }
    }
  }
  if (unrecoverable.length) warnings.push(`${unrecoverable.length} landmark(s) tracked in fewer than 3 usable frames; teeth that need them are omitted`);
  return { frames, report: { dropped, coreSize: core.length, thresholdPx: thr, unrecoverable, warnings }, fusion: { ...fu, S: Sfull, P } };
}

/** The full chain: images + first-frame landmarks -> tracked -> screened -> fused. */
export function trackAndFuse(images: Gray[], init: Pt[], o: TrackOpts = {}) {
  const tracked = trackLandmarks(images, init, o);
  const screened = screenTracks(tracked.frames);
  if (!screened.fusion) throw new Error(`cannot fuse: ${screened.report.warnings.join("; ")}`);
  return { fusion: screened.fusion, frames: screened.frames, lost: tracked.lost, screen: screened.report };
}

// ───────────── synthetic ground truth + self-tests ─────────────

export function makeSyntheticArch(seed = 7, pxPerMm = 20, noise = 0.8, widthOverride: Partial<Record<string, number>> = {}) {
  let sd = seed;
  const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const widths: Record<string, number> = { t11: 8.5, t21: 8.5, t12: 6.5, t22: 6.5, t13: 7.5, t23: 7.5, ...widthOverride } as Record<string, number>;
  const lens: Record<string, number> = { t11: 10.5, t21: 10.5, t12: 9, t22: 9, t13: 10, t23: 10 };
  const a = 25, b = 17;
  const arc = (phi: number) => ({ x: a * Math.sin(phi), z: b * (1 - Math.cos(phi)), tx: a * Math.cos(phi), tz: b * Math.sin(phi) });
  const phiAtArc = (s: number) => { let ph = 0, acc = 0; const h = 1e-4; while (acc < s) { const p = arc(ph); acc += Math.hypot(p.tx, p.tz) * h; ph += h; } return ph; };
  const truth: number[][] = new Array(24);
  // build the patient's-left side, then mirror it, so adjacent contacts coincide exactly
  let cum = 0;
  for (const [idR, idL] of [["t21", "t11"], ["t22", "t12"], ["t23", "t13"]] as const) {
    const w = widths[idR];
    const ph = phiAtArc(cum + w / 2), p = arc(ph), tn = Math.hypot(p.tx, p.tz);
    const tx = p.tx / tn, tz = p.tz / tn;                      // unit tangent, pointing away from the midline
    const half = [(w / 2) * tx, (w / 2) * tz];
    const pts: Record<number, number[]> = {
      [LM.M]: [p.x - half[0], 0, p.z - half[1]],               // mesial contact: toward the midline
      [LM.D]: [p.x + half[0], 0, p.z + half[1]],               // distal contact
      [LM.I]: [p.x, lens[idR] / 2, p.z],
      [LM.Z]: [p.x, -lens[idR] / 2, p.z],
    };
    for (const k of [0, 1, 2, 3]) {
      truth[pointIndex(TOOTH_ORDER.indexOf(idR as ToothId), k)] = pts[k];
      truth[pointIndex(TOOTH_ORDER.indexOf(idL as ToothId), k)] = [-pts[k][0], pts[k][1], pts[k][2]];
    }
    cum += w;
  }
  const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const trueW = (id: string) => { const t = TOOTH_ORDER.indexOf(id as ToothId); return dist(truth[pointIndex(t, LM.M)], truth[pointIndex(t, LM.D)]); };
  const project = (yawDeg: number, pitchDeg: number, camMm: number | null, noisePx = noise): Frame => {
    const y = (yawDeg * Math.PI) / 180, p = (pitchDeg * Math.PI) / 180;
    return truth.map(X => {
      const x1 = Math.cos(y) * X[0] + Math.sin(y) * X[2], z1 = -Math.sin(y) * X[0] + Math.cos(y) * X[2];
      const y2 = Math.cos(p) * X[1] - Math.sin(p) * z1, z2 = Math.sin(p) * X[1] + Math.cos(p) * z1;
      const k = camMm ? camMm / (camMm + z2) : 1;
      return { x: 500 + x1 * k * pxPerMm + (noisePx ? gauss() * noisePx : 0), y: 300 + y2 * k * pxPerMm + (noisePx ? gauss() * noisePx : 0) };
    });
  };
  return { truth, trueW, project, pxPerMm, noise, rnd, gauss };
}

export function selfTest3D(): { fu: Fusion3D; hidden: Frame } {
  const A = makeSyntheticArch(7);
  const { truth, trueW, project, pxPerMm, noise } = A;
  const views = (camMm: number | null) => [[-14, -4], [-9, 3], [-4, -2], [0, 4], [4, -3], [9, 2], [14, -4], [0, 0]].map(([y, p]) => project(y, p, camMm));

  const report = (label: string, camMm: number | null) => {
    const fu = fuseViews(views(camMm));
    const g = toothGeometry(fu);
    const mmPerUnit = 1 / pxPerMm;
    const errs = g.map(t => ({ id: t.id, err: (t.trueWidth * mmPerUnit - trueW(t.id)) / trueW(t.id), loss: t.foreshorteningLoss }));
    const worst = Math.max(...errs.map(e => Math.abs(e.err)));
    console.log(`${label}: true-width error worst ${(worst * 100).toFixed(1)}%  | canine 2D frontal loss ${(g[0].foreshorteningLoss * 100).toFixed(0)}% | noise est ${fu.noiseSigmaPx.toFixed(2)} px (injected ${noise}) | warnings: ${fu.warnings.length ? fu.warnings.join("; ") : "none"}`);
    return { fu, errs };
  };
  const ortho = report("ORTHOGRAPHIC camera      ", null);
  report("PERSPECTIVE 60 cm camera ", 600);
  report("PERSPECTIVE 30 cm camera ", 300);

  const smile = project(0, 0, null);
  const hidden: Frame = smile.map((p, i) => (i === pointIndex(2, LM.I) || i === pointIndex(3, LM.I) ? null : p));
  const comp = completeHidden(ortho.fu, hidden);
  const exact = (i: number) => ({ x: 500 + truth[i][0] * pxPerMm, y: 300 + truth[i][1] * pxPerMm });
  const e = [pointIndex(2, LM.I), pointIndex(3, LM.I)].map(i => Math.hypot(comp.points[i].x - exact(i).x, comp.points[i].y - exact(i).y));
  console.log(`OCCLUSION: hidden central edges recovered within ${Math.max(...e).toFixed(2)} px (predicted sigma ${comp.predSigmaPx.toFixed(2)} px; 1 mm = ${pxPerMm} px)`);
  const ti = TOOTH_ORDER.indexOf("t13");
  const apparent = Math.abs(smile[pointIndex(ti, LM.D)]!.x - smile[pointIndex(ti, LM.M)]!.x) / pxPerMm;
  console.log(`2D-ONLY canine width: reads ${apparent.toFixed(2)} mm vs true ${trueW("t13").toFixed(2)} mm (${(((apparent - trueW("t13")) / trueW("t13")) * 100).toFixed(0)}%). 3D fusion above removes this.`);
  return { fu: ortho.fu, hidden };
}

/** Renders textured landmarks into real images, tracks them, screens them, fuses them. */
export function selfTestTracking(): void {
  const A = makeSyntheticArch(11);
  const W = 1100, H = 600, P = 24;
  let ts = 99;
  const r = () => { ts = (ts * 1664525 + 1013904223) >>> 0; return ts / 4294967296; };
  const blobs = Array.from({ length: P }, () => Array.from({ length: 7 }, () => ({ ox: (r() - 0.5) * 20, oy: (r() - 0.5) * 20, a: (r() - 0.5) * 0.9, s: 3 + 2 * r() })));
  const render = (pts: Pt[]): Gray => {
    const d = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = 0.5 + 0.05 * Math.sin(x * 0.013) * Math.cos(y * 0.017);
    pts.forEach((p, k) => blobs[k].forEach(b => {
      const cx = p.x + b.ox, cy = p.y + b.oy, R = Math.ceil(b.s * 4);
      for (let y = Math.max(0, Math.floor(cy) - R); y <= Math.min(H - 1, Math.floor(cy) + R); y++)
        for (let x = Math.max(0, Math.floor(cx) - R); x <= Math.min(W - 1, Math.floor(cx) + R); x++)
          d[y * W + x] += b.a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * b.s * b.s));
    }));
    return { w: W, h: H, d };
  };
  const yaws = [-14, -10, -6, -2, 2, 6, 10, 14], pitches = [-4, 3, -2, 4, -3, 2, -4, 3];
  const clean = yaws.map((y, i) => A.project(y, pitches[i], null, 0));
  const bad = 10, badFrame = 5;                                   // a landmark slides onto a neighbour in frame 5
  const drawn = clean.map((f, i) => f.map((p, k) => (i === badFrame && k === bad ? { x: p.x + 12, y: p.y + 5 } : p)));
  const images = drawn.map(render);
  const init = clean[0].map(p => ({ x: p!.x + A.gauss() * 0.8, y: p!.y + A.gauss() * 0.8 }));

  const tracked = trackLandmarks(images, init);
  let sum = 0, n = 0, worst = 0;
  tracked.frames.forEach((f, i) => f.forEach((p, k) => { if (p && !(i === badFrame && k === bad)) { const e = Math.hypot(p.x - clean[i][k]!.x - (init[k].x - clean[0][k]!.x), p.y - clean[i][k]!.y - (init[k].y - clean[0][k]!.y)); sum += e; n++; worst = Math.max(worst, e); } }));
  console.log(`TRACKING: ${n} observations, mean drift ${(sum / n).toFixed(2)} px (init offset removed), worst ${worst.toFixed(2)} px, lost ${tracked.lost}`);
  const badObs = tracked.frames[badFrame][bad];
  console.log(`  corrupted obs (landmark ${bad}, frame ${badFrame}): ${badObs ? `tracked to ${Math.hypot(badObs.x - clean[badFrame][bad]!.x - (init[bad].x - clean[0][bad]!.x), badObs.y - clean[badFrame][bad]!.y - (init[bad].y - clean[0][bad]!.y)).toFixed(1)} px from truth` : "dropped by tracker checks"}`);

  const widthErr = (fu: Fusion3D) => {
    const g = toothGeometry(fu);
    return { n: g.length, worst: Math.max(...g.map(t => Math.abs((t.trueWidth / A.pxPerMm - A.trueW(t.id)) / A.trueW(t.id)))) };
  };
  const noScreen = screenTracks(tracked.frames, 8, 1e9);          // same pipeline, but nothing is ever rejected
  const e0 = widthErr(noScreen.fusion!);
  console.log(`  WITHOUT screen: ${e0.n} teeth usable, worst width error ${(e0.worst * 100).toFixed(1)}%`);
  const sc = screenTracks(tracked.frames);
  console.log(`SCREEN: dropped ${sc.report.dropped} observation(s), core ${sc.report.coreSize} points, threshold ${sc.report.thresholdPx.toFixed(2)} px; corrupted obs now ${sc.frames[badFrame][bad] ? "KEPT" : "removed"}`);
  const e1 = widthErr(sc.fusion!);
  console.log(`  WITH screen:    ${e1.n} teeth usable, worst width error ${(e1.worst * 100).toFixed(1)}%${sc.report.warnings.length ? "  | " + sc.report.warnings.join("; ") : ""}`);
}

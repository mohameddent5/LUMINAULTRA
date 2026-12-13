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
 *   4. SCALE: an optional credit card (ISO 7810 ID-1, 85.60 mm wide) held at the lips gives a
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

/** A tracked landmark on a phone close-up should be better than this. Above it, the alarm is real. */
export const LANDMARK_SIGMA_PLAUSIBLE_PX = 2.5;
/** Secondary diagnostic: 0.05% of signal energy unexplained. 1% was never reachable below ~28 px of noise. */
export const UNEXPLAINED_ALARM_FRACTION = 0.0005;
/** A residual this many times the noise estimate is a mis-track, not a noisy landmark. */
export const OUTLIER_SIGMA_MULTIPLE = 5;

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
  /** Frames with too few visible landmarks to seed the 3D solve, but enough for the occlusion path. */
  partialFrames?: number[];
  /** Largest single-landmark residual against the rank-3 model, in px. */
  worstResidualPx?: number;
}

/** Below this many visible landmarks a frame cannot seed the affine pose fit (completeHidden needs 8). */
export const MIN_VISIBLE_LANDMARKS = 8;

export function fuseViews(frames: Frame[], minFrames = 4): Fusion3D {
  const P = frames.length ? frames[0].length : 0;
  const seenIn = (f: Frame) => f.filter(p => p !== null).length;
  // A retracted view loses a contact or an edge, so a real clip can contain NO frame with every landmark
  // visible. A frame is usable for the occlusion path if it can seed a pose fit, but the 3D solve itself
  // still needs complete frames; when there are too few, the refusal now names how many exist and which
  // landmarks blocked them, instead of "got 0".
  const usable = frames.map((f, i) => ({ f, i })).filter(x => seenIn(x.f) >= MIN_VISIBLE_LANDMARKS);
  const complete = frames.map((f, i) => ({ f, i })).filter(x => x.f.every(p => p !== null));
  if (complete.length < minFrames) {
    const blocked = frames
      .map((f, i) => ({ i, miss: f.map((p, j) => (p === null ? `#${j}` : "")).filter(Boolean) }))
      .filter(x => x.miss.length > 0)
      .map(x => `frame ${x.i} missing ${x.miss.join(",")}`);
    throw new Error(
      `the 3D solve needs >= ${minFrames} frames with EVERY landmark visible; ${complete.length} of ${frames.length} are complete ` +
        `and ${usable.length} have at least ${MIN_VISIBLE_LANDMARKS} landmarks. ` +
        (blocked.length ? `Missing landmarks by frame: ${blocked.join(" | ")}` : "")
    );
  }
  const F = complete.length;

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
  const model = mul(Mh, Sh);
  let worstResidualPx = 0;
  for (let fi = 0; fi < F; fi++) for (let j = 0; j < P; j++) {
    const dx = W[2 * fi][j] - model[2 * fi][j], dy = W[2 * fi + 1][j] - model[2 * fi + 1][j];
    const r = Math.hypot(dx, dy);
    if (r > worstResidualPx) worstResidualPx = r;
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
  // The alarm is the noise estimate, in pixels, against a declared bound for a tracked landmark.
  // `unexplained` is a FRACTION of total signal energy, so it grows with the size of the arch and not
  // with the landmark error: it first crossed 1% at about 28 px of injected noise, which no real clip
  // reaches, while a single point mis-tracked by 20 px raised sigma and said nothing. It is kept as a
  // secondary diagnostic with a threshold that corresponds to something achievable.
  const sigmaPx = Math.sqrt(resid / dof);
  if (sigmaPx > LANDMARK_SIGMA_PLAUSIBLE_PX)
    warnings.push(`landmark noise ${sigmaPx.toFixed(2)} px exceeds the plausible ${LANDMARK_SIGMA_PLAUSIBLE_PX} px for a tracked landmark: detections are noisy or mis-tracked`);
  if (unexplained > UNEXPLAINED_ALARM_FRACTION)
    warnings.push(`rank-3 model leaves ${(unexplained * 100).toFixed(2)}% of the signal energy unexplained (alarm above ${(UNEXPLAINED_ALARM_FRACTION * 100).toFixed(2)}%): landmarks noisy, mis-tracked, or head/arch not rigid`);
  // A single mis-tracked point is an OUTLIER, not a noise level: it barely moves sigma and used to pass
  // silently. This is the alarm for the case that actually happens on a real clip.
  if (worstResidualPx > OUTLIER_SIGMA_MULTIPLE * sigmaPx)
    warnings.push(`one landmark sits ${worstResidualPx.toFixed(1)} px off the arch, ${(worstResidualPx / sigmaPx).toFixed(1)}x the ${sigmaPx.toFixed(2)} px noise estimate: a single point was mis-tracked and the arch is fitted around it`);
  return {
    S, P, usedFrames: complete.map(x => x.i),          // the frames the 3D solve actually used
    noiseSigmaPx: sigmaPx, unexplained, worstResidualPx,
    partialFrames: usable.filter(x => !x.f.every(p => p !== null)).map(x => x.i),
    yawSpreadDeg: yawSpread, pitchSpreadDeg: pitchSpread, warnings,
  };
}

// ───────────── occlusion: locate hidden landmarks in any frame ─────────────

export interface Completed { points: Pt[]; scale: number; rmsPx: number; predSigmaPx: number; nVisible: number }

/** Fit the arch pose (affine, weak perspective) to whatever is visible, then project everything. */
export function completeHidden(fu: Fusion3D, frame: Frame, minVisible = 8): Completed {
  const vis = frame.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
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
  // up-down axis: mean zenith->edge direction over all teeth
  let u = [0, 0, 0];
  layout.forEach((_, t) => { const d = sub(pt(pointIndex(t, LM.I)), pt(pointIndex(t, LM.Z))); u = u.map((v, k) => v + d[k]); });
  const un = norm(u); u = u.map(v => v / un);
  // transverse axis: principal direction of tooth centres, made orthogonal to u
  const cen = layout.map((_, t) => [0, 1, 2, 3].map(k => pt(pointIndex(t, k))).reduce((s, p) => s.map((v, q) => v + p[q] / 4), [0, 0, 0]));
  const mean = cen.reduce((s, c) => s.map((v, k) => v + c[k] / cen.length), [0, 0, 0]);
  const C = zeros(3, 3);
  cen.forEach(c => { const d = sub(c, mean); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; });
  // remove the up-down component so the arch's left-right spread dominates
  const P = eye(3).map((r, a) => r.map((v, b) => v - u[a] * u[b]));
  const Cp = mul(mul(P, C), P);
  let e = jacobi(Cp).vectors[0];
  const dd = dot(e, u); e = e.map((v, k) => v - dd * u[k]); const en = norm(e); e = e.map(v => v / en);
  return layout.map((id, t) => {
    const w = sub(pt(pointIndex(t, LM.D)), pt(pointIndex(t, LM.M)));
    const len = sub(pt(pointIndex(t, LM.I)), pt(pointIndex(t, LM.Z)));
    const tw = norm(w), fw = Math.abs(dot(w, e));
    return { id, trueWidth: tw, frontalWidth: fw, trueLength: norm(len), foreshorteningLoss: 1 - fw / tw };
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
    const g = geom[t];
    const p = (k: number) => completed.points[pointIndex(t, k)];
    const w = basis === "ANATOMICAL" ? g.trueWidth : g.frontalWidth;
    teeth[id] = {
      id, visible: true,
      widthPx: w * completed.scale,
      lengthPx: g.trueLength * completed.scale,
      incisalY: p(LM.I).y, zenithY: p(LM.Z).y,
      centerX: (p(LM.M).x + p(LM.D).x) / 2,
      // The engine can only open the foreshortening gate if it knows the width is a 3D distance and
      // not this view's projection. Without this field a measured cosine was indistinguishable from
      // an unmeasured one, so laterals and canines stayed refused on a 3D-reconstructed arch.
      widthBasis: basis === "ANATOMICAL" ? "THREE_D" : "PROJECTED",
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

// ───────────── self-test against a synthetic arch with known ground truth ─────────────

export function selfTest3D(): { fu: Fusion3D; hidden: Frame } {
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

  // ground-truth arch (mm): half-ellipse, teeth placed by arc length
  const widths: Record<string, number> = { t11: 8.5, t21: 8.5, t12: 6.5, t22: 6.5, t13: 7.5, t23: 7.5 };
  const lens: Record<string, number> = { t11: 10.5, t21: 10.5, t12: 9, t22: 9, t13: 10, t23: 10 };
  const a = 25, b = 17;
  const arc = (phi: number) => ({ x: a * Math.sin(phi), z: b * (1 - Math.cos(phi)), tx: a * Math.cos(phi), tz: b * Math.sin(phi) });
  const phiAtArc = (s: number) => { let ph = 0, acc = 0; const h = 1e-4; while (acc < s) { const p = arc(ph); acc += Math.hypot(p.tx, p.tz) * h; ph += h; } return ph; };
  const truth: number[][] = new Array(24);
  for (const side of [1, -1]) {
    let cum = 0;
    for (const id of side === 1 ? ["t21", "t22", "t23"] : ["t11", "t12", "t13"]) {
      const w = widths[id], ti = TOOTH_ORDER.indexOf(id as ToothId);
      const ph = phiAtArc(cum + w / 2), p = arc(ph), tn = Math.hypot(p.tx, p.tz);
      const tx = (side * p.tx) / tn, tz = p.tz / tn;
      const cx = side * p.x, cz = p.z;
      // The tangent below points AWAY from the midline (the arc is parameterised outward), so mesial is
      // minus it and distal is plus it. The old version multiplied mes (already -sign(side)) by
      // sign(side), which is -1 on both sides: the left half's contacts were swapped, t11.M sat a whole
      // central width from t21.M, and adjacent contacts did not meet. Widths survived it because
      // |D - M| is a norm, which is why every printed width error still looked right.
      truth[pointIndex(ti, LM.M)] = [cx - (w / 2) * tx, 0, cz - (w / 2) * tz];
      truth[pointIndex(ti, LM.D)] = [cx + (w / 2) * tx, 0, cz + (w / 2) * tz];
      truth[pointIndex(ti, LM.I)] = [cx, lens[id] / 2, cz];
      truth[pointIndex(ti, LM.Z)] = [cx, -lens[id] / 2, cz];
      cum += w;
    }
  }
  const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const trueW = (id: string) => dist(truth[pointIndex(TOOTH_ORDER.indexOf(id as ToothId), LM.M)], truth[pointIndex(TOOTH_ORDER.indexOf(id as ToothId), LM.D)]);

  const pxPerMm = 20, noise = 0.8;
  const project = (yawDeg: number, pitchDeg: number, camMm: number | null): Frame => {
    const y = (yawDeg * Math.PI) / 180, p = (pitchDeg * Math.PI) / 180;
    return truth.map(X => {
      const x1 = Math.cos(y) * X[0] + Math.sin(y) * X[2], z1 = -Math.sin(y) * X[0] + Math.cos(y) * X[2];
      const y2 = Math.cos(p) * X[1] - Math.sin(p) * z1, z2 = Math.sin(p) * X[1] + Math.cos(p) * z1;
      const k = camMm ? camMm / (camMm + z2) : 1;
      return { x: 500 + x1 * k * pxPerMm + gauss() * noise, y: 300 + y2 * k * pxPerMm + gauss() * noise };
    });
  };
  const views = (camMm: number | null) => [[-14, -4], [-9, 3], [-4, -2], [0, 4], [4, -3], [9, 2], [14, -4], [0, 0]].map(([y, p]) => project(y, p, camMm));

  const report = (label: string, camMm: number | null) => {
    const fu = fuseViews(views(camMm));
    const g = toothGeometry(fu);
    const mmPerUnit = 1 / pxPerMm;                               // mean view scale == pxPerMm for ortho
    const errs = g.map(t => ({ id: t.id, err: (t.trueWidth * mmPerUnit - trueW(t.id)) / trueW(t.id), loss: t.foreshorteningLoss }));
    const worst = Math.max(...errs.map(e => Math.abs(e.err)));
    console.log(`${label}: true-width error worst ${(worst * 100).toFixed(1)}%  | canine 2D frontal loss ${(g[0].foreshorteningLoss * 100).toFixed(0)}% | noise est ${fu.noiseSigmaPx.toFixed(2)} px (injected ${noise}) | warnings: ${fu.warnings.length ? fu.warnings.join("; ") : "none"}`);
    return { fu, errs };
  };

  const ortho = report("ORTHOGRAPHIC camera      ", null);
  report("PERSPECTIVE 60 cm camera ", 600);
  report("PERSPECTIVE 30 cm camera ", 300);

  // occlusion: hide both central incisal edges in a smile frame, recover them from the model
  const smile = project(0, 0, null);
  const hidden: Frame = smile.map((p, i) => (i === pointIndex(2, LM.I) || i === pointIndex(3, LM.I) ? null : p));
  const comp = completeHidden(ortho.fu, hidden);
  const truthSmile = project(0, 0, null); // different noise draw, fine: compare to noiseless truth below
  const exact = (i: number) => ({ x: 500 + truth[i][0] * pxPerMm, y: 300 + truth[i][1] * pxPerMm });
  const e = [pointIndex(2, LM.I), pointIndex(3, LM.I)].map(i => Math.hypot(comp.points[i].x - exact(i).x, comp.points[i].y - exact(i).y));
  console.log(`OCCLUSION: hidden central edges recovered within ${Math.max(...e).toFixed(2)} px (predicted sigma ${comp.predSigmaPx.toFixed(2)} px; 1 mm = ${pxPerMm} px)`);

  // a single-frame 2D view for contrast: canine apparent vs true
  const f0 = smile, ti = TOOTH_ORDER.indexOf("t13");
  const apparent = Math.abs(f0[pointIndex(ti, LM.D)]!.x - f0[pointIndex(ti, LM.M)]!.x) / pxPerMm;
  console.log(`2D-ONLY canine width: reads ${apparent.toFixed(2)} mm vs true ${trueW("t13").toFixed(2)} mm (${(((apparent - trueW("t13")) / trueW("t13")) * 100).toFixed(0)}%). 3D fusion above removes this.`);
  void truthSmile;
  return { fu: ortho.fu, hidden };
}

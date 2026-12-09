/**
 * A robust mirror line from left/right landmark pairs. ADOPTED from the reference package's `dsd_extras.py`, section G.
 *
 * For a perfectly symmetric face every difference d_i = L_i - R_i is parallel to the line's normal, so the normal is the
 * principal eigenvector of sum_i w_i d_i d_i^T and the offset is the weighted mean of n.(L_i + R_i)/2. Huber IRLS keeps
 * one asymmetric or mis-detected pair from tilting the line. The per-pair residual |reflect(L_i) - R_i| is the asymmetry
 * a dentist can actually read, and it is returned as a Measurement so it carries the scale's status instead of a bare
 * number that looks measured.
 *
 * WHERE WE DIFFER, in three places:
 *  1. Their loop runs a fixed eight iterations and never says whether the weights settled. This one stops when they do
 *     and reports the count and whether it converged.
 *  2. Their residual is a plain number in whatever units the points came in. Here the pixel residual is always reported,
 *     and the millimetre residual is a `Measurement` built through `lengthMeasurement`, so an iris-scaled frame returns
 *     it as estimated with no error bar and an uncalibrated frame returns not_observable instead of a number. That is
 *     the same rule the rest of the app follows: a length prints in millimetres only when a scale says so.
 *  3. A pair whose landmark is missing is not judged at all, and says so. It is never filled in from its partner or
 *     dropped silently, because a midline built on a guessed landmark is exactly the kind of plausible number this app
 *     refuses to print.
 *
 * What line this is, and what it is not. A line fitted to facial landmark pairs is the FACIAL midline. It is not the
 * dental midline, and the two are not the same line: the dental midline is the contact between the two central incisors
 * and the direction their incisal edges run, and the offset between the two lines is itself a finding a dentist reads off
 * a DSD case rather than an error to average away. So this line is a cross-check on the face, never the axis the teeth are
 * designed against, and a caller that needs the dental axis has to take it from the teeth.
 *
 * What this module does not do: it does not pick which landmark pairs are symmetric. That is knowledge the caller has
 * (our mesh code already uses 33/263, 234/454, 61/291, 78/308 and 468/473 for other readings), and inventing indices
 * here would be a guess with a line drawn through it. `meshPairs` takes the list it is given.
 */
import { type Calibration, lengthMeasurement } from "./clinicalScale";
import type { Measurement } from "./measurement";

export interface Pt { readonly x: number; readonly y: number }

/** One left/right pair. A side may be null when the landmark was not detected in this frame. */
export interface LandmarkPair { readonly id: string; readonly left: Pt | null; readonly right: Pt | null }

export interface MirrorLine {
  /** Unit normal of the mirror line. Its x component is non-negative, so the sign is fixed and comparable between frames. */
  readonly nx: number;
  readonly ny: number;
  /** Signed offset of the line along the normal, in the units the points were given in. */
  readonly offset: number;
  /** Tilt of the line from vertical, degrees. A normal pointing along +x is a vertical line and reads 0. */
  readonly tiltDeg: number;
}

export interface PairAsymmetry {
  readonly id: string;
  /** |reflect(left) - right|, in the units the points were given in (px for a mesh in pixels). */
  readonly px: number;
  /** The same residual in millimetres, carrying its scale's status. Null when no calibration was supplied at all. */
  readonly mm: Measurement | null;
  /** Huber weight after the last iteration: 1 for a pair that agrees with the line, below 1 for one that pulls away. */
  readonly weight: number;
  /** True when the pair was down-weighted, i.e. it disagrees with the rest of the face beyond the Huber limit. */
  readonly downWeighted: boolean;
}

export interface NotJudgedPair { readonly id: string; readonly reason: string }

export interface MirrorFit {
  readonly status: "fitted" | "not_observable";
  /** Set only when status is not_observable. */
  readonly reason: string | null;
  readonly line: MirrorLine | null;
  readonly pairs: readonly PairAsymmetry[];
  readonly notJudged: readonly NotJudgedPair[];
  readonly iterations: number;
  readonly converged: boolean;
}

/** WHERE WE DIFFER: named, because it is the reference package's Huber cut-off and not calibrated on our frames. */
export const PLACEHOLDER_HUBER_K = 1.5;
/** The consistency constant that turns a median absolute deviation into a standard-deviation equivalent for normal data. */
export const PLACEHOLDER_MAD_TO_SD = 1.4826;
/** WHERE WE DIFFER: named. Their loop's fixed count, kept only as a ceiling on ours. */
export const PLACEHOLDER_MAX_ITERATIONS = 8;
export const PLACEHOLDER_NOTE = 'Huber cut-off and iteration ceiling are the reference package defaults, not calibrated on our frames';

/**
 * Two pairs is the structural minimum, not a tuned threshold: one pair defines a line exactly and leaves nothing to check
 * it against, so a single pair is refused rather than printed as a fit.
 */
const MIN_PAIRS = 2;

const dot = (p: Pt, nx: number, ny: number) => p.x * nx + p.y * ny;

/** Reflect a point across the line {x : x.n = offset}. */
export function reflectAcross(p: Pt, nx: number, ny: number, offset: number): Pt {
  const d = dot(p, nx, ny) - offset;
  return { x: p.x - 2 * d * nx, y: p.y - 2 * d * ny };
}

/** Principal eigenvector of the 2x2 symmetric matrix [[a, b], [b, c]], sign fixed so the x component is non-negative. */
function principalNormal(a: number, b: number, c: number): { nx: number; ny: number } | null {
  if (a + c < 1e-12 && Math.abs(b) < 1e-12) return null; // every difference is zero: there is no direction to fit
  const mid = (a + c) / 2;
  const rad = Math.hypot((a - c) / 2, b);
  const lam = mid + rad;
  let nx: number;
  let ny: number;
  if (Math.abs(b) > 1e-12) {
    nx = b;
    ny = lam - a;
  } else if (a >= c) {
    nx = 1;
    ny = 0;
  } else {
    nx = 0;
    ny = 1;
  }
  const L = Math.hypot(nx, ny);
  if (!(L > 1e-12)) return null;
  nx /= L;
  ny /= L;
  if (nx < 0) { nx = -nx; ny = -ny; }
  return { nx, ny };
}

export interface MirrorFitOptions {
  /** Frame scale. Without it the residual is reported in px only; with it, in mm carrying the scale's own status. */
  readonly calibration?: Calibration;
  readonly huberK?: number;
  readonly maxIterations?: number;
}

/**
 * Fit the line a face is most nearly symmetric about, and report how far each pair sits from it.
 *
 * Points are in pixels. A pair that is missing a landmark, or whose two points coincide, is listed in `notJudged` with its
 * reason and left out of the fit; nothing is filled in.
 */
export function fitMirrorLine(pairs: readonly LandmarkPair[], opts: MirrorFitOptions = {}): MirrorFit {
  const huberK = opts.huberK ?? PLACEHOLDER_HUBER_K;
  const maxIterations = opts.maxIterations ?? PLACEHOLDER_MAX_ITERATIONS;
  if (!Number.isFinite(huberK) || huberK <= 0) throw new RangeError("huberK must be finite and > 0");
  if (!Number.isInteger(maxIterations) || maxIterations < 1) throw new RangeError("maxIterations must be a positive integer");

  const notJudged: NotJudgedPair[] = [];
  const usable: { id: string; left: Pt; right: Pt }[] = [];
  for (const p of pairs) {
    if (!p.left && !p.right) { notJudged.push({ id: p.id, reason: "neither landmark was detected" }); continue; }
    if (!p.left) { notJudged.push({ id: p.id, reason: "the left landmark was not detected" }); continue; }
    if (!p.right) { notJudged.push({ id: p.id, reason: "the right landmark was not detected" }); continue; }
    usable.push({ id: p.id, left: p.left, right: p.right });
  }
  const refuse = (reason: string): MirrorFit => ({
    status: "not_observable", reason, line: null, pairs: [], notJudged, iterations: 0, converged: false,
  });
  if (usable.length < MIN_PAIRS) {
    return refuse(
      `only ${usable.length} usable pair${usable.length === 1 ? "" : "s"}; a mirror line needs at least ${MIN_PAIRS}, because one pair defines a line and leaves nothing to check it against`,
    );
  }

  const w = usable.map(() => 1);
  let nx = 1;
  let ny = 0;
  let offset = 0;
  let iterations = 0;
  let converged = false;
  for (let it = 0; it < maxIterations; it++) {
    iterations = it + 1;
    // normal from the weighted scatter of the pair differences
    let a = 0, b = 0, c = 0;
    usable.forEach((p, i) => {
      const dx = p.left.x - p.right.x;
      const dy = p.left.y - p.right.y;
      a += w[i]! * dx * dx;
      b += w[i]! * dx * dy;
      c += w[i]! * dy * dy;
    });
    const n = principalNormal(a, b, c);
    if (!n) {
      return refuse("the pair differences have no direction: every usable pair is symmetric or coincident");
    }
    nx = n.nx;
    ny = n.ny;
    let num = 0;
    let den = 0;
    usable.forEach((p, i) => {
      const mx = (p.left.x + p.right.x) / 2;
      const my = (p.left.y + p.right.y) / 2;
      num += w[i]! * (mx * nx + my * ny);
      den += w[i]!;
    });
    offset = num / den;

    // residuals, then Huber weights on their spread
    const res = usable.map((p) => {
      const r = reflectAcross(p.left, nx, ny, offset);
      return Math.hypot(r.x - p.right.x, r.y - p.right.y);
    });
    // WHERE WE DIFFER: their scale is the MAD of the residuals about their own median. Once the fit has absorbed one bad
    // pair, the honest pairs' residuals sit at zero and that MAD collapses to zero, so the very next iteration down-weights
    // every pair rather than the bad one. The median absolute residual does not collapse while a majority of pairs are
    // honest, so the Huber limit stays a statement about the data instead of about the previous iteration.
    const abs = res.map((r) => Math.abs(r)).sort((x, y) => x - y);
    const medAbs = abs.length % 2 ? abs[(abs.length - 1) / 2]! : (abs[abs.length / 2 - 1]! + abs[abs.length / 2]!) / 2;
    const limit = huberK * PLACEHOLDER_MAD_TO_SD * medAbs + 1e-9;
    let moved = false;
    usable.forEach((_, i) => {
      const next = res[i]! <= limit ? 1 : limit / Math.max(res[i]!, 1e-12);
      if (Math.abs(next - w[i]!) > 1e-6) moved = true;
      w[i] = next;
    });
    if (!moved) { converged = true; break; }
  }

  const reported: PairAsymmetry[] = usable.map((p, i) => {
    const r = reflectAcross(p.left, nx, ny, offset);
    const px = Math.hypot(r.x - p.right.x, r.y - p.right.y);
    return {
      id: p.id,
      px,
      mm: opts.calibration ? lengthMeasurement(px, opts.calibration) : null,
      weight: w[i]!,
      downWeighted: w[i]! < 1 - 1e-9,
    };
  });

  return {
    status: "fitted",
    reason: null,
    line: { nx, ny, offset, tiltDeg: (Math.atan2(ny, nx) * 180) / Math.PI },
    pairs: reported,
    notJudged,
    iterations,
    converged,
  };
}

/** One symmetric landmark pair, named by the caller, given as mesh indices. */
export interface MeshPairSpec { readonly id: string; readonly left: number; readonly right: number }

/**
 * The pairs this app's mesh code already relies on elsewhere: eye outer corners and cheekbones from the scale module,
 * mouth corners and inner lip from the live readout, and the two iris centres where the refined mesh provides them.
 * They are listed here so the list is in one place and reviewable; they are not a claim that these are the only
 * symmetric pairs in the mesh.
 */
export const APP_MESH_PAIRS: readonly MeshPairSpec[] = [
  { id: "eye-outer", left: 33, right: 263 },
  { id: "cheek", left: 234, right: 454 },
  { id: "mouth-corner", left: 61, right: 291 },
  { id: "inner-lip", left: 78, right: 308 },
  { id: "iris", left: 468, right: 473 },
];

/**
 * Turn a normalised face mesh into pixel pairs. A landmark the mesh does not have becomes a null side, so the pair is
 * reported as not judged rather than silently skipped or borrowed from the other side.
 */
export function meshPairs(
  mesh: readonly { readonly x: number; readonly y: number }[],
  width: number,
  height: number,
  specs: readonly MeshPairSpec[] = APP_MESH_PAIRS,
): LandmarkPair[] {
  const at = (i: number): Pt | null => {
    const p = mesh[i];
    return p ? { x: p.x * width, y: p.y * height } : null;
  };
  return specs.map((s) => ({ id: s.id, left: at(s.left), right: at(s.right) }));
}

/**
 * Resolution refusal gate, ADOPTED from the reference package's `extras.py`, section D (resolution requirement).
 *
 * Their maths: a length is the distance between two landmarks, each with isotropic pixel sd `sigma_px`, so
 * `sd_len_mm ~= sqrt(2) * sigma_px / ppm`, and a 95% error of at most `tol_mm` needs
 * `ppm >= k * sqrt(2) * sigma_px / tol_mm`. Its job in this app is to refuse a millimetre figure the frame's pixel
 * budget cannot support, which is a different failure from a missing scale: the scale can be perfect and the frame
 * still too coarse for the tolerance being claimed.
 *
 * One divergence, marked WHERE WE DIFFER: their formula assumes both landmarks carry the same isotropic sd. Ours takes
 * the pixel sd as an argument, so a caller can hand it the sd `distancePx` actually propagated from two landmark
 * covariances instead of assuming one. The arithmetic is theirs; only the input is better.
 *
 * Two things this gate is not. It is not a clinical tolerance: `tolMm` has to be supplied by whoever owns the claim,
 * because nobody has set a millimetre tolerance for us and this module will not invent one. And it does not promote
 * anything: a frame that clears the gate produces exactly the measurement it would have produced without it.
 */

/** WHERE WE DIFFER: named, because the coverage choice and the tolerance it is compared against are not calibrated on our data. */
export const PLACEHOLDER_COVERAGE_K = 1.96;
export const PLACEHOLDER_NOTE = 'the 95% multiplier is the reference package default, and the millimetre tolerance it is compared against is a clinical requirement nobody has set for us';

/** Pixels per millimetre a frame needs for a 95% length error of at most `tolMm` at a landmark sd of `sdPx`. */
export function requiredPxPerMm(tolMm: number, sdPx: number, k = PLACEHOLDER_COVERAGE_K): number {
  if (!Number.isFinite(tolMm) || tolMm <= 0) throw new RangeError('tolerance must be finite and > 0 mm');
  if (!Number.isFinite(sdPx) || sdPx < 0) throw new RangeError('landmark sd must be finite and >= 0 px');
  return (k * Math.SQRT2 * sdPx) / tolMm;
}

/** The tightest 95% length tolerance a frame's pixel budget can support at a landmark sd of `sdPx`. */
export function achievableToleranceMm(pxPerMm: number, sdPx: number, k = PLACEHOLDER_COVERAGE_K): number {
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) throw new RangeError('pixels per millimetre must be finite and > 0');
  if (!Number.isFinite(sdPx) || sdPx < 0) throw new RangeError('landmark sd must be finite and >= 0 px');
  return (k * Math.SQRT2 * sdPx) / pxPerMm;
}

export interface ResolutionBudget {
  /** The frame's pixel density, `1 / calibration.mmPerPixel`. */
  readonly pxPerMm: number;
  /** Pixel sd of one landmark, from the propagation or from a measured repeat set. */
  readonly sdPx: number;
  /** The millimetre tolerance the caller intends to claim. Supplied, never assumed. */
  readonly tolMm: number;
}

export interface ResolutionVerdict {
  readonly ok: boolean;
  readonly pxPerMm: number;
  readonly tolMm: number;
  readonly requiredPxPerMm: number;
  readonly achievableTolMm: number;
  /** Set only when the frame cannot support the claim; carries the numbers so a surface can say why. */
  readonly reason: string | null;
}

/** Can this frame's pixel budget support a claim of `tolMm` at a landmark sd of `sdPx`? */
export function checkResolution(budget: ResolutionBudget, k = PLACEHOLDER_COVERAGE_K): ResolutionVerdict {
  const required = requiredPxPerMm(budget.tolMm, budget.sdPx, k);
  const achievable = achievableToleranceMm(budget.pxPerMm, budget.sdPx, k);
  const ok = budget.pxPerMm >= required;
  return {
    ok,
    pxPerMm: budget.pxPerMm,
    tolMm: budget.tolMm,
    requiredPxPerMm: required,
    achievableTolMm: achievable,
    reason: ok
      ? null
      : `this frame gives ${budget.pxPerMm.toFixed(2)} px/mm; a ${budget.tolMm.toFixed(2)} mm tolerance at a ${budget.sdPx.toFixed(2)} px landmark sd needs ${required.toFixed(2)} px/mm, so the tightest it supports is ${achievable.toFixed(2)} mm`,
  };
}

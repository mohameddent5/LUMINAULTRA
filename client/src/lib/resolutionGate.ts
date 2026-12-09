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
 *
 * The scale's own uncertainty belongs in the same refusal, and it is the bigger term. Measured on the ruler frame the
 * scale is 21.3 +/- 1.1 px/mm, about 5 per cent, and a scale error is multiplicative: at an 8 mm tooth it is 0.41 mm one
 * sigma, while the pixel term at the same resolution is 0.18 mm. No camera improvement removes the scale term, so a
 * tolerance the pixels can back and the scale cannot is still refused here. The scale term needs the length it applies
 * to, so a caller who supplies `scaleRelSd` must supply `lengthMm`; there is no default and no guess.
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
  /** Relative sd of the scale itself, sd/value (1.1 / 21.3 px/mm is 0.0516 on the ruler frame). Requires `lengthMm`. */
  readonly scaleRelSd?: number;
  /** The length being claimed, in mm. Required with `scaleRelSd`, because a scale's error grows with the length. */
  readonly lengthMm?: number;
}

export interface ToleranceBreakdown {
  /** The 95% term from landmark pixel noise alone. */
  readonly pixelMm: number;
  /** The 95% term from the scale's own relative uncertainty at the claimed length. 0 when no scale sd was supplied. */
  readonly scaleMm: number;
  /** The two in quadrature: what the frame can actually back at that length. */
  readonly totalMm: number;
}

/**
 * The tolerance a frame can back, split into the two terms that make it, so a surface can say which one is binding.
 * `pixelMm` is their formula; `scaleMm` is `k * length * scaleRelSd`; `totalMm` is the quadrature sum.
 */
export function toleranceBreakdown(budget: ResolutionBudget, k = PLACEHOLDER_COVERAGE_K): ToleranceBreakdown {
  if (budget.scaleRelSd != null) {
    if (!Number.isFinite(budget.scaleRelSd) || budget.scaleRelSd < 0) throw new RangeError("the scale's relative sd must be finite and >= 0");
    if (budget.lengthMm == null || !Number.isFinite(budget.lengthMm) || budget.lengthMm <= 0) {
      throw new RangeError("a scale's relative sd needs the length it applies to (lengthMm > 0): the term grows with the length");
    }
  }
  const pixelMm = achievableToleranceMm(budget.pxPerMm, budget.sdPx, k);
  const scaleMm = budget.scaleRelSd != null ? k * budget.lengthMm! * budget.scaleRelSd : 0;
  return { pixelMm, scaleMm, totalMm: Math.hypot(pixelMm, scaleMm) };
}

export interface ResolutionVerdict {
  readonly ok: boolean;
  readonly pxPerMm: number;
  readonly tolMm: number;
  readonly requiredPxPerMm: number;
  readonly achievableTolMm: number;
  /** The two terms behind `achievableTolMm`, and which one is binding. */
  readonly pixelTolMm: number;
  readonly scaleTolMm: number;
  readonly dominant: "pixels" | "scale" | null;
  /** Set only when the frame cannot support the claim; carries the numbers so a surface can say why. */
  readonly reason: string | null;
}

/**
 * Can this frame support a claim of `tolMm`: the landmark pixel budget and, when a scale sd is supplied, the scale's own
 * uncertainty at the claimed length? Both terms have to clear it. Pixels alone clearing the tolerance is not enough,
 * because a 5 per cent scale cannot back a half-millimetre claim on an eight millimetre tooth however good the edges are.
 */
export function checkResolution(budget: ResolutionBudget, k = PLACEHOLDER_COVERAGE_K): ResolutionVerdict {
  const required = requiredPxPerMm(budget.tolMm, budget.sdPx, k);
  const terms = toleranceBreakdown(budget, k);
  const ok = budget.tolMm >= terms.totalMm;
  const dominant = terms.scaleMm > terms.pixelMm ? "scale" : "pixels";
  return {
    ok,
    pxPerMm: budget.pxPerMm,
    tolMm: budget.tolMm,
    requiredPxPerMm: required,
    achievableTolMm: terms.totalMm,
    pixelTolMm: terms.pixelMm,
    scaleTolMm: terms.scaleMm,
    dominant,
    reason: ok
      ? null
      : `this frame gives ${budget.pxPerMm.toFixed(2)} px/mm; a ${budget.tolMm.toFixed(2)} mm tolerance at a ${budget.sdPx.toFixed(2)} px landmark sd needs ${required.toFixed(2)} px/mm, so the tightest it supports is ${terms.totalMm.toFixed(2)} mm` +
        (terms.scaleMm > 0
          ? ` (${terms.pixelMm.toFixed(2)} mm from pixel noise, ${terms.scaleMm.toFixed(2)} mm from the scale's ${(100 * budget.scaleRelSd!).toFixed(1)} per cent at ${budget.lengthMm!.toFixed(2)} mm, so the ${dominant} term is the binding one)`
          : ""),
  };
}

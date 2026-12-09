/**
 * The boundary error, as a LOWER BOUND, measured on the frame rather than assumed.
 *
 * Item 2 of the Dec 9 build order. The sd a finding carries comes from the finder's own agreement with the visible
 * enamel edge, not from a constant: `edgeSupport.support()` resamples a contour, measures each point's distance to the
 * nearest strong image edge through a distance field, and returns `medianPx` and the fraction of points within a
 * tolerance. Multiplied by the frame's scale that is millimetres of agreement, per contour, on that frame.
 *
 * Three things this module will not pretend:
 *
 *   1. It is one-sided. A contour sitting inside the tooth reads roughly its offset; a contour that has wandered off
 *      the enamel reads the distance to whatever edge is nearest, which is not the same quantity; and neither sees an
 *      error where no edge is visible. So the number is a lower bound on the error: the true error is at least this.
 *      `assess(..., { sdIsLowerBound: true })` is what keeps a surface from presenting it as a symmetric spread, and it
 *      will not let such a finding read `within`.
 *   2. Pooling takes the WORST contour, never the mean. Averaging six teeth is how one bad contour disappears into a
 *      respectable number, and an understated sd is the failure this whole item exists to prevent.
 *   3. Coverage gates the number. A frame whose contours have few points inside tolerance is not measuring agreement
 *      with a boundary, it is measuring how far the finder has wandered, so it returns no number at all and the caller
 *      reports the coverage as an input limitation. A finding that pools teeth carries the weakest contour's coverage,
 *      because that contour decides whether the pooled number means anything.
 *
 * The only constant here is the placeholder used when a frame carries no residual of its own, and it says so in the
 * output. It is the upper end of the documented 0.9-2.3 mm boundary range on clean frames, so using it errs toward the
 * cautious side rather than the flattering one.
 */
import { type Measurement, type Unit, estimated, estimatedNoSd, measured } from "./measurement";

/** One contour's agreement with the visible edge, as edgeSupport.support() reports it. */
export interface ContourResidual {
  /** FDI number or another stable label, so a refusal can name the contour that decided it. */
  readonly tooth: string;
  /** Median distance from resampled contour points to the nearest strong image edge, in px. */
  readonly medianPx: number;
  /** Fraction of contour points within the coverage tolerance. */
  readonly fracWithin: number;
  /** Contour points measured. */
  readonly n: number;
}

/** Ours, not calibrated: a contour with fewer than this many points has no median worth quoting. */
export const PLACEHOLDER_MIN_POINTS = 12;
/** Ours, not calibrated: below this fraction of points on a strong edge, the frame is not measuring a boundary. */
export const PLACEHOLDER_COVERAGE_MIN = 0.6;
/** Upper end of the documented 0.9-2.3 mm boundary range. Used ONLY when a frame carries no residual of its own. */
export const PLACEHOLDER_BOUNDARY_SD_MM = 2.3;

export type BoundaryBound =
  | {
      /** A measured lower bound on the error. The true error is at least `mm`. */
      readonly kind: "lower_bound";
      readonly mm: number;
      /** The contour that set the bound (the worst one). */
      readonly tooth: string;
      /** The weakest contour's coverage in the same set. */
      readonly coverage: number;
      readonly note: string;
    }
  | { readonly kind: "placeholder"; readonly mm: number; readonly note: string }
  | { readonly kind: "no_measure"; readonly why: string; readonly coverage: number | null };

const fmt = (x: number) => x.toFixed(2);

/**
 * Turn one frame's contour residuals into a boundary bound.
 *
 * Pass exactly the contours the finding pools: one tooth for a single-tooth finding, the whole set for a pooled one.
 * The mm is the worst contour's; the coverage is the weakest contour's.
 */
export function boundaryBound(residuals: readonly ContourResidual[], scaleMmPerPx: number): BoundaryBound {
  if (!(scaleMmPerPx > 0) || !Number.isFinite(scaleMmPerPx)) {
    return { kind: "no_measure", why: "no usable scale on this frame, so a pixel residual cannot be turned into mm", coverage: null };
  }
  if (residuals.length === 0) {
    return {
      kind: "placeholder",
      mm: PLACEHOLDER_BOUNDARY_SD_MM,
      note:
        `PLACEHOLDER: no contour on this frame carried a residual, so the boundary error is the documented ` +
        `${PLACEHOLDER_BOUNDARY_SD_MM} mm upper end of the 0.9-2.3 mm range. This number was not measured on this frame.`,
    };
  }
  for (const r of residuals) {
    if (!Number.isFinite(r.medianPx) || r.medianPx < 0) {
      return { kind: "no_measure", why: `contour ${r.tooth} reported a non-finite residual`, coverage: null };
    }
    if (!Number.isFinite(r.fracWithin) || r.fracWithin < 0 || r.fracWithin > 1) {
      return { kind: "no_measure", why: `contour ${r.tooth} reported a coverage outside 0..1`, coverage: null };
    }
  }
  const mmOf = (r: ContourResidual) => r.medianPx * scaleMmPerPx;
  const worst = residuals.reduce((a, b) => (mmOf(b) > mmOf(a) ? b : a));
  const weakest = residuals.reduce((a, b) => (b.fracWithin < a.fracWithin ? b : a));

  // Coverage gates the number, before any of it is computed into a bound.
  if (weakest.fracWithin < PLACEHOLDER_COVERAGE_MIN || worst.n < PLACEHOLDER_MIN_POINTS) {
    return {
      kind: "no_measure",
      coverage: weakest.fracWithin,
      why:
        `contour ${weakest.tooth} has only ${(weakest.fracWithin * 100).toFixed(0)}% of its points on a strong edge` +
        ` (${weakest.n} points, floor ${(PLACEHOLDER_COVERAGE_MIN * 100).toFixed(0)}% and ${PLACEHOLDER_MIN_POINTS} points),` +
        ` so this frame is not measuring agreement with a boundary`,
    };
  }
  return {
    kind: "lower_bound",
    mm: mmOf(worst),
    tooth: worst.tooth,
    coverage: weakest.fracWithin,
    note:
      `lower bound from contour ${worst.tooth} (the worst of ${residuals.length}); weakest coverage ` +
      `${(weakest.fracWithin * 100).toFixed(0)}% on ${weakest.tooth}; the true error is at least ${fmt(mmOf(worst))} mm`,
  };
}

/**
 * The Measurement a finding carries, given a bound. A bound is never presented as a symmetric spread:
 * `lower_bound` becomes an `estimated` value whose basis says so, and `no_measure` becomes `estimated_no_sd` so the
 * finding reads indeterminate on the input side rather than silently borrowing the placeholder.
 */
export function withBoundaryBound(value: number, unit: Unit, source: string, b: BoundaryBound): Measurement {
  switch (b.kind) {
    case "lower_bound":
      return estimated(value, b.mm, unit, source, b.note);
    case "placeholder":
      return estimated(value, b.mm, unit, source, b.note);
    case "no_measure":
      return estimatedNoSd(value, unit, source, "boundary error could not be measured on this frame", b.why);
  }
}

/**
 * The app's own per-tooth residual, as it already writes it (`ProposedDesign.tsx` sets
 * `edgeSupport: { within3px, medianPx }` from the same `support()` call). One path, no second measurement:
 * `fracWithin` is `within3px` and `medianPx` is `medianPx`.
 */
export function residualFromEdgeSupport(
  tooth: string,
  edgeSupport: { within3px: number; medianPx: number } | null | undefined,
  n = Number.POSITIVE_INFINITY,
): ContourResidual | null {
  if (!edgeSupport) return null;
  return { tooth, medianPx: edgeSupport.medianPx, fracWithin: edgeSupport.within3px, n };
}

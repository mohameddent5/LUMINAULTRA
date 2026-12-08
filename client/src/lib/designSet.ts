/**
 * The anterior design set, defined once.
 *
 * This is the one place that says which crowns the design surface is about. The denominator of the unverified count, the refused
 * list, the form builder, the per-tooth table and the edge-support tier all read it from here, because when two places each
 * decided for themselves what the set was, one produced "2 of 7" and the other named tooth 14 in a refused list. A set defined
 * once cannot disagree with itself.
 *
 * FDI 11, 12, 13, 21, 22, 23: the six upper anterior crowns, right then left. A fourth-molar-region contour the finder happens to
 * produce is not in the set, is never counted, and is never named as a crown that failed.
 */
export const ANTERIOR_DESIGN_SET: readonly number[] = [11, 12, 13, 21, 22, 23];

/** True only for a crown the design surface is about. Anything else is out of set, whatever the finder traced. */
export function isDesignTooth(fdi: number): boolean {
  return ANTERIOR_DESIGN_SET.includes(fdi);
}

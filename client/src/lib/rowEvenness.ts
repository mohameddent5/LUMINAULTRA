/**
 * Left/right evenness of the detected upper front six.
 *
 * Why this exists
 * ---------------
 * The grade never looked at whether the row's two sides agree. Measured on the seventeen photos of
 * 2026-12-14, with the boxes production reports and the six the app selects, the two canines differ by
 * 3.0, 5.4, 9.8, 16.7, 17.4, 20.0 and 34.0 percent across the seven rows that place a six, and the
 * photo with 34.0 percent - 00560a02 - graded A "all checks passed". The rows below 10 percent are the
 * ones whose fitted arch residuals stay inside 9 percent on every tooth; the rows above are the ones
 * where the model breaks. A row whose two sides disagree is not a reliable preview whatever else passed.
 *
 * What it measures
 * ----------------
 * Three pairs, left against right, as |L - R| / max(L, R) in percent, from the detected BOX widths
 * (t.bw) in row order: canine, lateral, central, central, lateral, canine.
 *
 * What it changes
 * ---------------
 * Only the CANINE pair caps, and it caps at B. The lateral and central differences are computed and
 * returned for the record but do not cap: on the seven rows the lateral separation is 13.2 points
 * (0 to 5.0 against 18.2 and 19.0) but both rows over any sensible line are already B, so capping on
 * it would change nothing, and the central pair is even everywhere (0 to 5.0 percent), so a central
 * cap fires on no real row.
 *
 * A B keeps the design drawn and the guide outlines on the photo, because the guides are hidden only
 * at C. The cap changes the grade and adds the sentence below the badge; nothing else moves.
 */

/** Tolerance, in percent, between the left canine and the right canine. */
export const ROW_EVENNESS_TOLERANCE_PCT = 15;

export type RowPairName = "canine" | "lateral" | "central";

export interface RowPair {
  pair: RowPairName;
  left: number;
  right: number;
  /** |left - right| / max(left, right), in percent. */
  diffPct: number;
  /** whether this pair is inside the tolerance; only the canine pair can cap */
  ok: boolean;
}

export interface RowEvenness {
  /** null when the row is not six widths: nothing to compare, and the caller must not read this as even. */
  pairs: RowPair[] | null;
  ok: boolean;
  /** the worst pair by percentage, or null when there was no row */
  worst: RowPair | null;
  /** grade effect: "B" when the two canines disagree beyond the tolerance, null otherwise */
  cap: "B" | null;
  reason?: string;
}

const diffPct = (a: number, b: number) => (Math.max(a, b) > 0 ? (Math.abs(a - b) / Math.max(a, b)) * 100 : 0);

/**
 * @param widths six tooth box widths in row order: canine, lateral, central, central, lateral, canine.
 */
export function rowEvenness(widths: readonly number[], tolerancePct: number = ROW_EVENNESS_TOLERANCE_PCT): RowEvenness {
  if (!widths || widths.length !== 6 || widths.some((w) => !Number.isFinite(w) || w <= 0)) {
    // no row to compare: no cap and no sentence, so nothing can reach the badge from here
    return { pairs: null, ok: false, worst: null, cap: null };
  }
  const [canineL, lateralL, centralL, centralR, lateralR, canineR] = widths as [number, number, number, number, number, number];
  const mk = (pair: RowPairName, left: number, right: number): RowPair => {
    const d = diffPct(left, right);
    return { pair, left, right, diffPct: Math.round(d * 10) / 10, ok: d <= tolerancePct };
  };
  const pairs = [mk("canine", canineL, canineR), mk("lateral", lateralL, lateralR), mk("central", centralL, centralR)];
  const worst = pairs.reduce((a, b) => (b.diffPct > a.diffPct ? b : a));
  const cap: RowEvenness["cap"] = pairs[0].ok ? null : "B";
  // the sentence is printed beside the badge only when the grade moves
  const reason = cap === "B"
    ? `The two canines differ by ${pairs[0].diffPct}% (${Math.round(canineL)} against ${Math.round(canineR)}), more than ${tolerancePct}%: the row's two sides do not match, so one side of this design is a guess. Check both sides by eye.`
    : undefined;
  return { pairs, ok: !cap, worst, cap, reason };
}

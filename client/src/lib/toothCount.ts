/**
 * THE COUNT GATE. One object, computed once from the design before anything is named, that every surface reads.
 *
 * Why it exists: on clinical-sample the resolver and the grade line counted 7 teeth while the per-tooth table listed 6, because
 * the design's tooth list carries a detected premolar beside the front six and nothing reconciled the two lists. A page that
 * disagrees with itself about how many teeth it is describing cannot be trusted about any of them, and reconciling the
 * disagreement by picking the friendlier number is exactly what is forbidden. So the count is computed here, the surfaces read
 * this object rather than their own arithmetic, and a case whose lists do not agree is refused instead of reconciled.
 *
 * What counts: the teeth the case is accountable for, which is the design's own teeth excluding the validated teeth beside the
 * front six. Those extras are drawn in the clean view and are never part of a ratio, a midline or a correction, so they are
 * carried separately and are not in the denominator.
 */
export type ToothCount = {
  /** how many teeth this case is accountable for, the single number every surface prints */
  total: number;
  /** the accountable teeth, sorted, the single list every surface lists */
  fdi: number[];
  /** detected teeth beside the front six: drawn, never measured, never in the denominator */
  extras: number[];
  /** a tooth listed twice, on either list */
  duplicates: number[];
  /** a detected tooth with no traced contour: it exists on the page, it is named beside the count, and no row may use it */
  detectedNotMeasured: number[];
  /**
   * a slot whose contour the identity gate refused, so no tooth is named there: the contour exists and was NOT identified, which
   * is a different state from "detected but not measured" and must not be reported as one. Named by position, never as a tooth.
   */
  unresolved: number[];
  /** a traced row whose tooth is not in the design: a row with no tooth behind it */
  orphanRows: number[];
  /** true when the case's own lists do not agree about which teeth it has */
  disagree: boolean;
  /** the dentist-facing sentence when they do not agree, empty when they do */
  reason: string;
};

const uniqSorted = (a: number[]) => Array.from(new Set(a)).sort((x, y) => x - y);

function twice(list: number[]): number[] {
  const seen = new Set<number>();
  const dup = new Set<number>();
  for (const v of list) {
    if (seen.has(v)) dup.add(v);
    seen.add(v);
  }
  return uniqSorted(Array.from(dup));
}

export function countTeeth(d: { teeth: { fdi: number; extra?: boolean; boxed?: boolean; real?: unknown }[]; traced?: { fdi: number }[]; unresolved?: { fdi: number }[] }): ToothCount {
  const traced = d.traced ?? [];
  const detected = d.teeth.filter((t) => !t.extra).map((t) => t.fdi);
  // A traced row is NOT a contour. autoDesign pushes a traced row for every detected box, so a boxed tooth whose outline never
  // traced still has one - and then has no width. Only `real` on the design tooth means a contour exists. Reading membership of
  // this set as "measured" is how a detected-but-untraced tooth came to be excluded from detectedNotMeasured while a slot with no
  // box at all was included: the name says row, the reader hears measurement.
  const rows = uniqSorted(traced.map((t) => t.fdi));
  const toothSet = new Set(detected);
  // A slot the identity gate refused is accounted for: the design proposes at that position, and the contour there was found but
  // not identified. Reporting it as "detected, not measured" would say a tooth is there and was skipped, which is the claim the
  // gate exists to stop, so it is carried in its own list and kept out of that one.
  const unresolved = uniqSorted((d.unresolved ?? []).map((u) => u.fdi));
  const unresolvedSet = new Set(unresolved);
  // THE COUNT IS THE TEETH THE CASE CAN MEASURE. A detected tooth with no traced contour is a normal finder state, so it is
  // carried beside the count and kept out of the denominator, the ratio, the midline and every name - not turned into a
  // refusal. The case-level gate fires only when the case's own lists disagree about the same tooth.
  // THE DENOMINATOR IS THE TEETH THE CASE CARRIES, not the ones that survived a trace. A boxed tooth whose outline did not
  // trace is still a tooth this case has to account for, and a slot with no box is still a slot the case proposed; both are
  // named beside the count rather than dropped out of it. Refusals are listed next to the number, never subtracted from it.
  const fdi = uniqSorted(detected);
  const extras = uniqSorted(d.teeth.filter((t) => t.extra).map((t) => t.fdi));
  // Detected but not measured means a BOX exists and no contour does - `real` is the only marker of a contour, and a traced
  // row is not one (autoDesign pushes a row for every box). Membership of `rows` cannot decide this: every boxed tooth has a
  // row, so testing rows excluded exactly the teeth this list is for.
  const contourOf = new Map(d.teeth.map((t) => [t.fdi, !!t.real]));
  const boxedOf = new Map(d.teeth.map((t) => [t.fdi, t.boxed === true]));
  const detectedNotMeasured = uniqSorted(detected.filter((x) => boxedOf.get(x) === true && contourOf.get(x) !== true && !unresolvedSet.has(x)));
  const duplicates = uniqSorted([...twice(detected), ...twice(traced.map((t) => t.fdi))]);
  const orphanRows = rows.filter((x) => !toothSet.has(x));

  const parts: string[] = [];
  if (duplicates.length) parts.push(`a tooth is listed twice (${duplicates.join(", ")})`);
  if (orphanRows.length) parts.push(`${orphanRows.length === 1 ? "one outline has" : `${orphanRows.length} outlines have`} no tooth behind ${orphanRows.length === 1 ? "it" : "them"} (${orphanRows.join(", ")})`);

  return {
    total: fdi.length,
    fdi,
    extras,
    duplicates,
    detectedNotMeasured,
    unresolved,
    orphanRows,
    disagree: parts.length > 0,
    reason: parts.length
      ? `This case does not agree on its own tooth count: ${parts.join("; ")}. Nothing is measured or named until the count agrees`
      : "",
  };
}

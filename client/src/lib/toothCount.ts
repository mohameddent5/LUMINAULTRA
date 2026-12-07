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
  /** an accountable tooth with no traced row: the design draws a tooth it cannot measure */
  missingOutline: number[];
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

export function countTeeth(d: { teeth: { fdi: number; extra?: boolean }[]; traced?: { fdi: number }[] }): ToothCount {
  const traced = d.traced ?? [];
  const accountable = d.teeth.filter((t) => !t.extra).map((t) => t.fdi);
  const fdi = uniqSorted(accountable);
  const extras = uniqSorted(d.teeth.filter((t) => t.extra).map((t) => t.fdi));
  const rows = uniqSorted(traced.map((t) => t.fdi));
  const duplicates = uniqSorted([...twice(accountable), ...twice(traced.map((t) => t.fdi))]);
  const rowSet = new Set(rows);
  const toothSet = new Set(fdi);
  const missingOutline = fdi.filter((x) => !rowSet.has(x));
  const orphanRows = rows.filter((x) => !toothSet.has(x));

  const parts: string[] = [];
  if (duplicates.length) parts.push(`a tooth is listed twice (${duplicates.join(", ")})`);
  if (missingOutline.length) parts.push(`${missingOutline.length === 1 ? "one tooth has" : `${missingOutline.length} teeth have`} no outline (${missingOutline.join(", ")})`);
  if (orphanRows.length) parts.push(`${orphanRows.length === 1 ? "one outline has" : `${orphanRows.length} outlines have`} no tooth behind ${orphanRows.length === 1 ? "it" : "them"} (${orphanRows.join(", ")})`);

  return {
    total: fdi.length,
    fdi,
    extras,
    duplicates,
    missingOutline,
    orphanRows,
    disagree: parts.length > 0,
    reason: parts.length
      ? `This case does not agree on its own tooth count: ${parts.join("; ")}. Nothing is measured or named until the count agrees.`
      : "",
  };
}

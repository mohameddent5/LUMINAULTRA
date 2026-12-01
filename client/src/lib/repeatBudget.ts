/**
 * Repeatability budget per metric (B4 / M12.5 workaround).
 *
 * "Same numbers on any phone, light and pose" cannot be met from one 2D photo, so instead each metric gets a
 * measured budget: how much it moved when the SAME photo was re-read under four small photometric changes
 * (dark, bright, blur, noise) on the 18 dev photos (M12 harness, v48full, docs/eval-log.md). The numbers below are
 * aggregates of that run, nothing else. It bounds photometric repeatability only. It says nothing about other
 * phones, head pose, or correctness, and it was not run on the locked set.
 *
 * Targets are our reading of the spec (angles +/-1.5 deg, so a range of 3.0 deg across re-reads; tooth count must
 * not move at all). Abstain rule: when the live re-read check on the user's own photo exceeds the target, the metric
 * is shown as "not repeatable on this photo, check by eye" instead of as a plain number.
 */
export type BudgetId = "count" | "cant" | "midline" | "gum";
export interface Budget {
  id: BudgetId;
  label: string;
  unit: string;
  /** largest re-read range that still counts as repeatable */
  target: number;
  /** dev photos with a usable read of this metric */
  n: number;
  /** of those, photos whose re-read range stayed within the target */
  withinTarget: number;
  median: number | null;
  worst: number | null;
  note: string;
}
export const REPEAT_BUDGET: Budget[] = [
  { id: "count", label: "Upper tooth count", unit: "teeth", target: 0, n: 18, withinTarget: 8, median: 1, worst: 5, note: "The count moved on 10 of 18 photos under small brightness, blur or noise changes." },
  { id: "cant", label: "Incisal plane cant", unit: "deg", target: 3, n: 18, withinTarget: 11, median: 0.97, worst: 7.13, note: "Range across the 5 reads; 3.0 deg means +/-1.5 deg. Met on 11 of 18 photos." },
  { id: "midline", label: "Dental midline offset", unit: "px", target: 0, n: 1, withinTarget: 0, median: null, worst: 134.29, note: "Only 1 dev photo has a face and a trusted row, so no budget can be stated. Treat as unverified." },
  { id: "gum", label: "Gum show", unit: "% of a central width", target: 0, n: 2, withinTarget: 0, median: null, worst: 199.17, note: "Only 2 dev photos have a face in frame; one moved 44 and one 199 points. No budget can be stated. Treat as unverified." },
];

export function budgetOf(id: BudgetId): Budget { return REPEAT_BUDGET.find((b) => b.id === id)!; }

export type SpreadVerdict = { ok: boolean; text: string };
/** Verdict for one photo's own re-read range of a metric against its budget target. */
export function spreadVerdict(id: BudgetId, range: number | null): SpreadVerdict {
  const b = budgetOf(id);
  if (range === null || !Number.isFinite(range)) return { ok: false, text: `${b.label}: not enough re-reads to judge.` };
  const r = Math.round(range * 100) / 100;
  if (range <= b.target) return { ok: true, text: `${b.label}: repeatable on this photo (range ${r} ${b.unit} across re-reads, target ${b.target}). This is agreement between re-reads, not accuracy.` };
  return { ok: false, text: `${b.label}: not repeatable on this photo (range ${r} ${b.unit} across re-reads, target ${b.target}). Check by eye before relying on it.` };
}

/** One line per metric for the printed or on-screen budget table. */
export function budgetLines(): string[] {
  return REPEAT_BUDGET.map((b) => b.n >= 5
    ? `${b.label}: within target (${b.target} ${b.unit}) on ${b.withinTarget} of ${b.n} dev photos, median range ${b.median}, worst ${b.worst}. ${b.note}`
    : `${b.label}: no budget (only ${b.n} dev photo${b.n === 1 ? "" : "s"}). ${b.note}`);
}

export function rangeOf(vals: (number | null)[]): number | null {
  const v = vals.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length >= 2 ? Math.max(...v) - Math.min(...v) : null;
}

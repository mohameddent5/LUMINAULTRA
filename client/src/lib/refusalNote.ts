/**
 * Which perf lines may reach the no-design note the operator reads.
 *
 * The note used to filter the perf log with a keyword regex (refused|reading ended|region|rejected|exception). A keyword
 * filter over a log is how a diagnostic gets back onto a clinical surface later: any new line that happens to contain one
 * of the words passes, and nobody has to notice. This is an allowlist of the phrases the refusal path actually emits, and
 * test:refusalnote feeds it the box-fate line and both row-provenance lines and requires that none of them passes.
 */
const REFUSAL_PHRASES = ["pass refused", "refused,", "reading ended", "rejected", "exception"] as const;

/** The perf lines that say why a reading produced no design. Everything else stays out of the note. */
export function refusalNoteLines(perf: readonly string[]): string[] {
  return perf.filter((x) => REFUSAL_PHRASES.some((p) => x.includes(p)));
}

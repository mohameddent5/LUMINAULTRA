/**
 * THE GRADE LINE, ASSEMBLED IN ONE PLACE SO A TEST CAN SEE IT.
 *
 * It used to be built inline in studio.tsx, where no test could reach it: reverting its refusal test to "everything that is not
 * not_detected" passed every suite. The rule it encodes is short and it has been wrong twice, so it lives here with the other
 * wording functions and the component calls it.
 *
 * The rule:
 *   - a REFUSED tooth is one whose contour was found and did not pass the identity check. It is named as not verified.
 *   - a tooth whose boundary was never identified is NOT a refused tooth. It is named beside the count, once, in the count
 *     line, because nothing was verified there and no verification failed.
 *   - a slot with no box is never named as not verified: nothing was there to verify.
 *   - a case whose own lists disagree about its teeth prints the disagreement and no teeth at all.
 */
import { countLine, gradeCapReason, type UiLang } from "./withholdText";
import type { ResolvedValues } from "./resolvedValues";
import type { ToothCount } from "./toothCount";

export type GradeLine = {
  /** teeth whose contour was found and refused: named as not verified */
  refused: number[];
  /** teeth the resolver reports as "not detected": empty for a slot with no box, which is its own state */
  notFound: number[];
  /** the sentences, in order; the caller joins them with "; " exactly as the page has always printed them */
  lines: string[];
  /** the two lists as one, sorted, which is what the archive stores */
  refusedOrNotFound: number[];
};

const codeOf = (identity: unknown): string | null => {
  const id = identity as { withheld?: string } | undefined;
  return id && typeof id === "object" && "withheld" in id ? (id.withheld as string) : null;
};

export function gradeLine(input: { count: Pick<ToothCount, "total" | "detectedNotMeasured" | "disagree" | "reason">; rv: ResolvedValues; lang?: UiLang }): GradeLine {
  const lang = input.lang ?? "en";
  const refused = input.rv.teeth.filter((t) => codeOf(t.identity) === "unverified").map((t) => t.fdi);
  const notFound = input.rv.teeth.filter((t) => codeOf(t.identity) === "not_detected").map((t) => t.fdi);
  const lines: string[] = [];
  // A detected tooth with no traced contour is named on the page, not only in the export: a dentist has to see that a tooth
  // exists which no row can use.
  if (input.count.detectedNotMeasured.length) lines.push(countLine(input.count.detectedNotMeasured, lang));
  if (input.count.disagree) lines.push(input.count.reason);
  else {
    if (refused.length || notFound.length) lines.push(gradeCapReason(refused, notFound, input.count.total, lang));
    if (input.rv.widthColumnWithheld) lines.push("no width reference");
  }
  return { refused, notFound, lines, refusedOrNotFound: Array.from(new Set([...refused, ...notFound])).sort((a, b) => a - b) };
}

/**
 * THE CAPTURE VERDICT THE CAPTURE CHECK CANNOT MAKE.
 *
 * captureQuality.ts tests sharpness, exposure, resolution and mouth framing. It has no gum term, and it cannot have one: it
 * runs before the outlines exist, on the photo, the mouth points and a tooth count. So a frame where the upper lip covers
 * every gum margin passes all four of its checks while the report that follows can print no crown height at all. This module
 * is the second half of that verdict, made where the outlines already exist and handed back, so the dentist hears it while
 * they are still in the chair rather than in a report hours later.
 *
 * Two states, because they are two different sentences to a dentist:
 *   "failed a check it makes"          the four terms in captureQuality
 *   "cannot check what the report needs"   this: no margin placed, so no crown height exists
 * A verdict that cannot see the margin information says so. It never reports a pass it did not earn: the same rule as
 * everywhere else in this product, applied to the check that guards every number downstream.
 */
import type { AutoDesign } from "./autoDesign";

export type MarginVerdict =
  | { state: "checked"; teethWithoutMargin: number[]; sentence: string; actionOnly: string }
  | { state: "unavailable"; sentence: string; actionOnly: string };

const list = (fdis: number[]) => (fdis.length <= 1 ? String(fdis[0] ?? "") : `${fdis.slice(0, -1).join(", ")} and ${fdis[fdis.length - 1]}`);

export function marginVerdict(d: AutoDesign | null | undefined): MarginVerdict {
  // No design means no outlines means no margin information. That is "cannot check", never a pass.
  if (!d || !d.traced.length)
    {
      const s =
        "Gum margin: not checked, because the tooth outlines were not available when this verdict ran. No crown height can be measured until they are: retake with the lip held clear of the gum.";
      return { state: "unavailable", sentence: s, actionOnly: s };
    }
  const without = d.traced.filter((t) => t.heightNotPlaced).map((t) => t.fdi).sort((a, b) => a - b);
  // A traced tooth with neither a height nor a withheld-height reason was never attempted. It is named rather than left out
  // of the denominator, because a count that quietly excludes the tooth that failed is the same fault as a share whose
  // denominator drops a tooth.
  const attempted = new Set(d.traced.filter((t) => t.hMm != null || t.heightWithheld).map((t) => t.fdi));
  const notAttempted = d.traced.filter((t) => !t.heightNotPlaced && !attempted.has(t.fdi)).map((t) => t.fdi).sort((a, b) => a - b);
  if (!without.length) {
    const s = `Gum margin: found at the neck of every traced tooth (${d.traced.length} of ${d.traced.length}), so a crown height can be measured on each.`;
    return { state: "checked", teethWithoutMargin: [], sentence: s, actionOnly: s };
  }
  const all = without.length === d.traced.length;
  return {
    state: "checked",
    teethWithoutMargin: without,
    // The symptom, not a cause. This verdict knows the flag is unset; it does not know whether the lip covered the gum, whether
    // the gum was in frame but ambiguous, or whether the design stage declined for its own reason. Naming a cause it did not
    // check is the defect this product keeps removing, and a wrong cause sends the dentist to fix the wrong thing.
    //
    // AND NO HAND PLACEMENT IS OFFERED. This sentence used to end "or place the margin by hand along each neck", which was a
    // capability claim the app cannot keep: the rule in gumMargin.ts is imported by no app code, and a crown height reads the
    // enamel run's own top (design-page.tsx:552, detectEdges.ts:1674), so nothing a dentist drags becomes a height. The
    // absent control is our gap, not the dentist's instruction, so the sentence drops it rather than explaining it.
    sentence:
      `Gum margin: not placed on ${list(without)} (${without.length} of ${d.traced.length} traced teeth), so no crown height can be measured ${all ? "on any of them" : "there"}.` +
      (notAttempted.length ? ` No crown-height attempt was recorded for ${list(notAttempted)}, so they are named here rather than left out of the count.` : "") +
      " The gum margin was not visible in this photograph. Retake with the lip held clear of the gum.",
    // THE ACTION FORM drops the tooth names and nothing else. The design screen prints a note above this verdict that already
    // lists those teeth, so it uses this form and the printed page uses the full one. One function composes both, so the
    // sentence cannot drift between the screen and the page.
    actionOnly:
      `Gum margin: not placed on ${without.length} of ${d.traced.length} traced teeth, so no crown height can be measured ${all ? "on any of them" : "there"}.` +
      (notAttempted.length ? ` No crown-height attempt was recorded for ${list(notAttempted)}.` : "") +
      " The gum margin was not visible in this photograph. Retake with the lip held clear of the gum.",
  };
}

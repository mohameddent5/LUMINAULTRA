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
  | { state: "checked"; teethWithoutMargin: number[]; sentence: string }
  | { state: "unavailable"; sentence: string };

const list = (fdis: number[]) => (fdis.length <= 1 ? String(fdis[0] ?? "") : `${fdis.slice(0, -1).join(", ")} and ${fdis[fdis.length - 1]}`);

export function marginVerdict(d: AutoDesign | null | undefined): MarginVerdict {
  // No design means no outlines means no margin information. That is "cannot check", never a pass.
  if (!d || !d.traced.length)
    return {
      state: "unavailable",
      sentence:
        "Gum margin: not checked, because the tooth outlines were not available when this verdict ran. No crown height can be measured until they are: retake with the lip held clear of the gum.",
    };
  const without = d.traced.filter((t) => t.heightNotPlaced).map((t) => t.fdi).sort((a, b) => a - b);
  if (!without.length)
    return {
      state: "checked",
      teethWithoutMargin: [],
      sentence: `Gum margin: found at the neck of every traced tooth (${d.traced.length} of ${d.traced.length}), so a crown height can be measured on each.`,
    };
  const all = without.length === d.traced.length;
  return {
    state: "checked",
    teethWithoutMargin: without,
    sentence:
      `Gum margin: not placed on ${list(without)} (${without.length} of ${d.traced.length} traced teeth), so no crown height can be measured ${all ? "on any of them" : "there"}. ` +
      (d.gumShown ? "" : "The upper lip covers the gum line in this photograph. ") +
      "Retake with the lip held clear of the gum, or place the margin by hand along each neck.",
  };
}

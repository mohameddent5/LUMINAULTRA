/**
 * dsdSummary.ts — fixes the confusion at the source.
 *
 * The engine's footers are honest but written for auditors: three different words for
 * "I didn't draw this" (not proposed / insufficient evidence / not measured), two pixel
 * spaces, and no statement of what to DO about any of it.
 *
 * This module collapses all of that into what a clinician needs on one screen:
 *   DRAWN       what the line is and how sure we are
 *   WITHHELD    what was not drawn, in one plain reason each
 *   TO UNLOCK   the specific capture that would remove each withholding
 *   YOUR CALL   the one question only the clinician can answer
 *
 * Every withholding maps to a capture request. If nothing can unlock it, it says so.
 * Keep the full audit footer (dsdRender) for the record; show this to the person.
 */
import type { DsdProposal, ToothId } from "./dsdRules";

export interface CaptureState {
  faceInFrame: boolean;       // full face visible => eye line, midline and yaw are measurable
  multiView: boolean;         // a head-turn clip was fused (dsd3D)
  mouthOpenFrame: boolean;    // at least one frame shows the upper incisal edges unobstructed
  measuredScale: boolean;     // card or calibrated reference present
}

export interface PlainSummary {
  headline: string;
  drawn: string[];
  withheld: { teeth: ToothId[]; why: string }[];
  toUnlock: string[];
  yourCall: string;
}

const list = (a: string[]) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

export function plainSummary(p: DsdProposal, cap: CaptureState): PlainSummary {
  const drawn: string[] = [];
  const proposed = p.teeth.filter(t => t.status === "PROPOSED");
  const centrals = proposed.filter(t => t.tooth === "t11" || t.tooth === "t21");
  if (centrals.length === 2) {
    const wl = centrals.map(c => c.resultingWL!.toFixed(2)).join(" and ");
    drawn.push(`Both central edges on one level line. Resulting width/length ${wl} against a declared target of ${p.targets.centralWL.toFixed(2)}.`);
  }
  const others = proposed.filter(t => !centrals.includes(t));
  if (others.length) drawn.push(`Edge position only for ${list(others.map(o => o.tooth))}.`);

  // group withheld teeth by the plain reason, not by the engine's wording
  const groups = new Map<string, ToothId[]>();
  for (const t of p.teeth.filter(t => t.status !== "PROPOSED")) {
    const why =
      t.status === "NOT_PROPOSED" || /yaw|foreshort/i.test(t.reason)
        ? "seen at an angle in this photo, so its width reads too small"
        : /not visible|not measure/i.test(t.reason)
        ? "could not be found in this photo"
        : "not enough evidence in this photo";
    groups.set(why, [...(groups.get(why) ?? []), t.tooth]);
  }
  const withheld = [...groups].map(([why, teeth]) => ({ teeth, why }));

  const toUnlock: string[] = [];
  if (!cap.faceInFrame)
    toUnlock.push("Add one full-face photo (eyes to chin, same session). This gives the eye line, the facial midline and head turn, which this tooth close-up cannot.");
  if (!cap.multiView)
    toUnlock.push("Film 5-10 seconds: smile, then 'ahh', then turn the head slowly left and right, from 50 cm or more. This fixes the width of the side teeth.");
  if (!cap.mouthOpenFrame)
    toUnlock.push("Make sure part of that clip shows the upper edges with the mouth slightly open. The lower teeth hide them in a smile, which is why the length change is not measurable.");
  if (!cap.measuredScale)
    toUnlock.push("Hold a bank card flat against the front teeth for one frame. Without it every millimetre figure rests on an assumed 8.5 mm central.");

  const lines = p.teeth.filter(t => t.status !== "PROPOSED").length;
  const headline = proposed.length
    ? `Drew ${proposed.length} of ${p.teeth.length} teeth; withheld ${lines}. ${toUnlock.length ? `${toUnlock.length} capture${toUnlock.length > 1 ? "s" : ""} would unlock the rest.` : "Nothing further can be added from this input."}`
    : "Nothing could be drawn from this input.";

  return {
    headline, drawn, withheld, toUnlock,
    yourCall: "Is the cyan line where you would put the edge? Yes, no, or where instead. This is the one question the software cannot answer.",
  };
}

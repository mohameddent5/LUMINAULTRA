/**
 * M7: per-FDI-slot inventory of the upper arch from one frontal photo.
 *
 * What a photo can honestly say about a slot is limited, so the states are:
 * - "present": a detected tooth maps to the slot and its outline is solid;
 * - "indistinct": a detected tooth maps to the slot but its outline is ragged
 *   or merged (own solidity cut-off, not validated), so the slot is occupied
 *   but the outline should not be measured;
 * - "not-visible": nothing maps to the slot. This is NOT "missing": a tooth
 *   covered by the lip, hidden behind a neighbour, or out of frame looks the
 *   same as an absent one in a frontal photo, and the wording says so;
 * - "unknown": the midline pair could not be placed, so slots cannot be assigned.
 *
 * Implant, pontic and restored states exist in the type for the record, but a
 * frontal photo never assigns them; they can only come from clinical entry,
 * which the app does not have yet. That is stated wherever the inventory shows.
 *
 * Morphology proxy: a present tooth's apparent width relative to its side's
 * central is compared with the photo-measured norms already used by the design
 * (lateral about 0.70, canine about 0.525 of the central; PMC4589712 /
 * PMC6797460, cited in autoDesign.ts). A tooth far outside the expected band
 * gets a "possible substitution or merged outline, unconfirmed" note. This is
 * a labeled proxy, not a classification.
 */
import type { ScreenTooth } from "./screening";
import { identifyAnterior, type IdentityStatus, type ToothPosition } from "./toothIdentity";

export type SlotState = "present" | "indistinct" | "not-visible" | "unknown";

export interface SlotInfo {
  /** FDI number: 11..13 (patient's upper right) or 21..23 (upper left). */
  fdi: number;
  /** slot from the midline: 1 central, 2 lateral, 3 canine */
  slot: number;
  side: "UR" | "UL";
  state: SlotState;
  /** outline solidity of the mapped tooth, when the photo provides it */
  solidity?: number;
  /** apparent width relative to the same side's central, when both are present */
  relWidth?: number;
  note?: string;
}

export interface FdiInventory {
  slots: SlotInfo[];
  identityStatus: IdentityStatus;
  identityReason: string;
  positions: { position: ToothPosition; state: SlotState; solidity?: number }[];
  /** slots 1..3 on both sides with a mapped tooth (present or indistinct) */
  anteriorPresent: number;
  /** both centrals clearly present: the midline-referencing metrics can run */
  centralsPresent: boolean;
  /** at least 4 anterior slots occupied: slot-based measurements may run */
  sufficient: boolean;
  /** midline x in region coordinates used for the split */
  midX: number | null;
  summary: string;
  notes: string[];
}

/** Own engineering cut-off, not validated: below this solidity the outline is ragged or merged. */
export const INDISTINCT_SOLIDITY = 0.85;
/** Own bands around the photo-measured norms (lateral ~0.70, canine ~0.525 of the central). */
export const SLOT_RELWIDTH_BANDS: Record<number, [number, number]> = {
  1: [0.75, 1.33], // the two centrals should be within a third of each other
  2: [0.5, 0.95], // lateral ~0.70 of the central
  3: [0.35, 0.75], // canine ~0.525 of the central in apparent frontal width
};

const SLOT_NAMES = ["central", "lateral", "canine"];

interface ToothWithSolidity extends ScreenTooth {
  solidity?: number;
}

/**
 * Assign the visible upper teeth to FDI slots. The two teeth straddling the
 * reference x (facial midline when a face was found, else the region centre)
 * are taken as the centrals; slots count outward from them. If no adjacent
 * pair straddles the reference, every slot is unknown.
 */
export function buildInventory(teeth: ToothWithSolidity[], refX: number): FdiInventory {
  void refX; // Kept for call compatibility. Identity comes from width morphology, not a distance guess.
  const raw = teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  const identity = identifyAnterior(raw);
  const slots: SlotInfo[] = [];
  for (const side of ["UR", "UL"] as const) for (let slot = 1; slot <= 3; slot++) slots.push({fdi:(side === "UR"?10:20)+slot,slot,side,state:"unknown"});
  const positions = identity.selected.map(({tooth,position})=>({position,state:tooth.solidity===undefined||tooth.solidity===null||tooth.solidity>=INDISTINCT_SOLIDITY?"present" as const:"indistinct" as const,...(typeof tooth.solidity==="number"?{solidity:tooth.solidity}:{})}));
  const base: FdiInventory = {slots,identityStatus:identity.status,identityReason:identity.reason,positions,anteriorPresent:0,centralsPresent:false,sufficient:false,midX:null,summary:"",notes:[]};
  if(identity.status!=="established") {
    base.summary=identity.status==="failed"?`Identity failed: ${identity.reason}. Per-tooth rows are withheld.`:`Identity unconfirmed: ${identity.reason}. Teeth are shown by position only; FDI numbers are withheld.`;
    base.notes.push(identity.reason);
    return base;
  }
  identity.selected.forEach(({tooth,fdi})=>{if(fdi===null)return;const s=slots.find(q=>q.fdi===fdi)!;if(typeof tooth.solidity==="number")s.solidity=tooth.solidity;s.state=typeof tooth.solidity!=="number"||tooth.solidity>=INDISTINCT_SOLIDITY?"present":"indistinct";});
  base.midX=(identity.centralPair![0].bx+identity.centralPair![0].bw+identity.centralPair![1].bx)/2;
  for(const item of identity.selected){const fdi=item.fdi!,slot=fdi%10,central=identity.selected.find(q=>q.fdi===(fdi<20?11:21))!.tooth,info=slots.find(q=>q.fdi===fdi)!;const rel=item.tooth.bw/central.bw;info.relWidth=rel;const band=SLOT_RELWIDTH_BANDS[slot];if(rel<band[0]||rel>band[1]){info.note=`${SLOT_NAMES[slot-1]} slot ${fdi}: apparent width ${Math.round(rel*100)}% of the central is outside the photo-measured norm band; possible substitution, shift, or a merged outline — unconfirmed.`;base.notes.push(info.note);}}
  base.anteriorPresent=6;base.centralsPresent=true;base.sufficient=true;
  const fmt=(lo:number,hi:number)=>identity.selected.filter(q=>q.fdi!>=lo&&q.fdi!<=hi).map(q=>`${q.fdi}${typeof q.tooth.solidity==="number"&&q.tooth.solidity<INDISTINCT_SOLIDITY?" (unclear outline)":""}`).join(", ");
  base.summary=`UR: ${fmt(11,13)}; UL: ${fmt(21,23)}. Identity established by the six-tooth width signature; posterior detections are excluded.`;
  return base;
}

/** Human-readable one-liner for the report. */
export function inventoryFinding(inv: FdiInventory): { value: string; level: "ok" | "note"; note: string } {
  const parts = [inv.summary, "Only upper anterior teeth FDI 13 to 23 are in scope. Implant, pontic and restored states are never guessed from a photo; they can only come from clinical entry."];
  if (inv.notes.length) parts.push(inv.notes.join(" "));
  return {
    value: inv.summary.split(".")[0] + ".",
    level: inv.sufficient && inv.notes.length === 0 ? "ok" : "note",
    note: parts.join(" "),
  };
}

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

export type SlotState = "present" | "indistinct" | "not-visible" | "unknown";

export interface SlotInfo {
  /** FDI number: 11..17 (patient's upper right) or 21..27 (upper left). */
  fdi: number;
  /** slot from the midline: 1 central, 2 lateral, 3 canine, 4..7 premolars/molars */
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
/**
 * Apparent frontal width of a slot as a share of the central, from photographs.
 *
 * The basis is FRONTAL-PHOTOGRAPH APPARENT WIDTH, not true mesiodistal width.
 * True width has the canine 0.9-1.0 mm wider than the lateral, but in a frontal
 * photograph the relation inverts because a canine is rotated in the arch and
 * only its mesial half faces the camera: lateral/central 0.616 and
 * canine/lateral 0.832 (Perez 2019, photographs of casts), i.e. a canine about
 * 0.51 of the central. Bands built on true-width ratios judge apparent widths
 * against the wrong population and refuse normal mouths.
 *
 * The tolerance around each published mean is an engineering cut-off, not a
 * paper threshold, and a span outside its band is FLAGGED, never reclassified.
 */
export const SLOT_RELWIDTH_BANDS: Record<number, [number, number]> = {
  1: [0.75, 1.33], // the two centrals should be within a third of each other
  2: [0.5, 0.74], // apparent frontal 0.616 of the central (Perez 2019)
  3: [0.39, 0.63], // apparent frontal ~0.51 of the central (Perez 2019)
};

const SLOT_NAMES = ["central", "lateral", "canine", "first premolar", "second premolar", "first molar", "second molar"];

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
  const up = teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  const slots: SlotInfo[] = [];
  for (const side of ["UR", "UL"] as const) {
    for (let slot = 1; slot <= 7; slot += 1) {
      slots.push({ fdi: (side === "UR" ? 10 : 20) + slot, slot, side, state: "unknown" });
    }
  }
  const notes: string[] = [];
  const base: FdiInventory = { slots, anteriorPresent: 0, centralsPresent: false, sufficient: false, midX: null, summary: "", notes };

  if (up.length < 2) {
    base.summary = "Fewer than two upper teeth found; no slot assignment.";
    return base;
  }
  // central pair: the adjacent pair whose two centres straddle the reference x
  let best = -1;
  for (let i = 0; i < up.length - 1; i += 1) {
    if (up[i].cx <= refX && up[i + 1].cx > refX) {
      best = i;
      break;
    }
  }
  if (best < 0) {
    // fall back to the pair nearest the reference, but say the assignment is tentative
    let dmin = Infinity;
    for (let i = 0; i < up.length - 1; i += 1) {
      const mid = (up[i].bx + up[i].bw + up[i + 1].bx) / 2;
      const d = Math.abs(mid - refX);
      if (d < dmin) { dmin = d; best = i; }
    }
    if (dmin > (up[best].bw + up[best + 1].bw)) {
      base.summary = "No tooth pair straddles the midline; slots not assigned.";
      return base;
    }
    notes.push("The central pair does not straddle the midline, so the slot assignment is tentative.");
  }

  const midX = (up[best].bx + up[best].bw + up[best + 1].bx) / 2;
  base.midX = midX;
  const place = (tooth: ToothWithSolidity, side: "UR" | "UL", slot: number) => {
    if (slot < 1 || slot > 7) return;
    const info = slots.find((s) => s.side === side && s.slot === slot)!;
    const solid = tooth.solidity;
    info.solidity = solid;
    info.state = solid === undefined ? "present" : solid >= INDISTINCT_SOLIDITY ? "present" : "indistinct";
  };
  place(up[best], "UR", 1);
  place(up[best + 1], "UL", 1);
  for (let i = best - 1, slot = 2; i >= 0 && slot <= 7; i -= 1, slot += 1) place(up[i], "UR", slot);
  for (let i = best + 2, slot = 2; i < up.length && slot <= 7; i += 1, slot += 1) place(up[i], "UL", slot);

  // slots past the last detected tooth on each side are not visible; that is not "missing"
  for (const s of slots) if (s.state === "unknown") s.state = "not-visible";

  // morphology proxy: apparent width vs the same side's central
  for (const side of ["UR", "UL"] as const) {
    const cen = up[side === "UR" ? best : best + 1];
    if (!cen || !cen.bw) continue;
    for (let slot = 1; slot <= 3; slot += 1) {
      const info = slots.find((s) => s.side === side && s.slot === slot)!;
      if (info.state !== "present" && info.state !== "indistinct") continue;
      const tooth = side === "UR" ? up[best - (slot - 1)] : up[best + slot];
      if (!tooth) continue;
      const rel = tooth.bw / cen.bw;
      info.relWidth = rel;
      const band = SLOT_RELWIDTH_BANDS[slot];
      if (rel < band[0] || rel > band[1]) {
        info.note = `${SLOT_NAMES[slot - 1]} slot ${info.fdi}: apparent width ${Math.round(rel * 100)}% of the central is outside the photo-measured norm band; possible substitution, shift, or a merged outline — unconfirmed.`;
        notes.push(info.note);
      }
    }
  }

  const occupied = (s: SlotInfo) => s.state === "present" || s.state === "indistinct";
  base.anteriorPresent = slots.filter((s) => s.slot <= 3 && occupied(s)).length;
  base.centralsPresent = occupied(slots.find((s) => s.fdi === 11)!) && occupied(slots.find((s) => s.fdi === 21)!);
  base.sufficient = base.anteriorPresent >= 4;

  const fmt = (side: "UR" | "UL") =>
    slots
      .filter((s) => s.side === side)
      .map((s) => (occupied(s) ? `${s.fdi}${s.state === "indistinct" ? " (unclear outline)" : ""}` : null))
      .filter(Boolean)
      .join(", ");
  const ur = fmt("UR"), ul = fmt("UL");
  base.summary = `UR: ${ur || "none seen"}; UL: ${ul || "none seen"}. Slots not listed are not visible in this photo — that is not proof of absence.`;
  if (!base.sufficient) notes.unshift(`INSUFFICIENT: only ${base.anteriorPresent} of the 6 anterior slots are occupied in this photo; slot-based measurements are withheld.`);
  return base;
}

/** Human-readable one-liner for the report. */
export function inventoryFinding(inv: FdiInventory): { value: string; level: "ok" | "note"; note: string } {
  const parts = [inv.summary, "Implant, pontic and restored states are never guessed from a photo; they can only come from clinical entry."];
  if (inv.notes.length) parts.push(inv.notes.join(" "));
  // A SLOT-VISIBILITY STATEMENT, NOT A COUNT. The six teeth this case measures are slots 1 to 3 on each side; a premolar or
  // molar the photo also shows is named as outside that count instead of being added to a number. This row knows what is
  // visible in the photo and nothing about how many teeth the case is accountable for, so it is not driven by the count
  // object and it prints no bare number beside the slots.
  const outside = inv.slots.filter((s) => s.slot >= 4 && (s.state === "present" || s.state === "indistinct")).map((s) => s.fdi).sort((a, b) => a - b);
  const head = inv.summary.split(".")[0] + ".";
  return {
    value: outside.length ? `${head} ${outside.join(" and ")} ${outside.length === 1 ? "is a slot" : "are slots"} outside the six-tooth count this case measures; no count is printed on this row.` : head,
    level: inv.sufficient && inv.notes.length === 0 ? "ok" : "note",
    note: parts.join(" "),
  };
}

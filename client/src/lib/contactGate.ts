// The three gates a contact row has to pass before anything prints. Written down before it is wired, because the first gate's
// rule is not measured yet and a gate that cannot fire looks exactly like a gate that passes.
//
// Order, all three required (docs/contact-gates.md):
//  1. is this a boundary between two teeth at all (a tooth-to-tooth contact), or an edge against gum, a step to a darker
//     neighbour, or a faint seam with no embrasure?  -> the caller answers this; `unknown` refuses.
//  2. do the boundary's two walls agree on the row?  They read the same column and are measured twice for free; the sample's
//     11|21 walls disagreed by 57 rows and nothing compared them.
//  3. is there exactly one unambiguous dark region (one embrasure) on that column?
//
// A refusal prints nothing and says why in words a dentist reads. No number here is tuned to make a frame pass: the row
// tolerance sits in the empty gap the two measured frames leave between the agreeing pair (0 rows) and the closest
// disagreeing pair (13 rows), so any value in 1..12 behaves identically on the evidence.

export type BoundaryRead = "tooth_to_tooth" | "not_a_contact" | "unknown";

export type WallRead = {
  fdi: number;
  /** the row this wall reports on the shared column, in working pixels, or null when it reports none */
  row: number | null;
  /** the wall's own single-embrasure test: true when its dark region is not one region */
  ambiguous: boolean;
};

export type ContactGateInput = {
  a: WallRead;
  b: WallRead;
  /** gate 1: what the two crowns either side of this column are */
  boundary: BoundaryRead;
};

export type GateCode =
  | "not_a_contact"
  | "boundary_unknown"
  | "wall_without_row"
  | "walls_disagree"
  | "no_single_embrasure";

export type ContactGateVerdict =
  | { print: true; row: number; walls: [number, number]; agreeBy: number }
  | { print: false; code: GateCode; reason: string };

/** Rows. Working pixels of the frame the walls were detected on. See the note above on why this value. */
export const WALL_ROW_TOLERANCE_PX = 8;

const pair = (a: WallRead, b: WallRead) => [a.fdi, b.fdi].sort((x, y) => x - y).join(" and ");

export function contactGate(i: ContactGateInput): ContactGateVerdict {
  const who = pair(i.a, i.b);
  if (i.boundary === "not_a_contact") {
    return { print: false, code: "not_a_contact", reason: `${who} do not meet at a contact here, so there is no contact row to place` };
  }
  if (i.boundary === "unknown") {
    return { print: false, code: "boundary_unknown", reason: `it could not be established that ${who} meet at a contact here, so no contact row is placed` };
  }
  if (i.a.row === null || i.b.row === null) {
    const which = [i.a.row === null ? i.a.fdi : null, i.b.row === null ? i.b.fdi : null].filter((f) => f !== null).join(" and ");
    return { print: false, code: "wall_without_row", reason: `the wall beside ${which} gives no row, so the contact between ${who} cannot be placed` };
  }
  const d = Math.abs(i.a.row - i.b.row);
  if (d > WALL_ROW_TOLERANCE_PX) {
    return { print: false, code: "walls_disagree", reason: `the two sides of the contact between ${who} disagree by ${d} px, so the contact row is not placed` };
  }
  if (i.a.ambiguous || i.b.ambiguous) {
    return { print: false, code: "no_single_embrasure", reason: `the contact between ${who} has more than one dark region, so its row is ambiguous` };
  }
  return { print: true, row: Math.round((i.a.row + i.b.row) / 2), walls: [i.a.row, i.b.row], agreeBy: d };
}

// Each refusal code must fire: a gate whose branch never runs looks exactly like a gate that passes.
import { contactGate, WALL_ROW_TOLERANCE_PX } from "../client/src/lib/contactGate";
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { if (cond) { pass++; console.log("ok   " + name); } else { fail++; console.log("FAIL " + name + " :: " + JSON.stringify(got)); } };
const w = (fdi: number, row: number | null, ambiguous = false) => ({ fdi, row, ambiguous });

const good = contactGate({ a: w(11, 298), b: w(21, 294), boundary: "tooth_to_tooth" });
ok("two agreeing walls print the mean row", good.print && good.row === 296 && good.agreeBy === 4, good);
ok("the boundary is named by both teeth, in arch order", !contactGate({ a: w(21, 294), b: w(11, 298), boundary: "not_a_contact" }).print && /11 and 21/.test((contactGate({ a: w(21, 294), b: w(11, 298), boundary: "not_a_contact" }) as { reason: string }).reason));

const notContact = contactGate({ a: w(21, 237, true), b: w(22, 278), boundary: "not_a_contact" });
ok("gate 1 refuses before any row is compared", !notContact.print && notContact.code === "not_a_contact", notContact);
const unknown = contactGate({ a: w(11, 298), b: w(21, 241), boundary: "unknown" });
ok("an unmeasured boundary refuses rather than passing on agreement", !unknown.print && unknown.code === "boundary_unknown", unknown);
const noRow = contactGate({ a: w(11, 298), b: w(21, null), boundary: "tooth_to_tooth" });
ok("a wall with no row refuses and names that tooth", !noRow.print && noRow.code === "wall_without_row" && /21/.test(noRow.reason), noRow);

// The sample's 11|21 walls: 298 and 241, 57 rows apart, both unflagged by the embrasure test.
const disagree = contactGate({ a: w(11, 298), b: w(21, 241), boundary: "tooth_to_tooth" });
ok("the two walls of one boundary are compared, and 57 rows apart refuses", !disagree.print && disagree.code === "walls_disagree" && /57 px/.test(disagree.reason), disagree);
ok("the tolerance is the one written down, and it sits between the measured agree and disagree", WALL_ROW_TOLERANCE_PX >= 1 && WALL_ROW_TOLERANCE_PX < 13, WALL_ROW_TOLERANCE_PX);
ok("a disagreement exactly at the tolerance still prints", contactGate({ a: w(11, 300), b: w(21, 300 - WALL_ROW_TOLERANCE_PX), boundary: "tooth_to_tooth" }).print);
ok("one row past the tolerance refuses", !contactGate({ a: w(11, 300), b: w(21, 300 - WALL_ROW_TOLERANCE_PX - 1), boundary: "tooth_to_tooth" }).print);

const amb = contactGate({ a: w(11, 500), b: w(21, 503, true), boundary: "tooth_to_tooth" });
ok("gate 3 refuses when either wall sees more than one dark region", !amb.print && amb.code === "no_single_embrasure" && /11 and 21/.test(amb.reason), amb);

console.log(fail ? `${fail} of ${pass + fail} contact-gate checks FAILED` : `all contact-gate checks passed (${pass})`);
if (fail) process.exit(1);

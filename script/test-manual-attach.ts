/**
 * What the manual-contour attachment does, stated without a canvas. Run with `npm run test:manual-attach`.
 *
 * The rule under test is the one drawClean applies to every design: nearest centroid wins, and only within half the traced
 * outline's width. These checks do not bless the rule. Two of them state the faults it has, so that the identity change that
 * replaces it has a baseline to be compared against: the misattachment between neighbouring teeth, and the silent drop.
 */
import { attachByIdentity, attachManual, renumberAfterAdd } from "../client/src/lib/designDraw";

let f = 0;
const check = (n: string, ok: boolean, extra = "") => {
  if (ok) console.log(`  ok   ${n}`);
  else { f++; console.log(`  FAIL ${n}${extra ? ` -> ${extra}` : ""}`); }
};
const rect = (cx: number, cy: number, w: number, h: number) => [
  { x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 },
];

console.log("\nthe rule as it stands");
{
  const traced = rect(100, 100, 60, 80);
  const near = rect(104, 102, 60, 80);
  const far = rect(400, 400, 60, 80);
  const r1 = attachManual(traced, [near, far]);
  check("the nearest contour wins when it is inside half a tooth width", r1.attached === near && r1.pts === near, String(r1.distance));
  const r2 = attachManual(traced, [far]);
  check("a contour beyond the guard attaches to nothing", r2.attached === null && r2.pts === traced);
  check("...and the distance is still reported, so the drop can be named", r2.distance > 0, String(r2.distance));
  check("no manuals at all leaves the traced outline alone", attachManual(traced, []).pts === traced);
}

console.log("\nthe two faults it has, stated so the identity change can be measured against them");
{
  // Two neighbours 34 px apart with 60 px outlines: each is inside the other's half-width guard, so geometry alone cannot say
  // which tooth a line between them was drawn on. It attaches to whichever is a hair nearer.
  const left = rect(100, 100, 60, 80), right = rect(134, 100, 60, 80);
  const lineBetween = rect(118, 100, 60, 80);
  const toLeft = attachManual(left, [lineBetween]);
  const toRight = attachManual(right, [lineBetween]);
  check("the same line attaches to both neighbours, because the guard cannot tell them apart", toLeft.attached === lineBetween && toRight.attached === lineBetween);
  check("the two distances differ by less than the guard, so neither attachment is evidence", Math.abs(toLeft.distance - toRight.distance) < 0.5 * 60);
  // A line drawn on a tooth the finder missed, well away from any traced outline: no swap, no word.
  const onMissedTooth = rect(600, 300, 50, 70);
  const dropped = attachManual(rect(100, 100, 60, 80), [onMissedTooth]);
  check("a line with no outline near it is dropped, and only attached: null says so", dropped.attached === null && dropped.pts !== onMissedTooth);
}

console.log("\nidentity, which is what replaces the rule above");
{
  const line11 = rect(100, 100, 60, 80), line21 = rect(134, 100, 60, 80);
  const manuals = [{ pts: line11, fdi: 11 }, { pts: line21, fdi: 21 }];
  const a = attachByIdentity(manuals, 11);
  check("the line carrying the tooth's own FDI is the one attached", a.pts === line11 && a.reason === "attached", a.reason);
  check("...and the neighbour's line is not offered, however near it sits", attachByIdentity(manuals, 21).pts === line21);
  const none = attachByIdentity(manuals, 22);
  check("a tooth with no line carrying its FDI attaches nothing, with no geometric fallback", none.pts === null && none.reason === "none");
  const dup = attachByIdentity([{ pts: line11, fdi: 11 }, { pts: rect(102, 101, 60, 80), fdi: 11 }], 11);
  check("two lines claiming one tooth attach nothing and are called ambiguous", dup.pts === null && dup.reason === "ambiguous" && dup.count === 2);
  check("a line with no FDI at all cannot claim a tooth", attachByIdentity([{ pts: line11, fdi: null }], 11).reason === "none");
  const stale = attachByIdentity(manuals, 13, [11, 21, 22]);
  check("a line carrying an FDI the row no longer has is stale, not attached to a missing tooth", stale.pts === null && stale.reason === "stale");
  check("...and the same line is attached while the row still has that tooth", attachByIdentity(manuals, 11, [11, 21]).reason === "attached");
}

console.log("\nrenumbering after a tooth is added, by insert or by split");
{
  // A front row in image order: patient's right 13 12 11 | patient's left 21 22 23.
  const row: (number | null)[] = [13, 12, 11, 21, 22, 23];
  const inserted = renumberAfterAdd(row, 2); // a tooth between 12 and 11
  check("insert between 12 and 11 pushes the teeth outward of it, and only those", inserted.join() === "14,13,11,21,22,23", inserted.join());
  check("...nothing crosses the midline: the left quadrant is untouched", inserted[3] === 21 && inserted[5] === 23);
  const left = renumberAfterAdd(row, 5); // a tooth between 22 and 23, on the left
  check("an insert on the left pushes the left teeth outward instead", left.join() === "13,12,11,21,22,24", left.join());
  const splitAt1 = renumberAfterAdd(row, 1); // the two halves of 13 take 14 and 13
  check("split renumbers by the same rule as an insert at the same place", splitAt1.join() === "14,12,11,21,22,23", splitAt1.join());
  // A line is renumbered by the position it sits in, from the row's own renumbering: it has no value-based path of its own,
  // which is the point. Position 0 held 13 and now holds 14, so a line drawn there carries 14 and has not moved tooth.
  check("a line in the position that became 14 carries 14", inserted[0] === 14);
  check("a line on 11 does not move when the tooth is inserted outward of it", inserted[2] === 11);
  // The outer tooth of the quadrant has nowhere to go: inserting beyond 15 pushes it off the row.
  const edge = renumberAfterAdd([15, 14], 2);
  check("a tooth pushed past the last slot of its quadrant comes back null rather than borrowing a number", edge[0] === null && edge[1] === 15, edge.join());
}

console.log(f === 0 ? "\nmanual attach: all checks passed" : `\nmanual attach: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

/**
 * What the manual-contour attachment does, stated without a canvas. Run with `npm run test:manual-attach`.
 *
 * The rule under test is the one drawClean applies to every design: nearest centroid wins, and only within half the traced
 * outline's width. These checks do not bless the rule. Two of them state the faults it has, so that the identity change that
 * replaces it has a baseline to be compared against: the misattachment between neighbouring teeth, and the silent drop.
 */
import { attachByIdentity, attachManual } from "../client/src/lib/designDraw";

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

console.log(f === 0 ? "\nmanual attach: all checks passed" : `\nmanual attach: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

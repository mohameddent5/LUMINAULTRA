/**
 * The manual-contour attachment, stated without a canvas. Run with `npm run test:manual-attach`.
 *
 * The rule under test is the one drawClean now applies: a line is attached to the tooth whose FDI it carries, and to nothing
 * when that tooth has no line, has two, or is not in the row. The centroid rule it replaced is deleted, and one check here
 * states that it stays deleted.
 */
import * as designDraw from "../client/src/lib/designDraw";
import { attachByIdentity } from "../client/src/lib/designDraw";
import { placeManualLines, unplacedSentence } from "../client/src/lib/manualPlacementText";

let f = 0;
const check = (n: string, ok: boolean, extra = "") => {
  if (ok) console.log(`  ok   ${n}`);
  else { f++; console.log(`  FAIL ${n}${extra ? ` -> ${extra}` : ""}`); }
};
const rect = (cx: number, cy: number, w: number, h: number) => [
  { x: cx - w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy - h / 2 }, { x: cx + w / 2, y: cy + h / 2 }, { x: cx - w / 2, y: cy + h / 2 },
];

console.log("\nthe centroid rule is gone");
{
  // It used to live here. It is deleted rather than kept as a fallback: it attached a line to whichever tooth had the nearer
  // centroid within half a tooth width, which is how a line reached the wrong tooth, and a fallback that exists gets used.
  check("designDraw no longer exports a centroid attachment", !("attachManual" in designDraw));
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

console.log("\nwhat the drawing did with each line he drew");
{
  const one = placeManualLines([11], [11, 21, 22]);
  check("one edited line against a three-tooth row attaches, and the teeth he left alone are not reported", one.attached === 1 && one.unplaced.length === 0, JSON.stringify(one));
  const two = placeManualLines([11, 21], [11, 21, 22]);
  check("two edited lines attach, still nothing to say about the tooth he left alone", two.attached === 2 && two.unplaced.length === 0, JSON.stringify(two));
  const gone = placeManualLines([14], [11, 21]);
  check("a line drawn on a tooth the drawing does not have is named as that tooth", gone.attached === 0 && gone.unplaced.length === 1 && gone.unplaced[0].fdi === 14 && gone.unplaced[0].reason === "not-in-row", JSON.stringify(gone));
  const dup = placeManualLines([21, 21], [11, 21]);
  check("two lines on one tooth attach neither and are recorded once, with both lines", dup.attached === 0 && dup.unplaced.length === 1 && dup.unplaced[0].reason === "shared" && dup.unplaced[0].lines === 2, JSON.stringify(dup));
  const nameless = placeManualLines([11, null], [11, 21]);
  check("a line with no tooth name is recorded as unnamed rather than attached to a neighbour", nameless.attached === 1 && nameless.unplaced.length === 1 && nameless.unplaced[0].reason === "unnamed" && nameless.unplaced[0].fdi === null, JSON.stringify(nameless));
  const bare = placeManualLines([null, null], [11, 21]);
  check("a row handed over with no names is two unnamed lines, not two wrong teeth", bare.attached === 0 && bare.unplaced.length === 1 && bare.unplaced[0].lines === 2, JSON.stringify(bare));
}

console.log("\none sentence, and only when a line is unplaced");
{
  check("every line placed says nothing at all", unplacedSentence([]) === null);
  const named = placeManualLines([14], [11, 21]);
  check("a line on a tooth the drawing does not have names the tooth, not the mechanism", unplacedSentence(named.unplaced) === "One line is not on a tooth: tooth 14 is not on this drawing.", String(unplacedSentence(named.unplaced)));
  const unnamed = placeManualLines([null], [11]);
  check("an unnamed line says it has no tooth named rather than inventing one", unplacedSentence(unnamed.unplaced) === "One line is not on a tooth: it has no tooth named.", String(unplacedSentence(unnamed.unplaced)));
  const shared = placeManualLines([21, 21], [21]);
  check("two lines on one tooth say so, and the head counts lines", unplacedSentence(shared.unplaced) === "2 lines are not on a tooth: two lines were drawn on tooth 21.", String(unplacedSentence(shared.unplaced)));
  const many = unplacedSentence([{ fdi: 11, reason: "not-in-row" }, { fdi: 12, reason: "shared", lines: 2 }, { fdi: 13, reason: "not-in-row" }, { fdi: null, reason: "unnamed", lines: 2 }]);
  check("more than three entries are counted, not listed", many === "6 lines are not on a tooth: tooth 11 is not on this drawing; two lines were drawn on tooth 12; tooth 13 is not on this drawing, and 2 more.", String(many));
}

console.log(f === 0 ? "\nmanual attach: all checks passed" : `\nmanual attach: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

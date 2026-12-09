/**
 * The manual-contour attachment, stated without a canvas. Run with `npm run test:manual-attach`.
 *
 * The rule under test is the one drawClean now applies: a line is attached to the tooth whose FDI it carries, and to nothing
 * when that tooth has no line, has two, or is not in the row. The centroid rule it replaced is deleted, and one check here
 * states that it stays deleted.
 */
import * as designDraw from "../client/src/lib/designDraw";
import { attachByIdentity } from "../client/src/lib/designDraw";
import { unplacedSentence } from "../client/src/lib/manualPlacementText";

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

console.log("\none sentence, and only when a line is unplaced");
{
  check("every line placed says nothing at all", unplacedSentence([]) === null);
  check("one line, named with its reason", unplacedSentence([{ fdi: 14, reason: "none" }]) === "One line is not placed on a tooth: no line carries tooth 14.", String(unplacedSentence([{ fdi: 14, reason: "none" }])));
  check("an unnamed line says it has no tooth rather than inventing one", unplacedSentence([{ fdi: null, reason: "none" }]) === "One line is not placed on a tooth: no line carries a line with no tooth name.", String(unplacedSentence([{ fdi: null, reason: "none" }])));
  check("two lines claiming one tooth say so", unplacedSentence([{ fdi: 21, reason: "ambiguous" }]) === "One line is not placed on a tooth: two lines claim tooth 21.", String(unplacedSentence([{ fdi: 21, reason: "ambiguous" }])));
  const many = unplacedSentence([{ fdi: 11, reason: "none" }, { fdi: 12, reason: "stale" }, { fdi: 13, reason: "none" }, { fdi: 14, reason: "none" }, { fdi: 15, reason: "none" }]);
  check("more than three are counted, not listed", many === "5 lines are not placed on a tooth: no line carries tooth 11; tooth 12 is not in this row; no line carries tooth 13, and 2 more.", String(many));
}

console.log(f === 0 ? "\nmanual attach: all checks passed" : `\nmanual attach: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

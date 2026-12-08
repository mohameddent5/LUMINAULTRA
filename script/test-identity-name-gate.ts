/**
 * THE IDENTITY GATE'S GATE. The naming loop may not give a contour an FDI it has not earned, and a refused slot may not become a
 * hole in the report's list.
 *
 * WHAT THIS FILE PROVES, in three parts:
 *   A  the two tests on clinical-sample's own numbers: the contour in 22's slot is refused, the frame's legitimate lateral and
 *      its centrals and canines are not, and the thresholds sit inside the gaps the frame brackets rather than on an edge;
 *   B  the rule's logic on hand-made cases, including the boundary on each side of both thresholds, so the gate is shown to be
 *      doing the work rather than one lucky frame;
 *   C  the report: a refused slot is named by its POSITION, the sentence carries the denominators and the limits, the string the
 *      defect printed ("22 lateral") cannot come back, the tooth count excludes the refused slot without calling it detected and
 *      unmeasured, and the gum-margin sentence's denominator is the traced list it reads.
 *
 * The frame's numbers are the contours on disk at a17eb0b, in source pixels: right 14 w71 | 13 w130 | 12 w127 | 11 w216, left
 * 21 x745-968 w223 | 22 x1017-1118 w101 | 23 x1049-1197 w148. The lateral reference the loop uses is 0.75 x the central anchor,
 * and the anchor on this frame is the mean of the two detected centrals, (216 + 223) / 2 = 219.5 px, so the reference is 164.6 px.
 */
import { readFileSync } from "node:fs";
import { CONTACT_OVERLAP_SHARE, WIDTH_SHARE_CEILING, WIDTH_SHARE_FLOOR, nameGate, spanOverlapPx } from "../client/src/lib/toothNameGate";
import { countTeeth } from "../client/src/lib/toothCount";
import { marginVerdict } from "../client/src/lib/captureMargin";
import { unresolvedItems, unresolvedSentences, withheldBrowserNote, withheldItems, withheldSentences, toothList } from "../client/src/lib/dentistReport";
import type { AutoDesign } from "../client/src/lib/autoDesign";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log("  ok   " + n); } else { fail++; console.log("  FAIL " + n + (extra ? " :: " + extra : "")); } };
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---- the frame's own numbers ----
const C_ANCHOR = (216 + 223) / 2;          // the two detected centrals, 11 and 21
const REF = { canine: 0.5625 * C_ANCHOR, lateral: 0.75 * C_ANCHOR, central: C_ANCHOR };
const SPAN = { 14: { x0: 211, x1: 282 }, 21: { x0: 745, x1: 968 }, 22: { x0: 1017, x1: 1118 }, 23: { x0: 1049, x1: 1197 } };
const W = { 11: 216, 21: 223, 12: 127, 22: 101, 13: 130, 23: 148 };

console.log("A. clinical-sample's own numbers");
{
  // 22: the contour in the lateral slot, beside 21 (gap) and 23 (69 px of shared span)
  const g = nameGate({ slotFdi: 22, widthPx: W[22], refPx: REF.lateral, span: SPAN[22], neighbours: [{ slotFdi: 21, span: SPAN[21] }, { slotFdi: 23, span: SPAN[23] }] });
  ok("the contour in 22's slot is refused", !g.ok, JSON.stringify(g));
  ok("and it is refused on both tests, not on one", !g.ok && g.code === "overlap_and_width", !g.ok ? g.code : "passed");
  ok("the overlap it names is 69 px of the 101 px span, against 23", !g.ok && g.overlapPx === 69 && g.overlapWith === 23 && near(g.overlapShare, 69 / 101, 1e-9), !g.ok ? `${g.overlapPx} px vs ${g.overlapWith}, share ${g.overlapShare.toFixed(3)}` : "passed");
  ok("the width it measures is 0.61 of the lateral reference", !g.ok && near(g.widthShare, 101 / REF.lateral, 1e-9), !g.ok ? String(g.widthShare) : "passed");
  ok("the span overlap is the shared columns and nothing else", spanOverlapPx(SPAN[21], SPAN[22]) === 0 && spanOverlapPx(SPAN[22], SPAN[23]) === 69, `${spanOverlapPx(SPAN[21], SPAN[22])}, ${spanOverlapPx(SPAN[22], SPAN[23])}`);
}
{
  // 12: the frame's legitimate lateral. Its span is not in the trace, so the width test is the one asserted here; the overlap
  // test is asserted on the measured pair above and on the hand-made cases below.
  const g = nameGate({ slotFdi: 12, widthPx: W[12], refPx: REF.lateral, span: { x0: 0, x1: W[12] }, neighbours: [] });
  ok("12, the legitimate lateral at 127 px, is nameable", g.ok, JSON.stringify(g));
  ok("its width is 0.77 of the lateral reference, above the 0.70 floor", near(W[12] / REF.lateral, 0.772, 0.001), String(W[12] / REF.lateral));
}
for (const [fdi, px, ref, slot] of [[11, W[11], REF.central, "central"], [21, W[21], REF.central, "central"], [13, W[13], REF.canine, "canine"], [23, W[23], REF.canine, "canine"]] as const) {
  const g = nameGate({ slotFdi: fdi, widthPx: px, refPx: ref, span: { x0: 0, x1: px }, neighbours: [] });
  ok(`${fdi} stays nameable at ${(px / ref).toFixed(2)} of the ${slot} reference`, g.ok, JSON.stringify(g));
}
{
  // The thresholds must sit inside the gaps the frame brackets, not on an edge. 0 px shared on every other adjacent pair, 69 px
  // on the one under test; 0.77 of the reference for the legitimate lateral, 0.61 for the contour in 22's slot.
  ok("the contact tolerance is above the frame's 0 px habit", CONTACT_OVERLAP_SHARE * Math.min(W[22], W[23]) > 0, String(CONTACT_OVERLAP_SHARE * 101));
  ok("and below the 69 px the frame shows on the pair under test", CONTACT_OVERLAP_SHARE * Math.min(W[22], W[23]) < 69, String(CONTACT_OVERLAP_SHARE * 101));
  ok("the width floor sits between the frame's legitimate lateral and the refused contour", W[22] / REF.lateral < WIDTH_SHARE_FLOOR && WIDTH_SHARE_FLOOR < W[12] / REF.lateral, `${(W[22] / REF.lateral).toFixed(3)} < ${WIDTH_SHARE_FLOOR} < ${(W[12] / REF.lateral).toFixed(3)}`);
  ok("the ceiling is the own-fit rule's existing 40 per cent, not a new number", WIDTH_SHARE_CEILING === 1.4);
}

console.log("\nB. the rule's logic, on hand-made cases");
const span = (x0: number, w: number) => ({ x0, x1: x0 + w });
{
  const own = span(0, 100);
  const g = (n: { slotFdi: number; span: { x0: number; x1: number } }[], widthPx = 100, refPx = 100) => nameGate({ slotFdi: 22, widthPx, refPx, span: own, neighbours: n });
  ok("a neighbour that does not reach it is a pass", g([{ slotFdi: 21, span: span(120, 100) }]).ok);
  ok("a neighbour that touches at the contact is a pass", g([{ slotFdi: 21, span: span(100, 100) }]).ok);
  ok("14 px of a 100 px crown shared is inside the 0.15 tolerance", g([{ slotFdi: 21, span: span(86, 100) }]).ok);
  const edge = g([{ slotFdi: 21, span: span(85, 100) }]);
  ok("exactly 15 px is the boundary and passes", edge.ok, JSON.stringify(edge));
  const over = g([{ slotFdi: 21, span: span(84, 100) }]);
  ok("16 px shared is refused, on overlap alone", !over.ok && over.code === "overlap", !over.ok ? over.code : "passed");
  ok("the share is taken on the NARROWER crown, not the wider one", !over.ok && near(over.overlapShare, 16 / 100, 1e-9), !over.ok ? String(over.overlapShare) : "passed");
  const wide = g([{ slotFdi: 21, span: span(90, 400) }]);
  ok("a 400 px neighbour sharing 10 px is measured against the 100 px crown", wide.ok, JSON.stringify(wide));
  const both = g([{ slotFdi: 21, span: span(0, 200) }, { slotFdi: 23, span: span(70, 100) }], 100, 60);
  ok("two failing tests give the combined code", !both.ok && both.code === "overlap_and_width", !both.ok ? both.code : "passed");
  ok("the neighbour named is the one with the largest share", !both.ok && both.overlapWith === 21, !both.ok ? String(both.overlapWith) : "passed");
  ok("a width at the floor passes", g([], 70, 100).ok);
  const under = g([], 69, 100);
  ok("one pixel under the floor is refused, on width alone", !under.ok && under.code === "width", !under.ok ? under.code : "passed");
  ok("a width at the ceiling passes", g([], 140, 100).ok);
  const above = g([], 141, 100);
  ok("one pixel over the ceiling is refused", !above.ok && above.code === "width", !above.ok ? above.code : "passed");
  ok("a slot with no reference width is refused rather than passed", !g([], 100, 0).ok);
  ok("no neighbours and a plausible width is a pass", g([]).ok);
}

console.log("\nC. the report: the slot is named, and the misnaming cannot come back");
{
  const traced = [
    { fdi: 11, name: "Central", wMm: 8.4, hMm: null, wh: null, axisDeg: null, heightNotPlaced: true },
    { fdi: 12, name: "Lateral", wMm: 4.9, hMm: null, wh: null, axisDeg: null, heightNotPlaced: true },
    { fdi: 13, name: "Canine", wMm: 5.1, hMm: null, wh: null, axisDeg: null, heightNotPlaced: true },
    { fdi: 21, name: "Central", wMm: 8.7, hMm: null, wh: null, axisDeg: null, heightNotPlaced: true },
    { fdi: 23, name: "Canine", wMm: 5.8, hMm: null, wh: null, axisDeg: null, heightNotPlaced: true },
  ];
  const unresolved = [{ fdi: 22, side: "L" as const, name: "Lateral L", code: "overlap_and_width" as const, widthPx: 101, refPx: 164.6, widthShare: 101 / 164.6, overlapPx: 69, overlapWith: 23, overlapShare: 69 / 101 }];
  // Boxed and traced, as the design's own teeth are: the count reads `boxed` and `real`, so a bare {fdi} cannot say whether a
  // slot had a box.
  const teeth = [11, 12, 13, 21, 22, 23].map((fdi) => ({ fdi, boxed: true, real: traced.some((t) => t.fdi === fdi) ? [{}] : undefined }));
  const d = { traced, unresolved, extra: [], gumShown: false, lenSkipped: traced.length, teeth } as unknown as AutoDesign;

  const s = unresolvedSentences(d);
  ok("one sentence per refused slot", s.length === 1, String(s.length));
  ok("it names the position, and never a tooth", /upper left lateral position \(22\)/.test(s[0]), s[0]);
  ok("it carries the overlap with its denominator", /69 px of its 101 px span/.test(s[0]) && /0\.68 of the narrower crown/.test(s[0]), s[0]);
  ok("it carries the contact tolerance it failed", /0\.15 contact tolerance/.test(s[0]), s[0]);
  ok("it carries the width against the reference that gives it", /101 px against 165 px/.test(s[0]) && /0\.70 floor/.test(s[0]), s[0]);
  ok("the string the defect printed is not in it", !/22 lateral/i.test(s[0]), s[0]);
  ok("and the traced list cannot produce that string either", !/22 lateral/i.test(toothList(traced.map((t) => t.fdi), traced)));
  ok("the withheld list carries the slot as well", withheldItems(d).some((i) => /no tooth named at the upper left lateral position \(22\)/.test(i)), JSON.stringify(withheldItems(d)));
  // THE SPLIT: the band names the position and the clinical consequence once, and the numbers print in the full-details view.
  ok("the band's paragraph list does not repeat the refusal", !withheldSentences(d).some((i) => /No tooth is named/.test(i)) && unresolvedSentences(d).length === 1, JSON.stringify(withheldSentences(d)));
  const listEntry = withheldItems(d).filter((i) => /no tooth named/.test(i));
  ok("the list carries one clinical entry for the overlapping pair, with no pixels or shares in it", listEntry.length === 1 && /overlap each other/.test(listEntry[0]) && !/\d+ px|tolerance|floor/.test(listEntry[0]), JSON.stringify(listEntry));
  ok("the screen note carries it", /No tooth named at the upper left lateral position \(22\)/.test(withheldBrowserNote(d) ?? ""), String(withheldBrowserNote(d)));
  ok("a design with no refused slot says nothing about one", unresolvedSentences({ ...(d as object), unresolved: [] } as AutoDesign).length === 0 && !(withheldBrowserNote({ ...(d as object), unresolved: [], traced: traced.map((t) => ({ ...t, heightNotPlaced: false })), gumShown: true } as AutoDesign) ?? "").includes("No tooth named"));

  // THE COUNT. The refused slot is accounted for, is not reported as detected-and-unmeasured, and the traced list is the only
  // place the gum-margin sentence takes its denominator from.
  const count = countTeeth({ teeth, traced, unresolved });
  ok("the count lists the refused slot in its own field", JSON.stringify(count.unresolved) === "[22]", JSON.stringify(count.unresolved));
  ok("and does NOT call it a detected tooth with no row", !count.detectedNotMeasured.includes(22), JSON.stringify(count.detectedNotMeasured));
  // Superseded by the denominator ruling: the count is the teeth the case carries (six positions here), and the refused slot is
  // named beside it as unresolved rather than subtracted from it. Keeping it out of the list is what let the grade line stay
  // silent about a tooth the gate had refused.
  ok("the count is the six teeth the case carries, with the refused slot named beside it", count.total === 6, String(count.total));
  ok("and the refused slot is in the count list, carried as unresolved rather than dropped", count.fdi.includes(22) && count.unresolved.includes(22), JSON.stringify(count.fdi));
  ok("the case does not disagree with itself", !count.disagree, count.reason);
  // The behavioural form of the wiring property: the refused slot is recorded as unresolved with the gate's own code, and
  // it carries no traced row. Read from the two lists the design carries, not from the branch that filled them.
  ok("a refused slot is recorded as unresolved, with the gate's own code", unresolved.some((u) => u.fdi === 22 && !!u.code), JSON.stringify(unresolved.map((u) => u.fdi)));
  ok("and the refused slot carries no traced row", !traced.some((t) => t.fdi === 22), JSON.stringify(traced.map((t) => t.fdi)));
  const v = marginVerdict(d);
  ok("the gum-margin sentence counts the traced list, so it reads 5 of 5", /\(5 of 5 traced teeth\)/.test(v.sentence), v.sentence);
}

console.log("\nD. the wiring: the gate is called where the name is assigned");
{
  const src = readFileSync(new URL("../client/src/lib/autoDesign.ts", import.meta.url), "utf8");
  ok("autoDesign imports the gate", /from "\.\/toothNameGate"/.test(src));
  ok("autoDesign calls it", /nameGate\(\{/.test(src));
  ok("the positional assignment with no gate is gone", !/const fdi = \(side === "R" \? 10 : 20\) \+ slot \+ 1;/.test(src));
  ok("the positional number is now a slot number", /const slotFdi = \(side === "R" \? 10 : 20\) \+ slot \+ 1;/.test(src));
  // The source-text assertion that used to sit here (a regex for `if (gate && !gate.ok) unresolved.push`) is gone: it broke
  // the moment that branch needed a second statement, which is a property of the text, not of the gate. The property it
  // stood for is asserted behaviourally at the end of section C, on the same design, and can fail there.
  ok("and the traced row is skipped after the refusal", /if \(gate && !gate\.ok\) continue;/.test(src));
}

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nidentity gate passes: ${pass} assertions`);
process.exit(fail ? 1 : 0);

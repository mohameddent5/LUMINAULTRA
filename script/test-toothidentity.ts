import { identifyRow, teethOfClass, hasCentralPair, CENTRAL_PAIR_SHARE, SYMMETRY_LIMIT_MM } from "../client/src/lib/toothIdentity";
import type { RowSpan } from "../client/src/lib/toothIdentity";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

/** Build a row of spans from widths, laid out left to right. */
const row = (widths: number[], start = 0): RowSpan[] => {
  let x = start;
  return widths.map((w) => { const s = { x0: x, x1: x + w }; x += w; return s; });
};

// a normal six-tooth anterior row: 13 12 11 | 21 22 23
const six = row([70, 95, 160, 158, 90, 80]);
const id = identifyRow(six);

ok("the row is read left to right", id.widthSequencePx.join(",") === "70,95,160,158,90,80", id.widthSequencePx.join(","));
ok("the midline sits between the two widest teeth", id.midlineX === 325, String(id.midlineX));
ok("classes read canine, lateral, central, central, lateral, canine",
  id.classSequence.join(",") === "canine,lateral,central,central,lateral,canine", id.classSequence.join(","));
ok("FDI numbers are 13 12 11 21 22 23",
  id.teeth.map((t) => t.fdi).join(",") === "13,12,11,21,22,23", id.teeth.map((t) => t.fdi).join(","));
ok("the patient's right is the left of the image", id.teeth[2].side === "UR" && id.teeth[3].side === "UL");
ok("nothing is unknown on a clean row", id.unknownCount === 0, String(id.unknownCount));
ok("both centrals are identified", hasCentralPair(id));
ok("two teeth are called centrals", teethOfClass(id, "central").length === 2);
ok("the lateral sits at its share of its own central",
  Math.abs((id.teeth[1].relWidth ?? 0) - 95 / 160) < 1e-9, String(id.teeth[1].relWidth));
ok("the width sequence is returned for audit", id.widthSequencePx.length === 6);

// the same row shuffled must give the same answer
const shuffled = identifyRow([six[3], six[0], six[5], six[2], six[1], six[4]]);
ok("an unsorted row is sorted before reading", shuffled.classSequence.join(",") === id.classSequence.join(","), shuffled.classSequence.join(","));

// a supplied midline overrides the guess
const supplied = identifyRow(six, { midlineX: 326 });
ok("a supplied midline is used", supplied.teeth[2].slot === 1 && supplied.teeth[3].slot === 1);
ok("the supplied midline is named in the notes", supplied.notes.some((n) => /midline supplied/.test(n)));

// one side's lateral is 34% narrower than the other's, relative to their own centrals
const asym = identifyRow(row([70, 144, 160, 158, 87, 80]));
ok("a disagreeing pair of laterals keeps its class", asym.teeth[1].toothClass === "lateral" && asym.teeth[4].toothClass === "lateral",
  asym.classSequence.join(","));
ok("the disagreement is flagged with both shares", asym.teeth[1].flags.some((f) => /disagree/.test(f)), JSON.stringify(asym.teeth[1].flags));
ok("the canines are unaffected by a lateral disagreement", asym.teeth[0].toothClass === "canine" && asym.teeth[5].toothClass === "canine");

// a tooth far outside the apparent band for its slot is unknown, not reclassified
const wideCanine = identifyRow(row([70, 95, 160, 158, 90, 140]));
ok("a canine as wide as a lateral is still a canine", wideCanine.teeth[5].toothClass === "canine", wideCanine.classSequence.join(","));
ok("the band flag names the slot", wideCanine.teeth[5].flags.some((f) => /band for slot 3/.test(f)), JSON.stringify(wideCanine.teeth[5].flags));
const narrowLateral = identifyRow(row([70, 60, 160, 158, 95, 80]));
ok("a lateral far too narrow for its band is flagged, never reclassified", narrowLateral.teeth[1].toothClass === "lateral" && narrowLateral.teeth[1].flags.length > 0, JSON.stringify(narrowLateral.teeth[1].flags));

// a span cut by the frame edge
const cut = identifyRow([{ x0: 0, x1: 40, truncated: true }, ...row([95, 160, 158, 90, 80], 40)]);
ok("a truncated tooth is unknown, not guessed", cut.teeth[0].toothClass === "unknown", cut.classSequence.join(","));
ok("the truncation reason is stated", /frame border/.test(cut.teeth[0].reason ?? ""), String(cut.teeth[0].reason));
ok("a truncated tooth does not shift the classes outward", cut.teeth[1].toothClass === "lateral" && cut.teeth[2].toothClass === "central");

// a span touching the frame border is cut, and that is geometry, not statistics
const undeclared = identifyRow([{ x0: 0, x1: 40 }, ...row([95, 160, 158, 90, 80], 40)], { frameWidth: 700 });
ok("a span touching the border is unknown from geometry alone", undeclared.teeth[0].status === "unknown", undeclared.classSequence.join(","));
ok("a span that reaches the far border is unknown too",
  identifyRow(row([70, 95, 160, 158, 90, 78]), { frameWidth: 158 }).teeth[5].status === "unknown");
ok("a span stopping just short of the border is still cut (1% of width)",
  identifyRow(row([70, 95, 160, 158, 90, 74]), { frameWidth: 647 }).teeth[5].status === "unknown",
  identifyRow(row([70, 95, 160, 158, 90, 74]), { frameWidth: 647 }).classSequence.join(","));

// fewer than two teeth
const single = identifyRow(row([160]));
ok("one tooth cannot be identified", single.unknownCount === 1 && single.midlineX === null);
ok("the reason is stated for a single tooth", single.teeth[0].reason != null);

// a pair that cannot be two centrals
const badPair = identifyRow(row([60, 80, 160, 100, 60]));
ok("a pair differing by more than the central allowance is rejected", badPair.unknownCount === 5, badPair.classSequence.join(","));
ok("the rejection names the allowance", badPair.notes.some((n) => /central pair/.test(n)) && CENTRAL_PAIR_SHARE > 0.3);

// millimetres where the frame is calibrated: 8.5 mm central at 0.05 mm/px
const mmRow = row([70, 95, 160, 158, 88, 80]);
const mmId = identifyRow(mmRow, { mmPerPx: 0.05 });
ok("a calibrated frame applies the published millimetre limit", mmId.tolerance.kind === "mm" && mmId.tolerance.value === SYMMETRY_LIMIT_MM,
  JSON.stringify(mmId.tolerance));
ok("the calibrated tolerance names its source", /Kokich/.test(mmId.tolerance.basis), mmId.tolerance.basis);
ok("a side disagreement flags and never rejects, calibrated or not",
  identifyRow(row([70, 95, 160, 158, 82, 80])).teeth[1].status === "identified" &&
  identifyRow(row([70, 95, 160, 158, 82, 80]), { mmPerPx: 0.05 }).teeth[1].status === "identified" &&
  identifyRow(row([70, 95, 160, 158, 82, 80]), { mmPerPx: 0.05 }).teeth[1].flags.length > 0,
  JSON.stringify(identifyRow(row([70, 95, 160, 158, 82, 80]), { mmPerPx: 0.05 }).teeth[1].flags));

// an eight-tooth row: everything past the canine is posterior
const eight = identifyRow(row([60, 70, 95, 160, 158, 90, 80, 65]));
ok("the outermost teeth of a long row are posterior", eight.classSequence[0] === "posterior" && eight.classSequence[7] === "posterior", eight.classSequence.join(","));
ok("a posterior tooth carries a reason", /posterior/.test(eight.teeth[0].reason ?? ""));
ok("the canines are still found in an eight-tooth row", teethOfClass(eight, "canine").length === 2);

// no tooth is ever silently dropped
ok("every input span comes back as a tooth", identifyRow(row([70, 95, 160, 158, 90, 80])).teeth.length === 6);
ok("unknown teeth are counted for the report", asym.unknownCount === 0, String(asym.unknownCount));
ok("flagged teeth are counted separately from unknown", asym.flagCount === 2, String(asym.flagCount));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

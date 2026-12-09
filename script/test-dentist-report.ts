/**
 * The dentist report's copy and refusals, asserted rather than eyeballed. Each of these was a defect that shipped, and each
 * is here so it cannot come back silently:
 *
 *   1. a card prints the reference its number is read against, and takes it from the row's own label when the label names one
 *      (the cant is against the eye line on one photo and against the image horizontal on another, so a fixed string per
 *      metric would print the wrong axis on half the cases);
 *   2. "Measured on this photo (n)" counts measurements, not rows the footer calls "(not measured)";
 *   3. a width withheld because the denominator was missing reads "no reference", never "outline not confirmed" on an outline that
 *      the same resolved object verified;
 *   4. the dashed-outline note computes no percentage for a pair with a refused central;
 *   5. the error band with no origin stays out of the file;
 *   6. the footer names the denominator the width column used, and claims no reference when the column printed none (it used
 *      to print "relative to the central incisor" as a constant: singular, and wrong on both paths).
 *
 * Run with: npm run test:report
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dashedOutlineNote, footerSizeClause, isMeasuredValue, noMeasurementLines, reportRowSplit, shortRef, shortVal, toothRowCells, widthCell, widthCellForColumn, widthNote, widthTitle } from "../client/src/lib/dentistReport";
import { denominatorWithheldNote } from "../client/src/lib/resolvedValues";
import { resolveFromDesign } from "../client/src/lib/resolvedValues";

const box = (x: number, y: number, w = 60, h = 80) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** The same shape test-refusal-guards uses: a real box and a proposal box per tooth, plus the traced rows. */
const design = (opts: { refuse?: number[]; traced?: number[] } = {}) => ({
  teeth: [11, 12, 13, 21, 22, 23].map((fdi, i) => ({
    fdi,
    real: opts.refuse?.includes(fdi) ? box(i * 70 + 40, 100) : box(i * 70, 100),
    poly: box(i * 70, 100),
    widthRel: 1,
    wh: 0.85,
  })),
  traced: (opts.traced ?? [11, 12, 13, 21, 22, 23]).map((fdi) => ({ fdi, wMm: 8.5, wh: 0.85, axisDeg: 0 })),
});

// 1. THE REFERENCE TRAVELS WITH THE NUMBER
{
  // the two labels screening.ts actually builds for the cant, on the photos where the eye line was and was not found
  assert.equal(shortRef("Incisal plane cant vs eye line", "image horizontal"), "eye line");
  assert.equal(shortRef("Incisal plane vs image horizontal", "image horizontal"), "image horizontal");
  assert.equal(shortRef("Dental midline vs facial midline", "facial midline"), "facial midline");
  // the metrics whose label names no reference fall back to their own, and every one of the six has one
  assert.equal(shortRef("Gum show at this smile (upper lip edge to top of the central teeth)", "upper lip edge"), "upper lip edge");
  assert.equal(shortRef("Central incisal edges, height difference", "the other central edge"), "the other central edge");
  assert.equal(shortRef("Smile arc (estimated class)", "lower lip curve"), "lower lip curve");
  // a reference is never empty, because an empty one is a number with no axis and no way to notice it
  for (const [label, fallback] of [
    ["Dental midline vs facial midline", "facial midline"],
    ["Gum show at this smile (upper lip edge to top of the central teeth)", "upper lip edge"],
  ] as const)
    assert.ok(shortRef(label, fallback).length > 2, `${label} must yield a readable reference`);
}

// 2. THE COUNT IS A COUNT OF MEASUREMENTS
{
  assert.equal(isMeasuredValue("3.3° (left lower)"), true, "an angle is a measurement");
  assert.equal(isMeasuredValue("about 12% of a central width"), true, "a value that opens with a word and carries a number is a measurement");
  assert.equal(isMeasuredValue("none (lip covers about 2.1 mm of crown)"), true, "no gum show is a measured result");
  assert.equal(isMeasuredValue("not measured"), false, "the footer calls this not measured, so the heading may not count it");
  assert.equal(isMeasuredValue("n/a"), false);
  assert.equal(isMeasuredValue("outline not confirmed"), false);
  assert.equal(isMeasuredValue("consonant (edges follow the lower lip)"), false, "a class is not a measurement");
}

// 2b. A REFUSAL IS NAMED IN THE LIST, NOT COUNTED IN THE HEADING AND NOT DROPPED
{
  const rows = [
    { id: "midline", label: "Dental midline vs facial midline", value: "0% of central width", level: "ok", note: "" },
    { id: "end-sides", label: "Outer teeth at the ends of the row", value: "not enough visible detail at this side", level: "note", note: "" },
    { id: "gum-show", label: "Gum show", value: "not measured", level: "note", note: "" },
    { id: "frames", label: "Frames read", value: "3", level: "ok", note: "" },
  ];
  const split = reportRowSplit({ rows } as never);
  assert.deepEqual(split.measured.map((r) => r.id), ["midline"], "only the row with a number is a measurement");
  assert.deepEqual(split.refused.map((r) => r.id).sort(), ["end-sides", "gum-show"], "every row that is not measured is named, including one whose value is a sentence");
  assert.ok(!split.refused.some((r) => r.id === "frames"), "the capture lines have their own section and are not refusals");
}

// 3. A MISSING DENOMINATOR IS NOT A BAD OUTLINE
{
  // both centrals verified, but the traced rows do not carry them, so there is no denominator to divide by
  const noDenom = resolveFromDesign({ design: design({ traced: [12, 13, 22, 23] }) });
  const t12 = noDenom.teeth.find((t) => t.fdi === 12)!;
  assert.ok("value" in t12.identity, "the outline verified, so nothing about it may be called into question");
  assert.ok("withheld" in t12.widthPctMeasured, "and the width is withheld, because the denominator is what is missing");
  const cell = widthCell(noDenom, { fdi: 12, wMm: 8.5 });
  assert.equal(cell, "no reference", `a missing denominator reads as a missing reference, not as a bad outline: got "${cell}"`);
  assert.notEqual(cell, "outline not confirmed", "the cell must not accuse an outline the resolved object verified");

  // with the denominator present the same tooth prints its percentage, so the fix did not silence a working cell
  const withDenom = resolveFromDesign({ design: design() });
  assert.match(widthCell(withDenom, { fdi: 12, wMm: 8.5 }), /^\d+ %$/, "a width with a denominator still prints");

  // a refused column is still a refusal, and it names the reference too
  const refused = resolveFromDesign({ design: design({ refuse: [11, 13] }) });
  assert.equal(widthCell(refused, { fdi: 12, wMm: 8.5 }), "no reference");
  // and a refused tooth is named for its own outline, because that is the cause there
  assert.equal(widthCell(refused, { fdi: 11, wMm: 8.5 }), "outline not confirmed");
}

// 4. ONE NUMBER, ONE HEADING: the two width columns never print the same string
{
  const r = resolveFromDesign({ design: design() });
  const t = { fdi: 12, wMm: 8.5, wh: 0.8 };
  const head = widthTitle(r);
  const cell = (calibrated: boolean) => toothRowCells(r, t, calibrated, []).width;
  console.log(`\n  the two width columns, printed for both paths:`);
  console.log(`     heading 1: "Width (est.)"   heading 2: "${head}"`);
  console.log(`     row 12, uncalibrated: column 1 "8.5 mm", column 2 "${cell(false)}"`);
  console.log(`     row 12, calibrated:   column 1 "8.5 mm", column 2 "${cell(true)}"`);
  assert.match(head, /^Width vs (central|smile width)$/, `the second column's heading says it is a share: got "${head}"`);
  assert.match(cell(true)!, /^\d+ %$/, "the calibrated path prints the share, not a second copy of the millimetres");
  assert.equal(cell(true), cell(false), "the share does not change with calibration: the reference, not the scale, sets it");
  assert.notEqual(cell(true), "8.5 mm", "the same string must not stand under two headings");
}

// 3b. A REFUSED TOOTH'S ROW CARRIES NONE OF THE THREE CELLS
{
  const rv = resolveFromDesign({ design: design({ refuse: [11] }) });
  assert.deepEqual([...rv.unverified].sort(), [11], "the fixture refuses 11 and nothing else");
  const t11 = { fdi: 11, wMm: 8.5, wh: 0.85, axisDeg: 21.9 };
  const t21 = { fdi: 21, wMm: 8.4, wh: 0.82, axisDeg: -26.7 };
  const refusedCells = toothRowCells(rv, t11, false, rv.unverified);
  assert.equal(refusedCells.width, null, "no width for a refused outline");
  assert.equal(refusedCells.wh, null, "no W/H for a refused outline");
  assert.equal(refusedCells.axis, null, "no axis tilt for a refused outline");
  // the note under the table says exactly this, so the table may not print any of the three
  const kept = toothRowCells(rv, t21, false, rv.unverified);
  assert.ok(kept.width !== null && kept.wh !== null && kept.axis !== null, "a verified tooth still prints all three");
  assert.equal(kept.axis, "-26.7°");
}

// 3f. THE W/H CELL NAMES WHICH STATE IT IS, AND THE AXIS CELL CARRIES ITS ERROR IN THE NOTE
// The table printed one word, "withheld", over a neck where nothing was placed, and "no gum margin" over a tooth whose margin
// was found. Both are now the state's own word, and the reason stays in the sentences under the table, printed once.
{
  const rv = resolveFromDesign({ design: design() });
  const base = { wMm: 8.5, wh: 0.85, axisDeg: 4.2, axisSpreadDeg: 2 };
  const notPlaced = toothRowCells(rv, { fdi: 11, ...base, wh: null, heightNotPlaced: true }, false, rv.unverified);
  const noGumLine = toothRowCells(rv, { fdi: 12, ...base, heightNoGumLine: true }, false, rv.unverified);
  const outOfProp = toothRowCells(rv, { fdi: 13, ...base, wh: null, heightWithheld: "width over height 0.42, outside 0.5 to 1.15" }, false, rv.unverified);
  console.log(`\n  W/H cells: not placed "${notPlaced.wh}", gum line too weak "${noGumLine.wh}", out of proportion "${outOfProp.wh}"`);
  assert.equal(notPlaced.wh, "no margin", "a neck where nothing was placed says so");
  assert.equal(noGumLine.wh, "withheld", "a margin that was placed and not used says withheld");
  assert.equal(outOfProp.wh, "withheld", "a height withheld for its proportion says the same word as the other unusable one");
  assert.notEqual(notPlaced.wh, noGumLine.wh, "never found and found-but-unusable are not the same word");
  // the axis cell keeps the number alone and the note carries the error bar, because the column is 108 px wide
  const settled = toothRowCells(rv, { fdi: 21, ...base }, false, rv.unverified);
  console.log(`  axis cell "${settled.axis}" / note "${settled.axisNote}"`);
  assert.match(settled.axis!, /^-?\d+\.\d\u00b0$/, "the axis cell is the number and the degree symbol");
  assert.match(settled.axisNote!, /\u00b1\d+\.\d deg \(95%\)/, "the error bar prints in the note under the table");
}

// 3d. A WIDTH THE PER-TOOTH TABLE WITHHOLDS IS NOT PRINTED AS A SHARE HERE EITHER
// The report read only the identity refusal, so a tooth the table withholds for want of a boundary still printed "101 %" of the
// central reference, and its estimated width in the column beside it. A number one surface refuses may not survive on another.
{
  const rv = resolveFromDesign({ design: design() });
  const t21 = { fdi: 21, wMm: 8.4, wh: 0.82, axisDeg: -26.7 };
  const plain = toothRowCells(rv, t21, false, rv.unverified);
  const withheld = new Map<number, string>([[21, "width withheld: distal open embrasure"]]);
  const gated = toothRowCells(rv, t21, false, rv.unverified, withheld);
  console.log(`\n  21 with no width state: "${plain.width}" / with the table's state: "${gated.width}"`);
  assert.match(plain.width!, /^\d+ %$/, "the share prints when nothing withholds the width");
  assert.equal(gated.width, "width withheld: distal open embrasure", "a withheld width prints the table's own reason, never the share");
  assert.equal(gated.wh, plain.wh, "the rest of the row stands: only the width is withheld");
}

// 3e. A RATIO FROM A HEIGHT THE CASE DOES NOT HAVE IS NOT PRINTED
// The report printed 12 at W/H 0.80 while the per-tooth table on the same case said no crown height is measured on this photo:
// the gum line was found on too few teeth, so the case withholds every height (autoDesign gumShown, nGumFound < 4). The table
// prints "withheld" in that ratio cell; this page printed the row's own dw/hm. A ratio is a width over a height, so where the
// height is withheld there is no ratio, whatever the row computed for itself.
{
  const rv = resolveFromDesign({ design: design() });
  const t12 = { fdi: 12, wMm: 6.1, wh: 0.8, axisDeg: -1.6 };
  const printed = toothRowCells(rv, t12, false, rv.unverified);
  const withheld = toothRowCells(rv, t12, false, rv.unverified, undefined, true);
  console.log(`\n  12 with a height the case stands behind: W/H "${printed.wh}"; with the case's height withheld: "${withheld.wh}"`);
  assert.equal(printed.wh, "0.80", "a row whose height the case keeps still prints its ratio");
  assert.equal(withheld.wh, "withheld", "a case that withholds crown height prints no ratio on any row");
  assert.ok(!/\d/.test(withheld.wh!), `no digit survives in a withheld ratio, got "${withheld.wh}"`);
  // the tilt is measured from the traced outline, not from the crown height: the height decision does not reach it
  assert.equal(withheld.axis, printed.axis, "the axis tilt stands on its own measurement");
  assert.equal(withheld.axis, "-1.6°");
  // and the withheld height reaches the ratio only: the width is a measurement of the same crown and stands
  assert.equal(withheld.width, printed.width, "the width column is not touched by the height decision");
}

// 3f. BOTH TABLES ON THE PAGE READ THAT ONE DECISION
{
  const src = readFileSync(new URL("../client/src/lib/dentistReport.ts", import.meta.url), "utf8");
  const calls = src.match(/toothRowCells\(i\.resolved, t, i\.calibrated, [^)]*\)/g) ?? [];
  assert.equal(calls.length, 2, `expected the full table and the card, found ${calls.length} call sites`);
  for (const c of calls) assert.ok(/!d\.gumShown/.test(c), `this call site does not read the case's height decision: ${c}`);
}

// 3g. THE PAGE NAMES EVERY TOOTH IT PRINTS NO MEASUREMENT FOR, IN THE TABLE'S WORDS
// It read "Not verified, no measurement printed: 13, 23" on a case whose table named three teeth: 22 was a slot the finder
// never detected, in neither of the resolved object's two refusal lists, so the page dropped it from its own disclosure. And
// "verified" is the word this product retired: the identity word is "outline not confirmed", which the table already prints.
{
  const boxes = [11, 12, 13, 21, 22, 23].map((fdi, i) => ({ fdi, real: box(i * 70, 100), boxed: true }));
  // 22 and 23 are slots the name gate refused for overlap, so the sentence that owns them is the one built from d.unresolved
  const d = { teeth: boxes, traced: [11, 12, 21].map((fdi) => ({ fdi, name: "x" })), unresolved: [{ fdi: 22 }, { fdi: 23 }] } as never;
  const r = {
    teeth: [
      { fdi: 11, identity: { value: { iou: 0.9 } } },
      { fdi: 12, identity: { value: { iou: 0.9 } } },
      { fdi: 13, identity: { withheld: "unverified", reason: "outline overlapped its neighbour by 0.31" } },
      { fdi: 21, identity: { value: { iou: 0.9 } } },
      { fdi: 22, identity: { notMeasured: "no_detection", reason: "nothing was detected in this slot" } },
      { fdi: 23, identity: { withheld: "unverified", reason: "outline overlapped its neighbour by 0.28" } },
    ],
  } as never;
  const lines = noMeasurementLines(d, r);
  const text = lines.join(" ");
  console.log(`\n  the page's no-measurement sentences:\n     ${lines.join("\n     ")}`);
  assert.match(text, /Outline not confirmed, so no width, W\/H or axis tilt is printed for 13:/, "the refused outline is named in the identity word the table uses");
  assert.ok(!/\b22\b|\b23\b/.test(text), "a slot the name gate refused is owned by the overlap sentence, not named here a second time with a second reason");
  assert.ok(!/verified/i.test(text), `the retired word must not appear in the disclosure: "${text}"`);
  for (const measured of ["11", "12", "21"]) assert.ok(!new RegExp(`\\b${measured}\\b`).test(text), `a measured tooth (${measured}) is not named in the no-measurement sentences`);
  assert.equal(lines.length, 1, "one sentence per state, not one run-on sentence");
}

// 3h. A WITHHELD WIDTH'S REASON PRINTS UNDER THE TABLE, NOT ACROSS THE NEXT COLUMN
// "width withheld: distal open embrasure" is 37 characters at 22 px in a column 340 px wide on the one-page card, so it ran
// across the W/H column and over the word "withheld" that column was printing. A reason a reader cannot read is not a
// disclosure: the cell takes the state's own word and the reason prints as a sentence under the table.
{
  const long = "width withheld: distal open embrasure";
  const c = widthCellForColumn(long);
  console.log(`\n  a withheld width in the column: cell "${c.cell}", reason "${c.reason}"`);
  assert.equal(c.cell, "withheld", "the cell carries the state's word, the same word the neighbouring cells use for a hole");
  assert.equal(c.reason, long, "and the reason is kept, to print under the table");
  assert.ok(c.cell!.length <= 12, `the state word must fit the column, got ${c.cell!.length} characters`);
  assert.deepEqual(widthCellForColumn("101 %"), { cell: "101 %", reason: null }, "a number cell is untouched");
  assert.deepEqual(widthCellForColumn(null), { cell: null, reason: null }, "an empty cell stays empty");
  const src = readFileSync(new URL("../client/src/lib/dentistReport.ts", import.meta.url), "utf8");
  assert.ok(/const wc = widthCellForColumn\(cells\.width\)/.test(src), "the card must shorten the cell through this function");
  assert.ok(/if \(wc\.reason\) widthReasons\.push/.test(src), "and collect the reason for the lines under the table");
  assert.ok(!/if \(cells\.width !== null\) x\.fillText\(cells\.width, M \+ 300, y\)/.test(src), "the raw reason must not go straight into the column");
}

// 3i. THE DENOMINATOR NAMES THE WIDTHS IT USED, INCLUDING ONE IT WILL NOT PRINT
// The caption read "Denominator: the mean of the two traced centrals, 2 teeth" while the 21 row beside it read "withheld", so
// 11's percentage is divided by an average that includes a width the page refuses to show. The arithmetic is not wrong; the
// caption has to say which widths it used, or a reader cannot check the number.
{
  const hidden = denominatorWithheldNote([11, 21], new Set([21]));
  console.log(`\n  denominator with 21 withheld: "${hidden.trim()}"`);
  assert.match(hidden, /\b21\b/, "the note names the tooth whose width is not printed");
  assert.match(hidden, /cannot be checked by hand from the columns/, "and says what that costs the reader");
  assert.equal(denominatorWithheldNote([11, 21], new Set()), "", "nothing to say when every width in the denominator is printed");
  const r = resolveFromDesign({ design: design() });
  const plain = widthNote(r, false);
  const withNote = widthNote(r, false, new Map([[21, "width withheld: distal open embrasure"]]));
  console.log(`  report note, plain:        "${plain.trim()}"`);
  console.log(`  report note, 21 withheld:  "${withNote.trim()}"`);
  assert.ok(!/is not printed on this page/.test(plain), "the plain note does not carry the disclosure");
  assert.match(withNote, /is not printed on this page/, "the report's note carries it too, from the same function");
  assert.ok(withNote.startsWith(plain.trim().replace(/\.$/, "")), "and the note is the same sentence with one clause added");
  const src = readFileSync(new URL("../client/src/components/RefLinesEditor.tsx", import.meta.url), "utf8");
  assert.ok(/denominatorWithheldNote\(/.test(src), "the page's caption must carry it as well");
  assert.ok(/arabicDenominatorNote\(/.test(src), "and the Arabic caption must not drop it");
}

// 3c. NO VALUE ENDS IN AN ELLIPSIS
{
  for (const v of [
    "consonant (incisal curve sag 14.2% of a central width, lower lip curve sag -19.1%, quadratic fit residual 4.8%)",
    "6.6% of central length (patient's right lower)",
    "-1.2° (patient's right side lower)",
    "0% of central width toward patient's right",
  ]) {
    const short = shortVal(v);
    assert.ok(!short.includes("…") && !short.includes("..."), `no value trails off: "${short}" from "${v}"`);
    assert.ok(short.length > 0, "a shortened value is still a value");
  }
  assert.equal(shortVal("6.6% of central length (patient's right lower)"), "6.6% of central length (right lower)", "a short parenthetical stays, because it says which side");
  assert.equal(shortVal("consonant (incisal curve sag 14.2% of a central width, lower lip curve sag -19.1%)"), "consonant", "a long one is dropped whole");
}

// 4. THE DASHED NOTE CANNOT COMPUTE A PERCENTAGE FOR A REFUSED PAIR
{
  const traced = [
    { fdi: 11, wMm: 9.4 },
    { fdi: 21, wMm: 7.6 },
  ];
  const wide = dashedOutlineNote(traced, []);
  assert.ok(wide && wide.includes("%"), `a verified pair that differs still gets its note: ${wide}`);

  // the defect: with one central refused the note computed and printed a percentage the table had just withheld
  for (const refused of [[11], [21], [11, 21]]) {
    const note = dashedOutlineNote(traced, refused);
    assert.equal(note, null, `a refused central must produce no note: ${refused.join(", ")}`);
    assert.ok(!JSON.stringify(note).includes("%"), "and no percentage anywhere in it");
  }

  // a pair that matches gets no note, refused or not
  assert.equal(dashedOutlineNote([{ fdi: 11, wMm: 8.5 }, { fdi: 21, wMm: 8.4 }], []), null);
  // one central missing from the traced list is not a pair either
  assert.equal(dashedOutlineNote([{ fdi: 11, wMm: 9.4 }], []), null);
}

// 5. THE ERROR BAND WITH NO ORIGIN STAYS OUT
{
  const src = readFileSync(fileURLToPath(new URL("../client/src/lib/dentistReport.ts", import.meta.url)), "utf8");
  assert.ok(!/5 to 15\s*%/.test(src), "the 5 to 15% error band has no origin and may not come back");
  assert.ok(!/expect .*error/i.test(src), "nor may it be reworded back in");
  // the 20% pair threshold stays, and it says what it is
  assert.ok(/20% working threshold/.test(src), "the pair rule is still stated as a working threshold");
}

// 6. THE FOOTER NAMES THE DENOMINATOR THE COLUMN USED, AND CLAIMS NONE WHEN THERE IS NONE
{
  const central = resolveFromDesign({ design: design() });
  const fallbackMm = resolveFromDesign({ design: { ...design({ refuse: [11] }), spanMm: 40 } });
  const fallbackNoMm = resolveFromDesign({ design: design({ refuse: [11] }) });
  const refused = resolveFromDesign({ design: design({ refuse: [11, 13] }) });
  assert.equal(central.reference.state, "central_average", "both centrals verify on this fixture");
  assert.equal(fallbackMm.reference.state, "smile_width_fallback", "one central refused and both end teeth verified is the fallback");
  assert.equal(refused.reference.state, "widths_refused", "a refused central and a refused end tooth refuses the widths");
  const onCentral = footerSizeClause(central, false);
  const onFallback = footerSizeClause(fallbackMm, false);
  const onFallbackNoMm = footerSizeClause(fallbackNoMm, false);
  const onRefused = footerSizeClause(refused, false);
  console.log(`\n  the footer's size sentence, on each reference:`);
  console.log(`     central average:      "${onCentral}"`);
  console.log(`     smile fallback:       "${onFallback}"`);
  console.log(`     fallback, no mm:      "${onFallbackNoMm}"`);
  console.log(`     widths refused:       "${onRefused}"`);
  assert.match(onCentral, /the mean of the two traced centrals/, "the denominator is the mean of 11 and 21, so the footer says so");
  assert.doesNotMatch(onCentral, /the central incisor/, "one central is the wrong denominator on the central path");
  assert.match(onFallback, /the traced smile width/, "the fallback's denominator is the smile width, not a central");
  assert.match(onFallbackNoMm, /no value in millimetres/, "a reference with no millimetre value says that, and does not blame the reference");
  assert.doesNotMatch(onFallbackNoMm, /relative to/, "and claims no denominator it does not have");
  assert.doesNotMatch(onRefused, /relative to/, "no reference may be claimed when the column printed none");
  assert.match(onRefused, /could not be established/, "and it says what happened instead");
  assert.equal(footerSizeClause(central, true), "", "a calibrated report puts no reference in the footer: the mm column is a measurement");
}

console.log("dentist report: reference, count, refusal routing, dashed note and the error band all hold");

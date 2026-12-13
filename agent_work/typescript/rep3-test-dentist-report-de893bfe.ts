/**
 * The dentist report's copy and refusals, asserted rather than eyeballed. Each of these was a defect that shipped, and each
 * is here so it cannot come back silently:
 *
 *   1. a card prints the reference its number is read against, and takes it from the row's own label when the label names one
 *      (the cant is against the eye line on one photo and against the image horizontal on another, so a fixed string per
 *      metric would print the wrong axis on half the cases);
 *   2. "Measured on this photo (n)" counts measurements, not rows the footer calls "(not measured)";
 *   3. a width withheld because the denominator was missing reads "no reference", never "not verified" on an outline that
 *      the same resolved object verified;
 *   4. the dashed-outline note computes no percentage for a pair with a refused central;
 *   5. the error band with no origin stays out of the file.
 *
 * Run with: npm run test:report
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dashedOutlineNote, honestFlag, isMeasuredValue, reportRowSplit, shortRef, shortVal, toothRowCells, widthCell } from "../client/src/lib/dentistReport";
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
  assert.equal(isMeasuredValue("not verified"), false);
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
  const cell = widthCell(noDenom, { fdi: 12, wMm: 8.5 }, false);
  assert.equal(cell, "no reference", `a missing denominator reads as a missing reference, not as a bad outline: got "${cell}"`);
  assert.notEqual(cell, "not verified", "the cell must not accuse an outline the resolved object verified");

  // with the denominator present the same tooth prints its percentage, so the fix did not silence a working cell
  const withDenom = resolveFromDesign({ design: design() });
  assert.match(widthCell(withDenom, { fdi: 12, wMm: 8.5 }, false), /^\d+ %$/, "a width with a denominator still prints");

  // a refused column is still a refusal, and it names the reference too
  const refused = resolveFromDesign({ design: design({ refuse: [11, 13] }) });
  assert.equal(widthCell(refused, { fdi: 12, wMm: 8.5 }, false), "no reference");
  // and a refused tooth is named for its own outline, because that is the cause there
  assert.equal(widthCell(refused, { fdi: 11, wMm: 8.5 }, false), "not verified");
}

// 3a. THE CONTACT SENTENCE DOES NOT CLAIM A CONTACT
{
  // the sentence studio.tsx pushes into the report's flags, copied here as the fixture it is
  const studio = "Contacts between neighbours (read from the traced outlines; no contact point is drawn on the design): the contact between two neighbouring teeth is where their outlines come closest. 5 of 6 neighbouring pairs meet, meaning the two outlines touch or overlap by up to 2 px, at a median height of 62% of the traced crown above the biting edge. 1 pair stands further apart (21/22 by 49 px), so no contact is read there; check by eye whether that is a real gap between the teeth or a shadow between two outlines.";
  const out = honestFlag(studio);
  assert.ok(!/^Contacts between neighbours/.test(out), "the row no longer opens by calling them contacts");
  for (const n of ["5 of 6", "62%", "21/22 by 49 px"]) assert.ok(out.includes(n), `the number "${n}" is passed through untouched`);
  const allowed = ["no contact point is drawn on the design", "it is not a verified contact"];
  let rest = out;
  for (const a of allowed) rest = rest.split(a).join("");
  assert.ok(!/contact/i.test(rest), `no claim of contact survives: "${rest.slice(0, 160)}"`);
  const other = "Photo capture: passed all checks.";
  assert.equal(honestFlag(other), other, "other flags are untouched");
}

// 3b. A REFUSED TOOTH'S ROW CARRIES NONE OF THE THREE CELLS
{
  const rv = resolveFromDesign({ design: design({ refuse: [11] }) });
  assert.deepEqual([...rv.unverified].sort(), [11], "the fixture refuses 11 and nothing else");
  const t11 = { fdi: 11, wMm: 8.5, wh: 0.85, axisDeg: 21.9 };
  const t21 = { fdi: 21, wMm: 8.4, wh: 0.82, axisDeg: -26.7 };
  const refusedCells = toothRowCells(rv, t11, false, rv.unverified);
  assert.equal(refusedCells.refused, true, "the row knows it is a refusal");
  for (const k of ["width", "wh", "axis"] as const) {
    assert.equal(refusedCells[k], "withheld", `the ${k} cell says withheld rather than going blank`);
    assert.ok(!/\d/.test(refusedCells[k] as string), `the ${k} cell carries no number`);
  }
  // the note under the table says exactly this, so the table may not print any of the three
  const kept = toothRowCells(rv, t21, false, rv.unverified);
  assert.ok(kept.width !== null && kept.wh !== null && kept.axis !== null, "a verified tooth still prints all three");
  assert.equal(kept.axis, "-26.7°");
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

console.log("dentist report: reference, count, refusal routing, dashed note and the error band all hold");

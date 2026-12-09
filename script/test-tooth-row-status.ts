/**
 * The row-status gate: a width is printed only where both of its boundaries are contacts, and where it is not,
 * the row says which side failed and what is there instead.
 *
 * Run against the six traced outlines of clinical-sample, with the neighbours taken from where the outlines
 * sit across the photo. The expectations are the ones the width gate already established: 11, 12 and 13 have
 * two contact boundaries, and 14, 21, 22 and 23 each have at least one open embrasure.
 *
 * THE INJECTION is the same test with the adjacency tolerance forced to a million columns, which makes every
 * side a contact. If the refusals do not disappear under it, they were never doing any work.
 */
import { readFileSync } from "node:fs";
import { rowStateOf, numberStateOf, numberStatesForCase, toothRowCells, widthCellNote, widthFromOutline, widthSentence, widestSpanOf } from "../client/src/lib/toothRowStatus";
import type { Pt } from "../client/src/lib/contacts";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;
const poly = (fdi: string): Pt[] => trace[fdi].poly.map(([x, y]) => ({ x, y }) as Pt);

/** the outlines in the order they sit across the photo, which is how a neighbour is found */
const order = Object.keys(trace).sort((a, b) => {
  const cx = (f: string) => poly(f).reduce((s, p) => s + p.x, 0) / poly(f).length;
  return cx(a) - cx(b);
});
const neighbour = (fdi: string, side: "left" | "right"): Pt[] | undefined => {
  const i = order.indexOf(fdi);
  const j = side === "left" ? i - 1 : i + 1;
  if (j < 0 || j >= order.length) return undefined;
  return poly(order[j]);
};

const EXPECT: Record<string, number | null> = { "11": 214, "12": 128, "13": 129, "14": null, "21": null, "22": null, "23": null };
/**
 * the fault each withheld tooth must name. Two kinds exist and they are not the same claim: a boundary that is
 * an open embrasure, and a side whose neighbour was never traced at all, which no tolerance can turn into a
 * contact and which must not be reported as the crowns not touching.
 */
const EXPECT_FAULT: Record<string, string> = {
  "14": "no outline was traced for the neighbour on the distal side",
  "21": "distal boundary is an open embrasure",
  "22": "mesial boundary is an open embrasure",
  "23": "mesial boundary is an open embrasure",
};

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`  FAIL ${m}`);
};
const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log("ROW STATUS GATE  clinical-sample  a width needs two contacts");
console.log("fdi  widest span  rows  row range     state    what the dentist reads");
for (const fdi of ["11", "12", "13", "14", "21", "22", "23"]) {
  const w = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, true);
  const span = widestSpanOf(poly(fdi));
  const state = w.widthPx == null ? "withheld" : "printed";
  console.log(
    `${pad(fdi, 3)}  ${pad(span?.widthPx ?? "-", 11)}  ${pad(w.rows, 4)}  ${pad(w.rowRange ?? "-", 12)}  ${pad(state, 8)} ${w.widthPx != null ? `${w.widthPx} px` : (w.reason ?? "")}`
  );
}

console.log("\nWHAT THE GATE EXPECTS");
for (const [fdi, want] of Object.entries(EXPECT)) {
  const w = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, true);
  if (want == null) {
    if (w.widthPx != null) fail(`${fdi} should withhold its width, got ${w.widthPx} px`);
    const want = EXPECT_FAULT[fdi];
    if (want && !w.reason?.includes(want)) fail(`${fdi} withheld without naming its fault (${want}): ${w.reason}`);
  } else if (w.widthPx !== want) {
    fail(`${fdi} should print ${want} px, got ${w.widthPx}`);
  }
}
console.log(
  `  printed: 11, 12, 13 at 214, 128, 129 px over their own row counts;  withheld: 14 (distal), 21 (distal),\n` +
    `  22 (both), 23 (mesial), each naming the side and the open embrasure.`
);

console.log("\nINJECTION: force the adjacency tolerance to a million columns, so every traced neighbour is a contact");
let lifted = 0;
for (const fdi of ["14", "21", "22", "23"]) {
  const w = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, 1_000_000);
  if (w.widthPx != null) {
    lifted++;
    console.log(`  ${fdi} now prints ${w.widthPx} px with no boundary test, so the adjacency test is what withheld it`);
  } else if (w.reason?.includes("no outline was traced")) {
    console.log(`  ${fdi} still refuses, and correctly: ${w.reason}`);
  } else fail(`${fdi} still refuses for a reason the injection should have lifted: ${w.reason}`);
}
if (lifted !== 2) fail(`the injection lifted ${lifted} refusals, expected 2 (21 and 22); 14 and 23 refuse for a missing outline`);
else console.log("  the two open-embrasure refusals lift; the two missing-neighbour refusals stand, which no tolerance can fix");

console.log("\nTHE ROWS AS A DENTIST READS THEM  (height taken as measured here, so only the width rule is exercised)");
const NAMES: Record<string, string> = { "11": "central", "12": "lateral", "13": "canine", "14": "first premolar", "21": "central", "22": "lateral", "23": "canine" };
console.log("tooth           width        height   W/H       note");
const emptyNote: string[] = [];
for (const fdi of ["11", "12", "13", "14", "21", "22", "23"]) {
  const wd = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, true);
  const cells = toothRowCells({
    fdi: Number(fdi),
    label: NAMES[fdi],
    width: wd,
    height: { state: "ok", px: 100, note: null, sentence: null },
    presence: { state: "present", sentence: null },
    mmPerPx: 0.1,
    calibrated: true,
  });
  if (!cells.note.trim()) emptyNote.push(fdi);
  const empty = [cells.width, cells.height, cells.ratio].filter((c) => !c.trim());
  if (empty.length) fail(`${fdi}: ${empty.length} empty cell(s) in a row that must never render empty`);
  if (/^-|^-$/.test(cells.width) || cells.width === "-") fail(`${fdi}: a dash in a numeric cell`);
  console.log(`  ${pad(fdi, 3)} ${pad(cells.name, 12)} ${pad(cells.width, 12)} ${pad(cells.height, 8)} ${pad(cells.ratio, 8)}  ${cells.note}`);
}
console.log("\n  every cell carries a word or a number, no cell is empty, and no numeric cell carries a dash");
console.log(`  rows whose Note is empty: ${emptyNote.length ? emptyNote.join(", ") : "none"} (a fully measured row has nothing to withhold)`);

console.log("\nTHE SENTENCES, composed from the refused sides mesial first");
for (const fdi of ["14", "21", "22", "23"]) {
  const sideName = (side: "left" | "right") => {
    const i = order.indexOf(fdi);
    const j = side === "left" ? i - 1 : i + 1;
    return j >= 0 && j < order.length ? `${order[j]} ${NAMES[order[j]]}` : undefined;
  };
  const w = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, 2, { left: sideName("left"), right: sideName("right") });
  console.log(`  ${fdi} cell: ${widthCellNote(w)}`);
  console.log(`     ${widthSentence(`${fdi} ${NAMES[fdi]}`, w)}`);
}

console.log("\nTHE DELETED BRANCH CANNOT ARISE: a row never prints a ratio while its height is withheld");
let ratioLeaks = 0;
for (const fdi of ["11", "12", "13", "14", "21", "22", "23"]) {
  const wd = widthFromOutline(poly(fdi), neighbour(fdi, "left"), neighbour(fdi, "right"), Number(fdi), true, true);
  for (const state of ["ok", "withheld", "not_measured"] as const) {
    const cells = toothRowCells({
      fdi: Number(fdi),
      label: NAMES[fdi],
      width: wd,
      height: { state, px: state === "ok" ? 100 : null, note: "reason", sentence: null },
      presence: { state: "present", sentence: null },
      mmPerPx: 0.1,
      calibrated: true,
    });
    if (state !== "ok" && cells.ratio !== "withheld") {
      ratioLeaks++;
      fail(`${fdi} with height ${state} prints a ratio (${cells.ratio}), which the deleted branch used to flag`);
    }
    if (state !== "ok" && !cells.note.includes("height withheld")) fail(`${fdi} with height ${state} has no height reason in its Note`);
  }
}
console.log(`  ${ratioLeaks === 0 ? "no row prints a ratio with a withheld height, so the branch's case cannot arise" : `${ratioLeaks} leaks`}`);

console.log("\nTHE SHORT WORDS: the renderer's old cause word is fed in deliberately, to show the cell does not carry it");
for (const state of ["withheld", "not_measured"] as const) {
  const cells = toothRowCells({
    fdi: 13,
    label: "13 canine",
    width: widthFromOutline(poly("13"), neighbour("13", "left"), neighbour("13", "right"), 13, true),
    height: { state, px: null, note: "gum margin read on the wrong structure", sentence: null },
    presence: { state: "present", sentence: null },
    mmPerPx: 0.1,
    calibrated: true,
  });
  console.log(`  height ${state}: "${cells.note}"`);
  // The withheld case must name only what is known. The cause word the renderer used to return is fed in above and must
  // not survive into the cell, because it contradicts the long reason in the same cell.
  if (state === "withheld" && /wrong structure|neck/i.test(cells.note)) fail(`the withheld Note carries a cause the app disclaims: "${cells.note}"`);
  if (state === "withheld" && !/out of proportion/.test(cells.note)) fail(`the withheld Note does not say out of proportion: "${cells.note}"`);
  // THE NOTE STATES THE RULE'S DECISION, NOT A CAUSE IT CANNOT SEE. It read "gum margin not placed at the neck", a claim
  // about the photo that is false at a tooth whose own margin was placed: the case withholds every height when the margin was
  // placed at too few teeth to trust one, and that decision reaches a tooth that would have stood alone. The note now says
  // what the case-level rule decided. Whether one placed margin should be enough for its own tooth is the dentist's call.
  if (state === "not_measured" && !/too few teeth/.test(cells.note)) fail(`the not-measured Note does not state the case-level decision: "${cells.note}"`);
  if (state === "not_measured" && /not placed at the neck/.test(cells.note)) fail(`the not-measured Note asserts a per-tooth cause the case-level rule cannot see: "${cells.note}"`);
}

// THE STATE WORD OUTRANKS THE ROW'S EXISTENCE. A tooth whose contour was found and then refused by the identity check has a
// traced row and no verified number. The table used to read that as "measured" because the traced-row branch came first, and
// printed a width for a tooth the report, the footer and the design card all withhold (tooth 13 on clinical-sample).
const stateCases: [string, unknown, boolean, string][] = [
  ["a withheld identity with a traced row", { withheld: "unverified", reason: "x" }, true, "refused"],
  ["a withheld identity with no traced row", { withheld: "unverified", reason: "x" }, false, "refused"],
  ["a verified identity with a traced row", { value: { iou: 0.9 } }, true, "measured"],
  ["no contour, box present", { notMeasured: "no_contour", reason: "x" }, false, "no_contour"],
  ["nothing in the slot", { notMeasured: "no_detection", reason: "x" }, false, "no_detection"],
];
for (const [name, identity, hasRow, want] of stateCases) {
  const got = rowStateOf(identity, hasRow);
  console.log(`  state: ${name} -> ${got}`);
  if (got !== want) fail(`the row state for ${name} is ${got}, not ${want}`);
}

// A MILLIMETRE CELL NEEDS A CALIPER. On an assumed scale the width cell prints pixels, which is what the column header and
// the caption say; "mm (assumed)" under a "Width px" heading put a millimetre in a pixel column.
{
  // 11 has a contact on both sides, so the cell carries a number and the unit rule is actually exercised.
  const w = widthFromOutline(poly("11"), neighbour("11", "left"), neighbour("11", "right"), 11, false);
  const cells = (calibrated: boolean, mmPerPx: number | null) => toothRowCells({ fdi: 11, label: "Central", width: w, height: { state: "not_measured", px: null, note: null, sentence: null }, presence: { state: "present", sentence: null }, mmPerPx, calibrated });
  const uncal = cells(false, 8.5 / 170).width, cal = cells(true, 8.5 / 170).width;
  console.log(`  width cell: uncalibrated "${uncal}", calibrated "${cal}"`);
  if (w.widthPx != null) {
    if (!/ px$/.test(uncal)) fail(`an uncalibrated width cell prints "${uncal}", which is not pixels`);
    if (!/ mm \(caliper calibrated\)$/.test(cal)) fail(`a calibrated width cell prints "${cal}", which does not name the caliper`);
  }
}

// ONE AUTHORITY FOR WHETHER A NUMBER MAY BE PRINTED. The row state decides first and outranks everything; a measured row whose
// width was withheld says so in the table's own width note; and the export asks this, not "was a form drawn".
{
  const measured11 = widthFromOutline(poly("11"), neighbour("11", "left"), neighbour("11", "right"), 11, false);
  const open21 = widthFromOutline(poly("21"), neighbour("21", "left"), neighbour("21", "right"), 21, false);
  console.log(`  number state: 11 measured -> ${JSON.stringify(numberStateOf(undefined, true, measured11))}`);
  console.log(`  number state: 21 withheld identity -> ${JSON.stringify(numberStateOf({ withheld: "not_detected" }, true, measured11))}`);
  console.log(`  number state: 12 no contour -> ${JSON.stringify(numberStateOf({ notMeasured: "no_contour" }, false, null))}`);
  console.log(`  number state: 21 open embrasure -> ${JSON.stringify(numberStateOf(undefined, true, open21))}`);
  if (measured11.widthPx != null && !numberStateOf(undefined, true, measured11).ok) fail("a measured width with two contacts does not print a number");
  // a withheld identity is not rescued by having a traced row: the row state wins on the surface that prints the number
  if (numberStateOf({ withheld: "not_detected" }, true, measured11).ok) fail("a traced row put a number back on a withheld tooth");
  if (numberStateOf({ withheld: "not_detected" }, true, measured11).reason !== "not found") fail("a not-detected tooth does not say so in the table's own word");
  if (numberStateOf({ notMeasured: "no_contour" }, false, null).reason !== "outline not confirmed") fail("a tooth with no contour does not say 'outline not confirmed'");
  if (open21.widthPx == null) {
    const ns = numberStateOf(undefined, true, open21);
    if (ns.ok) fail("an open embrasure printed a width");
    // the same words the table prints: not a second sentence for the same fact
    if (ns.reason !== widthCellNote(open21)) fail(`the withheld reason is "${ns.reason}", not the table's "${widthCellNote(open21)}"`);
  }
  // the whole case in one pass, from the same three inputs the table's rows use
  const fdis = Object.keys(trace).map(Number);
  const states = numberStatesForCase({
    teeth: fdis.map((fdi) => ({ fdi, real: poly(String(fdi)), boxed: true })),
    identities: fdis.map((fdi) => ({ fdi, identity: undefined })),
    tracedFdis: fdis,
  });
  const okFdis = [...states.entries()].filter(([, v]) => v.ok).map(([f]) => f).sort((a, b) => a - b);
  const withheldFdis = [...states.entries()].filter(([, v]) => !v.ok).map(([f]) => f).sort((a, b) => a - b);
  console.log(`  case states: measured ${okFdis.join(",")} / withheld ${withheldFdis.join(",")}`);
  if (states.size !== fdis.length) fail(`the case pass covers ${states.size} teeth, not the ${fdis.length} the trace carries`);
  if (!withheldFdis.length) fail("every tooth in the sample printed a width, which the width gate says is false");
  if (withheldFdis.some((f) => !/^width withheld/.test(states.get(f)!.reason ?? ""))) fail("a withheld width does not name its side");
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nrow status gate passes");
process.exit(failures ? 1 : 0);

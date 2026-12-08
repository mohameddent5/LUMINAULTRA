/**
 * What the port changes, per tooth, and two independent witnesses that can disagree with it.
 *
 * BEFORE is what the app computes today: the crown's top is the mask's top row, so crown height is the contour
 * box's height. AFTER is the port's margin row for the same tooth.
 *
 * WITNESS 1, the drawing: the drawing's cervical points come from the margin trace column by column, never from
 * the mask, so after the port the app's crown top per tooth must equal the trace's row at that tooth's centre
 * column. Any disagreement of more than a row is a finding about one of the two, not a rounding difference.
 *
 * WITNESS 2, the published ratio band: crownHeight.ts:22 carries Gallucci 2003's width/height band, ideal 0.75 to
 * 0.85 with a natural population band of 0.86 to 0.92. It never saw this code. The question is whether the
 * corrected heights move the ratios toward that band or away from it.
 *
 * THE FULL CORRECTION also needs the incisal end, which the mask gets wrong in both directions: the box runs 4 to
 * 7 px past the line on the four teeth with a line, and stops 29 and 38 px short on the canines. Those rows are
 * the renderer's, from crown-dimensions-9537d200.txt, and are printed as their own table so the port's own effect
 * is not mixed with an end it does not touch.
 */
import { readFileSync } from "node:fs";
import { gumMargin } from "../client/src/lib/gumMargin";

const dir = process.argv[2] ?? "/tmp/frames";
const meta = JSON.parse(readFileSync(`${dir}/clinical-sample.json`, "utf8")) as { w: number; h: number };
const px = new Uint8ClampedArray(readFileSync(`${dir}/clinical-sample.rgba`));
const trace = JSON.parse(readFileSync("script/data/gum-margin-trace.json", "utf8")) as Record<
  string,
  { X0: number; X1: number; top: number; bot: number; curve: Record<string, number> }
>;

/**
 * crown-dimensions-9537d200.txt: width median, the incisal row, and its grade.
 *
 * 23's row is 355, not the 323 this table carried before. 323 was the older table's clip-check line, and a
 * pixel read superseded it: the crown's edge sits at 351 on the flanks and 363 at the cusp tip, and the
 * renderer's per-column trace gives a median of 355 over the 67 of 145 columns that clear the fall
 * threshold. The earlier run of this script reported 23's ratio against 323 and is superseded by this one.
 */
const PUBLISHED: Record<string, { width: number; line: number | null; grade: string }> = {
  "11": { width: 224, line: 417, grade: "solid" },
  "21": { width: 222, line: 405, grade: "solid" },
  "12": { width: 128, line: 385, grade: "provisional" },
  "13": { width: 127, line: 384, grade: "provisional" },
  "14": { width: 74, line: 347, grade: "provisional" },
  "22": { width: 109, line: null, grade: "refused" },
  "23": { width: 165, line: 355, grade: "provisional" },
};
const IDEAL: [number, number] = [0.75, 0.85];

const med = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : NaN);

console.log("BEFORE AND AFTER, clinical-sample, crown height in rows and width/height both ways");
console.log("width is the renderer's median dark-line width (crown-dimensions-9537d200.txt); ideal band 0.75-0.85");
console.log("fdi  mask top  port margin  height before  height after  W/H before  W/H after   band");
const rowsOut: string[] = [];
for (const fdi of Object.keys(trace).sort((a, b) => Number(b) - Number(a))) {
  const t = trace[fdi];
  const accepted: number[] = [];
  for (const xs of Object.keys(t.curve)) {
    const r = gumMargin(px, meta.w, meta.h, Number(xs), t.top, t.bot);
    if (r.ok) accepted.push(r.row);
  }
  const margin = med(accepted);
  const hBefore = t.bot - t.top;
  const hAfter = t.bot - margin;
  const w = PUBLISHED[fdi].width;
  const rBefore = w / hBefore;
  const rAfter = w / hAfter;
  const inBand = (v: number) => (v >= IDEAL[0] && v <= IDEAL[1] ? "in" : "out");
  const pad = (v: string | number, n: number) => String(v).padStart(n);
  console.log(
    `${pad(fdi, 3)} ${pad(t.top, 9)} ${pad(Number.isNaN(margin) ? "-" : margin, 12)} ${pad(hBefore, 14)} ${pad(Number.isNaN(hAfter) ? "-" : hAfter, 13)} ${pad(rBefore.toFixed(2), 12)} ${pad(rAfter.toFixed(2), 11)}   ${inBand(rBefore)} -> ${inBand(rAfter)}`
  );
  rowsOut.push(`${fdi} ${(Math.abs(rAfter - 0.78)).toFixed(3)} ${(Math.abs(rBefore - 0.78)).toFixed(3)}`);
}
const closer = rowsOut.filter((r) => Number(r.split(" ")[1]) < Number(r.split(" ")[2])).length;
const farther = rowsOut.filter((r) => Number(r.split(" ")[1]) > Number(r.split(" ")[2])).length;
console.log(`  ratios closer to the band's centre after the port: ${closer} of ${rowsOut.length}; farther: ${farther}`);

console.log("\nWITNESS 1  the drawing's cervical row, at each tooth's centre column, against the port");
console.log("fdi  centre col  drawing row (trace)  port row  d  port verdict");
let disagree = 0;
for (const fdi of Object.keys(trace).sort((a, b) => Number(b) - Number(a))) {
  const t = trace[fdi];
  const x = Math.round((t.X0 + t.X1) / 2);
  const want = t.curve[String(x)];
  const r = gumMargin(px, meta.w, meta.h, x, t.top, t.bot);
  const got = r.ok ? r.row : null;
  const d = want !== undefined && got !== null ? got - want : null;
  if (d !== null && Math.abs(d) > 1) disagree++;
  const pad = (v: string | number, n: number) => String(v).padStart(n);
  console.log(
    `${pad(fdi, 3)} ${pad(x, 11)} ${pad(want ?? "-", 19)} ${pad(got ?? "-", 9)} ${pad(d ?? "-", 3)}  ${r.ok ? "accepted" : `refused: ${r.reason}`}`
  );
}
console.log(`  columns disagreeing by more than one row: ${disagree}`);

console.log("\nTHE FULL CORRECTION, both ends, using the renderer's incisal line (crown-dimensions-9537d200.txt)");
console.log("fdi  mask top  margin  line  height = line - margin  H/W (renderer)  box height  box H/W  grade");
for (const fdi of Object.keys(PUBLISHED).sort((a, b) => Number(b) - Number(a))) {
  const p = PUBLISHED[fdi];
  const t = trace[fdi];
  const accepted: number[] = [];
  for (const xs of Object.keys(t.curve)) {
    const r = gumMargin(px, meta.w, meta.h, Number(xs), t.top, t.bot);
    if (r.ok) accepted.push(r.row);
  }
  const margin = med(accepted);
  const boxH = t.bot - t.top;
  const pad = (v: string | number, n: number) => String(v).padStart(n);
  if (p.line === null) {
    console.log(`${pad(fdi, 3)} ${pad(t.top, 9)} ${pad(Number.isNaN(margin) ? "-" : margin, 7)} ${pad("-", 5)} ${pad("no incisal line", 23)} ${pad("-", 16)} ${pad(boxH, 11)} ${pad((p.width / boxH).toFixed(2), 8)}  ${p.grade}`);
    continue;
  }
  const h = p.line - margin;
  console.log(
    `${pad(fdi, 3)} ${pad(t.top, 9)} ${pad(Number.isNaN(margin) ? "-" : margin, 7)} ${pad(p.line, 5)} ${pad(h, 23)} ${pad((p.width / h).toFixed(2), 16)} ${pad(boxH, 11)} ${pad((p.width / boxH).toFixed(2), 8)}  ${p.grade}`
  );
}

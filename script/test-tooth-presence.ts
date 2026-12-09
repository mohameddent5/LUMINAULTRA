/**
 * The presence gate: a label whose region is not in the arch is marked absent, on every frame.
 *
 * WHAT IT PROVES. That the absence refusal catches the case that actually happened, the upper left lateral
 * on clinical-sample, whose empty label was filled with a mandibular incisor; and that it does not fire on
 * the other five frames, where the same label sits on a real lateral. A test that only fired on the frame it
 * was written from would prove nothing about the next one, so the negative half matters as much as the
 * positive half and both are asserted here.
 *
 * THE RULE'S LOGIC IS ALSO TESTED DIRECTLY, on three hand-made cases, because a frame cannot show that the
 * conjunction is doing the work rather than one half alone: both halves failing must mark a tooth absent,
 * and either half alone must not. Without those three cases the gate would pass just as happily on a rule
 * that fired on overlap alone, which would refuse real teeth whose outlines run over a neighbour.
 *
 * Frame data is the contour dumps in /downloads, one per frame, each carrying the traced polygons per fdi.
 */
import { readFileSync } from "node:fs";
import { overlapCols, toothPresence, type Box, type PresenceNeighbour } from "../client/src/lib/toothPresence";

interface Dump {
  frames: Array<{ frame?: string; source?: string; sourceWidth?: number; sourceHeight?: number; teeth: Array<{ fdi: number; points: [number, number][] }> }>;
}

const FILES = [
  "/downloads/contours-clinical-sample-a17eb0b.json",
  "/downloads/contours-20261207-a17eb0b.json",
  "/downloads/contours-img1-a17eb0b.json",
  "/downloads/contours-img2-a17eb0b.json",
  "/downloads/contours-img3-a17eb0b.json",
  "/downloads/contours-synthetic-20px-per-mm-a17eb0b.json",
];

const boxOf = (points: [number, number][]): Box => ({
  x0: Math.min(...points.map((p) => p[0])),
  x1: Math.max(...points.map((p) => p[0])),
  y0: Math.min(...points.map((p) => p[1])),
  y1: Math.max(...points.map((p) => p[1])),
});

/** Adjacent in the arch means same quadrant and one apart; 14 and 21 are not neighbours. */
const adjacent = (a: number, b: number) => a !== b && Math.floor(a / 10) === Math.floor(b / 10) && Math.abs(a - b) === 1;

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`  FAIL ${m}`);
};
const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log("THE RULE'S LOGIC, three hand-made cases, so the conjunction is shown to be doing the work");
const A: Box = { x0: 0, x1: 100, y0: 0, y1: 100 };
const cases: Array<{ name: string; box: Box; neighbours: PresenceNeighbour[]; expect: "present" | "not_verified" }> = [
  { name: "both halves fail", box: { x0: 60, x1: 160, y0: 0, y1: 100 }, neighbours: [{ fdi: 21, box: { x0: 0, x1: 90, y0: 0, y1: 100 } }, { fdi: 23, box: { x0: 220, x1: 320, y0: 0, y1: 100 } }], expect: "not_verified" },
  { name: "overlap only", box: { x0: 60, x1: 160, y0: 0, y1: 100 }, neighbours: [{ fdi: 21, box: { x0: 0, x1: 70, y0: 0, y1: 100 } }, { fdi: 23, box: { x0: 160, x1: 260, y0: 0, y1: 100 } }], expect: "present" },
  { name: "clearance only", box: { x0: 120, x1: 220, y0: 0, y1: 100 }, neighbours: [{ fdi: 21, box: { x0: 0, x1: 60, y0: 0, y1: 100 } }, { fdi: 23, box: { x0: 280, x1: 380, y0: 0, y1: 100 } }], expect: "present" },
];
for (const c of cases) {
  const got = toothPresence({ fdi: 22, box: c.box, neighbours: c.neighbours, frameBaseline: 1 });
  const ok = got.state === c.expect;
  console.log(
    `  ${pad(c.name, 17)} shared ${pad(got.sharedCols, 4)}  clear ${pad(got.clearCols, 4)}  limit ${pad(got.limitCols, 4)}  -> ${pad(got.state, 7)} expected ${c.expect}${ok ? "" : "   <-- WRONG"}`
  );
  if (!ok) fail(`hand-made case "${c.name}" gave ${got.state}, expected ${c.expect}`);
}
void A;

console.log("\nEVERY FRAME, every tooth, the region its label sits on");
console.log("frame                          tooth  own width  shared  clear  limit  verdict");
const results = new Map<string, Map<number, string>>();
for (const file of FILES) {
  const dump = JSON.parse(readFileSync(file, "utf8")) as Dump;
  const fr = dump.frames[0];
  const boxes = new Map<number, Box>();
  for (const t of fr.teeth) boxes.set(t.fdi, boxOf(t.points));
  const name = (fr.frame ?? fr.source ?? file).split("/").pop() ?? file;
  const per = new Map<number, string>();
  const order = [...boxes.keys()].sort((a, b) => b - a);
  for (const fdi of order) {
    const neighbours: PresenceNeighbour[] = [];
    for (const other of boxes.keys()) {
      if (!adjacent(fdi, other)) continue;
      neighbours.push({ fdi: other, box: boxes.get(other) as Box });
    }
    /**
     * The frame's own habit: the MEDIAN absolute overlap among its other adjacent pairs, not the largest.
     * The largest is the wrong statistic here because on clinical-sample the pair that would set it, 22 with
     * 23 at 69 columns, is the anomaly under test: letting it raise the bar for every other tooth is the
     * defect measuring itself. The pairs that do not involve the tooth under test are the frame's habit.
     */
    const others: number[] = [];
    const keys = [...boxes.keys()];
    for (const a of keys) {
      for (const b of keys) {
        if (b <= a || a === fdi || b === fdi || !adjacent(a, b)) continue;
        others.push(Math.abs(overlapCols(boxes.get(a) as Box, boxes.get(b) as Box)));
      }
    }
    others.sort((x, y) => x - y);
    const baseline = others.length ? others[Math.floor(others.length / 2)] : 0;
    const p = toothPresence({ fdi, box: boxes.get(fdi) as Box, neighbours, frameBaseline: baseline });
    per.set(fdi, p.state);
    console.log(
      `${pad(name.slice(0, 29), 30)} ${pad(fdi, 5)} ${pad(Math.round((boxes.get(fdi) as Box).x1 - (boxes.get(fdi) as Box).x0), 10)} ${pad(p.sharedCols, 7)} ${pad(p.clearCols, 6)} ${pad(p.limitCols, 6)}  ${p.state}`
    );
    if (p.state !== "present") console.log(`      ${p.reason}`);
  }
  results.set(name, per);
}

console.log("\nWHAT THE GATE EXPECTS");
/** the frame and teeth where the label must come back outline not confirmed rather than present */
const ABSENT: Record<string, number[]> = { "clinical-sample.png": [22] };
/** a frame where the arithmetic lands inside its own resolution, so the gate expects no verdict */
const UNDETERMINED: Record<string, number[]> = { "img1.png": [22] };
for (const [frame, per] of results) {
  const want = ABSENT[frame] ?? [];
  const unsure = UNDETERMINED[frame] ?? [];
  for (const [fdi, state] of per) {
    const shouldBeAbsent = want.includes(fdi);
    const shouldBeUndetermined = unsure.includes(fdi);
    const expected = shouldBeAbsent ? "not_verified" : shouldBeUndetermined ? "undetermined" : "present";
    if (state !== expected) fail(`${frame}: ${fdi} should be ${expected}, got ${state}`);
  }
  console.log(
    `  ${pad(frame.slice(0, 29), 30)} outline not confirmed: ${want.length ? want.join(", ") : "none"}   undetermined: ${unsure.length ? unsure.join(", ") : "none"}`
  );
}
console.log(failures ? `\n${failures} FAILURE(S)` : "\npresence gate passes");
process.exit(failures ? 1 : 0);

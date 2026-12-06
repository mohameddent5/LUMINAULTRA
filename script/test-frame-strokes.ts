/**
 * frameStrokes.ts, asserted on a synthetic frame whose stroke columns are known by construction.
 *
 * The synthetic frame is built here, not photographed: no patient data, and the expected candidates are arithmetic
 * rather than a measurement to agree with. It reproduces the two features the port depends on - his convention of two
 * contact strokes bracketing one embrasure a few pixels apart, and an incisal stroke with a gap in it - so the
 * clustering gap and the mark detector are exercised the way a real plate exercises them.
 *
 * What this does NOT establish: that the port agrees with `script/shape_select.py` on a real plate. That comparison
 * needs a frame, and frames are patient data and stay out of the repository. It is the next check to run by hand on a
 * labelled plate.
 */
import { candidateBoundaries, columnMedian, edgeLowerBound, incisalProfile, marks, strokeMasks } from "../client/src/lib/frameStrokes";
import { enumerateSubsetsPruned } from "../client/src/lib/shapeSelect";

const W = 460;
const H = 320;

type Px = [number, number, number];

function frame(skip = -1): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4);
  const skin: Px = [201, 152, 132];
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    data[p] = skin[0];
    data[p + 1] = skin[1];
    data[p + 2] = skin[2];
    data[p + 3] = 255;
  }
  const put = (x: number, y: number, c: Px) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = (y * W + x) * 4;
    data[p] = c[0];
    data[p + 1] = c[1];
    data[p + 2] = c[2];
    data[p + 3] = 255;
  };
  const BLUE: Px = [40, 80, 235];
  const RED: Px = [205, 30, 45];
  // seven embrasure boundaries, each marked the way he marks one: two strokes a few pixels apart
  const groups = [60, 115, 170, 228, 280, 330, 382];
  groups.forEach((g, gi) => {
    if (gi === skip) return;
    for (const x0 of [g, g + 8]) {
      for (let dx = -1; dx <= 1; dx++) for (let y = 120; y < 220; y++) put(x0 + dx, y, BLUE);
    }
  });
  // the incisal stroke, with a gap at x 160: a mark the detector must find
  for (let x = 100; x < 140; x++) for (let dy = -1; dy <= 1; dy++) put(x, 280 + dy, RED);
  for (let x = 180; x < 220; x++) for (let dy = -1; dy <= 1; dy++) put(x, 280 + dy, RED);
  return data;
}

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
}

const data = frame();
const masks = strokeMasks(data, W, H);
const res = candidateBoundaries(masks);

// the two strokes of one bracket sit 8 px apart, so a gap of a few pixels keeps them together and nothing else
const expected = [64, 119, 174, 232, 284, 334, 386];
check("seven boundaries found", res.candidates.length === 7, `got ${res.candidates.length}: ${res.candidates.map((x) => x.toFixed(1)).join(", ")}`);
check(
  "each boundary is the centre of its bracket",
  res.candidates.length === expected.length && res.candidates.every((x, i) => Math.abs(x - expected[i]) <= 2),
  `got ${res.candidates.map((x) => x.toFixed(1)).join(", ")} want ${expected.join(", ")}`,
);
check("contact clusters counted from blue alone", res.contactClusters === 7, `got ${res.contactClusters}`);
check("no fill invented on an even arch", res.fillsAdded === 0, `got ${res.fillsAdded}`);
check("black strokes reported as not read", res.blackNotRead === true);
check("clustering gap is a few pixels", res.gapPx > 3 && res.gapPx < 20, `got ${res.gapPx}`);

// the incisal stroke's own marks: the gap at 160, and nothing invented inside a continuous run
const redMarks = marks(columnMedian(masks.red, W, H));
check("the gap in the incisal stroke is a mark", redMarks.some((x) => Math.abs(x - 160) <= 2), `marks ${redMarks.map((x) => x.toFixed(1)).join(", ")}`);

const incisal = incisalProfile(masks);
const has = (x: number) => !Number.isNaN(incisal[x]);
check("incisal stroke present where drawn", has(110) && has(200));
check("incisal stroke absent across the gap", !has(160));
check("incisal stroke absent off the stroke", !has(60) && !has(400));
// the edge test looks one way only: the stroke starting at x 100 makes a boundary there the edge of the arch on its
// left, and does not make a boundary inside the stroke an edge, because the stroke continues on both sides of it
check("the side with no stroke outside it is the edge", edgeLowerBound(incisal, 100, "left") === true);
check("the inner side of the same boundary is not an edge", edgeLowerBound(incisal, 100, "right") === false);
check("a boundary the stroke passes through is not an edge", edgeLowerBound(incisal, 200, "left") === false && edgeLowerBound(incisal, 200, "right") === false);

// a frame with no strokes must produce no candidates rather than a guess
const blank = new Uint8ClampedArray(W * H * 4).fill(255);
const none = candidateBoundaries(strokeMasks(blank, W, H));
check("a frame with no strokes yields no candidates", none.candidates.length === 0, `got ${none.candidates.length}`);

// one boundary is not an arch: the search needs seven
const single = new Uint8ClampedArray(W * H * 4).fill(255);
for (let y = 100; y < 200; y++) for (let x = 200; x < 206; x++) {
  const p = (y * W + x) * 4;
  single[p] = 40;
  single[p + 1] = 80;
  single[p + 2] = 235;
  single[p + 3] = 255;
}
const one = candidateBoundaries(strokeMasks(single, W, H));
check("a single stroke yields a single candidate", one.candidates.length === 1, `got ${one.candidates.length}`);


// THE CASE A STRANGER'S PHOTOGRAPH WILL EXERCISE CONSTANTLY: a boundary missing in the middle of the arch. The reader
// must find six boundaries and stop, and the page must take its not-visible path rather than spacing the missing one in
// from its neighbours. This is the case where inventing a boundary would look like a better product and be a lie.
const MISSING = 3;
const gapCentre = 232;
const holed = candidateBoundaries(strokeMasks(frame(MISSING), W, H));
check("a frame missing one boundary yields six candidates", holed.candidates.length === 6, `got ${holed.candidates.length}`);
check(
  "the missing boundary is not invented from its neighbours",
  holed.candidates.every((x) => Math.abs(x - gapCentre) > 40),
  `candidates ${holed.candidates.map((x) => x.toFixed(1)).join(", ")}`,
);
// the page's rule, asserted here rather than only in the page: six boundaries cannot bound six teeth
check("six boundaries do not reach the measurement path", holed.candidates.length < 7);
const holedSet = enumerateSubsetsPruned(holed.candidates, W);
check("no arrangement exists to print", holedSet.length === 0, `got ${holedSet.length}`);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nframeStrokes: all checks passed on the synthetic frame");

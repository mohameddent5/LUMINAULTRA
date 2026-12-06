/**
 * The passing path: a frame where every contact is placeable, so the page prints a full answer.
 *
 * Nothing here is a patient photograph. The frame is drawn from the papers' own proportions: six crowns whose widths
 * are the published means (8, 7, 9, 9, 7, 8 mm) at 14 px/mm, one crown height of 160 px, straight-sided, with a narrow
 * dark gap between each pair and dark above and below. It is the picture a good capture would give, and its purpose is
 * to prove the pass path is reachable at all: detection places seven contacts, none of them under a lip, and the width
 * search finds an arrangement. If this frame stopped passing, the page could only ever refuse, and that is the finding
 * to report rather than a test to loosen.
 */
import { detectBoundaries } from "../client/src/lib/detectEdges";
import { PROFILE, enumerateSubsets, RANGES } from "../client/src/lib/shapeSelect";

const W = 960;
const H = 620;
const K = 10; // px per mm
const CROWN_H = 120;
const GAP = 6;
const TOP = 200;

/** Deterministic speckle, so the frame is reproducible and still has the fine texture every photograph has. */
function speckle(x: number, y: number, amp: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (((h ^ (h >>> 16)) >>> 0) % (2 * amp + 1)) - amp;
}

function drawFrame(lipCut = false): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, r: number, g: number, b: number) => {
    const p = (y * W + x) * 4;
    buf[p] = r;
    buf[p + 1] = g;
    buf[p + 2] = b;
    buf[p + 3] = 255;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = speckle(x, y, 6);
    put(x, y, 96 + n, 60 + n, 62 + n); // a dark mouth
  }
  const widths = PROFILE.map((mm) => Math.round(mm * K));
  const total = widths.reduce((a, v) => a + v, 0) + GAP * (widths.length - 1);
  let x = Math.round((W - total) / 2);
  for (let i = 0; i < widths.length; i++) {
    for (let y = TOP; y < TOP + CROWN_H; y++) {
      // a real crown is not a flat block: it is brighter at the incisal end, which is what gives it contrast with its
      // own surroundings when the mask looks at a window a few tooth-heights wide
      const shade = 1 - 0.18 * ((y - TOP) / CROWN_H);
      for (let dx = 0; dx < widths[i]; dx++) {
        const n = speckle(x + dx, y, 12);
        put(x + dx, y, Math.round(232 * shade) + n, Math.round(224 * shade) + n, Math.round(196 * shade) + n);
      }
    }
    x += widths[i];
    if (i < widths.length - 1) {
      for (let y = TOP; y < TOP + CROWN_H; y++) for (let dx = 0; dx < GAP; dx++) put(x + dx, y, 40, 26, 28); // the contact
      x += GAP;
    }
  }
  if (lipCut) {
    // the corner of the mouth covers the outer quarter of the last crown: the enamel that is left there is a sliver, and
    // the page has to call that contact unplaceable instead of measuring a width off it
    const lastX1 = x - 0;
    const lastW = widths[widths.length - 1];
    for (let yy = TOP + 26; yy < TOP + CROWN_H; yy++) {
      for (let xx = lastX1 - Math.round(0.25 * lastW); xx < lastX1; xx++) put(xx, yy, 96, 60, 62);
    }
  }
  return buf;
}

const frame = drawFrame();
const det = detectBoundaries(frame, W, H);
const fail: string[] = [];
if (!(det.boundaries.length >= 7)) fail.push(`expected at least seven contacts, got ${det.boundaries.length}`);
if (det.unplaceable.length) fail.push(`expected no contact under the lip, got ${det.unplaceable.length} marked unplaceable`);
if (!/candidate contacts/.test(det.note)) fail.push(`the note does not say what it found: ${det.note}`);

const subsets = det.boundaries.length >= 7 ? enumerateSubsets(det.boundaries, W) : [];
if (!subsets.length) fail.push("no arrangement of the detected contacts fits the published ranges: the passing path is unreachable");
if (subsets.length) {
  const best = subsets[0];
  for (let i = 0; i < 6; i++) {
    const band = RANGES[["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"][i]];
    if (band && (best.mm[i] < band[0] || best.mm[i] > band[1])) {
      fail.push(`tooth ${i + 1} came out ${best.mm[i].toFixed(2)} mm, outside the published ${band[0]}-${band[1]}`);
    }
  }
}

// the other path: the same frame with the lip across the outer quarter of the last crown
const cut = detectBoundaries(drawFrame(true), W, H);
if (cut.unplaceable.length !== 1) {
  fail.push(`expected exactly one contact under the lip on the cut frame, got ${cut.unplaceable.length}`);
} else if (cut.unplaceable[0] !== cut.boundaries[cut.boundaries.length - 1]) {
  fail.push(`the unplaceable contact on the cut frame is ${cut.unplaceable[0]}, not the outer end ${cut.boundaries[cut.boundaries.length - 1]}`);
}

if (fail.length) {
  console.error("test-detect: FAIL");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
console.log(
  `test-detect: ok - ${det.boundaries.length} contacts, ${det.unplaceable.length} unplaceable, ${subsets.length} arrangement(s), widths ${subsets[0].mm.map((v) => v.toFixed(2)).join(" ")} mm; cut frame: ${cut.unplaceable.length} unplaceable of ${cut.boundaries.length} contacts`,
);

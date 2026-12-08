/**
 * The wall gate, on synthetic frames where the answer is known before the detector is asked.
 *
 * The point of the gate is that a crown's width is verified only when BOTH walls are contact-class. So the fixtures are built to
 * fail in the ways that matter: a dark valley (a contact), a bright streak (a highlight that agrees perfectly with its neighbour
 * and is still not a boundary), a flat field, a luma step with no dip at all, a step sitting beside a stronger edge, and a dip too
 * weak to clear the noise floor. A threshold that has to be tuned to pass a real frame cannot pass these, because these have no
 * tolerance in them.
 */
import { findWalls, crownGate, gateSummary, CONTRAST_FLOOR, verticalGradient } from "../client/src/lib/wallDetect";

const W = 400, H = 200;
const ENAMEL = 200, BG = 100;

type Spec = { at: Record<number, number>; left?: number; right?: number; width?: number };
/** A frame with one crown whose contour spans x 140..260, so the two walls are searched around 150 and 250. */
function frame(spec: Spec) {
  const gray = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = BG;
    if (x >= 100 && x <= 300) v = ENAMEL;
    // A step: the enamel to the left of the column is darker than the enamel to the right.
    if (spec.left !== undefined && x >= 100 && x < 150) v = spec.left;
    if (spec.right !== undefined && x >= 150 && x <= 300) v = spec.right;
    gray[y * W + x] = v;
  }
  for (const [xs, v] of Object.entries(spec.at)) for (let y = 0; y < H; y++) gray[y * W + Number(xs)] = v;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < lum.length; i++) lum[i] = gray[i];
  const gy = verticalGradient({ data: gray, width: W, height: H });
  const pts = [
    { x: 140, y: 60 }, { x: 260, y: 60 }, { x: 260, y: 140 }, { x: 140, y: 140 }, { x: 140, y: 60 },
  ];
  return findWalls(11, pts, gy, W, H, lum, 150, 250);
}

let fails = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: got ${JSON.stringify(got)}${ok ? "" : ` want ${JSON.stringify(want)}`}`);
};

// 1. Two dark valleys between bright enamel: a contact on both sides, so the crown verifies.
{
  const w = frame({ at: { 150: 120, 250: 120 } });
  console.log(`\nvalley/valley  left ${w.left.wallClass} (${w.left.why}) | right ${w.right.wallClass} (${w.right.why})`);
  check("valley left", w.left.wallClass, "contact");
  check("valley right", w.right.wallClass, "contact");
  check("valley/valley verifies", crownGate([w])[0].verified, true);
  console.log("  ", gateSummary(crownGate([w])).line);
}

// 2. Two bright ridges: the classic specular streak. Both walls agree with each other and neither is a boundary.
{
  const w = frame({ at: { 150: 250, 250: 250 } });
  console.log(`\nridge/ridge    left ${w.left.wallClass} (${w.left.why}) | right ${w.right.wallClass} (${w.right.why})`);
  check("ridge left", w.left.wallClass, "rejected");
  check("ridge right", w.right.wallClass, "rejected");
  check("ridge/ridge refuses", crownGate([w])[0].verified, false);
  console.log("  ", gateSummary(crownGate([w])).line);
}

// 3. Flat enamel: no edge at all. The honest answer is that the frame does not carry the boundary.
{
  const w = frame({ at: {} });
  console.log(`\nflat           left ${w.left.wallClass} (${w.left.why}) | right ${w.right.wallClass} (${w.right.why})`);
  check("flat left", w.left.wallClass, "none");
  check("flat right", w.right.wallClass, "none");
  check("flat refuses", crownGate([w])[0].verified, false);
}

// 4. One crown brighter than its neighbour: a sustained step, no dip. Step-class, and it cannot verify a width on its own.
{
  const w = frame({ at: {}, left: 160, right: 210 });
  console.log(`\nstep/valley    left ${w.left.wallClass} (${w.left.why}) | right ${w.right.wallClass} (${w.right.why})`);
  check("step left", w.left.wallClass, "step");
  check("step/valley refuses", crownGate([w])[0].verified, false);
}

// 5. A step with a second edge in the same window: the step is the flank of that edge, not a boundary, so it is rejected.
{
  const w = frame({ at: { 165: 170 }, left: 160, right: 210 });
  console.log(`\nstep+edge      left ${w.left.wallClass} (${w.left.why})`);
  check("step beside an edge", w.left.wallClass, "rejected");
}

// 6. A dip too weak to clear the noise floor is not a contact. This is the one wall the real frame returned at 0.1 luma.
{
  const w = frame({ at: { 150: 198, 250: 198 } });
  console.log(`\nbelow floor    left ${w.left.wallClass} (${w.left.why}) | right ${w.right.wallClass} (${w.right.why})`);
  check("below floor left", w.left.wallClass, "rejected");
  check("below floor refuses", crownGate([w])[0].verified, false);
}

// 7. One valley and one step: Main's explicit case. A step is weaker evidence and cannot stand in for a second contact.
{
  const w = frame({ at: { 250: 120 }, left: 160, right: 210 });
  console.log(`\nstep+valley    left ${w.left.wallClass} | right ${w.right.wallClass}`);
  check("one valley one step refuses", crownGate([w])[0].verified, false);
  console.log("  ", gateSummary(crownGate([w])).line);
}

// 8. The floor is a noise gate, not a contact test: it sits far below the measured contacts and highlights, which overlap.
check("floor is a noise gate", CONTRAST_FLOOR <= 4, true);

console.log(`\n${fails ? `${fails} FAILED` : "all wall-gate checks passed"}`);
if (fails) process.exit(1);

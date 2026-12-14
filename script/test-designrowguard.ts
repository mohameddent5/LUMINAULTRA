/**
 * Regression: the design step must never dereference a tooth that the row identity did not assign.
 *
 * Before this test, autoDesign looked its per-tooth FDI up with
 *   const item = identity.selected.find(q => q.tooth === det)!;
 * and dereferenced it. When the six identified teeth do not split three and three about the detected
 * midline, one side of the drawing loop has fewer than three detections, `det` is undefined, the find
 * returns undefined and `item.fdi` threw "TypeError: Cannot read properties of undefined (reading 'fdi')"
 * AFTER a successful reading - the live crash on image-f0805b96.jpg at bundle index-Dged2XqL.js.
 *
 * Run with `npm run test:designrowguard`.
 */
import { autoDesign } from "../client/src/lib/autoDesign";
import { identifyAnterior } from "../client/src/lib/toothIdentity";

let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };

let id = 0;
const tooth = (cx: number, bw: number) => ({ id: id++, cx, cy: 100, bx: cx - bw / 2, by: 60, bw, bh: 50, incisalDown: true, solidity: 0.95 });
// UR 13,12,11 then UL 21,22,23 (image left is the patient's right): the row identity is established from
// the width morphology alone, and it does not depend on the midline.
const row = () => [tooth(60, 26), tooth(105, 28), tooth(160, 40), tooth(215, 40), tooth(268, 28), tooth(312, 26)];
const face = (midX: number) => ({
  ipl: [{ x: 100, y: 10 }, { x: 280, y: 10 }] as [{ x: number; y: number }, { x: number; y: number }],
  mid: [{ x: midX, y: 0 }, { x: midX, y: 200 }] as [{ x: number; y: number }, { x: number; y: number }],
  com: [{ x: 90, y: 120 }, { x: 285, y: 120 }] as [{ x: number; y: number }, { x: number; y: number }],
  lowerLip: [60, 105, 160, 215, 268, 312].map((x) => ({ x, y: 170 })),
  mouthInner: [{ x: 90, y: 110 }, { x: 285, y: 110 }] as [{ x: number; y: number }, { x: number; y: number }],
  irisPx: 40,
  marks: { glabella: { x: 186, y: -40 }, subnasale: { x: 186, y: 60 }, stomion: { x: 186, y: 100 }, menton: { x: 186, y: 200 }, upperLip: { x: 186, y: 90 } },
});
const run = (midX: number) => {
  const teeth = row();
  const inp = { face: face(midX) as never, teeth, region: { x0: 0, y0: 0 } };
  try {
    return { design: autoDesign(inp, null), threw: null as unknown };
  } catch (e) {
    return { design: null, threw: e as unknown };
  }
};

console.log("Row identity, independent of the midline");
check("the six-tooth row is established with FDI 13..23",
  (() => { const s = identifyAnterior(row()); return s.status === "established" && s.selected.map((q) => q.fdi).join(",") === "13,12,11,21,22,23"; })());

console.log("Midline in the central contact: three teeth each side (the control)");
{
  const r = run(186);
  check("does not throw", r.threw === null);
  check("splits three and three about the midline", row().filter((t) => t.cx < 186).length === 3 && row().filter((t) => t.cx >= 186).length === 3);
}

console.log("Midline away from the central contact: four teeth one side, two the other");
{
  // A facial midline at x=130 leaves 60 and 105 on the patient's right and four teeth on the left, so the
  // right-hand canine slot of the drawing loop has no detection behind it. This is the shape that threw.
  check("splits four and two about the midline", row().filter((t) => t.cx < 130).length === 2 && row().filter((t) => t.cx >= 130).length === 4);
  const r = run(130);
  check("does not throw (was TypeError: Cannot read properties of undefined (reading 'fdi'))", r.threw === null);
  if (r.threw) console.log("        threw:", String(r.threw));
  check("returns a design or a clean refusal, never a crash", r.threw === null && (r.design === null || r.design.teeth.length > 0));
  check("every drawn tooth still carries a numeric FDI",
    r.design === null || r.design.teeth.every((t) => Number.isFinite(t.fdi) && t.fdi >= 11 && t.fdi <= 23));
  check("every traced row carries a position and an FDI",
    r.design === null || r.design.traced.every((t) => typeof t.position === "string" && Number.isFinite(t.fdi)));
}

console.log(failed ? `designrowguard: ${failed} FAILED` : "designrowguard: all checks passed");
process.exit(failed ? 1 : 0);

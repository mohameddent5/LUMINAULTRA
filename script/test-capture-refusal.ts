/**
 * A FAILED CAPTURE MUST REFUSE THE DESIGN EVEN WHEN IT SAYS NOTHING ABOUT WHY.
 *
 * studio.tsx built the refusal sentence inline and required `quality.reasons.length > 0`. So a capture that failed a check and
 * recorded no reason produced no refusal, and the design panel drew an outline on a frame the gate had rejected. Every other
 * defect in this product prints a wrong number or a wrong refusal, which a reader can see; this one draws a tooth that the
 * gate rejected, and it is rule 2 and rule 3 at the same time.
 *
 * Two things are asserted here:
 *   A. the invariant the old code leaned on - not acceptable implies at least one reason - holds for every failing axis, so the
 *      empty-reason state is either unreachable or it is a defect of evaluateCapture rather than a silent pass;
 *   B. the refusal sentence exists for a failed capture REGARDLESS of reasons, which is the branch the old inline version could
 *      not produce. This is the assertion that fails if the `reasons.length` term comes back.
 *
 * Synthetic luma buffers, no photograph, no patient data.
 *
 * Run with: npm run test:capturerefusal
 */
import assert from "node:assert/strict";
import { evaluateCapture, captureRefusalText, type CaptureQuality } from "../client/src/lib/captureQuality";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

/** A frame with a sharp, unclipped, correctly exposed texture: the positive control. */
const goodLuma = (w: number, h: number, level = 128) => {
  const out = new Array<number>(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = level + 40 * Math.sin(x * 0.7) * Math.cos(y * 0.5);
  return out;
};
const flat = (w: number, h: number, v: number) => new Array<number>(w * h).fill(v);
const MOUTH = [{ x: 0.3, y: 0.5 }, { x: 0.7, y: 0.5 }] as const;

const cases: { label: string; q: CaptureQuality }[] = [
  { label: "a good frame", q: evaluateCapture({ luma: goodLuma(800, 600), width: 800, height: 600, mouthPoints: MOUTH, teethCount: 6 }) },
  { label: "a frame too dark", q: evaluateCapture({ luma: flat(800, 600, 6), width: 800, height: 600, mouthPoints: MOUTH, teethCount: 6 }) },
  { label: "a frame blown out", q: evaluateCapture({ luma: flat(800, 600, 255), width: 800, height: 600, mouthPoints: MOUTH, teethCount: 6 }) },
  { label: "a frame too small", q: evaluateCapture({ luma: goodLuma(320, 240), width: 320, height: 240, mouthPoints: MOUTH, teethCount: 6 }) },
  { label: "a frame with no teeth found", q: evaluateCapture({ luma: goodLuma(800, 600), width: 800, height: 600, mouthPoints: MOUTH, teethCount: 0 }) },
  { label: "a frame too soft", q: evaluateCapture({ luma: flat(800, 600, 128), width: 800, height: 600, mouthPoints: MOUTH, teethCount: 6 }) },
];

console.log("\nA. the invariant: not acceptable implies at least one reason");
for (const c of cases) {
  console.log(`  ${c.label}: acceptable ${c.q.acceptable}, score ${c.q.score.toFixed(2)}, reasons ${c.q.reasons.length}${c.q.reasons.length ? ` ("${c.q.reasons[0]}")` : ""}`);
  ok(`A: ${c.label} - ${c.q.acceptable ? "passes, so it needs no reason" : "fails and names why"}`, () => {
    if (!c.q.acceptable) assert.ok(c.q.reasons.length > 0, "the gate failed this frame and recorded no reason, so every surface that leans on reasons would treat it as a pass");
  });
}
ok("A: the good frame really does pass, so the failing cases are not all failing for one reason", () => {
  const good = cases[0].q;
  assert.equal(good.acceptable, true, `the positive control was refused: ${good.reasons.join("; ")}`);
  assert.deepEqual(good.reasons, [], "a passing frame carried a reason");
});

console.log("\nB. the refusal sentence exists for a failed capture even with no reasons");
ok("B: a passing capture refuses nothing", () => assert.equal(captureRefusalText(cases[0].q), null));
ok("B: no verdict at all refuses nothing (the report and panel fixtures rely on this)", () => assert.equal(captureRefusalText(null), null));
ok("B: a failed capture with reasons refuses and quotes them", () => {
  const q = cases.find((c) => !c.q.acceptable && c.q.reasons.length > 0)!.q;
  const text = captureRefusalText(q);
  assert.ok(text && text.includes(q.reasons[0]), `the sentence reads "${text}"`);
  assert.match(String(text), /No design is drawn on this photo/);
});
ok("B: a failed capture with NO reasons still refuses - this is the branch that used to draw the design", () => {
  const empty: CaptureQuality = { ...cases[0].q, acceptable: false, reasons: [] };
  const text = captureRefusalText(empty);
  assert.ok(text !== null, "a failed capture with no reason produced no refusal, so the design would be drawn on a rejected frame");
  assert.match(String(text), /no design is drawn on this photo/i);
  assert.match(String(text), /recorded no reason/, `the sentence reads "${text}"`);
});

console.log(fail.length ? `\n${fail.length} FAILURE(S), ${pass} passed\n  ${fail.join("\n  ")}` : `\ncapture refusal: ${pass} assertions passed`);
process.exit(fail.length ? 1 : 0);

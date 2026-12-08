/**
 * A tooth with no traced outline gets one sentence per state, on every surface, naming what to do about it.
 *
 * Two states, and the app can tell them apart: a slot the finder put a box in whose contour then failed to trace (maskContour
 * returns null at autoDesign.ts:207, :225 and :255), and a slot with nothing detected in it at all. The first means the photo
 * or the segmentation failed on a tooth that is there; the second means there may be nothing to find, so its sentence does not
 * assert that a tooth exists.
 *
 * The action offered is a reshoot in both states, because it is the only action that produces a width: the contour editor can
 * insert an outline into a traced row, but that outline goes to setManualAdds / setManualContours, which only designDraw reads,
 * so nothing measures it. Re-marking is not offered, and the test asserts that.
 *
 * The state is read from the design tooth's own `boxed` fact, carried on ToothInput beside `real`, never inferred from the
 * sentence's text. On the clinical frame the state does not occur (all four named slots have a traced contour), so A-C are
 * hand-built and D drives the production paths.
 *
 * Run with: npm run test:nooutline
 */
import assert from "node:assert/strict";
import { widthCell } from "../client/src/lib/dentistReport";
import { widthFromOutline } from "../client/src/lib/toothRowStatus";
import { NO_OUTLINE_FIX, noOutlineReason } from "../client/src/lib/noOutlineReason";
import { resolveValues, type ResolvedValues } from "../client/src/lib/resolvedValues";
import { autoDesign } from "../client/src/lib/autoDesign";

let pass = 0, fail = 0;
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail++; console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const BOXED = noOutlineReason(22, true);
const EMPTY = noOutlineReason(22, false);
const resolved = { teeth: [{ fdi: 22, identity: { withheld: "not_detected", reason: BOXED } }] } as unknown as ResolvedValues;

console.log("\nA. the report does not say the tooth was not found");
ok("the width cell is not \"not found\"", () => {
  const cell = widthCell(resolved, { fdi: 22, wMm: 7.4 });
  assert.ok(!/not found/i.test(cell), `width cell read "${cell}"`);
});
ok("the width cell prints the resolver's own reason", () => {
  assert.ok(widthCell(resolved, { fdi: 22, wMm: 7.4 }).includes(BOXED), "the cell did not carry the reason it was given");
});
ok("the width cell names the action", () => {
  assert.ok(widthCell(resolved, { fdi: 22, wMm: 7.4 }).includes(NO_OUTLINE_FIX));
});

console.log("\nB. the table row and the report give the same reason");
ok("an outline with no rows gives the shared sentence", () => {
  const w = widthFromOutline([], undefined, undefined, 22, true);
  assert.ok(w.reason != null, "the row gave no reason at all");
  assert.ok(w.reason!.includes(NO_OUTLINE_FIX), `row reason read "${w.reason}"`);
});
ok("and the row's reason is not a two-edge geometry fault", () => {
  const w = widthFromOutline([], undefined, undefined, 22, true);
  assert.ok(!/two edges/i.test(w.reason ?? ""), `row reason read "${w.reason}"`);
});

console.log("\nC. the two states are different sentences, and neither offers a re-mark");
ok("the states differ", () => assert.notEqual(BOXED, EMPTY));
ok("the boxed state says the outline did not trace", () => assert.match(BOXED, /the outline did not trace on this photo/));
ok("the empty state says nothing was detected, and hedges", () => {
  assert.match(EMPTY, /nothing was detected in this slot/);
  assert.match(EMPTY, /If a tooth is there/);
});
ok("neither offers re-marking", () => {
  assert.ok(!/re-?mark/i.test(BOXED), `boxed sentence read "${BOXED}"`);
  assert.ok(!/re-?mark/i.test(EMPTY), `empty sentence read "${EMPTY}"`);
});
ok("both name the reshoot", () => {
  assert.match(BOXED, /reshoot with the whole crown in frame/);
  assert.match(EMPTY, /reshoot with the whole crown in frame/);
});

console.log("\nD. the state is read from the carried fact, not from the sentence");
// Against the literal sentence, not against noOutlineReason's own output: comparing the resolver to the function it calls is
// tautological, because reverting the sentence module changes both sides at once and the assertion stays green.
const BOXED_LITERAL = "tooth 22: the outline did not trace on this photo, so there is no width to measure. A reshoot with the whole crown in frame is what can produce one.";
const EMPTY_LITERAL = "tooth 12: nothing was detected in this slot, so there is no outline and no width to measure. If a tooth is there, a reshoot with the whole crown in frame is what can produce one.";
ok("the resolver prints the boxed sentence, verbatim", () => {
  const rv = resolveValues({ teeth: [{ fdi: 22, boxed: true }, { fdi: 12, boxed: false }] });
  const r22 = rv.teeth.find((t) => t.fdi === 22)!.identity as { reason?: string };
  assert.equal(r22.reason, BOXED_LITERAL, `fdi 22 read "${r22.reason}"`);
});
ok("and the empty-slot sentence, verbatim", () => {
  const rv = resolveValues({ teeth: [{ fdi: 22, boxed: true }, { fdi: 12, boxed: false }] });
  const r12 = rv.teeth.find((t) => t.fdi === 12)!.identity as { reason?: string };
  assert.equal(r12.reason, EMPTY_LITERAL, `fdi 12 read "${r12.reason}"`);
});
ok("every design tooth carries a boolean boxed fact", () => {
  const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
  const d = autoDesign({ teeth: [-130, -86, -43, 43, 86, 130].map((x) => tooth(300 + x, 200)), region: { x0: 0, y0: 0 } } as never);
  assert.ok(d, "autoDesign refused the fixture");
  const missing = d!.teeth.filter((t) => typeof t.boxed !== "boolean");
  assert.equal(missing.length, 0, `${missing.length} of ${d!.teeth.length} teeth carried no boxed fact`);
});

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nno-outline reason: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);

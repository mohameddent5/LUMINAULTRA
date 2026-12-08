/**
 * A tooth with a box and no traced outline gets one sentence, on every surface, naming what to fix.
 *
 * The state is reachable: realPoly comes from maskContour, which returns null when the mask is small or traces too few
 * points, while the traced row is pushed from the box regardless. On the clinical frame it does not occur (all four named
 * slots have a traced contour), so this fixture is hand-built.
 *
 * Before this, three surfaces said three different things, and the report's was false: "not found" for a tooth that was
 * found, has a box and a traced row.
 *
 * Run with: npm run test:nooutline
 */
import assert from "node:assert/strict";
import { widthCell } from "../client/src/lib/dentistReport";
import { widthFromOutline } from "../client/src/lib/toothRowStatus";
import { NO_OUTLINE_FIX, noOutlineReason } from "../client/src/lib/noOutlineReason";
import type { ResolvedValues } from "../client/src/lib/resolvedValues";

let pass = 0, fail = 0;
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail++; console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const REASON = noOutlineReason(22);

// The report's width cell, on a resolved object whose width is withheld because there is no outline.
const resolved = { teeth: [{ fdi: 22, identity: { withheld: "not_detected", reason: REASON } }] } as unknown as ResolvedValues;

console.log("\nA. the report does not say the tooth was not found");
ok("the width cell is not \"not found\"", () => {
  const cell = widthCell(resolved, { fdi: 22, wMm: 7.4 });
  assert.ok(!/not found/i.test(cell), `width cell read "${cell}"`);
});
ok("the width cell says there is no traced outline", () => {
  assert.match(widthCell(resolved, { fdi: 22, wMm: 7.4 }), /no traced outline/);
});
ok("the width cell names the fix", () => {
  assert.ok(widthCell(resolved, { fdi: 22, wMm: 7.4 }).includes(NO_OUTLINE_FIX));
});

console.log("\nB. the table row and the report give the same reason");
ok("an outline with no rows gives the shared sentence", () => {
  const w = widthFromOutline([]);
  assert.ok(w.reason != null, "the row gave no reason at all");
  assert.ok(w.reason!.includes(NO_OUTLINE_FIX), `row reason read "${w.reason}"`);
});
ok("and the row's reason is not a two-edge geometry fault", () => {
  const w = widthFromOutline([]);
  assert.ok(!/two edges/i.test(w.reason ?? ""), `row reason read "${w.reason}"`);
});

console.log("\nC. the sentence itself says what to do");
ok("it names the tooth and the missing outline", () => {
  assert.match(REASON, /^tooth 22: no traced outline/);
});
ok("it carries the action, not just the fault", () => {
  assert.ok(REASON.includes("Re-mark") && REASON.includes("reshoot"));
});
ok("it never claims the tooth was not detected", () => {
  assert.ok(!/not detected|not found/i.test(REASON));
});

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nno-outline reason: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);

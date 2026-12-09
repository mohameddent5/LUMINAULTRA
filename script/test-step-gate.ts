/**
 * A REFUSED CAPTURE MUST NOT PRODUCE A SHAREABLE REPORT - asserted on the decision the page calls, and on the page calling it.
 *
 * The failure this pins: on a 400 px frame the design step refused the photo in its own sentence ("short edge 400 px"), Next stayed
 * enabled, and the share step printed outline counts, offered "Save to patient file" and "Dentist report", and gave a different
 * reason (tooth 13). Two decisions about one photo, disagreeing.
 *
 * The rule: the sentence that refuses the capture is the decision that closes the share step, and the reason the share step prints
 * is that same sentence. This suite drives lib/stepGate, which studio.tsx calls at one place for Next and at every share-step
 * button for its disabled state; the last block asserts the page still routes through it, because a passing function the page does
 * not call proves nothing (the grade line came back once exactly that way).
 *
 * Run with: npm run test:stepgate
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canAdvance, shareActionsClosed, shareClosedLine } from "../client/src/lib/stepGate";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const REFUSAL = "This photo cannot be used: its short edge is 400 px, and a design needs 900 px.";
const base = { step: 2, consent: true, refining: null, samOk: true, captureRefusal: null as string | null };

ok("a refused capture does not advance from the design step, even when everything else passes", () => {
  assert.equal(canAdvance({ ...base, captureRefusal: REFUSAL }), false);
});
ok("the same photo without the refusal advances, so the refusal is the only thing that closed it", () => {
  assert.equal(canAdvance({ ...base }), true);
});
ok("a refused capture closes every share-step action", () => {
  assert.equal(shareActionsClosed(REFUSAL), true);
});
ok("a photo that passed leaves the share-step actions open", () => {
  assert.equal(shareActionsClosed(null), false);
});
ok("the share step prints the refusal's own sentence, then says nothing leaves", () => {
  const line = shareClosedLine(REFUSAL);
  assert.ok(line.startsWith(REFUSAL), `share line must open with the refusal sentence, got: ${line}`);
  assert.ok(/Nothing is saved, reported or shared/.test(line), `share line must say nothing leaves, got: ${line}`);
});
ok("the refusal reason is the one printed, not a second sentence assembled elsewhere", () => {
  // a different refusal must produce a different share line, or the line is a constant dressed as a reason
  const other = "This photo cannot be used: it is too dark to trace an edge (mean 22.0 of 255).";
  assert.notEqual(shareClosedLine(REFUSAL), shareClosedLine(other));
  assert.ok(shareClosedLine(other).startsWith(other));
});
ok("step 0 still needs consent, and a still-refining design still blocks, with no refusal in play", () => {
  assert.equal(canAdvance({ ...base, step: 0, consent: false }), false);
  assert.equal(canAdvance({ ...base, refining: { text: "reading the frame" } }), false);
  assert.equal(canAdvance({ ...base, samOk: false }), false);
});
ok("the page routes Next and every share-step button through that one decision", () => {
  const src = readFileSync(new URL("../client/src/pages/studio.tsx", import.meta.url), "utf8");
  assert.ok(/const canNext = canAdvance\(/.test(src), "studio.tsx must build canNext from canAdvance");
  assert.ok(!/step === 2 \? !refining/.test(src), "studio.tsx must not reassemble the step-2 condition inline");
  // every disabled= that mentions the refusal at all must go through the shared predicate - a button that tests the raw
  // boolean is the same decision written twice, which is the fault this suite exists for
  const mentions = src.match(/disabled=\{[^}]*captureRefusal[^}]*\}/g) ?? [];
  assert.ok(mentions.length >= 4, `expected the save, report, download and share buttons gated, found ${mentions.length}`);
  for (const m of mentions) {
    assert.ok(/shareActionsClosed\(captureRefusal\)/.test(m), `this button gates on the refusal without the shared predicate: ${m}`);
  }
  assert.ok(/data-testid="share-refused"/.test(src), "the share step must print the refusal where the actions are");
  assert.ok(/shareClosedLine\(captureRefusal\)/.test(src), "the share step must print the refusal's own sentence");
});

console.log(`\nstep-gate: ${pass} passed, ${fail.length} failed`);
if (fail.length) { for (const f of fail) console.log(`  FAILED ${f}`); process.exit(1); }

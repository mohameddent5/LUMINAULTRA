/**
 * THE GRADE LINE, ASSERTED ON THE FUNCTION THE PAGE CALLS.
 *
 * The line was assembled inline in studio.tsx, and no test could see it: reverting its refusal test to "everything that is not
 * not_detected" passed every suite in the chain, which is how a fix that had already been reported as closed came back. The
 * assembly now lives in lib/gradeLine.ts and this suite drives it with the states a real case produces.
 *
 * Each fixture is a resolved-values object built by hand, so the suite is about the rule and not about a detector run. The
 * states: a tooth with a box and no contour (named beside the count, once), a slot with no box (never "outline not confirmed"), a tooth
 * whose contour was found and refused (named as outline not confirmed), and a case whose own lists disagree (no teeth named at all).
 *
 * Run with: npm run test:gradeline
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gradeLine } from "../client/src/lib/gradeLine";
import { gradeCapLine, gradeCapReason, gradeCapWithPartials, partialPlacedLine } from "../client/src/lib/withholdText";
import type { ResolvedValues } from "../client/src/lib/resolvedValues";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

/** One resolved tooth in the state named, and nothing else - the line must not need the rest of the object. */
const tooth = (fdi: number, state: "measured" | "no_contour" | "no_detection" | "unverified") => {
  const identity =
    state === "measured" ? { value: { iou: 0.9 } }
      : state === "unverified" ? { withheld: "unverified", reason: `tooth ${fdi} unverified: its traced outline overlaps the crown it is named for by 0.10` }
        : { notMeasured: state, reason: state === "no_contour" ? `tooth ${fdi}: the outline did not trace on this photo` : `nothing was detected in this slot; if a tooth is there` };
  return { fdi, identity, widthPct: { withheld: "no_contour", reason: "" }, widthPctMeasured: { withheld: "no_contour", reason: "" }, wh: { withheld: "no_contour", reason: "" }, tiltDeg: { withheld: "no_contour", reason: "" } };
};
const rvOf = (teeth: ReturnType<typeof tooth>[], widthColumnWithheld = false) => ({ teeth, widthColumnWithheld }) as unknown as ResolvedValues;
const countOf = (o: { total: number; detectedNotMeasured: number[]; disagree?: boolean; reason?: string }) =>
  ({ total: o.total, detectedNotMeasured: o.detectedNotMeasured, disagree: !!o.disagree, reason: o.reason ?? "" });

// ---------------------------------------------------------------- A
console.log("\nA. a tooth with a box and no contour is named beside the count, once");
{
  const rv = rvOf([tooth(11, "no_contour"), tooth(12, "no_contour"), tooth(13, "measured"), tooth(21, "measured"), tooth(22, "measured"), tooth(23, "measured")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [11, 12] }), rv });
  console.log(`  A line: "${gl.lines.join("; ")}"`);
  ok("A: the count line names both teeth", () => assert.match(gl.lines.join("; "), /Detected, not measured: 11, 12/));
  ok("A: nothing is described as outline not confirmed", () => {
    assert.deepEqual(gl.refused, [], "a tooth with no contour is in the refused list, which asserts a verification was attempted");
    assert.ok(!/outline not confirmed/.test(gl.lines.join("; ")), `the line reads "${gl.lines.join("; ")}"`);
  });
  ok("A: neither tooth is named twice", () => {
    const line = gl.lines.join("; ");
    for (const f of [11, 12]) {
      const n = (line.match(new RegExp(`(^|[^0-9])${f}([^0-9]|$)`, "g")) ?? []).length;
      assert.equal(n, 1, `tooth ${f} is named ${n} times: "${line}"`);
    }
  });
}

// ---------------------------------------------------------------- B
console.log("\nB. a slot with no box is never described as outline not confirmed");
{
  const rv = rvOf([tooth(11, "measured"), tooth(12, "measured"), tooth(13, "no_detection"), tooth(21, "measured"), tooth(22, "measured"), tooth(23, "measured")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [] }), rv });
  console.log(`  B line: "${gl.lines.join("; ")}"`);
  ok("B: it reaches no refused list and no not-verified sentence", () => {
    assert.deepEqual(gl.refused, [], "the empty slot is in the refused list");
    assert.ok(!/outline not confirmed/.test(gl.lines.join("; ")), `the line reads "${gl.lines.join("; ")}"`);
  });
  ok("B: and the line says nothing at all about it, because the per-tooth row carries its sentence", () => assert.deepEqual(gl.lines, []));
}

// ---------------------------------------------------------------- C
console.log("\nC. a tooth whose contour was found and refused is named as outline not confirmed");
{
  const rv = rvOf([tooth(11, "unverified"), tooth(12, "measured"), tooth(13, "measured"), tooth(21, "measured"), tooth(22, "measured"), tooth(23, "measured")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [] }), rv });
  console.log(`  C line: "${gl.lines.join("; ")}"`);
  ok("C: the refusal is named, with its denominator", () => assert.match(gl.lines.join("; "), /1 of 6 outlines not confirmed: 11/));
  ok("C: and it is carried for the archive", () => assert.deepEqual(gl.refusedOrNotFound, [11]));
}

// ---------------------------------------------------------------- D
console.log("\nD. both states in one case: each tooth named once, in its own sentence");
{
  const rv = rvOf([tooth(11, "no_contour"), tooth(12, "unverified"), tooth(13, "no_detection"), tooth(21, "measured"), tooth(22, "measured"), tooth(23, "measured")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [11] }), rv });
  const line = gl.lines.join("; ");
  console.log(`  D line: "${line}"`);
  ok("D: the no-contour tooth is named beside the count only", () => assert.equal((line.match(/(^|[^0-9])11([^0-9]|$)/g) ?? []).length, 1, line));
  ok("D: the refused tooth is named as outline not confirmed", () => assert.match(line, /outlines not confirmed: 12/));
  ok("D: the empty slot is in neither", () => assert.ok(!/outline not confirmed: [^;]*\b13\b/.test(line), line));
}

// ---------------------------------------------------------------- E
console.log("\nE. a case whose own lists disagree prints the disagreement (and, today, the count line before it)");
{
  const rv = rvOf([tooth(11, "unverified"), tooth(12, "no_contour")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [12], disagree: true, reason: "the case's own lists disagree about which teeth it has" }), rv });
  console.log(`  E line: "${gl.lines.join("; ")}"`);
  // WHAT THE PAGE DOES TODAY, preserved by the extraction rather than decided by it: the count line is pushed before the
  // disagreement is tested, so a disagreeing case prints both. Whether a disagreeing case should name a tooth at all is his
  // call, and this suite states the current behaviour so a change to it is deliberate rather than a side effect.
  ok("E: the disagreement is printed", () => assert.ok(gl.lines.includes("the case's own lists disagree about which teeth it has")));
  ok("E: and the count line is still printed before it, as studio.tsx did", () => assert.deepEqual(gl.lines, ["Detected, not measured: 12", "the case's own lists disagree about which teeth it has"]));
}

// ---------------------------------------------------------------- F
console.log("\nF. the width column's own refusal still travels");
{
  const rv = rvOf([tooth(11, "measured"), tooth(21, "measured")], true);
  const gl = gradeLine({ count: countOf({ total: 2, detectedNotMeasured: [] }), rv });
  ok("F: a withheld width column says so", () => assert.deepEqual(gl.lines, ["no width reference"]));
}

// ---------------------------------------------------------------- G
console.log("\nG. a partial placement is named beside the grade line, and it does not cap it");
{
  const rv = rvOf([tooth(11, "measured"), tooth(12, "measured"), tooth(13, "unverified"), tooth(21, "measured"), tooth(22, "unverified"), tooth(23, "unverified")]);
  const gl = gradeLine({ count: countOf({ total: 6, detectedNotMeasured: [] }), rv });
  const cap = gl.lines.join("; ");
  const partial = partialPlacedLine([12]);
  console.log(`  G cap line: "${cap}"`);
  console.log(`  G partial:  "${partial}"`);
  ok("G: the cap line counts the identity refusals and does not name the partial tooth", () => {
    assert.deepEqual(gl.refused, [13, 22, 23]);
    assert.ok(!/\b12\b/.test(cap), `the cap line names 12: "${cap}"`);
  });
  ok("G: the partial sentence names 12, says no crown is drawn and says these teeth do not cap the grade", () => {
    assert.match(partial, /^Tooth 12 was placed and rated partial/);
    assert.match(partial, /no crown is drawn for it/);
    assert.match(partial, /It is not one of the teeth that caps the grade\.$/);
  });
  ok("G: read together the two lines name four teeth and leave none of the six unaccounted", () => {
    const fdis = (x: string) => (x.match(/\b(1[1-3]|2[1-3])\b/g) ?? []).map(Number);
    assert.deepEqual([...new Set([...fdis(cap), ...fdis(partial)])].sort((a, b) => a - b), [12, 13, 22, 23]);
  });
}

// ---------------------------------------------------------------- H
console.log("\nH. THE LINE A READER ACTUALLY SEES, assembled the way the page assembles it");
{
  const reason = gradeCapReason([13, 22, 23], [], 6);
  const assembled = gradeCapWithPartials(reason, [12]);
  const shown = gradeCapLine(assembled);
  console.log(`  H line: "${shown}"`);
  ok("H: the tooth list ends in a full stop before the next sentence starts", () => {
    assert.match(shown, /23\. Tooth 12 was placed/, `the list runs into the next sentence: "${shown}"`);
    assert.ok(!/23 Tooth/.test(shown), "no sentence break after the list");
  });
  ok("H: one full stop between sentences, never two", () => {
    assert.ok(!/\.\./.test(shown), `double full stop in: "${shown}"`);
  });
  ok("H: the retired word does not appear", () => {
    assert.ok(!/verified/i.test(shown), `"verified" is the word this product retired: "${shown}"`);
    assert.match(shown, /until these outlines are confirmed\.$/, "the cap sentence names the state in the current word");
  });
  ok("H: the partial sentence and the cap sentence do not contradict each other", () => {
    assert.match(shown, /It is not one of the teeth that caps the grade\. The grade is capped below/, "the two claims must be joined deliberately and each be true of its own subject");
  });
  ok("H: the page assembles the line through this one function", () => {
    const src = readFileSync(new URL("../client/src/pages/studio.tsx", import.meta.url), "utf8");
    assert.ok(/gradeCapWithPartials\(gradeInfo\.reason, partialPlaced, lang\)/.test(src), "studio.tsx must build the cap line with gradeCapWithPartials");
    assert.ok(!/gradeInfo\.reason \+ \(partialPlaced\.length/.test(src), "no bare-space concatenation of the reason and the partial sentence");
  });
}

console.log(fail.length ? `\n${fail.length} FAILURE(S), ${pass} passed\n  ${fail.join("\n  ")}` : `\ngrade line: ${pass} assertions passed`);
process.exit(fail.length ? 1 : 0);


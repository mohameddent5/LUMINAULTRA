/**
 * THE COUNT PARTITION, BOTH INVERSIONS, ONE FAILURE LINE EACH.
 *
 * What this pins, in the words a reader needs when it goes red:
 *   A. A slot with a detection box whose contour never traced is a DETECTED tooth with no measurement. If any surface
 *      prints it as "not found", that is the first inversion and the failure line says so by name.
 *   B. A slot with NO box at all is not a detection. If any surface prints it as "Detected, not measured", that is the
 *      second inversion and the failure line says so by name.
 *   E. The count object and the grade line describe the same case to the same dentist, so they must not contradict each
 *      other: a slot the identity gate refused must not be printed as "not found" and must not be silently omitted
 *      either (unresolved is a state the dentist has to see), and every tooth the count calls detected-not-measured must
 *      appear on the grade line.
 *   C. A slot the identity gate refused is carried as unresolved by the count (a contour was found and not identified),
 *      which is neither detected-not-measured nor a missing tooth.
 *
 * The fixtures are synthetic and say so: no photograph of a patient is involved, and the only numbers here are properties
 * of the fixtures. Fixture A paints one crown's enamel out of a drawn row of six touching 40 px crowns, so the finder keeps
 * its box and the contour cannot trace. Fixture B removes one box from the same row, so one slot has nothing detected in it.
 * The regression case at the end uses the repo's own hand-fitted contours (script/fixtures/panel-clinical-sample.json) to
 * check that a tooth WITH a contour still prints its measured width.
 *
 * Run with: npx tsx script/test-count-partition-inversions.ts
 * (Drop it in script/; it imports nothing from /downloads and needs no frame set.)
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoDesign } from "../client/src/lib/autoDesign";
import { resolveFromDesign, type ResolvedValues } from "../client/src/lib/resolvedValues";
import { widthCell } from "../client/src/lib/dentistReport";
import { widthFromOutline } from "../client/src/lib/toothRowStatus";
import { countLine, gradeCapReason, refusalOfIdentity, refusalText } from "../client/src/lib/withholdText";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const ENAMEL = [232, 226, 214], GUM = [196, 96, 92], W = 600, H = 400;
const photoOf = (hole: { x0: number; x1: number; y0: number; y1: number } | null) => {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4;
    const inHole = !!hole && x >= hole.x0 && x < hole.x1 && y >= hole.y0 && y < hole.y1;
    const c = inHole ? GUM : y < 149 ? GUM : ENAMEL;
    px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255;
  }
  return {
    width: W, height: H,
    getContext: () => ({
      getImageData: (x: number, y: number, w: number, h: number) => {
        const out = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const s = ((y + j) * W + (x + i)) * 4, d = (j * w + i) * 4;
          out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2]; out[d + 3] = px[s + 3];
        }
        return { data: out, width: w, height: h };
      },
    }),
  };
};
const tooth = (cx: number, bottom: number, w = 40, h = 52) => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const face = { ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }], mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 }] };

/** Everything the three surfaces would say about one design, computed the way studio.tsx and RefLinesEditor.tsx compute it. */
function surfaces(d: NonNullable<ReturnType<typeof autoDesign>>) {
  const rv = resolveFromDesign({ design: d });
  const withheld = rv.teeth.filter((t) => "withheld" in t.identity);
  const notFound = withheld.filter((t) => (t.identity as { withheld: string }).withheld === "not_detected").map((t) => t.fdi);
  const refused = withheld.filter((t) => (t.identity as { withheld: string }).withheld !== "not_detected").map((t) => t.fdi);
  const why: string[] = [];
  if (d.count.detectedNotMeasured.length) why.push(countLine(d.count.detectedNotMeasured, "en"));
  if (d.count.disagree) why.push(d.count.reason);
  else {
    if (refused.length || notFound.length) why.push(gradeCapReason(refused, notFound, d.count.total, "en"));
    if (rv.widthColumnWithheld) why.push("no width reference");
  }
  return { rv, notFound, refused, gradeLine: why.join("; ") };
}

const boxedWithNoContour = (d: NonNullable<ReturnType<typeof autoDesign>>) =>
  d.teeth.filter((t) => t.boxed && !t.real).map((t) => t.fdi).sort((a, b) => a - b);
const unboxed = (d: NonNullable<ReturnType<typeof autoDesign>>) => d.teeth.filter((t) => !t.boxed).map((t) => t.fdi).sort((a, b) => a - b);

// ---------------------------------------------------------------- A
console.log("\nA. a box whose contour never traced is detected, and has no measurement");
const A = autoDesign({ face, teeth: [-100, -60, -20, 20, 60, 100].map((x) => tooth(300 + x, 200)), region: { x0: 0, y0: 0 } } as never, photoOf({ x0: 340, x1: 380, y0: 149, y1: 200 }) as never);
if (!A) { console.log("  FAIL autoDesign refused fixture A, so nothing in A could run"); fail.push("A: autoDesign refused fixture A"); }
else {
  const a = surfaces(A);
  const boxed = boxedWithNoContour(A);
  console.log(`  fixture A: boxed with no contour ${boxed.join(",")} | count.detectedNotMeasured ${JSON.stringify(A.count.detectedNotMeasured)} | notFound ${JSON.stringify(a.notFound)}`);
  console.log(`  fixture A grade line: "${a.gradeLine}"`);
  ok(`A: a boxed tooth with no traced outline is named detected-not-measured, not not-found (boxed ${boxed.join(",")})`, () => {
    assert.deepEqual(A.count.detectedNotMeasured, boxed, `count.detectedNotMeasured is ${JSON.stringify(A.count.detectedNotMeasured)} where the boxed teeth with no contour are ${JSON.stringify(boxed)}`);
    assert.deepEqual(a.notFound, [], `the grade line names ${JSON.stringify(a.notFound)} as "not found" although every one of them has a detection box`);
  });
  ok("A: no tooth is named on both the detected-not-measured line and the not-found line", () => {
    const both = A.count.detectedNotMeasured.filter((f) => a.notFound.includes(f));
    assert.deepEqual(both, [], `${JSON.stringify(both)} appear on both lines`);
  });
  ok("A: the tooth's own sentence says the outline did not trace, and does not say not found", () => {
    const fdi = boxed[0];
    const cell = widthCell(a.rv, { fdi, wMm: 7 });
    assert.match(cell, /did not trace on this photo/, `the report cell reads "${cell}"`);
    assert.ok(!/not found/i.test(cell), `the report cell reads "${cell}"`);
  });
}

// ---------------------------------------------------------------- B
console.log("\nB. a slot with no box is not a detection");
const B = autoDesign({ face, teeth: [-100, -60, -20, 20, 60].map((x) => tooth(300 + x, 200)), region: { x0: 0, y0: 0 } } as never, photoOf(null) as never);
if (!B) { console.log("  FAIL autoDesign refused fixture B, so nothing in B could run"); fail.push("B: autoDesign refused fixture B"); }
else {
  const b = surfaces(B);
  const empty = unboxed(B);
  console.log(`  fixture B: no box in ${empty.join(",")} | count.detectedNotMeasured ${JSON.stringify(B.count.detectedNotMeasured)} | notFound ${JSON.stringify(b.notFound)}`);
  console.log(`  fixture B grade line: "${b.gradeLine}"`);
  ok(`B: a slot with no box is not printed as detected-not-measured (slot ${empty.join(",")} has no box)`, () => {
    const wrong = B.count.detectedNotMeasured.filter((f) => empty.includes(f));
    assert.deepEqual(wrong, [], `${JSON.stringify(wrong)} have no detection box and are still named "Detected, not measured"`);
  });
  ok(`B: and a slot with no box is not printed as not found either (slot ${empty.join(",")})`, () => {
    const wrong = b.notFound.filter((f) => empty.includes(f));
    assert.deepEqual(wrong, [], `${JSON.stringify(wrong)} have no detection box and are named "not found"`);
  });
  ok("B: the empty slot still gets its own hedged sentence", () => {
    const fdi = empty[0];
    const t = b.rv.teeth.find((x) => x.fdi === fdi);
    assert.ok(t, `slot ${fdi} reaches no surface at all: the resolver drops it, so nothing hedges and nothing names it`);
    const reason = (t!.identity as { reason?: string }).reason ?? "";
    assert.match(reason, /nothing was detected in this slot/, `slot ${fdi} reads "${reason}"`);
    assert.match(reason, /If a tooth is there/, `slot ${fdi} does not hedge: "${reason}"`);
  });
}

// ---------------------------------------------------------------- C
// Two boxes sharing 30% of the narrower span, so the identity gate refuses both names. The count carries them as
// unresolved (a contour was found and not identified), which is the state the grade line must not call "not found".
console.log("\nC. a slot the identity gate refused is carried as unresolved, not as a missing tooth");
const C = autoDesign({ teeth: [tooth(300, 200, 40), tooth(330, 200, 44), tooth(380, 200, 40), tooth(430, 200, 40)], region: { x0: 0, y0: 0 } } as never);
if (!C) { console.log("  FAIL autoDesign refused fixture C, so nothing in C could run"); fail.push("C: autoDesign refused fixture C"); }
else {
  const c = surfaces(C);
  console.log(`  fixture C: count.unresolved ${JSON.stringify(C.count.unresolved)} | notFound ${JSON.stringify(c.notFound)}`);
  console.log(`  fixture C grade line: "${c.gradeLine}"`);
  ok("C: the gate's refusals are unresolved on the count, not detected-not-measured", () => {
    assert.ok(C.count.unresolved.length >= 1, `the fixture produced no unresolved slot, so it cannot test this state: ${JSON.stringify(C.count.unresolved)}`);
    const wrong = C.count.unresolved.filter((f) => C.count.detectedNotMeasured.includes(f));
    assert.deepEqual(wrong, [], `${JSON.stringify(wrong)} are refused by the gate and also named detected-not-measured`);
  });
}

// ---------------------------------------------------------------- E
console.log("\nE. the count and the grade line do not contradict each other on one case");
for (const [label, d] of [["A", A], ["B", B], ["C", C]] as const) {
  if (!d) continue;
  const s = surfaces(d);
  const gateRefused = d.count.unresolved;
  ok(`E(${label}): a slot the identity gate refused is not printed as not found`, () => {
    const wrong = gateRefused.filter((f) => s.notFound.includes(f));
    assert.deepEqual(wrong, [], `${JSON.stringify(wrong)} are carried as unresolved by the count (contour found, not identified) and printed as "not found" by the grade line`);
  });
  ok(`E(${label}): a tooth is named ONCE on the grade line, not once as detected-not-measured and again as outline not confirmed`, () => {
    const tok = (f: number) => new RegExp(`(^|[^0-9])${f}([^0-9]|$)`, "g");
    const twice = d.count.detectedNotMeasured.filter((f) => (s.gradeLine.match(tok(f)) ?? []).length > 1);
    assert.deepEqual(twice, [], `${JSON.stringify(twice)} are named twice: once as "Detected, not measured" and again in the "teeth not verified" count, which claims a verification was attempted and failed`);
  });
  ok(`E(${label}): a slot with no box is never described as outline not confirmed`, () => {
    const m = s.gradeLine.match(/outlines not confirmed: ([0-9, ]+)/);
    const listed = m ? m[1].split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)) : [];
    const wrong = unboxed(d).filter((f) => listed.includes(f));
    assert.deepEqual(wrong, [], `${JSON.stringify(wrong)} have no detection box and are named in the "outlines not confirmed" list (${JSON.stringify(listed)}), which asserts something was there to verify`);
  });
  ok(`E(${label}): every detected-not-measured tooth the count names appears on the grade line`, () => {
    const named = (f: number) => new RegExp(`(^|[^0-9])${f}([^0-9]|$)`).test(s.gradeLine);
    const missing = d.count.detectedNotMeasured.filter((f) => !named(f));
    assert.deepEqual(missing, [], `${JSON.stringify(missing)} are counted as detected-not-measured and never named on the grade line`);
  });
  ok(`E(${label}): every slot the identity gate refused is named on the grade line, as unresolved`, () => {
    const named = (f: number) => new RegExp(`(^|[^0-9])${f}([^0-9]|$)`).test(s.gradeLine);
    const missing = d.count.unresolved.filter((f) => !named(f));
    assert.deepEqual(missing, [], `${JSON.stringify(missing)} are carried as unresolved by the count (a contour was found and not identified) and the grade line says nothing at all about them`);
  });
}

// ---------------------------------------------------------------- regression
console.log("\nR. a tooth WITH a contour still prints its measured width (regression side)");
{
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/panel-clinical-sample.json", import.meta.url), "utf8")) as {
    note: string; teeth: { fdi: number; points: [number, number][] }[];
  };
  const ring = (fdi: number) => fixture.teeth.find((t) => t.fdi === fdi)!.points.map(([x, y]) => ({ x, y }));
  // Hand-fitted contours from the repo's own renderer fixture, used as both the traced outline and the proposal so the
  // identity check verifies: this is the regression side, a tooth that HAS a contour, not a synthetic absence.
  const design = {
    teeth: [
      { fdi: 11, real: ring(11), poly: ring(11), boxed: true, widthRel: 0.85, wMm: 8.5 },
      { fdi: 21, real: ring(21), poly: ring(21), boxed: true, widthRel: 0.85, wMm: 8.5 },
    ],
    traced: [{ fdi: 11, wMm: 8.5, wh: 0.81, axisDeg: 0 }, { fdi: 21, wMm: 8.5, wh: 0.8, axisDeg: 0 }],
  };
  const rv: ResolvedValues = resolveFromDesign({ design: design as never });
  const cell = widthCell(rv, { fdi: 11, wMm: 8.5 });
  // The row needs two contacts, so this half uses a drawn pair of touching rectangles: it is a regression check on the
  // width arithmetic for a row that HAS an outline, not a claim about the clinical contours above.
  const rect = (x0: number, x1: number, y0 = 200, y1 = 250) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const row = widthFromOutline(rect(100, 140), rect(60, 100), rect(140, 180), 11, true);
  console.log(`  regression: report cell for 11 reads "${cell}" | table row width ${row.widthPx} px`);
  ok("R: a tooth with a contour prints a measured percentage, not the no-outline sentence", () => {
    assert.match(cell, /^\d+ %$/, `the report cell reads "${cell}"`);
    assert.ok(!/did not trace|nothing was detected/i.test(cell), `the report cell reads "${cell}"`);
  });
  ok("R: and its table row has a width", () => {
    assert.ok(typeof row.widthPx === "number" && row.widthPx > 0, `the row width is ${row.widthPx}`);
  });
}

console.log(fail.length ? `\n${fail.length} FAILURE(S), ${pass} passed\n  ${fail.join("\n  ")}` : `\ncount partition: ${pass} assertions passed`);
process.exit(fail.length ? 1 : 0);

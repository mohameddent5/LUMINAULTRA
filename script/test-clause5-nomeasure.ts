/**
 * CLAUSE 5: NO WIDTH WITHOUT AN IDENTIFIED BOUNDARY, ON EITHER ROUTE.
 *
 * The written contract's clause 5 refuses a measurement on a frame where the anatomical boundary could not be identified, and
 * requires the sentence `Not measurable on this frame — anatomical boundary could not be reliably identified.` verbatim. The
 * two routes that printed a width in spite of it:
 *   1. the traced row (autoDesign -> resolver -> report table -> PDF -> Share), which was pushed for every detection that
 *      passed the name gate and took its width from the detection BOX when the mask had no component extent;
 *   2. the per-tooth table row (RefLinesEditor -> widthFromOutline), which measures between contours and so needs one.
 *
 * Every fixture here is synthetic: drawn pixels, no patient photograph, and the only numbers are properties of the drawings.
 * Section A is the one that must fail before the change: on a photo whose enamel the mask can trace, six detections that carry
 * a box and no component extent used to print six widths taken from the crop box.
 *
 * Run with: npm run test:clause5
 */
import assert from "node:assert/strict";
import { autoDesign } from "../client/src/lib/autoDesign";
import { resolveFromDesign } from "../client/src/lib/resolvedValues";
import { rowStateOf, widthFromOutline } from "../client/src/lib/toothRowStatus";
import { NOT_MEASURABLE, notMeasuredNote } from "../client/src/lib/withholdText";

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
/**
 * The finder hands each detection its own filled mask (`full`). tightMask/maskContour trace the outline from it, so a fixture
 * can have a contour with no photograph at all - which is what lets the two halves of clause 5 be tested apart: a tooth with a
 * mask and no extent, and a tooth with a mask and an extent.
 */
const fullMask = (w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 232; data[i * 4 + 1] = 226; data[i * 4 + 2] = 214; data[i * 4 + 3] = 255; }
  return { data, width: w, height: h };
};

/** A detection with a box of `bw` and, when given, a component extent of `mw` - the two are different numbers on purpose. */
const tooth = (cx: number, bottom: number, bw = 40, mw?: number) => {
  const h = 52;
  return { cx, cy: bottom - h / 2, bx: cx - bw / 2, by: bottom - h, bw, bh: h, incisalDown: true, ...(mw !== undefined ? { mw } : {}) };
};
/** The same detection, with the mask the finder would have handed over for it. */
const masked = (t: ReturnType<typeof tooth>) => ({ ...t, full: fullMask(t.bw, t.bh) });
const face = { ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }], mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 }] };
const SIX = [-100, -60, -20, 20, 60, 100];

// ------------------------------------------------------------------ A
console.log("\nA. a box is not a width: no component extent means no printed width, even where the mask traces");
{
  const d = autoDesign({ face, teeth: SIX.map((x) => masked(tooth(300 + x, 200))), region: { x0: 0, y0: 0 } } as never, null as never);
  if (!d) { console.log("  FAIL autoDesign refused fixture A"); fail.push("A: autoDesign refused fixture A"); }
  else {
    const rv = resolveFromDesign({ design: d });
    const printed = rv.teeth.filter((t) => "value" in t.widthPctMeasured).map((t) => t.fdi);
    console.log(`  fixture A: ${d.teeth.length} design teeth, ${d.traced.length} traced rows, teeth printing a measured width: ${printed.length ? printed.join(",") : "none"} | mmPerPx ${d.mmPerPx.toFixed(4)}`);
    ok("A: the fixture has a contour on every tooth, so the only thing missing is the extent", () => {
      assert.equal(d.teeth.filter((t) => t.real && t.real.length >= 3).length, 6, "the masks did not trace, so this fixture cannot separate the extent from the contour");
    });
    ok("A: not one detection with a box and no extent prints a traced width", () => {
      assert.deepEqual(d.traced.map((t) => t.fdi), [], `the traced rows are ${JSON.stringify(d.traced)}; each one is a width taken from a crop box, which carries ~3 px of margin per side`);
    });
    ok("A: and none of them reaches the report's measured-width column", () => {
      assert.deepEqual(printed, [], `${JSON.stringify(printed)} print a measured width with no component extent behind it`);
    });
  }
}

// ------------------------------------------------------------------ B
console.log("\nB. the printed width is the component's own extent, not the box it was cropped from");
{
  const d = autoDesign({ face, teeth: SIX.map((x) => masked(tooth(300 + x, 200, 40, 34))), region: { x0: 0, y0: 0 } } as never, null as never);
  if (!d) { console.log("  FAIL autoDesign refused fixture B"); fail.push("B: autoDesign refused fixture B"); }
  else {
    const mpp = d.mmPerPx;
    const rows = d.traced.map((t) => ({ fdi: t.fdi, wMm: +t.wMm.toFixed(2), fromMw: +(34 * mpp).toFixed(2), fromBox: +(40 * mpp).toFixed(2) }));
    console.log(`  fixture B: ${rows.length} traced rows | first: ${JSON.stringify(rows[0] ?? null)}`);
    ok("B: a tooth with a contour and an extent still prints a width (the fix withholds nothing here)", () => {
      assert.ok(rows.length >= 4, `only ${rows.length} traced rows; the row is meant to survive for a tooth that has both`);
    });
    ok("B: every printed width is the extent's, and none is the crop box's", () => {
      const fromBox = rows.filter((r) => Math.abs(r.wMm - r.fromBox) < 0.05);
      const fromMw = rows.filter((r) => Math.abs(r.wMm - r.fromMw) < 0.05);
      assert.deepEqual(fromBox, [], `${JSON.stringify(fromBox)} print the box width (${(40 * mpp).toFixed(2)} mm) rather than the extent's`);
      assert.equal(fromMw.length, rows.length, `only ${fromMw.length} of ${rows.length} rows print the extent width ${(34 * mpp).toFixed(2)} mm: ${JSON.stringify(rows)}`);
    });
  }
}

// ------------------------------------------------------------------ C
console.log("\nC. a box whose contour never traced prints no width on the table-row route either");
{
  const d = autoDesign({ face, teeth: SIX.map((x, i) => (i === 3 ? tooth(300 + x, 200, 40, 34) : masked(tooth(300 + x, 200, 40, 34)))), region: { x0: 0, y0: 0 } } as never, null as never);
  const row = widthFromOutline([], undefined, undefined, 11, true);
  if (!d) { console.log("  FAIL autoDesign refused fixture C"); fail.push("C: autoDesign refused fixture C"); }
  else {
    const boxedNoContour = d.teeth.filter((t) => t.boxed && !t.real).map((t) => t.fdi);
    console.log(`  fixture C: boxed with no contour ${boxedNoContour.join(",") || "none"} | traced rows ${d.traced.map((t) => t.fdi).join(",") || "none"}`);
    ok("C: the tooth whose mask the finder did not hand over has a box and no contour", () => assert.ok(boxedNoContour.length >= 1, "the fixture has no boxed tooth without a contour, so it cannot test this state"));
    ok("C: and it has no traced row, so it prints no width", () => {
      assert.deepEqual(d.traced.filter((t) => boxedNoContour.includes(t.fdi)).map((t) => t.fdi), [], "a boxed tooth with no contour still carries a traced row");
    });
    ok("C: the table row measures between contours and has no width without one", () => {
      assert.equal(row.widthPx, null, `the row printed ${row.widthPx} px from an empty outline`);
      assert.ok(row.reason && /did not trace/.test(row.reason), `the row's reason reads "${row.reason}"`);
    });
  }
}

// ------------------------------------------------------------------ D
console.log("\nD. the contract's sentence, where a box exists and no boundary was identified");
{
  const CONTRACT = "Not measurable on this frame \u2014 anatomical boundary could not be reliably identified.";
  ok("D: the constant is the contract's sentence byte for byte (em dash U+2014, one space either side)", () => {
    assert.equal(NOT_MEASURABLE, CONTRACT);
    assert.equal(NOT_MEASURABLE.codePointAt(NOT_MEASURABLE.indexOf("\u2014")), 0x2014);
    assert.ok(NOT_MEASURABLE.includes(" \u2014 "), "the em dash is not surrounded by one space either side");
  });
  ok("D: a boxed tooth with no contour prints the sentence, not a word", () => assert.equal(notMeasuredNote("no_contour"), CONTRACT));
  ok("D: a slot with no box prints its own sentence, not this one", () => {
    const note = notMeasuredNote("no_detection");
    assert.notEqual(note, CONTRACT, "a slot where nothing was detected is described with the boundary sentence");
    assert.ok(!/boundary could not be reliably identified/.test(note), `the note reads "${note}"`);
  });
}

// ------------------------------------------------------------------ E
console.log("\nE. the refusal is local: a contour elsewhere in the same frame is still measured");
{
  const d = autoDesign({ face, teeth: SIX.map((x, i) => (i === 3 ? tooth(300 + x, 200, 40, 34) : masked(tooth(300 + x, 200, 40, 34)))), region: { x0: 0, y0: 0 } } as never, null as never);
  if (!d) { console.log("  FAIL autoDesign refused fixture E"); fail.push("E: autoDesign refused fixture E"); }
  else {
    const rv = resolveFromDesign({ design: d });
    const printing = rv.teeth.filter((t) => "value" in t.widthPctMeasured).length;
    console.log(`  fixture E: ${printing} of ${rv.teeth.length} teeth print a measured width`);
    ok("E: one crown's boundary failing does not withhold the rest of the row", () => {
      assert.ok(printing >= 4, `only ${printing} of ${rv.teeth.length} teeth print a width; the refusal is not local`);
    });
  }
}

// ------------------------------------------------------------------ F
console.log("\nF. the per-tooth table gives a row to a tooth the case carries, in the state it is actually in");
{
  const boxedNoContour = { notMeasured: "no_contour" as const, reason: "tooth 21: the outline did not trace on this photo" };
  const noBox = { notMeasured: "no_detection" as const, reason: "nothing was detected in this slot" };
  const refused = { withheld: "unverified" as const, reason: "no tooth is named at this position" };
  const verified = { value: { iou: 0.9 } };
  const cases: [string, unknown, boolean, string][] = [
    ["a boxed tooth with no contour", boxedNoContour, false, "no_contour"],
    ["a slot with no box", noBox, false, "no_detection"],
    ["a refused position", refused, false, "refused"],
    ["a tooth with a traced row", verified, true, "measured"],
    ["a tooth with no traced row", verified, false, "refused"],
  ];
  for (const [label, identity, traced, want] of cases) {
    ok(`F: ${label} reads ${want}`, () => assert.equal(rowStateOf(identity, traced), want));
  }
  ok("F: and the sentence for a boxed tooth with no contour is clause 5's, not a word", () => assert.equal(notMeasuredNote("no_contour"), NOT_MEASURABLE));
}

console.log(fail.length ? `\n${fail.length} FAILURE(S), ${pass} passed\n  ${fail.join("\n  ")}` : `\nclause 5: ${pass} assertions passed`);
process.exit(fail.length ? 1 : 0);

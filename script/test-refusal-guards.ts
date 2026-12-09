/**
 * Two guards that cost nothing and must never regress:
 *   1. the cant is one value across the Design and the Trace step, and it is withheld when any contributing crown is refused;
 *   2. no width difference is ever computed for a pair with a refused side (the 41% and 30% that used to print).
 *
 * Run with: npm run test:refusal
 */
import assert from "node:assert/strict";
import { resolveFromDesign } from "../client/src/lib/resolvedValues";
import { compareHomologousPairs } from "../client/src/lib/refusedPairs";
import { shareFooterText } from "../client/src/lib/withholdText";
import { countTeeth } from "../client/src/lib/toothCount";
import { measureLines } from "../client/src/lib/screening";
import { detectAnnotationInk, ANNOTATION_INK_PIXELS, ANNOTATION_INK_STROKES } from "../client/src/lib/annotatedInput";

const box = (x: number, y: number, w = 60, h = 80) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

const design = (refuse: number[]) => ({
  teeth: [11, 12, 13, 21, 22, 23].map((fdi, i) => {
    const real = box(i * 70, 100);
    return {
      fdi,
      // a refused tooth keeps a box (that is what the finder had) but no outline that matches the proposal
      real: refuse.includes(fdi) ? box(i * 70 + 40, 100) : real,
      poly: real,
      widthRel: 1,
      wh: 0.85,
    };
  }),
  traced: [11, 12, 13, 21, 22, 23].map((fdi) => ({ fdi, wMm: 8, wh: 0.85, axisDeg: 0 })),
});

// 1. one value across both steps: the same design resolves to the same cant state every time it is asked
{
  const d = design([22, 23]);
  const a = resolveFromDesign({ design: d }), b = resolveFromDesign({ design: d });
  assert.equal("withheld" in a.cant, "withheld" in b.cant, "the cant state must not depend on which surface asks");
  assert.ok("withheld" in a.cant, "a refused crown must withhold the cant, not print a number from it");
  assert.deepEqual([...a.unverified, ...a.notDetected].sort((x, y) => x - y), [22, 23]);
  const clean = resolveFromDesign({ design: design([]) });
  assert.ok("value" in clean.cant, "with every crown verified the cant is measured");
}

// 2. no difference is computed for a refused pair
{
  const traced = [
    { fdi: 11, wMm: 8.5 }, { fdi: 21, wMm: 8.4 },
    { fdi: 12, wMm: 7.0 }, { fdi: 22, wMm: 4.9 },
    { fdi: 13, wMm: 6.2 }, { fdi: 23, wMm: 4.8 },
  ];
  const refused = compareHomologousPairs(traced, [22, 23]);
  assert.deepEqual(refused.refusedPairs.sort(), ["12/22", "13/23"]);
  assert.deepEqual(refused.wide, [], "a refused pair must not produce a percentage");
  assert.ok(!JSON.stringify(refused).includes("41%"), "the 41% the refusal withheld must not appear anywhere");
  const allVerified = compareHomologousPairs(traced, []);
  assert.equal(allVerified.refusedPairs.length, 0);
  assert.ok(allVerified.wide.some((w) => w.includes("12 and 22")), "the comparison still works on verified pairs");
}

// 3. the patient-facing footer, in Arabic: no English word left in it, the refused teeth named with Western digits
{
  const ar = shareFooterText({ acceptable: true, tier: "C", capReason: "2 من 6 أسنان غير مُتحقَّق منها: 22، 23", caseId: "f687dfecca", refused: [22, 23], lang: "ar" });
  assert.ok(ar.includes("22، 23"), `the refused teeth are named with the Arabic separator: ${ar}`);
  assert.ok(!/Capture verified|Consent recorded|No measurement|Case /.test(ar), `no English word may survive in the Arabic footer: ${ar}`);
  assert.ok(ar.includes("لا قياس للأسنان"), `the refused clause is Arabic: ${ar}`);
  const en = shareFooterText({ acceptable: true, tier: "C", capReason: null, caseId: null, refused: [22, 23], lang: "en" });
  assert.ok(en.includes("No measurement for 22, 23"), en);
  assert.ok(!/[\u0660-\u0669]/.test(ar), "Arabic-Indic digits would make 22 and 23 read as different numbers");
}


// 4. THE COUNT GATE: one object, computed once, that the resolver, the grade line, the table and the chips read
{
  const six = [11, 12, 13, 21, 22, 23];
  const rows = (f: number[]) => f.map((fdi) => ({ fdi }));
  // The design's own teeth carry `boxed` and `real`, and the count reads them: a tooth is "detected, not measured" when it has
  // a box and no contour. These fixtures used to pass bare {fdi} objects, which was enough while the count inferred the state
  // from a traced row - the inference that printed a no-box slot as detected and a boxed one as not found.
  const teethOf = (all: number[], measured: number[]) => all.map((fdi) => ({ fdi, boxed: true, real: measured.includes(fdi) ? [{}] : undefined }));
  const agree = countTeeth({ teeth: teethOf(six, six), traced: rows(six) });
  assert.equal(agree.total, 6);
  assert.equal(agree.disagree, false, "six teeth with six outlines agree");
  assert.equal(agree.reason, "", "an agreeing case carries no refusal sentence");

  // clinical-sample's shape: a detected premolar beside the front six. The count stays six, the premolar is carried as an
  // extra, and this is NOT a refusal - the page used to count seven because nothing separated the two lists.
  const withExtra = countTeeth({ teeth: [{ fdi: 11 }, { fdi: 12 }, { fdi: 13 }, { fdi: 14, extra: true }, { fdi: 21 }, { fdi: 22 }, { fdi: 23 }], traced: rows(six) });
  assert.equal(withExtra.total, 6, "a tooth beside the front six is not in the denominator");
  assert.deepEqual(withExtra.extras, [14]);
  assert.equal(withExtra.disagree, false, "an extra tooth is carried, not reconciled away and not refused");

  const dup = countTeeth({ teeth: [...rows(six), { fdi: 21 }], traced: rows(six) });
  assert.equal(dup.disagree, true, "a tooth listed twice refuses the case");
  assert.match(dup.reason, /listed twice \(21\)/);

  // A detected tooth with no traced contour is a normal state, not a disagreement: it is carried beside the count and kept
  // out of everything a number is built from.
  const untraced = countTeeth({ teeth: teethOf(six, [11, 12, 13, 21, 22]), traced: rows([11, 12, 13, 21, 22]) });
  assert.equal(untraced.disagree, false, "a detected tooth with no contour does not refuse the case");
  // The denominator is the teeth the case carries, not the ones that survived a trace: 23 has a box, so it is one of the six
  // teeth this case is accountable for, and it is named beside the count instead of being subtracted from it. The old
  // assertion here (total 5, 23 out of the count list) encoded the other definition and was superseded by the ruling.
  assert.equal(untraced.total, 6, "the count is the teeth the case carries, with the unmeasured one named beside it");
  assert.deepEqual(untraced.detectedNotMeasured, [23]);
  assert.ok(untraced.fdi.includes(23), "and the boxed tooth with no contour is in the count list, not subtracted from it");

  const orphan = countTeeth({ teeth: rows([11, 12, 13, 21, 22]), traced: rows(six) });
  assert.equal(orphan.disagree, true, "an outline with no tooth behind it refuses the case");
  assert.deepEqual(orphan.orphanRows, [23]);

  // and the resolver reads that list: the extra tooth must not reach it, which is what printed "of 7" over a six-row table
  const real = box(0, 100);
  const designWithExtra = {
    teeth: [
      ...six.map((fdi, i) => ({ fdi, real: box(i * 70, 100), poly: real, widthRel: 1, wh: 0.85 })),
      { fdi: 14, real: box(420, 100), poly: real, widthRel: 1, wh: 0.85, extra: true },
    ],
    traced: six.map((fdi) => ({ fdi, wMm: 8.5, wh: 0.85, axisDeg: null })),
    count: withExtra,
  };
  const rv = resolveFromDesign({ design: designWithExtra as never });
  assert.equal(rv.teeth.length, 6, "the resolver counts the accountable teeth, not the extras");
  assert.ok(!rv.teeth.some((t) => t.fdi === 14), "the premolar beside the front six never enters the resolver");

  // An untraced detected tooth must reach a surface so the page can say what happened to it, and must never carry a
  // measurement. Dropping it at this filter is what left the grade line silent about it and the table with no sentence:
  // a tooth that cannot be measured is not a tooth that does not exist.
  const designWithUntraced = { ...designWithExtra, count: untraced };
  const rv2 = resolveFromDesign({ design: designWithUntraced as never });
  const t23 = rv2.teeth.find((t) => t.fdi === 23);
  assert.ok(t23, "the boxed tooth with no contour reaches the resolver, so a surface can say what happened to it");
  // This fixture's tooth 23 has a contour and no traced row, so its identity is decided by the overlap check, not by the
  // no-contour state (the count-partition fixture covers that one). What must hold here is that it is present and unmeasured.
  assert.ok(!("value" in t23!.widthPctMeasured), "and no measured width exists for it");
  // The line here was a copy of the one above it, so it asserted nothing twice. This is the property it stood where it should
  // have been: the tooth is unmeasured AND its identity is not a value - nothing about it was verified.
  assert.ok(!("value" in t23!.identity), "and its identity is not a value: the tooth is outline not confirmed");
}


// 5. THE ROW TEST, FINDER-INDEPENDENT: the refusal is injected straight into the row, so its behaviour is proven without the
// finder, without a photo and without a model load. This is the test that would have caught the 1.8 mm row on its own.
{
  const face = {
    ipl: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
    mid: [{ x: 50, y: 0 }, { x: 50, y: 100 }],
    com: [{ x: 10, y: 60 }, { x: 90, y: 60 }],
    marks: { glabella: { x: 50, y: -40 }, subnasale: { x: 50, y: 20 }, stomion: { x: 50, y: 40 }, menton: { x: 50, y: 90 }, upperLip: { x: 50, y: 30 } },
  } as never;
  const lines = {
    mid: [{ x: 50, y: 0 }, { x: 50, y: 100 }] as [{ x: number; y: number }, { x: number; y: number }],
    dmid: [{ x: 52, y: 10 }, { x: 52, y: 70 }] as [{ x: number; y: number }, { x: number; y: number }],
    cw: 100, ctop: 34, pxPerMm: 10, marks: (face as { marks: unknown }).marks,
  } as never;

  const clean = measureLines(lines);
  const gumOk = clean.find((r) => r.id === "gum-show");
  assert.ok(gumOk, "with nothing refused the gum-show row exists");
  assert.match(String(gumOk!.value), /mm/, "and it prints a millimetre value when a caliper is present");

  const refused = measureLines({ ...(lines as object), centralRefusedFdi: [21] } as never);
  const gum = refused.find((r) => r.id === "gum-show");
  const mid = refused.find((r) => r.id === "midline");
  assert.ok(gum && mid, "both rows still appear when a central is refused, as refusals rather than as silence");
  assert.equal(gum!.value, "not measured", "the gum-show row prints no number");
  assert.equal(mid!.value, "not measured", "the dental midline row prints no number");
  assert.match(String(gum!.note), /21 has an outline that is not confirmed/, "the row names the tooth it is waiting on");
  assert.match(String(mid!.note), /21 has an outline that is not confirmed/, "and so does the midline row");
  assert.ok(!/\d\s?mm/.test(String(gum!.value) + String(gum!.note)), "no millimetre value survives anywhere on the row");
}


// 6. ANNOTATED-INPUT GUARD: absolute ink pixels laid out as strokes, not a share of the frame
{
  const W = 400, H = 400, n = W * H;
  const clean = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { clean[i * 4] = 214; clean[i * 4 + 1] = 205; clean[i * 4 + 2] = 196; clean[i * 4 + 3] = 255; }
  const cleanEv = detectAnnotationInk({ data: clean, width: W, height: H });
  assert.equal(cleanEv.flagged, false, "enamel, lip and skin tones do not read as ink");
  assert.equal(cleanEv.inkPixels, 0, "and they contribute no ink pixels at all");

  const paint = (arr: Uint8ClampedArray, rgb: [number, number, number]) => {
    for (let k = 0; k < 40; k++) {
      const x0 = 10 + (k % 8) * 45, y0 = 10 + Math.floor(k / 8) * 70;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 30; dx++) {
        const i = ((y0 + dy) * W + (x0 + dx)) * 4;
        arr[i] = rgb[0]; arr[i + 1] = rgb[1]; arr[i + 2] = rgb[2]; arr[i + 3] = 255;
      }
    }
    return arr;
  };
  const inkedEv = detectAnnotationInk({ data: paint(new Uint8ClampedArray(clean), [250, 240, 20]), width: W, height: H });
  assert.equal(inkedEv.flagged, true, "outline-shaped ink is flagged, not passed");
  assert.ok(inkedEv.inkPixels >= ANNOTATION_INK_PIXELS, `the count is measured: ${inkedEv.inkPixels}`);
  assert.ok(inkedEv.strokes >= ANNOTATION_INK_STROKES, `and so is the stroke count: ${inkedEv.strokes}`);

  // the non-trivial negative control: the same amount of the same colour in one big block - a glove, a painted wall
  const blob = new Uint8ClampedArray(clean);
  for (let y = 100; y < 160; y++) for (let x = 100; x < 160; x++) {
    const i = (y * W + x) * 4;
    blob[i] = 250; blob[i + 1] = 240; blob[i + 2] = 20; blob[i + 3] = 255;
  }
  const blobEv = detectAnnotationInk({ data: blob, width: W, height: H });
  assert.ok(blobEv.inkPixels >= ANNOTATION_INK_PIXELS, `the block has enough of the colour: ${blobEv.inkPixels}`);
  assert.equal(blobEv.flagged, false, "a solid block of the same colour is not ink: the stroke test carries it");

  assert.equal(detectAnnotationInk({ data: paint(new Uint8ClampedArray(clean), [40, 220, 230]), width: W, height: H }).flagged, true, "cyan outlines are caught too");
}

console.log("refusal guards: OK");

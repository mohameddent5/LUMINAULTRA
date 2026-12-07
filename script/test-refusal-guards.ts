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
import { detectAnnotationInk } from "../client/src/lib/annotatedInput";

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
  const agree = countTeeth({ teeth: rows(six), traced: rows(six) });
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
  const untraced = countTeeth({ teeth: rows(six), traced: rows([11, 12, 13, 21, 22]) });
  assert.equal(untraced.disagree, false, "a detected tooth with no contour does not refuse the case");
  assert.equal(untraced.total, 5, "the count is the teeth that can be measured");
  assert.deepEqual(untraced.detectedNotMeasured, [23]);
  assert.ok(!untraced.fdi.includes(23), "and the untraced tooth is never in the count list");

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

  // an untraced detected tooth must never reach the denominator, the ratio, the midline or a name
  const designWithUntraced = { ...designWithExtra, count: untraced };
  const rv2 = resolveFromDesign({ design: designWithUntraced as never });
  assert.equal(rv2.teeth.length, 5, "the untraced tooth is out of the resolver");
  assert.ok(!rv2.teeth.some((t) => t.fdi === 23), "no row can name it");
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
  assert.match(String(gum!.note), /21 is not verified/, "the row names the tooth it is waiting on");
  assert.match(String(mid!.note), /21 is not verified/, "and so does the midline row");
  assert.ok(!/\d\s?mm/.test(String(gum!.value) + String(gum!.note)), "no millimetre value survives anywhere on the row");
}


// 6. ANNOTATED-INPUT GUARD: a frame carrying this app's own outline colours is flagged, a clean mouth is not
{
  const W = 200, H = 200, n = W * H;
  const clean = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { clean[i * 4] = 214; clean[i * 4 + 1] = 205; clean[i * 4 + 2] = 196; clean[i * 4 + 3] = 255; }
  const cleanEv = detectAnnotationInk({ data: clean, width: W, height: H });
  assert.equal(cleanEv.flagged, false, "enamel, lip and skin tones do not read as ink");
  assert.ok(cleanEv.sampled > 0, "the share carries its sample size");

  const inked = new Uint8ClampedArray(clean);
  const ink = Math.round(n * 0.01); // 1% of the frame in the app's own yellow
  for (let i = 0; i < ink; i++) { inked[i * 4] = 250; inked[i * 4 + 1] = 240; inked[i * 4 + 2] = 20; inked[i * 4 + 3] = 255; }
  const inkedEv = detectAnnotationInk({ data: inked, width: W, height: H });
  assert.equal(inkedEv.flagged, true, "a frame with drawn-on outline colour is flagged, not passed");
  assert.ok(inkedEv.yellowShare > 0.005, `the yellow share is measured: ${inkedEv.yellowShare}`);

  const cyan = new Uint8ClampedArray(clean);
  for (let i = 0; i < ink; i++) { cyan[i * 4] = 40; cyan[i * 4 + 1] = 220; cyan[i * 4 + 2] = 230; cyan[i * 4 + 3] = 255; }
  assert.equal(detectAnnotationInk({ data: cyan, width: W, height: H }).flagged, true, "cyan outlines are caught too");
}

console.log("refusal guards: OK");

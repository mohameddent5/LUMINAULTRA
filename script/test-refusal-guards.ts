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

console.log("refusal guards: OK");

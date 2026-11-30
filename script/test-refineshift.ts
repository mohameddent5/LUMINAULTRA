import { measureRefineShift, REFINE_FLAG_PX } from "../client/src/lib/refineShift";

let passed = 0, failed = 0;
const check = (name: string, cond: boolean) => { if (cond) { passed++; console.log("  ok  ", name); } else { failed++; console.log("  FAIL ", name); } };

const t = (cx: number, bw = 40, by = 60, bh = 50) => ({ cx, bx: cx - bw / 2, by, bw, bh });

console.log("measureRefineShift");
{
  // identical reads: no shift, nothing flagged
  const a = [t(60), t(110), t(160), t(210)];
  const r = measureRefineShift(a, a.map((x) => ({ ...x })));
  check("identical reads: 4 matched, 0 added/removed", r.matched === 4 && r.added === 0 && r.removed === 0);
  check("identical reads: zero shift", r.meanShiftPx === 0 && r.maxShiftPx === 0 && r.flagged === 0);
}
{
  // small sub-threshold wiggle: matched, not flagged
  const a = [t(60), t(110), t(160)];
  const b = [t(61, 41, 61, 50), t(108, 40, 60, 51), t(162, 39, 60, 49)];
  const r = measureRefineShift(a, b);
  check("small wiggle: all matched", r.matched === 3 && r.added === 0 && r.removed === 0);
  check("small wiggle: mean shift under flag threshold", r.meanShiftPx > 0 && r.meanShiftPx < REFINE_FLAG_PX && r.flagged === 0);
}
{
  // one tooth moved far: flagged once
  const a = [t(60), t(110), t(160)];
  const b = [t(60), t(110), { cx: 160, bx: 160 - 20, by: 60 + 30, bw: 40, bh: 50 }];
  const r = measureRefineShift(a, b);
  check("one far tooth: flagged once", r.matched === 3 && r.flagged === 1);
  check("one far tooth: max = 15 (mean of corner displacements)", r.maxShiftPx === 15);
}
{
  // refined read has an extra tooth between existing ones
  const a = [t(60), t(160)];
  const b = [t(60), t(110), t(160)];
  const r = measureRefineShift(a, b);
  check("extra refined tooth: added 1, matched 2", r.added === 1 && r.matched === 2 && r.removed === 0);
}
{
  // classical read has a tooth the refined read dropped
  const a = [t(60), t(110), t(160)];
  const b = [t(60), t(160)];
  const r = measureRefineShift(a, b);
  check("dropped tooth: removed 1, matched 2", r.removed === 1 && r.matched === 2 && r.added === 0);
}
{
  // empty refined read: everything removed, no crash
  const r = measureRefineShift([t(60), t(110)], []);
  check("empty refined read: removed 2, zero shifts", r.removed === 2 && r.matched === 0 && r.meanShiftPx === 0 && r.maxShiftPx === 0);
}
{
  // both empty
  const r = measureRefineShift([], []);
  check("both empty: all zeros", r.matched === 0 && r.added === 0 && r.removed === 0 && r.flagged === 0);
}
{
  // far-away refined tooth does not steal a match (tolerance respected)
  const a = [t(60, 40)];
  const b = [{ cx: 200, bx: 180, by: 60, bw: 40, bh: 50 }];
  const r = measureRefineShift(a, b);
  check("distant tooth: added not matched", r.matched === 0 && r.added === 1 && r.removed === 1);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

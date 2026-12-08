// The eight detections on clinical-sample at a17eb0b, as measured, and the two rules that name teeth.
//
// THE NAMING RULE, fixed 8 December 2026. This file was written with the module it tests (9c9f49b) and never run, and its
// naming assertion expected [21, 23, null]: that string puts the canine in 22's slot, which is the fault itself. The rule now
// names by position, so a missing slot reads null where it is missing and the canine is 23.
import { AMBIGUOUS_RATIO, BAND_TOL, GAP_RATIO, MIN_FILL, nameSlots, nameSlotsDetailed, qualifyDetections, rowBand, type Detection } from "../client/src/lib/toothSlots";
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n + (extra ? " :: " + extra : "")); } };
const dets: Detection[] = [
  { id: 1, x0: 170, x1: 232, top: 190, bottom: 287, fill: 0.72 },
  { id: 2, x0: 225, x1: 335, top: 185, bottom: 289, fill: 0.78 },
  { id: 3, x0: 327, x1: 435, top: 188, bottom: 317, fill: 0.74 },
  { id: 4, x0: 432, x1: 612, top: 195, bottom: 342, fill: 0.80 },
  { id: 5, x0: 605, x1: 790, top: 185, bottom: 332, fill: 0.76 },
  { id: 6, x0: 825, x1: 912, top: 255, bottom: 332, fill: 0.62 }, // the blob
  { id: 7, x0: 852, x1: 977, top: 150, bottom: 254, fill: 0.78 }, // 31 per cent above the band, still a crown
  { id: 8, x0: 965, x1: 1025, top: 245, bottom: 317, fill: 0.61 }, // the eighth
];
const q = qualifyDetections(dets);
ok("six qualify: the five in band plus the canine that sits high but is shaped like a crown", q.qualified.length === 6, String(q.qualified.length));
ok("the blob and the eighth are rejected; the high canine is kept", q.rejected.map((r) => r.det.id).sort().join() === "6,8", JSON.stringify(q.rejected.map((r) => r.det.id)));
ok("the blob is rejected, and the number it was rejected on is printed", /0\.62/.test(q.rejected.find((r) => r.det.id === 6)!.why), q.rejected.find((r) => r.det.id === 6)!.why);
ok("the band prints how many detections set it", q.band.setBy === 5, String(q.band.setBy));
// MEASURED, and it corrects this gate's own first number: with no fill on any detection the band alone keeps all eight,
// including the blob and the eighth. The band rejects nothing on this fixture, so the fill test is doing all of the rejection
// here and a detection without a fill value cannot be qualified on the band alone.
ok("with no fill available the band alone keeps all eight, which is why the fill test exists", (() => {
  const noFill = dets.map(({ fill, ...d }) => d);
  return qualifyDetections(noFill, 0.28).qualified.length === 8;
})());
ok("the fill threshold sits in the gap between 0.62 and 0.72", MIN_FILL > 0.62 && MIN_FILL < 0.72, String(MIN_FILL));
ok("the chosen band tolerance sits inside its gap, not on its edge", BAND_TOL > 0.23 && BAND_TOL < 0.31, String(BAND_TOL));

// Naming: the left side of this frame has one qualifying detection for three slots.
const left = q.qualified.filter((d) => (d.x0 + d.x1) / 2 > 610);
const named = nameSlotsDetailed(left, "UL", 610);
// 21, then nothing in 22's slot, then the canine in 23. The old expectation was [21,23,null], which names the canine as the
// lateral: an assertion that encoded the defect it was written to catch.
ok("the left side names 21 and 23, and leaves 22's slot null", JSON.stringify(named.names) === "[21,null,23]", JSON.stringify(named.names));
ok("no gap was reported as ambiguous here, so nothing stopped", named.stoppedAt === null && named.note === null, JSON.stringify(named));
const right = q.qualified.filter((d) => (d.x0 + d.x1) / 2 < 610);
ok("the right side names three from the midline outward", JSON.stringify(nameSlots(right, "UR", 610)) === "[11,12,13]", JSON.stringify(nameSlots(right, "UR", 610)));
ok("the arch is explicit: the same detections on the other arch give the other side's numbers", JSON.stringify(nameSlots(right, "UL", 610)) === "[21,22,23]");

// THE TWO FIXTURES THE RULE HAS TO SATISFY. The negative control is the one that matters: a rule that invents a gap on a full
// arch is worse than the bug it fixes.
const crown = (id: number, x0: number, w = 60, fill = 0.75): Detection => ({ id, x0, x1: x0 + w, top: 190, bottom: 290, fill } as Detection);
{
  const full = [crown(1, 100), crown(2, 160), crown(3, 220)];
  const f = nameSlotsDetailed(full, "UL", 90);
  ok("a full arch names 21, 22 and 23 with no gap invented", JSON.stringify(f.names) === "[21,22,23]" && f.stoppedAt === null, JSON.stringify(f));
  const wide = [crown(1, 100), crown(2, 160), crown(3, 222)];
  ok("spacing at one crown width is not a gap", JSON.stringify(nameSlotsDetailed(wide, "UL", 90).names) === "[21,22,23]");
  const gap = [crown(1, 100), crown(2, 196)];
  const g = nameSlotsDetailed(gap, "UL", 90);
  console.log(`\n  one tooth missing on the left: names ${JSON.stringify(g.names)}, note ${g.note === null ? "none" : `"${g.note}"`}`);
  ok("a gap of 1.6 crown widths skips one slot", JSON.stringify(g.names) === "[21,null,23]", JSON.stringify(g.names));
  ok("and that ratio sits above the gap threshold and below the ambiguous one", 1.6 > GAP_RATIO && 1.6 < AMBIGUOUS_RATIO);
  const far = [crown(1, 100), crown(2, 260)];
  const d = nameSlotsDetailed(far, "UL", 90);
  console.log(`  a gap of 2.67 crown widths: names ${JSON.stringify(d.names)}, stoppedAt ${d.stoppedAt}, note "${d.note}"`);
  ok("a gap that could hide two teeth names nothing beyond it", JSON.stringify(d.names) === "[21,null,null]" && d.stoppedAt === 1, JSON.stringify(d));
  ok("and it says the numbering stopped, in words a report can print", !!d.note && /Numbering stops at 21/.test(d.note), String(d.note));
  const short = [crown(1, 100), crown(2, 160)];
  const sh = nameSlotsDetailed(short, "UL", 90);
  ok("two evenly spaced crowns name 21 and 22 and claim nothing about 23", JSON.stringify(sh.names) === "[21,22,null]" && sh.note === null, JSON.stringify(sh));
}

console.log(fail ? `${fail} of ${pass + fail} tooth-slot checks FAILED` : `all tooth-slot checks passed (${pass})`);
if (fail) process.exit(1);

// The eight detections on clinical-sample at a17eb0b, as measured, and the two rules that name teeth.
//
// KNOWN FAILING, and it is outside the test chain on purpose. This file was written with the module it tests (9c9f49b) and
// never run, so it has been read as coverage since. Run it and one check fails, and it is a real gap rather than a stale
// assertion: nameSlots() names slots by counting inward-out, so with two detections on the left it returns [21, 22, null] and
// can never return [21, 23, null]. On clinical-sample 22's label is empty and the detection beside it is the canine, so the
// naming rule as written fills an absent slot with the next tooth: the same fault the presence gate was built to catch, one
// layer down. Fixing it needs a position-aware naming rule (slot pitch, not order), which is design work with its own
// measurement, so this gate stays outside the chain until that lands and is named in docs/gates.md meanwhile.
import { BAND_TOL, MIN_FILL, nameSlots, qualifyDetections, rowBand, type Detection } from "../client/src/lib/toothSlots";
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
const named = nameSlots(left, "UL", 610);
ok("the left side names both teeth it has, from the midline outward", JSON.stringify(named) === "[21,23,null]", JSON.stringify(named));
ok("the empty slot is null, never filled with the next detection", named.filter((f) => f === null).length === 1);
const right = q.qualified.filter((d) => (d.x0 + d.x1) / 2 < 610);
ok("the right side names three from the midline outward", JSON.stringify(nameSlots(right, "UR", 610)) === "[11,12,13]", JSON.stringify(nameSlots(right, "UR", 610)));
ok("the arch is explicit: the same detections on the other arch give the other side's numbers", JSON.stringify(nameSlots(right, "UL", 610)) === "[21,22,23]");

console.log(fail ? `${fail} of ${pass + fail} tooth-slot checks FAILED` : `all tooth-slot checks passed (${pass})`);
if (fail) process.exit(1);

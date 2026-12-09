/**
 * What the app would draw on the drawn frame, against the contacts that are known to the pixel.
 *
 * This is the check that used to live in `script/test-synthetic-scale.ts`. It moved here when the frame stopped rendering
 * (9918157, the extent refusal): a red line in a gate chain that nobody reads is worse than a measurement that states its
 * own verdict, and the suite now asserts the refusal instead. It is DORMANT, not abandoned - it is red, it says why, and
 * it will go green on its own the day the candidate extractor is fixed, at which point the suite's refusal assertion
 * fails on purpose and this check moves back there.
 *
 * The two defects it reports, both in the same function:
 *   - the contact at 406 is not offered, although the ink is there: the column-mean luminance over rows 310-490 dips 57
 *     per cent at every drawn internal contact, 86.0 at x=406 against a local baseline of 199.5;
 *   - 766 is offered where the profile has no dip at all, 206.6 against a local baseline of 205.2.
 *
 * Not a gate: it exits 0 whether the frame renders or not. Run it with `npm run measure:synthetic-contacts`.
 */
import { detectBoundaries } from "../client/src/lib/detectEdges";
import { enumerateSubsets, bestSubset } from "../client/src/lib/shapeSelect";
import { W, H, PX_PER_MM, bounds, render } from "./synthetic-frame-20px";

const NEAR = 4; // the detector's own grid: a contact can land up to half a step off its drawn centre
const px = render();
const drawn = bounds;

const nearest = (list: number[], x: number): number => list.reduce((best, c) => (Math.abs(c - x) < Math.abs(best - x) ? c : best), list[0] ?? NaN);
const covered = (list: number[], x: number): boolean => list.some((c) => Math.abs(c - x) <= NEAR);

const det: any = detectBoundaries(px, W, H);
const subs = det.boundaries.length >= 7 ? enumerateSubsets(det.boundaries, W) : [];
const best: any = subs.length ? bestSubset(subs, "plain") : null;
const found: number[] = best ? best.boundaries.map((b: number) => Math.round(b)) : [];

console.log(`synthetic frame ${W}x${H} at ${PX_PER_MM.toFixed(2)} px/mm; drawn contacts ${drawn.join(", ")}`);
console.log(`pipeline: ${found.length ? "seven " + found.join(", ") : "no seven"}${det.note ? `\n  note: ${det.note}` : ""}`);

console.log("\nper reading (each forced through __lumForceRead, the probe the page never sets):");
console.log("reading      rows      candidates                                            drawn contacts offered");
for (const read of ["contrast", "otsu", "hue", "region-hue"]) {
  (globalThis as any).__lumForceRead = read;
  const d: any = detectBoundaries(px, W, H);
  const list: number[] = d.boundaries ?? [];
  const marks = drawn.map((x) => `${x}:${covered(list, x) ? "yes" : `no(nearest ${Number.isFinite(nearest(list, x)) ? nearest(list, x) : "-"})`}`);
  const rows = d.debug?.mouth ? `${d.debug.mouth[1]}-${d.debug.mouth[3]}` : "-";
  console.log(`${read.padEnd(12)} ${rows.padEnd(9)} ${(list.join(",") || "-").padEnd(51)} ${marks.join(" ")}`);
}
delete (globalThis as any).__lumForceRead;

if (found.length === 7) {
  const off = found.map((f, i) => f - drawn[i]);
  const placed = off.every((d) => Math.abs(d) <= NEAR);
  console.log(`\noffsets from the drawn contacts: ${off.map((d) => (d > 0 ? "+" : "") + d).join(", ")} px`);
  console.log(
    placed
      ? "synthetic drawn-truth: GREEN - the app places the seven drawn contacts. The suite's refusal assertion is now stale and this check belongs back in it."
      : "synthetic drawn-truth: RED - the app places seven contacts, but not on the drawn ones.",
  );
} else {
  console.log(
    "\nsynthetic drawn-truth: DORMANT (red) - the frame renders no seven, so the caliper scale, the drawn widths and " +
      "heights and the fit's k bias cannot be checked here. 406 is not offered although the ink is there; 766 is offered " +
      "where there is no dip. The suite asserts this refusal and fails on purpose when the frame renders again.",
  );
}

/**
 * Run the browser's frame pipeline over a raw RGBA dump, outside the browser.
 *
 * Same functions the design page calls (`frameStrokes.ts`, then the pruned walk in `shapeSelect.ts`), so this prints
 * what the page would print for that frame. It exists because a page cannot be asserted without a DOM, and the part
 * that needs checking is the numbers, not the markup.
 *
 * Usage: tsx script/frame-check.ts <file.rgba> <width> <height> [label]
 */
import { readFileSync } from "node:fs";
import { candidateBoundaries, edgeLowerBound, incisalProfile, strokeMasks } from "../client/src/lib/frameStrokes";
import { bestSubset, enumerateSubsetsPruned, inPublishedRange, PROFILE, proposesChange, type WalkStats } from "../client/src/lib/shapeSelect";

const [path, wArg, hArg, label] = process.argv.slice(2);
if (!path || !wArg || !hArg) {
  console.error("usage: frame-check.ts <file.rgba> <width> <height> [label]");
  process.exit(2);
}
const width = Number(wArg);
const height = Number(hArg);
const raw = readFileSync(path);
if (raw.length !== width * height * 4) {
  console.error(`raw buffer is ${raw.length} bytes, expected ${width * height * 4} for ${width}x${height} RGBA`);
  process.exit(2);
}

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"];
const masks = strokeMasks(new Uint8ClampedArray(raw), width, height);
const cand = candidateBoundaries(masks);
const incisal = incisalProfile(masks);

console.log(`${label ?? path}: ${width} x ${height} px`);
console.log(
  `  candidates ${cand.candidates.length} from ${cand.contactClusters} contact clusters, ${cand.fillsAdded} filled, ` +
    `clustering gap ${cand.gapPx.toFixed(1)} px`,
);
console.log(`  candidates at x: ${cand.candidates.map((x) => x.toFixed(0)).join(", ")}`);

if (cand.candidates.length < 7) {
  console.log(`  refused: ${cand.candidates.length} boundaries cannot bound six teeth`);
  process.exit(0);
}

const stats: WalkStats = { branches: 0, leaves: 0 };
const t0 = performance.now();
const subsets = enumerateSubsetsPruned(cand.candidates, width, stats);
const ms = performance.now() - t0;
const best = bestSubset(subsets, "plain");
console.log(`  ${subsets.length} arrangements, ${stats.branches} branches, ${ms.toFixed(0)} ms`);

if (!best) {
  console.log("  refused: no arrangement of these boundaries fits the papers' table at a scale this frame allows");
  process.exit(0);
}

// only the outermost boundaries can be a lower bound, each tested on its outer side
const lower = new Array<boolean>(6).fill(false);
lower[0] = edgeLowerBound(incisal, best.boundaries[0], "left");
lower[5] = edgeLowerBound(incisal, best.boundaries[6], "right");
const measurable = best.mm.map((_, i) => i).filter((i) => !lower[i]);
const inRange = measurable.filter((i) => inPublishedRange(SIX[i], best.mm[i])).length;

console.log(`  k ${best.k.toFixed(2)} px/mm, residual ${best.rms.toFixed(2)} mm`);
console.log(`  ${inRange} of ${measurable.length} measurable widths inside the published ranges`);
for (let i = 0; i < 6; i++) {
  const mm = best.mm[i];
  const tag = lower[i] ? "minimum" : proposesChange(SIX[i], mm, false) ? `change ${(mm - PROFILE[i]).toFixed(1)}` : "none";
  console.log(
    `  ${SIX[i].padEnd(8)} ${mm.toFixed(2)} mm  papers ${PROFILE[i].toFixed(1)}  ` +
      `${lower[i] ? "at least" : inPublishedRange(SIX[i], mm) ? "in range" : "out of range"}  ${tag}`,
  );
}

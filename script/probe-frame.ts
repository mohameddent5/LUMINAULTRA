/**
 * Probe one frame through the design page's own read chain, headlessly and in the page's order.
 *
 * Same functions, same order as design-page.tsx onFile(): neutral patch, strokes, detection, width search. It prints
 * what the page would have to print, which is how a refusal is diagnosed without a browser. Frames are dumps, never
 * photographs in the repository:
 *
 *   python3 -c "from PIL import Image; import json,sys; im=Image.open(sys.argv[1]).convert('RGBA'); \
 *     open(sys.argv[2]+'.rgba','wb').write(im.tobytes()); \
 *     json.dump({'w':im.size[0],'h':im.size[1]},open(sys.argv[2]+'.json','w'))" in.jpg out/name
 *
 *   npx tsx script/probe-frame.ts out/name.json [more.json ...]
 */
import { readFileSync, existsSync } from "node:fs";
import { DETECT_STEP_PX, detectBoundaries } from "../client/src/lib/detectEdges";
import { findNeutralPatch, applyPatch } from "../client/src/lib/neutralPatch";
import { candidateBoundaries, strokeMasks } from "../client/src/lib/frameStrokes";
import { enumerateSubsets, bestSubset, inPublishedRange, RANGES } from "../client/src/lib/shapeSelect";

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;
const LABEL = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];

for (const base of process.argv.slice(2)) {
  const j = base.replace(/\.json$/, "") + ".json";
  if (!existsSync(j)) { console.log(`${base}: no ${j}`); continue; }
  const meta = JSON.parse(readFileSync(j, "utf8")) as { w: number; h: number };
  const data = new Uint8ClampedArray(readFileSync(j.replace(/\.json$/, ".rgba")));
  console.log(`\n== ${j}  ${meta.w}x${meta.h}`);
  const patch = findNeutralPatch(data, meta.w, meta.h);
  if (patch.patch) applyPatch(data, patch.patch);
  console.log(`  neutral patch: ${patch.patch ? (patch.patch.areaFrac * 100).toFixed(1) + "% of frame, balanced" : "none, uncorrected"}`);
  const masks = strokeMasks(data, meta.w, meta.h);
  const res = candidateBoundaries(masks);
  const det = detectBoundaries(data, meta.w, meta.h);
  console.log(`  strokes: ${res.candidates.length} candidate contacts`);
  console.log(`  detect: ${det.boundaries.length} contacts, ${det.unplaceable.length} unplaceable, ${det.teeth.length} crowns, height ${det.heightPx?.toFixed(0)}px`);
  console.log(`  note: ${det.note}`);
  if (det.six.length) console.log(`  six: ${det.six.map((b) => b.toFixed(0)).join(", ")}`);
  if (det.debug?.blobs) console.log(`  band: ${det.debug.blobs} valleys, floor ${det.debug.yCut.toFixed(0)} px, kept ${det.debug.innerDrops.map((v) => v.toFixed(0)).join("/")}, dropped ${det.debug.gapDrops.map((v) => v.toFixed(0)).join("/") || "none"}`);
  const dbg = det.debug as any;
  if (dbg.depthCut !== undefined) {
    console.log(`  depth: floor ${dbg.depthCut.toFixed(2)} levels, flanks ${dbg.flankCells} cells, ${(dbg.shallow ?? []).length} valleys below the floor, ${(dbg.disagree ?? []).length} where the second opinion disagrees (contactFraction cut ${Number.isFinite(dbg.cfCut) ? dbg.cfCut.toFixed(2) : "not derived"})`);
    if ((dbg.shallow ?? []).length) console.log(`  below the floor px: ${dbg.shallow.map((r: number[]) => `${r[0]}:${r[1]}`).join(" ")}`);
    if ((dbg.disagree ?? []).length) console.log(`  disagree px: ${dbg.disagree.map((r: number[]) => `${r[0]} prom ${r[1]} cf ${r[2]} depth ${r[3]} cfSays ${r[4]}`).join(" | ")}`);
  }
  console.log(`  boundaries px: ${det.boundaries.map((b) => b.toFixed(1)).join(", ")}`);
  const cands = det.boundaries.length >= 7 ? det.boundaries : res.candidates;
  console.log(`  page would use: ${det.boundaries.length >= 7 ? "detect" : "stroke candidates (detect found fewer than 7)"} -> ${cands.length} candidates`);
  if (!cands.length) { console.log("  RESULT: refuses, nothing to search"); continue; }
  const subs = enumerateSubsets(cands, meta.w);
  const best = bestSubset(subs, "plain");
  console.log(`  arrangements: ${subs.length}`);
  if (!best) { console.log("  RESULT: refuses, no arrangement to read"); continue; }
  const mm = best.mm.map((v) => v.toFixed(2)).join(", ");
  const inRange = best.mm.filter((v, i) => inPublishedRange(SIX[i], v)).length;
  console.log(`  best: k=${best.k.toFixed(3)} px/mm  rms=${best.rms.toFixed(2)} mm`);
  console.log(`  widths mm: ${mm}`);
  console.log(`  in published bands: ${inRange} of 6`);
  console.log(`  contact uncertainty: +/- ${((2 * DETECT_STEP_PX) / best.k).toFixed(2)} mm`);
  console.log(`  RESULT: ${inRange} of 6 widths printed, ${best.boundaries.length} contacts chosen`);
}

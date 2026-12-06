/**
 * The design page's read chain over a directory of frame dumps, one JSON line per frame.
 *
 * Same functions, same order as design-page.tsx onFile(): neutral patch, strokes, detection, width search, then the
 * refusal rule the page applies. It is how the threshold in docs/open-items.md was measured, and how a change to the
 * detector is shown to move the answer/refuse counts rather than asserted to. Frames are dumps of photographs and never
 * live in the repository; see script/probe-frame.ts for the dump command.
 *
 *   npx tsx script/survey-frames.ts /tmp/frames3
 */
import { readFileSync, readdirSync } from "node:fs";
import { DETECT_STEP_PX, detectBoundaries } from "../client/src/lib/detectEdges";
import { findNeutralPatch, applyPatch } from "../client/src/lib/neutralPatch";
import { candidateBoundaries, strokeMasks } from "../client/src/lib/frameStrokes";
import { enumerateSubsets, bestSubset, inPublishedRange, fitResidualLimitMm, RANGES } from "../client/src/lib/shapeSelect";

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
  const meta = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as { w: number; h: number };
  const data = new Uint8ClampedArray(readFileSync(`${dir}/${f.replace(/\.json$/, ".rgba")}`));
  const patch = findNeutralPatch(data, meta.w, meta.h);
  if (patch.patch) applyPatch(data, patch.patch);
  const masks = strokeMasks(data, meta.w, meta.h);
  const res = candidateBoundaries(masks);
  const det = detectBoundaries(data, meta.w, meta.h);
  const fromDetect = det.boundaries.length >= 7;
  const cands = fromDetect ? det.boundaries : res.candidates;
  const subs = cands.length ? enumerateSubsets(cands, meta.w) : [];
  const best = bestSubset(subs, "plain");
  const limit = best ? fitResidualLimitMm(best.k, DETECT_STEP_PX) : NaN;
  console.log(JSON.stringify({
    frame: f.replace(/\.json$/, ""),
    w: meta.w,
    h: meta.h,
    contacts: det.boundaries.length,
    crowns: det.teeth.length,
    fromDetect,
    cands: cands.length,
    arrangements: subs.length,
    k: best ? +best.k.toFixed(3) : null,
    rms: best ? +best.rms.toFixed(3) : null,
    looRms: best ? +best.looRms.toFixed(3) : null,
    sym: best ? +best.sym.toFixed(3) : null,
    mm: best ? best.mm.map((v) => +v.toFixed(2)) : null,
    inBand: best ? best.mm.filter((v, i) => inPublishedRange(SIX[i], v)).length : 0,
    worstOutside: best
      ? +Math.max(...best.mm.map((v, i) => (v < RANGES[SIX[i]][0] ? RANGES[SIX[i]][0] - v : v > RANGES[SIX[i]][1] ? v - RANGES[SIX[i]][1] : 0))).toFixed(2)
      : null,
    limit: best ? +limit.toFixed(3) : null,
    refused: best ? best.rms > limit : true,
  }));
}

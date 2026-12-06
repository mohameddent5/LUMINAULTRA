/** Run the detector and the width fit over real photographic frames given as raw RGBA dumps. */
import { readFileSync, readdirSync } from "node:fs";
import { detectBoundaries } from "../client/src/lib/detectEdges";
import { enumerateSubsets, bestSubset, RANGES } from "../client/src/lib/shapeSelect";

const dir = process.argv[2] ?? "/tmp/frames";
const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;
const LABEL = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];
for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
  const meta = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const data = new Uint8ClampedArray(readFileSync(`${dir}/${f.replace(/\.json$/, ".rgba")}`));
  const det = detectBoundaries(data, meta.w, meta.h);
  const d = det.debug;
  const sub = det.boundaries.length >= 7 ? enumerateSubsets(det.boundaries, meta.w) : [];
  const best = bestSubset(sub, "plain");
  const out = best
    ? best.mm.map((mm, i) => {
        const b = RANGES[SIX[i]];
        const inside = mm >= b[0] && mm <= b[1];
        return `${LABEL[i]} ${mm.toFixed(2)}${inside ? "" : ` OUT(${b[0]}-${b[1]})`}`;
      }).join(" | ")
    : "";
  console.log(`== ${f.replace(/\.json$/, "")} ${meta.w}x${meta.h}`);
  console.log(`   mask: lCut ${d.lCut} yCut ${d.yCut} blobs ${d.blobs} row ${d.row} mouth ${d.mouth.join(",")}`);
  console.log(`   contacts ${det.boundaries.length} unplaceable ${det.unplaceable.length} [${det.unplaceable.join(",")}]`);
  console.log(`   arrangements ${sub.length}${best ? ` k ${best.k.toFixed(2)} rms ${best.rms.toFixed(2)}` : ""}`);
  if (best) {
    const inR = best.mm.filter((mm, i) => mm >= RANGES[SIX[i]][0] && mm <= RANGES[SIX[i]][1]).length;
    console.log(`   ${out}`);
    console.log(`   in range ${inR} of 6, plain ${best.plain.toFixed(2)}`);
  }
  console.log(`   note: ${det.note.slice(0, 220)}`);
}

import { readFileSync, writeFileSync } from "node:fs";
import { detectBoundaries } from "../client/src/lib/detectEdges";
const [jsonPath, outPath] = process.argv.slice(2);
const meta = JSON.parse(readFileSync(jsonPath, "utf8"));
const data = new Uint8ClampedArray(readFileSync(jsonPath.replace(/\.json$/, ".rgba")));
const det = detectBoundaries(data, meta.w, meta.h);
const m = det.maskSmall;
writeFileSync(outPath, JSON.stringify({
  w: meta.w, h: meta.h, src: meta.src,
  boundaries: det.boundaries, unplaceable: det.unplaceable,
  mouth: det.debug.mouth, debug: det.debug,
  mask: { w: m.w, h: m.h, step: m.step, data: Array.from(m.data) },
}));
console.log("wrote", outPath, det.boundaries.length, "contacts");

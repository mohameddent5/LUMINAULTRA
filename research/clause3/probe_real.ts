/** Run the real detector over the photographs that are actually in the repository. */
import { readFileSync } from "node:fs";
import { decodePng } from "./png";
import { detectBoundaries } from "../../client/src/lib/detectEdges";

for (const f of process.argv.slice(2)) {
  const r = decodePng(readFileSync(f));
  const n = r.w * r.h;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    rgba[i * 4] = r.rgb[i * 3];
    rgba[i * 4 + 1] = r.rgb[i * 3 + 1];
    rgba[i * 4 + 2] = r.rgb[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }
  const d = detectBoundaries(rgba, r.w, r.h);
  const deg = d.teeth.filter((t) => !Number.isFinite(t.y0) || !Number.isFinite(t.y1) || t.x1 - t.x0 < 8).length;
  console.log(f, `${r.w}x${r.h}`, "blocks", d.teeth.length, "degenerate", deg, "|", d.teeth.map((t) => `${Math.round(t.x0)},${Math.round(t.y0)} ${Math.round(t.x1 - t.x0)}x${Math.round(t.y1 - t.y0)}`).join(" "));
}

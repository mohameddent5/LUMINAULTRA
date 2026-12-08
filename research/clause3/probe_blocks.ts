/** Blocks for the two pictures: 01_base under the detector, and one repo sample image. */
import { readFileSync, writeFileSync } from "node:fs";
import { decodePng } from "./png";
import { detectBoundaries } from "../../client/src/lib/detectEdges";

function boxesOf(file: string) {
  const r = decodePng(readFileSync(file));
  const n = r.w * r.h;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = r.rgb[i * 3];
    data[i * 4 + 1] = r.rgb[i * 3 + 1];
    data[i * 4 + 2] = r.rgb[i * 3 + 2];
    data[i * 4 + 3] = 255;
  }
  const d = detectBoundaries(data, r.w, r.h);
  return {
    file,
    w: r.w,
    h: r.h,
    note: d.note,
    blocks: d.teeth.map((t) => ({ x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, y0r: t.y0r, y1r: t.y1r })),
  };
}
writeFileSync(
  "/tmp/blocks.json",
  JSON.stringify([boxesOf("research/clause3/frames/01_base.png"), boxesOf("client/public/samples/img1.png")], null, 1),
);
console.log("written");

/** The exact call, printed, so the caller can be ruled in or out. */
import { readFileSync } from "node:fs";
import { decodePng } from "./png";
import { detectBoundaries } from "../../client/src/lib/detectEdges";

const f = process.argv[2];
const r = decodePng(readFileSync(f));
const n = r.w * r.h;
const data = new Uint8ClampedArray(n * 4);
for (let i = 0; i < n; i++) {
  data[i * 4] = r.rgb[i * 3];
  data[i * 4 + 1] = r.rgb[i * 3 + 1];
  data[i * 4 + 2] = r.rgb[i * 3 + 2];
  data[i * 4 + 3] = 255;
}
console.log("file", f);
console.log("decoder returned w", r.w, "h", r.h, "rgb bytes", r.rgb.length, "= 3 per pixel:", r.rgb.length === n * 3);
console.log("call detectBoundaries(data, w, h) with data.length", data.length, "= bytes per pixel", data.length / n);
console.log("first pixel rgba", data[0], data[1], data[2], data[3], "| last pixel rgba", data[data.length - 4], data[data.length - 3], data[data.length - 2], data[data.length - 1]);
const d = detectBoundaries(data, r.w, r.h);
console.log("blocks", d.teeth.length, "heightPx", d.heightPx, "six", JSON.stringify(d.six), "note:", d.note);
d.teeth.forEach((t, i) =>
  console.log(`  block ${i}: x0 ${t.x0} x1 ${t.x1} y0 ${t.y0} y1 ${t.y1} y0r ${t.y0r} y1r ${t.y1r} split ${!!t.split}`),
);

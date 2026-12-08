/**
 * Known-answer inputs for the vertical read.
 *
 * The question: does `edgeOf` / `runOf` decline when the edge is unclear, or whenever the frame does
 * not yield a row of crowns? A clean rectangle has an unambiguous top and bottom, so if its vertical
 * comes back empty the answer is the second one.
 */
import { detectBoundaries } from "../../client/src/lib/detectEdges";

type Px = [number, number, number];
const ENAMEL: Px = [232, 226, 196];
const DARK: Px = [40, 30, 34];
const GREY: Px = [128, 128, 128];

function run(name: string, w: number, h: number, paint: (x: number, y: number) => Px) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      const p = (y * w + x) * 4;
      data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
    }
  }
  const d = detectBoundaries(data, w, h);
  const fmt = d.teeth
    .map((t) => `x${t.x0}-${t.x1} y${Number.isNaN(t.y0) ? "NaN" : t.y0}-${Number.isNaN(t.y1) ? "NaN" : t.y1} run${Number.isNaN(t.y0r) ? "NaN" : `${t.y0r}-${t.y1r}`}`)
    .join(" | ");
  console.log(`${name}\n  blocks ${d.teeth.length} heightPx ${d.heightPx}\n  ${fmt || "(none)"}`);
}

const W = 240, H = 160;
const one = (x: number, y: number): Px => (x >= 60 && x < 180 && y >= 35 && y < 125 ? ENAMEL : DARK);
run("1. one enamel rectangle 120x90 on dark", W, H, one);
run("2. same rectangle, 1 px grey line on its bottom edge", W, H, (x, y) => (x >= 60 && x < 180 && y === 125 ? GREY : one(x, y)));
run("3. same rectangle, 1 px grey line on its top edge", W, H, (x, y) => (x >= 60 && x < 180 && y === 34 ? GREY : one(x, y)));
const six = (x: number, y: number): Px => {
  if (y < 35 || y >= 125) return DARK;
  const k = Math.floor((x - 6) / 40);
  const inBlock = x >= 6 && k < 6 && x - (6 + k * 40) < 34;
  return inBlock ? ENAMEL : DARK;
};
run("4. a row of six enamel rectangles 34x90, 6 px gaps", W, H, six);
run("5. the same row of six, 1 px grey line along their bottom edges", W, H, (x, y) => (y === 125 && six(x, y - 1) === ENAMEL ? GREY : six(x, y)));

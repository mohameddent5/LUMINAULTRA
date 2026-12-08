/** Known-answer inputs for detectBoundaries: if these come back wrong, the caller is wrong. */
import { detectBoundaries } from "../../client/src/lib/detectEdges";

function run(name: string, w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      const p = (y * w + x) * 4;
      data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
    }
  }
  const d = detectBoundaries(data, w, h);
  console.log(
    `${name}: ${w}x${h}, buffer ${data.length} bytes = ${data.length / (w * h)} per pixel | blocks ${d.teeth.length}` +
      (d.teeth.length ? " | " + d.teeth.map((t) => `${Math.round(t.x0)},${Math.round(t.y0)} ${Math.round(t.x1 - t.x0)}x${Math.round(t.y1 - t.y0)}`).join(" ") : ""),
  );
}

// a flat white field: no enamel island, no mouth, so no crowns can be claimed
run("flat white", 64, 64, () => [255, 255, 255]);
// a dark field: no enamel at all
run("flat dark", 64, 64, () => [20, 20, 20]);
// one enamel-coloured rectangle on a dark mouth, 40 x 30 at (12, 20)
run("one enamel block 40x30 on dark", 64, 64, (x, y) => (x >= 12 && x < 52 && y >= 20 && y < 50 ? [232, 226, 196] : [40, 30, 34]));
// the same block, but the whole frame 240x160 with the block 120x90, to see whether the block size is
// reported as the block or as a fixed window
run("one enamel block 120x90 on dark", 240, 160, (x, y) => (x >= 60 && x < 180 && y >= 35 && y < 125 ? [232, 226, 196] : [40, 30, 34]));

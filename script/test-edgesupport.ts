/**
 * Edge support must separate a contour that lies on an edge from one that does not, before any tolerance is chosen on a real
 * frame. Synthetic image, no canvas needed: a bright rectangle on a dark field, so the true border is known exactly.
 */
import { toGray, sobel, edgeMask, distanceField, support, EDGE_THRESHOLD } from "../client/src/lib/edgeSupport";

const W = 200, H = 200;
const data = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * 4;
  const on = x >= 60 && x <= 140 && y >= 40 && y <= 160;
  data[i] = data[i + 1] = data[i + 2] = on ? 230 : 20;
  data[i + 3] = 255;
}
const g = toGray({ data, width: W, height: H });
const dist = distanceField(edgeMask(sobel(g), EDGE_THRESHOLD), W, H);
const rect = (dx: number, dy: number) => {
  const pts: { x: number; y: number }[] = [];
  for (let x = 60; x <= 140; x++) pts.push({ x: x + dx, y: 40 + dy });
  for (let y = 40; y <= 160; y++) pts.push({ x: 140 + dx, y: y + dy });
  for (let x = 140; x >= 60; x--) pts.push({ x: x + dx, y: 160 + dy });
  for (let y = 160; y >= 40; y--) pts.push({ x: 60 + dx, y: y + dy });
  return pts;
};
const on = support(rect(0, 0), dist, W, H);
// Shifted on both axes: a shift on one axis alone leaves the other two sides sitting on the real border, which would make the
// test pass or fail on the geometry of the fixture rather than on the check.
const off = support(rect(20, 20), dist, W, H);
console.log("on the edge :", JSON.stringify(on));
console.log("20 px off   :", JSON.stringify(off));
// The gap is the assertion, not one side of it: the check has to separate the two states by a wide margin.
const ok = on.frac.within3 > 0.9 && off.frac.within3 <= 0.1 && off.medianPx > 15 && on.frac.within3 - off.frac.within3 > 0.85;
if (!ok) { console.error("FAIL: edge support does not separate a contour on the edge from one 20 px off"); process.exit(1); }
console.log("ok: a contour on the edge passes and the same contour 20 px off does not");

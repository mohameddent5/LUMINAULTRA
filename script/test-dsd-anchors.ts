/**
 * The fixed frames, and the one assertion that cannot be gamed: no anchor of any kind may sit
 * above the crown it belongs to.
 *
 * A zenith read from "something red above this crown" is how two crosses ended up on a nose
 * bridge and two more on a lip. Both are above the enamel block's own top edge, so both are
 * caught by geometry rather than by eye: an anchor must lie inside its own crown's vertical
 * extent. This test names every anchor that does not.
 *
 *   tsx script/test-dsd-anchors.ts
 *
 * The frames are real captures and live outside this repository, in $DSD_FIXTURES or
 * ~/lumina-fixtures/fixed. When that directory is absent the test skips cleanly and says so.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { decodePng } from "../research/clause3/png";
import { detectBoundaries } from "../client/src/lib/detectEdges";
import { incisalEdge, spansFromBlocks, zenith } from "../research/dsd/anchors";
import type { Img } from "../research/dsd/anchors";

const dir = process.env.DSD_FIXTURES || join(homedir(), "lumina-fixtures", "fixed");
const frames = ["no_gingival_margin.png", "gingival_margin_visible.png"];
const TOL = 2; // px of slack: the block edge and the anchor column need not agree to the pixel

function load(path: string): Img {
  const r = decodePng(readFileSync(path));
  const n = r.w * r.h;
  const luma = new Float32Array(n);
  const rg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const R = r.rgb[i * 3], G = r.rgb[i * 3 + 1], B = r.rgb[i * 3 + 2];
    luma[i] = 0.299 * R + 0.587 * G + 0.114 * B;
    rg[i] = R - G;
  }
  return { w: r.w, h: r.h, rgb: r.rgb, luma, rg };
}

let failures = 0;
let checked = 0;
const skip: string[] = [];
for (const f of frames) {
  const path = join(dir, f);
  if (!existsSync(path)) {
    skip.push(f);
    continue;
  }
  const img = load(path);
  const rgba = new Uint8ClampedArray(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    rgba[i * 4] = img.rgb[i * 3];
    rgba[i * 4 + 1] = img.rgb[i * 3 + 1];
    rgba[i * 4 + 2] = img.rgb[i * 3 + 2];
    rgba[i * 4 + 3] = 255;
  }
  const det = detectBoundaries(rgba, img.w, img.h);
  console.log(`${f}: ${det.teeth.length} crown block(s)`);
  if (det.teeth.length === 0) {
    // silence is not a refusal: a frame must report what it found, even when that is little
    console.log(`  FAIL ${f}: the detector reported no crowns at all, and a silent frame cannot be told apart from a working one`);
    failures++;
    continue;
  }
  const spans = spansFromBlocks(det.teeth.map((t) => ({ x0: t.x0, x1: t.x1 })));
  spans.forEach((span, i) => {
    const block = det.teeth[i];
    const top = Math.min(block.y0, block.y1);
    const zen = zenith(img, span);
    const inc = incisalEdge(img, span);
    for (const [kind, a] of [["zenith", zen], ["incisal", inc]] as const) {
      if (a.status !== "found") continue;
      checked++;
      if (a.y < top - TOL) {
        console.log(
          `  FAIL ${f} ${span.label}: ${kind} at (${a.x},${a.y}) is ${Math.round(top - a.y)} px above the crown's own top edge y${Math.round(top)},` +
            ` which is not that tooth: ${a.cause ?? "no cause recorded"}`,
        );
        failures++;
      }
    }
  });
}

if (skip.length === frames.length) {
  console.log(`fixtures absent at ${dir}: skipping cleanly, nothing measured.`);
  process.exit(0);
}
if (skip.length) console.log(`skipped, not present: ${skip.join(", ")}`);
console.log(`\n${checked} anchor(s) inside their own crown checked, ${failures} outside it.`);
process.exit(failures ? 1 : 0);

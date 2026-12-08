/**
 * The fixed frames, and the one assertion that cannot be gamed: an anchor must be placeable inside
 * the crown it names.
 *
 * A zenith read from "something red above this crown" is how two crosses ended up on a nose bridge
 * and two more on a lip. The first version of this guard compared each anchor with the crown
 * block's own top edge, and it passed on all of them, because the detector refuses the block's
 * vertical extent on these frames (y0 and y1 are NaN) and `a.y < NaN - TOL` is false. A bound that
 * cannot be evaluated is not a bound, so the guard now fails closed: an anchor with no crown extent
 * to place it in is a failure, and so is one that sits further from the enamel than a cervical
 * margin could plausibly be.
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
import { enamelExtent, incisalEdge, spansFromBlocks, zenith } from "../research/dsd/anchors";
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
    const width = Math.max(1, span.x1 - span.x0);
    const band = enamelExtent(img, span);
    const bandH = band.bot - band.top;
    // The band's height in crown widths. On the drawn plate this is 1.1 to 1.4, which is what an
    // anterior crown is; on these two photographs it runs to 50 and more, because the enamel test is
    // brightness and chroma and these frames are flash-lit. So it is printed as context and not
    // asserted: the assertion below is that the anchor can be placed, and it cannot be placed by a
    // band that is not a crown.
    const bandCrowns = bandH / width;
    const zen = zenith(img, span);
    const inc = incisalEdge(img, span);
    for (const [kind, a] of [["zenith", zen], ["incisal", inc]] as const) {
      if (a.status !== "found") continue;
      checked++;
      const edge = kind === "zenith" ? band.top : band.bot;
      const fromBand = a.y === null ? 0 : Math.abs(a.y - edge);
      const crowns = bandH > 0 ? fromBand / bandH : NaN;
      if (!Number.isFinite(top)) {
        console.log(
          `  FAIL ${f} ${span.label}: ${kind} at (${a.x},${a.y}) cannot be placed in its crown, because the detector refused this` +
            ` crown's vertical extent (y0 and y1 are NaN) and nothing else on the frame fixes it. The enamel band under the anchor runs` +
            ` y${Math.round(band.top)} to y${Math.round(band.bot)}, ${Math.round(bandH)} px tall on a ${width} px wide span, which is` +
            ` ${bandCrowns.toFixed(1)} crown widths where an anterior crown is 1.0 to 2.2, and the anchor sits ${Math.round(fromBand)} px` +
            ` (${Number.isFinite(crowns) ? crowns.toFixed(2) : "n/a"} of that band's height) from its ${kind === "zenith" ? "top" : "bottom"} edge.` +
            ` Band top and bottom are enamelExtent's medians over ${band.columns} columns. An anchor that cannot be placed inside the crown it names is not an anchor.`,
        );
        failures++;
        continue;
      }
      if (a.y < top - TOL) {
        console.log(
          `  FAIL ${f} ${span.label}: ${kind} at (${a.x},${a.y}) is ${Math.round(top - a.y)} px above the crown's own top edge y${Math.round(top)},` +
            ` which is not that tooth: ${a.cause ?? "no cause recorded"}`,
        );
        failures++;
        continue;
      }
      // The cervical bound, when there is a crown extent to place the anchor in: no anchor may sit
      // more than half a crown height away from the enamel edge it belongs to, the crown height
      // being the enamel band's own height and the edge being its top for a zenith, its bottom for
      // an incisal edge. Both numbers are printed on failure.
      if (bandH > 0 && crowns > 0.5) {
        console.log(
          `  FAIL ${f} ${span.label}: ${kind} at (${a.x},${a.y}) is ${Math.round(fromBand)} px from the enamel band's` +
            ` ${kind === "zenith" ? "top" : "bottom"} edge y${Math.round(edge)}, ${crowns.toFixed(2)} crown heights where half of one is allowed` +
            ` (crown height ${Math.round(bandH)} px, the band's own top to bottom, enamelExtent over ${band.columns} columns)`,
        );
        failures++;
      }
    }
  });
}

// Absent fixtures are not a pass. This test needs his patient photographs, which live outside the
// repository by design and must never be committed, pushed or uploaded, so on any other machine it
// cannot run. Exiting 0 there turned the guard into a silent green that only a person running it by
// hand could tell apart from a real pass, so absence now exits non-zero and says it measured nothing.
if (skip.length === frames.length) {
  console.error(
    `fixtures absent at ${dir}: NOTHING MEASURED. This is not a pass. The anchor guard can only be verified on a machine` +
      ` that holds the two fixed frames, which are outside the repository on purpose; set DSD_FIXTURES to that directory to run it.`,
  );
  process.exit(1);
}
if (skip.length) {
  console.error(
    `${skip.length} of ${frames.length} frames absent at ${dir}: ${skip.join(", ")}. The guard covered only what was present, so this is not a pass for the absent frames.`,
  );
  process.exit(1);
}
console.log(`\n${checked} anchor(s) checked, ${failures} could not be placed inside their own crown.`);
// A guard whose result nothing reads is not a guard: the FAIL lines above were printed while this
// script exited 0, which is how the last version passed in a runner for as long as it did.
if (failures > 0) process.exit(1);
process.exit(failures ? 1 : 0);

/**
 * Run the crown-ordering dynamic program over a detection list saved as JSON.
 *
 * Usage: npx tsx script/order-detections.ts path/to/detections.json
 *
 * The JSON is either an array of detections or an object with a `detections` array, each entry:
 *   { "label": "Central Incisor", "confidence": 0.93, "x0": 100, "y0": 200, "x1": 398, "y1": 664 }
 * Class names are matched case- and space-insensitively against the six positions, so "central incisor" and
 * "Central Incisor" are the same class. Nothing here loads a model: this reads numbers that were produced elsewhere,
 * which is what keeps the AGPL weights out of the repo.
 */
import { readFileSync } from "node:fs";
import { orderFrontSix, type CrownBox } from "../client/src/lib/crownOrder";

const path = process.argv[2];
if (!path) {
  console.error("usage: tsx script/order-detections.ts path/to/detections.json");
  process.exit(2);
}
const raw = JSON.parse(readFileSync(path, "utf8")) as CrownBox[] | { detections: CrownBox[] };
const dets = Array.isArray(raw) ? raw : raw.detections;
if (!Array.isArray(dets) || !dets.length) {
  console.error("no detections in that file");
  process.exit(2);
}

const out = orderFrontSix(dets);
console.log(`${dets.length} detections read from ${path}`);
if (!out.ok) {
  console.log(`REFUSED: ${out.reason}`);
  process.exit(0);
}
console.log(`picked ${out.six.length}, summed confidence ${out.sumConfidence}, weakest ${out.weakest}`);
out.six.forEach((d, i) => {
  console.log(
    `  ${i + 1}  ${d.label.padEnd(16)} conf ${d.confidence.toFixed(2)}  centre ${out.centres[i]}  width ${out.widthsPx[i]} px  box x ${Math.round(d.x0)}-${Math.round(d.x1)}`,
  );
});
const span = out.widthsPx.reduce((a, b) => a + b, 0);
console.log(`  widths px: ${out.widthsPx.join(", ")}  span ${span} px`);

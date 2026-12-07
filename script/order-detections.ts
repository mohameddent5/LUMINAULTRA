/**
 * Run the crown-ordering dynamic program over a detection list saved as JSON.
 *
 * Usage: npx tsx script/order-detections.ts path/to/detections.json [--boxes]
 *
 * Accepts either a bare array of detections, `{ detections: [...] }`, or the per-frame export this project received
 * from the segmentation model: `{ "<file>.jpg": { width, height, imgsz, conf_floor, detections: [...] } }`, where each
 * detection is `{ cls, conf, box: [x0,y0,x1,y1], mask_extent: [x0,y0,x1,y1] }`.
 *
 * Widths are read from `mask_extent` when it is present, because a mask's horizontal extent is the crown's edge while
 * its vertical extent bleeds into the gingiva - mask height is not crown height. `--boxes` reads the model's boxes
 * instead, so the two can be compared.
 *
 * Nothing here loads a model: this reads numbers produced elsewhere, which is what keeps the AGPL weights out of the
 * repo.
 */
import { readFileSync } from "node:fs";
import { orderFrontSix, type CrownBox } from "../client/src/lib/crownOrder";

type RawDet = { cls?: string; label?: string; conf?: number; confidence?: number; box?: number[]; mask_extent?: number[] };
type Frame = { width?: number; height?: number; imgsz?: number; conf_floor?: number; detections?: RawDet[] };

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith("--"));
const useBoxes = args.includes("--boxes");
if (!path) {
  console.error("usage: tsx script/order-detections.ts path/to/detections.json [--boxes]");
  process.exit(2);
}

const toBox = (d: RawDet): CrownBox | null => {
  const r = (!useBoxes && d.mask_extent ? d.mask_extent : d.box) ?? null;
  const label = d.cls ?? d.label ?? "";
  const confidence = d.conf ?? d.confidence ?? 0;
  if (!r || r.length !== 4 || !label) return null;
  return { label, confidence, x0: r[0], y0: r[1], x1: r[2], y1: r[3] };
};

const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
const frames: [string, RawDet[]][] = [];
if (Array.isArray(raw)) {
  frames.push([path, raw as RawDet[]]);
} else if (typeof raw === "object" && raw !== null && Array.isArray((raw as { detections?: RawDet[] }).detections)) {
  frames.push([path, (raw as { detections: RawDet[] }).detections]);
} else if (typeof raw === "object" && raw !== null) {
  for (const [name, v] of Object.entries(raw as Record<string, Frame>)) {
    if (Array.isArray(v?.detections)) frames.push([name, v.detections]);
  }
}
if (!frames.length) {
  console.error("no detections found in that file");
  process.exit(2);
}

for (const [name, list] of frames) {
  const dets = list.map(toBox).filter((d): d is CrownBox => d !== null);
  console.log(`\n== ${name} - ${list.length} detections (${dets.length} readable), widths from ${useBoxes ? "boxes" : "mask extents"}`);
  const out = orderFrontSix(dets);
  console.log(`   collapse: ${list.length} raw -> ${list.length - out.collapsed} kept (${out.collapsed} overlapping duplicate(s) removed)`);
  if (!out.ok) {
    console.log(`   REFUSED: ${out.reason}`);
    // A refusal on the confidence floors means a six did satisfy the arch proportions and was thrown out for its
    // confidence. Print that six, so the reason on the page is auditable rather than asserted.
    if (/floor/.test(out.reason)) {
      const loose = orderFrontSix(dets, { minWeakest: 0, minMean: 0 });
      if (loose.ok) {
        const w = loose.widthsPx;
        console.log(`   the six the proportions admitted, then the floor rejected: ${w.join(", ")} px, weakest ${loose.weakest}`);
        loose.six.forEach((d, i) => console.log(`     ${i + 1}  ${d.label.padEnd(16)} conf ${d.confidence.toFixed(2)}  x ${Math.round(d.x0)}-${Math.round(d.x1)}`));
        console.log(
          `     ratios: canine/central ${(w[0] / w[2]).toFixed(2)} and ${(w[5] / w[3]).toFixed(2)}, lateral/central ${(w[1] / w[2]).toFixed(2)} and ${(w[4] / w[3]).toFixed(2)}`,
        );
      }
    }
    continue;
  }
  out.six.forEach((d, i) => {
    console.log(
      `   ${i + 1}  ${d.label.padEnd(16)} conf ${d.confidence.toFixed(2)}  x ${Math.round(d.x0)}-${Math.round(d.x1)}  width ${out.widthsPx[i]} px`,
    );
  });
  const span = Math.round(Math.max(...out.six.map((d) => d.x1)) - Math.min(...out.six.map((d) => d.x0)));
  console.log(`   widths px: ${out.widthsPx.join(", ")}  sum ${out.widthsPx.reduce((a, b) => a + b, 0)}  outer span ${span}`);
  console.log(`   summed confidence ${out.sumConfidence}, weakest ${out.weakest}`);
}

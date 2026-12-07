/**
 * Anchor the front six on the two centrals and print measured against predicted, per frame.
 *
 * Usage: npx tsx script/anchor-six.ts path/to/detections.json
 *
 * Reads the same export the ordering runner reads: a per-frame map of { width, height, detections: [{cls, conf, box,
 * mask_extent}] }. Duplicates are collapsed first with the same rule the ordering module uses, then the two centrals
 * give k, the papers' ratios give the outer four predictions, and the detections are measured inside each prediction's
 * window. Every outer tooth prints whether its number is measured or predicted.
 */
import { readFileSync } from "node:fs";
import { anchorFrontSix } from "../client/src/lib/centralAnchor";
import { collapseDuplicates, type CrownBox } from "../client/src/lib/crownOrder";

type RawDet = { cls?: string; conf?: number; box?: number[]; mask_extent?: number[] };
type Frame = { width?: number; height?: number; detections?: RawDet[] };

const path = process.argv[2];
if (!path) {
  console.error("usage: tsx script/anchor-six.ts path/to/detections.json");
  process.exit(2);
}
const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, Frame>;

for (const [name, frame] of Object.entries(raw)) {
  const dets: CrownBox[] = (frame.detections ?? [])
    .map((d) => {
      const r = d.mask_extent ?? d.box;
      if (!r || r.length !== 4) return null;
      return { label: d.cls ?? "", confidence: d.conf ?? 0, x0: r[0], y0: r[1], x1: r[2], y1: r[3] } as CrownBox;
    })
    .filter((d): d is CrownBox => d !== null);
  const kept = collapseDuplicates(dets);
  console.log(`\n== ${name}  ${frame.width}x${frame.height}  ${dets.length} detections -> ${kept.length} after collapse`);
  const out = anchorFrontSix(kept);
  if (!out.ok) {
    console.log(`   REFUSED: ${out.reason}`);
    continue;
  }
  console.log(`   centrals ${out.centralPx[0]} px (${out.centrals[0].confidence.toFixed(2)}) and ${out.centralPx[1]} px (${out.centrals[1].confidence.toFixed(2)}), midline ${out.midlinePx}, k ${out.k.toFixed(2)} px/mm`);
  const label = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];
  out.teeth.forEach((t, i) => {
    const m = t.measuredPx == null ? "   -   " : `${t.measuredPx}`.padStart(6);
    const mm = t.measuredMm == null ? "  -  " : t.measuredMm.toFixed(2);
    const d = t.deltaMm == null ? "  -  " : (t.deltaMm > 0 ? "+" : "") + t.deltaMm.toFixed(2);
    const inside = t.insidePublishedSpread == null ? "" : t.insidePublishedSpread ? "inside spread" : "OUTSIDE spread";
    console.log(`   ${label[i].padEnd(10)} measured ${m} px  ${mm} mm   predicted ${t.predictedMm.toFixed(2)} mm (${t.predictedPx} px)  delta ${d} mm  ${t.source.padEnd(9)} ${inside}`);
  });
  const xs = out.teeth.map((t) => (t.box ? Math.round(t.box.x0) : null));
  const xe = out.teeth.map((t) => (t.box ? Math.round(t.box.x1) : null));
  console.log(`   x0 per tooth: ${xs.join(", ")}`);
  console.log(`   x1 per tooth: ${xe.join(", ")}`);
  console.log(`   arch: ${out.arch.ok ? "yes" : "NO - " + out.arch.reasons.join("; ")}`);
}

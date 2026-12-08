/**
 * Render the design layer to JSON so it can be drawn and looked at, which is how the outlines, the axes, the smile curve
 * and the declared widths are checked as a picture rather than as numbers. Writes /tmp/design.json; the drawing itself is
 * a few lines of anything that can plot polygons (the commit that added this used PIL).
 *
 * The references below are a stand-in for a live frame: a midline, six incisal anchors on a smile arch, and a declared
 * scale. They are not a patient and nothing here is measured on one.
 *
 *   npx tsx script/render-anchor-design.ts
 */
import { writeFileSync } from "node:fs";
import { DECLARED_CENTRAL_MM, RED_RATIO, designFromRefs } from "../client/src/lib/anchorOutline";

const W = 1200;
const H = 700;
const midX = W / 2;
const iw = 900;
const span = iw * 0.88;
const wc = span / (2 * (RED_RATIO[0] + RED_RATIO[1] + RED_RATIO[2]));
const xs: number[] = [];
let acc = midX - wc * (RED_RATIO[0] + RED_RATIO[1] + RED_RATIO[2]);
RED_RATIO.forEach((r) => {
  xs.push(acc + (r * wc) / 2);
  acc += r * wc;
});
const lipY = (x: number) => 470 - 34 * (1 - Math.pow((x - midX) / 400, 2));
const d = designFromRefs(
  { midX, incisal: xs.map((x) => ({ x, y: lipY(x) })), pxPerMm: wc / DECLARED_CENTRAL_MM, smileHalfPx: iw * 0.55 },
  "propose",
);
writeFileSync(
  "/tmp/design.json",
  JSON.stringify({
    W,
    H,
    teeth: d.teeth.map((t) => ({ kind: t.kind, outline: t.outline, zenith: t.zenith, incisal: t.incisal, widthMm: t.widthMm })),
    curve: d.curve ? { a: d.curve.a, b: d.curve.b, c: d.curve.c, mx: d.curve.mx } : null,
    from: d.curveFrom,
    to: d.curveTo,
    declared: d.declared,
  }),
);
console.log(`design dumped: ${d.teeth.length} teeth, widths ${d.teeth.map((t) => t.widthMm.toFixed(2)).join(", ")} mm, axes ${d.teeth.map((t) => ((t.axisRad * 180) / Math.PI).toFixed(1)).join(", ")} deg`);

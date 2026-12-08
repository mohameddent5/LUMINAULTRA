/**
 * Run the design layer on one still frame and print where it puts the teeth, so a frame can be probed without a webcam.
 *
 * It is a PROBE, not a calibration: the landmarks are passed in by hand and every number here is the layer's response to
 * them. The frame itself never enters the repository - it is read from a dump path given on the command line.
 *
 *   npx tsx script/probe-design-on-frame.ts /tmp/fixed.json 140 625 830 600 470 470 600
 *      frame.json  cornerRx cornerRy cornerLx cornerLy midX lipY openingPx
 *
 * The enamel band is measured from the pixels the way the app's own contact test does (bright and low saturation), so the
 * "real" edges it reports are the visible crown band, not an annotation.
 */
import { readFileSync } from "node:fs";
import { DECLARED_SCALE_SHORT, designFromRefs, mouthRefs } from "../client/src/lib/anchorOutline";

const [file, ...rest] = process.argv.slice(2);
const meta = JSON.parse(readFileSync(file, "utf8")) as { w: number; h: number };
const data = new Uint8ClampedArray(readFileSync(file.replace(/\.json$/, ".rgba")));
const W = meta.w;
const H = meta.h;
const lum = (x: number, y: number) => {
  const i = (y * W + x) * 4;
  return (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
};
const sat = (x: number, y: number) => {
  const i = (y * W + x) * 4;
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const hi = Math.max(r, g, b);
  return hi > 0 ? (hi - Math.min(r, g, b)) / hi : 1;
};
// enamel: bright and low in saturation, the two thresholds contactFlanks uses
const enamel = (x: number, y: number) => lum(x, y) >= 0.55 && sat(x, y) <= 0.3;

// the visible crown band, column by column, inside the mouth's own box
const [crx, cry, clx, cly] = rest.slice(0, 4).map(Number);
const x0 = Math.max(0, Math.round(Math.min(crx, clx)));
const x1 = Math.min(W - 1, Math.round(Math.max(crx, clx)));
const yTop = Math.max(0, Math.round(Math.min(cry, cly)) - 160);
const yBot = Math.min(H - 1, Math.round(Math.max(cry, cly)) + 160);
const band: { x: number; top: number; bot: number }[] = [];
for (let x = x0; x <= x1; x++) {
  let top = -1, bot = -1, run = 0, bestTop = -1, bestLen = 0;
  for (let y = yTop; y <= yBot; y++) {
    if (enamel(x, y)) {
      if (top < 0) top = y;
      bot = y;
      run++;
      if (run > bestLen) { bestLen = run; bestTop = top; }
    } else {
      run = 0;
      top = -1;
    }
  }
  band.push({ x, top: bestTop, bot: bestLen >= 8 ? bestTop + bestLen - 1 : -1 });
}
const withBand = band.filter((b) => b.bot > 0);
const heights = withBand.map((b) => b.bot - b.top).sort((a, b) => a - b);
const medH = heights[Math.floor(heights.length / 2)];
console.log(`frame ${W}x${H}; visible enamel band found in ${withBand.length} of ${band.length} columns, median height ${medH} px`);
if (withBand.length) {
  console.log(`band columns run x ${withBand[0].x} to ${withBand[withBand.length - 1].x}`);
  const at = (x: number) => withBand.find((b) => b.x === x);
  for (let x = withBand[0].x; x <= withBand[withBand.length - 1].x; x += 40) {
    const b = at(x);
    if (b) console.log(`  x ${b.x}: crown visible y ${b.top} to ${b.bot} (${b.bot - b.top} px tall)`);
  }
  // contacts: columns where the visible band is much shorter than its neighbours, which is what a contact does to the band
  const short = withBand.filter((b, i) => {
    const nb = withBand.slice(Math.max(0, i - 6), i + 7);
    const m = nb.reduce((s, q) => s + (q.bot - q.top), 0) / nb.length;
    return b.bot - b.top < m * 0.6;
  });
  const groups: number[][] = [];
  for (const b of short) {
    const g = groups[groups.length - 1];
    if (g && b.x - g[g.length - 1] <= 3) g.push(b.x);
    else groups.push([b.x]);
  }
  console.log(`  columns where the visible band is under 60 per cent of its neighbours (contact-shaped): ${groups.map((g) => Math.round(g.reduce((s, v) => s + v, 0) / g.length)).join(", ")}`);
}

const midX = Number(rest[4]);
const lipY = Number(rest[5]);
const opening = Number(rest[6]);
// The lower lip is the design's only lip reference. With --band-lip it is taken from the measured bottom of the visible
// crown band, which is where the lower lip's inner border sits on a frame like this one; without it, the flat line given
// on the command line is used, which is a deliberate way to show what a flat lip does to the arch axes.
const useBandLip = process.argv.includes("--band-lip");
const lowerLip = Array.from({ length: 11 }, (_, i) => {
  const x = crx + ((clx - crx) * i) / 10;
  if (useBandLip && withBand.length) {
    let best = withBand[0];
    for (const b of withBand) if (Math.abs(b.x - x) < Math.abs(best.x - x)) best = b;
    return { x, y: best.bot };
  }
  return { x, y: lipY };
});
if (useBandLip) console.log(`lower lip taken from the band's bottom: ${lowerLip.map((q) => `${Math.round(q.x)}:${Math.round(q.y)}`).join(" ")}`);
const frame = mouthRefs({
  cornerR: { x: crx, y: cry },
  cornerL: { x: clx, y: cly },
  lowerLip,
  midline: { x: midX, y: (cry + cly) / 2 },
  opening,
  smileHalfPx: Math.abs(clx - crx) * 0.55,
});
const d = designFromRefs(frame.refs, "propose");
console.log(`\nlandmarks given by hand: corners (${crx},${cry}) and (${clx},${cly}), midline x ${midX}, lower lip y ${lipY}, opening ${opening} px`);
console.log(`declared scale: ${frame.refs.pxPerMm.toFixed(2)} px/mm from a ${(8.5 * frame.refs.pxPerMm).toFixed(1)} px central`);
console.log(`design places ${d.teeth.length} teeth:`);
for (const t of d.teeth) {
  const c = frame.toCanvas(t.incisal);
  const z = frame.toCanvas(t.zenith);
  console.log(
    `  ${t.kind.padEnd(7)} width ${t.widthMm.toFixed(2)} mm = ${t.widthPx.toFixed(1)} px, height ${t.heightPx.toFixed(1)} px; ` +
      `incisal at (${c.x.toFixed(0)}, ${c.y.toFixed(0)}), zenith at (${z.x.toFixed(0)}, ${z.y.toFixed(0)}), axis ${((t.axisRad * 180) / Math.PI).toFixed(1)} deg`,
  );
}
console.log(`\nthe overlay prints, word for word:`);
for (const t of d.teeth) console.log(`  under each tooth: "${t.widthMm.toFixed(1)} mm"`);
console.log(`  along the bottom, the one line the overlay draws: "${DECLARED_SCALE_SHORT}"`);
for (const n of d.notes) console.log(`  note: ${n}`);

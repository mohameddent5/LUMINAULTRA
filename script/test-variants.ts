/**
 * The same mouth under simple photograph changes: how far the reading moves, measured and pinned.
 *
 * This is audit gap 1 (B3.8, M12.5 - "same numbers" stability). The target is that a frame and the same frame
 * re-photographed a stop brighter, or under a different white balance, give the same six widths. That target is not met,
 * and this test does not pretend it is: it records today's spread so that a change to the detector cannot make it worse
 * without the build saying so. Every number below is a measurement on the frames named, and the count of variants that
 * produce a full six-tooth answer is the one that matters - a frame that always refuses has a spread of zero and tells
 * you nothing, so the answer count is pinned next to the spread.
 *
 * The frames are published clinical photographs, not ours, so they are not in the repo: point LUMINA_REAL_FRAMES at a
 * directory of raw dumps (see script/test-real-frames.ts for the dump command). The two frames here are the ones that
 * already carry a full answer at base:
 *   Jg004_full  J Clin Med (MDPI) PMC6518017 figure g004, CC BY. Retracted intraoral frontal, 721x490.
 *   Jg005_full  J Clin Med (MDPI) PMC6518017 figure g005, CC BY. Intraoral close-up of the upper anteriors, 721x492.
 *
 * The variants are the photograph, not the mouth: exposure and colour cast are applied in linear light, which is the
 * only place where "one stop" is a multiplication, and contrast is a stretch about mid-grey.
 */
import { readFileSync, existsSync } from "node:fs";
import { detectBoundaries } from "../client/src/lib/detectEdges";
import { enumerateSubsets, bestSubset } from "../client/src/lib/shapeSelect";

const toLin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const toSrgb = (l: number) => {
  const c = Math.max(0, Math.min(1, l));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
};
const gain = (g: [number, number, number]) => (d: Uint8ClampedArray) => {
  for (let p = 0; p < d.length; p += 4) {
    d[p] = toSrgb(toLin(d[p]) * g[0]);
    d[p + 1] = toSrgb(toLin(d[p + 1]) * g[1]);
    d[p + 2] = toSrgb(toLin(d[p + 2]) * g[2]);
  }
};

const VARIANTS: { name: string; apply: (d: Uint8ClampedArray) => void }[] = [
  { name: "base", apply: () => {} },
  {
    name: "contrast",
    apply: (d) => {
      for (let p = 0; p < d.length; p += 4) for (let c = 0; c < 3; c++) d[p + c] = 128 + (d[p + c] - 128) * 1.25;
    },
  },
  { name: "cool", apply: gain([0.95, 1, 1.12]) },
  { name: "warm", apply: gain([1.1, 1, 0.9]) },
  { name: "ev+0.5", apply: gain([1.41, 1.41, 1.41]) },
  { name: "ev+1.0", apply: gain([2, 2, 2]) },
  { name: "ev-0.5", apply: gain([0.71, 0.71, 0.71]) },
  { name: "ev-1.0", apply: gain([0.5, 0.5, 0.5]) },
];

type Pin = { answers: number; countSpread: number; widthSpread: number };
// measured on this build; see the header. A change may improve these freely and may not worsen them.
const PINNED: Record<string, Pin> = {
  Jg004_full: { answers: 7, countSpread: 1, widthSpread: 2.13 },
  Jg005_full: { answers: 4, countSpread: 1, widthSpread: 4.26 },
};

const dir = process.env.LUMINA_REAL_FRAMES ?? "/tmp/frames2";
const fail: string[] = [];
let ran = 0;
for (const [name, want] of Object.entries(PINNED)) {
  const j = `${dir}/${name}.json`;
  const r = `${dir}/${name}.rgba`;
  if (!existsSync(j) || !existsSync(r)) continue;
  ran++;
  const meta = JSON.parse(readFileSync(j, "utf8")) as { w: number; h: number };
  const base = new Uint8ClampedArray(readFileSync(r));
  const counts: number[] = [];
  const widths: number[][] = [];
  const per: string[] = [];
  let baseAnswered = false;
  for (const v of VARIANTS) {
    const data = new Uint8ClampedArray(base);
    v.apply(data);
    const det = detectBoundaries(data, meta.w, meta.h);
    counts.push(det.boundaries.length);
    const subs = det.boundaries.length >= 7 ? enumerateSubsets(det.boundaries, meta.w) : [];
    const best = bestSubset(subs, "plain");
    widths.push(best ? best.mm : []);
    if (best) baseAnswered = baseAnswered || v.name === "base";
    per.push(`${v.name}=${det.boundaries.length}${best ? "/6" : ""}`);
  }
  const six = widths.filter((w) => w.length === 6);
  let wSpread = 0;
  if (six.length) {
    for (let i = 0; i < 6; i++) wSpread = Math.max(wSpread, Math.max(...six.map((w) => w[i])) - Math.min(...six.map((w) => w[i])));
  }
  const countSpread = Math.max(...counts) - Math.min(...counts);
  console.log(
    `variants: ${name} - ${six.length} of ${VARIANTS.length} variants answer six teeth, count spread ${countSpread}, ` +
      `max width spread ${wSpread.toFixed(2)} mm | ${per.join(" ")}`,
  );
  if (!baseAnswered) fail.push(`${name}: the frame itself no longer answers six teeth`);
  if (six.length < want.answers) fail.push(`${name}: ${six.length} variants answer six teeth, was ${want.answers}`);
  if (countSpread > want.countSpread) fail.push(`${name}: contact-count spread ${countSpread}, was ${want.countSpread}`);
  if (wSpread > want.widthSpread + 0.02) fail.push(`${name}: width spread ${wSpread.toFixed(2)} mm, was ${want.widthSpread} mm`);
}
if (fail.length) {
  console.error("test-variants: FAIL");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
if (!ran) console.log(`test-variants: skipped - no frames in ${dir} (set LUMINA_REAL_FRAMES to a directory of dumps)`);
else console.log(`test-variants: ${ran} frame(s) checked against ${VARIANTS.length} photograph variants`);

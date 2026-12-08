/**
 * Run the two anchors on real photographs, and on the drawn frames where the truth is known.
 *
 *   tsx research/dsd/run.ts                 # the photographs in this repository
 *   tsx research/dsd/run.ts --synthetic     # the drawn frames, scored against drawn geometry
 *   tsx research/dsd/run.ts --out pred.json # also write predictions for research/dsd/score.ts
 *   tsx research/dsd/run.ts --photos a.png,b.png   # named fixed inputs, kept outside the repo
 *
 * Every number is in SOURCE IMAGE PIXELS of the file named on its row. Nothing is rescaled.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng } from "../clause3/png";
import { detectBoundaries } from "../../client/src/lib/detectEdges";
import { incisalEdge, med, spansFromBlocks, zenith } from "./anchors";
import type { Anchor, Img, Span } from "./anchors";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const synthetic = process.argv.includes("--synthetic");
if (process.env.LUM_DEPTH_FLOOR === "0") (globalThis as any).__lumDepthFloor = 0;
const photoArgs = arg("photos", "");
const outPath = arg("out", "");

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

function spansFor(img: Img): Span[] {
  const n = img.w * img.h;
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    rgba[i * 4] = img.rgb[i * 3]; rgba[i * 4 + 1] = img.rgb[i * 3 + 1]; rgba[i * 4 + 2] = img.rgb[i * 3 + 2]; rgba[i * 4 + 3] = 255;
  }
  const det = detectBoundaries(rgba, img.w, img.h);
  return spansFromBlocks(det.teeth.map((t) => ({ x0: t.x0, x1: t.x1 })));
}

const photos = synthetic
  ? Array.from({ length: 15 }, (_, i) => join(repo, "research/clause3/frames", `${String(i + 1).padStart(2, "0")}_${["base","far","near","side_light","dim","rot8","rot15","crowded","contact_strong","diastema","occluded_cervical","gingiva_hidden","shapes","thin_gingiva","defocus"][i]}.png`))
  : photoArgs
    ? photoArgs.split(",").map((s) => s.trim()).filter(Boolean)
    : [
        join(repo, "client/public/samples/clinical-sample.png"),
        ...Array.from({ length: 8 }, (_, i) => join(repo, `img${i}.png`)),
      ];

interface Pred { photo: string; w: number; h: number; teeth: Array<{ span: string; x0: number; x1: number; incisal: Anchor; zenith: Anchor }> }
const predictions: Pred[] = [];
let incFound = 0, incTotal = 0, zenFound = 0, zenTotal = 0;
const incDist: number[] = [];
const failures: string[] = [];

console.log(`mode: ${synthetic ? "drawn frames, truth known by construction" : "real photographs in this repository"}`);
console.log("space: source image pixels of the file on the row. no rescale. no millimetres.");
console.log("");

for (const path of photos) {
  const img = load(path);
  const spans = synthetic
    ? (() => {
        const meta = JSON.parse(readFileSync(path.replace(/\.png$/, ".json"), "utf8"));
        return meta.teeth
          .filter((t: { box?: { x: number; w: number } }) => t.box)
          .map((t: { fdi: number; box: { x: number; w: number } }) => ({
            x0: Math.round(t.box.x),
            x1: Math.round(t.box.x + t.box.w),
            label: `FDI ${t.fdi}`,
          }))
          .sort((a: Span, b: Span) => a.x0 - b.x0);
      })()
    : spansFor(img);
  const name = path.replace(repo + "/", "");
  const row: Pred = { photo: name, w: img.w, h: img.h, teeth: [] };
  console.log(`${name}  ${img.w}x${img.h}  ${spans.length} span(s) from the detector's blocks`);
  for (const span of spans) {
    const inc = incisalEdge(img, span);
    const zen = zenith(img, span);
    row.teeth.push({ span: span.label, x0: span.x0, x1: span.x1, incisal: inc, zenith: zen });
    incTotal++; zenTotal++;
    if (inc.status === "found") incFound++; else failures.push(`${name} ${span.label} incisal: ${inc.cause}`);
    if (zen.status === "found") zenFound++; else failures.push(`${name} ${span.label} zenith: ${zen.cause}`);
    const zf = (a: Anchor): string =>
      a.status === "found" && a.gumDepthPx !== undefined ? `${f(a)} gumDepth ${a.gumDepthPx}px` : f(a);
    const f = (a: Anchor): string =>
      a.status === "found"
        ? `(${a.x},${a.y}) support ${(a.support * 100).toFixed(0)}% step ${a.contrast?.toFixed(0) ?? "-"}`
        : `refused: ${a.cause}`;
    console.log(`  ${span.label.padEnd(18)} incisal ${f(inc)}`);
    console.log(`  ${" ".repeat(18)} zenith  ${zf(zen)}`);
    if (synthetic && inc.status === "found") {
      // truth: the drawn incisal curve at the anchor's own column
      const meta = JSON.parse(readFileSync(path.replace(/\.png$/, ".json"), "utf8"));
      const idx = spans.indexOf(span);
      const t = meta.teeth[idx];
      const curve: Array<[number, number]> = t?.boundaries?.incisal ?? [];
      if (curve.length) {
        let best = curve[0];
        for (const p of curve) if (Math.abs(p[0] - inc.x!) < Math.abs(best[0] - inc.x!)) best = p;
        const d = Math.hypot(best[0] - inc.x!, best[1] - inc.y!);
        incDist.push(d);
        console.log(`  ${" ".repeat(18)} incisal vs drawn truth: ${d.toFixed(1)} px`);
      }
    }
  }
  const incK = row.teeth.filter((t) => t.incisal.status === "found").length;
  const zenK = row.teeth.filter((t) => t.zenith.status === "found").length;
  console.log(`  PHOTO TOTAL: incisal ${incK}/${row.teeth.length} | zenith ${zenK}/${row.teeth.length}`);
  predictions.push(row);
  console.log("");
}

console.log("=".repeat(96));
console.log(`incisal edge found on ${incFound} of ${incTotal} spans (${((100 * incFound) / Math.max(1, incTotal)).toFixed(0)}%)`);
console.log(`zenith found on ${zenFound} of ${zenTotal} spans (${((100 * zenFound) / Math.max(1, zenTotal)).toFixed(0)}%)`);
if (incDist.length) {
  console.log(`incisal edge against the drawn truth: median ${med(incDist).toFixed(1)} px over ${incDist.length} teeth (drawn frames only, not a patient)`);
}
if (failures.length) {
  console.log("");
  console.log("refusals, by name:");
  for (const f of failures) console.log(`  ${f}`);
}
if (outPath) {
  writeFileSync(outPath, JSON.stringify({ space: "source image pixels", photos: predictions }, null, 1));
  console.log(`\npredictions written to ${outPath}`);
}

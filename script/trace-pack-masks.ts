/**
 * Trace the reference pack's raw masks with the app's own tracer, at the radius the app ships for each frame's size.
 *
 * The pack is private patient data and is not in this repository. This script reads it where it is, and writes only contours
 * (numbers) into the work directory. Nothing from the pack is written into the tree.
 *
 * Run it through script/measure_erosion_pack.py, which decodes the masks and scores the result; on its own it takes the
 * manifest the decoder writes:
 *   npx tsx script/trace-pack-masks.ts --work /tmp/dsd-work
 */
import { readFileSync, writeFileSync } from "node:fs";
import { maskContour, maskErodePx, traceMask } from "../client/src/lib/autoDesign";

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const work = arg("work") ?? "/tmp/dsd-work";
const override = arg("radius");
const man = JSON.parse(readFileSync(`${work}/manifest.json`, "utf8")) as { frame: string; label: string; w: number; h: number; bin: string; matched_fdi: number | null }[];
const out = man.map((m) => {
  const alpha = readFileSync(m.bin);
  const data = new Uint8ClampedArray(m.w * m.h * 4);
  for (let i = 0; i < m.w * m.h; i++) { data[i * 4] = 220; data[i * 4 + 1] = 225; data[i * 4 + 2] = 230; data[i * 4 + 3] = alpha[i]; }
  const img = { data, width: m.w, height: m.h };
  const before = maskContour(img, 0, 0); // the tracer as it was: no erosion
  const radius = override !== undefined ? Number(override) : maskErodePx(Math.max(m.w, m.h)); // shipped radius, or a sweep value
  const after = traceMask(img, 0, 0, radius);
  return { frame: m.frame, label: m.label, w: m.w, h: m.h, matched_fdi: m.matched_fdi, before, after: after.poly, erosionPx: after.erosionPx, askedPx: radius, fragments: after.fragments, refused: after.refused };
});
writeFileSync(`${work}/traced.json`, JSON.stringify(out));
const miss = out.filter((o) => !o.before || !o.after).length;
const radii = out.reduce((a, o) => { a[o.erosionPx] = (a[o.erosionPx] || 0) + 1; return a; }, {} as Record<number, number>);
console.log(`traced ${out.length} masks; missing a contour: ${miss}; radius used: ${JSON.stringify(radii)}`);

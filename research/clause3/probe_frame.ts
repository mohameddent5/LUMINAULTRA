/**
 * One real frame, at its own resolution: the detector, then the contour method on the detector's
 * boxes. Reads a PNG from outside the repository and writes nothing back into it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { decodePng } from "./png";
import { detectBoundaries } from "../../client/src/lib/detectEdges";
import { existingClaim } from "./existing";
import { contourFrame } from "./contour";
import { drawOverlay, encodeOverlay } from "./overlay";
import type { Frame } from "./types";

const file = process.argv[2];
const out = process.argv[3] ?? "/tmp/realframe/overlay.png";
const r = decodePng(readFileSync(file));
const n = r.w * r.h;
const rgba = new Uint8ClampedArray(n * 4);
const luma = new Float32Array(n);
const rg = new Float32Array(n);
for (let i = 0; i < n; i++) {
  const R = r.rgb[i * 3], G = r.rgb[i * 3 + 1], B = r.rgb[i * 3 + 2];
  rgba[i * 4] = R; rgba[i * 4 + 1] = G; rgba[i * 4 + 2] = B; rgba[i * 4 + 3] = 255;
  luma[i] = 0.299 * R + 0.587 * G + 0.114 * B;
  rg[i] = R - G;
}
const det = detectBoundaries(rgba, r.w, r.h);
console.log(`frame ${r.w}x${r.h} (its own resolution, no rescale)`);
console.log(`detector: ${det.teeth.length} block(s), heightPx ${det.heightPx}, six ${JSON.stringify(det.six)}`);
console.log(`note: ${det.note}`);
let slivers = 0, declined = 0, declinedRun = 0;
det.teeth.forEach((t, i) => {
  const w = t.x1 - t.x0;
  const nan = !Number.isFinite(t.y0) || !Number.isFinite(t.y1);
  const nanRun = !Number.isFinite(t.y0r) || !Number.isFinite(t.y1r);
  if (w < 8) slivers++;
  if (nan) declined++;
  if (nanRun) declinedRun++;
  console.log(
    `  block ${i}: x${t.x0}-${t.x1} (${w} px) | y0 ${t.y0} y1 ${t.y1} | y0r ${t.y0r} y1r ${t.y1r} | ${w < 8 ? "UNDER 8 px" : ""} ${nan ? "y DECLINED" : ""} ${nanRun ? "run DECLINED" : ""}`,
  );
});
console.log(`under 8 px: ${slivers} | y0/y1 declined: ${declined} | y0r/y1r declined: ${declinedRun}`);

const frame: Frame = {
  id: "real_own_mouth",
  w: r.w,
  h: r.h,
  rgb: r.rgb,
  luma,
  rg,
  provenance: "clinical",
  pxPerMm: null,
  rowAngleDeg: null,
  boxSource: "detectEdges.detectBoundaries at the frame's own resolution",
  teeth: det.teeth.map((t, i) => ({
    fdi: 90 + i,
    box: { x: t.x0, y: Number.isFinite(t.y0) ? t.y0 : 0, w: Math.max(1, t.x1 - t.x0), h: Number.isFinite(t.y1) ? t.y1 - t.y0 : 0, score: 1 },
  })),
};
const existing = existingClaim(frame, true);
const { row, claims } = contourFrame(frame);
console.log(`row axis ${row.thetaDeg.toFixed(1)} deg on ${row.used} boxes, ${row.dropped} excluded`);
let contoured = 0;
const causes = new Map<string, number>();
claims.forEach((c, i) => {
  if (c.status === "contoured") {
    contoured++;
    console.log(`  block ${i}: CONTOURED width ${c.widthPx?.toFixed(1)} height ${c.heightPx?.toFixed(1)} px (canvas px)`);
  } else {
    const k = (c.cause ?? "unnamed").replace(/\(.*\)/, "").trim();
    causes.set(k, (causes.get(k) ?? 0) + 1);
    console.log(`  block ${i}: refused, ${c.cause}`);
  }
});
console.log(`contoured ${contoured} of ${claims.length}`);
for (const [k, v] of [...causes.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${v} x ${k}`);
const polys = existing.rows.filter((r) => r.polygon && r.polygon.length);
if (polys.length) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of polys) for (const q of r.polygon!) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  console.log(`application polygons: ${polys.length} drawn, bbox x${Math.round(x0)}-${Math.round(x1)} y${Math.round(y0)}-${Math.round(y1)}, sources ${[...new Set(polys.map((r) => r.polygonSrc))].join(",")}`);
} else {
  console.log("application polygons: none drawn");
}
console.log(`application proposal: ${existing.proposalRefused ?? existing.proposalNote ?? "(no note)"}`);
writeFileSync(
  "/tmp/realframe/blocks.json",
  JSON.stringify(
    {
      w: r.w,
      h: r.h,
      blocks: det.teeth.map((t) => ({ x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, y0r: t.y0r, y1r: t.y1r })),
      claims: claims.map((c) => ({ status: c.status, cause: c.cause ?? null })),
    },
    null,
    1,
  ),
);
writeFileSync(out, encodeOverlay(drawOverlay(frame, existing.rows, claims, true)));
console.log(`overlay written to ${out}`);

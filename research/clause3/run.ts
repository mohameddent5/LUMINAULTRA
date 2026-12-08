/**
 * Clause 3 comparative harness.
 *
 * Runs the application's current claim (column A: box width and height, plus its own
 * proposal polygon) and the evidence-first contour (column B) on the same frames with the
 * same boxes, and prints both. Clause 7: "Do not replace the existing detection system
 * without comparative evaluation."
 *
 *   tsx research/clause3/run.ts [--frames DIR] [--out DIR] [--detector fixture|detectEdges]
 *
 * Every frame prints its provenance. Frames under --frames are synthetic unless their JSON
 * says "clinical", and there are no clinical frames in this repository yet.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existingClaim } from "./existing";
import { contourFrame } from "./contour";
import { listFrames, loadFrame, readFrameJson } from "./frames";
import { drawOverlay, encodeOverlay } from "./overlay";
import {
  corpusReport,
  frameStats,
  frameSummary,
  header,
  noComparison,
  refusalBlock,
  toothTable,
  gtMeasure,
} from "./report";
import type { CorpusStats } from "./report";
import { DETECT_EDGES_NOT_BOUND, detectEdgesBoxes } from "./bindings/detectEdges";
import { STANDING_CAVEAT } from "./types";
import type { Frame, Pt } from "./types";

const here = dirname(fileURLToPath(import.meta.url));

/** crowns the frame was drawn with: the teeth that carry drawn geometry */
function drawnCount(frame: Frame): number {
  if (frame.drawnCrowns !== undefined) return frame.drawnCrowns;
  return frame.teeth.filter((t) => t.gt?.mesial && t.gt?.distal && t.gt?.incisal && t.gt?.cervical).length;
}


function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const framesDir = arg("frames", join(here, "frames"));
const outDir = arg("out", join(here, "out"));
const detector = arg("detector", "fixture");
mkdirSync(outDir, { recursive: true });

const ids = listFrames(framesDir);
if (!ids.length) {
  console.error(`no frames in ${framesDir}. Run: python3 research/clause3/synth_frames.py`);
  process.exit(2);
}

let detectorNote = "";
let boxSource = "fixture (boxes from the frame JSON)";
if (detector === "detectEdges") {
  if (!detectEdgesBoxes) {
    console.error(`--detector detectEdges: ${DETECT_EDGES_NOT_BOUND}`);
    console.error("Falling back to the fixture boxes so the comparison still runs tonight.");
    detectorNote = "detectEdges NOT bound";
  } else {
    boxSource = "detectEdges";
  }
}

console.log("");
console.log(STANDING_CAVEAT);
console.log(`box source for both columns: ${boxSource}`);
console.log("");

const corpus: CorpusStats = {
  frames: 0,
  clinicalFrames: 0,
  teeth: 0,
  aMeasured: 0,
  bContoured: 0,
  bRefused: 0,
  causes: [],
  aNumberWithoutBoundary: 0,
  widthErrB: null,
  heightErrB: null,
  widthErrA: null,
  heightErrA: null,
  nWidthB: 0,
};
const causeTotals = new Map<string, number>();
const errB: number[][] = [];
const errA: number[][] = [];
const payload: unknown[] = [];

for (const id of ids) {
  const meta = readFrameJson(framesDir, id);
  let frame: Frame = loadFrame(framesDir, id, boxSource);
  if (detector === "detectEdges" && detectEdgesBoxes) {
    const boxes = detectEdgesBoxes(frame);
    const drawn = frame.teeth;
    // Pair by overlap, never by index: the detector's block count is its own claim and must
    // survive to the printer. A block with no drawn crown over it keeps no ground truth, so it
    // is measured but not scored against geometry it was not drawn from.
    const iou = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): number => {
      const x0 = Math.max(a.x, b.x);
      const y0 = Math.max(a.y, b.y);
      const x1 = Math.min(a.x + a.w, b.x + b.w);
      const y1 = Math.min(a.y + a.h, b.y + b.h);
      if (!(x1 > x0 && y1 > y0)) return 0;
      const inter = (x1 - x0) * (y1 - y0);
      return inter / (a.w * a.h + b.w * b.h - inter);
    };
    const paired = boxes.map((b) => {
      let best: { iou: number; t: (typeof drawn)[number] | null } = { iou: 0, t: null };
      for (const t of drawn) {
        const v = iou(b, t.box);
        if (v > best.iou) best = { iou: v, t };
      }
      return best.iou >= 0.3 ? best.t : null;
    });
    const slivers = boxes.filter((b) => b.w < 8 || b.h < 8 || !Number.isFinite(b.y) || !Number.isFinite(b.h)).length;
    detectorNote =
      `drawn crowns ${drawn.length} | detector blocks ${boxes.length} | blocks over a drawn crown ${paired.filter(Boolean).length}` +
      (slivers ? ` | degenerate blocks (under 8 px or NaN) ${slivers}` : '') +
      ' | count match: ' + (boxes.length === drawn.length ? 'yes' : 'NO');
    frame = {
      ...frame,
      teeth: boxes.map((b, i) => ({
        fdi: paired[i]?.fdi ?? 90 + i, // 9x: a block with no drawn crown under it, numbered so it is visible
        box: b,
        gt: paired[i]?.gt,
      })),
      boxSource,
      drawnCrowns: drawn.length,
    };
  }
  corpus.frames++;
  if (frame.provenance === "clinical") corpus.clinicalFrames++;

  if (!frame.teeth.length) {
    console.log(noComparison(frame).join("\n"));
    continue;
  }

  const existing = existingClaim(frame, meta.gingivaVisible !== false);
  const { row, claims, contactGaps } = contourFrame(frame);

  const lines = [
    ...header(frame, frame.teeth.length, detectorNote),
    `  row axis from box centres: ${row.thetaDeg.toFixed(1)} deg, fitted on ${row.used} boxes${row.dropped ? `, ${row.dropped} box(es) excluded for a NaN or non-positive centre/size` : ""} (a search axis, not a measurement)`,
    ...toothTable(frame, existing.rows, claims),
    ...refusalBlock(claims),
  ];
  // Arch-level crown count. This is the gate the harness did not have: until now B trusted
  // whatever count it was handed. It is a plausibility test, not a truth test: a block is
  // counted as a crown only if it has a real size and its centre sits in the row of the
  // others. On a drawn frame the expected count is known and printed; on a photograph it is
  // not, and the line says so rather than inventing one.
  {
    const b = frame.teeth.map((t) => t.box);
    const live = b.filter((x) => Number.isFinite(x.x) && Number.isFinite(x.y) && x.w >= 8 && x.h >= 8);
    const heights = live.map((x) => x.h).sort((m, n) => m - n);
    const medH = heights.length ? heights[heights.length >> 1] : NaN;
    const cy = live.map((x) => x.y + x.h / 2).sort((m, n) => m - n);
    const medCy = cy.length ? cy[cy.length >> 1] : NaN;
    const inRow = live.filter((x) => Number.isFinite(medCy) && Math.abs(x.y + x.h / 2 - medCy) <= Math.max(8, 0.35 * medH));
    const expected = frame.provenance === "synthetic" ? drawnCount(frame) : null;
    const verdict =
      expected === null
        ? "expected count unknown on a photograph, so this gate cannot pass or fail here"
        : inRow.length === expected
          ? "pass"
          : "FAIL";
    lines.push(
      `  crown count gate: ${b.length} block(s) handed in, ${b.length - live.length} degenerate (under 8 px or NaN), ${inRow.length} in one row | expected ${expected === null ? "unknown" : expected} | ${verdict}`,
    );
  }
  // One contour per crown, and its centroid inside the crown. Two tests, both stated:
  // (1) the centroid inside the box it was given, which is exact;
  // (2) the centroid inside the crown the frame was drawn from, which uses the four drawn curves as
  //     bounds at the centroid's own row and column. On a photographed frame there is no drawn
  //     crown, so only (1) applies and the line says so.
  {
    const cent = (poly: Pt[]): Pt => {
      let a = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        const f = p.x * q.y - q.x * p.y;
        a += f;
        cx += (p.x + q.x) * f;
        cy += (p.y + q.y) * f;
      }
      a *= 0.5;
      return Math.abs(a) < 1e-9 ? { x: poly[0].x, y: poly[0].y } : { x: cx / (6 * a), y: cy / (6 * a) };
    };
    const at = (pts: Pt[] | undefined, v: number, byX: boolean): number | null => {
      if (!pts || !pts.length) return null;
      let best: Pt | null = null;
      let bd = Infinity;
      for (const p of pts) {
        const d = Math.abs((byX ? p.x : p.y) - v);
        if (d < bd) { bd = d; best = p; }
      }
      return best ? (byX ? best.y : best.x) : null;
    };
    const drawn = frame.teeth.filter((t) => t.gt?.mesial && t.gt?.distal && t.gt?.incisal && t.gt?.cervical).length;
    let inBox = 0;
    let inCrown = 0;
    let contoured = 0;
    const outside: string[] = [];
    frame.teeth.forEach((t, i) => {
      const c = claims[i];
      if (c.status !== "contoured" || !c.polygon) return;
      contoured++;
      const g = cent(c.polygon);
      if (g.x >= t.box.x && g.x <= t.box.x + t.box.w && g.y >= t.box.y && g.y <= t.box.y + t.box.h) inBox++;
      const xm = at(t.gt?.mesial, g.y, false);
      const xd = at(t.gt?.distal, g.y, false);
      const yi = at(t.gt?.incisal, g.x, true);
      const yc = at(t.gt?.cervical, g.x, true);
      if (xm === null || xd === null || yi === null || yc === null) return;
      const inX = g.x > Math.min(xm, xd) && g.x < Math.max(xm, xd);
      const inY = g.y > Math.min(yi, yc) && g.y < Math.max(yi, yc);
      if (inX && inY) inCrown++;
      else outside.push(`${t.fdi}(${g.x.toFixed(0)},${g.y.toFixed(0)})`);
    });
    lines.push(
      `  one contour per crown: ${contoured} contour(s) printed | centroid inside its box ${inBox}/${contoured}` +
        (drawn
          ? ` | centroid inside the drawn crown ${inCrown}/${contoured}` + (outside.length ? ` | outside: ${outside.join(" ")}` : "")
          : " | no drawn crown on this frame, so the second test cannot run"),
    );
  }
  const stats = frameStats(existing.rows, claims, contactGaps);
  const refusedNamed = claims.filter((c) => c.status !== "contoured").map((c) => `${c.fdi} refused: ${(c.cause ?? "no cause named").replace(/\.$/, "")}`);
  lines.push(...frameSummary(stats));
  if (refusedNamed.length) lines.push(`  refused in full: ${refusedNamed.join(" | ")}`);
  if (existing.proposalRefused) lines.push(`  the application drew no design: ${existing.proposalRefused}`);
  else if (existing.proposalNote) lines.push(`  application proposal note: ${existing.proposalNote}`);
  console.log(lines.join("\n"));
  console.log("");

  corpus.teeth += claims.length;
  corpus.aMeasured += stats.aMeasured;
  corpus.bContoured += stats.bContoured;
  corpus.bRefused += stats.bRefused;
  corpus.aNumberWithoutBoundary += stats.aNumberWithoutBoundary;
  for (const c of stats.causes) causeTotals.set(c.cause, (causeTotals.get(c.cause) ?? 0) + c.count);

  frame.teeth.forEach((t, i) => {
    const gt = gtMeasure(t, frame.rowAngleDeg);
    if (!gt) return;
    const ex = existing.rows[i];
    errA.push([Math.abs(ex.widthPx - gt.widthPx), Math.abs(ex.heightPx - gt.heightPx)]);
    const c = claims[i];
    if (c.widthPx !== null && c.heightPx !== null) {
      errB.push([Math.abs(c.widthPx - gt.widthPx), Math.abs(c.heightPx - gt.heightPx)]);
    }
  });

  const overlay = drawOverlay(frame, existing.rows, claims, true);
  writeFileSync(join(outDir, `${id}-overlay.png`), encodeOverlay(overlay));
  payload.push({ frame: id, provenance: frame.provenance, existing: existing.rows, contour: claims, stats, contactGaps });
}

const med = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};
corpus.causes = [...causeTotals.entries()].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count);
corpus.widthErrB = med(errB.map((e) => e[0]));
corpus.heightErrB = med(errB.map((e) => e[1]));
corpus.widthErrA = med(errA.map((e) => e[0]));
corpus.heightErrA = med(errA.map((e) => e[1]));
corpus.nWidthB = errB.length;

console.log(corpusReport(corpus).join("\n"));
console.log("");
console.log(`overlays: ${join(outDir, "<frame>-overlay.png")}  (red box, blue = application polygon, green = contour, cyan = exact synthetic geometry, 4 ticks under each box = mesial/distal/incisal/cervical found)`);

writeFileSync(join(outDir, "report.json"), JSON.stringify({ caveat: STANDING_CAVEAT, corpus, frames: payload }, null, 1));
writeFileSync(join(outDir, "summary.txt"), corpusReport(corpus).join("\n") + "\n");

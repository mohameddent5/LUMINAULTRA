/**
 * Score the two anchors against human marks, and say honestly what the score is worth.
 *
 * The level 2 test is not "close to one dentist's line". It is "inside the band where several
 * dentists already agree". So this scorer needs at least two annotators before it can call
 * anything validated, and it says so on every run that has fewer.
 *
 *   tsx research/dsd/score.ts --marks marks.json --pred pred.json
 *   tsx research/dsd/score.ts --schema          # print the marks format
 *
 * Marks format, `lumina-marks-v1`, all coordinates in SOURCE IMAGE PIXELS of the named photo:
 *
 *   {
 *     "format": "lumina-marks-v1",
 *     "photos": [
 *       { "source": "client/public/samples/clinical-sample.png",
 *         "annotators": {
 *           "A": { "teeth": [ { "index": 1, "incisal_mid": [700, 430], "zenith": [700, 300] } ] },
 *           "B": { "teeth": [ { "index": 1, "incisal_mid": [706, 436], "zenith": [694, 306] } ] }
 *         } }
 *     ]
 *   }
 *
 * A point an annotator did not mark is `null` or the key is absent. A tooth they could not read is
 * left out entirely, and is reported as unread rather than filled in.
 */
import { readFileSync } from "node:fs";

type Pt = [number, number];
interface MarkTooth { index: number; incisal_mid?: Pt | null; zenith?: Pt | null }
interface Marks { format: string; photos: Array<{ source: string; annotators: Record<string, { teeth: MarkTooth[] }> }> }
interface Pred { space: string; photos: Array<{ photo: string; w: number; h: number; teeth: Array<{ span: string; incisal: { status: string; x: number | null; y: number | null }; zenith: { status: string; x: number | null; y: number | null } }> }> }

const arg = (name: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : "";
};

if (process.argv.includes("--schema")) {
  console.log(readFileSync(new URL(import.meta.url)).toString().split("*/")[0].split("/**")[1].trim());
  process.exit(0);
}

const marksPath = arg("marks");
const predPath = arg("pred");
if (!marksPath || !predPath) {
  console.error("usage: tsx research/dsd/score.ts --marks marks.json --pred pred.json");
  console.error("       tsx research/dsd/score.ts --schema");
  process.exit(2);
}
const marks: Marks = JSON.parse(readFileSync(marksPath, "utf8"));
const pred: Pred = JSON.parse(readFileSync(predPath, "utf8"));
if (marks.format !== "lumina-marks-v1") {
  console.error(`marks format is ${marks.format}, expected lumina-marks-v1`);
  process.exit(2);
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

interface Row { photo: string; tooth: number; anchor: "incisal" | "zenith"; annotators: number; spreadPx: number | null; predDistPx: number | null; insideBand: boolean | null; note: string }
const rows: Row[] = [];
let unread = 0;

for (const ph of marks.photos) {
  const p = pred.photos.find((x) => x.photo.endsWith(ph.source) || ph.source.endsWith(x.photo));
  if (!p) {
    rows.push({ photo: ph.source, tooth: 0, anchor: "incisal", annotators: 0, spreadPx: null, predDistPx: null, insideBand: null, note: "no prediction for this photo" });
    continue;
  }
  const ann = Object.entries(ph.annotators);
  const indices = new Set<number>();
  for (const [, a] of ann) for (const t of a.teeth) indices.add(t.index);
  for (const index of [...indices].sort((a, b) => a - b)) {
    const tooth = p.teeth[index - 1];
    for (const anchor of ["incisal", "zenith"] as const) {
      const key = anchor === "incisal" ? "incisal_mid" : "zenith";
      const pts: Pt[] = [];
      for (const [, a] of ann) {
        const t = a.teeth.find((q) => q.index === index);
        const v = t?.[key as "incisal_mid" | "zenith"];
        if (v) pts.push(v);
      }
      if (!pts.length) { unread++; continue; }
      const a = anchor === "incisal" ? tooth?.incisal : tooth?.zenith;
      const predPt: Pt | null = a && a.status === "found" && a.x !== null && a.y !== null ? [a.x, a.y] : null;
      let spread: number | null = null;
      if (pts.length >= 2) {
        let m = 0;
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) m = Math.max(m, dist(pts[i], pts[j]));
        spread = m;
      }
      const centre = mean(pts);
      const d = predPt ? dist(predPt, centre) : null;
      const inside = spread !== null && d !== null ? d <= spread : null;
      rows.push({
        photo: ph.source, tooth: index, anchor, annotators: pts.length, spreadPx: spread, predDistPx: d, insideBand: inside,
        note: predPt ? "" : "the system placed no point here",
      });
    }
  }
}

const twoPlus = rows.filter((r) => r.annotators >= 2 && r.predDistPx !== null);
const oneOnly = rows.filter((r) => r.annotators === 1 && r.predDistPx !== null);
const f1 = (v: number | null): string => (v === null ? "-" : v.toFixed(1));

console.log("");
console.log("space: every distance below is in source image pixels of the named photograph.");
console.log("");
console.log("photo | tooth | anchor | annotators | inter-examiner spread | system distance to their mean | inside the band");
for (const r of rows) {
  console.log(`${r.photo.split("/").pop()} | ${r.tooth} | ${r.anchor} | ${r.annotators} | ${f1(r.spreadPx)} | ${f1(r.predDistPx)} | ${r.insideBand === null ? "-" : r.insideBand ? "yes" : "NO"}${r.note ? ` (${r.note})` : ""}`);
}
console.log("");
if (twoPlus.length) {
  const spreads = twoPlus.map((r) => r.spreadPx!).sort((a, b) => a - b);
  const ds = twoPlus.map((r) => r.predDistPx!).sort((a, b) => a - b);
  const inside = twoPlus.filter((r) => r.insideBand).length;
  console.log(`VALIDATION-CAPABLE: ${twoPlus.length} anchor(s) have two or more annotators.`);
  console.log(`  median inter-examiner spread ${spreads[spreads.length >> 1].toFixed(1)} px`);
  console.log(`  median system distance to their mean ${ds[ds.length >> 1].toFixed(1)} px`);
  console.log(`  inside the band on ${inside} of ${twoPlus.length} (${((100 * inside) / twoPlus.length).toFixed(0)}%)`);
} else {
  console.log("NOT VALIDATION: no anchor has two or more annotators, so nothing here can be called inside a band of dentists.");
}
if (oneOnly.length) {
  const ds = oneOnly.map((r) => r.predDistPx!).sort((a, b) => a - b);
  console.log(`DIAGNOSTIC ONLY, not validation: ${oneOnly.length} anchor(s) have a single annotator. Median distance ${ds[ds.length >> 1].toFixed(1)} px.`);
  console.log("  One annotator's marks at roughly plus or minus 10 to 30 px cannot establish a band, and a result against them is a diagnostic.");
}
if (unread) console.log(`unread: ${unread} tooth/anchor pair(s) carry no mark at all, left out rather than filled in.`);

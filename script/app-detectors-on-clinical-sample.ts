/**
 * The app's OWN detectors, run on clinical-sample, dumped for comparison with the validated Python.
 *
 * Why: the last two days validated a gum-margin rule and a side walk against known answers. Neither is in
 * the app. The app's gumLine.ts and contacts.ts are what actually run. Before wiring anything, the question
 * is whether those two agree with the validated logic on the same frame over the same columns, and it can
 * only be answered by running the app's code rather than reading it.
 *
 * The inputs are built the way studio.tsx builds them: an outline is its traced polygon, a GumTooth is its
 * centroid column, its mask top and its mask height.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { rowContacts, type OutlineTooth, type Pt } from "../client/src/lib/contacts";
import { gumLineCheck, type GumTooth } from "../client/src/lib/gumLine";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;

const outlines: OutlineTooth[] = [];
const gum: GumTooth[] = [];
for (const fdi of Object.keys(trace)) {
  const poly: Pt[] = trace[fdi].poly.map(([x, y]) => ({ x, y }));
  outlines.push({ fdi: Number(fdi), poly });
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  gum.push({
    cx: xs.reduce((s, v) => s + v, 0) / xs.length,
    yTop: Math.min(...ys),
    bh: Math.max(...ys) - Math.min(...ys),
  });
}

const contacts = rowContacts(outlines);
console.log("APP CONTACTS, rowContacts() on the traced polygons of clinical-sample");
console.log("pair    y     x    gapPx  bandRows  heightShare  separated");
for (const c of contacts) {
  console.log(
    `${c.a}|${c.b}  ${c.contact.y.toFixed(0).padStart(4)}  ${c.contact.x.toFixed(0).padStart(4)}  ${c.contact.gapPx
      .toFixed(0)
      .padStart(5)}  ${String(c.contact.bandRows).padStart(8)}  ${c.contact.heightShare.toFixed(3).padStart(11)}  ${c.contact.separated}`
  );
}

const g = gumLineCheck(gum);
console.log("\nAPP GUM LINE, gumLineCheck() on the same teeth");
console.log(`  teeth ${gum.length}, mask tops ${gum.map((t) => t.yTop).join(", ")}`);
console.log(`  ${g ? g.label : "null (fewer than the minimum teeth)"}`);
if (g) console.log(`  maxResidPx ${g.maxResidPx.toFixed(1)}, residShare ${g.residShare.toFixed(3)}, ok ${g.ok}`);

writeFileSync("/tmp/app-detectors.json", JSON.stringify({ contacts, gum, gumTops: gum.map((t) => ({ cx: t.cx, yTop: t.yTop, bh: t.bh })) }, null, 1));
console.log("\nwrote /tmp/app-detectors.json");

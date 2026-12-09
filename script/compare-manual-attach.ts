/**
 * The attachment, old rule against new, line by line. CONSTRUCTED INPUT, and labelled as such.
 *
 * The old rule (nearest centroid within half a tooth width) is deleted from the tree, so it is reproduced here for comparison
 * only, from 0a94014's parent. The new rule is attachByIdentity. The input is the annotated fixtures that carry both an FDI
 * and a polygon, with his lines standing in as copies of those polygons: the real annotated frames' contours are not
 * available to this script, so the rows are the annotations themselves and every line is constructed from them. This
 * exercises the paths; it is not a measurement of his drawings.
 *
 * The groups:
 *   agreed   the old rule attached the line to the tooth its FDI names, and the new rule attaches the same
 *   fixed    the old rule attached it to a different tooth, the new rule attaches the one its FDI names
 *   recovered the old rule placed it nowhere (no outline inside half a tooth width) and the new rule places it on its own
 *            tooth: the other direction of the same fail-closed change, and it is not one of the three groups that were asked for
 *   dropped  the old rule placed it somewhere, the new rule leaves it unplaced
 *
 * One group here is evidence about the RULE, not about a failure a dentist can reach. "dropped" needs a row line whose FDI the
 * drawing does not have, and the editor names every row line from the design, so identity always attaches for row lines and no
 * click produces that case today. The reachable version of the same drop is a taken proposal that had nowhere to land, which
 * reaches the design as an added line with no tooth identity. So this compares the old rule against the new one on known
 * geometry; it does not show a live failure.
 *
 * Run: npx tsx script/compare-manual-attach.ts
 */
import { readFileSync } from "node:fs";
import { attachByIdentity } from "../client/src/lib/designDraw";

type Pt = { x: number; y: number };
const cen = (a: Pt[]) => ({ x: a.reduce((u, q) => u + q.x, 0) / a.length, y: a.reduce((u, q) => u + q.y, 0) / a.length });

/** The deleted rule, reproduced for comparison only: nearest centroid, attached when nearer than half the outline's width. */
function oldRule(pts: Pt[], row: { pts: Pt[]; fdi: number }[]): number | null {
  const c0 = cen(pts), wd = Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
  let best: { fdi: number } | null = null, bd = Infinity;
  for (const m of row) { const c1 = cen(m.pts), dd = Math.hypot(c1.x - c0.x, c1.y - c0.y); if (dd < bd) { bd = dd; best = m; } }
  return best && bd < 0.5 * wd ? best.fdi : null;
}

const shift = (p: Pt[], dx: number) => p.map((q) => ({ x: q.x + dx, y: q.y }));
const frames = ["panel-clinical-sample", "lean-20deg"];

type Row = { case: string; fdi: number | null; old: number | null; now: number | null; group: string };
const rows: Row[] = [];

for (const f of frames) {
  const d = JSON.parse(readFileSync(`script/fixtures/${f}.json`, "utf8"));
  const teeth: { fdi: number; points: [number, number][] }[] = d.teeth ?? [];
  const row = teeth.map((t) => ({ fdi: t.fdi, pts: t.points.map(([x, y]) => ({ x, y })) }));
  if (row.length < 1) continue;
  const xs = row.map((t) => Math.max(...t.pts.map((q) => q.x)) - Math.min(...t.pts.map((q) => q.x)));
  const medW = xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

  // Each line is the annotated polygon, drawn a third of a tooth toward its neighbour: a plausible drawing error, and the
  // case the old rule can get wrong.
  for (const t of row) {
    const line = shift(t.pts, 0.33 * medW);
    const old = oldRule(line, row);
    const now = attachByIdentity(row.map((r) => ({ pts: r.pts, fdi: r.fdi })), t.fdi).pts ? t.fdi : null;
    const group = old === t.fdi && now === t.fdi ? "agreed"
      : old !== null && now === t.fdi ? "fixed"
      : now === null ? "dropped"
      : old === null && now === t.fdi ? "recovered" // the old rule placed it nowhere, the new rule places it right
      : "OTHER";
    rows.push({ case: `${f} line on ${t.fdi}`, fdi: t.fdi, old, now, group });
  }
  // A line carrying an FDI the row does not hold: the drop path, which is the fail-closed case that matters.
  const ghost = shift(row[0].pts, 0);
  const ghostFdi = 99;
  const oldG = oldRule(ghost, row);
  const nowG = attachByIdentity(row.map((r) => ({ pts: r.pts, fdi: r.fdi })), ghostFdi, row.map((r) => r.fdi)).pts ? ghostFdi : null;
  rows.push({ case: `${f} line on ${ghostFdi} (not in the row)`, fdi: ghostFdi, old: oldG, now: nowG, group: oldG !== null && nowG === null ? "dropped" : "OTHER" });
}

const show = (g: string) => rows.filter((r) => r.group === g);
for (const g of ["agreed", "fixed", "recovered", "dropped", "OTHER"]) {
  const list = show(g);
  console.log(`\n${g}: ${list.length}`);
  for (const r of list) console.log(`  ${r.case}: old attached to ${r.old ?? "nothing"}, now ${r.now ?? "unplaced"}`);
}
const bad = show("OTHER").length;
console.log(bad ? `\n${bad} line(s) fit no named group` : "\nevery line fits a named group: agreed / fixed / recovered / dropped");
process.exit(bad ? 1 : 0);

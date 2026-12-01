/** Geometry checks: the thresholds and every code, on synthetic rows where the right answer is known by construction. */
import { geometryChecks, geometrySummary, GEO_SLIVER_FACTOR, GEO_MERGED_FACTOR, GEO_GAP_FACTOR, GEO_ORDER_TOLERANCE, type GeoTooth } from "../client/src/lib/geometryChecks";

let pass = 0;
let fail = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  if (cond) { pass += 1; console.log(`  ok   ${name}`); }
  else { fail += 1; console.log(`  FAIL ${name} ${extra}`); }
};

/** A clean upper front row: 8.5, 6.5, 7.7 mm equivalents in px at 10 px/mm, centred on x = 500. */
const clean: GeoTooth[] = [
  { id: 1, cx: 400, bw: 77, bh: 99 },
  { id: 2, cx: 472, bw: 65, bh: 84 },
  { id: 3, cx: 548, bw: 85, bh: 109 },
  { id: 4, cx: 634, bw: 85, bh: 109 },
  { id: 5, cx: 710, bw: 65, bh: 84 },
  { id: 6, cx: 782, bw: 77, bh: 99 },
];

ok("a clean row reports nothing", geometryChecks(clean).length === 0, JSON.stringify(geometryChecks(clean)));
ok("a clean row summarises as clean", geometrySummary(geometryChecks(clean)).startsWith("No geometry"));

const overlap = clean.map((t) => (t.id === 4 ? { ...t, cx: 600 } : t));
ok("a tooth pushed into its neighbour is an overlap", geometryChecks(overlap).some((i) => i.code === "overlap"));

const merged = clean.map((t) => (t.id === 3 ? { ...t, bw: 170 } : t));
ok("one outline twice the width is merged", geometryChecks(merged).some((i) => i.code === "merged"));

const sliver = clean.map((t) => (t.id === 2 ? { ...t, bw: 20 } : t));
ok("a 20 px outline is a sliver", geometryChecks(sliver).some((i) => i.code === "sliver"));

const gap = clean.filter((t) => t.id !== 5);
ok("a missing tooth in the row is a gap", geometryChecks(gap).some((i) => i.code === "gap"));

const order = clean.map((t) => (t.id === 6 ? { ...t, bw: 120 } : t));
ok("an outer tooth wider than an inner one breaks the order", geometryChecks(order).some((i) => i.code === "order"));

ok("fewer than three outlines are not checked", geometryChecks(clean.slice(0, 2)).length === 0);
ok("thresholds are the documented ones", GEO_SLIVER_FACTOR === 0.35 && GEO_MERGED_FACTOR === 1.6 && GEO_GAP_FACTOR === 0.55 && GEO_ORDER_TOLERANCE === 1.2);
ok("the summary names every code it saw", (() => {
  const s = geometrySummary(geometryChecks([...overlap, ...merged]));
  return s.includes("overlapping") && s.includes("spanning two teeth") && !s.includes("gap");
})());
ok("an issue never invents a tooth", geometryChecks(gap).every((i) => i.teeth.every((id) => clean.some((t) => t.id === id))));

// live capture: small spurious end outlines must not make two correct central outlines read as merged
{
  const bws = [14, 16, 30, 45, 45, 38, 36, 30, 14];
  let x = 0;
  const live = bws.map((bw, i) => { x += bw / 2; const t = { id: i + 1, cx: x, bw, bh: 40 }; x += bw / 2 + 2; return t; });
  ok("small end outlines do not make the centrals read as merged", !geometryChecks(live).some((i) => i.code === "merged"));
}

console.log(`\ngeometry: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

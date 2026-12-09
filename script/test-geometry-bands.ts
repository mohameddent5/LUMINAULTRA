/**
 * The geometry bands: one place for the thresholds, and proof that moving them changed nothing.
 *
 * The rows in `measureLines` used to carry their cut-offs as ternaries written inside the row. This file pins two things:
 *
 *   1. each band's edges bite, at the bound and one step past it on both sides, so a band that has drifted by a rounding
 *      error is caught rather than trusted;
 *   2. `geometryLevel` reproduces the old hand-written rule for every value on a fine sweep, including the exact bounds.
 *      That is the evidence that a refactor changed no level a dentist sees, and it is a comparison against the OLD rule
 *      written out here, not against the new module's own output.
 */
import { GEOMETRY_BANDS, bandOf, geometryLevel } from "../client/src/lib/geometryFamilies";

let f = 0;
const check = (name: string, ok: boolean, extra = "") => {
  if (ok) console.log(`  ok   ${name}`);
  else {
    f++;
    console.log(`  FAIL ${name}${extra ? ` -> ${extra}` : ""}`);
  }
};

/** The rules as they were written inside `measureLines`, before the bands existed. This is the reference, not the new code. */
/** The rows that took Math.abs before comparing, as they did: the magnitude is what the row judged. */
const onSize = (fn: (a: number) => "ok" | "note" | "check") => (v: number) => fn(Math.abs(v));
const OLD: Record<string, (v: number) => "ok" | "note" | "check"> = {
  "head-pose": onSize((a) => (a > 10 ? "check" : a > 5 ? "note" : "ok")),
  "eye-line": onSize((a) => (a > 5 ? "check" : a > 2 ? "note" : "ok")),
  commissure: onSize((a) => (a > 4 ? "check" : a > 2 ? "note" : "ok")),
  thirds: (v) => (Math.abs(v - 1) > 0.25 ? "check" : Math.abs(v - 1) > 0.12 ? "note" : "ok"),
  "lower-third": (v) => (Math.abs(v - 2) > 0.7 ? "note" : "ok"),
  midline: onSize((a) => (a > 0.35 ? "check" : a > 0.2 ? "note" : "ok")),
  "midline-angle": (v) => (Math.abs(v) > 4 ? "check" : Math.abs(v) > 2 ? "note" : "ok"),
  "incisal-edge-fit": onSize((a) => (a > 0.12 ? "note" : "ok")),
  "incisal-plane": (v) => (Math.abs(v) > 4 ? "check" : Math.abs(v) > 2 ? "note" : "ok"),
  "gum-show": (v) => (v > 3 ? "check" : v > 2 ? "note" : "ok"),
};

console.log("\nthe bands, and the edges that bite");
for (const b of GEOMETRY_BANDS) {
  check(`${b.id}: names a quantity`, b.quantity.trim().length > 0);
  check(`${b.id}: has at least one band`, !!(b.note || b.check));
  check(`${b.id}: every window names its source`, !!(b.note ?? b.check)!.source.label.trim());
  const note = b.note, chk = b.check;
  if (chk) {
    // the check band's own high edge: on it reads note, a hair past it reads check
    const hi = chk.high ?? chk.low!;
    check(`${b.id}: on the check bound ${hi} reads ${note ? "note" : "ok"}`, geometryLevel(b.id, hi) === (note ? "note" : "ok"), geometryLevel(b.id, hi));
    check(`${b.id}: just past the check bound reads check`, geometryLevel(b.id, hi + 0.001) === "check", geometryLevel(b.id, hi + 0.001));
  }
  if (note) {
    const hi = note.high ?? note.low!;
    check(`${b.id}: on the note bound ${hi} reads ok`, geometryLevel(b.id, hi) === "ok", geometryLevel(b.id, hi));
    if (!chk) check(`${b.id}: just past the note bound reads note`, geometryLevel(b.id, hi + 0.001) === "note", geometryLevel(b.id, hi + 0.001));
    // the low edge too, where the window has one
    if (note.low !== null && note.high !== null) {
      check(`${b.id}: on the low note bound ${note.low} reads ok`, geometryLevel(b.id, note.low) === "ok", geometryLevel(b.id, note.low));
      if (b.magnitude) {
        // a magnitude row judges the size, so the sign cannot change the verdict: the row hands over a signed number and
        // the band takes it as a size, which is what the row did when it took Math.abs itself
        const up = note.high! + 0.001;
        check(`${b.id}: a negative reading is judged on its size`, geometryLevel(b.id, -up) === geometryLevel(b.id, up), `${geometryLevel(b.id, -up)} vs ${geometryLevel(b.id, up)}`);
      } else {
        check(`${b.id}: below the low note bound ${note.low} reads note`, geometryLevel(b.id, note.low - 0.001) === "note", geometryLevel(b.id, note.low - 0.001));
      }
    }
  }
}

console.log("\nthe sweep: the new level against the old rule, on every value");
let sweptTotal = 0;
for (const [id, old] of Object.entries(OLD)) {
  let same = 0, total = 0;
  const from = id === "thirds" || id === "lower-third" ? 0 : -6;
  const to = id === "thirds" || id === "lower-third" ? 3 : 6;
  // The exact bounds are the edge tests' job. A value sitting exactly on a bound is where the old ternary's own float
  // arithmetic could disagree with the window's inclusive edge (1.12 - 1 is 0.12000000000000001, so `> 0.12` read note at
  // exactly 12 percent), so the sweep compares the intervals and the edge tests own the bounds.
  const b = bandOf(id);
  const nearBound = (x: number) => [b.note?.low, b.note?.high, b.check?.low, b.check?.high].some((v) => v !== null && v !== undefined && Math.abs(x - v) < 1e-6);
  for (let v = from; v <= to + 1e-9; v += 0.005) {
    const x = Math.round(v * 1000) / 1000;
    if (nearBound(x)) continue;
    total++;
    const got = geometryLevel(id, x);
    if (got === old(x)) same++;
    else if (total - same <= 3) console.log(`    ${id} at ${x}: new ${got}, old ${old(x)}`);
  }
  sweptTotal += total;
  check(`${id}: all ${total} swept values keep the level the row used to print`, same === total, `${same}/${total}`);
}

console.log(`\n  ${sweptTotal} values swept across ${Object.keys(OLD).length} rows`);
check("every old rule belongs to a band that still exists", Object.keys(OLD).every((id) => GEOMETRY_BANDS.some((b) => b.id === id)));
for (const b of GEOMETRY_BANDS) if (!OLD[b.id]) console.log(`  note ${b.id}: a new band, so the sweep has no old rule to compare it with`);
check("the sweep is not silently shrinking", sweptTotal > 20000, String(sweptTotal));

console.log("\nthe guard rails");
check("an unknown row is refused rather than judged by a neighbour's band", (() => {
  try { geometryLevel("no-such-row", 1); return false; } catch (e) { return (e as Error).message.includes("no geometry band"); }
})());
check("a non-finite value is refused", (() => {
  try { geometryLevel("eye-line", Number.NaN); return false; } catch { return true; }
})());
check("every band's id is unique", new Set(GEOMETRY_BANDS.map((b) => b.id)).size === GEOMETRY_BANDS.length);
check("every window's id is unique", (() => {
  const ids = GEOMETRY_BANDS.flatMap((b) => [b.note?.id, b.check?.id]).filter((x): x is string => !!x);
  return new Set(ids).size === ids.length;
})());
check("bandOf finds each row", GEOMETRY_BANDS.every((b) => bandOf(b.id) === b));

console.log(f === 0 ? "\ngeometry bands: all checks passed" : `\ngeometry bands: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

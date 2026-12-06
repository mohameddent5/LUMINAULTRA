/**
 * Asserts the TypeScript selection core reproduces the Python fixtures exactly.
 *
 * What this proves: EQUIVALENCE between the two implementations, so neither can drift silently.
 * What it does not prove: correctness. If the Python is wrong the fixture bakes the error in and this test passes.
 * Correctness is the papers' published ranges and cross-frame agreement where a frame bounds the tooth.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { enumerateSubsets, enumerateSubsetsPruned, bestSubset, bestPartial, kBounds, combinationCount, type Subset } from "../client/src/lib/shapeSelect";

type Frame = {
  width_px: number;
  candidates: number[];
  k_bounds: [number, number];
  expected: {
    n_subsets: number;
    plain: { score: number; rms: number; k: number; boundaries: number[]; mm: number[] };
    loo: { score: number; rms: number; loo_rms: number; boundaries: number[]; mm: number[] };
  };
};

const fx = JSON.parse(readFileSync(resolve("shared/fixtures/shape-select-fixture.json"), "utf8")) as {
  frames: Record<string, Frame>;
};

const fail: string[] = [];
// the fixture stores three-decimal scores and integer-rounded boundaries, so compare at that resolution
const close = (a: number, b: number, tol = 1e-2) => Math.abs(a - b) <= tol;
const idxOf = (candidates: number[], x: number) =>
  candidates.reduce((best, c, i) => (Math.abs(c - x) < Math.abs(candidates[best] - x) ? i : best), 0);

for (const [name, f] of Object.entries(fx.frames)) {
  const kb = kBounds(f.width_px);
  if (!close(kb[0], f.k_bounds[0], 1e-6) || !close(kb[1], f.k_bounds[1], 1e-6)) {
    fail.push(`${name}: k bounds ${kb} differ from the fixture ${f.k_bounds}`);
  }
  if (!f.expected) continue; // frames with no surviving subset are asserted separately below
  const sBrute = { branches: 0, leaves: 0 };
  const sPruned = { branches: 0, leaves: 0 };
  const t0 = performance.now();
  const subs = enumerateSubsets(f.candidates, f.width_px, sBrute);
  const tBrute = performance.now() - t0;
  const t1 = performance.now();
  const pruned = enumerateSubsetsPruned(f.candidates, f.width_px, sPruned);
  const tPruned = performance.now() - t1;
  // the pruned walk must return exactly the same set, or it has lost the true optimum
  const key = (s: Subset) => s.boundaries.map((b) => f.candidates.indexOf(b)).join(",");
  const a = new Set(subs.map(key));
  const b = new Set(pruned.map(key));
  if (a.size !== b.size || [...a].some((k) => !b.has(k))) {
    fail.push(`${name}: pruned walk returned a different set (${a.size} vs ${b.size})`);
  }
  console.log(`  ${name}: ${combinationCount(f.candidates.length)} combinations | ` +
    `brute ${tBrute.toFixed(1)} ms, ${sBrute.branches} branches -> ${subs.length} subsets | ` +
    `pruned ${tPruned.toFixed(1)} ms, ${sPruned.branches} branches -> ${pruned.length} subsets | ` +
    `identical set: ${a.size === b.size && [...a].every((k) => b.has(k))}`);
  if (subs.length !== f.expected.n_subsets) {
    fail.push(`${name}: ${subs.length} subsets, fixture says ${f.expected.n_subsets}`);
  }
  const cmp = (label: string, got: Subset | null, want: Frame["expected"]["plain"], crit: "plain" | "loo") => {
    if (!got) {
      fail.push(`${name}/${label}: no subset selected`);
      return;
    }
    if (!close(got[crit], want.score)) fail.push(`${name}/${label}: score ${got[crit]} vs ${want.score}`);
    if (!close(got.k, want.k)) fail.push(`${name}/${label}: k ${got.k} vs ${want.k}`);
    const gotIdx = got.boundaries.map((b) => idxOf(f.candidates, b));
    const wantIdx = want.boundaries.map((b) => idxOf(f.candidates, b));
    if (JSON.stringify(gotIdx) !== JSON.stringify(wantIdx)) {
      fail.push(`${name}/${label}: boundary indices ${gotIdx} vs ${wantIdx}`);
    }
    got.mm.forEach((v, i) => {
      if (!close(v, want.mm[i])) fail.push(`${name}/${label}: mm[${i}] ${v} vs ${want.mm[i]}`);
    });
  };
  cmp("plain", bestSubset(subs, "plain"), f.expected.plain, "plain");
  const loo = bestSubset(subs, "loo");
  if (!loo) fail.push(`${name}/loo: no subset selected`);
  else {
    if (!close(loo.loo, f.expected.loo.score)) fail.push(`${name}/loo: score ${loo.loo} vs ${f.expected.loo.score}`);
    const gotIdx = loo.boundaries.map((b) => idxOf(f.candidates, b));
    const wantIdx = f.expected.loo.boundaries.map((b) => idxOf(f.candidates, b));
    if (JSON.stringify(gotIdx) !== JSON.stringify(wantIdx)) {
      fail.push(`${name}/loo: boundary indices ${gotIdx} vs ${wantIdx}`);
    }
    if (!close(loo.looRms, f.expected.loo.loo_rms)) {
      fail.push(`${name}/loo: loo rms ${loo.looRms} vs ${f.expected.loo.loo_rms}`);
    }
  }
}


// The partial fit: smile2's nine candidate columns, recorded here as numbers only, fitted by shape_select.select_partial
// at the time the fixture was made. A frame that bounds two teeth must report two and leave four alone.
const smile2Cands = [68, 388, 476, 528, 612, 796, 978, 1097, 1333];
const part = bestPartial(smile2Cands, 1659);
if (!part) {
  fail.push("smile2 partial: no run survived the floor, expected two measured teeth");
} else {
  const wantBounds = [612, 796, 978];
  if (part.boundaries.length !== 3 || part.boundaries.some((x, i) => Math.abs(x - wantBounds[i]) > 0.01)) {
    fail.push(`smile2 partial boundaries ${part.boundaries.join(", ")} do not match ${wantBounds.join(", ")}`);
  }
  if (Math.abs(part.k - 20.33) > 0.005) fail.push(`smile2 partial k ${part.k} does not match 20.33`);
  if (Math.abs(part.mm[0] - 9.05) > 0.005 || Math.abs(part.mm[1] - 8.95) > 0.005) {
    fail.push(`smile2 partial widths ${part.mm.map((v) => v.toFixed(2)).join(", ")} do not match 9.05, 8.95`);
  }
  if (Math.abs(part.rms - 0.05) > 0.005) fail.push(`smile2 partial residual ${part.rms} does not match 0.05`);
  if (part.profileFrom !== 2 || part.measured !== 2) {
    fail.push(`smile2 partial covers profile ${part.profileFrom} for ${part.measured} teeth, expected 2 for 2`);
  }
  if (part.measured >= 6) fail.push("smile2 partial claims six teeth from a frame that bounds two");
}


// smile_annotated: the frame that does not reproduce. No seven-boundary subset survives, and the partial fit measures
// four teeth at a residual of 1.31 mm. Both halves are asserted, because "refuses" and "measures four badly" are
// different states and the page must not confuse them.
const ann = (fx.frames as unknown as Record<string, { width_px: number; candidates: number[]; expected: unknown; expected_partial?: { boundaries: number[]; k: number; mm: number[]; rms: number; profile_from: number; measured: number } }>).smile_annotated;
if (!ann) {
  fail.push("smile_annotated missing from the fixture");
} else {
  const full = enumerateSubsetsPruned(ann.candidates, ann.width_px);
  if (full.length !== 0) fail.push(`smile_annotated: expected no surviving subset, got ${full.length}`);
  const part = bestPartial(ann.candidates, ann.width_px);
  const want = ann.expected_partial;
  if (!part) {
    fail.push("smile_annotated: partial fit found nothing");
  } else if (want) {
    if (part.boundaries.length !== want.boundaries.length || part.boundaries.some((x, i) => Math.abs(x - want.boundaries[i]) > 0.5)) {
      fail.push(`smile_annotated partial boundaries ${part.boundaries.join(", ")} do not match ${want.boundaries.join(", ")}`);
    }
    if (Math.abs(part.k - want.k) > 0.02) fail.push(`smile_annotated partial k ${part.k} does not match ${want.k}`);
    if (part.mm.some((v, i) => Math.abs(v - want.mm[i]) > 0.02)) {
      fail.push(`smile_annotated partial widths ${part.mm.map((v) => v.toFixed(2)).join(", ")} do not match ${want.mm.join(", ")}`);
    }
    if (Math.abs(part.rms - want.rms) > 0.02) fail.push(`smile_annotated partial residual ${part.rms} does not match ${want.rms}`);
    if (part.profileFrom !== want.profile_from || part.measured !== want.measured) {
      fail.push(`smile_annotated partial covers ${part.measured} teeth from profile ${part.profileFrom}, expected ${want.measured} from ${want.profile_from}`);
    }
  }
}

if (fail.length) {
  console.error("shape selection FAILED against the fixture");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
const names = Object.keys(fx.frames);
console.log(`shape selection matches the fixture on ${names.length} frames (${names.join(", ")}): ` +
  `subsets, k bounds, plain and leave-one-out winners, boundaries and widths`);

/**
 * Asserts the TypeScript selection core reproduces the Python fixtures exactly.
 *
 * What this proves: EQUIVALENCE between the two implementations, so neither can drift silently.
 * What it does not prove: correctness. If the Python is wrong the fixture bakes the error in and this test passes.
 * Correctness is the papers' published ranges and cross-frame agreement where a frame bounds the tooth.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { enumerateSubsets, bestSubset, kBounds, type Subset } from "../client/src/lib/shapeSelect";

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
  const subs = enumerateSubsets(f.candidates, f.width_px);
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

if (fail.length) {
  console.error("shape selection FAILED against the fixture");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
const names = Object.keys(fx.frames);
console.log(`shape selection matches the fixture on ${names.length} frames (${names.join(", ")}): ` +
  `subsets, k bounds, plain and leave-one-out winners, boundaries and widths`);

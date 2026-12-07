/**
 * Shape selection: the six-anterior width profile from the papers, fitted to the clinician's own boundary strokes.
 *
 * This is the client-side copy of script/shape_select.py, script/robust_select.py and script/loo_select.py. The
 * Python stays the reference implementation and writes the fixtures; script/test-shape-select.ts asserts this module
 * reproduces them exactly. That test proves EQUIVALENCE and nothing more: if the Python is wrong, the fixture bakes
 * the error in and this file reproduces it faithfully. Correctness comes from the papers' published ranges and from
 * frames agreeing with each other where they actually bound a tooth, never from a green test.
 *
 * Pure functions only: no DOM, no canvas, no image. Callers pass candidate boundary x positions in pixels.
 */

import { WIDTH_HEIGHT } from "./detectionPriors";

export const PROFILE: readonly number[] = [8.0, 7.0, 9.0, 9.0, 7.0, 8.0];
export const SMALLEST_MM = 6.5; // the lateral, the smallest tooth in the papers' table
export const SYM_W = 0.5; // weight on the mirror-symmetry term
export const MIN_TOOTH_PX = 40.0; // below this a tooth is not measurable, so k has a floor
export const SIX_MM = 48.0; // the six anteriors on the papers' means
/**
 * The narrowest anterior as it appears on a frontal photograph, which is what an edge segment is compared against.
 * SMALLEST_MM is mesiodistal - the distance around the arch - and a frontal photograph shows less than that for every
 * tooth but the central: pictorial widths on a 30 cm frontal photograph (PMC6797460, Table 1) are canine 4.91, lateral
 * 5.91, central 8.13 mm; the Acta Odontol Scand cast-versus-frontal study (139 casts) gives frontal canine 5.422,
 * lateral 6.030. Used only to bound how far inward an edge may be re-read, never as the spacing floor: substituting it
 * for the floor was measured and moves the panel's 1014 to 958 and turns the g008 refusal into a 3/6 fit.
 */
export const FRONTAL_SMALLEST_MM = 4.91;

export type KBounds = readonly [number, number];

export function kBounds(frameWidthPx: number): KBounds {
  return [MIN_TOOTH_PX / SMALLEST_MM, frameWidthPx / SIX_MM];
}

export type Subset = {
  boundaries: number[];
  k: number;
  mm: number[];
  plain: number;
  trim1: number;
  loo: number;
  rms: number;
  looRms: number;
  sym: number;
};

/** Leave-one-out residuals: each tooth scored by how well the other five predict it, in millimetres. */
export function looResiduals(mm: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < 6; i++) {
    let num = 0;
    let den = 0;
    for (let j = 0; j < 6; j++) {
      if (j === i) continue;
      num += mm[j] * PROFILE[j];
      den += PROFILE[j] * PROFILE[j];
    }
    const kMinus = num / den;
    out.push(Math.abs(mm[i] / kMinus - PROFILE[i]));
  }
  return out;
}

function scoreMm(mm: number[]): Omit<Subset, "boundaries" | "k" | "mm"> {
  const r = mm.map((v, i) => Math.abs(v - PROFILE[i]));
  const plain = Math.sqrt(r.reduce((a, v) => a + v * v, 0) / r.length);
  const sorted = [...r].sort((a, b) => a - b).slice(0, 5);
  const trim1 = Math.sqrt(sorted.reduce((a, v) => a + v * v, 0) / sorted.length);
  const lr = looResiduals(mm);
  const looRms = Math.sqrt(lr.reduce((a, v) => a + v * v, 0) / lr.length);
  const sym = (Math.abs(mm[0] - mm[5]) + Math.abs(mm[1] - mm[4]) + Math.abs(mm[2] - mm[3])) / 3;
  return { plain: plain + SYM_W * sym, trim1: trim1 + SYM_W * sym, loo: looRms + SYM_W * sym, rms: plain, looRms, sym };
}

/**
 * Every seven-boundary subset in x order whose own scale sits inside the frame's k bounds and whose smallest
 * interval is at least the smallest tooth in the papers' table. Brute force: C(n, 7). With 33 candidates that is
 * 4.27M combinations, which is a few seconds in a browser, so callers should treat this as a one-shot computation
 * on a still frame rather than something to run per render.
 */
export type WalkStats = { branches: number; leaves: number };

export function enumerateSubsets(candidates: readonly number[], frameWidthPx: number, stats?: WalkStats): Subset[] {
  const kb = kBounds(frameWidthPx);
  const n = candidates.length;
  const out: Subset[] = [];
  const pick = new Array<number>(7);
  const profSq = PROFILE.reduce((a, v) => a + v * v, 0);
  const rec = (start: number, depth: number): void => {
    if (stats) stats.branches++;
    if (depth === 7) {
      if (stats) stats.leaves++;
      const w = new Array<number>(6);
      let num = 0;
      for (let i = 0; i < 6; i++) {
        w[i] = candidates[pick[i + 1]] - candidates[pick[i]];
        num += w[i] * PROFILE[i];
      }
      const k = num / profSq;
      if (k < kb[0] || k > kb[1]) return;
      const mm = w.map((v) => v / k);
      if (Math.min(...mm) < SMALLEST_MM) return;
      // Structure constrains the search, it does not gate its output: an arrangement whose six widths cannot be six
      // teeth - a lateral wider than its neighbours, a width far outside every published range for that position, two
      // sides that cannot be one mouth - is never scored. The residual then ranks only arrangements that could be a front
      // six, and a frame whose columns hold none fails as "no structurally valid front six in these columns".
      if ((globalThis as any).__lumStructureInSearch !== 0 && !sixToothStructure(mm).ok) return;
      out.push({ boundaries: pick.map((i) => candidates[i]), k, mm, ...scoreMm(mm) });
      return;
    }
    for (let i = start; i <= n - (7 - depth); i++) {
      pick[depth] = i;
      rec(i + 1, depth + 1);
    }
  };
  rec(0, 0);
  return out;
}

/**
 * True as soon as one seven-boundary subset of these candidates fits this frame: the same k bounds and the same smallest
 * tooth the full search uses, stopped at the first hit. It answers one question only - can the papers fit a front six to
 * this reading of the frame - and it is used to choose between two readings, never to score a tooth.
 */
export function anySubset(candidates: readonly number[], frameWidthPx: number): boolean {
  const kb = kBounds(frameWidthPx);
  const n = candidates.length;
  if (n < 7) return false;
  const profSq = PROFILE.reduce((a, v) => a + v * v, 0);
  const pick = new Array<number>(7);
  const rec = (start: number, depth: number): boolean => {
    if (depth === 7) {
      let num = 0;
      for (let i = 0; i < 6; i++) num += (candidates[pick[i + 1]] - candidates[pick[i]]) * PROFILE[i];
      const k = num / profSq;
      if (k < kb[0] || k > kb[1]) return false;
      for (let i = 0; i < 6; i++) if ((candidates[pick[i + 1]] - candidates[pick[i]]) / k < SMALLEST_MM) return false;
      return true;
    }
    for (let i = start; i <= n - (7 - depth); i++) {
      pick[depth] = i;
      if (rec(i + 1, depth + 1)) return true;
    }
    return false;
  };
  return rec(0, 0);
}

export type Criterion = "plain" | "trim1" | "loo";

/**
 * Which lines on a frame are crown boundaries, and which are not.
 *
 * The width fit above needs seven lines and six teeth, and on a frame that carries fewer crowns it will still find seven
 * - by placing some of them inside a crown, along a shading streak - and every width it then reports is a fragment. The
 * papers say what a fragment is without any threshold of ours: a crown is 0.65 to 1.05 times as wide as it is tall
 * (WIDTH_HEIGHT.possibleCentral and its lateral and canine siblings, the sanity bounds), so a crown is 0.95 to 1.67 times
 * as tall as it is wide, and an interval running at twice its own width is not one crown.
 *
 * So the partition is chosen on the papers' ratio, not on how many teeth we hoped to find: take the largest set of
 * boundaries whose every interval is a crown by that ratio, merging a fragment with its neighbour and dropping an
 * interval that no merge can rescue (the two ends of a retracted frame, where the crown is cut by the frame edge and its
 * width is a fragment of itself). Nothing here is tuned to a frame; the ratio window is the papers' own.
 *
 * The test only speaks where a crown is readable. On a smile frame the crowns are under the lip, every height is a
 * visible sliver, every ratio comes out far below the window, and the honest answer is that this reading cannot speak -
 * so it returns null and the width route stands exactly as it was.
 */
export const CROWN_RATIO: readonly [number, number] = [
  1 / WIDTH_HEIGHT.possibleCentral[1],
  1 / Math.min(WIDTH_HEIGHT.possibleLateral[0], WIDTH_HEIGHT.possibleCanine[0]),
];

export type CrownPartition = {
  /** boundary positions in pixels, left to right */
  boundaries: number[];
  /** one entry per interval between them */
  intervals: { x0: number; x1: number; widthPx: number; heightPx: number; ratio: number; complete: boolean }[];
  /** intervals the papers can carry, as indices */
  plausible: number[];
};

export function chooseCrownPartition(
  boundaries: readonly number[],
  runs: readonly { y0: number; y1: number }[],
): CrownPartition | null {
  const n = boundaries.length;
  if (n < 3) return null;
  const heightOf = (i: number, j: number): number => {
    // A merged interval's height is the width-weighted mean of its parts' runs: the parts are columns of the same crown,
    // so their runs are the same two edges read over a narrower stretch.
    let num = 0;
    let den = 0;
    for (let t = i; t < j; t++) {
      const r = runs[t];
      if (!r || !Number.isFinite(r.y0) || !Number.isFinite(r.y1) || r.y1 <= r.y0) continue;
      const w = boundaries[t + 1] - boundaries[t];
      num += (r.y1 - r.y0) * w;
      den += w;
    }
    return den > 0 ? num / den : NaN;
  };
  const ratioOf = (i: number, j: number): { widthPx: number; heightPx: number; ratio: number } => {
    const widthPx = boundaries[j] - boundaries[i];
    const heightPx = heightOf(i, j);
    return { widthPx, heightPx, ratio: Number.isFinite(heightPx) && widthPx > 0 ? heightPx / widthPx : NaN };
  };
  const inWindow = (r: number): boolean => Number.isFinite(r) && r >= CROWN_RATIO[0] && r <= CROWN_RATIO[1];
  // Every interval of the chosen partition has to be a crown by the papers' ratio. The largest such partition wins; ties
  // go to the one whose intervals are most uniform, which is a frame carrying evenly sized crowns.
  const state: { best: CrownPartition | null; count: number; spread: number } = { best: null, count: 0, spread: Infinity };
  let bestCount = 0;
  let bestSpread = Infinity;
  const chosen: number[] = [];
  const walk = (start: number, depth: number): void => {
    if (depth >= 2) {
      const intervals = [];
      const plausible: number[] = [];
      for (let t = 0; t + 1 < chosen.length; t++) {
        const { widthPx, heightPx, ratio } = ratioOf(chosen[t], chosen[t + 1]);
        const complete = t > 0 && t + 2 < chosen.length;
        intervals.push({ x0: boundaries[chosen[t]], x1: boundaries[chosen[t + 1]], widthPx, heightPx, ratio, complete });
        if (inWindow(ratio)) plausible.push(t);
      }
      const all = plausible.length === intervals.length && intervals.length > 0;
      if (all && intervals.length >= bestCount) {
        const rs = intervals.map((v) => v.ratio);
        const spread = Math.max(...rs) - Math.min(...rs);
        if (intervals.length > bestCount || spread < bestSpread) {
          bestCount = intervals.length;
          bestSpread = spread;
          state.best = { boundaries: chosen.map((i) => boundaries[i]), intervals, plausible };
        }
      }
      if (all && intervals.length >= 6) return;
    }
    for (let k = start; k < n; k++) {
      chosen.push(k);
      walk(k + 1, depth + 1);
      chosen.pop();
    }
  };
  walk(0, 0);
  const found: CrownPartition | null = state.best;
  if (!found || found.intervals.length < 2) return null;
  return found;
}

export function bestSubset(subsets: readonly Subset[], criterion: Criterion): Subset | null {
  // Structure filters, residual ranks. The arrangement this returns is the one that holds as six teeth and then sits
  // closest to the published profile; only when no arrangement holds as six teeth does it fall back to the closest, and
  // the page then refuses with the reason. Ranking on the residual alone picks a nonsense assignment whenever the mouth
  // is unusual, which is what made the old gate reject the frames it should have measured.
  let best: Subset | null = null;
  let structural: Subset | null = null;
  for (const s of subsets) {
    if (!best || s[criterion] < best[criterion]) best = s;
    if (sixToothStructure(s.mm).ok && (!structural || s[criterion] < structural[criterion])) structural = s;
  }
  return structural ?? best;
}

/**
 * A boundary at the edge of the visible arch is where the tooth disappears, not a contact, so the width it bounds
 * is a minimum. `incisal` is the per-column presence of the clinician's incisal stroke.
 */
export function isLowerBound(incisal: readonly boolean[], x: number, reach = 15): boolean {
  const at = (i: number) => i >= 0 && i < incisal.length && incisal[i];
  let left = false;
  let right = false;
  for (let i = x - reach; i < x; i++) if (at(i)) left = true;
  for (let i = x + 1; i <= x + reach; i++) if (at(i)) right = true;
  return !(left && right);
}

/** Papers' published ranges, per tooth class. */
/**
 * The MESIODISTAL published ranges, per tooth, in millimetres. Kept and cited, and read only by the mesiodistal path:
 * a frontal photograph cannot show these widths, so the frontal gate uses FRONTAL_PROPORTIONS instead.
 */
export const RANGES: Record<string, readonly [number, number]> = {
  canine: [7.5, 8.5],
  lateral: [6.5, 7.5],
  central: [8.5, 9.5],
};

export type Spread = { n: number; min: number[]; max: number[]; span: number[] };

/**
 * Per tooth, the lowest and highest width among the arrangements the search has ALREADY scored. No second search, no
 * re-scoring, no tuning: the same numbers that produced the single arrangement, read across all of them. It is the
 * frame's own inability to choose, not a confidence interval and not a published tolerance.
 */
export function spreadOf(subsets: readonly Subset[]): Spread {
  const n = subsets.length;
  if (!n) return { n: 0, min: [], max: [], span: [] };
  const min = new Array<number>(6).fill(Number.POSITIVE_INFINITY);
  const max = new Array<number>(6).fill(Number.NEGATIVE_INFINITY);
  for (const s of subsets) {
    for (let i = 0; i < 6; i++) {
      const v = s.mm[i];
      if (v < min[i]) min[i] = v;
      if (v > max[i]) max[i] = v;
    }
  }
  return { n, min, max, span: min.map((lo, i) => max[i] - lo) };
}

/**
 * The SD distance at which the curated rows carry their "check clinically" tag. The curated tag itself is applied per
 * class, so the only number the page's own rows supply is the smallest distance on a tagged row: canine L, 1.8 SD.
 */
export const SD_CLINICAL_CUT = 1.8;

/** The ratio on a tooth's own side that involves that tooth: canine to lateral for a canine, lateral to central otherwise. */
export function adjacentRatio(toothIndex: number, proportions: readonly Proportion[]): Proportion | null {
  const side = toothIndex < 3 ? "L" : "R";
  const cls = ["canine", "lateral", "central", "central", "lateral", "canine"][toothIndex];
  const name = cls === "canine" ? `canine ${side} / lateral ${side}` : `lateral ${side} / central ${side}`;
  return proportions.find((p) => p.name === name) ?? null;
}

export type WithholdReason = "ratio" | "single";

/**
 * Why a width proposal is withheld on one tooth, or null when it is not. Two gates, both from thresholds already on the
 * page: the ratio on that side sits outside BOTH published bands by at least the clinical cut, or only one arrangement
 * was scored, so there is nothing to compare a width against.
 */
export function withholdReason(
  toothIndex: number,
  proportions: readonly Proportion[],
  nArrangements: number,
): WithholdReason | null {
  const p = adjacentRatio(toothIndex, proportions);
  if (p && Math.abs(p.sdDistance) >= SD_CLINICAL_CUT && Math.abs(p.koreanSdDistance) >= SD_CLINICAL_CUT) return "ratio";
  if (nArrangements <= 1) return "single";
  return null;
}

/**
 * Is this six intervals of teeth? A structural question, answered without reference to how well the patient matches the
 * population.
 *
 * The fit residual used to answer it, and that was wrong: the residual is how far a mouth sits from the published
 * profile, and no real patient matches a population mean to the frame's own noise floor. A patient whose centrals are
 * 10 mm and canines 7 mm is unusual and healthy, and a test that refuses them is not measuring them. So the residual is
 * reported as a deviation and the gate below asks only what anatomy can answer: an ordering no dentition produces, a
 * width far outside every published range for the tooth in that position, or a left-right mismatch too large for one
 * mouth.
 *
 * The two tolerances are loose on purpose and are not tuned per frame: the published range is widened by
 * STRUCTURE_OUTSIDE_MM on each side, and the two sides of the same tooth may differ by up to STRUCTURE_ASYMMETRY_MM,
 * which is about the disagreement our own frames show on one mouth (0.25 to 1.07 mm) with room for a real face.
 */
export const STRUCTURE_OUTSIDE_MM = 2.0;
export const STRUCTURE_ASYMMETRY_MM = 2.0;

/**
 * The frontal proportion gate, built on the one thing PMC6797460 publishes with a spread.
 *
 * Source: Kantrong N, Traiveat K, Wongkhantee S. "Natural upper anterior teeth display an increasing proportion in
 * mesio-distal direction." J Clin Exp Dent 2019;11(10):e890-e897. doi 10.4317/jced.56206. PMC6797460. CC BY. n = 140,
 * northeastern Thai adults aged 18-35.
 *
 * The paper's Table 1 is averages only: it publishes no standard deviation and no range per tooth, so an absolute
 * frontal range does not exist there and must not be invented from the means. What it does publish, in the results and
 * again in the discussion, is its esthetic proportions with spreads: lateral-to-central 0.72 +/- 0.06 and
 * canine-to-lateral 0.80 +/- 0.13. At two standard deviations that is 0.60 to 0.84 and 0.54 to 1.06, which is the
 * construction used below. The paper's own method statement - widths read from a front-view photograph against a 1.5 cm
 * metal sphere, with each line placed at the distal surface of each tooth as seen from the front - is what makes these
 * projected frontal widths rather than cast measurements.
 *
 * Two things this gate is not. It is not tight: 0.60 to 0.84 covers a lot of ordinary variation, and a single photograph
 * reading 0.67 on one side sits inside the published population spread, so the band must not be narrowed to make one
 * frame look tidier. And it is not scale-bearing: a ratio does not depend on k, which is why it can gate a frame while
 * the millimetre question is still open.
 *
 * The canine is gender-split in that paper - 4.91 mm in males, 4.60 mm in females, the difference significant for that
 * tooth and not for the incisors - which is a second reason the proportion form is the one to gate on: a ratio does not
 * have to choose a sex.
 */
export const FRONTAL_PROPORTIONS = {
  lateralToCentral: [0.6, 0.84] as const, // 0.72 +/- 0.06 at two standard deviations
  canineToLateral: [0.54, 1.06] as const, // 0.80 +/- 0.13 at two standard deviations
} as const;

/** Which published gate decides whether six intervals are six teeth. */
export type StructureMode = "mesiodistal" | "frontal";

/**
 * The mode the search uses. Default mesiodistal, unchanged; the page can be run with the frontal gate by setting
 * globalThis.__lumFrontalProportions = 1 before the search starts, which is how the frontal gate is measured against
 * frames the mesiodistal one already accepts. Nothing about the shipped default changes here.
 */
export function structureMode(): StructureMode {
  return (globalThis as { __lumFrontalProportions?: number }).__lumFrontalProportions ? "frontal" : "mesiodistal";
}

/**
 * Both sides against their own central: lateral/central and canine/lateral, each inside the paper's two-SD band.
 * Ratios only, so this reads the same at any scale.
 */
export function frontalProportions(mm: readonly number[]): Structure {
  const reasons: string[] = [];
  if (mm.length !== 6 || mm.some((v) => !Number.isFinite(v) || v <= 0)) return { ok: false, reasons: ["not six widths"] };
  const checks: [string, number, readonly [number, number]][] = [
    ["lateral/central L", mm[1] / mm[2], FRONTAL_PROPORTIONS.lateralToCentral],
    ["lateral/central R", mm[4] / mm[3], FRONTAL_PROPORTIONS.lateralToCentral],
    ["canine/lateral L", mm[0] / mm[1], FRONTAL_PROPORTIONS.canineToLateral],
    ["canine/lateral R", mm[5] / mm[4], FRONTAL_PROPORTIONS.canineToLateral],
  ];
  for (const [name, v, band] of checks) {
    if (v < band[0] || v > band[1]) {
      reasons.push(`${name} is ${v.toFixed(2)}, outside the published ${band[0]}-${band[1]} (PMC6797460, two standard deviations)`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

export type Structure = { ok: boolean; reasons: string[] };

export function sixToothStructure(mm: readonly number[], mode: StructureMode = structureMode()): Structure {
  const reasons: string[] = [];
  if (mm.length !== 6 || mm.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { ok: false, reasons: ["not six widths"] };
  }
  if (!(mm[1] < mm[0] && mm[1] < mm[2])) reasons.push("lateral L is not narrower than the canine and the central beside it");
  if (!(mm[4] < mm[3] && mm[4] < mm[5])) reasons.push("lateral R is not narrower than the canine and the central beside it");
  // No canine-versus-lateral rule. On a photograph the canine reads short because it curves away from the lens - 2.33 mm
  // against an intraoral scan on the same patients - so requiring a canine wider than its lateral would refuse real
  // mouths for the projection, which is the defect this gate exists to replace.
  if (mode === "frontal") {
    // The frontal path uses the paper's published proportions and never the mesiodistal RANGES table, which stays in
    // this file, cited, for the mesiodistal path.
    reasons.push(...frontalProportions(mm).reasons);
  } else {
    const names = ["canine", "lateral", "central", "central", "lateral", "canine"];
    for (let i = 0; i < 6; i++) {
      const [lo, hi] = RANGES[names[i]];
      if (mm[i] < lo - STRUCTURE_OUTSIDE_MM || mm[i] > hi + STRUCTURE_OUTSIDE_MM) {
        reasons.push(`${names[i]} ${i < 3 ? "L" : "R"} is ${mm[i].toFixed(2)} mm, more than ${STRUCTURE_OUTSIDE_MM} mm outside the published ${lo}-${hi} mm`);
      }
    }
  }
  if (Math.abs(mm[2] - mm[3]) > STRUCTURE_ASYMMETRY_MM) reasons.push(`the two centrals differ by ${Math.abs(mm[2] - mm[3]).toFixed(2)} mm`);
  if (Math.abs(mm[0] - mm[5]) > STRUCTURE_ASYMMETRY_MM) reasons.push(`the two canines differ by ${Math.abs(mm[0] - mm[5]).toFixed(2)} mm`);
  if (Math.abs(mm[1] - mm[4]) > STRUCTURE_ASYMMETRY_MM) reasons.push(`the two laterals differ by ${Math.abs(mm[1] - mm[4]).toFixed(2)} mm`);
  return { ok: reasons.length === 0, reasons };
}

/**
 * The fit residual, kept as the deviation it is.
 *
 * The residual is the rms distance of the six measured widths from the papers' profile, in millimetres: it says how far
 * the whole row sits from the published proportions at this frame's own scale. The finest thing a frame can resolve is
 * its own contact placement - two contacts, each on the detection grid, so twice the grid in pixels, divided by the
 * frame's own k. A row that misses the published profile by more than that is a row this photograph cannot support, and
 * the page refuses the table rather than printing widths it cannot stand behind.
 *
 * This is a frame-scaled criterion and not a tuned constant: the limit moves with k, so a small frame with few pixels
 * per millimetre is held to a looser residual than a large one, which is the right way round.
 */
export function fitResidualLimitMm(kPxPerMm: number, stepPx = 4): number {
  return Number.isFinite(kPxPerMm) && kPxPerMm > 0 ? (2 * stepPx) / kPxPerMm : NaN;
}

/** How far our own frames disagree on the same mouth (0.25 to 1.07 mm): a difference below this the method cannot call. */
export const AGREEMENT_MAX_MM = 1.07;

/**
 * The proposal for one tooth, as words. A change is proposed only when the measured width falls outside the published
 * band by more than our own frames agree to; a lower bound is never placed against a band, because it is not a width.
 * No mean is a target: inside the band there is nothing to propose.
 */
export function proposalText(widthMm: number, band: readonly [number, number], lowerBound: boolean): string {
  if (lowerBound) return "no proposal: this width is a minimum, so it cannot be placed against the band";
  if (widthMm >= band[0] && widthMm <= band[1]) return "no change proposed";
  const over = widthMm > band[1] ? widthMm - band[1] : band[0] - widthMm;
  if (over <= AGREEMENT_MAX_MM) {
    return `no change proposed: ${over.toFixed(2)} mm outside the band, which is inside the ${AGREEMENT_MAX_MM} mm our own frames agree to`;
  }
  const toFar = widthMm > band[1] ? widthMm - band[0] : band[1] - widthMm;
  return `${widthMm > band[1] ? "narrow" : "widen"} by ${over.toFixed(2)} to ${toFar.toFixed(2)} mm`;
}

export function inPublishedRange(toothName: string, widthMm: number): boolean {
  const cls = toothName.split(" ")[0];
  const r = RANGES[cls];
  return r ? widthMm >= r[0] && widthMm <= r[1] : false;
}

/**
 * A tooth is proposed for change only when its measured width falls outside its published range. Inside the range
 * there is nothing to propose: the papers' mean is a reference, not a target.
 */
/**
 * Signed distance in millimetres to the nearest published bound: positive inside, negative outside. This is the number
 * the page prints instead of an inside/outside verdict, because a yes/no at a published boundary is a verdict our own
 * cross-frame agreement (0.25 to 1.07 mm) cannot support.
 */
export function marginMm(toothName: string, widthMm: number): number | null {
  const r = RANGES[toothName];
  if (!r) return null;
  return Math.min(widthMm - r[0], r[1] - widthMm);
}

export function proposesChange(toothName: string, widthMm: number, lowerBound: boolean): boolean {
  if (lowerBound) return false;
  return !inPublishedRange(toothName, widthMm);
}

/**
 * The same enumeration with the k bound used as a PREFIX constraint, for use on a phone.
 *
 * One necessary condition is available before the walk starts: every interval must clear the floor, mm_i >=
 * SMALLEST_MM, and the subset's own scale is at least kMin, so w_i >= SMALLEST_MM * kMin. A branch whose next
 * interval is shorter than that can be abandoned without generating the rest of it.
 *
 * There is deliberately NO upper prefix bound. An individual interval has no ceiling: only the weighted sum of all
 * six sets k, so a long gap next to short ones can still leave k inside the bounds. An earlier version pruned on
 * w_i <= max(PROFILE) * kMax and dropped 35 of the wide frame's 800 valid subsets, which the equality test caught.
 * The condition is necessary and not sufficient, so the surviving set is identical to the brute-force one, and
 * script/test-shape-select.ts asserts that on every fixture frame.
 */
export function enumerateSubsetsPruned(candidates: readonly number[], frameWidthPx: number, stats?: WalkStats): Subset[] {
  const kb = kBounds(frameWidthPx);
  const wMin = SMALLEST_MM * kb[0];
  const n = candidates.length;
  const out: Subset[] = [];
  const pick = new Array<number>(7);
  const profSq = PROFILE.reduce((a, v) => a + v * v, 0);
  const rec = (start: number, depth: number): void => {
    if (stats) stats.branches++;
    if (depth === 7) {
      if (stats) stats.leaves++;
      const w = new Array<number>(6);
      let num = 0;
      for (let i = 0; i < 6; i++) {
        w[i] = candidates[pick[i + 1]] - candidates[pick[i]];
        num += w[i] * PROFILE[i];
      }
      const k = num / profSq;
      if (k < kb[0] || k > kb[1]) return;
      const mm = w.map((v) => v / k);
      if (Math.min(...mm) < SMALLEST_MM) return;
      // Structure constrains the search, it does not gate its output: an arrangement whose six widths cannot be six
      // teeth - a lateral wider than its neighbours, a width far outside every published range for that position, two
      // sides that cannot be one mouth - is never scored. The residual then ranks only arrangements that could be a front
      // six, and a frame whose columns hold none fails as "no structurally valid front six in these columns".
      if ((globalThis as any).__lumStructureInSearch !== 0 && !sixToothStructure(mm).ok) return;
      out.push({ boundaries: pick.map((i) => candidates[i]), k, mm, ...scoreMm(mm) });
      return;
    }
    for (let i = start; i <= n - (7 - depth); i++) {
      if (depth > 0) {
        if (candidates[i] - candidates[pick[depth - 1]] < wMin) continue;
      }
      pick[depth] = i;
      rec(i + 1, depth + 1);
    }
  };
  rec(0, 0);
  return out;
}

/** How many seven-candidate combinations exist, for reporting the work the pruned walk avoided. */
export function combinationCount(n: number, k = 7): number {
  if (n < k) return 0;
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return Math.round(c);
}

export type Partial = {
  boundaries: number[];
  k: number;
  mm: number[];
  rms: number;
  /** index into PROFILE of the first tooth the run covers */
  profileFrom: number;
  measured: number;
};

/**
 * The visible part of the arch, when seven boundaries are not usable. Port of `shape_select.select_partial`: take a
 * contiguous run of boundaries, fit it to the matching part of the profile, and report how many of the six were
 * measured. Longer runs win over tighter fits, so a frame that bounds four teeth is not beaten by a two-tooth fit with
 * a smaller residual; among runs of the same length the tighter one wins.
 *
 * The teeth the run does not cover are not estimated. That is the whole point of the rule: a partial answer plus an
 * honest count is worth more than six numbers where four are invented.
 */
export function bestPartial(candidates: readonly number[], frameWidthPx: number, maxLen = 6): Partial | null {
  const kb = kBounds(frameWidthPx);
  let best: { key: [number, number]; part: Partial } | null = null;
  for (let mlen = 2; mlen <= maxLen; mlen++) {
    for (let start = 0; start + mlen + 1 <= candidates.length; start++) {
      const run = candidates.slice(start, start + mlen + 1);
      const w = run.slice(1).map((x, i) => x - run[i]);
      if (Math.min(...w) <= 0) continue;
      for (let p0 = 0; p0 + mlen <= PROFILE.length; p0++) {
        const prof = PROFILE.slice(p0, p0 + mlen);
        let num = 0;
        let den = 0;
        for (let i = 0; i < mlen; i++) {
          num += w[i] * prof[i];
          den += prof[i] * prof[i];
        }
        const k = num / den;
        if (k < kb[0] || k > kb[1]) continue;
        const mm = w.map((v) => v / k);
        if (Math.min(...mm) < SMALLEST_MM) continue;
        const rms = Math.sqrt(mm.reduce((a, v, i) => a + (v - prof[i]) ** 2, 0) / mlen);
        const key: [number, number] = [-mlen, rms];
        if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) {
          best = { key, part: { boundaries: run, k, mm, rms, profileFrom: p0, measured: mlen } };
        }
      }
    }
  }
  return best ? best.part : null;
}

/**
 * Proportions, which need no scale.
 *
 * A ratio of two widths measured on the same frame cancels the scale entirely: it does not depend on the fitted k, on
 * camera distance, or on the reference profile the fit was pulled towards. That makes it the one number in this pipeline
 * the fit did not choose.
 *
 * Two patient studies are printed, and neither is an average of the other. THAI is primary because n = 140 of natural
 * dentition photographed frontally at 30 cm is the closest published situation to a phone photograph of a smile.
 * KOREAN is n = 60 photographed at 40 cm and corrected to a retracted frontal view at 1:2; it agrees on the lateral to
 * two decimals and is tighter on the canine. A claim that survives both is worth printing; one that depends on which
 * band you pick is not.
 *
 * Not used, deliberately: Perez measured plaster casts, and its lateral/central 0.616 sits within a thousandth of the
 * golden proportion 0.618, which the natural-dentition study reports its ratios as significantly different from.
 */
export const NATURAL_PHOTO_BAND = {
  thai: {
    label: "Thai, n 140, natural dentition, front view at 30 cm",
    lateralToCentral: { mean: 0.72, sd: 0.06 },
    canineToLateral: { mean: 0.8, sd: 0.13 },
  },
  korean: {
    label: "Korean, n 60, retracted frontal at 40 cm, corrected to 1:2",
    lateralToCentral: { mean: 0.72, sd: 0.058 },
    canineToLateral: { mean: 0.833, sd: 0.092 },
  },
} as const;

export type Proportion = {
  name: string;
  ratio: number;
  /** primary band: the natural-dentition study */
  mean: number;
  sd: number;
  sdDistance: number;
  /** the second patient study, printed so a reader can see whether the claim survives it */
  koreanMean: number;
  koreanSd: number;
  koreanSdDistance: number;
  /** true when the width the ratio is built from is a minimum, so the ratio is a lower bound and cannot read as exact */
  lowerBound: boolean;
};

/** Two ratios per side, in the terms the bands are published in. The scale cancels, so nothing here is fitted. */
export function proportionsToCentral(teeth: readonly { name: string; width_mm: number; lower_bound: boolean }[]): Proportion[] {
  const find = (n: string) => teeth.find((t) => t.name === n);
  const out: Proportion[] = [];
  for (const side of ["L", "R"] as const) {
    const central = find(`central ${side}`);
    const lateral = find(`lateral ${side}`);
    const canine = find(`canine ${side}`);
    const add = (
      name: string,
      ratio: number,
      thai: { mean: number; sd: number },
      korean: { mean: number; sd: number },
      lowerBound: boolean,
    ) => {
      out.push({
        name,
        ratio,
        mean: thai.mean,
        sd: thai.sd,
        sdDistance: (ratio - thai.mean) / thai.sd,
        koreanMean: korean.mean,
        koreanSd: korean.sd,
        koreanSdDistance: (ratio - korean.mean) / korean.sd,
        lowerBound,
      });
    };
    if (lateral && central) {
      add(
        `lateral ${side} / central ${side}`,
        lateral.width_mm / central.width_mm,
        NATURAL_PHOTO_BAND.thai.lateralToCentral,
        NATURAL_PHOTO_BAND.korean.lateralToCentral,
        lateral.lower_bound,
      );
    }
    if (canine && lateral) {
      add(
        `canine ${side} / lateral ${side}`,
        canine.width_mm / lateral.width_mm,
        NATURAL_PHOTO_BAND.thai.canineToLateral,
        NATURAL_PHOTO_BAND.korean.canineToLateral,
        canine.lower_bound,
      );
    }
  }
  return out;
}

/**
 * Ordering the front six from a per-crown segmentation model's detections.
 *
 * A segmentation model that labels crowns by tooth type gives, per frame, a list of boxes with a class and a
 * confidence. That list is not a front six: on the phone frame it held fifteen detections - duplicate canines and
 * premolars past the canines at confidence 0.18 to 0.58, and one 1st Premolar at 0.58 that outranks a real canine - so
 * ranking by confidence picks the wrong six. What does work is the order the teeth are in: Canine, Lateral, Central,
 * Central, Lateral, Canine, left to right by the boxes' centres, with every centre strictly increasing.
 *
 * Confidence alone is not enough. On the published sample frame the detections held the same physical region under two
 * classes at almost the same place (a Lateral at cx 1074.5, confidence 0.56, and a Canine at cx 1075.6, confidence
 * 0.44; a Central at 1124.5, 0.48, and a Canine at 1124.8, 0.50). Maximising summed confidence walks onto whichever
 * duplicate happens to be larger and more confident, and the confidence floor never fires because those boxes are
 * confident. So this file does three things in order:
 *
 *  1. Collapses overlapping duplicates before anything else, class-agnostically: two boxes that overlap by more than
 *     half the smaller one are one region, and the more confident of the two is kept.
 *  2. Searches for the six in order, left side and right side each against its own central, and rejects a sequence that
 *     breaks the arch's proportions rather than scoring it. Two checks: no adjacent pair wider than two to one, and each
 *     lateral and canine inside a band around its own central's width, taken from the papers' frontal means with a wide
 *     margin (see ARCH_BANDS).
 *  3. Refuses, with the reason, when no sequence survives. It never forces a six.
 *
 * Two things this file does NOT do, and must not be read as doing:
 *
 *  1. It measures nothing. A mask's horizontal extent is usable as a crown's width; its vertical extent is not, because
 *     the masks bleed into the gingiva above the crown, so mask height is not crown height. Identity, order and
 *     mesiodistal width only. The proportion checks here use box widths, which every detection carries; a runner may
 *     report mask extents instead, and the two differ by a few pixels.
 *  2. It sets no scale. The model runs at imgsz 640 against a 3392 px frame, so its boxes are for ordering; millimetres
 *     still come from the full-resolution reading.
 *
 * The weights are AGPL-3.0 (Ultralytics). Nothing in this repo loads them: this module takes a plain detection list, so
 * the ordering logic is testable and shippable while the model itself is not.
 *
 * Standing caveat: on the four frames measured so far the order comes out right on one. This is not a solved problem
 * and must not be described as one, or wired into the page.
 */

/** The six anterior positions, left to right, as the model's class names spell them. */
export const FRONT_SIX_ORDER = [
  "Canine",
  "Lateral Incisor",
  "Central Incisor",
  "Central Incisor",
  "Lateral Incisor",
  "Canine",
] as const;

export type CrownBox = {
  /** the model's class name, exactly as the checkpoint stores it */
  label: string;
  /** the model's confidence for this box, 0-1 */
  confidence: number;
  /** box in image pixels */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type CrownOrderResult =
  | {
      ok: true;
      six: CrownBox[];
      centres: number[];
      widthsPx: number[];
      sumConfidence: number;
      weakest: number;
      /** how many detections the duplicate collapse removed before the search */
      collapsed: number;
    }
  | { ok: false; reason: string; bestSum: number; bestWeakest: number; collapsed: number };

/**
 * Floors for the refusal. They are provisional and named here rather than buried in a call site: the frames measured
 * give a weakest member of 0.78 on the phone frame (which should pass) and 0.16 on the second frame, where a central was
 * also read as a lateral (which should refuse). These are a starting point, not a validated rule, and the page must
 * print the refusal rather than drawing a forced six.
 */
export const ORDER_FLOORS = { minWeakest: 0.3, minMean: 0.5 } as const;

/** Two boxes overlapping by more than this fraction of the smaller one are treated as one region. */
export const DUPLICATE_OVERLAP = 0.5;

/** No adjacent pair of crowns differs in width by more than this factor. */
export const MAX_ADJACENT_RATIO = 2;

/**
 * The band each tooth's width may occupy, as a fraction of the width of the central on its own side.
 *
 * The centres are the papers' frontal pictorial means (PMC6797460 Table 1, as cited in shapeSelect.ts): canine 4.91 mm,
 * lateral 5.91 mm, central 8.13 mm, so canine/central is 0.604 and lateral/central is 0.727. The band is those numbers
 * widened by about 0.2 either way, chosen before any frame was run against it. It is deliberately wide: its job is to
 * catch a selection that has landed on a sliver, a gum reflection or a two-tooth box, not to describe anatomy. The
 * upper end at 1.0 is the rule that no front tooth is wider than the central on its own side.
 *
 * Provisional. It is not calibrated against a measured sample of frames and must be reported as such.
 */
export const ARCH_BANDS = {
  canine: [0.4, 0.85] as [number, number],
  lateral: [0.45, 1.0] as [number, number],
};

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, " ");

const centreOf = (d: CrownBox): number => (d.x0 + d.x1) / 2;
const widthOf = (d: CrownBox): number => d.x1 - d.x0;

const area = (d: CrownBox): number => Math.max(0, d.x1 - d.x0) * Math.max(0, d.y1 - d.y0);

const overlapOfSmaller = (a: CrownBox, b: CrownBox): number => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const smaller = Math.min(area(a), area(b));
  return smaller > 0 ? (w * h) / smaller : 0;
};

/**
 * Drop overlapping duplicates, whatever their classes. Greedy by confidence: the most confident box is kept, and any
 * later box overlapping it by more than `overlap` of the smaller box is dropped. Returns a new array, sorted by centre.
 */
export function collapseDuplicates(dets: readonly CrownBox[], overlap: number = DUPLICATE_OVERLAP): CrownBox[] {
  const byConfidence = dets
    .filter((d) => Number.isFinite(d.confidence) && d.confidence > 0 && d.x1 > d.x0)
    .slice()
    .sort((a, b) => b.confidence - a.confidence);
  const kept: CrownBox[] = [];
  for (const d of byConfidence) {
    if (kept.some((k) => overlapOfSmaller(k, d) > overlap)) continue;
    kept.push(d);
  }
  return kept.sort((a, b) => centreOf(a) - centreOf(b));
}

const ratioWithin = (x: number, y: number, factor: number): boolean => {
  if (x <= 0 || y <= 0) return false;
  return Math.max(x, y) / Math.min(x, y) <= factor;
};

const inBand = (ratio: number, band: readonly [number, number]): boolean => ratio >= band[0] && ratio <= band[1];

type SidePick = { idx: number[]; sum: number; ratios: { canine: number; lateral: number } };

/** Every left-to-right triple (canine, lateral, central) that satisfies the proportion checks, best first. */
function leftTriples(usable: readonly CrownBox[]): SidePick[] {
  const out: SidePick[] = [];
  const canines = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Canine"));
  const laterals = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Lateral Incisor"));
  const centrals = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Central Incisor"));
  for (const c of canines) {
    for (const l of laterals) {
      if (!(centreOf(c.d) < centreOf(l.d))) continue;
      if (!ratioWithin(widthOf(c.d), widthOf(l.d), MAX_ADJACENT_RATIO)) continue;
      for (const k of centrals) {
        if (!(centreOf(l.d) < centreOf(k.d))) continue;
        if (!ratioWithin(widthOf(l.d), widthOf(k.d), MAX_ADJACENT_RATIO)) continue;
        const canine = widthOf(c.d) / widthOf(k.d);
        const lateral = widthOf(l.d) / widthOf(k.d);
        if (!inBand(canine, ARCH_BANDS.canine) || !inBand(lateral, ARCH_BANDS.lateral)) continue;
        out.push({ idx: [c.i, l.i, k.i], sum: c.d.confidence + l.d.confidence + k.d.confidence, ratios: { canine, lateral } });
      }
    }
  }
  return out.sort((a, b) => b.sum - a.sum);
}

/** Every left-to-right triple (central, lateral, canine) that satisfies the proportion checks, best first. */
function rightTriples(usable: readonly CrownBox[]): SidePick[] {
  const out: SidePick[] = [];
  const canines = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Canine"));
  const laterals = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Lateral Incisor"));
  const centrals = usable.map((d, i) => ({ d, i })).filter((x) => norm(x.d.label) === norm("Central Incisor"));
  for (const k of centrals) {
    for (const l of laterals) {
      if (!(centreOf(k.d) < centreOf(l.d))) continue;
      if (!ratioWithin(widthOf(l.d), widthOf(k.d), MAX_ADJACENT_RATIO)) continue;
      for (const c of canines) {
        if (!(centreOf(l.d) < centreOf(c.d))) continue;
        if (!ratioWithin(widthOf(c.d), widthOf(l.d), MAX_ADJACENT_RATIO)) continue;
        const canine = widthOf(c.d) / widthOf(k.d);
        const lateral = widthOf(l.d) / widthOf(k.d);
        if (!inBand(canine, ARCH_BANDS.canine) || !inBand(lateral, ARCH_BANDS.lateral)) continue;
        out.push({ idx: [k.i, l.i, c.i], sum: k.d.confidence + l.d.confidence + c.d.confidence, ratios: { canine, lateral } });
      }
    }
  }
  return out.sort((a, b) => b.sum - a.sum);
}

/** The best strictly-increasing six by summed confidence, ignoring proportions. Only used to explain a refusal. */
function bestUnconstrained(usable: readonly CrownBox[]): { six: CrownBox[]; sum: number } | null {
  const want = FRONT_SIX_ORDER.map(norm);
  const best: number[][] = [];
  const back: number[][] = [];
  for (let i = 0; i < want.length; i++) {
    best.push(new Array(usable.length).fill(-Infinity));
    back.push(new Array(usable.length).fill(-1));
    for (let j = 0; j < usable.length; j++) {
      if (norm(usable[j].label) !== want[i]) continue;
      if (i === 0) {
        best[i][j] = usable[j].confidence;
        continue;
      }
      let prev = -1;
      let prevScore = -Infinity;
      for (let k = 0; k < j; k++) {
        if (best[i - 1][k] === -Infinity) continue;
        if (!(centreOf(usable[k]) < centreOf(usable[j]))) continue;
        if (best[i - 1][k] > prevScore) {
          prevScore = best[i - 1][k];
          prev = k;
        }
      }
      if (prev >= 0) {
        best[i][j] = prevScore + usable[j].confidence;
        back[i][j] = prev;
      }
    }
  }
  const last = best[want.length - 1];
  let endIdx = -1;
  let bestSum = -Infinity;
  for (let j = 0; j < last.length; j++) if (last[j] > bestSum) (bestSum = last[j]), (endIdx = j);
  if (endIdx < 0 || !Number.isFinite(bestSum)) return null;
  const six: CrownBox[] = [];
  let j = endIdx;
  for (let i = want.length - 1; i >= 0 && j >= 0; i--) {
    six.push(usable[j]);
    j = back[i][j];
  }
  return { six: six.reverse(), sum: bestSum };
}

/**
 * The six front crowns, in order, or a refusal with the reason.
 *
 * `dets` may contain any classes and any number of duplicates. Duplicates are collapsed first, then the six are searched
 * left side and right side against their own centrals, with the proportion checks applied as rejection criteria.
 */
export function orderFrontSix(
  dets: readonly CrownBox[],
  floors: { minWeakest: number; minMean: number } = ORDER_FLOORS,
): CrownOrderResult {
  const collapsed = collapseDuplicates(dets);
  const usable = collapsed;
  const collapsedCount = dets.length - usable.length;
  if (!usable.length) return { ok: false, reason: "no detections", bestSum: 0, bestWeakest: 0, collapsed: collapsedCount };

  const left = leftTriples(usable);
  const right = rightTriples(usable);
  let winner: { picks: CrownBox[]; sum: number } | null = null;
  for (const L of left) {
    for (const R of right) {
      if (!(centreOf(usable[L.idx[2]]) < centreOf(usable[R.idx[0]]))) continue;
      const sum = L.sum + R.sum;
      if (!winner || sum > winner.sum) {
        winner = { picks: [...L.idx, ...R.idx].map((i) => usable[i]), sum };
      }
    }
  }

  if (!winner) {
    const loose = bestUnconstrained(usable);
    if (!loose) {
      return {
        ok: false,
        reason: "no left-to-right sequence of the six classes in the detections",
        bestSum: 0,
        bestWeakest: 0,
        collapsed: collapsedCount,
      };
    }
    const w = loose.six.map(widthOf);
    const ratios = [w[0] / w[2], w[1] / w[2], w[4] / w[3], w[5] / w[3]];
    return {
      ok: false,
      reason: `no six in order that also holds the arch's proportions: the most confident sequence (sum ${loose.sum.toFixed(2)}) puts canine/central at ${ratios[0].toFixed(2)} and ${ratios[3].toFixed(2)}, lateral/central at ${ratios[1].toFixed(2)} and ${ratios[2].toFixed(2)}, against bands ${ARCH_BANDS.canine[0]}-${ARCH_BANDS.canine[1]} and ${ARCH_BANDS.lateral[0]}-${ARCH_BANDS.lateral[1]}`,
      bestSum: loose.sum,
      bestWeakest: Math.min(...loose.six.map((d) => d.confidence)),
      collapsed: collapsedCount,
    };
  }

  const six = winner.picks;
  const weakest = Math.min(...six.map((d) => d.confidence));
  const mean = winner.sum / six.length;
  if (weakest < floors.minWeakest) {
    return {
      ok: false,
      reason: `weakest crown ${weakest.toFixed(2)} is below the floor ${floors.minWeakest}`,
      bestSum: winner.sum,
      bestWeakest: weakest,
      collapsed: collapsedCount,
    };
  }
  if (mean < floors.minMean) {
    return {
      ok: false,
      reason: `mean confidence ${mean.toFixed(2)} is below the floor ${floors.minMean}`,
      bestSum: winner.sum,
      bestWeakest: weakest,
      collapsed: collapsedCount,
    };
  }
  return {
    ok: true,
    six,
    centres: six.map((d) => Math.round(centreOf(d))),
    widthsPx: six.map((d) => Math.round(widthOf(d))),
    sumConfidence: Math.round(winner.sum * 1000) / 1000,
    weakest,
    collapsed: collapsedCount,
  };
}

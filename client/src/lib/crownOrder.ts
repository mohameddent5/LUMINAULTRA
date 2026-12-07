/**
 * Ordering the front six from a per-crown segmentation model's detections.
 *
 * A segmentation model that labels crowns by tooth type gives, per frame, a list of boxes with a class and a
 * confidence. That list is not a front six: on the phone frame it held fifteen detections - duplicate canines and
 * premolars past the canines at confidence 0.18 to 0.58, and one 1st Premolar at 0.58 that outranks a real canine - so
 * ranking by confidence picks the wrong six. What does work is the order the teeth are in: Canine, Lateral, Central,
 * Central, Lateral, Canine, left to right by the boxes' centres, with every centre strictly increasing. That is a
 * subsequence problem, not a threshold, and it is solved here by a dynamic program over the detections sorted by x,
 * maximising the summed confidence of the six it picks.
 *
 * Two things this file does NOT do, and must not be read as doing:
 *
 *  1. It measures nothing. A mask's horizontal extent is usable as a crown's width; its vertical extent is not, because
 *     the masks bleed into the gingiva above the crown, so mask height is not crown height. Identity, order and
 *     mesiodistal width only.
 *  2. It sets no scale. The model runs at imgsz 640 against a 3392 px frame, so its boxes are for ordering; millimetres
 *     still come from the full-resolution reading.
 *
 * The weights are AGPL-3.0 (Ultralytics). Nothing in this repo loads them: this module takes a plain detection list, so
 * the ordering logic is testable and shippable while the model itself is not.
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
  | { ok: true; six: CrownBox[]; centres: number[]; widthsPx: number[]; sumConfidence: number; weakest: number }
  | { ok: false; reason: string; bestSum: number; bestWeakest: number };

/**
 * Floors for the refusal. They are provisional and named here rather than buried in a call site: the two frames measured
 * give a weakest member of 0.78 on the phone frame (which should pass) and 0.16 on the second frame, where a central was
 * also read as a lateral (which should refuse). No third frame has been measured, so these are a starting point, not a
 * validated rule, and the page must print the refusal rather than drawing a forced six.
 */
export const ORDER_FLOORS = { minWeakest: 0.3, minMean: 0.5 } as const;

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The six front crowns, in order, or a refusal with the reason.
 *
 * `dets` may contain any classes and any number of duplicates; only the six positions in FRONT_SIX_ORDER are matched.
 * A box is eligible for position i when its class matches position i and its centre x is greater than the centre x of
 * the box chosen for position i-1, so the sequence is strictly left to right.
 */
export function orderFrontSix(
  dets: readonly CrownBox[],
  floors: { minWeakest: number; minMean: number } = ORDER_FLOORS,
): CrownOrderResult {
  const centre = (d: CrownBox): number => (d.x0 + d.x1) / 2;
  const usable = dets
    .filter((d) => Number.isFinite(d.confidence) && d.confidence > 0 && d.x1 > d.x0)
    .slice()
    .sort((a, b) => centre(a) - centre(b));
  if (!usable.length) return { ok: false, reason: "no detections", bestSum: 0, bestWeakest: 0 };

  const want = FRONT_SIX_ORDER.map(norm);
  // best[i][j]: the best summed confidence for matching positions 0..i using a box at index j as position i.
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
        if (!(centre(usable[k]) < centre(usable[j]))) continue;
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
  if (endIdx < 0 || !Number.isFinite(bestSum)) {
    return { ok: false, reason: "no left-to-right sequence of the six classes in the detections", bestSum: 0, bestWeakest: 0 };
  }

  const six: CrownBox[] = [];
  let j = endIdx;
  for (let i = want.length - 1; i >= 0 && j >= 0; i--) {
    six.push(usable[j]);
    j = back[i][j];
  }
  six.reverse();
  const weakest = Math.min(...six.map((d) => d.confidence));
  const mean = bestSum / six.length;
  if (weakest < floors.minWeakest) {
    return { ok: false, reason: `weakest crown ${weakest.toFixed(2)} is below the floor ${floors.minWeakest}`, bestSum, bestWeakest: weakest };
  }
  if (mean < floors.minMean) {
    return { ok: false, reason: `mean confidence ${mean.toFixed(2)} is below the floor ${floors.minMean}`, bestSum, bestWeakest: weakest };
  }
  return {
    ok: true,
    six,
    centres: six.map((d) => Math.round(centre(d))),
    widthsPx: six.map((d) => Math.round(d.x1 - d.x0)),
    sumConfidence: Math.round(bestSum * 1000) / 1000,
    weakest,
  };
}

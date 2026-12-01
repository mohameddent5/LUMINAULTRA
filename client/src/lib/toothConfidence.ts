/**
 * M10.3: a per-tooth confidence number.
 *
 * The spec asks for degrees plus a confidence value per tooth. This is not a
 * calibrated probability and it is not a dentist's judgement: it is a heuristic
 * score built from signals the engine already has, so a weak outline is marked
 * weak instead of being reported with the same authority as a crisp one.
 *
 * Signals, each mapped to 0..1:
 *   solidity  own area / convex hull area (a ragged or fragmented mask scores low)
 *   edge      mean luminance step across the mask boundary (a soft or leaking
 *             edge scores low: the outline could be a millimetre or two off)
 *   hardware  share of interior pixels that look like brackets, wires or elastics
 *   size      how many pixels across the tooth is (a tooth a few pixels wide cannot
 *             carry a fine edge); read from the mask box, not from an absolute area
 *   axis      whether the long axis could be told at all (tilt === 0 means round)
 *
 * The weakest part also scales the total, so a single badly wrong signal cannot
 * be averaged away by four good ones.
 *
 * Weights are engineering choices, stated here so a reviewer can change them.
 */
import type { TeethEngine } from "./smileEngine";
import { tooth_hardware } from "./bracesCheck";

export type Tooth = TeethEngine["teeth"][number];

export interface ToothConfidence {
  id: number;
  /** 0..1 heuristic score; never shown as a percentage of clinical certainty. */
  score: number;
  /** True when the score falls under LOW_CONFIDENCE: the outline should be checked by eye. */
  low: boolean;
  parts: { solidity: number; edge: number; hardware: number; size: number; axis: number };
}

export const LOW_CONFIDENCE = 0.5;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * Mean luminance step across the mask boundary, in 0-255 levels, sampled on the
 * interior side of each boundary pixel against its nearest outside neighbour.
 * Pure: reads only the tooth's own RGBA crop.
 */
export function boundaryStep(t: Tooth): number {
  const { data, width: w, height: h } = t.own;
  if (w < 3 || h < 3 || data.length < w * h * 4) return 0;
  const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 128;
  let sum = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      if (!inside(x, y)) continue;
      const i = (y * w + x) * 4;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (inside(x + dx, y + dy)) continue;
        const j = ((y + dy) * w + (x + dx)) * 4;
        sum += Math.abs(lum(i) - lum(j));
        n += 1;
      }
    }
  }
  return n ? sum / n : 0;
}

export function toothConfidence(t: Tooth): ToothConfidence {
  const solidity = clamp01(t.solidity);
  const step = boundaryStep(t);
  // 35 levels of step is a clean enamel edge on these photos; below about 10 the
  // outline is likely to be a guess, so the curve saturates at both ends.
  const edge = clamp01((step - 8) / 27);
  const hw = tooth_hardware(t);
  const hardware = clamp01(1 - hw / 0.25);
  // Size: pixels across the tooth, not absolute area. An area target (2500 px²) meant a guided capture at 17% of
  // frame width, with 20-30 px teeth, scored 0.07-0.43 on every tooth and marked 8 of 10 weak on a frame the guide
  // had accepted. What limits an outline is the pixel count across it, not the distance to the camera: 8 px across
  // is unusable, 24 px and up is enough for a screening outline.
  const shortSide = Math.min(t.bw, t.bh);
  const size = clamp01((shortSide - 8) / 16);
  const axis = t.tilt === 0 ? 0.4 : 1;
  const mean = solidity * 0.3 + edge * 0.3 + hardware * 0.2 + size * 0.1 + axis * 0.1;
  // One bad signal must pull the score down on its own, not be averaged away by
  // four good ones, so the weakest part scales the whole score.
  const worst = Math.min(solidity, edge, hardware, size, axis);
  const score = clamp01(mean * (0.55 + 0.45 * worst));
  return { id: t.id, score, low: score < LOW_CONFIDENCE, parts: { solidity, edge, hardware, size, axis } };
}

/** Per-tooth confidence for a whole engine, weakest first. */
export function engineConfidence(e: TeethEngine | null): ToothConfidence[] {
  if (!e) return [];
  return e.teeth.map(toothConfidence).sort((a, b) => a.score - b.score);
}

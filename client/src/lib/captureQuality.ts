/**
 * Capture quality gate.
 *
 * The frame gate in `fusion.ts` answers "is the *pose and calibration* good
 * enough?". It cannot see the pixels, so it happily accepts a blurry, dim or
 * tiny frame. This module answers the other half: is the *image itself* able to
 * carry a measurement?
 *
 * Everything here is pure: it takes a luma buffer and landmark-derived numbers
 * and returns numbers. No DOM, no canvas, no camera. That keeps it unit-testable
 * with synthetic buffers, which is the only way to prove a threshold behaves.
 *
 * Thresholds are engineering limits chosen to be conservative, not clinical
 * evidence. They are stated as constants so a reviewer can see and change them.
 */

export interface MouthPoint {
  x: number;
  y: number;
}

export interface CaptureSample {
  /** Luma channel, 0..255, row-major, length width*height. */
  luma: ArrayLike<number>;
  width: number;
  height: number;
  /** Mouth-region landmarks in normalised 0..1 coordinates. */
  mouthPoints?: readonly MouthPoint[];
  /** Tooth keypoints the dental network accepted on this frame. */
  teethCount: number;
  /** Same frame scaled to a fixed width, so sharpness does not depend on the photo's pixel size. */
  sharpLuma?: { luma: ArrayLike<number>; width: number; height: number };
}

export type CaptureSignalId = "sharpness" | "exposure" | "resolution" | "mouthVisibility" | "proximity" | "noise";

export interface CaptureSignal {
  id: CaptureSignalId;
  label: string;
  /** The measured quantity, in `unit`. */
  value: number;
  unit: string;
  ok: boolean;
  note: string;
  /** Advisory only: a failing warn-only signal is shown but never blocks `acceptable`. */
  warnOnly?: boolean;
}

export interface CaptureQuality {
  /** 0..1 aggregate; only meaningful alongside `signals`. */
  score: number;
  signals: CaptureSignal[];
  /** One line per failed signal, phrased for the operator. */
  reasons: string[];
  /** True only when every signal passed. */
  acceptable: boolean;
}

/**
 * THE REFUSAL SENTENCE FOR A FAILED CAPTURE, and it exists even when the gate recorded no reason.
 *
 * studio.tsx built this inline and required `reasons.length > 0`, so a capture that failed a check and said nothing produced no
 * refusal and the design was drawn on a rejected frame. That is the one failure shape in this product that fails OPEN: every
 * other defect here prints a wrong number or a wrong refusal, and a reader can see those. This one draws an outline on a frame
 * the gate rejected, which is rule 2 and rule 3 at once.
 *
 * So: a failed check with nothing said is still a failure. The sentence says that rather than the panel drawing.
 */
export function captureRefusalText(q: CaptureQuality | null | undefined): string | null {
  if (!q || q.acceptable) return null;
  return q.reasons.length
    ? `The photo checks did not pass: ${q.reasons.join("; ")}. No design is drawn on this photo.`
    : "The photo checks did not pass and recorded no reason, so no design is drawn on this photo. A check that fails without saying why is still a failure, and a design drawn on a rejected frame is the one error a reader cannot see past.";
}

/** Engineering limits. Conservative by design. */
export const CAPTURE_LIMITS = {
  /** Variance of the 4-neighbour Laplacian, measured on the frame scaled to 640 px wide, below this is treated as soft.
   * 25 sits just under the lowest value among the user's own usable labeled photos (32); it is not validated as a blur detector (no labeled blurry photos yet). */
  minLaplacianVariance: 25,
  /** Fraction of pixels at the top of the range before highlights are clipped. Set from a real clinical capture, not a
   * studio frame: the clinical sample's wet enamel and gum put 8.8% of its pixels at 251 or above, and that frame is
   * usable. The old 0.02 refused it on that signal alone. 0.15 admits it and still refuses a frame where a sixth of the
   * image is blown. CHOSEN inside a one-frame interval, and re-derive it from the capture protocol. */
  maxClippedHigh: 0.15,
  /** Fraction of pixels at the bottom before shadows are crushed. */
  maxClippedLow: 0.1,
  /** Acceptable mean luma band. */
  minMeanLuma: 40,
  maxMeanLuma: 215,
  /** Both dimensions must reach this for a metric-grade frame. */
  minEdgePx: 480,
  /** Mouth bounding-box width as a fraction of image width. */
  minMouthWidthRatio: 0.08,
  /** Mouth wider than this fraction of the frame means the shot was taken very close; phone wide lenses stretch the centre relative to the edges. Advisory only, never blocks. */
  maxMouthWidthRatio: 0.85,
  /** Accepted tooth keypoints needed before the dentition can be measured. */
  minTeeth: 4,
  /** Grain estimate (Immerkaer's Laplacian mask, 0-255 levels) above which the frame is called noisy.
   *  Conservative engineering limit, not calibrated against labelled noisy photos: grain this strong
   *  starts to break the tooth-mask edges. Warn only, it never blocks a frame. */
  maxNoiseSigma: 6,
} as const;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * Variance of the 4-neighbour Laplacian over the interior of the buffer.
 *
 * High variance means strong high-frequency edges (sharp). Low variance means
 * the image is smooth (defocused, motion-blurred, or genuinely featureless).
 * Returns 0 for a degenerate buffer rather than NaN.
 */
export function laplacianVariance(luma: ArrayLike<number>, width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return 0;
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w < 3 || h < 3 || luma.length < w * h) return 0;

  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const centre = luma[i] as number;
      const lap =
        4 * centre -
        (luma[i - 1] as number) -
        (luma[i + 1] as number) -
        (luma[i - w] as number) -
        (luma[i + w] as number);
      if (!Number.isFinite(lap)) continue;
      sum += lap;
      sumSq += lap * lap;
      n += 1;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  const variance = sumSq / n - mean * mean;
  return variance > 0 ? variance : 0;
}

/**
 * Grain (sensor noise) estimate, Immerkaer's fast method: convolve with the
 * Laplacian-like mask below, which cancels smooth structure and keeps only
 * pixel-to-pixel noise, then scale by the mask's known response.
 *
 * It is an estimate of luminance noise in 0-255 levels, not a calibrated noise
 * model, and it rises on fine real texture (plaque, stipple, fabric) as well as
 * on grain, so it is advisory only.
 */
export function noiseSigma(luma: ArrayLike<number>, width: number, height: number): number {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 3 || h < 3 || luma.length < w * h) return 0;
  let sum = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      const v =
        (luma[i - w - 1] as number) + (luma[i - w] as number) * -2 + (luma[i - w + 1] as number) +
        (luma[i - 1] as number) * -2 + (luma[i] as number) * 4 + (luma[i + 1] as number) * -2 +
        (luma[i + w - 1] as number) + (luma[i + w] as number) * -2 + (luma[i + w + 1] as number);
      if (!Number.isFinite(v)) continue;
      sum += Math.abs(v);
      n += 1;
    }
  }
  if (n === 0) return 0;
  // sqrt(pi/2) / 6 is the scale that turns the mean absolute mask response into a sigma
  return (Math.sqrt(Math.PI / 2) / 6) * (sum / n);
}

export interface ExposureStats {
  /** Fraction of pixels at or below the shadow cut. */
  clippedLow: number;
  /** Fraction of pixels at or above the highlight cut. */
  clippedHigh: number;
  mean: number;
}

/** Clipping fractions and mean level of a luma buffer. */
export function exposureStats(luma: ArrayLike<number>, length = luma.length): ExposureStats {
  const n = Math.floor(length);
  if (!Number.isFinite(n) || n <= 0) return { clippedLow: 0, clippedHigh: 0, mean: 0 };
  let low = 0;
  let high = 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const v = luma[i] as number;
    if (!Number.isFinite(v)) continue;
    if (v <= 4) low += 1;
    if (v >= 251) high += 1;
    total += v;
  }
  return { clippedLow: low / n, clippedHigh: high / n, mean: total / n };
}

/**
 * Mouth width as a fraction of image width, from the mouth landmarks.
 *
 * A mouth that occupies too little of the frame cannot carry a reliable
 * millimetre measurement even when the pose is perfect, because each pixel then
 * represents more anatomy than the scale calibration assumes.
 */
export function mouthWidthRatio(
  points: readonly MouthPoint[] | undefined,
  width: number,
): number {
  if (!points || points.length < 2 || !Number.isFinite(width) || width <= 0) return 0;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    if (!p || !Number.isFinite(p.x)) continue;
    if (p.x < min) min = p.x;
    if (p.x > max) max = p.x;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return 0;
  return (max - min) * width > 0 ? max - min : 0;
}

/**
 * Score one captured frame.
 *
 * `score` is a weighted mean of the individual sub-scores so the UI can show
 * progress while a subject settles; `acceptable` is the hard verdict and is
 * true only when every signal passes.
 */
export function evaluateCapture(sample: CaptureSample): CaptureQuality {
  const { luma, width, height, mouthPoints, teethCount } = sample;

  const sharp = sample.sharpLuma ? laplacianVariance(sample.sharpLuma.luma, sample.sharpLuma.width, sample.sharpLuma.height) : laplacianVariance(luma, width, height);
  const sharpOk = sharp >= CAPTURE_LIMITS.minLaplacianVariance;
  const noise = noiseSigma(luma, width, height);
  const noiseOk = noise <= CAPTURE_LIMITS.maxNoiseSigma;

  const exposure = exposureStats(luma, Math.floor(width) * Math.floor(height));
  const exposureOk =
    exposure.clippedHigh <= CAPTURE_LIMITS.maxClippedHigh &&
    exposure.clippedLow <= CAPTURE_LIMITS.maxClippedLow &&
    exposure.mean >= CAPTURE_LIMITS.minMeanLuma &&
    exposure.mean <= CAPTURE_LIMITS.maxMeanLuma;

  const edge = Math.min(
    Number.isFinite(width) ? width : 0,
    Number.isFinite(height) ? height : 0,
  );
  const resolutionOk = edge >= CAPTURE_LIMITS.minEdgePx;

  const mouthRatio = mouthWidthRatio(mouthPoints, width);
  const teeth = Number.isFinite(teethCount) ? Math.max(0, Math.floor(teethCount)) : 0;
  const mouthOk = mouthRatio >= CAPTURE_LIMITS.minMouthWidthRatio && teeth >= CAPTURE_LIMITS.minTeeth;
  // No mouth outline means the framing distance cannot be judged — do not warn.
  const proximityOk = mouthRatio <= 0 || mouthRatio <= CAPTURE_LIMITS.maxMouthWidthRatio;

  const signals: CaptureSignal[] = [
    {
      id: "sharpness",
      label: "Sharpness",
      value: sharp,
      unit: "laplacian variance",
      ok: sharpOk,
      note: sharpOk
        ? "edges are crisp"
        : "image is soft — hold still, clean the lens, or move closer to a light",
    },
    {
      id: "exposure",
      label: "Exposure",
      value: exposure.mean,
      unit: "mean luma",
      ok: exposureOk,
      note: exposureOk
        ? "no clipping"
        : `lighting is out of range (mean ${exposure.mean.toFixed(0)}, ${(exposure.clippedHigh * 100).toFixed(1)}% blown, ${(exposure.clippedLow * 100).toFixed(1)}% crushed)`,
    },
    {
      id: "resolution",
      label: "Resolution",
      value: edge,
      unit: "px",
      ok: resolutionOk,
      note: resolutionOk ? "sufficient" : `frame is only ${edge.toFixed(0)} px on its short edge`,
    },
    {
      id: "mouthVisibility",
      label: "Mouth visibility",
      value: mouthRatio,
      unit: "fraction of width",
      ok: mouthOk,
      note: mouthOk
        ? `${teeth} tooth keypoints accepted`
        : mouthRatio < CAPTURE_LIMITS.minMouthWidthRatio
          ? "mouth is too small in frame — move closer"
          : `only ${teeth} tooth keypoints accepted — retract the lips or smile wider`,
    },
    {
      id: "noise",
      label: "Grain (noise estimate)",
      value: noise,
      unit: "levels (0-255)",
      ok: noiseOk,
      warnOnly: true,
      note: noiseOk
        ? "little grain"
        : "the frame is grainy (dim light pushing up the sensor gain): grain blurs tooth edges and can move the outline, so add light rather than raising the phone's exposure",
    },
    {
      id: "proximity",
      label: "Framing distance",
      value: mouthRatio,
      unit: "fraction of width",
      ok: proximityOk,
      warnOnly: true,
      note: proximityOk
        ? "not taken at close range"
        : "mouth fills most of the frame — very close wide-angle shots exaggerate central teeth over the sides; step back and zoom instead",
    },
  ];

  // Warn-only signals advise but never block a frame.
  const reasons = signals.filter((s) => !s.ok && !s.warnOnly).map((s) => s.note);

  // Sub-scores are each clamped to 0..1 so one catastrophic signal cannot be
  // masked by three good ones.
  const sharpScore = clamp01(sharp / (CAPTURE_LIMITS.minLaplacianVariance * 2));
  const exposureScore = exposureOk
    ? 1
    : clamp01(1 - Math.max(exposure.clippedHigh * 10, exposure.clippedLow * 4));
  const resolutionScore = clamp01(edge / (CAPTURE_LIMITS.minEdgePx * 2));
  const mouthScore = clamp01(mouthRatio / (CAPTURE_LIMITS.minMouthWidthRatio * 2)) * 0.6 +
    clamp01(teeth / (CAPTURE_LIMITS.minTeeth * 3)) * 0.4;

  const score =
    (sharpScore * 0.35 + exposureScore * 0.25 + resolutionScore * 0.1 + mouthScore * 0.3);

  return {
    score: clamp01(score),
    signals,
    reasons,
    acceptable: sharpOk && exposureOk && resolutionOk && mouthOk,
  };
}

/**
 * Index of the best frame in a short buffer, or -1 when the buffer is empty.
 * Ties resolve to the earliest frame so the choice is deterministic.
 */
export function pickBestFrame(frames: readonly CaptureQuality[]): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i];
    if (!frame || !Number.isFinite(frame.score)) continue;
    if (frame.score > bestScore) {
      bestScore = frame.score;
      best = i;
    }
  }
  return best;
}

/** True when at least one frame in the buffer passes the gate. */
export function anyAcceptable(frames: readonly CaptureQuality[]): boolean {
  return frames.some((f) => f.acceptable);
}

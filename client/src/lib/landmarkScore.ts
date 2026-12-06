/**
 * The headline metric: one scalar per result, so versions are comparable.
 *
 * Mean landmark error against the 2 mm clinically acceptable benchmark used across
 * dental AI landmark work (65% of landmarks within 1 mm and 81% within 2 mm is the
 * published state of the art for cephalometric detection).
 *
 * The scalar has a hard precondition. Millimetres need a scale in the frame, and a
 * single uncalibrated photograph has none. The literature convention, which is what
 * this module follows, is a known-size object in the frame or a known tooth width;
 * when neither is available the score reports pixels and error as a fraction of
 * crown width and returns `meanErrorMm: null` with verdict "no_scale". It never
 * invents a scale and never prints an mm number it cannot support.
 */

import { LANDMARK_ERROR_BENCHMARK } from "./detectionPriors";

export interface LandmarkErrorPair {
  /** Landmark kind, e.g. "incisal_mid" or "zenith". */
  kind: string;
  /** FDI tooth number, or null for papillae and the midline. */
  tooth: number | null;
  /** Euclidean localisation error in source-image pixels. */
  errorPx: number;
}

export interface LandmarkScale {
  mmPerPx: number;
  /** How the scale was established. No other basis is accepted. */
  basis: "known-object" | "known-tooth-width" | "clinician-entered";
  /** Short human-readable description, e.g. "central incisor width 8.58 mm". */
  reference: string;
}

export type ScoreVerdict = "within" | "over" | "no_scale" | "empty";

export interface LandmarkScore {
  n: number;
  meanErrorPx: number | null;
  medianErrorPx: number | null;
  /** Mean error as a fraction of crown width; null when no crown width was supplied. */
  meanErrorCrownWidth: number | null;
  /** Null unless a scale is known. */
  meanErrorMm: number | null;
  /** Share of landmarks within 1 mm / 2 mm; null unless a scale is known. */
  within1mm: number | null;
  within2mm: number | null;
  benchmarkMm: number;
  verdict: ScoreVerdict;
  scaleBasis: string | null;
  /** One line for a report or a log. */
  line: string;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((a, v) => a + v, 0) / values.length;
}

export interface ScoreOptions {
  scale?: LandmarkScale | null;
  /** Width of the central incisor in source pixels, when known. */
  crownWidthPx?: number | null;
}

/**
 * Score a set of landmark errors.
 *
 * `meanErrorMm` is the one number: when it is null, the result is not calibrated and
 * the caller must report pixels and the crown-width ratio instead.
 */
export function scoreLandmarks(pairs: LandmarkErrorPair[], opts: ScoreOptions = {}): LandmarkScore {
  const errors = pairs.map((p) => p.errorPx).filter((e) => Number.isFinite(e) && e >= 0);
  const n = errors.length;
  const scale = opts.scale && opts.scale.mmPerPx > 0 ? opts.scale : null;
  const crownWidthPx = opts.crownWidthPx && opts.crownWidthPx > 0 ? opts.crownWidthPx : null;

  if (!n) {
    return {
      n: 0,
      meanErrorPx: null,
      medianErrorPx: null,
      meanErrorCrownWidth: null,
      meanErrorMm: null,
      within1mm: null,
      within2mm: null,
      benchmarkMm: LANDMARK_ERROR_BENCHMARK.meanMm,
      verdict: "empty",
      scaleBasis: scale ? `${scale.basis}: ${scale.reference}` : null,
      line: "no landmarks scored",
    };
  }

  const meanPx = mean(errors);
  const medPx = median(errors);
  const crownRatio = crownWidthPx && meanPx !== null ? meanPx / crownWidthPx : null;

  if (!scale) {
    return {
      n,
      meanErrorPx: meanPx,
      medianErrorPx: medPx,
      meanErrorCrownWidth: crownRatio,
      meanErrorMm: null,
      within1mm: null,
      within2mm: null,
      benchmarkMm: LANDMARK_ERROR_BENCHMARK.meanMm,
      verdict: "no_scale",
      scaleBasis: null,
      line:
        `n=${n} mean ${meanPx?.toFixed(1)} px` +
        (crownRatio !== null ? ` (${(crownRatio * 100).toFixed(1)}% of crown width)` : "") +
        " - uncalibrated, no mm figure",
    };
  }

  const mm = errors.map((e) => e * scale.mmPerPx);
  const meanMm = mean(mm) as number;
  const within1 = mm.filter((e) => e <= 1).length / n;
  const within2 = mm.filter((e) => e <= 2).length / n;
  const verdict: ScoreVerdict = meanMm <= LANDMARK_ERROR_BENCHMARK.meanMm ? "within" : "over";

  return {
    n,
    meanErrorPx: meanPx,
    medianErrorPx: medPx,
    meanErrorCrownWidth: crownRatio,
    meanErrorMm: meanMm,
    within1mm: within1,
    within2mm: within2,
    benchmarkMm: LANDMARK_ERROR_BENCHMARK.meanMm,
    verdict,
    scaleBasis: `${scale.basis}: ${scale.reference}`,
    line:
      `n=${n} mean ${meanMm.toFixed(2)} mm (${meanPx?.toFixed(1)} px), ` +
      `${(within1 * 100).toFixed(0)}% within 1 mm, ${(within2 * 100).toFixed(0)}% within 2 mm ` +
      `[${verdict} ${LANDMARK_ERROR_BENCHMARK.meanMm} mm bar, scale ${scale.basis}]`,
  };
}

/** Euclidean error between a truth and a prediction point, in the same pixel space. */
export function pointErrorPx(
  truth: { x: number; y: number },
  pred: { x: number; y: number },
): number {
  return Math.hypot(truth.x - pred.x, truth.y - pred.y);
}

/**
 * A scale from a known-size object in the frame, or from a known tooth width.
 * Both are literature conventions; nothing else is.
 */
export function scaleFromKnownSize(
  knownMm: number,
  knownPx: number,
  basis: LandmarkScale["basis"],
  reference: string,
): LandmarkScale | null {
  if (!(knownMm > 0) || !(knownPx > 0)) return null;
  return { mmPerPx: knownMm / knownPx, basis, reference };
}

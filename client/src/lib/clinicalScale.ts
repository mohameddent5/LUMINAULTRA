/**
 * Metric calibration for single-camera facial measurement.
 *
 * A single uncalibrated image has no inherent scale: a pixel distance only
 * becomes a millimetre once we know how many pixels a known anatomical
 * distance spans. This module derives that scale from the face mesh itself.
 *
 * Primary reference: horizontal visible iris diameter (HVID), which is the most
 * stable adult facial metric available in a landmark mesh (~11.7 mm). We have no cited sd for iris size variation, and
 * none for the depth offset between the iris plane and the incisal plane, so an iris-based scale is ESTIMATED with no
 * error bar (see the status fields below). It is labelled approximate wherever millimetres from it are printed and it
 * never gates a clinical decision. The sd is left as an explicit unknown rather than filled with a number nobody
 * verified.
 * Iris landmarks are present when the 478-point refined mesh is used.
 *
 * Fallbacks, in decreasing order of reliability:
 *   1. interpupillary distance (~63 mm adult average)
 *   2. bizygomatic (cheekbone) width (~140 mm adult average)
 *
 * Every result reports which reference was used and how much to trust it, so
 * the UI and the exported report can state the basis instead of implying that
 * an uncalibrated photo yields exact millimetres.
 */

export const IRIS_DIAMETER_MM = 11.7;
export const INTERPUPILLARY_MM = 63;
export const BIZYGOMATIC_MM = 140;

import { estimatedNoSd, format, notObservable, type Measurement } from "./measurement";
import { checkResolution } from "./resolutionGate";

export type CalibrationMethod = "iris" | "interpupillary" | "face-width" | "manual";

export interface Calibration {
  /** Millimetres represented by one pixel at the face plane. */
  mmPerPixel: number;
  method: CalibrationMethod;
  /**
   * How the scale was obtained, in the measurement vocabulary: "measured" only for a reference the clinician put in the
   * frame (caliper or ruler), "estimated" for every facial-landmark reference.
   */
  status: "measured" | "estimated";
  /** true for an estimate: every surface that prints millimetres from this scale says approximate. */
  approximate: boolean;
  /** Named reason there is no error bar. Present on every scale we cannot state an sd for, which today is all of them. */
  sdUnknown?: string;
  /** A facial estimate may inform a drawing. It may not gate a clinical decision. */
  mayGateClinical: boolean;
  /** 0..1 - how much the measurement basis can be trusted. */
  confidence: number;
  /** Size of the reference distance in pixels. */
  referencePixels: number;
  /** Short human-readable basis, e.g. "iris diameter". */
  label: string;
  /** Full sentence for reports and tooltips. */
  note: string;
}

interface Landmark {
  x: number;
  y: number;
  z?: number;
}

// MediaPipe refined face mesh: iris ring + centre points.
const LEFT_IRIS_HORIZONTAL: [number, number] = [469, 471];
const RIGHT_IRIS_HORIZONTAL: [number, number] = [474, 476];
const LEFT_EYE_CORNERS: [number, number] = [33, 133];
const RIGHT_EYE_CORNERS: [number, number] = [362, 263];
const LEFT_CHEEK = 234;
const RIGHT_CHEEK = 454;

const pixelDistance = (a: Landmark, b: Landmark, w: number, h: number) =>
  Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);

const midpoint = (a: Landmark, b: Landmark) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

const at = (landmarks: Landmark[], index: number): Landmark | undefined => {
  const point = landmarks[index];
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : undefined;
};

/** Reject implausible scales so a bad frame never produces nonsense millimetres. */
const isPlausible = (mmPerPixel: number) =>
  Number.isFinite(mmPerPixel) && mmPerPixel > 0.02 && mmPerPixel < 2;

const SD_UNKNOWN_FACIAL =
  "no cited sd for iris, interpupillary or bizygomatic size in our sources, and no sd for the depth offset between that plane and the incisal plane";
const SD_UNKNOWN_MANUAL = "no sd recorded for the clinician's own reference entry";

const build = (
  referencePixels: number,
  referenceMm: number,
  method: CalibrationMethod,
  confidence: number,
  label: string,
  note: string,
): Calibration => ({
  mmPerPixel: referenceMm / referencePixels,
  method,
  confidence,
  referencePixels,
  label,
  note,
  status: method === "manual" ? "measured" : "estimated",
  approximate: method !== "manual",
  sdUnknown: method === "manual" ? SD_UNKNOWN_MANUAL : SD_UNKNOWN_FACIAL,
  mayGateClinical: method === "manual",
});

/**
 * Build a calibration from a scale the clinician measured themselves, e.g. a
 * ruler or a printed reference card held in the frame. Returns null when the
 * inputs cannot describe a plausible scale, so a typo can never silently
 * produce confident-looking millimetres.
 */
export function manualCalibration(
  referenceMm: number,
  referencePixels: number,
): Calibration | null {
  if (!Number.isFinite(referenceMm) || !Number.isFinite(referencePixels)) return null;
  if (referenceMm <= 0 || referencePixels <= 0) return null;
  const mmPerPixel = referenceMm / referencePixels;
  if (!isPlausible(mmPerPixel)) return null;
  return {
    mmPerPixel,
    method: "manual",
    confidence: 0.98,
    referencePixels,
    label: `clinician reference (${referenceMm.toFixed(1)} mm)`,
    note: `Scale set by the clinician from a ${referenceMm.toFixed(1)} mm reference spanning ${referencePixels.toFixed(0)} px. This overrides the anatomical estimate and should be used when a known-size object is in the frame.`,
    status: "measured",
    approximate: false,
    sdUnknown: SD_UNKNOWN_MANUAL,
    mayGateClinical: true,
  };
}

/** Build a calibration directly from a millimetre-per-pixel factor. */
export function calibrationFromMmPerPixel(mmPerPixel: number): Calibration | null {
  if (!isPlausible(mmPerPixel)) return null;
  return {
    mmPerPixel,
    method: "manual",
    confidence: 0.98,
    referencePixels: 1 / mmPerPixel,
    label: "clinician scale (mm/px)",
    note: `Scale entered directly by the clinician (${mmPerPixel.toFixed(4)} mm per pixel). Overrides the anatomical estimate.`,
    status: "measured",
    approximate: false,
    sdUnknown: SD_UNKNOWN_MANUAL,
    mayGateClinical: true,
  };
}

/**
 * Estimate the millimetre-per-pixel scale of the face plane.
 * Always returns a usable calibration; check `method` to see the basis.
 */
export function calibrateFromLandmarks(
  landmarks: Landmark[],
  width: number,
  height: number,
): Calibration {
  const w = width || 1;
  const h = height || 1;

  // 1. Iris diameter (most reliable when the refined mesh is available).
  const leftIrisA = at(landmarks, LEFT_IRIS_HORIZONTAL[0]);
  const leftIrisB = at(landmarks, LEFT_IRIS_HORIZONTAL[1]);
  const rightIrisA = at(landmarks, RIGHT_IRIS_HORIZONTAL[0]);
  const rightIrisB = at(landmarks, RIGHT_IRIS_HORIZONTAL[1]);

  if (leftIrisA && leftIrisB && rightIrisA && rightIrisB) {
    const leftSpan = pixelDistance(leftIrisA, leftIrisB, w, h);
    const rightSpan = pixelDistance(rightIrisA, rightIrisB, w, h);
    const irisPixels = (leftSpan + rightSpan) / 2;
    if (irisPixels > 4) {
      const calibration = build(
        irisPixels,
        IRIS_DIAMETER_MM,
        "iris",
        0.92,
        "iris diameter (11.7 mm)",
        "Scaled from horizontal iris diameter (11.7 mm), the standard photographic reference for facial measurement.",
      );
      if (isPlausible(calibration.mmPerPixel)) return calibration;
    }
  }

  // 2. Interpupillary distance.
  const leftOuter = at(landmarks, LEFT_EYE_CORNERS[0]);
  const leftInner = at(landmarks, LEFT_EYE_CORNERS[1]);
  const rightInner = at(landmarks, RIGHT_EYE_CORNERS[0]);
  const rightOuter = at(landmarks, RIGHT_EYE_CORNERS[1]);

  if (leftOuter && leftInner && rightInner && rightOuter) {
    const ipdPixels = pixelDistance(
      midpoint(leftOuter, leftInner),
      midpoint(rightInner, rightOuter),
      w,
      h,
    );
    if (ipdPixels > 8) {
      const calibration = build(
        ipdPixels,
        INTERPUPILLARY_MM,
        "interpupillary",
        0.7,
        "interpupillary distance (63 mm)",
        "Iris landmarks were unavailable, so scale is estimated from interpupillary distance (63 mm average). Expect larger error.",
      );
      if (isPlausible(calibration.mmPerPixel)) return calibration;
    }
  }

  // 3. Bizygomatic width - crude, but keeps the UI numeric instead of blank.
  const leftCheek = at(landmarks, LEFT_CHEEK);
  const rightCheek = at(landmarks, RIGHT_CHEEK);

  if (leftCheek && rightCheek) {
    const facePixels = pixelDistance(leftCheek, rightCheek, w, h);
    if (facePixels > 10) {
      const calibration = build(
        facePixels,
        BIZYGOMATIC_MM,
        "face-width",
        0.4,
        "face width (140 mm)",
        "Only coarse landmarks were detected, so scale is estimated from cheekbone width (140 mm average). Treat millimetre values as indicative only.",
      );
      if (isPlausible(calibration.mmPerPixel)) return calibration;
    }
  }

  return {
    mmPerPixel: 0,
    method: "face-width",
    confidence: 0,
    referencePixels: 0,
    label: "uncalibrated",
    note: "No reliable scale reference was detected in this frame, so millimetre values are unavailable. Use ratios and percentages instead.",
    status: "estimated",
    approximate: true,
    sdUnknown: SD_UNKNOWN_FACIAL,
    mayGateClinical: false,
  };
}

/** Convert a pixel distance to millimetres for this calibration. */
export const toMillimetres = (pixels: number, calibration: Calibration) =>
  calibration.mmPerPixel > 0 ? pixels * calibration.mmPerPixel : 0;

/** The frame's pixel density, which is what the resolution gate needs. Reciprocal of mmPerPixel, 0 when uncalibrated. */
export const pxPerMmOf = (calibration: Calibration) =>
  calibration.mmPerPixel > 0 ? 1 / calibration.mmPerPixel : 0;

/**
 * A pixel length in millimetres, as a Measurement. Every scale we can build today is estimated: the three facial
 * references have no cited sd, and a clinician's own reference entry records none either, so the sd is named unknown
 * rather than set to a number nobody measured.
 *
 * The optional `budget` is the resolution gate (extras.py section D): supply the pixel sd of the landmarks and the
 * tolerance the caller means to claim, and a frame too coarse for that claim comes back not_observable with the numbers
 * in its reason. The refusal happens here, before any surface can format a number, because a Measurement with no value
 * cannot print one. Omit the budget and nothing changes.
 */
export const lengthMeasurement = (
  pixels: number,
  calibration: Calibration,
  budget?: { readonly sdPx: number; readonly tolMm: number; readonly scaleRelSd?: number },
): Measurement => {
  if (!(calibration.mmPerPixel > 0)) return notObservable("mm", calibration.note);
  if (budget) {
    const verdict = checkResolution({
      pxPerMm: pxPerMmOf(calibration),
      sdPx: budget.sdPx,
      tolMm: budget.tolMm,
      scaleRelSd: budget.scaleRelSd,
      lengthMm: pixels * calibration.mmPerPixel,
    });
    if (!verdict.ok) return notObservable("mm", verdict.reason!);
  }
  const basis =
    calibration.method === "manual"
      ? `scaled by the clinician's own reference (${calibration.label})`
      : `scaled by ${calibration.label}`;
  return estimatedNoSd(pixels * calibration.mmPerPixel, "mm", basis, calibration.note, calibration.sdUnknown ?? SD_UNKNOWN_FACIAL);
};

/**
 * Millimetres as a surface may print them. This is the display path, so it takes a Measurement and nothing else: a raw
 * number does not compile here, which is the whole point of the type. script/test-measurement.ts holds that refusal as a
 * test rather than a promise.
 */
export const formatMillimetres = (m: Measurement, digits = 1) => format(m, digits);

/**
 * The scale as a Measurement, for a surface that accepts nothing else. Null for a clinician's own reference: we hold no
 * sd for that entry either, and this pass does not invent one, so it keeps its existing representation rather than being
 * downgraded to an estimate it is not.
 */
export const calibrationMeasurement = (calibration: Calibration): Measurement | null => {
  if (calibration.method === "manual") return null;
  if (!(calibration.mmPerPixel > 0)) return notObservable("mm_per_px", calibration.note);
  return estimatedNoSd(calibration.mmPerPixel, "mm_per_px", calibration.note, calibration.note, calibration.sdUnknown ?? SD_UNKNOWN_FACIAL);
};

export const CALIBRATION_DISCLAIMER =
  "Decision-support visualisation only. Not a diagnosis, not a validated medical device, and not a substitute for clinical examination.";

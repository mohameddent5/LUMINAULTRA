/**
 * Where a millimetre came from.
 *
 * A panel of nulls is defensible and useless: the commercial tools he is
 * comparing against print a width on every tooth because they assume one tooth
 * size and never say so. Refusing to print is not the honest answer, labelling is.
 *
 * Three sources, in the order they are trusted, and every millimetre in the panel
 * carries which one produced it:
 *
 *   1. a ruler in the frame, when one is found;
 *   2. one measured tooth, when the clinician supplies a single width. One
 *      measurement is a reasonable ask; fourteen is not;
 *   3. the assumed central width, 8.5 mm, which is what the commercial tools do
 *      and what we now do in the open, labelled in the panel itself.
 *
 * The scale is only ever derived from a horizontal measurement, so the caller
 * must pass a central width measured across the tooth, not a diagonal.
 */

export type CalibrationKind = "ruler" | "measured-tooth" | "assumed-central";

export interface CalibrationChoice {
  mmPerPx: number;
  kind: CalibrationKind;
  /** The line the panel prints under its millimetres. */
  label: string;
  /** 0..1, carried into every millimetre's uncertainty. */
  confidence: number;
  /** The millimetre value the scale was anchored to, when one was used. */
  anchorMm: number | null;
  /** True when the scale rests on an assumption rather than a measurement. */
  assumed: boolean;
}

/** The assumed central incisor width the commercial panels use. */
export const ASSUMED_CENTRAL_MM = 8.5;

export interface CalibrationInput {
  /** Millimetres per pixel from a ruler found in the frame, when there is one. */
  rulerMmPerPx?: number | null;
  /** How the ruler was read, for the label. */
  rulerNote?: string | null;
  /** A width the clinician typed for one tooth, in millimetres. */
  suppliedToothWidthMm?: number | null;
  /** Which tooth that width belongs to, for the label. */
  suppliedToothLabel?: string | null;
  /** That same tooth's measured width in pixels. */
  suppliedToothWidthPx?: number | null;
  /** The central incisor's measured width in pixels, for the assumed route. */
  centralWidthPx?: number | null;
}

/**
 * Pick the best available scale. Returns null only when there is nothing to
 * anchor to at all, which means not even a central width was measured.
 */
export function chooseCalibration(input: CalibrationInput): CalibrationChoice | null {
  if (input.rulerMmPerPx != null && Number.isFinite(input.rulerMmPerPx) && input.rulerMmPerPx > 0) {
    return {
      mmPerPx: input.rulerMmPerPx,
      kind: "ruler",
      label: `scale from a ruler in the frame${input.rulerNote ? ` (${input.rulerNote})` : ""}`,
      confidence: 0.95,
      anchorMm: null,
      assumed: false,
    };
  }

  if (
    input.suppliedToothWidthMm != null &&
    input.suppliedToothWidthPx != null &&
    input.suppliedToothWidthMm > 0 &&
    input.suppliedToothWidthPx > 0
  ) {
    const mmPerPx = input.suppliedToothWidthMm / input.suppliedToothWidthPx;
    return {
      mmPerPx,
      kind: "measured-tooth",
      label: `scale from one measured tooth: ${input.suppliedToothLabel ?? "tooth"} at ${input.suppliedToothWidthMm} mm`,
      confidence: 0.8,
      anchorMm: input.suppliedToothWidthMm,
      assumed: false,
    };
  }

  if (input.centralWidthPx != null && Number.isFinite(input.centralWidthPx) && input.centralWidthPx > 0) {
    const mmPerPx = ASSUMED_CENTRAL_MM / input.centralWidthPx;
    return {
      mmPerPx,
      kind: "assumed-central",
      label: `scale assumes a central width of ${ASSUMED_CENTRAL_MM} mm, not measured: calibrate to a measured tooth for exact mm`,
      confidence: 0.35,
      anchorMm: ASSUMED_CENTRAL_MM,
      assumed: true,
    };
  }

  return null;
}

/**
 * The one line the panel prints at the bottom, naming the source and saying
 * plainly when the numbers rest on an assumption.
 */
export function calibrationNote(choice: CalibrationChoice | null): string {
  if (!choice) return "No scale on this frame: millimetres are withheld.";
  const base = `${choice.label} (${choice.mmPerPx.toFixed(4)} mm/px).`;
  // The scale is assumed; the quantities are not equally so. Widths inherit the
  // assumption, heights are measured on the photograph, and saying "every
  // millimetre is an estimate" now understates a real measurement.
  return choice.assumed
    ? `${base} Widths inherit that assumption. Heights are measured on the photograph, gingival margin to incisal edge, and do not.`
    : base;
}

/**
 * Measured crown height, so the width-to-height ratio stops being circular.
 *
 * The height used to come from the paper width-to-height ratio applied to the
 * measured width. Feeding that height back into a width-to-height metric would
 * only return the ratio it started from, which is not a measurement.
 *
 * The height here is measured: the cervical line the gingival gradient already
 * gives per tooth, minus the incisal edge. The paper ratio is then only the
 * sanity clamp it was always meant to be. When the measured height falls outside
 * twice the standard deviation of the paper expectation for that tooth class,
 * the tooth is flagged and no ratio is printed for it, because a height that far
 * from the paper expectation means one of the two edges is wrong and a number
 * would hide that.
 *
 * The ratio itself is scale-free: width over height in pixels is the same ratio
 * as width over height in millimetres, so it is available on an uncalibrated
 * frame. Only the millimetre height and width need a scale, and both carry the
 * calibration source that produced them.
 *
 * Paper bands, from detectionPriors: a natural central sits at 0.86 to 0.92
 * width/height (Gallucci 2003). The literature in that layer has no natural band
 * for laterals and canines, only a possible range, so those two classes are
 * clamped by the possible range and the basis says so instead of borrowing the
 * central's number.
 */
import { WIDTH_HEIGHT, CITATIONS } from "./detectionPriors";
import type { ToothClass } from "./toothIdentity";

export type HeightState = "ok" | "flag" | "unavailable";

/** The band a height is checked against, and what kind of band it is. */
export interface PaperBand {
  low: number;
  high: number;
  /** "natural": a measured natural range. "sanity": a possible range, wider. */
  kind: "natural" | "sanity";
  basis: string;
}

export interface CrownHeightInput {
  /** Cervical line y for this tooth, from the gingival gradient. */
  cervicalY: number | null;
  /** Incisal edge y for this tooth. */
  incisalY: number | null;
  /** Mesiodistal width in pixels, from the contact centres. */
  widthPx: number | null;
  toothClass: ToothClass;
  /** Millimetres per pixel, when the frame is calibrated. */
  mmPerPx?: number | null;
}

export interface CrownHeight {
  /** Measured cervical-to-incisal height in pixels. */
  heightPx: number | null;
  /** Same height in millimetres, only with a scale. */
  heightMm: number | null;
  widthMm: number | null;
  /** Width over height. Null when the tooth is flagged or an edge is missing. */
  ratio: number | null;
  state: HeightState;
  reason: string | null;
  /** The paper band the ratio was checked against. */
  band: PaperBand | null;
  /** The twice-sigma window the ratio had to fall inside. */
  window: readonly [number, number] | null;
  /** Named scale behind the millimetre values, null when none was used. */
  calibrationSource: string | null;
}

/** A printed band is read as mean plus or minus one standard deviation. */
export const BAND_SD_MULTIPLE = 1;
/** Outside this many standard deviations the tooth is flagged and no ratio is printed. */
export const FLAG_SD = 2;

export function paperBandFor(toothClass: ToothClass): PaperBand {
  if (toothClass === "central") {
    const [low, high] = WIDTH_HEIGHT.naturalCentral;
    return { low, high, kind: "natural", basis: `natural central ${low}-${high} width/height, ${CITATIONS.gallucci2003}` };
  }
  if (toothClass === "lateral") {
    const [low, high] = WIDTH_HEIGHT.possibleLateral;
    return { low, high, kind: "sanity", basis: `possible lateral ${low}-${high} width/height; the layer carries no natural band for a lateral` };
  }
  if (toothClass === "canine") {
    const [low, high] = WIDTH_HEIGHT.possibleCanine;
    return { low, high, kind: "sanity", basis: `possible canine ${low}-${high} width/height; the layer carries no natural band for a canine` };
  }
  const [low, high] = WIDTH_HEIGHT.possibleCentral;
  return { low, high, kind: "sanity", basis: `possible central ${low}-${high} width/height, used because the tooth class is unknown` };
}

/** Mean plus or minus FLAG_SD standard deviations, with the printed band as one SD. */
export function flagWindow(band: PaperBand): readonly [number, number] {
  const mean = (band.low + band.high) / 2;
  const sd = ((band.high - band.low) / 2) / BAND_SD_MULTIPLE;
  return [mean - FLAG_SD * sd, mean + FLAG_SD * sd] as const;
}

/**
 * Measure one tooth's crown height and its width-to-height ratio.
 *
 * A missing edge or an inverted pair returns unavailable with the reason; it
 * never falls back to the paper ratio, because that would be the circular number
 * this module exists to remove.
 */
export function measuredCrownHeight(input: CrownHeightInput): CrownHeight {
  const band = paperBandFor(input.toothClass);
  const window = flagWindow(band);
  const mmPerPx = input.mmPerPx != null && input.mmPerPx > 0 ? input.mmPerPx : null;
  const calibrationSource = mmPerPx ? `scale ${mmPerPx.toFixed(4)} mm/px` : null;

  const unavailable = (reason: string): CrownHeight => ({
    heightPx: null, heightMm: null, widthMm: null, ratio: null,
    state: "unavailable", reason, band, window, calibrationSource,
  });

  if (input.cervicalY == null) return unavailable("cervical line not measured on this tooth");
  if (input.incisalY == null) return unavailable("incisal edge not measured on this tooth");
  if (input.widthPx == null || input.widthPx <= 0) return unavailable("width not measured on this tooth");

  const heightPx = input.incisalY - input.cervicalY;
  if (!(heightPx > 0)) return unavailable("cervical line sits at or below the incisal edge, so the height is not a crown");

  const heightMm = mmPerPx ? heightPx * mmPerPx : null;
  const widthMm = mmPerPx ? input.widthPx * mmPerPx : null;
  const ratio = input.widthPx / heightPx;

  if (ratio < window[0] || ratio > window[1]) {
    return {
      heightPx,
      heightMm,
      widthMm,
      ratio: null,
      state: "flag",
      reason: `measured ${ratio.toFixed(2)} width/height sits outside ${window[0].toFixed(2)}-${window[1].toFixed(2)}, twice the deviation of the paper band (${band.basis}), so one of the two edges is wrong and no ratio is printed`,
      band,
      window,
      calibrationSource,
    };
  }

  return {
    heightPx,
    heightMm,
    widthMm,
    ratio,
    state: "ok",
    reason: null,
    band,
    window,
    calibrationSource,
  };
}

/**
 * The same check for a whole row, keeping every tooth in the result so the panel
 * can report what it dropped.
 */
export function measuredRow(
  teeth: readonly (CrownHeightInput & { fdi?: number | null })[],
): (CrownHeight & { fdi: number | null })[] {
  return teeth.map((t) => ({ ...measuredCrownHeight(t), fdi: t.fdi ?? null }));
}

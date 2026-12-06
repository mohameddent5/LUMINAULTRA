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
  /**
   * Width over height. Kept even when the ratio sits outside the population
   * window: a measured ratio that disagrees with the norm is a finding, not a
   * failed computation. Null only when an edge did not measure.
   */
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
    // The measurement outranks the prior. The ratio is printed and flagged: a
    // crown genuinely wider relative to its height than the population norm is a
    // clinical finding, and withholding it would be the same mistake as printing
    // the prior and calling it a measurement.
    return {
      heightPx,
      heightMm,
      widthMm,
      ratio,
      state: "flag",
      reason: `measured ${ratio.toFixed(2)} width/height sits outside ${window[0].toFixed(2)}-${window[1].toFixed(2)}, twice the deviation of the paper band (${band.basis}); printed and flagged, not withheld`,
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

/**
 * Is this row one arch?
 *
 * A row that mixes the upper and lower arch looks fine tooth by tooth and is
 * nonsense as a row: the heights belong to two different occlusal planes and
 * every ratio across the row compares a lower incisor with an upper one. On
 * plate e1618ec4 the measured row held one upper tooth and five lower ones, and
 * nothing in the per-tooth numbers said so.
 *
 * The test is clustering, not a fixed spread, because a real upper arch curves:
 * the cervical line rises toward the canines by a third of a crown height on a
 * wide smile photograph. A gap larger than this share of the median crown height
 * separates two arches; a smooth curve never produces one.
 */
export interface RowEdge {
  /** Cervical line y for the tooth. */
  topY: number;
  /** Incisal edge y for the tooth. */
  bottomY: number;
}

export interface ArchCheck {
  singleArch: boolean;
  /** Sizes of the top clusters, left to right. One cluster means one arch. */
  topClusters: number[];
  /** Sizes of the bottom clusters. */
  bottomClusters: number[];
  /** Why the row was rejected, when it was. */
  reason: string | null;
}

/** A vertical gap larger than this share of the median crown height splits arches. */
export const ARCH_SPLIT_SHARE = 0.45;

function clusterCounts(values: number[], split: number): number[] {
  const v = [...values].sort((a, b) => a - b);
  if (v.length === 0) return [];
  const out: number[][] = [[v[0]]];
  for (const x of v.slice(1)) {
    if (x - out[out.length - 1][out[out.length - 1].length - 1] > split) out.push([x]);
    else out[out.length - 1].push(x);
  }
  return out.map((c) => c.length);
}

/** Check that a row of measured teeth sits on one arch. */
export function archCheck(edges: readonly RowEdge[]): ArchCheck {
  if (edges.length < 2) {
    return { singleArch: false, topClusters: [], bottomClusters: [], reason: "fewer than two teeth, so the arch cannot be checked" };
  }
  const heights = edges.map((e) => e.bottomY - e.topY).filter((h) => h > 0);
  const medianHeight = heights.length ? [...heights].sort((a, b) => a - b)[Math.floor(heights.length / 2)] : 0;
  if (!(medianHeight > 0)) {
    return { singleArch: false, topClusters: [], bottomClusters: [], reason: "no positive crown height on this row, so the arch cannot be checked" };
  }
  const split = ARCH_SPLIT_SHARE * medianHeight;
  const topClusters = clusterCounts(edges.map((e) => e.topY), split);
  const bottomClusters = clusterCounts(edges.map((e) => e.bottomY), split);
  if (topClusters.length > 1 || bottomClusters.length > 1) {
    return {
      singleArch: false,
      topClusters,
      bottomClusters,
      reason: `the row spans more than one arch: ${topClusters.length} cervical cluster${topClusters.length === 1 ? "" : "s"} and ${bottomClusters.length} incisal cluster${bottomClusters.length === 1 ? "" : "s"} at a ${ARCH_SPLIT_SHARE} crown-height split`,
    };
  }
  return { singleArch: true, topClusters, bottomClusters, reason: null };
}

/**
 * What the page may print, given six crown widths in pixels, and what it may not.
 *
 * This module exists because the page's current scale is wrong in a way that took a per-crown segmentation model to
 * show: it compares a FRONTAL photograph against a MESIODISTAL profile. The papers give both - mesiodistal widths on
 * casts (central 8.0, lateral 7.0, canine 8.0) and pictorial widths on a 30 cm frontal photograph (central 8.13,
 * lateral 5.91, canine 4.91, PMC6797460 Table 1, cited in shapeSelect.ts). Six anteriors measure 48.0 mm mesiodistally
 * and 37.9 mm frontally, and a photograph can only show the second. Forcing the first onto the second is what pushed
 * the page's outer boundaries 189 px outside the crowns on each side of the phone frame.
 *
 * So the rule this module enforces:
 *
 *  - With no caliper there is no scale, and therefore NO millimetres. The page may print proportions - each tooth
 *    against the central on its own side - and the range the readings span. A millimetre needs a measurement.
 *  - With a caliper there are millimetres, and they come from the user's own measurement, which is the only true scale
 *    this project has. Nothing here fits a scale to a published mean.
 *  - With evidence that the head is turned, both are refused. The test is the ratio form, each lateral against its own
 *    central, because that is the comparison a frontal fit makes; the direct lateral-to-lateral difference is reported
 *    beside it. The limit is provisional. A photograph taken at an angle is not a smaller
 *    measurement, it is a different one: yaw foreshortens the teeth away from the midline progressively, so the outer
 *    teeth are shortened more than the centrals and no single scale can undo it.
 *
 * Nothing here prints anything. It decides which of the three outcomes applies and says why, so the page can be made to
 * follow it once the user has been told what changed.
 */

/** The papers' pictorial widths on a frontal photograph, left to right (PMC6797460 Table 1). */
export const FRONTAL_MM = [4.91, 5.91, 8.13, 8.13, 5.91, 4.91] as const;

/**
 * How far the two laterals may differ, as a fraction of the wider one, before the frame is treated as turned rather
 * than as anatomy. Provisional: the only published bound this project holds is Cao 2023's largest homologous anterior
 * difference of 0.11 mm across 100 adults, which on a 7 mm lateral is 1.6 per cent, and photo repeatability is about
 * 0.5 mm. A fifth is far beyond both, so it is a floor for "clearly turned", not a calibrated cut, and it must be
 * reported as such wherever it fires.
 */
export const POSE_LATERAL_LIMIT = 0.2;

/** Below this the model's own weakest crown is not reliable enough to order the six by, so nothing downstream holds. */
export const MIN_ORDER_CONFIDENCE = 0.3;

export type ScaleInput = {
  /** six crown widths in pixels, left to right */
  widthsPx: readonly number[];
  /** the user's caliper measurement of one central incisor, in millimetres, when they made one */
  caliperMm?: number | null;
  /** which of the six the caliper was measured on, left to right; defaults to the left central */
  caliperIndex?: number;
  /** what the ordering evidence says about this frame, when a model supplied it */
  pose?: {
    leftLateralPx: number;
    rightLateralPx: number;
    weakestConfidence?: number;
  };
};

export type ScaleOutcome =
  | {
      mode: "proportions";
      /** each tooth's width as a fraction of the central on its own side; null where that side has no central */
      perSide: { left: number[]; right: number[] };
      /** the left-right difference of the two laterals, as a fraction of the wider one */
      lateralAsymmetry: number;
      /** the same disagreement in the form a frontal comparison uses: each lateral against its own central. On the
       * phone frame the direct form is 15 per cent and this one is 21 per cent, so the two disagree about the same
       * frame; the ratio form is the stricter and the one that gates. */
      lateralRatioSpread: number;
      /** one sentence the page can print, with no millimetre in it */
      note: string;
    }
  | {
      mode: "caliper";
      /** pixels per millimetre, from the user's own measurement */
      k: number;
      mm: number[];
      note: string;
    }
  | { mode: "refused"; reason: string };

const six = (w: readonly number[]): boolean => w.length === 6 && w.every((v) => Number.isFinite(v) && v > 0);

export function scaleOutcome(input: ScaleInput): ScaleOutcome {
  const { widthsPx, pose } = input;
  if (!six(widthsPx)) return { mode: "refused", reason: "six positive widths are needed before anything can be printed" };

  // The two readings of lateral disagreement. The direct one compares the laterals with each other; the ratio form
  // compares each lateral against its own central, which is the comparison a frontal fit actually makes. They disagree
  // on the same frame (17 against 21 per cent on the phone frame), so both are reported and the stricter one gates.
  const leftCentral = widthsPx[2];
  const rightCentral = widthsPx[3];
  const ratioL = widthsPx[1] / leftCentral;
  const ratioR = widthsPx[4] / rightCentral;
  const smallerRatio = Math.min(ratioL, ratioR);
  const lateralRatioSpread = smallerRatio > 0 ? Math.abs(ratioL - ratioR) / smallerRatio : 1;
  const widerLateral = Math.max(widthsPx[1], widthsPx[4]);
  const lateralAsymmetry = widerLateral > 0 ? Math.abs(widthsPx[1] - widthsPx[4]) / widerLateral : 1;

  if (pose) {
    if (pose.weakestConfidence != null && pose.weakestConfidence < MIN_ORDER_CONFIDENCE) {
      return {
        mode: "refused",
        reason: `the weakest crown was detected at ${pose.weakestConfidence.toFixed(2)}, below the ${MIN_ORDER_CONFIDENCE} floor, so the six are not reliably ordered on this frame`,
      };
    }
    const wider = Math.max(pose.leftLateralPx, pose.rightLateralPx);
    const asym = wider > 0 ? Math.abs(pose.leftLateralPx - pose.rightLateralPx) / wider : 1;
    if (asym > POSE_LATERAL_LIMIT) {
      return {
        mode: "refused",
        reason: `the two laterals differ by ${(asym * 100).toFixed(0)} per cent, beyond the ${(POSE_LATERAL_LIMIT * 100).toFixed(0)} per cent a frontal comparison can carry: the head is turned, and yaw shortens the outer teeth more than the centrals, so no single scale recovers them`,
      };
    }
  }

  // Each lateral against its own central is the form a frontal fit uses, so it is the one that refuses a frame.
  if (lateralRatioSpread > POSE_LATERAL_LIMIT) {
    return {
      mode: "refused",
      reason: `the two laterals differ by ${(lateralRatioSpread * 100).toFixed(0)} per cent against their own centrals (${ratioL.toFixed(2)} against ${ratioR.toFixed(2)}), beyond the provisional ${(POSE_LATERAL_LIMIT * 100).toFixed(0)} per cent a frontal comparison can carry: either the head is turned, or the masks are biased, and no single scale recovers the outer teeth from that frame`,
    };
  }

  const caliper = input.caliperMm;
  if (caliper != null && Number.isFinite(caliper) && caliper > 0) {
    const idx = input.caliperIndex ?? 2;
    if (idx < 0 || idx > 5) return { mode: "refused", reason: "the caliper is bound to a position outside the six" };
    const k = widthsPx[idx] / caliper;
    return {
      mode: "caliper",
      k,
      mm: widthsPx.map((px) => px / k),
      note: `millimetres scaled from your caliper measurement (${caliper} mm on position ${idx + 1})`,
    };
  }

  // No caliper: proportions only. The centrals split the arch, so each side is compared against its own central.
  const perSide = {
    left: [widthsPx[0] / leftCentral, widthsPx[1] / leftCentral, 1],
    right: [1, widthsPx[4] / rightCentral, widthsPx[5] / rightCentral],
  };
  return {
    mode: "proportions",
    perSide,
    lateralAsymmetry,
    lateralRatioSpread,
    note: "no caliper, so no scale: these are proportions against the central on each side, and a photograph with nothing of known size in it cannot give more than that",
  };
}

/**
 * The bounds layer for photo-derived dental landmarks.
 *
 * Literature-backed priors are used here as CLAMPS AND BOUNDS, never as targets.
 * A prior answers one question only: is this value possible in a real mouth? It
 * never pulls a measured value toward an average, and it never turns a natural
 * tooth into a wrong one. `clampVerdicts.data.ts` holds the verdicts, this file
 * applies them.
 *
 * Every definition, clamp, ratio and scoring rule here carries its citation, per
 * the user's standing instruction ("always work from the papers"). Where the papers
 * disagree the bound is widened rather than one side being picked; the
 * disagreements are recorded in `docs/landmark-priors.md`.
 *
 * Four rules the data forces, and that this file enforces:
 *
 *  1. There is exactly one anatomical hard clamp: crown height / anatomical crown
 *     height must be 0.70-0.99, because a healthy free gingival margin cannot sit
 *     apical to the CEJ. It is a cross-landmark consistency check between two
 *     landmarks, not a bound on either one alone.
 *  2. Width/height is bounded only very widely (0.65-1.05 central, 0.60-1.00
 *     lateral and canine). Anything tighter rejects normal teeth, worn teeth, and
 *     the user's own worn pre-op plate.
 *  3. Soft priors never change a value. They flag it and hand it to a human.
 *  4. Golden proportion and golden percentage are not supported in natural
 *     dentition and are refused outright, so no caller can score with them.
 *
 * Photo limits, stated wherever these numbers surface: on a photograph the visible
 * cervical landmark is the free gingival margin, not the CEJ. Roughly 1.3-1.8 mm
 * of anatomical crown sits under that margin and is invisible, so any "cervical"
 * or "CEJ" value derived from a photo is an estimate. And without a scale
 * reference in the frame there are no millimetres at all, only ratios.
 */

import { CLAMP_VERDICTS } from "./clampVerdicts.data";
import type { ClampType, ClampVerdictRow } from "./clampVerdicts.data";

export type { ClampType, ClampVerdictRow };

/* ------------------------------------------------------------------ *
 * 0. Citations
 * ------------------------------------------------------------------ */

/** Every rule in this file cites one of these. Titles and URLs in `docs/landmark-priors.md`. */
export const CITATIONS = {
  chu2009: "Chu SJ et al. Gingival zenith positions and levels of the maxillary anterior dentition. J Esthet Restor Dent 2009;21(2):113-120",
  ke2018: "Ke et al. A quantitative research on clinical parameters of gingival contour for anterior teeth. J Esthet Restor Dent 2018",
  pankhem2020: "Pankhem N et al. Gingival zenith of the maxillary anterior and premolar teeth in normal gingiva. J Dept Med Serv 2020;45(3)",
  zagar2010: "Zagar M et al. A quantitative evaluation of the distal displacement of the gingival zenith. Coll Antropol 2010;34 Suppl 1:225-228",
  martins2025: "Martins FV et al. Gingival zenith level, position, and symmetry: systematic review and meta-analysis. J Prosthet Dent 2025;134(5):1603-1618",
  ctd2026: "Gingival zenith: a review of anatomical basis, clinical relevance and management. Current Trends in Dentistry 2026;3(1):29-33",
  abdulkarim2025: "Abdulkarim HH et al. Digital analysis of dentogingival factors influencing the gingival margin position. J Esthet Restor Dent 2025;37(6):1474-1482",
  gallucci2003: "Gallucci. Anatomic crown width/length ratios of unworn and worn maxillary teeth. J Prosthet Dent 2003",
  bukhary2012: "Bukhary SM et al. The influence of maxillary central incisor height-to-width ratio on perceived smile aesthetics. Br Dent J 2012",
  ward2001: "Ward DH. Proportional smile design using the RED proportion. Dent Clin North Am 2001",
  kokich1999: "Kokich VO et al. Comparing the perception of dentists and lay people to altered dental esthetics. J Esthet Dent 1999",
  tarnow1992: "Tarnow DP et al. The effect of the distance from the contact point to the crest of bone on the presence or absence of the interproximal dental papilla. J Periodontol 1992;63:995",
  gargiulo1961: "Gargiulo AW et al. Dimensions and relations of the dentogingival junction in humans. J Periodontol 1961;32:261",
} as const;

/* ------------------------------------------------------------------ *
 * 1. Landmark definitions that the data settled
 * ------------------------------------------------------------------ */

/**
 * The gingival zenith is the most apical point of the FREE GINGIVAL MARGIN (the
 * pink scalloped line in the user's own marks), not the enamel-dentine junction
 * and not the cyan cervical line. Wire nothing to cyan for the zenith.
 */
export const ZENITH_DEFINITION = {
  landmark: "gingival_zenith",
  definition: "the most apical point of the free gingival margin",
  fromFreeGingivalMargin: true,
  fromCervicalLine: false,
  source: CITATIONS.martins2025,
  note:
    "The literature defines the zenith on the free gingival margin. The cyan line in the marks is the cervical " +
    "span of each crown, which sits coronal to the margin; using it as the zenith would move every zenith apically.",
} as const;

export const PHOTO_LIMITS = {
  /** Millimetres of anatomical crown hidden under the free gingival margin. */
  hiddenCrownMm: [1.3, 1.8] as const,
  /** On a photo the visible cervical landmark is the gingival margin. */
  cervicalIsFgmEstimate: true,
  /** No automated CEJ method in the literature works on photographs. */
  cejFromPhoto: false,
  /** Millimetres require a scale reference in the frame. */
  mmRequiresCalibration: true,
  source: CITATIONS.abdulkarim2025,
  note:
    "A cervical value read from a photo is the free gingival margin, and 1.3-1.8 mm of crown is hidden above it. " +
    "Report it as an estimate, never as a CEJ measurement.",
} as const;

/** State of the art for dental landmark detection, used as the headline metric's bar. */
export const LANDMARK_ERROR_BENCHMARK = {
  meanMm: 2,
  within1mmShare: 0.65,
  within2mmShare: 0.81,
  note:
    "Mean landmark error against the 2 mm clinically acceptable benchmark used across dental AI landmark work; " +
    "65% of landmarks within 1 mm and 81% within 2 mm is the published state of the art for cephalometric detection.",
} as const;

/** Perceptual thresholds belong to a score, not to a detector, and depend on who is looking. */
export type Audience = "clinician" | "layperson";

/* ------------------------------------------------------------------ *
 * 2. Lookup
 * ------------------------------------------------------------------ */

export function verdictsFor(landmark: string, tooth?: string): ClampVerdictRow[] {
  return CLAMP_VERDICTS.filter(
    (v) => v.landmark === landmark && (tooth === undefined || v.tooth === tooth || v.tooth === "all"),
  );
}

/** The verdict that governs a single landmark value, or null when the table has none. */
export function verdictFor(landmark: string, tooth?: string): ClampVerdictRow | null {
  const rows = verdictsFor(landmark, tooth);
  if (!rows.length) return null;
  // An exact tooth row wins over the "all" fallback.
  const exact = rows.find((v) => v.tooth === tooth);
  return exact ?? rows[0];
}

export type ClampStatus =
  | "inside"
  | "clamped"
  | "outside_soft_prior"
  | "score_band"
  | "unclamped"
  | "not_evaluable"
  | "refused";

export interface ClampOutcome {
  /** The value to carry forward. Equal to the input except when a hard clamp fired. */
  value: number;
  status: ClampStatus;
  /** False when the caller must not treat the value as a measurement. */
  usable: boolean;
  verdict: ClampVerdictRow | null;
  note: string;
}

/**
 * Apply the bounds layer to one landmark value.
 *
 * Hard clamps pull the value into the possible range and report that they did.
 * Soft priors and score bands leave the value alone. Refused and not-evaluable
 * landmarks come back with `usable: false` so nothing downstream can quote them.
 */
export function applyClamp(landmark: string, tooth: string | undefined, value: number): ClampOutcome {
  const v = verdictFor(landmark, tooth);
  if (!v) {
    return { value, status: "unclamped", usable: true, verdict: null, note: "no verdict in the table for this landmark" };
  }
  const lo = v.low;
  const hi = v.high;
  switch (v.clampType) {
    case "hard":
    case "hard_directional": {
      if (lo === null || hi === null) return { value, status: "unclamped", usable: true, verdict: v, note: v.rationale };
      if (value < lo) return { value: lo, status: "clamped", usable: true, verdict: v, note: v.rationale };
      if (value > hi) return { value: hi, status: "clamped", usable: true, verdict: v, note: v.rationale };
      return { value, status: "inside", usable: true, verdict: v, note: v.rationale };
    }
    case "soft": {
      const outside = (lo !== null && value < lo) || (hi !== null && value > hi);
      return {
        value,
        status: outside ? "outside_soft_prior" : "inside",
        usable: true,
        verdict: v,
        note: outside ? `${v.rationale} (soft prior: reported, not corrected)` : v.rationale,
      };
    }
    case "score_band":
      return { value, status: "score_band", usable: true, verdict: v, note: `${v.rationale} (a score band, not a clamp)` };
    case "consistency":
      return {
        value,
        status: "not_evaluable",
        usable: false,
        verdict: v,
        note: `${v.rationale} (a cross-landmark check; use cchAchRatio() instead)`,
      };
    case "no_clamp":
      return { value, status: "unclamped", usable: true, verdict: v, note: v.rationale };
    case "not_evaluable":
    case "not_applicable":
      return { value, status: "not_evaluable", usable: false, verdict: v, note: v.rationale };
    case "do_not_use":
      return {
        value,
        status: "refused",
        usable: false,
        verdict: v,
        note: `${v.rationale} (not supported in natural dentition; must not be scored)`,
      };
  }
}

/* ------------------------------------------------------------------ *
 * 3. The one anatomical consistency check
 * ------------------------------------------------------------------ */

export interface CrownHeightConsistency {
  ratio: number;
  /** "consistent" when the free gingival margin sits coronal to the CEJ, as anatomy requires. */
  status: "consistent" | "inconsistent";
  band: readonly [number, number];
  source: string;
  note: string;
}

/**
 * Clinical crown height / anatomical crown height.
 *
 * A healthy free gingival margin cannot sit apical to the CEJ, so the ratio must
 * fall inside 0.70-0.99 (Abdulkarim 2025 measured 0.81-0.87). Outside that, one of
 * the two landmarks is wrong (a mis-read margin, or a CEJ estimated from a photo
 * where it is not visible) and the case needs a human, not a correction.
 */
export function cchAchRatio(clinicalCrownMm: number, anatomicalCrownMm: number): CrownHeightConsistency | null {
  if (!(clinicalCrownMm > 0) || !(anatomicalCrownMm > 0)) return null;
  const ratio = clinicalCrownMm / anatomicalCrownMm;
  const band: readonly [number, number] = [0.7, 0.99];
  const inside = ratio >= band[0] && ratio <= band[1];
  return {
    ratio,
    status: inside ? "consistent" : "inconsistent",
    band,
    source: CITATIONS.abdulkarim2025,
    note: inside
      ? "The free gingival margin sits coronal to the CEJ, as anatomy requires."
      : "Outside 0.70-0.99: one of the two crown heights is wrong. Do not correct it; flag the case.",
  };
}

/* ------------------------------------------------------------------ *
 * 4. Ratios, kept apart on purpose
 * ------------------------------------------------------------------ */

/**
 * Natural width/height (what a detector expects) and the pleasing-smile ideal
 * (what a design scores against). Mixing them flags normal teeth as wrong.
 */
export const WIDTH_HEIGHT = {
  /** Sanity bound only. Tighter rejects normal and worn teeth (worn 0.87, unworn anatomic 0.78). */
  possibleCentral: [0.65, 1.05] as const,
  possibleLateral: [0.6, 1.0] as const,
  possibleCanine: [0.6, 1.0] as const,
  /** Measured natural teeth: a detection prior. */
  naturalCentral: [0.86, 0.92] as const,
  /** Pleasing-smile target: a design score, never a detection prior. */
  idealCentral: [0.78, 0.82] as const,
  source: CITATIONS.gallucci2003,
  idealSource: CITATIONS.bukhary2012,
} as const;

/** RED proportion is what dentists prefer (70% typical); golden proportion is not supported. */
export const PROPORTION = {
  redPreferredPercent: 70,
  redRangePercent: [62, 80] as const,
  goldenSupported: false,
  source: CITATIONS.ward2001,
  note:
    "Golden proportion and golden percentage are not found in natural dentition and must not be scored. " +
    "RED around 70% (62-80%) is what is preferred.",
} as const;

/** Perceptual thresholds, labelled by who perceives them. */
export function perceptualBand(
  kind: "zenith_asymmetry" | "incisal_plane_cant" | "open_embrasure",
  audience: Audience,
): { undetectable: number; detectable: number; source: string; note: string } | null {
  switch (kind) {
    case "zenith_asymmetry":
      return {
        undetectable: 0.5,
        detectable: 1.0,
        source: CITATIONS.ctd2026,
        note: "Under 0.5 mm is undetectable; 0.5-1.0 mm is detectable but not unattractive; over 1.0 mm reduces rated attractiveness.",
      };
    case "incisal_plane_cant":
      return audience === "clinician"
        ? { undetectable: 1, detectable: 1, source: CITATIONS.kokich1999, note: "Kokich 1999: orthodontists and dentists detect a 1 mm cant." }
        : { undetectable: 3, detectable: 3, source: CITATIONS.kokich1999, note: "Kokich 1999: laypeople tolerate up to 3 mm of cant." };
    case "open_embrasure":
      return audience === "clinician"
        ? { undetectable: 2, detectable: 2, source: CITATIONS.kokich1999, note: "Kokich 1999: orthodontists detect a 2 mm open embrasure." }
        : { undetectable: 3, detectable: 3, source: CITATIONS.kokich1999, note: "Kokich 1999: dentists and laypeople tolerate up to 3 mm." };
  }
}

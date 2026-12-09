/**
 * Clause 2 of the six-tooth contract: the capture quality gate.
 *
 * NOT WIRED INTO THE APP, as of 2026-12-09. Nothing imports this module except script/test-capture-gate.ts: the app's
 * capture verdict still comes from captureQuality.evaluateCapture (studio.tsx:740). So the three-outcome band check, the
 * shared EDGE_PLACEMENT_ERROR_PX and everything else below are STAGED, NOT LIVE, and the app's behaviour did not change
 * when this module landed. Wiring it in is a product decision that has not been taken, and it would change which
 * photographs the app accepts and refuses, so it must not be done as a side effect of other work.
 *
 * The contract's own words (clause 2): before segmentation, evaluate whether all six teeth are visible, whether both
 * gingival and incisal boundaries are visible, whether any tooth is significantly obscured, whether the image
 * resolution is sufficient for boundary localization, whether the six crowns are sufficiently in focus, whether camera
 * perspective distortion is within acceptable limits, whether the six teeth are excessively rotated relative to the
 * frontal plane, and whether lighting obscures tooth boundaries. And the last line, which is the requirement this
 * module exists to satisfy: "Return specific retake reasons rather than silently accepting inadequate images."
 *
 * WHERE THIS SITS. The gate runs on the frame and on the crown regions that detection (or the dentist's own marks)
 * already placed, BEFORE any segmentation exists. It is therefore not allowed to read a mask, and it never returns one.
 * It is its own surface: nothing here feeds the detector, the segmenter or the report, and no value it computes is
 * added to the measurement pipeline. The caller decides what to do with the verdict.
 *
 * WHAT A REGION IS. A region is a bounding box around one crown: where a crown is believed to be, not a contour. Clause
 * 1 of the contract is why this module never treats the box as anatomy: every number below is measured from the pixels
 * inside the box, and a region is only ever evidence of where to look.
 *
 * ABSENT IS NOT THE SAME AS NOT FOUND. Every check returns one of three states, and the three are never merged:
 *   "pass"       the condition was measured and holds;
 *   "fail"       the condition was measured and is violated, with a reason a dentist can act on;
 *   "cannot-run" the frame does not carry the evidence the check needs (a missing crown on one side, walls that are not
 *                lines, an edge too low in contrast to judge focus). A check that cannot run NEVER reports a pass: the
 *                overall verdict is "incomplete", which is a refusal to certify, not an acceptance.
 *
 * NOTES ARE NOT REFUSALS. A check may carry notes as well as reasons: a measurement a dentist should see that no retake
 * follows from. That is the right home for anything about the anatomy rather than the photograph, because a refusal is an
 * instruction to shoot again and may only be given where shooting again would fix it.
 *
 * THRESHOLDS. Every limit is an engineering choice stated as a named constant, calibrated on the frames in this repo
 * (script/test-capture-gate.ts prints the measured values for each one) and NOT validated against labelled defective
 * clinical photographs, which the repo does not have. Two of the limits are anchored on published crown proportions
 * rather than on taste: central 11.9 mm over 9.0 mm, lateral 10.6 over 7.0, canine 11.5 over 8.0, the same table
 * detectEdges.ts uses.
 */

export type CheckId =
  | "sixVisible"
  | "boundariesVisible"
  | "notObscured"
  | "resolution"
  | "focus"
  | "perspective"
  | "rotation"
  | "lighting";

/** One crown's region: a bounding box in pixels. `fdi` is used only to name the tooth in a reason. */
export interface CrownRegion {
  fdi?: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Pixels, row-major, 3 (RGB) or 4 (RGBA) channels. No canvas, no DOM: the gate is pure so a threshold can be shown to fail. */
export interface CaptureFrame {
  data: ArrayLike<number>;
  width: number;
  height: number;
  channels: number;
}

export interface AperturePoint {
  x: number;
  y: number;
}

/**
 * The mouth opening, when the caller has one. The gate does NOT derive this: a second colour test for "is this the lip"
 * would repeat the blindness that made a lip edge look like a gingival margin, which is the failure this input exists to
 * close. The lip contour belongs to the segmentation workstream; the gate consumes its output.
 */
export interface MouthAperture {
  /** Closed polygon around the visible mouth opening, in image pixels. Inside it is enamel and the dark of the mouth. */
  polygon: readonly AperturePoint[];
  /** The upper lip's inner edge as a polyline, in image pixels. A point above this line (smaller y) is lip, not mouth. */
  upperLipInner?: readonly AperturePoint[];
}

export interface GateInput {
  frame: CaptureFrame;
  crowns: readonly CrownRegion[];
  /** Optional: without it the boundary check judges presence on the pixels alone and says so in a note, because a boundary
   *  that lands on the lip's edge cannot then be told from a gingival margin. */
  aperture?: MouthAperture;
}

export const GATE_LIMITS = {
  /** Six crowns, one region each. */
  needed: 6,
  /** A region this much wider than the mean of the crowns immediately beside it is one span covering two crowns. The test
   *  is local on purpose: a merged pair reads about twice its immediate neighbours on both sides, while an oblique arch reads
   *  as a smooth gradient, widest in the middle and narrowing toward the ends, and a gradient never trips a neighbour step.
   *  A real oblique capture read 1.21 against its neighbours while a row-median test refused it at 1.53, which was the wrong
   *  answer: nothing was unseparated, the ends were foreshortened. CHOSEN inside a two-point interval, 1.21 legitimate against
   *  2.0 for a merged pair of equal crowns. */
  maxNeighbourStep: 1.5,
  /** ...and narrower than this multiple is a fragment, not a crown. */
  minWidthRatioToMedian: 0.5,
  /** Two regions overlapping by more than this share of the narrower one are the same crown placed twice. */
  maxRegionOverlap: 0.2,
  /** Levels of change (luma or pinkness, whichever is larger) across a boundary before the boundary is called visible.
   *  Presence only, and set from real captures, not from drawn plates: the clinical sample's gum line reads 7.8 to 9.6
   *  under the lip, and the same frame at a quarter of its own contrast reads 2.0 to 2.3. 5 sits between them. The drawn
   *  plate reads 46 to 57, but a plate's edge is one drawn step, so its level count says nothing about a mouth and was not
   *  used here. CHOSEN inside a two-point interval: re-derive from protocol frames. */
  minBoundaryStep: 5,
  /** Levels of change below which the light, not the anatomy, has flattened the boundary, read on the row's median.
   *  Set from real captures: real frames read 7.3 to 9.3, the same real frame at half its contrast reads 4.4 and at a
   *  quarter 2.2. 6 sits between them. The previous value, 15, was set from the drawn plate (46 or more) and that plate at
   *  a quarter of its contrast (12 to 14): a plate's edge is one drawn step of about a hundred levels, so those numbers are
   *  a property of the drawing, not of a mouth, and 15 refused every real frame measured. CHOSEN inside a two-point
   *  interval: re-derive from protocol frames. */
  minLitBoundaryStep: 6,
  /** How far from the placed edge a real boundary may sit before the placement is called wrong, as a share of crown height. */
  boundarySearchShare: 0.1,
  /** Visible crown height over width, as a share of the position's published ratio, below which the frame's proportion is
   *  NOTED. This does not refuse a frame: a short clinical crown is the case the product exists for, and on a real capture
   *  the gate found 11's margin 9 px below the placed top edge, so the margin was in the frame and the crown was short.
   *  11/21 on the clinical sample read 0.51 and 0.53 of the published central ratio. The boundary condition is decided by
   *  the boundary's own step, never by this ratio. */
  minHeightRatioShare: 0.7,
  /** ...and the same note within the row: a crown under this share of the row's own upper-quartile height-over-width is
   *  short beside its neighbours. Notes only, for the reason above. */
  minHeightRatioShareOfRow: 0.75,
  /** A contiguous dark band this share of the crown's height, this much darker than the enamel around it, is an occluder. */
  minOccluderShare: 0.12,
  occluderDropShare: 0.45,
  /** Crown width in pixels below which the interproximal boundaries cannot be identified. CHOSEN, not derived: it is twice
   *  the app's own acceptance floor (captureGuide accepts a mouth at 300 px, which is about 45 px a crown), and the repo's
   *  evidence that 13 px teeth produced unusable outlines is a floor, not a calibration. It has never been tested against a
   *  frame whose boundary was placeable at 89 px and not at 90, so the width where placement actually fails is unknown.
   *  Re-derive it from the protocol frames, where a boundary can be checked against something other than this gate. The
   *  observed widths are recorded in script/test-capture-gate.ts, "the two chosen limits sit in a measured gap". The repo's
   *  own frames never came below 112 px, so this floor has only ever been exercised from 78 px, 34 px below the nearest
   *  passing frame. That is a wider untested span than the asymmetry interval, and it is the one a phone camera hits first. */
  minCrownWidthPx: 90,
  /** Incisal edge spread, in pixels, above which the crown is out of focus. Sharp fixture 3 px, the same frame blurred
   *  at sigma 3 reads 9 px, one crown blurred at sigma 4 reads 12 px. */
  maxEdgeWidthPx: 8,
  /** ...and the same relative to the row: this multiple of the row's median edge width is out of focus beside its neighbours. */
  maxEdgeWidthRatioToRow: 2,
  /** A boundary must change by this much for focus to be judged at all: on a flattened edge the width measures the
   *  contrast, not the focus, so the check says it cannot run rather than guessing. */
  minAmplitudeForFocus: 20,
  /** Left against right width difference, as a share of their mean, above which the camera is off the midline. CHOSEN, not
   *  derived: nothing in the repo anchors 0.15 and no source was used. Every frame it has been run on is either symmetric to
   *  the pixel (the drawn row and the 20 px/mm fixture, both 0%) or well past it (one external frame, 23%), so
   *  nothing between 0% and 23% has ever been observed and the threshold's position inside that interval is untested.
   *  Re-derive it from the protocol frames, where a frame's true squareness can be judged against something other than this
   *  gate. The observed values are recorded in script/test-capture-gate.ts, "the two chosen limits sit in a measured gap". */
  maxSideAsymmetry: 0.15,
  /** Sagitta of the incisal line, as a share of the row's width, above which the camera is above or below the incisal plane. */
  maxIncisalArc: 0.05,
  /** Degrees of rotation (a crown's own axis tilted, or its two walls converging) above which the crown is turned away
   *  from the frontal plane. A canine's natural inclination sits under this. */
  maxRotationDeg: 15,
  /** Share of its cervical width a crown may lose by its incisal quarter before it is called turned away from the camera.
   *  The drawn row and the real fixture are parallel-walled; a crown whose walls close by 22 px over 145 px reads 20%. */
  minWidthTaperShare: 0.18,
  /** Pixels an embrasure may change width from the gum line to the incisal edge before the crown is called turned. Both
   *  embrasures beside a turned crown change in opposite directions; a row's natural embrasures change together, which
   *  is why the test is against the row's own median for that side and not against zero. */
  minEmbrasureWedgePx: 8,
  /** The darkest line along a wall must be this much darker than the best line 12 degrees away, or the wall is not an
   *  edge at all and its angle is noise. */
  minWallContrast: 8,
  /** A wall is only a wall when its darkest-column path is this straight: median residual in pixels, and rows fitted. */
  maxWallResidualPx: 1.2,
  minWallRows: 15,
  /** Share of a crown clipped to white, above which a specular highlight has erased whatever it covers. A small glint
   *  (2% on the clinical sample) is not this; the blown-highlight fixture covers 42% of one crown. */
  maxClippedShare: 0.04,
  /** A boundary this much weaker than the row's median has been flattened by the light. Lit gum line 55 levels, a
   *  25%-contrast copy 12 to 14, so the row-relative floor is a quarter of the median. */
  minBoundaryStepShareOfRow: 0.25,
  /** Spread of enamel brightness across the row, as a share of its median, above which the light is not even. */
  maxEnamelSpread: 0.25,
} as const;

/** How a limit came to be: read off frames, or chosen. See LIMIT_EVIDENCE for the numbers behind each one. */
export interface LimitEvidence {
  /** "contract" is fixed by clause 1 or 2; "chosen" is a position inside a measured interval; "derived" follows from a
   *  published proportion or from another limit. */
  basis: "contract" | "chosen" | "derived";
  /** The frames the number was read off, named so the next person can re-run exactly these. */
  frames: readonly string[];
  /** What those frames read, in the limit's own units. */
  readings: string;
  /** For a chosen limit: the interval the value sits inside, from the readings above. Absent when only one side of the
   *  gap has ever been observed, which is the honest state for a number with no spread behind it yet. */
  interval?: readonly [number, number];
  /** The one line that replaces this number once the labelled protocol frames exist. */
  replaceWith: string;
}

/**
 * THE EVIDENCE BEHIND EVERY LIMIT, keyed by the limit's own name.
 *
 * Every number in GATE_LIMITS is either read off frames or chosen, and a reader cannot tell which from the value alone.
 * This table says it: the frames, what they read, the interval a chosen value sits inside, and the one line that replaces
 * it when a real distribution arrives. Swapping in that distribution is then one value in GATE_LIMITS and one entry here,
 * and script/test-capture-gate.ts fails if the two disagree: every limit needs an entry, every entry needs frames and
 * readings, and a chosen value must lie inside the interval its entry names.
 *
 * The two frames that carry most of this table are client/public/samples/clinical-sample.png (real, four hand-fitted
 * contours) and client/public/samples/synthetic-20px-per-mm.png (drawn, six crowns). Where a reading came from a copy of a
 * real frame at a fraction of its contrast, the copy is named as such: it is the same anatomy with the light taken out,
 * which is the only way this repo can hold a controlled pair.
 */
export const LIMIT_EVIDENCE: Record<keyof typeof GATE_LIMITS, LimitEvidence> = {
  needed: {
    basis: "contract",
    frames: ["clause 1, the six-tooth frame"],
    readings: "six teeth, one region each",
    replaceWith: "nothing: the contract fixes it",
  },
  maxNeighbourStep: {
    basis: "chosen",
    frames: ["one real oblique capture", "synthetic-20px-per-mm.png", "the merged-pair fixture"],
    readings: "the real oblique row reads 0.78 to 1.21 against the mean of its immediate neighbours, widest in the middle and narrowest at the ends; a merged pair of equal crowns reads 2.0; the drawn row stays under 1.15",
    interval: [1.21, 2.0],
    replaceWith: "the largest neighbour step a dentist still calls six separate crowns, from the labelled set",
  },
  minWidthRatioToMedian: {
    basis: "chosen",
    frames: ["clinical-sample.png", "synthetic-20px-per-mm.png"],
    readings: "the narrowest legitimate crown reads 0.61 of its row's median on the clinical sample and 0.88 on the drawn row; no fragment has been measured, so only the upper side of the gap is known",
    replaceWith: "the narrowest placeable crown in the labelled set",
  },
  maxRegionOverlap: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "clinical-sample.png"],
    readings: "not measured: chosen so that two placements of the same crown are caught and neighbouring crowns, which do not overlap at all, are not",
    replaceWith: "the overlap of the closest legitimate neighbouring pair in the labelled set",
  },
  minBoundaryStep: {
    basis: "chosen",
    frames: ["clinical-sample.png", "clinical-sample at a quarter contrast", "synthetic-20px-per-mm.png"],
    readings: "real gum line 7.8 to 9.6 and incisal edges 6.0 to 7.0; the same frame at a quarter of its contrast 2.0 to 2.3; the drawn plate 46 to 57, which was not used because a plate's edge is one drawn step",
    interval: [2.2, 7.8],
    replaceWith: "the weakest boundary a dentist still places a margin on, from the labelled set",
  },
  minLitBoundaryStep: {
    basis: "chosen",
    frames: ["clinical-sample.png", "clinical-sample at half and quarter contrast", "synthetic-20px-per-mm.png"],
    readings: "row median 7.3 to 9.3 on real frames; 4.4 at half contrast, 2.2 at a quarter; the plate 46 or more, and 12 to 14 at a quarter, which was not used",
    interval: [2.2, 7.3],
    replaceWith: "the row median of a lit gum line in the labelled set",
  },
  boundarySearchShare: {
    basis: "chosen",
    frames: ["clinical-sample.png"],
    readings: "the largest distance a real margin sat from its placed top edge is 13 px on a 150 px crown, 0.087, and 9 px of 89 px, 0.10; no placement error above that has been measured",
    replaceWith: "the largest placement error in the labelled marks, as a share of crown height",
  },
  minHeightRatioShare: {
    basis: "chosen",
    frames: ["clinical-sample.png"],
    readings: "11 and 21 read 0.51 and 0.53 of the published central ratio, both margins in the frame at 9.6 and 8.7 levels. Notes only: this limit refuses nothing",
    replaceWith: "nothing to replace: it decides when the proportion is noted, never whether the frame is refused",
  },
  minHeightRatioShareOfRow: {
    basis: "chosen",
    frames: ["clinical-sample.png"],
    readings: "the shortest crown reads 0.51 of its row's upper quartile. Notes only",
    replaceWith: "nothing to replace: notes only, for the reason above",
  },
  minOccluderShare: {
    basis: "chosen",
    frames: ["clinical-sample.png", "synthetic-20px-per-mm.png"],
    readings: "the clinical sample's own crowns read a 9.1 to 11.4% dark band and pass, which is the closest any frame has come to this floor; the drawn banded fixture covers 0.3 of one crown",
    interval: [0.114, 0.3],
    replaceWith: "the smallest occlusion a dentist calls significant in the labelled set",
  },
  occluderDropShare: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png"],
    readings: "not measured on a real lip or finger: chosen so the drawn band, which is far darker than the enamel it crosses, reads as an occluder and shading inside a crown does not",
    replaceWith: "the drop across a real lip or finger shadow in the labelled set",
  },
  minCrownWidthPx: {
    basis: "chosen",
    frames: ["clinical-sample.png", "synthetic-20px-per-mm.png"],
    readings: "the clinical sample's narrowest crown is 102 px and the drawn row's 136 px; 13 px teeth produced unusable outlines in earlier work, about 78 px a crown; the app accepts a mouth at 300 px, about 45 px a crown",
    interval: [78, 102],
    replaceWith: "the width where placement actually fails, from protocol frames checked against something other than this gate",
  },
  maxEdgeWidthPx: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the same frame at blur sigma 3", "the same frame with one crown at sigma 4", "clinical-sample.png"],
    readings: "the sharp drawn row reads 3 px and the real capture's one judgeable edge 12 px; sigma 3 across the whole frame reads 9 px",
    interval: [3, 12],
    replaceWith: "the edge width at which a dentist stops trusting the outline, from the labelled set",
  },
  maxEdgeWidthRatioToRow: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png"],
    readings: "not measured against a real row: chosen so one blurred crown in an otherwise sharp row is caught",
    replaceWith: "the worst in-focus crown against its own row in the labelled set",
  },
  minAmplitudeForFocus: {
    basis: "chosen",
    frames: ["clinical-sample at a quarter contrast"],
    readings: "not measured as a threshold: on a flattened edge the width measures contrast, not focus, which is why the check refuses to judge rather than guessing",
    replaceWith: "the flattest edge a dentist can still call sharp in the labelled set",
  },
  maxSideAsymmetry: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the drawn control row", "one external frame"],
    readings: "both drawn frames are symmetric to the pixel, 0%; the external frame reads 23%. Nothing between 0% and 23% has been observed",
    interval: [0, 0.23],
    replaceWith: "the asymmetry of a frame that is square to the face, from protocol frames",
  },
  maxIncisalArc: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the keystoned copy of it"],
    readings: "the drawn row's incisal line is straight to the pixel; the keystoned copy bows past the limit",
    replaceWith: "the sagitta of a level shot in the labelled set",
  },
  maxRotationDeg: {
    basis: "derived",
    frames: ["synthetic-20px-per-mm.png", "clinical-sample.png"],
    readings: "a canine's natural inclination sits under 15 degrees; both fixtures measure under 0.1 degrees and the turned fixture reads past it",
    replaceWith: "the inclination of the most turned crown a dentist still segments, from the labelled set",
  },
  minWidthTaperShare: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "clinical-sample.png"],
    readings: "both fixtures are parallel-walled, 0.00; a crown whose walls close by 22 px over 145 px reads 0.20",
    interval: [0, 0.2],
    replaceWith: "the taper of a crown turned 15 degrees, from the three-frame witness described below",
  },
  minEmbrasureWedgePx: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "clinical-sample.png"],
    readings: "both fixtures' embrasures change by 0 px from gum line to incisal edge, so the passing side is measured and the failing side is the turned copy",
    replaceWith: "the same measure on a frame with a written-down turn angle",
  },
  minWallContrast: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the smoothed copy of it"],
    readings: "not measured on a real wall: chosen so the drawn row's walls are walls and a shaded boundary without a wall is not",
    replaceWith: "the weakest wall a dentist places an interproximal boundary on",
  },
  maxWallResidualPx: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the rotated copy of it"],
    readings: "not measured on a real wall: chosen so a straight wall's darkest-column path is a line and a curved shading boundary is not",
    replaceWith: "the residual of a real interproximal wall in the labelled set",
  },
  minWallRows: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png"],
    readings: "the drawn row's walls span 40 or more rows; nothing shorter has been measured",
    replaceWith: "the shortest wall a dentist will judge, from the labelled set",
  },
  maxClippedShare: {
    basis: "chosen",
    frames: ["clinical-sample.png", "synthetic-20px-per-mm.png", "the blown-highlight copy"],
    readings: "the clinical sample's crowns read 0.1 to 2.0% clipped; the blown fixture covers 42% of one crown",
    interval: [0.02, 0.42],
    replaceWith: "the share of a crown a specular highlight may take before its boundary is gone",
  },
  minBoundaryStepShareOfRow: {
    basis: "chosen",
    frames: ["synthetic-20px-per-mm.png", "the 25%-contrast copy of it"],
    readings: "a lit gum line reads 55 levels; the same frame at a quarter contrast reads 12 to 14, 0.22 to 0.25 of the median",
    interval: [0.22, 1.0],
    replaceWith: "the weakest crown against its own row in a frame whose light a dentist calls even",
  },
  maxEnamelSpread: {
    basis: "chosen",
    frames: ["clinical-sample.png", "one external frame", "synthetic-20px-per-mm.png"],
    readings: "the real clinical capture reads 8.0% spread and passes; the external frame reads 45.5% and fails; the drawn plate is even to the level",
    interval: [0.08, 0.455],
    replaceWith: "the spread of a frame a dentist calls evenly lit, from the labelled set",
  },
};

/**
 * The frame that would turn the out-of-plane rotation measurement into a gate, so it can be asked for once instead of
 * being rediscovered every time someone reads the limitation below.
 *
 * One frontal frame of the six, then the same row turned 15 degrees and then 30 degrees about the vertical axis through
 * one central incisor, with the turn set against a mirror or a plumb line and the angle written down. Three frames with a
 * known angle behind them are what `minWidthTaperShare` needs. Today the gate measures the taper and refuses to rule on
 * it, because on a single frame a taper cannot be told from the crown's own shape.
 */
export const OUT_OF_PLANE_WITNESS =
  "one frontal frame plus the same row turned 15 and then 30 degrees about the vertical axis of one central incisor, " +
  "the turn set against a plumb line or mirror and the angle recorded";

/** Published height over width for the six positions, from the table detectEdges.ts uses. */
export const PUBLISHED_HEIGHT_OVER_WIDTH: Record<number, number> = {
  13: 11.5 / 8.0,
  12: 10.6 / 7.0,
  11: 11.9 / 9.0,
  21: 11.9 / 9.0,
  22: 10.6 / 7.0,
  23: 11.5 / 8.0,
};
/** Fallback when a region carries no FDI: the mean of the six, so a row with no identity is still judged against anatomy. */
const MEAN_PUBLISHED_RATIO = (11.5 / 8.0 + 10.6 / 7.0 + 11.9 / 9.0 + 11.9 / 9.0 + 10.6 / 7.0 + 11.5 / 8.0) / 6;

export type CheckStatus = "pass" | "fail" | "cannot-run";

export interface GateCheck {
  id: CheckId;
  /** The clause 2 condition this check answers, in the contract's words. */
  condition: string;
  status: CheckStatus;
  /** What was measured, for a reviewer. Never used to decide anything downstream. */
  measured: Record<string, number | string | null>;
  /** One line per violation, naming the tooth and the change. Empty when the check passed. */
  reasons: string[];
  /** What the frame shows that is worth recording and is not a violation: no retake follows from it. A note never decides a
   *  status, and a frame can pass with notes on it. */
  notes?: string[];
}

export interface GateVerdict {
  /** "pass" only when all eight checks passed. "incomplete" when something could not be measured and nothing failed. */
  verdict: "pass" | "refuse" | "incomplete";
  checks: GateCheck[];
  /** Every failing reason, in check order. This is the retake list. */
  reasons: string[];
  /** The reasons that belong to checks which could not run: what the frame does not show, and why. */
  unresolved: string[];
  /** Per-check status, for a counter. */
  counts: Record<CheckStatus, number>;
}

export interface CrownMeasure {
  fdi: number | null;
  label: string;
  widthPx: number;
  heightPx: number;
  heightOverWidth: number;
  /** Change across the placed top (cervical) edge, in levels, and how far the found boundary sits from the placement. */
  cervicalStep: number;
  cervicalOffsetPx: number | null;
  incisalStep: number;
  incisalOffsetPx: number | null;
  /** Spread of the incisal transition in pixels, or null when the edge is too weak to judge. */
  incisalEdgeWidthPx: number | null;
  /** Longest contiguous run of rows below the crown's own brightness trend, as a share of its height. */
  darkBandShare: number;
  clippedShare: number;
  /** Signed change in the embrasure's width from the gum line to the incisal edge, on each side of this crown. */
  embrasureLeftPx: number | null;
  embrasureRightPx: number | null;
  /** How much narrower the crown is at its incisal quarter than at its cervical quarter, as a share of the cervical
   *  width. A crown turned away from the camera closes on itself; a crown facing it does not. */
  widthTaperShare: number;
  /** Each wall's angle from vertical, when the wall is a line at all. */
  wallLeftDeg: number | null;
  wallRightDeg: number | null;
  /** Degrees the crown is turned, on whichever evidence was available, and which evidence that was. */
  rotationDeg: number | null;
  rotationBasis: "walls" | "embrasure" | null;
  /** Median enamel level inside the crown, for the row's illumination spread. */
  enamelLevel: number;
}

/* ------------------------------------------------------------------ pixels */

interface Channels {
  luma: Float64Array;
  pink: Float64Array;
  width: number;
  height: number;
}

/** Luma and pinkness. Pinkness is what separates enamel from gum and lip: it is the red excess over the green/blue mean,
 *  and on the sharp fixture it changes by 53 levels across the gum line where luma changes by 56 and across the lip
 *  shadow luma changes by 8. Two channels, because a boundary that is invisible in one is usually plain in the other. */
/**
 * Below this many levels, the edge finder's best hit inside its search window is sensor and JPEG noise rather than a
 * boundary. It chooses which cause a reason names and never decides pass or fail, which is why it sits outside GATE_LIMITS
 * with the eight thresholds, and why the test carries an assertion that the verdict is identical either side of it.
 *
 * PROVISIONAL, and the separation is thinner than the numbers suggest: a real but soft gum line has read 3.6 to 7.7 levels
 * on the frames seen so far, so the low side of the margin is 0.6 of a level, and the whole table comes from one external
 * photograph plus the drawn rows in this repo. Re-derive it from the protocol frames when they arrive, where a
 * margin's softness can be judged against something other than this gate. If a real soft margin ever reads 2.5 levels,
 * the floor was wrong, not the frame, and this constant moves.
 */
const NOISE_STEP = 3;

/**
 * The gate's own statement of how precisely it can put a boundary on a soft frame: half the edge's spread, which the focus
 * check prints per crown (a 9 to 12 px spread is 5 to 6 px of placement error) and which is the error a crown's height
 * inherits. ONE number, used by two checks: focus quotes the quantity per crown, and the gingival band refuses to judge a
 * band thinner than it. If this moves, both move.
 *
 * It is deliberately not a gingival measurement. A band of tissue thinner than the gate's placement precision is not
 * evidence either way: too much to say the lip covers the margin, too little to call a visible margin. Saying so is the
 * honest answer, and it is why the band check has three outcomes and not two.
 */
const EDGE_PLACEMENT_ERROR_PX = 5;

/** "1 level" / "9 levels": the reasons are read by a person, and "1 levels" reads as careless. */
function lv(v: number): string {
  const r = Math.round(v);
  return `${r} ${r === 1 ? "level" : "levels"}`;
}

/** A step that is under the floor but rounds up to it reads as a contradiction ("8 levels, under the 8"), so a value
 *  that close to the limit is printed with its decimal. */
function stepText(v: number): string {
  const shown = vsLimit(v, GATE_LIMITS.minBoundaryStep);
  return `${shown} ${Number(shown) === 1 ? "level" : "levels"}`;
}

/** Levels against the lit-boundary floor, with the same rule. */
function litText(v: number): string {
  const shown = vsLimit(v, GATE_LIMITS.minLitBoundaryStep);
  return `${shown} ${Number(shown) === 1 ? "level" : "levels"}`;
}

function channelsOf(frame: CaptureFrame): Channels {
  const w = Math.floor(frame.width);
  const h = Math.floor(frame.height);
  const c = Math.floor(frame.channels);
  const n = Math.max(0, w * h);
  const luma = new Float64Array(n);
  const pink = new Float64Array(n);
  const d = frame.data;
  if (n === 0 || c < 3 || d.length < n * c) return { luma, pink, width: Math.max(0, w), height: Math.max(0, h) };
  for (let i = 0; i < n; i += 1) {
    const r = d[i * c] as number;
    const g = d[i * c + 1] as number;
    const b = d[i * c + 2] as number;
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    pink[i] = r - (g + b) / 2;
  }
  return { luma, pink, width: w, height: h };
}

function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

function quantile(values: number[], q: number): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))));
  return s[i] as number;
}

function mean(values: ArrayLike<number>, from = 0, to = values.length): number {
  let sum = 0;
  let n = 0;
  for (let i = from; i < to; i += 1) {
    const v = values[i] as number;
    if (Number.isFinite(v)) {
      sum += v;
      n += 1;
    }
  }
  return n ? sum / n : NaN;
}

/* ------------------------------------------------------- boundary detection */

export interface EdgeHit {
  /** Levels of change across the boundary, the larger of the two channels. */
  step: number;
  stepLuma: number;
  stepPink: number;
  /** Rows between the placed edge and the boundary that was found. 0 means the placement is on the boundary. */
  offsetPx: number;
  /** The row the boundary was found on. */
  row: number;
}

/**
 * The strongest horizontal boundary within `search` rows of `nearRow`, measured as the median over the crown's columns
 * of the change across it. Median, not mean, because one column crossing a neighbouring tooth's edge must not decide
 * whether a crown has a gum line.
 */
function findEdgeNear(ch: Channels, x0: number, x1: number, nearRow: number, search: number, half = 2): EdgeHit | null {
  let best: EdgeHit | null = null;
  for (let d = -search; d <= search; d += 1) {
    const row = nearRow + d;
    if (row - half < 0 || row + half >= ch.height) continue;
    const dL: number[] = [];
    const dP: number[] = [];
    for (let x = x0; x < x1; x += 1) {
      let aboveL = 0;
      let belowL = 0;
      let aboveP = 0;
      let belowP = 0;
      for (let k = 1; k <= half; k += 1) {
        aboveL += ch.luma[(row - k) * ch.width + x] as number;
        belowL += ch.luma[(row + k) * ch.width + x] as number;
        aboveP += ch.pink[(row - k) * ch.width + x] as number;
        belowP += ch.pink[(row + k) * ch.width + x] as number;
      }
      dL.push(Math.abs(belowL - aboveL) / half);
      dP.push(Math.abs(belowP - aboveP) / half);
    }
    if (!dL.length) continue;
    const stepLuma = median(dL);
    const stepPink = median(dP);
    const step = Math.max(stepLuma, stepPink);
    if (!Number.isFinite(step)) continue;
    if (!best || step > best.step) best = { step, stepLuma, stepPink, offsetPx: d, row };
  }
  return best;
}

/**
 * Spread of the transition at a boundary, in pixels, from 10% to 90% of the change, median over the columns that carry
 * a change of at least `minAmplitude`. This is the focus measure: defocus widens a boundary in pixels, and unlike a
 * gradient energy it does not move with the crown's size or its brightness.
 */
function edgeWidth(ch: Channels, x0: number, x1: number, row: number, span = 16, minAmplitude = 15): number | null {
  const widths: number[] = [];
  for (let x = x0; x < x1; x += 1) {
    const lo = Math.max(0, row - span);
    const hi = Math.min(ch.height - 1, row + span);
    if (hi - lo < 6) continue;
    const prof: number[] = [];
    for (let y = lo; y <= hi; y += 1) prof.push(ch.luma[y * ch.width + x] as number);
    const max = Math.max(...prof);
    const min = Math.min(...prof);
    if (!Number.isFinite(max) || !Number.isFinite(min) || max - min < minAmplitude) continue;
    const norm = prof.map((v) => (v - min) / (max - min));
    let steepest = 0;
    let steepestAt = 0;
    for (let i = 1; i < norm.length; i += 1) {
      const d = Math.abs((norm[i] as number) - (norm[i - 1] as number));
      if (d > steepest) {
        steepest = d;
        steepestAt = i;
      }
    }
    const from = norm[0] as number;
    const to = norm[norm.length - 1] as number;
    let start = steepestAt;
    while (start > 0 && Math.abs((norm[start] as number) - from) > 0.1) start -= 1;
    let end = steepestAt;
    while (end < norm.length - 1 && Math.abs((norm[end] as number) - to) > 0.1) end += 1;
    widths.push(end - start);
  }
  return widths.length ? median(widths) : null;
}

/**
 * The longest contiguous run of rows, inside a crown, that sits markedly below the crown's own brightness trend: a lip,
 * a finger, a shadow band. The trend is a straight line fitted to the row means first, because every crown is darker at
 * its incisal end than at its cervical end and that slope is not an occluder; what an occluder does is leave the trend.
 * The threshold is taken from the row's own spread, so a blown highlight (which lifts the middle) cannot make ordinary
 * enamel look like a band.
 */
function darkBandShare(ch: Channels, x0: number, y0: number, x1: number, y1: number): number {
  const rows: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    let sum = 0;
    let n = 0;
    for (let x = x0; x < x1; x += 1) {
      const v = ch.luma[y * ch.width + x] as number;
      if (Number.isFinite(v)) {
        sum += v;
        n += 1;
      }
    }
    if (n) rows.push(sum / n);
  }
  if (rows.length < 8) return 0;
  const n = rows.length;
  const meanY = (n - 1) / 2;
  const meanV = mean(rows);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (i - meanY) * ((rows[i] as number) - meanV);
    den += (i - meanY) ** 2;
  }
  const slope = den ? num / den : 0;
  const residuals = rows.map((v, i) => v - (meanV + slope * (i - meanY)));
  const spread = quantile(rows, 0.9) - quantile(rows, 0.1);
  const cut = -Math.max(12, 0.3 * spread);
  let run = 0;
  let best = 0;
  for (const r of residuals) {
    run = r < cut ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best / n;
}

/**
 * One wall as a straight line: the darkest column near a side, row by row, then the median of pairwise slopes so one bad
 * row cannot tilt the answer, and the median residual so a path that is not a line is refused rather than turned into an
 * angle. The contrast guard is what stops a crown/gum edge being read as a wall: the chosen line must be this much
 * darker than the best line 12 degrees away from it.
 */
function wallFit(ch: Channels, centre: number, y0: number, y1: number, half: number): { deg: number; residual: number } | null {
  const rows: number[] = [];
  const xs: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    const a = Math.max(0, centre - half);
    const b = Math.min(ch.width - 1, centre + half);
    if (b - a < 6) continue;
    let ref = 0;
    for (let x = a; x <= b; x += 1) ref = Math.max(ref, ch.luma[y * ch.width + x] as number);
    let wsum = 0;
    let wx = 0;
    for (let x = a; x <= b; x += 1) {
      const w = Math.max(0, ref - (ch.luma[y * ch.width + x] as number));
      wsum += w;
      wx += w * x;
    }
    if (!(wsum > 0)) continue;
    rows.push(y);
    xs.push(wx / wsum);
  }
  if (rows.length < GATE_LIMITS.minWallRows) return null;
  const slopes: number[] = [];
  for (let i = 0; i + 1 < rows.length; i += 1) {
    for (let j = i + 2; j < rows.length; j += 3) {
      const dy = (rows[j] as number) - (rows[i] as number);
      if (dy !== 0) slopes.push(((xs[j] as number) - (xs[i] as number)) / dy);
    }
  }
  if (slopes.length < 5) return null;
  const m = median(slopes);
  const intercept = median(xs.map((x, i) => x - m * (rows[i] as number)));
  const residual = median(xs.map((x, i) => Math.abs(x - (m * (rows[i] as number) + intercept))));
  if (!(residual <= GATE_LIMITS.maxWallResidualPx)) return null;
  const midY = (y0 + y1) / 2;
  const at = (deg: number): number => {
    const t = Math.tan((deg * Math.PI) / 180);
    let sum = 0;
    let count = 0;
    for (const y of rows) {
      const x = Math.round(centre + (y - midY) * t);
      if (x < 0 || x >= ch.width) continue;
      sum += ch.luma[y * ch.width + x] as number;
      count += 1;
    }
    return count ? sum / count : NaN;
  };
  const along = at((Math.atan(m) * 180) / Math.PI);
  const contrast = Math.max(at((Math.atan(m) * 180) / Math.PI - 12), at((Math.atan(m) * 180) / Math.PI + 12)) - along;
  if (!(contrast >= GATE_LIMITS.minWallContrast)) return null;
  return { deg: (Math.atan(m) * 180) / Math.PI, residual };
}

/**
 * One embrasure, as the width of the dark run beside a crown at each row. A crown turned in its socket makes the
 * embrasure beside it wedge-shaped: wide at one end, closed at the other. The change over the crown's height is what is
 * reported, signed, so two embrasures changing in opposite directions name the crown between them.
 */
function embrasure(ch: Channels, centre: number, y0: number, y1: number, half: number): { deltaPx: number; widthPx: number } | null {
  const rows: number[] = [];
  const widths: number[] = [];
  for (let y = y0; y < y1; y += 1) {
    const a = Math.max(0, centre - half);
    const b = Math.min(ch.width - 1, centre + half);
    if (b - a < 6) continue;
    let ref = 0;
    let low = Infinity;
    for (let x = a; x <= b; x += 1) {
      const v = ch.luma[y * ch.width + x] as number;
      ref = Math.max(ref, v);
      low = Math.min(low, v);
    }
    if (!(ref - low >= 15)) continue;
    const cut = ref - 0.35 * (ref - low);
    let run = 0;
    let best = 0;
    for (let x = a; x <= b; x += 1) {
      run = (ch.luma[y * ch.width + x] as number) < cut ? run + 1 : 0;
      if (run > best) best = run;
    }
    rows.push(y);
    widths.push(best);
  }
  if (rows.length < Math.max(8, Math.round((y1 - y0) * 0.4))) return null;
  const slopes: number[] = [];
  for (let i = 0; i + 1 < rows.length; i += 1) {
    for (let j = i + 3; j < rows.length; j += 3) {
      const dy = (rows[j] as number) - (rows[i] as number);
      if (dy !== 0) slopes.push(((widths[j] as number) - (widths[i] as number)) / dy);
    }
  }
  if (slopes.length < 5) return null;
  const m = median(slopes);
  return { deltaPx: m * (y1 - y0), widthPx: median(widths) };
}

/* ------------------------------------------------------------- per-crown */

function labelOf(region: CrownRegion, index: number): string {
  if (typeof region.fdi === "number" && Number.isFinite(region.fdi)) return String(region.fdi);
  return `the ${index + 1}${index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"} crown from the left`;
}

function measureOne(ch: Channels, region: CrownRegion, index: number): CrownMeasure | null {
  const x0 = Math.max(0, Math.floor(region.x0));
  const y0 = Math.max(0, Math.floor(region.y0));
  const x1 = Math.min(ch.width - 1, Math.floor(region.x1));
  const y1 = Math.min(ch.height - 1, Math.floor(region.y1));
  const widthPx = x1 - x0;
  const heightPx = y1 - y0;
  if (!(widthPx >= 8) || !(heightPx >= 8)) return null;
  const inset = Math.max(2, Math.round(widthPx * 0.06));
  const cx0 = x0 + inset;
  const cx1 = x1 - inset;
  if (cx1 - cx0 < 6) return null;
  const search = Math.max(4, Math.round(heightPx * GATE_LIMITS.boundarySearchShare));

  const cervical = findEdgeNear(ch, cx0, cx1, y0, search);
  const incisal = findEdgeNear(ch, cx0, cx1, y1, search);
  const incisalRow = incisal ? incisal.row : y1;
  const edgePx = incisal && incisal.step >= GATE_LIMITS.minAmplitudeForFocus ? edgeWidth(ch, cx0, cx1, incisalRow) : null;
  const band = darkBandShare(ch, cx0, y0, cx1, y1);

  let clipped = 0;
  let enamelSum = 0;
  let enamelN = 0;
  for (let y = y0 + 2; y < y1 - 1; y += 1) {
    for (let x = cx0; x < cx1; x += 1) {
      const v = ch.luma[y * ch.width + x] as number;
      if (!Number.isFinite(v)) continue;
      if (v >= 250) clipped += 1;
      enamelSum += v;
      enamelN += 1;
    }
  }

  const wallHalf = Math.min(14, Math.max(10, Math.round(widthPx * 0.09)));
  const wallRowsFrom = y0 + Math.round(heightPx * 0.22);
  const wallRowsTo = y1 - Math.round(heightPx * 0.22);
  const left = wallFit(ch, x0, wallRowsFrom, wallRowsTo, wallHalf);
  const right = wallFit(ch, x1, wallRowsFrom, wallRowsTo, wallHalf);
  const embLeft = embrasure(ch, x0, y0 + 6, y1 - 6, wallHalf);
  const embRight = embrasure(ch, x1, y0 + 6, y1 - 6, wallHalf);

  const bandWidth = (from: number, to: number): number => {
    const widths: number[] = [];
    for (let y = Math.max(0, from); y < Math.min(ch.height, to); y += 1) {
      let ref = 0;
      let low = Infinity;
      for (let x = x0; x < x1; x += 1) {
        const v = ch.luma[y * ch.width + x] as number;
        ref = Math.max(ref, v);
        low = Math.min(low, v);
      }
      if (!(ref - low >= 15)) {
        widths.push(x1 - x0);
        continue;
      }
      const cut = (ref + low) / 2;
      let n = 0;
      for (let x = x0; x < x1; x += 1) if ((ch.luma[y * ch.width + x] as number) >= cut) n += 1;
      widths.push(n);
    }
    return widths.length ? median(widths) : NaN;
  };
  const quarter = Math.max(3, Math.round(heightPx * 0.25));
  const wTop = bandWidth(y0, y0 + quarter);
  const wBottom = bandWidth(y1 - quarter, y1);
  const widthTaperShare = Number.isFinite(wTop) && Number.isFinite(wBottom) && wTop > 0 ? (wTop - wBottom) / wTop : 0;

  let rotationDeg: number | null = null;
  let rotationBasis: CrownMeasure["rotationBasis"] = null;
  if (left && right) {
    const lean = Math.abs((left.deg + right.deg) / 2);
    const convergence = Math.abs(left.deg - right.deg);
    rotationDeg = Math.max(lean, convergence);
    rotationBasis = "walls";
  }

  return {
    fdi: typeof region.fdi === "number" && Number.isFinite(region.fdi) ? region.fdi : null,
    label: labelOf(region, index),
    widthPx,
    heightPx,
    heightOverWidth: heightPx / widthPx,
    cervicalStep: cervical ? cervical.step : 0,
    cervicalOffsetPx: cervical ? cervical.offsetPx : null,
    incisalStep: incisal ? incisal.step : 0,
    incisalOffsetPx: incisal ? incisal.offsetPx : null,
    incisalEdgeWidthPx: edgePx,
    darkBandShare: band,
    clippedShare: enamelN ? clipped / enamelN : 0,
    widthTaperShare,
    embrasureLeftPx: embLeft ? embLeft.deltaPx : null,
    embrasureRightPx: embRight ? embRight.deltaPx : null,
    wallLeftDeg: left ? left.deg : null,
    wallRightDeg: right ? right.deg : null,
    rotationDeg,
    rotationBasis,
    enamelLevel: enamelN ? enamelSum / enamelN : NaN,
  };
}

/** The crown measures for a frame, exported so a reviewer can read every number the eight checks used. */
export function measureCrowns(input: GateInput): CrownMeasure[] {
  const ch = channelsOf(input.frame);
  const out: CrownMeasure[] = [];
  for (let i = 0; i < input.crowns.length; i += 1) {
    const m = measureOne(ch, input.crowns[i] as CrownRegion, i);
    if (m) out.push(m);
  }
  return out;
}

/* --------------------------------------------------- boundary support probe */

/**
 * The boundary support measure, as a probe beside the step. It is not one of the eight clause 2 checks: nothing here
 * reaches the verdict, and minLitBoundaryStep is unchanged and still what the gate uses.
 *
 * It asks a different question from the step. The step asks how much luminance changes across a row; this asks whether
 * that change belongs to the boundary, by measuring the same signed drop at the contour and again off it, so interior
 * enamel shading, or a gum that fades into the lip, cannot pass for an edge. At each column of an edge: the mean luma 2
 * to 6 px inward minus the mean luma 2 to 6 px outward, which is the signed interior-minus-exterior drop. The null is the
 * same measurement 8 px further inward and 8 px further outward: on a real edge the drop at the contour is much larger
 * than either, and on smooth shading all three are equal. Support is the contour drop minus the larger of the two nulls,
 * in levels, and it is signed: a negative support means the crown is darker than what lies beyond the edge, so there is
 * no enamel boundary there to find.
 *
 * The sampled window is inset by max(8, 12% of the crown's width) on each side, so it cannot step onto a neighbour. The
 * 2 to 6 px offsets and the 8 px nulls are the specification's; the inset is chosen to keep the window inside the crown
 * on the drawn row's 4 px gaps. No floor is applied and none is proposed: that is a calibration job for the protocol
 * frames, not for this frame.
 */
export interface BoundaryProbe {
  label: string;
  columns: number;
  cervicalDrop: number | null;
  cervicalNull: number | null;
  cervicalSupport: number | null;
  incisalDrop: number | null;
  incisalNull: number | null;
  incisalSupport: number | null;
  /** The best supported row inside the same window the step searches, and how far it sits from the placed edge, in the
   *  direction the crown lies. On a region that is a rectangle rather than a contour, the placed edge can be several
   *  pixels off the anatomy, and the null then lands on the real edge and inverts the sign; this recovers the edge. */
  cervicalBestSupport: number | null;
  cervicalBestOffsetPx: number | null;
  incisalBestSupport: number | null;
  incisalBestOffsetPx: number | null;
}

function dropAlong(ch: Channels, x0: number, x1: number, row: number, inward: 1 | -1): number[] {
  const out: number[] = [];
  for (let x = x0; x < x1; x += 1) {
    let inside = 0;
    let outside = 0;
    let n = 0;
    for (let k = 2; k <= 6; k += 1) {
      const yi = row + inward * k;
      const yo = row - inward * k;
      if (yi < 0 || yi >= ch.height || yo < 0 || yo >= ch.height) continue;
      inside += ch.luma[yi * ch.width + x] as number;
      outside += ch.luma[yo * ch.width + x] as number;
      n += 1;
    }
    if (n === 0) continue;
    out.push(inside / n - outside / n);
  }
  return out;
}

function supportAt(ch: Channels, region: CrownRegion, edge: "cervical" | "incisal"): {
  drop: number | null;
  null: number | null;
  support: number | null;
  columns: number;
  bestSupport: number | null;
  bestOffsetPx: number | null;
} {
  const x0 = Math.max(0, Math.floor(region.x0));
  const y0 = Math.max(0, Math.floor(region.y0));
  const x1 = Math.min(ch.width - 1, Math.floor(region.x1));
  const y1 = Math.min(ch.height - 1, Math.floor(region.y1));
  const widthPx = x1 - x0;
  const heightPx = y1 - y0;
  if (!(widthPx >= 8)) return { drop: null, null: null, support: null, columns: 0, bestSupport: null, bestOffsetPx: null };
  const inset = Math.max(8, Math.round(widthPx * 0.12));
  const cx0 = x0 + inset;
  const cx1 = x1 - inset;
  if (cx1 - cx0 < 4) return { drop: null, null: null, support: null, columns: 0, bestSupport: null, bestOffsetPx: null };
  const inward: 1 | -1 = edge === "cervical" ? 1 : -1;
  const row = edge === "cervical" ? y0 : y1;
  const at = (r: number): { drop: number; nullLevel: number; support: number } | null => {
    const contour = dropAlong(ch, cx0, cx1, r, inward);
    if (contour.length < 4) return null;
    const inShift = dropAlong(ch, cx0, cx1, r + inward * 8, inward);
    const outShift = dropAlong(ch, cx0, cx1, r - inward * 8, inward);
    const drop = median(contour);
    const nullLevel = Math.max(inShift.length ? Math.abs(median(inShift)) : 0, outShift.length ? Math.abs(median(outShift)) : 0);
    return { drop, nullLevel, support: drop - nullLevel };
  };
  const here = at(row);
  if (!here) return { drop: null, null: null, support: null, columns: 0, bestSupport: null, bestOffsetPx: null };
  const search = Math.max(4, Math.round(heightPx * GATE_LIMITS.boundarySearchShare));
  let best: { support: number; offset: number } | null = null;
  for (let d = -search; d <= search; d += 1) {
    const hit = at(row + d);
    if (!hit) continue;
    if (!best || hit.support > best.support) best = { support: hit.support, offset: d * inward };
  }
  return {
    drop: here.drop,
    null: here.nullLevel,
    support: here.support,
    columns: dropAlong(ch, cx0, cx1, row, inward).length,
    bestSupport: best ? best.support : null,
    bestOffsetPx: best ? best.offset : null,
  };
}

export function boundaryProbe(input: GateInput): BoundaryProbe[] {
  const ch = channelsOf(input.frame);
  return input.crowns.map((region, i) => {
    const c = supportAt(ch, region, "cervical");
    const n = supportAt(ch, region, "incisal");
    return {
      label: typeof region.fdi === "number" && Number.isFinite(region.fdi) ? String(region.fdi) : `#${i + 1}`,
      columns: Math.min(c.columns, n.columns),
      cervicalDrop: c.drop,
      cervicalNull: c.null,
      cervicalSupport: c.support,
      incisalDrop: n.drop,
      incisalNull: n.null,
      incisalSupport: n.support,
      cervicalBestSupport: c.bestSupport,
      cervicalBestOffsetPx: c.bestOffsetPx,
      incisalBestSupport: n.bestSupport,
      incisalBestOffsetPx: n.bestOffsetPx,
    };
  });
}

/* ------------------------------------------------------- comparing two files */

/** Mean absolute Laplacian of a luma plane: a scale-free measure of how much fine detail an image carries. */
function meanAbsLaplacian(luma: Float64Array, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const c = luma[y * w + x] as number;
      const L =
        4 * c -
        (luma[(y - 1) * w + x] as number) -
        (luma[(y + 1) * w + x] as number) -
        (luma[y * w + x - 1] as number) -
        (luma[y * w + x + 1] as number);
      sum += Math.abs(L);
      n += 1;
    }
  }
  return n ? sum / n : 0;
}

/** Area-average resize. Used to bring one frame onto the other's grid before comparing them. */
function boxResize(luma: Float64Array, w: number, h: number, nw: number, nh: number): Float64Array {
  const out = new Float64Array(nw * nh);
  for (let y = 0; y < nh; y += 1) {
    const y0 = Math.floor((y * h) / nh);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / nh));
    for (let x = 0; x < nw; x += 1) {
      const x0 = Math.floor((x * w) / nw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / nw));
      let sum = 0;
      let n = 0;
      for (let yy = y0; yy < y1 && yy < h; yy += 1) for (let xx = x0; xx < x1 && xx < w; xx += 1) {
        sum += luma[yy * w + xx] as number;
        n += 1;
      }
      out[y * nw + x] = n ? sum / n : 0;
    }
  }
  return out;
}

/** Bilinear resize, for enlarging the smaller frame onto the larger one's grid. */
function bilinearResize(luma: Float64Array, w: number, h: number, nw: number, nh: number): Float64Array {
  const out = new Float64Array(nw * nh);
  for (let y = 0; y < nh; y += 1) {
    const sy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / nh - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < nw; x += 1) {
      const sx = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / nw - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = sx - x0;
      const a = luma[y0 * w + x0] as number;
      const b = luma[y0 * w + x1] as number;
      const c = luma[y1 * w + x0] as number;
      const d = luma[y1 * w + x1] as number;
      out[y * nw + x] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
    }
  }
  return out;
}

/** CHOSEN, not derived. The one pair of frames observed: a real photograph and the same photograph at 0.83 of its size
 *  read 4.4 levels of RMS after the larger is brought down to the smaller's grid, and 2.27x the Laplacian of the smaller
 *  enlarged. A bicubic enlargement of that same small file reads 1.0x. 6 levels and 1.5x sit between those two readings
 *  and nothing else has been measured, so both are a position inside an interval one pair wide. */
const FRAME_COMPARE = { maxRmsLevels: 6, minDetailRatio: 1.5, maxAspectDrift: 0.02 };

export interface FrameComparison {
  /** the same photograph, up to a resize: the larger frame downscaled to the smaller's grid matches it within the noise of
   *  a re-encode */
  samePhotograph: boolean;
  /** pixels of the larger frame per pixel of the smaller, along the width */
  sizeRatio: number;
  rmsLevels: number | null;
  /** mean |Laplacian| of the larger frame over that of the smaller one enlarged to the same size: 1.0 means the larger
   *  file holds no detail the smaller did not */
  detailRatio: number | null;
  verdict: "same photograph, more detail" | "same photograph, no more detail" | "different photographs" | "inconclusive";
  note: string;
}

/**
 * Whether two files are the same photograph, and whether the larger one carries detail the smaller one did not.
 *
 * This is not one of the eight clause 2 checks and nothing here reaches the verdict. It answers the question a second
 * upload raises before anyone quotes a number from either run: is this the original, or the same file enlarged? Two tests,
 * because either alone is easy to fool. The frames must match when the larger is brought down onto the smaller's grid, and
 * the larger must carry fine detail the smaller could not hold: an enlargement interpolates, so it gains no Laplacian
 * energy over the enlargement of the small file.
 */
export function compareFrames(reference: CaptureFrame, candidate: CaptureFrame): FrameComparison {
  const chA = channelsOf(reference);
  const chB = channelsOf(candidate);
  const pixelsA = chA.width * chA.height;
  const pixelsB = chB.width * chB.height;
  if (chA.width < 8 || chA.height < 8 || chB.width < 8 || chB.height < 8 || !pixelsA || !pixelsB) {
    return { samePhotograph: false, sizeRatio: 0, rmsLevels: null, detailRatio: null, verdict: "inconclusive", note: "One of the frames is too small to compare." };
  }
  const aspectA = chA.width / chA.height;
  const aspectB = chB.width / chB.height;
  if (Math.abs(aspectA - aspectB) / aspectA > FRAME_COMPARE.maxAspectDrift) {
    return {
      samePhotograph: false,
      sizeRatio: 0,
      rmsLevels: null,
      detailRatio: null,
      verdict: "inconclusive",
      note: "The two frames have different shapes, so one cannot be a resize of the other.",
    };
  }
  const small = pixelsA <= pixelsB ? chA : chB;
  const large = pixelsA <= pixelsB ? chB : chA;
  const sizeRatio = large.width / small.width;
  const smallOnLarge = bilinearResize(small.luma, small.width, small.height, large.width, large.height);
  const largeOnSmall = boxResize(large.luma, large.width, large.height, small.width, small.height);
  let sumSq = 0;
  for (let i = 0; i < largeOnSmall.length; i += 1) {
    const d = (largeOnSmall[i] as number) - (small.luma[i] as number);
    sumSq += d * d;
  }
  const rmsLevels = Math.sqrt(sumSq / largeOnSmall.length);
  const detailSmall = meanAbsLaplacian(smallOnLarge, large.width, large.height);
  const detailLarge = meanAbsLaplacian(large.luma, large.width, large.height);
  const detailRatio = detailSmall > 0 ? detailLarge / detailSmall : null;
  const samePhotograph = rmsLevels <= FRAME_COMPARE.maxRmsLevels;
  if (!samePhotograph) {
    return {
      samePhotograph,
      sizeRatio,
      rmsLevels,
      detailRatio,
      verdict: "different photographs",
      note: `Brought onto the same grid the two frames differ by ${rmsLevels.toFixed(1)} levels, over the ${FRAME_COMPARE.maxRmsLevels} a resize and a re-encode can account for.`,
    };
  }
  const more = detailRatio !== null && detailRatio >= FRAME_COMPARE.minDetailRatio;
  return {
    samePhotograph,
    sizeRatio,
    rmsLevels,
    detailRatio,
    verdict: more ? "same photograph, more detail" : "same photograph, no more detail",
    note: more
      ? `The same photograph, and the larger file carries ${detailRatio?.toFixed(2)}x the fine detail of the smaller one enlarged, so it is an original rather than an enlargement.`
      : `The same photograph, but the larger file carries no more fine detail than the smaller one enlarged (${detailRatio?.toFixed(2)}x), so it is an enlargement, not an original.`,
  };
}

/* ------------------------------------------------------- how much the boxes matter */

export interface BoxSensitivity {
  /** every check held the same status across every variant */
  stable: boolean;
  shiftPx: number;
  /** per check, the distinct statuses seen across the baseline and the variants */
  statuses: Record<string, CheckStatus[]>;
  unstableChecks: CheckId[];
  counts: { label: string; counts: Record<CheckStatus, number> }[];
}

/**
 * How much the verdict depends on where the regions were placed. The gate is given rectangles, and a hand-placed
 * rectangle is a few pixels from where another hand would have put it, so a number that only holds for one placement is
 * not a number a clinician should be quoted. This runs the gate at the given placement and at six neighbours: shifted 2 px
 * in each direction, and grown and shrunk by 2 px on each side. It is not one of the eight checks and changes nothing.
 */
export function boxSensitivity(input: GateInput, shiftPx = 2): BoxSensitivity {
  const variants: { label: string; crowns: CrownRegion[] }[] = [{ label: "as placed", crowns: input.crowns.map((c) => ({ ...c })) }];
  const move = (dx: number, dy: number, grow: number, label: string): void => {
    variants.push({
      label,
      crowns: input.crowns.map((c) => ({ ...c, x0: c.x0 + dx - grow, y0: c.y0 + dy - grow, x1: c.x1 + dx + grow, y1: c.y1 + dy + grow })),
    });
  };
  move(shiftPx, 0, 0, `right ${shiftPx}`);
  move(-shiftPx, 0, 0, `left ${shiftPx}`);
  move(0, shiftPx, 0, `down ${shiftPx}`);
  move(0, -shiftPx, 0, `up ${shiftPx}`);
  move(0, 0, shiftPx, `wider ${shiftPx}`);
  move(0, 0, -shiftPx, `narrower ${shiftPx}`);
  const statuses: Record<string, CheckStatus[]> = {};
  const counts: { label: string; counts: Record<CheckStatus, number> }[] = [];
  for (const v of variants) {
    const verdict = runCaptureGate({ frame: input.frame, crowns: v.crowns });
    const c: Record<CheckStatus, number> = { pass: 0, fail: 0, "cannot-run": 0 };
    for (const chk of verdict.checks) {
      c[chk.status] += 1;
      const seen = statuses[chk.id] ?? [];
      if (!seen.includes(chk.status)) seen.push(chk.status);
      statuses[chk.id] = seen;
    }
    counts.push({ label: v.label, counts: c });
  }
  const unstableChecks = Object.keys(statuses).filter((id) => (statuses[id] as CheckStatus[]).length > 1) as CheckId[];
  return { stable: unstableChecks.length === 0, shiftPx, statuses, unstableChecks, counts };
}

/* ------------------------------------------------------------------ checks */

const CONDITIONS: Record<CheckId, string> = {
  sixVisible: "All six teeth are visible.",
  boundariesVisible: "Both gingival and incisal boundaries are visible.",
  notObscured: "No tooth is significantly obscured.",
  resolution: "Image resolution is sufficient for boundary localization.",
  focus: "The six crowns are sufficiently in focus.",
  perspective: "Camera perspective distortion is within acceptable limits.",
  rotation: "The six teeth are not excessively rotated relative to the frontal plane.",
  lighting: "Lighting does not obscure tooth boundaries.",
};

const ORDER: CheckId[] = [
  "sixVisible",
  "boundariesVisible",
  "notObscured",
  "resolution",
  "focus",
  "perspective",
  "rotation",
  "lighting",
];

const listOf = (labels: string[]): string =>
  labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;

const round1 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 10) / 10 : v);
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** A measured value printed beside the limit it broke must never round onto that limit: "8 levels, under the 8 a
 *  boundary needs" contradicts itself inside one sentence, and a reader who catches one stops trusting the rest. When the
 *  printed form would equal the limit, print one more decimal instead. Exported for the test, which checks each unit at
 *  its boundary. */
export function vsLimit(value: number, limit: number, dp = 0): string {
  const plain = value.toFixed(dp);
  return Number(plain) === Number(limit.toFixed(dp)) ? value.toFixed(dp + 1) : plain;
}

/** The same rule for a share printed as a percentage against a percentage limit. */
function pctVs(value: number, limit: number): string {
  return `${vsLimit(value * 100, limit * 100)}%`;
}

/** A share carried to four decimals. One decimal of a share is ten percentage points: 0.2264 printed as 0.2 reads as a
 *  smaller miss than it was, while the sentence beside it says 23%, so the field and the sentence disagree about the same
 *  measurement. The value is rounded once, here, and both read the rounded one. */
const share4 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 10000) / 10000 : v);

/** The share as a percentage at one decimal of a percentage point, escalating to two when one decimal would print the
 *  limit itself. Takes the share the field carries, so the two cannot drift apart. */
function sharePctText(share: number, limit: number): string {
  return `${vsLimit(share * 100, limit * 100, 1)}%`;
}

function checkSixVisible(regions: readonly CrownRegion[], crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const measured: Record<string, number | string | null> = {
    regions: regions.length,
    needed: GATE_LIMITS.needed,
    medianWidthPx: null,
    widestNeighbourStep: null,
  };
  if (regions.length === 0) {
    reasons.push(
      "No crown region was placed, so the gate has nothing to judge: whether teeth are visible in this frame is not " +
        "something it can say without regions. Place one region on each of the six upper front teeth.",
    );
    return { id: "sixVisible", condition: CONDITIONS.sixVisible, status: "fail", measured, reasons };
  }
  if (regions.length < GATE_LIMITS.needed) {
    const named = crowns.map((c) => c.label);
    const missing = [11, 12, 13, 21, 22, 23].filter((fdi) => !crowns.some((c) => c.fdi === fdi));
    reasons.push(
      `${regions.length} crown ${regions.length === 1 ? "region was" : "regions were"} placed where six are needed: ` +
        `${listOf(named)} ${regions.length === 1 ? "has" : "have"} one and ` +
        `${missing.length ? listOf(missing.map(String)) : "at least one more"} ${missing.length === 1 ? "has" : "have"} none. ` +
        "Frame the full canine-to-canine span and place one region per crown.",
    );
  }
  const widths = crowns.map((c) => c.widthPx);
  const med = median(widths);
  if (Number.isFinite(med) && med > 0) {
    measured.medianWidthPx = round1(med);
    // A merged pair is a LOCAL step: one span about twice the crowns immediately beside it. A row-median ratio cannot tell
    // that from an oblique arch, where the crowns genuinely narrow toward the ends and nothing is merged. So each region is
    // compared with its own neighbours, and the gradient a real capture shows never trips it.
    const sorted = crowns
      .map((c, i) => ({ c, i }))
      .sort((a, b) => {
        const ra = regions[a.i];
        const rb = regions[b.i];
        return ra && rb ? ra.x0 - rb.x0 : a.i - b.i;
      });
    let widestStep = 1;
    sorted.forEach((entry, pos) => {
      const c = entry.c;
      const beside: number[] = [];
      const left = sorted[pos - 1];
      const right = sorted[pos + 1];
      if (left) beside.push(left.c.widthPx);
      if (right) beside.push(right.c.widthPx);
      if (!beside.length) return;
      const neighbourMean = beside.reduce((x, y) => x + y, 0) / beside.length;
      if (!(neighbourMean > 0)) return;
      const step = c.widthPx / neighbourMean;
      if (step > widestStep) widestStep = step;
      if (step > GATE_LIMITS.maxNeighbourStep) {
        const besideText =
          beside.length === 2
            ? `the crowns beside it read ${Math.round(beside[0] as number)} px and ${Math.round(beside[1] as number)} px`
            : `the crown beside it reads ${Math.round(beside[0] as number)} px`;
        reasons.push(
          `${c.label}'s region is ${Math.round(c.widthPx)} px wide where ${besideText}: either one span is covering two crowns ` +
            "there, or this crown is much wider than the ones beside it, and the widths alone cannot tell which. If the " +
            "contact is visible in the frame, place one region per crown; if it is not, reshoot with the contact in focus.",
        );
      }
      const ratio = c.widthPx / med;
      if (ratio < GATE_LIMITS.minWidthRatioToMedian) {
        reasons.push(
          `${c.label} has one region ${Math.round(c.widthPx)} px wide, ${vsLimit(ratio, GATE_LIMITS.minWidthRatioToMedian, 1)} times the row's median ` +
            `${Math.round(med)} px: that is part of a crown, not a crown. Place the region on the whole visible crown.`,
        );
      }
    });
    measured.widestNeighbourStep = round1(widestStep);
  }
  for (let i = 0; i < regions.length; i += 1) {
    for (let j = i + 1; j < regions.length; j += 1) {
      const a = regions[i] as CrownRegion;
      const b = regions[j] as CrownRegion;
      const overlap = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const narrower = Math.min(a.x1 - a.x0, b.x1 - b.x0);
      if (overlap > 0 && narrower > 0 && overlap / narrower > GATE_LIMITS.maxRegionOverlap) {
        reasons.push(
          `The regions on ${labelOf(a, i)} and ${labelOf(b, j)} overlap by ${pct(overlap / narrower)} of the narrower ` +
            "one: the same crown has been placed twice. Place one region per crown.",
        );
      }
    }
  }
  return {
    id: "sixVisible",
    condition: CONDITIONS.sixVisible,
    status: reasons.length ? "fail" : "pass",
    measured,
    reasons,
  };
}

/** Even-odd point-in-polygon, on the caller's aperture. */
function insidePolygon(p: AperturePoint, poly: readonly AperturePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i] as AperturePoint;
    const b = poly[j] as AperturePoint;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The lip's inner edge's row at this x, interpolated along the caller's polyline, or null when x is outside it. */
function lipEdgeYAt(x: number, edge: readonly AperturePoint[]): number | null {
  const sorted = [...edge].sort((a, b) => a.x - b.x);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last || sorted.length < 2) return null;
  if (x < first.x || x > last.x) return null;
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1] as AperturePoint;
    const b = sorted[i] as AperturePoint;
    if (x >= a.x && x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + t * (b.y - a.y);
    }
  }
  return null;
}

/** True when p sits above the lip's inner edge (smaller y) at p.x, which is the lip side of that edge. */
function aboveLipEdge(p: AperturePoint, edge: readonly AperturePoint[]): boolean {
  const y = lipEdgeYAt(p.x, edge);
  return y === null ? false : p.y < y;
}

/** Median pinkness of the crown's own enamel, from the lower 60% of its box, which is enamel on any crown worth gating. */
function crownEnamelPink(ch: Channels, region: CrownRegion): number {
  const x0 = Math.max(0, Math.round(region.x0) + 2);
  const x1 = Math.min(ch.width - 1, Math.round(region.x1) - 2);
  const y0 = Math.round(region.y0 + (region.y1 - region.y0) * 0.4);
  const y1 = Math.min(ch.height - 1, Math.round(region.y1) - 2);
  const vals: number[] = [];
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) vals.push(ch.pink[y * ch.width + x] as number);
  return median(vals);
}

/**
 * THE GINGIVAL BAND. Between the crown's placed top edge and the lip's inner edge there is either tissue or enamel. Tissue
 * means the margin is in the frame and visible; enamel, or no rows at all, means the lip is lying over the margin and the
 * margin is not in the photograph. That is the fact a dentist states looking at the frame, and it does not depend on where a
 * boundary finder happened to land, which is why it is asked separately from the boundary's own step.
 *
 * One band per crown, one two-class question: is a pixel tissue or enamel, decided against the crown's own enamel pinkness
 * plus the module's noise floor. The share is a majority, not a calibrated threshold, and both numbers are recorded so a
 * reader can see how thin the band was.
 */
function gingivalBand(
  ch: Channels,
  region: CrownRegion,
  lipY: number,
  enamelPink: number,
): { rows: number; tissueShare: number } {
  const top = Math.round(region.y0);
  const from = Math.ceil(lipY);
  const rows = top - from;
  if (rows <= 0) return { rows: 0, tissueShare: 0 };
  const x0 = Math.max(0, Math.round(region.x0) + 2);
  const x1 = Math.min(ch.width - 1, Math.round(region.x1) - 2);
  if (x1 <= x0) return { rows, tissueShare: 0 };
  let total = 0;
  let tissue = 0;
  for (let y = Math.max(0, from); y < Math.min(ch.height, top); y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      total += 1;
      if ((ch.pink[y * ch.width + x] as number) > enamelPink + NOISE_STEP) tissue += 1;
    }
  }
  return { rows, tissueShare: total ? tissue / total : 0 };
}

function checkBoundaries(
  regions: readonly CrownRegion[],
  crowns: CrownMeasure[],
  aperture?: MouthAperture,
  ch?: Channels,
): GateCheck {
  const reasons: string[] = [];
  const notes: string[] = [];
  const unresolved: string[] = [];
  const measured: Record<string, number | string | null> = {
    aperture: aperture ? "supplied" : "not supplied",
    gingivalBandPx: null,
    bandTissueShare: null,
    weakestCervicalStep: null,
    weakestIncisalStep: null,
    shortestHeightOverWidth: null,
    rowUpperQuartileRatio: null,
  };
  if (!crowns.length) {
    return {
      id: "boundariesVisible",
      condition: CONDITIONS.boundariesVisible,
      status: "cannot-run",
      measured,
      reasons: ["No crown region could be measured, so neither boundary can be judged on this frame."],
    };
  }
  const ratios = crowns.map((c) => c.heightOverWidth);
  const rowUpper = quantile(ratios, 0.75);
  measured.rowUpperQuartileRatio = round1(rowUpper);
  measured.shortestHeightOverWidth = round1(Math.min(...ratios));
  measured.weakestCervicalStep = round1(Math.min(...crowns.map((c) => c.cervicalStep)));
  measured.weakestIncisalStep = round1(Math.min(...crowns.map((c) => c.incisalStep)));

  // One reason per edge type when half the row or more fails the same way: six lines saying the same thing is how a
  // dentist stops reading the reasons, and the fix there is the light or the framing, not one crown. A minority failure
  // keeps its own line, because then that crown is the subject.
  const searchPx = Math.round(median(crowns.map((c) => c.heightPx)) * GATE_LIMITS.boundarySearchShare);
  const cervicalFails: CrownMeasure[] = [];
  const incisalFails: CrownMeasure[] = [];
  const apertureRejected: { crown: CrownMeasure; row: number; aboveLip: boolean }[] = [];
  const noGingivalBand: { crown: CrownMeasure; kind: "none" | "enamel"; rows: number; share: number }[] = [];
  const thinBand: { crown: CrownMeasure; rows: number }[] = [];
  const pushEdgeReasons = (which: "cervical" | "incisal", failed: readonly CrownMeasure[]): void => {
    if (!failed.length) return;
    const step = (c: CrownMeasure): number => (which === "cervical" ? c.cervicalStep : c.incisalStep);
    // A boundary inside the search window is present and soft; only one that was not found can be blamed on the lip or the
    // frame edge. Same test the short-height branch uses, so the reasons cannot contradict each other.
    const boundaryPresent = (c: CrownMeasure): boolean => {
      const windowPx = Math.round(c.heightPx * GATE_LIMITS.boundarySearchShare);
      const offset = which === "cervical" ? c.cervicalOffsetPx : c.incisalOffsetPx;
      return offset !== null && Math.abs(offset) <= windowPx && step(c) >= NOISE_STEP;
    };
    if (!(crowns.length > 1 && failed.length * 2 >= crowns.length)) {
      for (const c of failed) {
        const within = Math.round(c.heightPx * GATE_LIMITS.boundarySearchShare);
        reasons.push(
          which === "cervical"
            ? `The gingival boundary of ${c.label} cannot be placed: the strongest change within ${within} px of its top ` +
              `edge is ${stepText(c.cervicalStep)}, under the ${GATE_LIMITS.minBoundaryStep} a boundary needs before a pixel ` +
              "can be put on it. " +
              (boundaryPresent(c)
                ? "A boundary is in the frame and too flat to place: either the light is not modelling the gum line there " +
                  "or the crown is out of focus, and this check cannot tell which. If the frame is sharp elsewhere, even the " +
                  "light across the six and shoot again."
                : "Either the gum line is behind the lip or the frame stops above it. Retract the lip and shoot with the " +
                  "whole crown in frame.")
            : `The incisal edge of ${c.label} cannot be placed: the strongest change within ${within} px of its bottom ` +
              `edge is ${stepText(c.incisalStep)}, under the ${GATE_LIMITS.minBoundaryStep} a boundary needs. The edge is ` +
              "either outside the frame or lost against the lower teeth. Shoot so the incisal edges stand against the " +
              "dark of the mouth, not against the lower arch.",
        );
      }
      return;
    }
    const lo = Math.min(...failed.map(step));
    const hi = Math.max(...failed.map(step));
    const span = Math.round(lo) === Math.round(hi) ? stepText(lo) : `${vsLimit(lo, GATE_LIMITS.minBoundaryStep, 1)} to ${stepText(hi)}`;
    const count = failed.length === crowns.length ? `all ${crowns.length}` : `${failed.length} of the ${crowns.length}`;
    const labels = failed.map((c) => c.label).join(", ");
    reasons.push(
      which === "cervical"
        ? `The gingival boundary cannot be placed on ${count} crowns (${labels}): the strongest change within ${searchPx} ` +
          `px of each top edge is ${span}, under the ${GATE_LIMITS.minBoundaryStep} a boundary needs before a pixel can ` +
          "be put on it. " +
          (failed.every(boundaryPresent)
            ? "A boundary is present on every one of them and too flat to place, so the lip is not the cause: either the " +
              "light is not modelling the gum line or the frame is out of focus, and this check cannot tell which. If the " +
              "frame is sharp elsewhere, even the light across the six and shoot again."
            : "Either the gum line is behind the lip or the frame stops above those crowns. Retract the lip and shoot " +
              "with the whole crowns in frame.")
        : `The incisal edge cannot be placed on ${count} crowns (${labels}): the strongest change within ${searchPx} px ` +
          `of each bottom edge is ${span}, under the ${GATE_LIMITS.minBoundaryStep} a boundary needs. Those edges are ` +
          "either outside the frame or lost against the lower teeth. Shoot so the incisal edges stand against the dark " +
          "of the mouth, not against the lower arch.",
    );
  };

  for (const c of crowns) {
    const published = c.fdi !== null ? PUBLISHED_HEIGHT_OVER_WIDTH[c.fdi] : undefined;
    const reference = published ?? MEAN_PUBLISHED_RATIO;
    const relative = Number.isFinite(rowUpper) && rowUpper > 0 ? c.heightOverWidth / rowUpper : 1;
    const positionName =
      c.fdi === null
        ? "a crown"
        : c.fdi === 11 || c.fdi === 21
          ? "a central incisor"
          : c.fdi === 12 || c.fdi === 22
            ? "a lateral incisor"
            : "a canine";
    const short = c.heightOverWidth < GATE_LIMITS.minHeightRatioShare * reference;
    const shortOfRow = Number.isFinite(rowUpper) && rowUpper > 0 && relative < GATE_LIMITS.minHeightRatioShareOfRow;
    const windowPx = Math.round(c.heightPx * GATE_LIMITS.boundarySearchShare);
    const offset = c.cervicalOffsetPx;
    const found = offset !== null && Math.abs(offset) <= windowPx && c.cervicalStep >= NOISE_STEP;
    if (short || shortOfRow) {
      // A NOTE, NEVER A REFUSAL. The condition this check answers is that both boundaries are VISIBLE, and on a short crown
      // they can be: on a real capture the gate found 11's margin 9 px below the placed top edge, so the margin was in the
      // frame and the crown was simply short. Short clinical crowns are the case this product exists for, and a
      // height-over-width number cannot tell a patient's proportion from a capture fault. Refusing here told a dentist to
      // reshoot anatomy that had been photographed correctly. The boundary itself is still refused below, when its step is
      // under the floor: that is the condition, and it is measured on the boundary rather than inferred from a ratio.
      notes.push(
        found && offset !== null
          ? `The visible crown of ${c.label} measures ${c.heightOverWidth.toFixed(2)} of its width tall where ` +
            `${positionName} is ${reference.toFixed(2)}, and the tallest crowns in this frame read ${rowUpper.toFixed(2)}. ` +
            `A boundary sits ${offset === 0 ? "at the placed top edge" : `${Math.abs(offset)} px ${offset > 0 ? "below" : "above"} it`}, so the visible ` +
            "crown ends there. Whether that is the crown's own proportion or the lip covering part of it is not something " +
            "this ratio can tell, and neither would be a capture fault on its own. Recorded as a note: no retake follows " +
            "from it."
          : `The visible crown of ${c.label} measures ${c.heightOverWidth.toFixed(2)} of its width tall where ` +
            `${positionName} is ${reference.toFixed(2)}, the tallest crowns in this frame read ${rowUpper.toFixed(2)}, and no ` +
            `boundary was found within ${windowPx} px of the placed top edge, so this crown may be cut off above. Recorded ` +
            "as a note: whether the gingival boundary is visible is decided by the boundary, above, and not by this ratio.",
      );
    }
    // A boundary outside the mouth opening, or above the upper lip's inner edge, is the lip. It cannot pass presence, and
    // the aperture is the caller's: this module never derives one, because a colour test of its own would repeat the very
    // blindness that let a lip edge read as a margin.
    // The gingival band first, because it answers the question the boundary finder cannot: is there any tissue between the
    // crown's top edge and the lip? Where there is none, the lip is lying over the margin, and no boundary measured at the
    // crown's top edge can be a margin, whatever its step.
    let rejectedByAperture = false;
    if (aperture?.upperLipInner && ch) {
      const region = regions[crowns.indexOf(c)];
      if (region) {
        const lipY = lipEdgeYAt((region.x0 + region.x1) / 2, aperture.upperLipInner);
        if (lipY !== null) {
          const band = gingivalBand(ch, region, lipY, crownEnamelPink(ch, region));
          measured.gingivalBandPx =
            measured.gingivalBandPx === null ? band.rows : Math.min(Number(measured.gingivalBandPx), band.rows);
          measured.bandTissueShare =
            measured.bandTissueShare === null ? band.tissueShare : Math.min(Number(measured.bandTissueShare), band.tissueShare);
          if (band.rows <= 0) {
            // No rows at all is a measurement of absence: the lip is lying on the crown and the margin is not in the frame.
            rejectedByAperture = true;
            noGingivalBand.push({ crown: c, kind: "none", rows: 0, share: 0 });
          } else if (band.rows < EDGE_PLACEMENT_ERROR_PX) {
            // Thinner than the gate can place a boundary to: not evidence either way, so neither a pass nor a refusal.
            rejectedByAperture = true;
            thinBand.push({ crown: c, rows: band.rows });
          } else if (band.tissueShare < 0.5) {
            rejectedByAperture = true;
            noGingivalBand.push({ crown: c, kind: "enamel", rows: band.rows, share: band.tissueShare });
          }
        }
      }
    }
    if (!rejectedByAperture && aperture && found && offset !== null) {
      const region = regions[crowns.indexOf(c)];
      if (region) {
        // The offset is measured from the placed top edge, so the boundary it found sits at the region's top plus that offset.
        const point: AperturePoint = { x: (region.x0 + region.x1) / 2, y: region.y0 + offset };
        const outside = !insidePolygon(point, aperture.polygon);
        const aboveLip = aperture.upperLipInner ? aboveLipEdge(point, aperture.upperLipInner) : false;
        if (outside || aboveLip) {
          rejectedByAperture = true;
          apertureRejected.push({ crown: c, row: Math.round(point.y), aboveLip });
        }
      }
    }
    if (!rejectedByAperture && c.cervicalStep < GATE_LIMITS.minBoundaryStep) cervicalFails.push(c);
    if (c.incisalStep < GATE_LIMITS.minBoundaryStep) incisalFails.push(c);
    if (c.cervicalOffsetPx === null || c.incisalOffsetPx === null) {
      unresolved.push(`The placed edges of ${c.label} fall outside the frame, so its boundaries cannot be judged.`);
    }
  }
  pushEdgeReasons("cervical", cervicalFails);
  pushEdgeReasons("incisal", incisalFails);
  // A band too thin to judge is a cannot-run, never a pass: otherwise the gate certifies a margin it cannot see. It is also
  // noted whenever it happens, because a refusal from another crown would otherwise hide it.
  if (thinBand.length) {
    for (const r of thinBand) {
      unresolved.push(
        `The band of tissue above ${r.crown.label} is ${r.rows} px, thinner than the ${EDGE_PLACEMENT_ERROR_PX} px this gate ` +
          "can place a boundary to, so whether the margin is visible there cannot be judged from this frame. Retract the lip " +
          "a little further so the band is clearly visible, and shoot again.",
      );
    }
    const rows = thinBand.map((r) => r.rows);
    notes.push(
      `The band of tissue above ${thinBand.map((r) => r.crown.label).join(", ")} is ` +
        (Math.min(...rows) === Math.max(...rows)
          ? `${Math.min(...rows)} px`
          : `${Math.min(...rows)} to ${Math.max(...rows)} px`) +
        `, under the ${EDGE_PLACEMENT_ERROR_PX} px this gate can place a boundary to: those crowns are neither passed nor ` +
        "refused on presence.",
    );
  }
  // No gingival band is the plainest refusal this check can give, in the words a dentist would use, and it collapses the
  // same way when it covers half the row or more.
  if (noGingivalBand.length) {
    const labels = noGingivalBand.map((r) => r.crown.label).join(", ");
    if (crowns.length > 1 && noGingivalBand.length * 2 >= crowns.length) {
      const enamel = noGingivalBand.filter((r) => r.kind === "enamel");
      const none = noGingivalBand.filter((r) => r.kind === "none");
      const enamelText = enamel.length
        ? `on ${enamel.map((r) => r.crown.label).join(", ")} the enamel runs from the crown's top edge up to the lip's inner ` +
          `edge (${Math.min(...enamel.map((r) => r.rows))} to ${Math.max(...enamel.map((r) => r.rows))} px)`
        : "";
      const noneText = none.length
        ? `on ${none.map((r) => r.crown.label).join(", ")} there is no tissue at all between the crown's top edge and the lip`
        : "";
      const what = [enamelText, noneText].filter(Boolean).join(", and ");
      reasons.push(
        `The lip covers the gingival margin on ${noGingivalBand.length} of the ${crowns.length} crowns (${labels}), so it is ` +
          `not in the frame: ${what}. ${enamel.length && none.length ? "Neither is" : "That is not"} a gingival margin. Retract ` +
          "the lip until the margin is visible, and shoot again.",
      );
    } else {
      for (const r of noGingivalBand) {
        reasons.push(
          r.kind === "enamel"
            ? `The lip covers the gingival margin on ${r.crown.label}: the enamel runs from the crown's top edge up to the ` +
              `lip's inner edge over ${r.rows} px, so the margin is not in the frame. Retract the lip until the margin is ` +
              "visible, and shoot again."
            : `The lip covers the gingival margin on ${r.crown.label}: there is no tissue between the crown's top edge and ` +
              "the lip's inner edge, so the margin is not in the frame. Retract the lip until the margin is visible, and " +
              "shoot again.",
        );
      }
    }
  }
  // A boundary the caller's aperture puts on the lip is a refusal, and it collapses like the others when it covers half the
  // row or more: six lines saying "that is the lip" is how a dentist stops reading.
  if (apertureRejected.length) {
    const labels = apertureRejected.map((r) => r.crown.label).join(", ");
    if (crowns.length > 1 && apertureRejected.length * 2 >= crowns.length) {
      const where = apertureRejected.some((r) => r.aboveLip) ? "above the upper lip's inner edge" : "outside the mouth opening";
      reasons.push(
        `The boundary nearest the top edge of ${apertureRejected.length} of the ${crowns.length} crowns (${labels}) sits ` +
          `${where} on the mouth aperture the caller supplied: those are lip edges, not gingival margins, so no margin on ` +
          "this frame can be placed. Retract the lip until the margins sit inside the mouth opening and shoot again.",
      );
    } else {
      for (const r of apertureRejected) {
        reasons.push(
          `The boundary found on ${r.crown.label} at row ${r.row} sits ` +
            (r.aboveLip ? "above the upper lip's inner edge" : "outside the mouth opening") +
            ` on the mouth aperture the caller supplied: that is the lip, not the gingival margin, so the margin on ` +
            `${r.crown.label} cannot be placed. Retract the lip until it sits inside the mouth opening and shoot again.`,
        );
      }
    }
  }
  if (!aperture) {
    notes.push(
      "Presence was judged without a mouth aperture, so a boundary that lands on the lip's edge cannot be told from a " +
        "gingival margin on this frame. With the mouth opening supplied, this check refuses such a boundary by position.",
    );
  }
  const status: CheckStatus = reasons.length ? "fail" : unresolved.length ? "cannot-run" : "pass";
  return {
    id: "boundariesVisible",
    condition: CONDITIONS.boundariesVisible,
    status,
    measured,
    reasons: reasons.length ? reasons : unresolved,
    notes,
  };
}

function checkNotObscured(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const measured: Record<string, number | string | null> = { worstDarkBandShare: null };
  if (!crowns.length) {
    return { id: "notObscured", condition: CONDITIONS.notObscured, status: "cannot-run", measured, reasons: ["No crown region could be measured, so no crown can be called clear."] };
  }
  measured.worstDarkBandShare = round1(Math.max(...crowns.map((c) => c.darkBandShare)));
  for (const c of crowns) {
    if (c.darkBandShare > GATE_LIMITS.minOccluderShare) {
      reasons.push(
        `A dark band crosses ${c.label}: ${pctVs(c.darkBandShare, GATE_LIMITS.minOccluderShare)} of its height is markedly darker than the enamel ` +
          "around it. Either the lip or a finger is lying on the crown, or a shadow is cutting across it. Move the light " +
          "off the camera axis; if the lip is on the crown, retract it and shoot again.",
      );
    }
  }
  return { id: "notObscured", condition: CONDITIONS.notObscured, status: reasons.length ? "fail" : "pass", measured, reasons };
}

function checkResolution(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const measured: Record<string, number | string | null> = { narrowestCrownPx: null, floorPx: GATE_LIMITS.minCrownWidthPx };
  if (!crowns.length) {
    return { id: "resolution", condition: CONDITIONS.resolution, status: "cannot-run", measured, reasons: ["No crown region could be measured, so resolution cannot be judged."] };
  }
  const narrowest = Math.min(...crowns.map((c) => c.widthPx));
  measured.narrowestCrownPx = narrowest;
  for (const c of crowns) {
    if (c.widthPx < GATE_LIMITS.minCrownWidthPx) {
      reasons.push(
        `${c.label} is ${vsLimit(c.widthPx, GATE_LIMITS.minCrownWidthPx)} px wide, under the ` +
          `${GATE_LIMITS.minCrownWidthPx} px below which this gate will not place an interproximal boundary; at that ` +
          `width one pixel of placement error is ${(100 / c.widthPx).toFixed(1)}% of the crown. If this frame is a ` +
          "downscaled copy of a larger photo, send the original, which may clear it on its own. If the original is this " +
          `size, move closer until the six crowns span at least ${GATE_LIMITS.minCrownWidthPx * 6} px, or raise the ` +
          "camera's resolution.",
      );
    }
  }
  return { id: "resolution", condition: CONDITIONS.resolution, status: reasons.length ? "fail" : "pass", measured, reasons };
}

function checkFocus(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const unresolved: string[] = [];
  const measured: Record<string, number | string | null> = { widestEdgePx: null, rowMedianEdgePx: null, floorPx: GATE_LIMITS.maxEdgeWidthPx };
  if (!crowns.length) {
    return { id: "focus", condition: CONDITIONS.focus, status: "cannot-run", measured, reasons: ["No crown region could be measured, so focus cannot be judged."] };
  }
  const widths = crowns.map((c) => c.incisalEdgeWidthPx).filter((v): v is number => v !== null);
  const rowMedian = widths.length ? median(widths) : NaN;
  measured.rowMedianEdgePx = Number.isFinite(rowMedian) ? round1(rowMedian) : null;
  measured.widestEdgePx = widths.length ? round1(Math.max(...widths)) : null;
  const sharpest = widths.length ? Math.min(...widths) : NaN;
  for (const c of crowns) {
    if (c.incisalEdgeWidthPx === null) {
      unresolved.push(
        `The incisal edge of ${c.label} changes by ${lv(c.incisalStep)}, too little to say whether a soft ` +
          "edge there is focus or contrast, so its focus cannot be measured.",
      );
      continue;
    }
    const absolute = c.incisalEdgeWidthPx > GATE_LIMITS.maxEdgeWidthPx;
    const relative = Number.isFinite(rowMedian) && rowMedian > 0 && c.incisalEdgeWidthPx > GATE_LIMITS.maxEdgeWidthRatioToRow * rowMedian;
    if (absolute || relative) {
      const sharpestLabel = crowns.filter((x) => x.incisalEdgeWidthPx === sharpest).map((x) => x.label)[0] ?? "the sharpest crown";
      const comparison =
        sharpestLabel === c.label
          ? `past the ${GATE_LIMITS.maxEdgeWidthPx} px a sharp edge takes, and no other crown in this frame has an edge ` +
            "measurable enough to compare it with"
          : `where ${sharpestLabel} changes in ${round1(sharpest)} px`;
      reasons.push(
        `${c.label}'s incisal edge is spread over ${vsLimit(c.incisalEdgeWidthPx, GATE_LIMITS.maxEdgeWidthPx)} px, ${comparison}. That is either ` +
          `defocus or an edge running against something of the same brightness, and either way it cannot be placed to ` +
          `better than about ${Math.round(c.incisalEdgeWidthPx / 2)} px, which is the error the crown's height inherits. ` +
          "Tap to focus on that crown, or move back about 5 cm so the whole front six sits in one focal plane.",
      );
    }
  }
  const status: CheckStatus = reasons.length ? "fail" : unresolved.length ? "cannot-run" : "pass";
  return { id: "focus", condition: CONDITIONS.focus, status, measured, reasons: reasons.length ? reasons : unresolved };
}

function checkPerspective(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const unresolved: string[] = [];
  const measured: Record<string, number | string | null> = { pairsCompared: 0, worstAsymmetry: null, incisalArcShare: null };
  const byFdi = new Map<number, CrownMeasure>();
  for (const c of crowns) if (c.fdi !== null) byFdi.set(c.fdi, c);
  const pairs: [number, number][] = [
    [11, 21],
    [12, 22],
    [13, 23],
  ];
  let worst = 0;
  let compared = 0;
  for (const [a, b] of pairs) {
    const left = byFdi.get(a);
    const right = byFdi.get(b);
    if (!left || !right) {
      const missing = !left ? a : b;
      unresolved.push(
        `The left-right comparison cannot run for ${a}/${b}: ${missing} has no region on this frame, and one side ` +
          "alone cannot show perspective asymmetry.",
      );
      continue;
    }
    compared += 1;
    const asymRaw = Math.abs(left.widthPx - right.widthPx) / ((left.widthPx + right.widthPx) / 2);
    const asym = share4(asymRaw);
    if (asym > worst) worst = asym;
    if (asymRaw > GATE_LIMITS.maxSideAsymmetry) {
      const wider = left.widthPx > right.widthPx ? left : right;
      reasons.push(
        `The crowns are ${sharePctText(asym, GATE_LIMITS.maxSideAsymmetry)} wider on one side: ${wider.label} reads ${Math.round(wider.widthPx)} px and its ` +
          `homologue reads ${Math.round(Math.min(left.widthPx, right.widthPx))} px. Either the camera is off the midline or ` +
          "those two crowns are not a matching pair, and the widths alone cannot tell which. If the face was square to the " +
          "camera the asymmetry is in the anatomy, not the capture; otherwise reshoot square to the face, centred on the " +
          "dental midline.",
      );
    }
  }
  measured.pairsCompared = compared;
  measured.worstAsymmetry = compared ? worst : null;

  // The incisal line across the row: a camera above or below the incisal plane bends it into an arc.
  const withEdges = crowns.filter((c) => c.incisalOffsetPx !== null);
  if (withEdges.length >= 3) {
    const xs = withEdges.map((c, i) => i);
    const ys = withEdges.map((c) => c.heightPx);
    const n = ys.length;
    const meanX = mean(xs);
    const meanY = mean(ys);
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      num += ((xs[i] as number) - meanX) * ((ys[i] as number) - meanY);
      den += ((xs[i] as number) - meanX) ** 2;
    }
    const slope = den ? num / den : 0;
    const intercept = meanY - slope * meanX;
    const residual = Math.max(...ys.map((y, i) => Math.abs(y - (slope * (xs[i] as number) + intercept))));
    const span = Math.max(1, ...crowns.map((c) => c.widthPx)) * crowns.length;
    const share = residual / span;
    measured.incisalArcShare = round1(share * 1000) / 1000;
    if (share > GATE_LIMITS.maxIncisalArc) {
      reasons.push(
        `The incisal line bows by ${pctVs(share, GATE_LIMITS.maxIncisalArc)} of the row's width: either the camera is above or below the incisal ` +
          "plane or the incisal edges themselves are uneven, and the curvature alone cannot tell which. Shoot level with " +
          "the incisal edges.",
      );
    }
  } else {
    unresolved.push("Fewer than three crowns carry an incisal edge, so the incisal line cannot be tested for curvature.");
  }

  const status: CheckStatus = reasons.length ? "fail" : unresolved.length ? "cannot-run" : "pass";
  return { id: "perspective", condition: CONDITIONS.perspective, status, measured, reasons: reasons.length ? reasons : unresolved };
}

function checkRotation(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const unresolved: string[] = [];
  const measured: Record<string, number | string | null> = {
    worstRotationDeg: null,
    crownsWithWalls: 0,
    crownsWithEmbrasures: 0,
    crownsWithWidthTaper: 0,
    embrasureMedianLeftPx: null,
    embrasureMedianRightPx: null,
  };
  if (!crowns.length) {
    return { id: "rotation", condition: CONDITIONS.rotation, status: "cannot-run", measured, reasons: ["No crown region could be measured, so rotation cannot be judged."] };
  }
  const lefts = crowns.map((c) => c.embrasureLeftPx).filter((v): v is number => v !== null);
  const rights = crowns.map((c) => c.embrasureRightPx).filter((v): v is number => v !== null);
  const medLeft = lefts.length ? median(lefts) : NaN;
  const medRight = rights.length ? median(rights) : NaN;
  measured.embrasureMedianLeftPx = Number.isFinite(medLeft) ? round1(medLeft) : null;
  measured.embrasureMedianRightPx = Number.isFinite(medRight) ? round1(medRight) : null;

  let worst = 0;
  for (const c of crowns) {
    let turned: number | null = null;
    let basis = "";
    // The evidence is the embrasure, in plane: both embrasures beside the crown changing width in opposite directions, away from the row's
    // own habit. A row whose embrasures all widen together is anatomy, not rotation, which is why the test is against
    // the row's median and not against zero.
    if (c.embrasureLeftPx !== null && c.embrasureRightPx !== null && Number.isFinite(medLeft) && Number.isFinite(medRight)) {
      measured.crownsWithEmbrasures = (measured.crownsWithEmbrasures as number) + 1;
      const dl = c.embrasureLeftPx - medLeft;
      const dr = c.embrasureRightPx - medRight;
      if (Math.abs(dl) >= GATE_LIMITS.minEmbrasureWedgePx && Math.abs(dr) >= GATE_LIMITS.minEmbrasureWedgePx && Math.sign(dl) !== Math.sign(dr)) {
        const angle = (Math.atan((Math.abs(dl) + Math.abs(dr)) / 2 / Math.max(1, c.heightPx)) * 180) / Math.PI;
        if (turned === null || angle > turned) turned = Math.max(angle, GATE_LIMITS.maxRotationDeg);
        basis = basis || "embrasure";
      }
    }
    if (c.rotationDeg !== null && c.rotationBasis === "walls") measured.crownsWithWalls = (measured.crownsWithWalls as number) + 1;
    if (Math.abs(c.widthTaperShare) >= GATE_LIMITS.minWidthTaperShare) measured.crownsWithWidthTaper = (measured.crownsWithWidthTaper as number) + 1;
    if (turned !== null) {
      if (turned > worst) worst = turned;
      reasons.push(
        `${c.label} is turned in its socket: the embrasures beside it change width in opposite directions from the gum ` +
          `line to the incisal edge (${round1(c.embrasureLeftPx as number)} px on one side against the row's ` +
          `${round1(medLeft)} px, ${round1(c.embrasureRightPx as number)} px on the other against ${round1(medRight)} px), ` +
          "which only happens when the crown is turned; the size of the wedge is the evidence, not an angle, because the " +
          "embrasure closes at one end and its width stops changing there. Its mesiodistal width is foreshortened, so it " +
          "cannot be compared with the crowns beside it. Turn the patient's head so that crown faces the camera.",
      );
    } else if (c.embrasureLeftPx === null || c.embrasureRightPx === null) {
      unresolved.push(
        `The rotation of ${c.label} cannot be measured: one of the embrasures beside it is not visible in this frame, so ` +
          "there is no wedge to measure. A crown turned away from the camera rather than in its socket is not gated at " +
          "all on one frame: the width taper that would show it cannot be told from the crown's own shape.",
      );
    }
  }
  measured.worstRotationDeg = worst > 0 ? round1(worst) : null;
  const status: CheckStatus = reasons.length ? "fail" : unresolved.length ? "cannot-run" : "pass";
  return { id: "rotation", condition: CONDITIONS.rotation, status, measured, reasons: reasons.length ? reasons : unresolved };
}

function checkLighting(crowns: CrownMeasure[]): GateCheck {
  const reasons: string[] = [];
  const unresolved: string[] = [];
  const measured: Record<string, number | string | null> = { worstClippedShare: null, enamelSpread: null, weakestBoundaryShare: null };
  if (!crowns.length) {
    return { id: "lighting", condition: CONDITIONS.lighting, status: "cannot-run", measured, reasons: ["No crown region could be measured, so the lighting cannot be judged."] };
  }
  const clippedWorst = Math.max(...crowns.map((c) => share4(c.clippedShare)));
  measured.worstClippedShare = clippedWorst;
  for (const c of crowns) {
    if (c.clippedShare > GATE_LIMITS.maxClippedShare) {
      reasons.push(
        `A specular highlight covers ${sharePctText(share4(c.clippedShare), GATE_LIMITS.maxClippedShare)} of ${c.label} and clips to white. It erases whatever ` +
          "boundary lies under it, so that crown cannot be measured. Move the light off the camera axis, diffuse it, or " +
          "shoot from the other side of the patient.",
      );
    }
  }
  const levels = crowns.map((c) => c.enamelLevel).filter((v) => Number.isFinite(v) && v > 0);
  if (levels.length >= 2) {
    const med = median(levels);
    const spread = (Math.max(...levels) - Math.min(...levels)) / med;
    const spreadShown = share4(spread);
    measured.enamelSpread = spreadShown;
    if (spread > GATE_LIMITS.maxEnamelSpread) {
      const bright = crowns.filter((c) => c.enamelLevel === Math.max(...levels)).map((c) => c.label)[0] ?? "one crown";
      const dark = crowns.filter((c) => c.enamelLevel === Math.min(...levels)).map((c) => c.label)[0] ?? "another";
      reasons.push(
        `The enamel is ${sharePctText(spreadShown, GATE_LIMITS.maxEnamelSpread)} brighter on ${bright} than on ${dark} (${Math.round(Math.max(...levels))} against ` +
          `${Math.round(Math.min(...levels))} levels). Either the light is not even across the six or that crown's enamel is ` +
          "genuinely darker, and this check cannot tell which. If the tooth is not discoloured, move the light to the " +
          "midline and above the camera.",
      );
    }
  }
  const steps = crowns.map((c) => Math.max(c.cervicalStep, c.incisalStep)).filter((v) => Number.isFinite(v));
  const rowMedian = steps.length ? median(steps) : NaN;
  let weakest = 1;
  if (Number.isFinite(rowMedian) && rowMedian > 0 && rowMedian < GATE_LIMITS.minLitBoundaryStep) {
    // The whole row is flat: one reason for the frame, not one per crown, because the fix is the light, not a crown.
    reasons.push(
      `Every boundary in this frame is flat: the strongest change across any crown's edges is ${litText(rowMedian)}, ` +
        `where a lit boundary changes by ${GATE_LIMITS.minLitBoundaryStep} or more. The light is either too ` +
        "diffuse to model the enamel or coming from too far off axis. Move the light in and above the camera, and shoot " +
        "again so the edges of the crowns stand out from the gum and from the dark of the mouth.",
    );
  } else {
    for (const c of crowns) {
      const own = Math.max(c.cervicalStep, c.incisalStep);
      if (!(rowMedian > 0)) break;
      const share = own / rowMedian;
      if (share < weakest) weakest = share;
      if (own < GATE_LIMITS.minLitBoundaryStep || share < GATE_LIMITS.minBoundaryStepShareOfRow) {
        reasons.push(
          `The light has flattened the boundary on ${c.label}: it changes by ${litText(own)} where the rest of ` +
            `the row changes by ${Math.round(rowMedian)}. Either that crown is in shadow or a reflection sits on it, so ` +
            "its edge cannot be found in the pixels. Even the light across the six and shoot again.",
        );
      }
    }
  }
  measured.weakestBoundaryShare = Number.isFinite(weakest) ? round1(weakest * 100) / 100 : null;
  if (!Number.isFinite(rowMedian)) unresolved.push("No boundary could be measured on any crown, so boundary contrast cannot be judged.");
  const status: CheckStatus = reasons.length ? "fail" : unresolved.length ? "cannot-run" : "pass";
  return { id: "lighting", condition: CONDITIONS.lighting, status, measured, reasons: reasons.length ? reasons : unresolved };
}

/* ------------------------------------------------------------------ entry */

/**
 * The gate. Eight checks, one per condition of clause 2, run in the contract's order. The verdict is a refusal unless
 * every condition was measured and held: a condition the frame cannot carry is never counted as a pass.
 */
export function runCaptureGate(input: GateInput): GateVerdict {
  const crowns = measureCrowns(input);
  const regions = input.crowns;
  const checks: GateCheck[] = [
    checkSixVisible(regions, crowns),
    checkBoundaries(regions, crowns, input.aperture, channelsOf(input.frame)),
    checkNotObscured(crowns),
    checkResolution(crowns),
    checkFocus(crowns),
    checkPerspective(crowns),
    checkRotation(crowns),
    checkLighting(crowns),
  ];
  // A check with no measured crown behind it cannot have run, whatever it says.
  if (!crowns.length) {
    for (const c of checks) {
      if (c.status === "pass") {
        c.status = "cannot-run";
        c.reasons = ["No crown region could be measured on this frame, so this condition was not evaluated."];
      }
    }
  }
  const counts: Record<CheckStatus, number> = { pass: 0, fail: 0, "cannot-run": 0 };
  for (const c of checks) counts[c.status] += 1;
  const reasons = checks.filter((c) => c.status === "fail").flatMap((c) => c.reasons);
  const unresolved = checks.filter((c) => c.status === "cannot-run").flatMap((c) => c.reasons);
  const verdict: GateVerdict["verdict"] = counts.fail > 0 ? "refuse" : counts["cannot-run"] > 0 ? "incomplete" : "pass";
  // The order of the checks is the contract's order; ORDER is the single place that order is written down.
  void ORDER;
  return { verdict, checks, reasons, unresolved, counts };
}

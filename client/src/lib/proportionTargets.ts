/**
 * The width-to-height targets the drawing uses, as named objects that carry their own source and their own scope.
 *
 * Why this exists: 0.78 was a bare constant in two files. A bare number cannot say which teeth it governs, where it came
 * from, or whether anyone has checked it against our patients, so a reader could only guess. Both are now one object per
 * target, and the constants that used to be literals read their value from here.
 *
 * What these are NOT: anatomy, and not detection priors. detectionPriors already carries the natural central at 0.86 to
 * 0.92 (gallucci2003) and labels the 0.78 to 0.82 band a design score. A target is what a design aims at, and the panel
 * says so wherever it prints one.
 *
 * SCOPE, and one thing that is still open. The 0.78 below is the CENTRAL's target. The drawing does not yet use a
 * separate side target: anchorOutline derives every crown height from the central height times HEIGHT_RATIO
 * [0.93, 0.96, 1, 1, 0.96, 0.93], which is a height ratio, not a width/height ratio. Applying the side value below
 * directly would put the lateral at 7.0 / 0.73 = 9.6 mm and the canine at 9.0 / 0.73 = 12.3 mm against a carving
 * specification of 9.0 mm and 10.0 mm, so it would change the drawn outlines and make the canine longer than the
 * textbook crown. That is a geometry decision with a number in front of it, not a rename, so this pass did not take it.
 */

import { CITATIONS } from "./detectionPriors";

export type ToothKind = "central" | "lateral" | "canine";

export interface ProportionTarget {
  /** width / height, as a design aims at it */
  readonly value: number;
  /** the teeth this target governs. Nothing outside this list may read the value. */
  readonly appliesTo: readonly ToothKind[];
  readonly label: string;
  readonly source: string;
  readonly evidence: "design-target" | "anatomic-population";
  /** Whether this value has been checked against Egyptian patients. */
  readonly checkedForEgyptianPatients: boolean;
  readonly note: string;
}

/**
 * The central's target. A named, editable target: change `value` here and both the design constant and the anchor
 * drawing move with it, which is the point of it being one object.
 */
export const CENTRAL_W_OVER_H_TARGET: ProportionTarget = {
  value: 0.78,
  appliesTo: ["central"],
  label: "central incisor width / height target",
  source: CITATIONS.bukhary2012,
  evidence: "design-target",
  checkedForEgyptianPatients: false,
  note:
    "A design target for the central incisor only: not anatomy and not a detection prior (detectionPriors carries the " +
    "natural central at 0.86 to 0.92). NOT checked against Egyptian patients: the PubMed search behind our reference set " +
    "found no Egyptian crown-proportion norms, which is an absence of evidence, not evidence of a match.",
};

/**
 * The value cited for the laterals and canines. Anatomic unworn crowns, ~0.73. Recorded here so the drawing's open
 * decision has its number and its source in one place; no code reads it yet (see the header).
 */
export const SIDE_W_OVER_H_TARGET: ProportionTarget = {
  value: 0.73,
  appliesTo: ["lateral", "canine"],
  label: "lateral and canine width / height, anatomic unworn",
  source: CITATIONS.gallucci2003,
  evidence: "anatomic-population",
  checkedForEgyptianPatients: false,
  note:
    "Anatomic unworn crowns, not clinical crowns, and not a design target. Recorded, not applied: see the header on why " +
    "applying it to the drawn heights is a geometry decision. The same figure appears as R02 in the dental_kb reference " +
    "package's population table, transcribed from abstracts only.",
};

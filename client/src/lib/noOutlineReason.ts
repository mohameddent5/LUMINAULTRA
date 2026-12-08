/**
 * The two sentences for a tooth with no traced outline, one per state, used by every surface that has to explain why no
 * width is measured for it.
 *
 * Before this, the same tooth was described three ways: "not detected: there is no traced outline for it" in the resolved
 * values, "not found" in the report's width cell (false for a tooth that was found, has a box and a traced row), and "the
 * outline has no row with two edges" in the table, which names a geometry fault instead of a missing outline.
 *
 * The two states are different and the app can tell them apart: a slot the finder put a box in, whose contour then failed to
 * trace, and a slot with nothing detected in it at all. The first means the photo or the segmentation failed on a tooth that
 * is there; the second means there may be nothing to find, so its sentence does not assert that a tooth exists.
 *
 * "The outline did not trace" covers every way maskContour (autoDesign.ts:200) comes back empty for a box it was given: fewer
 * than 40 lit pixels (:207), a boundary under 12 points (:225), and under 8 points after the decimation (:227), the RDP pass
 * (:235) and two Chaikin rounds (:236-239) at :255. It also returns null at :201 with no image and :211 with no seed pixel,
 * which are no mask at all rather than a trace failure. One sentence covers the three trace failures because they are one
 * state for the dentist: the outline is not there and the width cannot be measured.
 *
 * The action is a reshoot, and it is the only one offered, because it is the only one that produces a width: the contour
 * editor can insert an outline into a traced row, but that outline goes to setManualAdds / setManualContours, which only
 * designDraw reads, so nothing measures it. Offering a re-mark here would promise a measurement the app cannot deliver from it.
 */

/** The action that exists in both states: a reshoot is what can produce a width. */
export const NO_OUTLINE_FIX = "A reshoot with the whole crown in frame is what can produce one.";

/** With the tooth named, for surfaces that know which tooth they are talking about. `boxed` is the design tooth's own fact. */
export function noOutlineReason(fdi: number, boxed: boolean): string {
  return boxed
    ? `tooth ${fdi}: the outline did not trace on this photo, so there is no width to measure. ${NO_OUTLINE_FIX}`
    : `tooth ${fdi}: nothing was detected in this slot, so there is no outline and no width to measure. If a tooth is there, ${NO_OUTLINE_FIX.charAt(0).toLowerCase()}${NO_OUTLINE_FIX.slice(1)}`;
}

/** Without a tooth number, for a row that only knows the geometry failed. */
export function noOutlineReasonBare(boxed: boolean): string {
  return boxed
    ? `the outline did not trace on this photo, so there is no width to measure. ${NO_OUTLINE_FIX}`
    : `nothing was detected in this slot, so there is no outline and no width to measure. If a tooth is there, ${NO_OUTLINE_FIX.charAt(0).toLowerCase()}${NO_OUTLINE_FIX.slice(1)}`;
}

/**
 * The one sentence for a tooth that has no traced outline, used by every surface that has to explain why no width is
 * measured for it.
 *
 * Before this, the same tooth was described three ways: "not detected: there is no traced outline for it" in the resolved
 * values, "not found" in the report's width cell (false for a tooth that was found, has a box and a traced row), and "the
 * outline has no row with two edges" in the table, which names a geometry fault instead of a missing outline. A refusal has
 * to name what to fix, and two surfaces must not give different reasons for one tooth.
 *
 * The advice is the same for both sub-cases the resolver cannot tell apart: an outline that did not trace, and a slot with
 * no box at all. In both, re-marking the outline or reshooting with the whole crown in frame is the action.
 */
export const NO_OUTLINE_FIX = "Re-mark the outline, or reshoot with the whole crown in frame.";

/** With the tooth named, for surfaces that know which tooth they are talking about. */
export function noOutlineReason(fdi: number): string {
  return `tooth ${fdi}: no traced outline, so there is no width to measure. ${NO_OUTLINE_FIX}`;
}

/** Without a tooth number, for a row that only knows the geometry failed. */
export function noOutlineReasonBare(): string {
  return `no traced outline, so there is no width to measure. ${NO_OUTLINE_FIX}`;
}

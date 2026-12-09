/**
 * Whether the region a tooth's label was drawn on is that tooth at all.
 *
 * WHY THIS IS AT THE LABEL AND NOT DOWNSTREAM. On clinical-sample the upper left lateral is not visible: the
 * lip covers that part of the arch and the label was empty. The segmenter filled it with the nearest bright
 * region, a mandibular incisor, and that region then carried the upper lateral's number into every
 * measurement downstream. Three separate rules had to discover the lie for themselves: the width rule
 * refused it for having no contact with either neighbour, the incisal rule for having no edge, the margin
 * rule for having no margin. A component that cannot say a tooth is not present will always invent one, and
 * it will invent it out of whatever is nearest.
 *
 * THE TEST, and it is adjacency because position is not enough. On clinical-sample the region labelled 22
 * sits only 0.40 of a crown below the median of the other teeth, because a close-up from below brings the
 * mandibular incisors up near the upper incisal edges, so a vertical test passes it. What a wrong region
 * cannot do is sit in the arch:
 *
 *   overlap    two adjacent crowns share a boundary, not an area. A region that shares more than the limit
 *              with a neighbour is not that neighbour's neighbour: it is either covering the neighbour or
 *              standing where the neighbour is.
 *   clearance  a crown in the arch touches the crown next to it. A region that stands clear of every
 *              neighbour by more than the limit is not adjacent to anything, so it is not where the label
 *              says it is.
 *
 * BOTH are required for the verdict, and that is deliberate. Clearance alone fires on a real tooth whose
 * outline merely stops short of its contact, which is a width fault the width rule already names, not an
 * absent tooth. Overlap alone fires on a tooth whose outline runs over its neighbour, which is a
 * segmentation fault on a tooth that is there. A region that both shares area with a neighbour and stands
 * clear of the one it must touch is not in the arch at all.
 *
 * THE LIMIT is the larger of three times the frame's own habit and a quarter of the tooth's own width. The
 * frame's habit is measured, not assumed: on 20261207 the outlines overlap everywhere, 12 and 11 sharing 31
 * columns, so an absolute threshold would call that frame broken for a habit it has on every pair.
 *
 * THE WORD IS NOT VERIFIED, NOT ABSENT. This geometry can reject a bright region as a given tooth; it cannot
 * tell whether the tooth is missing, hidden behind the lip, or simply not found. Those three lead a dentist to
 * different actions and none of them is a claim that the patient has no tooth there. So the verdict reads
 * "upper 22 outline not confirmed on this photograph": the app withholds that tooth's values, does not renumber its
 * neighbours, and asks the dentist to verify the area or retake if the crown is not visible. "Absent" is
 * reserved for a finding a dentist confirms, and never comes from this test.
 *
 * A VERDICT THAT RESTS INSIDE ITS OWN RESOLUTION IS NOT A VERDICT. When either half falls within one pixel
 * of its limit, the answer is undetermined and says which half was close and by how much. On img1 the region
 * labelled 22 stands 6 columns clear of 21 against a 5.75-column limit on a 23-column-wide tooth at 192x128:
 * the arithmetic says present and the arithmetic is a quarter of a pixel wide, so the honest answer is that
 * this frame cannot tell. Reporting present there would be confidence borrowed from a rounding.
 *
 * WHAT THIS DOES NOT CATCH, stated so nobody reads the verdict as complete: a label filled with a region
 * that is nowhere near the arch at all, overlapping nothing and clear of nothing, passes both halves. That
 * case needs the region's own identity checked, which this test does not do. It is a known boundary rather
 * than an open hole, because such a region has no incisal line, no gum margin and no contact on either side,
 * so the three measurement rules each refuse it downstream. This test is the first line, not the only one.
 */

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface PresenceNeighbour {
  fdi: number;
  box: Box;
}

export interface PresenceInput {
  fdi: number;
  box: Box;
  /** neighbours that carry an outline in this frame */
  neighbours: PresenceNeighbour[];
  /** the largest absolute horizontal overlap among the frame's other adjacent pairs */
  frameBaseline: number;
}

export type PresenceState = "present" | "not_verified" | "undetermined";

export interface ToothPresence {
  fdi: number;
  state: PresenceState;
  reason: string | null;
  /** largest number of columns shared with a neighbour, 0 when none */
  sharedCols: number;
  /** largest number of columns standing clear of a neighbour, 0 when none */
  clearCols: number;
  /** the limit both are compared against, printed so the verdict can be checked */
  limitCols: number;
}

const round = (v: number) => Math.round(v);

/** The name a dentist reads: quadrant and number, as in "upper 22". */
export function toothName(fdi: number): string {
  const q = Math.floor(fdi / 10);
  const name = q === 1 ? "upper right" : q === 2 ? "upper left" : q === 3 ? "lower left" : "lower right";
  return `${name} ${fdi}`;
}

/** Signed horizontal overlap: positive is columns shared, negative is columns clear. */
export function overlapCols(a: Box, b: Box): number {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
}

export function toothPresence(input: PresenceInput): ToothPresence {
  const ownWidth = input.box.x1 - input.box.x0;
  const limit = Math.max(3 * input.frameBaseline, 0.25 * ownWidth);
  let shared = 0;
  let clear = 0;
  let sharedWith: number | null = null;
  let clearOf: number | null = null;
  for (const n of input.neighbours) {
    const o = overlapCols(input.box, n.box);
    if (o > shared) {
      shared = o;
      sharedWith = n.fdi;
    }
    if (-o > clear) {
      clear = -o;
      clearOf = n.fdi;
    }
  }
  const shares = shared > limit;
  const standsClear = clear > limit;
  const base = { fdi: input.fdi, sharedCols: round(shared), clearCols: round(clear), limitCols: round(limit) };
  // one pixel of resolution either side of the limit: the verdict would be decided by rounding
  const sharedNear = Math.abs(shared - limit) <= 1;
  const clearNear = Math.abs(clear - limit) <= 1;
  if (sharedNear || clearNear) {
    const which = [sharedNear ? `overlap ${round(shared)} against ${limit.toFixed(2)}` : null, clearNear ? `clearance ${round(clear)} against ${limit.toFixed(2)}` : null]
      .filter(Boolean)
      .join(" and ");
    return {
      ...base,
      state: "undetermined",
      reason: `${toothName(input.fdi)} undetermined on this photograph: the region labelled ${input.fdi} sits inside one pixel of the limit on ${which}, so this frame cannot tell whether it is that tooth. The verdict is withheld rather than rounded into one`,
    };
  }
  if (shares && standsClear) {
    return {
      ...base,
      state: "not_verified",
      reason:
        `${toothName(input.fdi)} outline not confirmed on this photograph: the region carrying that label shares ` +
        `${round(shared)} columns with ${sharedWith}, more than the ${round(limit)}-column limit, and stands ` +
        `${round(clear)} columns clear of ${clearOf} where it would have to touch it. A crown in the arch ` +
        `shares a boundary with its neighbours, not an area, and does not stand clear of the one it must ` +
        `touch. This says the region is not that tooth; it does not say the tooth is missing. Withhold this ` +
        `tooth's values, keep the neighbours' numbers, and ask the dentist to verify the area or retake if ` +
        `the crown is not visible`,
    };
  }
  return { ...base, state: "present", reason: null };
}

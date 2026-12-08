/**
 * THE IDENTITY GATE ON NAMING, separate from every measurement gate.
 *
 * Why it exists: autoDesign names a contour by its position in the row, `fdi = (side === "R" ? 10 : 20) + slot + 1`, and
 * nothing checked that the contour could be the tooth that position implies. On clinical-sample the loop therefore named the
 * upper left lateral "22" for a contour 101 px wide beside a 223 px central, which is 0.45 of the central where the lateral
 * reference is 0.76, and that same contour shares 69 px of its span with the contour the loop calls 23. The design panel drew
 * nothing for that tooth (its width tier is "none"), so the report's text named a tooth the report's picture refused to draw,
 * and the name is the part a dentist reads.
 *
 * This is a REFUSAL, not a measurement. It adds no signal to the pipeline and no number to the page: it stops an assertion the
 * code was already making. The owner has stopped new signals until a capture protocol exists, and a gate on a name stays on the
 * right side of that line because it can only take words away.
 *
 * Two tests, both computed from what the naming loop already has in scope:
 *   1. OVERLAP. Neighbouring contours may not share more than CONTACT_OVERLAP_SHARE of the narrower crown's span. Two
 *      neighbouring crowns meet at a contact; they do not cover each other. A contour that shares most of its span with the
 *      contour beside it is one crown claimed twice, and neither claim can be trusted.
 *   2. WIDTH PLAUSIBILITY FOR THE SLOT. The contour's own measured width must be inside
 *      [WIDTH_SHARE_FLOOR, WIDTH_SHARE_CEILING] of the width the reference ratios give that slot, anchored on the frame's own
 *      measured centrals. A contour far from the width its position implies is not the tooth that position implies.
 *
 * THE THRESHOLDS ARE CHOSEN, BRACKETED BY THIS FRAME, AND WRITTEN DOWN BEFORE THE CODE WAS RUN. clinical-sample's own numbers
 * (contour spans in source pixels, from the contours on disk at a17eb0b):
 *
 *   right  14 w71 | 13 w130 | 12 w127 | 11 w216      left  21 w223 | 22 w101 | 23 w148
 *   adjacent overlaps: every neighbouring pair except one shares 0 px (21 ends at 968, 22 begins at 1017; 22 ends at 1118,
 *   23 begins at 1049). The one pair, 22 and 23, shares 69 px, which is 0.68 of the narrower crown's 101 px.
 *
 *   OVERLAP. 0.15 of the narrower crown sits above the frame's 0 px for every other adjacent pair and below its 0.68 for the
 *   pair under test: 69 px against a 15 px limit on that contour. It is chosen, and it is not derived from a distribution of
 *   contact overlaps; the frame brackets it from both sides and nothing else in the set does.
 *
 *   WIDTH. The lateral reference is 0.75 x the central anchor, and on this frame the anchor is the mean of the two detected
 *   centrals, (216 + 223) / 2 = 219.5 px, so the lateral reference is 164.6 px. The frame's own legitimate lateral, 12 at
 *   127 px, measures 0.77 of it; the contour in 22's slot, 101 px, measures 0.61. A floor of 0.70 sits between them with 0.07 of
 *   headroom to the legitimate lateral and 0.09 to the refused contour. This is a single frame's bracket, not
 *   a distribution: on a frame where the laterals read narrower, the floor refuses a lateral that is real. That is the price of
 *   a floor that is written down, and it is why the refusal names the slot and the two numbers rather than staying silent.
 *
 *   The ceiling, 1.40, is not new: it is the tolerance the own-fit rule already applies (autoDesign's "within 40% of the ladder
 *   width"), restated here so that a contour the ladder already rejects is not named either.
 *
 * IDENTITY IS WEAKER THAN MEASUREMENT QUALITY. The gate never reads a width tier. On this frame 12 is tier "partial" and must
 * stay nameable, because a dentist knows which tooth is which even when its width is unverified; 22 is tier "none" and must not
 * be named. Gating on the verified tier would refuse almost every tooth and leave the report naming nothing.
 */

export interface ContourSpan {
  /** the contour's own horizontal extent in the frame's pixels */
  x0: number;
  x1: number;
}

export interface GateNeighbour {
  /** the FDI the neighbouring slot would carry, so a refusal can name the contour it collides with */
  slotFdi: number;
  span: ContourSpan;
}

export interface NameGateInput {
  /** the FDI this slot's position implies; carried so the refusal can name the position */
  slotFdi: number;
  /** the contour's own measured width in pixels (det.mw, or det.bw when the caller predates that field) */
  widthPx: number;
  /** the width the reference ratios give this slot, in the same pixels */
  refPx: number;
  span: ContourSpan;
  /** adjacent contours only: the slots either side on the same side, plus the other central for slot 0 */
  neighbours: GateNeighbour[];
}

export type NameGateResult =
  | { ok: true }
  | {
      ok: false;
      code: "overlap" | "width" | "overlap_and_width";
      /** the largest overlap against any adjacent contour, px, with the contour it collides with */
      overlapPx: number;
      overlapWith: number | null;
      /** that overlap as a share of the narrower of the two crowns */
      overlapShare: number;
      /** this contour's width as a share of the width its slot's reference gives */
      widthShare: number;
    };

/** Share of the narrower crown's span that two adjacent contours may share before both are refused. Chosen, bracketed by clinical-sample: 0 px on every other adjacent pair, 0.68 on the pair under test. */
export const CONTACT_OVERLAP_SHARE = 0.15;

/** Floor on a contour's width as a share of the width its slot's reference gives. Chosen, bracketed by clinical-sample: 0.77 for the frame's legitimate lateral, 0.61 for the contour in 22's slot. */
export const WIDTH_SHARE_FLOOR = 0.7;

/** Ceiling on the same share. The own-fit rule's existing 40% tolerance, so the gate never refuses what the ladder already accepts on the wide side. */
export const WIDTH_SHARE_CEILING = 1.4;

/** Pixels two spans share horizontally. The crown widths this gate compares are horizontal extents, so the overlap it measures is the same quantity. */
export const spanOverlapPx = (a: ContourSpan, b: ContourSpan) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));

export function nameGate(i: NameGateInput): NameGateResult {
  let worst = { px: 0, with: null as number | null, share: 0 };
  const ownWidth = i.span.x1 - i.span.x0;
  for (const n of i.neighbours) {
    const px = spanOverlapPx(i.span, n.span);
    const narrower = Math.min(ownWidth, n.span.x1 - n.span.x0);
    const share = narrower > 0 ? px / narrower : 0;
    // the largest share decides, so the refusal names the contour that is actually claimed twice
    if (share > worst.share) worst = { px, with: n.slotFdi, share };
  }
  const widthShare = i.refPx > 0 ? i.widthPx / i.refPx : Number.NaN;
  const badOverlap = worst.share > CONTACT_OVERLAP_SHARE;
  const badWidth = !(widthShare >= WIDTH_SHARE_FLOOR && widthShare <= WIDTH_SHARE_CEILING);
  if (!badOverlap && !badWidth) return { ok: true };
  return {
    ok: false,
    code: badOverlap && badWidth ? "overlap_and_width" : badOverlap ? "overlap" : "width",
    overlapPx: worst.px,
    overlapWith: worst.with,
    overlapShare: worst.share,
    widthShare,
  };
}

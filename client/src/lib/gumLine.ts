/**
 * Gum-line consistency from the outlines we already have.
 *
 * Measured, Dec 1: a colour search above the tooth mask (looking for the enamel-to-gum change) finds the lip on most
 * teeth, not the gum, and the mask's own top edge is already the gum boundary on the teeth where the gum is visible
 * (dev photos ex2 and ex6: the search lands 1 px above the mask top on every tooth). So the gum line is not a detection
 * problem: the mask top IS the gum line where it can be seen.
 *
 * What is not reliable is that top edge as a LINE. On the dev photos the mask tops deviate from a straight fit by 13 to
 * 91 px (ex3 13, ex2 19, ex6 22, ex4 55, ex5 91), which on a small tooth is most of the crown height. This module turns
 * that deviation into one number a report can act on, so a crown height or a width/height ratio built on an uneven gum
 * line is labelled instead of presented as measured.
 *
 * Nothing here changes a tooth, a measurement or a drawing. It names a contradiction.
 */

export interface GumTooth {
  /** centre x in the same space as the other teeth */
  cx: number;
  /** top of the tooth mask (the gum side) */
  yTop: number;
  /** tooth mask height */
  bh: number;
}

export interface GumLineCheck {
  n: number;
  /** largest distance of any tooth's mask top from the straight fit through all of them, in px */
  maxResidPx: number;
  /** the same, as a share of the median tooth height (so it does not depend on photo size) */
  residShare: number;
  /** false when the tops do not form a usable line */
  ok: boolean;
  label: string;
}

/** A gum line is usable when every top sits within this share of a median tooth height of the straight fit. */
export const GUM_RESID_MAX_SHARE = 0.35;
/** Fewer teeth than this and a line cannot be judged at all. */
export const GUM_MIN_TEETH = 3;

export function gumLineCheck(teeth: GumTooth[]): GumLineCheck | null {
  if (teeth.length < GUM_MIN_TEETH) return null;
  const heights = teeth.map((t) => t.bh).sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 1;
  const n = teeth.length;
  const mx = teeth.reduce((a, t) => a + t.cx, 0) / n;
  const my = teeth.reduce((a, t) => a + t.yTop, 0) / n;
  const sxy = teeth.reduce((a, t) => a + (t.cx - mx) * (t.yTop - my), 0);
  const sxx = teeth.reduce((a, t) => a + (t.cx - mx) ** 2, 0);
  const k = sxx ? sxy / sxx : 0;
  const maxResidPx = Math.max(...teeth.map((t) => Math.abs(t.yTop - (my + k * (t.cx - mx)))));
  const residShare = maxResidPx / medH;
  const ok = residShare <= GUM_RESID_MAX_SHARE;
  const pct = Math.round(residShare * 100);
  const label = ok
    ? `Gum line: the tooth tops follow a line across the row (largest deviation ${Math.round(maxResidPx)} px, ${pct}% of a tooth height).`
    : `Gum line does not follow a line across the row: the tooth tops deviate by up to ${Math.round(maxResidPx)} px, ${pct}% of a tooth height. Crown height and the width/height ratio are not reliable on this photo; check the gum side of the outlines by eye before using them.`;
  return { n, maxResidPx, residShare, ok, label };
}

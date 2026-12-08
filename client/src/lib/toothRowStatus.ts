/**
 * What a dentist reads in one row of the per-tooth table, and why a cell is blank when it is.
 *
 * THE RULE THIS MODULE ENFORCES: a number is printed only where the thing behind it was measured, and where it
 * was not, the cell says what is missing and what to look at. A number with no flag beside it is the one
 * failure a dentist cannot detect from the screen, so nothing here falls back to a neighbouring value, a box,
 * or a default.
 *
 * WIDTH. The width is the widest span between the crown's two boundaries over the rows both were read on,
 * measured on the outline's own edges. It is a crown width only where BOTH boundaries are interproximal
 * contacts, which means the rows where this crown and the one beside it actually touch (contacts.ts,
 * contactRowsBetween). Where a side is an open embrasure the distance across it is a visible span, not a
 * crown width, and the row prints no width and names the side.
 *
 * The quadrant decides which side is mesial: mesial faces the midline, which is image-right for quadrants 1
 * and 4 and image-left for quadrants 2 and 3.
 */
import { contactRowsBetween, type Pt } from "./contacts";

export interface SideBoundary {
  side: "mesial" | "distal";
  /** rows on which this crown and its neighbour on that side touch */
  rows: number;
  /** rows on which both outlines had an edge to compare */
  sharedRows: number;
  isContact: boolean;
  /** dentist-facing reason when the side is not a contact, null when it is */
  reason: string | null;
}

export interface OutlineWidth {
  widthPx: number | null;
  /** rows both boundaries were read on: the denominator of the widest span */
  rows: number;
  rowRange: string | null;
  mesial: SideBoundary;
  distal: SideBoundary;
  reason: string | null;
}

/** The widest span of one outline over its rows, with the count and the row range. */
export function widestSpanOf(poly: Pt[]): { widthPx: number; rows: number; rowRange: string } | null {
  if (poly.length < 3) return null;
  const ys = poly.map((p) => p.y);
  const y0 = Math.ceil(Math.min(...ys));
  const y1 = Math.floor(Math.max(...ys));
  let best = -1;
  let count = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let row = y0; row <= y1; row++) {
    const xs: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k];
      const q = poly[(k + 1) % poly.length];
      if ((p.y <= row && q.y > row) || (q.y <= row && p.y > row)) xs.push(p.x + ((row - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    if (xs.length < 2) continue;
    const span = Math.max(...xs) - Math.min(...xs);
    count++;
    lo = Math.min(lo, row);
    hi = Math.max(hi, row);
    if (span > best) best = span;
  }
  if (count === 0) return null;
  return { widthPx: Math.round(best), rows: count, rowRange: `rows ${lo}-${hi}` };
}

const sideWord = (s: "mesial" | "distal") => s;

function sideBoundary(
  side: "mesial" | "distal",
  own: Pt[],
  neighbour: Pt[] | undefined,
  neighbourIsLeft: boolean,
  touchPx: number,
): SideBoundary {
  if (!neighbour) {
    return {
      side,
      rows: 0,
      sharedRows: 0,
      isContact: false,
      reason: `no outline was traced for the neighbour on the ${sideWord(side)} side, so there is no boundary there to measure across`,
    };
  }
  const rows = contactRowsBetween(neighbourIsLeft ? neighbour : own, neighbourIsLeft ? own : neighbour, touchPx);
  const ownYs = own.map((p) => p.y);
  const nbYs = neighbour.map((p) => p.y);
  const shared = Math.max(0, Math.min(Math.floor(Math.max(...ownYs)), Math.floor(Math.max(...nbYs))) - Math.ceil(Math.max(Math.min(...ownYs), Math.min(...nbYs))) + 1);
  return {
    side,
    rows: rows.length,
    sharedRows: shared,
    isContact: rows.length > 0,
    reason:
      rows.length > 0
        ? null
        : `the ${sideWord(side)} boundary is an open embrasure: this crown and the one beside it touch on 0 of the ${shared} rows both were traced on, so the distance across it is a visible span and not a crown width`,
  };
}

/** One crown's width from its own outline, or the reason it has none. */
export function widthFromOutline(own: Pt[], left: Pt[] | undefined, right: Pt[] | undefined, fdi: number, touchPx = 2): OutlineWidth {
  const quadrant = Math.floor(fdi / 10);
  const mesialIsRight = quadrant === 1 || quadrant === 4;
  const mesial = sideBoundary("mesial", own, mesialIsRight ? right : left, !mesialIsRight, touchPx);
  const distal = sideBoundary("distal", own, mesialIsRight ? left : right, mesialIsRight, touchPx);
  const span = widestSpanOf(own);
  const faults = [mesial.reason, distal.reason].filter((r): r is string => r != null);
  if (!span) {
    return { widthPx: null, rows: 0, rowRange: null, mesial, distal, reason: "the outline has no row with two edges, so it has no width to measure" };
  }
  if (faults.length) {
    return { widthPx: null, rows: span.rows, rowRange: span.rowRange, mesial, distal, reason: `no width: ${faults.join("; ")}` };
  }
  return { widthPx: span.widthPx, rows: span.rows, rowRange: span.rowRange, mesial, distal, reason: null };
}

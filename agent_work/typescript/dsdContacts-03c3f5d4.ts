/**
 * dsdContacts.ts — the mesiodistal width comes from the two CONTACTS, not from the mask extent.
 *
 * A mask that bleeds into its neighbour makes the tooth wider than it is, and a mask that stops short
 * makes it narrower. Either way the extent is one tooth's own claim about a boundary that belongs to a
 * PAIR of teeth. The contact is where the two masks meet, so it is read from the pair: on every row
 * where both masks exist, the boundary between them is the middle of the overlap when they overlap and
 * the middle of the gap when they do not; the contact is the median of those boundaries over the rows
 * where the two masks actually come together.
 *
 * A pair that never comes together has no contact. That is a gap the detector failed to close (or two
 * teeth it never joined), not a wide tooth, and the width that depends on it is refused by name rather
 * than taken from an extent. The refusal is per tooth: a tooth keeps the contact it has and loses only
 * the width that needs the missing one.
 *
 * Nothing here is anatomical: it is geometry on two masks.
 */

import type { ToothId } from "./dsdRules";

/** One row of a mask: the inclusive x range it covers at that y. */
export interface MaskRow {
  y: number;
  xMin: number;
  xMax: number;
}

export const CONTACT_GATE = {
  id: "contactGate",
  tier: "C" as const,
  /**
   * Two masks count as meeting when their x ranges come within this many px on a row. One px of
   * separation is a polygon rounding artefact, not a missing contact: on image-9cd530f5 the t21|t22
   * pair is exactly 1 px apart on every row it shares, and a 0 px tolerance would refuse a contact
   * that is there.
   */
  joinMaxPx: 2,
  /** Rows on which a pair must come together before the median boundary is a contact. */
  minRowsMeeting: 8,
  source:
    "DECLARED geometry tolerance, not a clinical figure. Two mask polygons that were drawn against the " +
    "same boundary sit 0-2 px apart because of rounding; a real failure to close an embrasure is far " +
    "larger. Measured on image-9cd530f5: every adjacent pair comes within 0-2 px on 27 to 50 rows.",
} as const;

export type ContactFailure = "NO_CONTACT" | "TOO_FEW_ROWS";

export interface Contact {
  a: ToothId;
  b: ToothId;
  /** Boundary x between the two masks: the contact, in frame pixels. */
  x?: number;
  rowsMeeting: number;
  rowsGap: number;
  medianOverlapPx?: number;
  minGapPx?: number;
  failure?: ContactFailure;
  detail: string;
}

const median = (v: number[]): number => {
  const s = [...v].sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function contactBetween(a: ToothId, b: ToothId, sa: MaskRow[], sb: MaskRow[], joinMaxPx = CONTACT_GATE.joinMaxPx): Contact {
  const A = new Map(sa.map(r => [r.y, r]));
  const meet: number[] = [];
  const overlaps: number[] = [];
  const gaps: number[] = [];
  for (const rb of sb) {
    const ra = A.get(rb.y);
    if (!ra) continue;
    const lo = Math.max(ra.xMin, rb.xMin);
    const hi = Math.min(ra.xMax, rb.xMax);
    if (hi >= lo - joinMaxPx) {
      meet.push((hi + lo) / 2);
      overlaps.push(Math.max(0, hi - lo + 1));
    } else {
      gaps.push(lo - hi - 1);
    }
  }
  const base = {
    a, b,
    rowsMeeting: meet.length,
    rowsGap: gaps.length,
    ...(gaps.length ? { minGapPx: Math.min(...gaps) } : {}),
  };
  if (!meet.length) {
    return {
      ...base,
      failure: "NO_CONTACT",
      detail: `the masks of ${a} and ${b} never come together on any of the ${gaps.length} rows they share ` +
        `(closest ${gaps.length ? Math.min(...gaps) : 0} px apart), so there is no contact to measure the width from`,
    };
  }
  if (meet.length < CONTACT_GATE.minRowsMeeting) {
    return {
      ...base,
      failure: "TOO_FEW_ROWS",
      detail: `the masks of ${a} and ${b} come together on only ${meet.length} rows (floor ${CONTACT_GATE.minRowsMeeting}), so the boundary is not a contact yet`,
    };
  }
  return {
    ...base, x: median(meet), medianOverlapPx: median(overlaps),
    detail: `${a}|${b} meet on ${meet.length} rows at x ${median(meet).toFixed(1)} px ` +
      `(median overlap ${median(overlaps).toFixed(0)} px)`,
  };
}

export interface ToothWidth {
  tooth: ToothId;
  widthPx?: number;
  mesialX?: number;
  distalX?: number;
  failure?: "CONTACT_REFUSED" | "NO_OUTER_CONTACT";
  detail: string;
}

/**
 * Width of each tooth from its two contacts. A tooth on the end of the six needs a contact the six do
 * not contain, so its width is refused here and named as that, not as a detector failure.
 */
export function widthsFromContacts(contacts: Contact[], order: ToothId[]): ToothWidth[] {
  const byPair = new Map(contacts.map(c => [`${c.a}|${c.b}`, c]));
  const get = (x: ToothId, y: ToothId): Contact | undefined => byPair.get(`${x}|${y}`) ?? byPair.get(`${y}|${x}`);
  return order.map((id, i) => {
    const left = order[i - 1];
    const right = order[i + 1];
    if (!left || !right) {
      return {
        tooth: id,
        failure: "NO_OUTER_CONTACT",
        detail: `${id} sits at the end of the six, so its distal contact is outside them and its width is not measured from contacts here`,
      };
    }
    const cl = get(left, id);
    const cr = get(id, right);
    for (const [c, other] of [[cl, left], [cr, right]] as [Contact | undefined, ToothId][]) {
      if (!c || c.failure || c.x === undefined) {
        return {
          tooth: id,
          failure: "CONTACT_REFUSED",
          detail: c ? `the contact between ${id} and ${other} is refused: ${c.detail}` : `no contact was measured between ${id} and ${other}`,
        };
      }
    }
    return { tooth: id, mesialX: cl!.x, distalX: cr!.x, widthPx: Math.abs(cr!.x! - cl!.x!), detail: "" };
  });
}

export function selfTestContacts(): void {
  const rows = (x0: number, x1: number, y0: number, y1: number): MaskRow[] => {
    const out: MaskRow[] = [];
    for (let y = y0; y <= y1; y++) out.push({ y, xMin: x0, xMax: x1 });
    return out;
  };
  const a = rows(0, 100, 10, 60);
  const b = rows(100, 200, 10, 60);
  const c = contactBetween("t11", "t21", a, b);
  console.assert(c.x === 100, "two masks that abut give the contact on the shared boundary");
  const gap = contactBetween("t11", "t21", rows(0, 90, 10, 60), rows(110, 200, 10, 60));
  console.assert(gap.failure === "NO_CONTACT", "a 19 px gap is not a contact");
  const one = contactBetween("t11", "t21", rows(0, 99, 10, 60), rows(100, 200, 10, 60));
  console.assert(one.x === 99.5, "a 1 px separation is a rounding artefact, not a missing contact");
  const w = widthsFromContacts([c, contactBetween("t12", "t11", rows(-100, 0, 10, 60), a)], ["t13", "t12", "t11", "t21", "t22", "t23"]);
  console.assert(w.find(t => t.tooth === "t11")!.widthPx === 100, "width is the distance between the two contacts");
  console.assert(w.find(t => t.tooth === "t13")!.failure === "NO_OUTER_CONTACT", "an end tooth has no outer contact");
  console.log("dsdContacts selfTest passed");
}

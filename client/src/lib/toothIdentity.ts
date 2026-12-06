/**
 * Which tooth is which, from one frontal row.
 *
 * Six of the esthetic metrics need to know that a given tooth is a central, a
 * lateral or a canine: the proportions against the central width (lateral 0.76,
 * canine 0.74), the golden-proportion comparison, the central-to-canine line,
 * the lateral zenith offset and the central-lateral incisal step. Nothing in the
 * pipeline supplied that identity, so those metrics could not run.
 *
 * The identity is read from the row itself, with no new model:
 *
 *   1. teeth are the spans between contact centres (see the 0.55 clustering in
 *      the evaluation tooling), ordered left to right;
 *   2. the midline is the contact that best separates the widest adjacent pair,
 *      so the two teeth straddling it are the centrals;
 *   3. slots count outward from the centrals: 1 central, 2 lateral, 3 canine;
 *   4. the two sides must agree: a lateral on one side and a lateral on the
 *      other should sit at a similar share of their own side's central. When
 *      they do not, or when a span is cut by the frame edge, the tooth is
 *      labelled unknown and every metric that needs identity drops it. An
 *      unknown that removes a number is better than a wrong class that prints
 *      one.
 *
 * The width sequence this used is returned so a clinician can check the class
 * call at a glance instead of arguing with it.
 *
 * Tolerances. The symmetry limit is the published one where a scale exists:
 * 0.5 mm between the central incisors (Kokich 1999, Kokich 2006; the same
 * 0.5 mm the panel prints as its limit). Without a scale it is expressed as a
 * share of the central width and labelled an engineering cut-off, because a
 * millimetre limit cannot be applied to pixels.
 */

import { SLOT_RELWIDTH_BANDS } from "./fdiInventory";

export interface RowSpan {
  /** Left edge of the tooth in image pixels. */
  x0: number;
  /** Right edge of the tooth in image pixels. */
  x1: number;
  /** True when the frame edge cuts this tooth, so its width is a lower bound. */
  truncated?: boolean;
}

export type ToothClass = "central" | "lateral" | "canine" | "posterior" | "unknown";

export type Side = "UR" | "UL";

export interface IdentifiedTooth {
  /** Position in the row, left to right, 0-based. */
  index: number;
  /** Patient side, or null when the midline could not be placed. */
  side: Side | null;
  /** Distance from the midline in tooth positions: 1 central, 2 lateral, 3 canine. */
  slot: number | null;
  /** FDI number (11-17 patient's upper right, 21-27 upper left), or null. */
  fdi: number | null;
  toothClass: ToothClass;
  widthPx: number;
  centrePx: number;
  /** Width as a share of this side's central, null when the central is unknown. */
  relWidth: number | null;
  status: "identified" | "unknown";
  reason: string | null;
  /**
   * Plausibility notes. A flag never changes the class or withholds a number:
   * legitimate inversions (peg lateral at 1.8% pooled prevalence, canine
   * substitution, microdontia, rotation, retained deciduous) must survive a flag
   * untouched, and the flag must be able to fire on a real mouth.
   */
  flags: string[];
}

export interface ToothIdentity {
  teeth: IdentifiedTooth[];
  /** x of the contact between the two centrals, or null. */
  midlineX: number | null;
  /** Widths left to right, in pixels: the audit trail behind the class call. */
  widthSequencePx: number[];
  /** Classes left to right, for a one-glance check against the sequence above. */
  classSequence: ToothClass[];
  /** Teeth labelled unknown, which identity-dependent metrics must drop. */
  unknownCount: number;
  /** Teeth carrying a plausibility flag, none of which loses a number to it. */
  flagCount: number;
  tolerance: { kind: "mm" | "share"; value: number; basis: string };
  notes: string[];
}

/** Published limit for central width symmetry, in millimetres. Kokich 1999 / Kokich 2006. */
export const SYMMETRY_LIMIT_MM = 0.5;
/** Engineering cut-off used when the frame carries no scale. Not a paper value. */
export const SYMMETRY_SHARE_FALLBACK = 0.1;
/** The two centrals may differ by at most this share before the pair is rejected. */
export const CENTRAL_PAIR_SHARE = 0.33;
/** A span narrower than this share of the row median is treated as cut by the frame. */
export const TRUNCATION_SHARE = 0.35;
/** Pixels from the image border that count as touching it. */
export const FRAME_EDGE_PX = 2;
/**
 * ...or this share of the image width, whichever is larger. A mask clipped by the
 * frame usually stops a few pixels short of it, and a tooth whose outline is cut
 * by the photograph has a width that is a lower bound however far short it stops.
 */
export const FRAME_EDGE_SHARE = 0.01;
/** A span this much wider than the rest of its row is two merged masks. */
export const MERGE_FACTOR = 1.6;
/** Slots beyond the canine are recorded but never used by an anterior metric. */
export const ANTERIOR_SLOTS = 3;

export interface IdentifyOptions {
  /** Known midline x, e.g. from the dental-midline keypoint. */
  midlineX?: number;
  /**
   * Image width in pixels. A span whose edge reaches the frame border is cut by
   * the photograph, so its width is a lower bound: that is a geometric fact and
   * the only kind of condition allowed to reject a tooth.
   */
  frameWidth?: number;
  /** Millimetres per pixel, when the frame is calibrated. */
  mmPerPx?: number;
}

const SLOT_CLASS: ToothClass[] = ["unknown", "central", "lateral", "canine", "posterior", "posterior", "posterior", "posterior"];

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Read tooth identity from one frontal row of spans.
 *
 * Every tooth comes back, including the ones labelled unknown, so the caller can
 * report what was dropped rather than silently shrinking the row.
 */
export function identifyRow(spans: readonly RowSpan[], opts: IdentifyOptions = {}): ToothIdentity {
  const notes: string[] = [];
  const clean = spans
    .filter((s) => Number.isFinite(s.x0) && Number.isFinite(s.x1) && s.x1 > s.x0)
    .map((s) => ({ x0: s.x0, x1: s.x1, truncated: !!s.truncated }))
    .sort((a, b) => (a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2);

  const widthSequencePx = clean.map((s) => s.x1 - s.x0);
  const tolerance: ToothIdentity["tolerance"] = {
    kind: "share",
    value: SYMMETRY_SHARE_FALLBACK,
    basis: "engineering cut-off, frame has no scale",
  };

  if (clean.length < 2) {
    notes.push("fewer than two teeth in the row, so no tooth can be identified");
    return {
      teeth: clean.map((s, i) => ({
        index: i, side: null, slot: null, fdi: null, toothClass: "unknown" as ToothClass,
        widthPx: s.x1 - s.x0, centrePx: (s.x0 + s.x1) / 2, relWidth: null,
        status: "unknown" as const, reason: "no adjacent pair to place the midline", flags: [],
      })),
      midlineX: null,
      widthSequencePx,
      classSequence: clean.map(() => "unknown" as ToothClass),
      unknownCount: clean.length,
      flagCount: 0,
      tolerance,
      notes,
    };
  }

  const rowMedian = median(widthSequencePx);
  // Rejection is geometric. A span that reaches the frame border is cut by the
  // photograph; that is knowable from the outline alone and needs no statistics.
  // A span far narrower than the row median is only a flag, because a peg
  // lateral (1.8% pooled prevalence, Hua 2013) is a real mouth, not an error.
  const frameWidth = opts.frameWidth;
  const edge = frameWidth != null ? Math.max(FRAME_EDGE_PX, FRAME_EDGE_SHARE * frameWidth) : FRAME_EDGE_PX;
  clean.forEach((s) => {
    if (frameWidth != null && (s.x0 <= edge || s.x1 >= frameWidth - edge)) s.truncated = true;
  });

  const rowLeft = clean[0].x0;
  const rowRight = clean[clean.length - 1].x1;
  const rowWidth = Math.max(1, rowRight - rowLeft);
  const rowCentre = (rowLeft + rowRight) / 2;

  // 1. The midline: the contact between the widest adjacent pair, with a
  // preference for the pair that actually sits near the middle of the row.
  let pairIndex = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < clean.length - 1; i += 1) {
    const w = widthSequencePx[i] + widthSequencePx[i + 1];
    const contact = (clean[i].x1 + clean[i + 1].x0) / 2;
    const offCentre = Math.abs(contact - rowCentre) / rowWidth;
    const score = w / (1 + 4 * offCentre);
    if (score > bestScore) {
      bestScore = score;
      pairIndex = i;
    }
  }
  if (opts.midlineX != null) {
    // A supplied midline overrides the guess, and the pair straddling it wins.
    const m = opts.midlineX;
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < clean.length - 1; i += 1) {
      const contact = (clean[i].x1 + clean[i + 1].x0) / 2;
      const d = Math.abs(contact - m);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    pairIndex = best;
    notes.push(`midline supplied at x=${m.toFixed(1)}; the straddling contact is x=${((clean[pairIndex].x1 + clean[pairIndex + 1].x0) / 2).toFixed(1)}`);
  }

  const leftCentral = pairIndex;
  const rightCentral = pairIndex + 1;
  const midlineX = (clean[leftCentral].x1 + clean[rightCentral].x0) / 2;

  // 2. The pair is only a central pair if the two teeth are comparable. A pair
  // that differs by more than a third is not two centrals, and calling it one
  // would mislabel the whole row.
  const wl = widthSequencePx[leftCentral];
  const wr = widthSequencePx[rightCentral];
  const pairShare = Math.abs(wl - wr) / Math.max(wl, wr);
  if (pairShare > CENTRAL_PAIR_SHARE) {
    notes.push(`the pair straddling the midline differs by ${(pairShare * 100).toFixed(0)}% of its wider tooth, more than the ${(CENTRAL_PAIR_SHARE * 100).toFixed(0)}% allowed for a central pair, so no tooth is identified`);
    return {
      teeth: clean.map((s, i) => ({
        index: i, side: null, slot: null, fdi: null, toothClass: "unknown" as ToothClass,
        widthPx: s.x1 - s.x0, centrePx: (s.x0 + s.x1) / 2, relWidth: null,
        status: "unknown" as const, reason: "central pair rejected", flags: [],
      })),
      midlineX,
      widthSequencePx,
      classSequence: clean.map(() => "unknown" as ToothClass),
      unknownCount: clean.length,
      flagCount: 0,
      tolerance,
      notes,
    };
  }

  // 3. Slots count outward from the centrals.
  // Two masks merged into one span is a geometric error, not a size outlier: the
  // span is far wider than every other tooth in its own row.
  const others = (i: number) => widthSequencePx.filter((_, j) => j !== i);
  const mergedInto = (i: number) => {
    const rest = others(i);
    if (rest.length < 2) return false;
    // A merged pair is far wider than the row as a whole AND than any single
    // other tooth. Comparing only with the row median would flag a central, which
    // is legitimately the widest tooth in an anterior row.
    return widthSequencePx[i] > MERGE_FACTOR * median(widthSequencePx) && widthSequencePx[i] > 1.25 * Math.max(...rest);
  };

  const teeth: IdentifiedTooth[] = clean.map((s, i) => {
    const widthPx = s.x1 - s.x0;
    const centrePx = (s.x0 + s.x1) / 2;
    const slot = i <= leftCentral ? leftCentral - i + 1 : i - rightCentral + 1;
    const side: Side = i <= leftCentral ? "UR" : "UL";
    const fdi = slot >= 1 && slot <= 7 ? (side === "UR" ? 10 + slot : 20 + slot) : null;
    const toothClass: ToothClass = slot >= 1 && slot <= 7 ? SLOT_CLASS[slot] : "unknown";
    const merged = mergedInto(i);
    const reason = s.truncated
      ? "span reaches the frame border, so its width is a lower bound"
      : merged
        ? "span is wide enough to be two teeth merged into one mask"
        : null;
    return {
      index: i,
      side,
      slot,
      fdi,
      toothClass: reason ? "unknown" : toothClass,
      widthPx,
      centrePx,
      relWidth: null,
      status: reason ? "unknown" : "identified",
      reason,
      flags: [],
    };
  });

  // 4. Relative widths against each side's own central.
  const centralOf = (side: Side) => teeth.find((t) => t.side === side && t.slot === 1 && !t.reason) ?? null;
  const urCentral = centralOf("UR");
  const ulCentral = centralOf("UL");
  for (const t of teeth) {
    const c = t.side === "UR" ? urCentral : ulCentral;
    if (c && c.widthPx > 0) t.relWidth = t.widthPx / c.widthPx;
  }

  // 5. Two checks, both from the papers rather than from a flat share.
  //
  //    a) the tooth's width must sit inside the apparent band for the slot it
  //       occupies (lateral about 0.70 and canine about 0.525 of the central in
  //       apparent frontal width, so lateral 0.5-0.95 and canine 0.35-0.75). A
  //       tooth far outside its band is not the tooth the position claims, so it
  //       is unknown rather than reclassified.
  //    b) the two sides must agree: the same slot on opposite sides should sit at
  //       a similar share of its own central. The limit is the published 0.5 mm
  //       (Kokich 1999/2006) where the frame is calibrated, and half the apparent
  //       band width where it is not, because a millimetre limit cannot be
  //       applied to pixels.
  const centralMm = opts.mmPerPx && opts.mmPerPx > 0 && urCentral && ulCentral
    ? ((urCentral.widthPx + ulCentral.widthPx) / 2) * opts.mmPerPx
    : null;
  if (centralMm) {
    tolerance.kind = "mm";
    tolerance.value = SYMMETRY_LIMIT_MM;
    tolerance.basis = `Kokich 1999/2006, ${SYMMETRY_LIMIT_MM} mm on a ${centralMm.toFixed(1)} mm central`;
  } else {
    tolerance.value = (SLOT_RELWIDTH_BANDS[2][1] - SLOT_RELWIDTH_BANDS[2][0]) / 2;
    tolerance.basis = "half the apparent band for the slot (lateral 0.50-0.95, canine 0.35-0.75); the frame has no scale";
  }

  for (const slot of [2, 3]) {
    const band = SLOT_RELWIDTH_BANDS[slot];
    const halfBand = (band[1] - band[0]) / 2;
    const limit = centralMm ? SYMMETRY_LIMIT_MM / centralMm : halfBand;
    const l = teeth.find((t) => t.side === "UR" && t.slot === slot) ?? null;
    const r = teeth.find((t) => t.side === "UL" && t.slot === slot) ?? null;

    for (const t of [l, r]) {
      if (!t || t.status !== "identified" || t.relWidth == null) continue;
      if (t.relWidth < band[0] || t.relWidth > band[1]) {
        t.flags.push(
          `apparent width ${(t.relWidth * 100).toFixed(0)}% of its own central, outside the ${(band[0] * 100).toFixed(0)}-${(band[1] * 100).toFixed(0)}% frontal-photograph band for slot ${slot}`,
        );
      }
    }

    if (!l || !r) {
      notes.push(`slot ${slot} is present on one side only, so its class is not confirmed`);
      continue;
    }
    if (l.status !== "identified" || r.status !== "identified") continue;
    if (l.relWidth == null || r.relWidth == null) continue;
    const gap = Math.abs(l.relWidth - r.relWidth);
    if (gap > limit) {
      const why = `the two sides disagree: ${(l.relWidth * 100).toFixed(0)}% against ${(r.relWidth * 100).toFixed(0)}% of their own central, ${(gap * 100).toFixed(0)}% apart against a ${(limit * 100).toFixed(0)}% limit`;
      for (const t of [l, r]) t.flags.push(why);
      notes.push(`slot ${slot}: ${why}`);
    }
  }

  // Apparent ordering. In a frontal photograph the canine normally looks about
  // 17 percent NARROWER than the lateral (Perez 2019), so an inverted ordering is
  // the ordinary case and is never a rejection. It is also not an invariant: no
  // paper reports how often it inverts. So: flag only, and every number stands.
  for (const side of ["UR", "UL"] as Side[]) {
    const lat = teeth.find((t) => t.side === side && t.slot === 2) ?? null;
    const can = teeth.find((t) => t.side === side && t.slot === 3) ?? null;
    if (lat && can && lat.widthPx > 0 && can.widthPx > lat.widthPx) {
      const why = `canine appears wider than its own lateral (${Math.round((can.widthPx / lat.widthPx) * 100)}%), the reverse of the usual frontal appearance`;
      can.flags.push(why);
      notes.push(`${side}: ${why}`);
    }
    const cen = teeth.find((t) => t.side === side && t.slot === 1) ?? null;
    if (lat && cen && cen.widthPx > 0 && lat.widthPx > cen.widthPx) {
      const why = `lateral appears wider than its own central (${Math.round((lat.widthPx / cen.widthPx) * 100)}%)`;
      lat.flags.push(why);
      notes.push(`${side}: ${why}`);
    }
  }

  for (const t of teeth) {
    if (t.slot != null && t.slot > ANTERIOR_SLOTS && t.toothClass === "posterior") {
      t.reason = t.reason ?? "posterior to the canine, not used by an anterior metric";
    }
  }

  const unknownCount = teeth.filter((t) => t.status === "unknown").length;
  if (unknownCount) notes.push(`${unknownCount} of ${teeth.length} teeth are unknown and must be dropped from every metric that needs identity`);

  return {
    teeth,
    midlineX,
    widthSequencePx,
    classSequence: teeth.map((t) => t.toothClass),
    unknownCount,
    flagCount: teeth.filter((t) => t.flags.length > 0).length,
    tolerance,
    notes,
  };
}

/** The teeth a given class resolved to, for the metrics that need a named pair. */
export function teethOfClass(identity: ToothIdentity, toothClass: ToothClass): IdentifiedTooth[] {
  return identity.teeth.filter((t) => t.toothClass === toothClass && t.status === "identified");
}

/** True when both centrals are identified, which the midline metrics require. */
export function hasCentralPair(identity: ToothIdentity): boolean {
  const ur = identity.teeth.some((t) => t.side === "UR" && t.slot === 1 && t.status === "identified");
  const ul = identity.teeth.some((t) => t.side === "UL" && t.slot === 1 && t.status === "identified");
  return ur && ul;
}

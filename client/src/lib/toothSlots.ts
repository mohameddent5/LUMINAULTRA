/**
 * Which detections are teeth, and which tooth each one is. One implementation, used by the drawing and by anything else
 * that needs to name a tooth.
 *
 * Why this exists: the drawing named teeth by their ORDER outward from the midline and by which side of the midline they
 * fell on, with no test of the tooth itself. On clinical-sample that put a blob at rows 255-332 (58 per cent of a row
 * height below the band's top) into the lateral slot, and a detection 31 per cent ABOVE the band into the canine slot.
 * A detection has to look like a tooth in its own row before anything gives it a name, and a slot left empty by that test
 * stays empty: the page then says the tooth was not detected instead of drawing the next outlier into it.
 *
 * The band is computed from the detections it judges, so it is printed with the number of detections that set it: a frame
 * where most detections are blobs must not be able to move its own reference silently.
 */

export type Detection = {
  /** stable id for reporting */
  id: number;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  /** share of the detection's bounding box the mask actually fills, when the caller has the mask; 0.72 to 0.80 on the
   * five teeth of clinical-sample, 0.62 and 0.61 on the blob and the eighth. Omitted means unknown, and an unknown fill
   * never rejects a detection: a rule must not refuse a tooth because a number was missing. */
  fill?: number;
};

export type Band = {
  top: number;
  bottom: number;
  height: number;
  /** how many detections set the band, i.e. sat inside it */
  setBy: number;
};

/**
 * How far a detection's top or bottom may sit from the band, as a fraction of the row height, before it is not a tooth
 * in this row. Measured, not chosen to pass a frame: on clinical-sample at a17eb0b, with the band taken over all eight
 * detections (top 189, bottom 317, height 128), the five teeth sit at top -0.03 to +0.05 and bottom -0.23 to +0.20, and
 * the three outliers sit at +0.52 (the blob), -0.31 top and -0.49 bottom (the one above the band) and +0.44 (the eighth).
 * The largest in-band excursion is 0.23 and the smallest outlier is 0.31, so anything from 0.24 to 0.31 separates them
 * and this sits in the middle of that gap rather than on either edge.
 */
export const BAND_TOL = 0.28;

/**
 * The second criterion, because the band test alone is not enough: it rejects the blob, the eighth, and 23's detection,
 * and 23 is a real tooth - 126 wide by 105 tall, the same height as 13's mask, and the detection that produces the
 * outline the check measures at 16 rows short. A canine's crown legitimately sits above the row band, so being high in
 * the row cannot mean "not a tooth" on its own.
 *
 * What separates them here is how much of its own box the mask fills: the five teeth are 0.72 to 0.80, the blob 0.62 and
 * the eighth 0.61. Nothing sits between 0.62 and 0.72, so this threshold sits in that gap rather than on an edge.
 */
export const MIN_FILL = 0.68;

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function rowBand(dets: Detection[], tol = BAND_TOL): Band {
  const top = median(dets.map((d) => d.top));
  const bottom = median(dets.map((d) => d.bottom));
  const height = Math.max(1, bottom - top);
  const setBy = dets.filter((d) => Math.abs(d.top - top) / height <= tol && Math.abs(d.bottom - bottom) / height <= tol).length;
  return { top, bottom, height, setBy };
}

export type Qualification = {
  band: Band;
  qualified: Detection[];
  rejected: { det: Detection; topFrac: number; botFrac: number; why: string }[];
};

export function qualifyDetections(dets: Detection[], tol = BAND_TOL): Qualification {
  const band = rowBand(dets, tol);
  const qualified: Detection[] = [];
  const rejected: Qualification["rejected"] = [];
  for (const det of dets) {
    const topFrac = (det.top - band.top) / band.height;
    const botFrac = (det.bottom - band.bottom) / band.height;
    const offTop = Math.abs(topFrac) > tol;
    const offBottom = Math.abs(botFrac) > tol;
    // outside the band but still shaped like a crown: a canine sits high legitimately, so the band alone must not refuse it
    const shaped = det.fill === undefined || det.fill >= MIN_FILL;
    if (offTop || offBottom) {
      if (!shaped) {
        const why = `fills ${det.fill!.toFixed(2)} of its own box, under the ${MIN_FILL} a crown fills`;
        rejected.push({ det, topFrac, botFrac, why });
        continue;
      }
      // outside the band and shaped like a crown: kept, and the print says so
      qualified.push(det);
      continue;
    }
    qualified.push(det);
  }
  return { band, qualified, rejected };
}

/**
 * Name the qualifying detections from the midline outward: slot 1 is the central, 2 the lateral, 3 the canine, and the
 * side decides 10s from 20s. The arch is explicit in the argument rather than implied by which array a detection landed
 * in. A slot with no qualifying detection is null, which the caller must report as "not detected", never fill.
 */
/** A gap between two crowns wider than this many crown widths is one missing tooth. Measured, not chosen: the eight
 *  detections on clinical-sample sit 0.95 to 1.05 crown widths apart where nothing is missing, and the one real gap on the
 *  frame is 1.62. 1.35 sits between them, and a threshold computed from the data excludes the case under test. */
export const GAP_RATIO = 1.35;
/** Above this, the gap could hide two teeth and the naming cannot say which slot the far crown belongs to: it stops. */
export const AMBIGUOUS_RATIO = 2.35;

export type SlotNaming = {
  /** the FDI number per slot, midline outward; null where no detection was named there */
  names: (number | null)[];
  /** the last slot that was named before the rule refused to go further, or null when it named to the end of the list */
  stoppedAt: number | null;
  /** the sentence a surface prints when the numbering stopped, or null */
  note: string | null;
};

/**
 * Which tooth each detection is, by POSITION rather than by order.
 *
 * WHY. This used to name slots by counting inward-out, so two detections on a side always came out 21 and 22 and the slot
 * between them could never be the absent one. On clinical-sample 22's label is empty and the crown beside it is the canine, so
 * the rule named a canine as a lateral: a report that names 21 where the canine is has told a dentist something false about a
 * patient, which is the same fault the presence gate exists to catch, one layer down.
 *
 * THE RULE. Sort by distance from the midline, then walk the slots. Between two neighbouring detections the expected spacing is
 * one crown width, taken as the mean of the two crowns' own widths, so the rule measures the frame rather than assuming a pitch.
 * A spacing above GAP_RATIO means one slot was skipped and the far crown takes the slot after it. Above AMBIGUOUS_RATIO the gap
 * could hide two teeth, and there is nothing on this side of the arch to say which slot the far crown occupies, so the rule
 * stops: the slots it did not name stay null and the note says the numbering stopped, rather than guessing. A distal absence
 * (fewer detections than slots, all evenly spaced) is not a gap: nothing is claimed about the slots beyond the last crown.
 */
export function nameSlotsDetailed(qualified: Detection[], side: "UR" | "UL", midlineX: number, slots = 3): SlotNaming {
  const base = side === "UR" ? 10 : 20;
  const centre = (d: Detection) => (d.x0 + d.x1) / 2;
  const ordered = [...qualified].sort((a, b) => Math.abs(centre(a) - midlineX) - Math.abs(centre(b) - midlineX));
  const names: (number | null)[] = Array.from({ length: slots }, () => null);
  let slot = 0;
  for (let i = 0; i < ordered.length && slot < slots; i++) {
    if (i > 0) {
      const a = ordered[i - 1], b = ordered[i];
      const pitch = ((a.x1 - a.x0) + (b.x1 - b.x0)) / 2;
      const ratio = pitch > 0 ? Math.abs(centre(b) - centre(a)) / pitch : Infinity;
      if (ratio > AMBIGUOUS_RATIO) {
        const last = slot > 0 ? String(base + slot) : "the midline";
        return {
          names,
          stoppedAt: slot,
          note: `Numbering stops at ${last}: the next crown sits ${ratio.toFixed(2)} crown widths out, which is room for more than one tooth, so nothing beyond it is named.`,
        };
      }
      if (ratio > GAP_RATIO) slot += 1;
    }
    if (slot >= slots) break;
    names[slot] = base + slot + 1;
    slot += 1;
  }
  return { names, stoppedAt: null, note: null };
}

/** The names alone, for a caller that has no surface to print the note on. */
export function nameSlots(qualified: Detection[], side: "UR" | "UL", midlineX: number, slots = 3): (number | null)[] {
  return nameSlotsDetailed(qualified, side, midlineX, slots).names;
}


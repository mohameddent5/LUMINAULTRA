/**
 * A crown's width, and the refusal when one of its two boundaries is not a contact.
 *
 * THE WIDTH IS THE WIDEST SPAN between the two boundaries, and the closest-gap span is a diagnostic.
 *
 * Three quantities live here, they are not the same number, and each is named for what it is:
 *   widthPx        the widest span between the two boundaries over the rows both were read on, measured on
 *                  the outline's own edges. This is the crown's mesiodistal width and the number the product
 *                  reports, because a mesiodistal width is the widest span between the contact areas.
 *   contactRowPx   the span on that same instrument at the one closest-gap row. That row is where the two
 *                  crowns come closest, so this is the narrowest point of the embrasure: a real and useful
 *                  quantity, and not a width. By construction it cannot exceed widthPx.
 *   contactPointPx the distance between the two contact points' x, as the contact detector reports them.
 *                  Those x values sit inside the dark line rather than on the outline's edge, so this is a
 *                  third instrument, and it is the figure earlier commits called the width. Superseded as a
 *                  width; kept because it is what the audit's record carries.
 * All three are printed side by side with their instruments, because the failure this module has to prevent
 * is somebody quoting one of them as another.
 *
 * ON THIS FRAME THE WIDEST ROW IS NOT ALWAYS A CONTACT ROW. The boundary inventory types tooth 12's two
 * contacts over rows 322-388 on its image-left side and 323-380 on its image-right side, while its widest
 * span is at row 284, above both. So the widest span is an upper bound on the crown's width and the span at
 * the closest-gap row is a lower bound; the width lies between them and both bounds are printed with their
 * rows. Narrowing the row set to rows where both sides are typed contacts is not done here: on tooth 11 the
 * inventory's two typed ranges, 306-341 and 375-476, do not overlap, so that row set is empty on this frame,
 * and the inventory's row numbers need checking against the outline's own extent, which runs 238-421.
 *
 * A MAXIMUM OVER ROWS INHERITS WHATEVER THE BOUNDARY DOES AWAY FROM THE FEATURE THAT PINS IT. A boundary
 * taken from the darkest column of the interproximal shadow follows the contact while the two crowns touch
 * and walks outward into the embrasure once they part: on 11's left side the darkest column sits 1 px outside
 * the crown's own edge at row 280 where the gap is 1 px, 11 px outside at row 330 where the gap is 11, 25 at
 * row 360 where the gap is 26, and 55 at row 390 where the gap is 62 (script/drift-11-left.py). A maximum
 * over rows therefore lands wherever the drift is largest, not where the crown is widest, which is how a span
 * measured between dark columns came out at 233 px on a crown 216 px wide. A contact row is a row where the
 * crowns touch, so the row is tested for adjacency first (contacts.ts, contactRowsBetween) and darkness is
 * only read inside a row that passed.
 *
 * A RATIO OF TWO WIDTHS CANNOT VALIDATE THE WIDTHS IT IS BUILT FROM. On clinical-sample the ratio 12 over 11
 * agreed to 0.001 between two implementations that were measuring different spans, because a systematic
 * error in the widths cancels in the ratio. Agreement of a proportion is therefore not evidence that the
 * widths under it are right, and every ratio in this product inherits that: the widths have to be checked
 * against a definition directly.
 *
 * The width is the distance between two interproximal boundaries. On a photograph that distance is a crown
 * width only where BOTH boundaries are the dark line where two crowns meet, which the boundary inventory
 * types as a contact minimum. Where the boundary is crown against gum, against lip, or against dark space,
 * the column is still the edge of a bright region, but it is not where the crown ends in the arch, and a
 * distance across it is a visible span rather than a crown width. A visible span divided by a neighbouring
 * crown's width is not a proportion of anything.
 *
 * This is the margin rule's shape rather than a new idea: return a measurement only where the evidence
 * supports it, and otherwise return a refusal that names which side failed and what the boundary there
 * actually was. Nothing here falls back to a neighbouring column, to the mask, or to a default, because a
 * fallback would print a plausible number with no boundary behind it.
 *
 * Two conditions, each with its own reason:
 *   1  the boundary on that side must be typed a contact minimum over at least one row;
 *   2  the app's own contact detector must have found a contact with the neighbour on that side.
 * They can disagree, and when they do the disagreement is the finding: a dark line typed contact minimum
 * where the detector finds no contact means the outline the boundary belongs to is not the crown sitting
 * next to its neighbour in the arch.
 */

/** What the boundary between a crown and its neighbour actually is. From the boundary inventory's typing. */
export type BoundaryKind = "contact" | "embrasure" | "papilla" | "unreadable" | "none";

/** The boundary's photo column on one row. A profile of these is what the widest span is measured over. */
export interface RowSpan {
  row: number;
  x: number;
}

export interface BoundaryEvidence {
  /** Photo column the boundary sits at, null when nothing was found. */
  x: number | null;
  kind: BoundaryKind;
  /** Rows of this crown's side that carried the typing. */
  rows: number;
  /** Columns the typing was read over. */
  cols: number;
  /**
   * The boundary column on every row it was read on. Optional: without it on both sides the widest span
   * cannot be measured and is refused rather than guessed from the single column.
   */
  profile?: RowSpan[];
}

export interface WidthInput {
  fdi: number;
  /** The row of the closest approach between this crown and its neighbours, when the detector has one. */
  contactRow?: number | null;
  mesial: BoundaryEvidence;
  distal: BoundaryEvidence;
  /**
   * Whether the contact detector found a contact with the neighbour on that side. Null means there is no
   * neighbour outline on that side to check against, so the typing stands alone rather than being failed
   * for the absence of a second instrument. An end tooth must not be refused as if it had failed a test.
   */
  mesialContact: boolean | null;
  distalContact: boolean | null;
}

export type WidthState = "ok" | "refused";

export interface ToothWidth {
  fdi: number;
  /** The widest span between the two boundaries over the rows both were read on: the crown's width. */
  widthPx: number | null;
  /** How many rows both boundaries were read on: the denominator of that maximum. */
  widthRows: number;
  /** The first and last of those rows, so the window the maximum was taken over is in the sentence too. */
  widthRowRange: string | null;
  /** Diagnostic only, never a width: the span on the same edges at the single closest-gap row. */
  contactRowPx: number | null;
  /** The row that span was read at. */
  contactRow: number | null;
  /** The distance between the two contact points' x, the figure earlier commits called the width. */
  contactPointPx: number | null;
  state: WidthState;
  /** Null when ok. Otherwise names the side and what the boundary was. */
  reason: string | null;
  failedSides: Array<"mesial" | "distal">;
}

const sideName = (s: "mesial" | "distal") => (s === "mesial" ? "mesial" : "distal");

function sideFault(
  side: "mesial" | "distal",
  ev: BoundaryEvidence,
  contactFound: boolean | null,
): string | null {
  if (ev.kind !== "contact" || ev.rows <= 0) {
    const what =
      ev.kind === "none"
        ? "no boundary was found"
        : `the boundary is ${ev.kind === "embrasure" ? "an embrasure shadow" : ev.kind === "papilla" ? "papilla" : ev.kind} over ${ev.rows} rows of a ${ev.cols}-column feature`;
    return `no contact on the ${sideName(side)} side: ${what}, so the distance across it is a visible span and not a crown width`;
  }
  if (contactFound === false) {
    return `no contact on the ${sideName(side)} side: the boundary is typed contact minimum over ${ev.rows} rows, but the contact detector finds no contact with the neighbour there, so this outline is not the crown that sits next to that neighbour`;
  }
  return null;
}

/** Measure one crown's width, or refuse it and say which side failed. */
export function measureToothWidth(input: WidthInput): ToothWidth {
  const faults: string[] = [];
  const failedSides: Array<"mesial" | "distal"> = [];
  const m = sideFault("mesial", input.mesial, input.mesialContact);
  if (m) {
    faults.push(m);
    failedSides.push("mesial");
  }
  const d = sideFault("distal", input.distal, input.distalContact);
  if (d) {
    faults.push(d);
    failedSides.push("distal");
  }
  const pointSpan =
    input.mesial.x != null && input.distal.x != null ? Math.abs(input.distal.x - input.mesial.x) : null;
  const atContact = (row: number | null | undefined) => {
    if (row == null || !input.mesial.profile || !input.distal.profile) return null;
    const m = input.mesial.profile.find((p) => p.row === row);
    const d = input.distal.profile.find((p) => p.row === row);
    return m && d ? Math.abs(d.x - m.x) : null;
  };
  const contactRow = input.contactRow ?? null;
  const contactRowPx = atContact(contactRow);
  if (faults.length || input.mesial.x == null || input.distal.x == null) {
    return {
      fdi: input.fdi,
      widthPx: null,
      widthRows: 0,
      widthRowRange: null,
      contactRowPx,
      contactRow,
      contactPointPx: pointSpan,
      state: "refused",
      reason: faults.length ? faults.join("; ") : "no column for a boundary on one side",
      failedSides,
    };
  }
  const span = widestSpan(input.mesial.profile, input.distal.profile);
  if (span == null) {
    return {
      fdi: input.fdi,
      widthPx: null,
      widthRows: 0,
      widthRowRange: null,
      contactRowPx,
      contactRow,
      contactPointPx: pointSpan,
      state: "refused",
      reason:
        "the widest span needs the boundary column on every row of both sides, and the two profiles share no row, " +
        "so there is no row where both boundaries were read",
      failedSides: [],
    };
  }
  return {
    fdi: input.fdi,
    widthPx: span.widthPx,
    widthRows: span.rows,
    widthRowRange: span.rowRange,
    contactRowPx,
    contactRow,
    contactPointPx: pointSpan,
    state: "ok",
    reason: null,
    failedSides: [],
  };
}

/**
 * The widest span between two per-row boundary profiles, over the rows both were read on.
 *
 * The maximum is taken row by row, never across rows: at each shared row the span is that row's distal
 * column minus that row's mesial column, and the answer is the largest of those. Rows present on one side
 * only are skipped, and the count of shared rows is returned because a maximum over three rows is not the
 * same claim as a maximum over ninety.
 */
export function widestSpan(
  mesial: RowSpan[] | undefined,
  distal: RowSpan[] | undefined,
): { widthPx: number; rows: number; rowRange: string } | null {
  if (!mesial?.length || !distal?.length) return null;
  const m = new Map(mesial.map((p) => [p.row, p.x]));
  let best = -1;
  let count = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const d of distal) {
    const mx = m.get(d.row);
    if (mx == null) continue;
    count++;
    lo = Math.min(lo, d.row);
    hi = Math.max(hi, d.row);
    const span = Math.abs(d.x - mx);
    if (span > best) best = span;
  }
  if (count === 0) return null;
  return { widthPx: best, rows: count, rowRange: `rows ${lo}-${hi}` };
}

export type RatioState = "ok" | "refused";

export interface WidthRatio {
  /** Numerator over denominator, both in pixels. Null when either width refused. */
  ratio: number | null;
  state: RatioState;
  reason: string | null;
  numeratorPx: number | null;
  /** The denominator is named in every refusal, because a ratio without it is a different number. */
  denominatorPx: number | null;
  numeratorFdi: number;
  denominatorFdi: number;
}

/** One crown's width over another's, refused unless both are measured. */
export function widthRatio(numerator: ToothWidth, denominator: ToothWidth): WidthRatio {
  const base = {
    numeratorPx: numerator.widthPx,
    denominatorPx: denominator.widthPx,
    numeratorFdi: numerator.fdi,
    denominatorFdi: denominator.fdi,
  };
  const missing: string[] = [];
  if (numerator.state !== "ok" || numerator.widthPx == null)
    missing.push(`${numerator.fdi} has no width (${numerator.reason ?? "unknown"})`);
  if (denominator.state !== "ok" || denominator.widthPx == null)
    missing.push(`${denominator.fdi} has no width (${denominator.reason ?? "unknown"})`);
  if (missing.length) {
    return { ...base, ratio: null, state: "refused", reason: missing.join("; ") };
  }
  return {
    ...base,
    ratio: (numerator.widthPx as number) / (denominator.widthPx as number),
    state: "ok",
    reason: null,
  };
}

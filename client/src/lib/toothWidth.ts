/**
 * A crown's width, and the refusal when one of its two boundaries is not a contact.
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

export interface BoundaryEvidence {
  /** Photo column the boundary sits at, null when nothing was found. */
  x: number | null;
  kind: BoundaryKind;
  /** Rows of this crown's side that carried the typing. */
  rows: number;
  /** Columns the typing was read over. */
  cols: number;
}

export interface WidthInput {
  fdi: number;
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
  widthPx: number | null;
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
  if (faults.length || input.mesial.x == null || input.distal.x == null) {
    return {
      fdi: input.fdi,
      widthPx: null,
      state: "refused",
      reason: faults.length ? faults.join("; ") : "no column for a boundary on one side",
      failedSides,
    };
  }
  return {
    fdi: input.fdi,
    widthPx: Math.abs(input.distal.x - input.mesial.x),
    state: "ok",
    reason: null,
    failedSides: [],
  };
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

/** Shared types for the clause 3 harness. */

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  label?: string;
}

export type BoundaryName = "mesial" | "distal" | "incisal" | "cervical";
export const BOUNDARY_NAMES: BoundaryName[] = ["mesial", "distal", "incisal", "cervical"];

/** Where a boundary's evidence came from, and how strong it was. */
export interface BoundaryEvidence {
  name: BoundaryName;
  status: "found" | "not_found";
  method: string;
  /** share of scan lines that agreed with the fitted curve, 0..1 */
  support: number;
  /** residual of the fit, px (median absolute deviation) */
  residualPx: number | null;
  /** brightness or chroma step across the boundary, 0..1 enamel units */
  contrast: number;
  /** the fitted curve in image pixels */
  points: Pt[];
  /** closed-list cause when status is not_found */
  cause?: string;
}

export type ContourStatus = "contoured" | "detected_not_contoured" | "contour_rejected" | "not_detected";

export interface Gate {
  name: string;
  pass: boolean;
  detail: string;
}

export interface ContourClaim {
  fdi: number;
  status: ContourStatus;
  boundaries: Record<BoundaryName, BoundaryEvidence>;
  polygon: Pt[] | null;
  widthPx: number | null;
  widthSigmaPx: number | null;
  heightPx: number | null;
  heightSigmaPx: number | null;
  gates: Gate[];
  /** the four corners where the fitted curves meet, in patch coordinates (diagnostic) */
  corners?: { tl: { u: number; v: number }; tr: { u: number; v: number }; bl: { u: number; v: number }; br: { u: number; v: number } };
  /** clause 5, verbatim, when the tooth is not measurable */
  refusal?: string;
  /** named cause, from a closed list */
  cause?: string;
}

/** One tooth as the frame supplies it: a box, plus exact geometry on synthetic frames. */
export interface FrameTooth {
  fdi: number;
  box: Box;
  kind?: string;
  visibleShare?: number;
  gt?: Partial<Record<BoundaryName, Pt[]>>;
}

export interface Frame {
  id: string;
  w: number;
  h: number;
  rgb: Uint8Array;
  luma: Float32Array;
  /** R - G: gingiva and lip are chromatically red, enamel is not */
  rg: Float32Array;
  provenance: "synthetic" | "clinical";
  pxPerMm: number | null;
  rowAngleDeg: number | null;
  teeth: FrameTooth[];
  boxSource: string;
  /** crowns the frame was drawn with, when the box source is not the frame itself */
  drawnCrowns?: number;
  note?: string;
}

/** Clause 5, reproduced exactly. Do not re-punctuate. */
export const CLAUSE5_SENTENCE =
  "Not measurable on this frame — anatomical boundary could not be reliably identified.";

export const STANDING_CAVEAT =
  "Synthetic frames with geometry known by construction. No annotated clinical photograph exists in this repository, so nothing below is clinical accuracy.";

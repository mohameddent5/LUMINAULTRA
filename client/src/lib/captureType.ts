/**
 * Capture type (Additions item 6, Supplement section 2).
 *
 * The face mesh can tell a lips-together or rest view from an open smile, and
 * a missing face from a face. It cannot tell a cheek-retractor photo from a
 * wide smile, so "retracted" is only ever set by the user. This is a labelled
 * heuristic, not a trained classifier, and it has no accuracy figure.
 */
export type CaptureTypeId = "posed" | "relaxed" | "retracted" | "closeup";
export const CAPTURE_TYPE_LABEL: Record<CaptureTypeId, string> = {
  posed: "Posed smile",
  relaxed: "Relaxed / lips near rest",
  retracted: "Retracted (cheek retractors)",
  closeup: "Close-up, no face in frame",
};
export interface CaptureTypeInput {
  hasFace: boolean;
  /** Inner lip gap divided by the iris diameter in pixels, when known. */
  lipGapIris?: number | null;
}
/** Inner lip gap under this many iris diameters reads as rest (about 15%, same cut as the rest-display row). */
export const REST_GAP_IRIS = 0.15;
export function suggestCaptureType(i: CaptureTypeInput): { type: CaptureTypeId; basis: string } {
  if (!i.hasFace) return { type: "closeup", basis: "no face found in the photo" };
  if (i.lipGapIris == null || !Number.isFinite(i.lipGapIris)) return { type: "posed", basis: "face found, lip gap not measurable, treated as a posed smile" };
  if (i.lipGapIris < REST_GAP_IRIS) return { type: "relaxed", basis: `inner lip gap ${Math.round(i.lipGapIris * 100)}% of an iris, under ${REST_GAP_IRIS * 100}%` };
  return { type: "posed", basis: `inner lip gap ${Math.round(i.lipGapIris * 100)}% of an iris` };
}
/** Retracted views carry no lip or smile-arc information, so the registry withholds arc, gum display and lower third there. Close-ups use the existing missing-evidence abstain. */
export function metricCaptureType(t: CaptureTypeId): string { return t; }

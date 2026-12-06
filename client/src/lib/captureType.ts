/**
 * Capture type (Additions item 6, Supplement section 2).
 *
 * The face mesh can tell a lips-together or rest view from an open smile, and
 * a missing face from a face. It cannot tell a cheek-retractor photo from a
 * wide smile by the lip gap alone, because a retractor is not a landmark; what
 * it can see is where the lower lip sits relative to the central incisal
 * edges. On a smile the lip meets the crown, so the clearance is near zero; on
 * a retracted view the lip is held down at the vestibule and the whole crown
 * floats in dark space. That clearance, in central crown heights, is the one
 * retracted signal here. It is still a labelled heuristic, not a trained
 * classifier, it has no accuracy figure, and it cannot fire when the mesh
 * misses the lower lip, which is common when a retractor is in the mouth.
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
  /** Open space between the lower edge of the two central incisor boxes and the inner lower-lip contour, in central crown heights. */
  clearanceCrowns?: number | null;
}
/** Clearance above this many central crown heights is not reachable by a smile: on a smile the lower lip meets the crown and covers part of it or sits at the incisal edge, while a cheek retractor holds the lip down at the vestibule and leaves the whole crown floating in dark space. Our own screening cut, not a published one, and it has no accuracy figure. */
export const RETRACTED_CLEARANCE_CROWNS = 0.5;
/** Inner lip gap under this many iris diameters reads as rest (about 15%, same cut as the rest-display row). */
export const REST_GAP_IRIS = 0.15;
export function suggestCaptureType(i: CaptureTypeInput): { type: CaptureTypeId; basis: string } {
  if (!i.hasFace) return { type: "closeup", basis: "no face found in the photo" };
  const cl = i.clearanceCrowns;
  if (cl != null && Number.isFinite(cl) && cl > RETRACTED_CLEARANCE_CROWNS) return { type: "retracted", basis: `the lower lip sits ${cl.toFixed(2)} crown heights below the central incisal edges, past the ${RETRACTED_CLEARANCE_CROWNS} cut, so the lip is held away by a retractor` };
  const open_ = cl == null || !Number.isFinite(cl) ? ", and the lip-to-edge clearance is not measurable here, so a retractor cannot be ruled out" : "";
  if (i.lipGapIris == null || !Number.isFinite(i.lipGapIris)) return { type: "posed", basis: `face found, lip gap not measurable, treated as a posed smile${open_}` };
  if (i.lipGapIris < REST_GAP_IRIS) return { type: "relaxed", basis: `inner lip gap ${Math.round(i.lipGapIris * 100)}% of an iris, under ${REST_GAP_IRIS * 100}%${open_}` };
  return { type: "posed", basis: `inner lip gap ${Math.round(i.lipGapIris * 100)}% of an iris${open_}` };
}
/** How far the lower lip sits below the central incisal edges, in central crown heights. Positive means the lip is below the
 * edges with open space between them; near zero means the lip meets the crowns, which is what a smile looks like. Crown height
 * comes from the tooth box, so the ratio carries the box's own error; the row that uses it says so. Returns null when the mesh
 * missed the lower lip, the eye line is missing, or fewer than two maxillary teeth were found, because a ratio we cannot measure
 * must not be guessed. */
export function lipEdgeClearanceCrowns(i: {
  lowerLip?: { x: number; y: number }[] | null;
  ipl?: [{ x: number; y: number }, { x: number; y: number }] | null;
  teeth: { cx: number; by: number; bh: number; incisalDown?: boolean }[];
  region?: { x0: number; y0: number } | null;
}): number | null {
  const lip = i.lowerLip, ipl = i.ipl, region = i.region;
  if (!lip || lip.length < 5 || !ipl) return null;
  const up = i.teeth.filter((t) => t.incisalDown !== false);
  if (up.length < 2) return null;
  const th = Math.atan2(ipl[1].y - ipl[0].y, ipl[1].x - ipl[0].x), c = Math.cos(-th), s = Math.sin(-th);
  const ry = (p: { x: number; y: number }) => p.x * s + p.y * c;
  const x0 = region ? region.x0 : 0, y0 = region ? region.y0 : 0;
  const mid = up.reduce((a, t) => a + t.cx, 0) / up.length;
  const cen = [...up].sort((a, b) => Math.abs(a.cx - mid) - Math.abs(b.cx - mid)).slice(0, 2);
  const crown = cen.reduce((a, t) => a + t.bh, 0) / cen.length;
  if (!(crown > 0)) return null;
  const contour = lip.map((p) => ({ x: p.x, y: ry(p) })).sort((a, b) => a.x - b.x);
  const at = (x: number) => {
    const X = x + x0;
    for (let k = 0; k < contour.length - 1; k++) if (X >= contour[k].x && X <= contour[k + 1].x) {
      const f = (X - contour[k].x) / ((contour[k + 1].x - contour[k].x) || 1);
      return contour[k].y + f * (contour[k + 1].y - contour[k].y);
    }
    return NaN;
  };
  let sum = 0, used = 0;
  for (const t of cen) {
    const lipY = at(t.cx), edgeY = ry({ x: x0 + t.cx, y: y0 + t.by + t.bh });
    if (!Number.isFinite(lipY) || !Number.isFinite(edgeY)) continue;
    sum += lipY - edgeY; used++;
  }
  if (!used) return null;
  const r = sum / used / crown;
  return Number.isFinite(r) ? r : null;
}
/** Retracted views carry no lip or smile-arc information, so the registry withholds arc, gum display and lower third there. Close-ups use the existing missing-evidence abstain. */
export function metricCaptureType(t: CaptureTypeId): string { return t; }

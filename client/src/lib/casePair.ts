/**
 * The case pair, schema 1.3.0. For each case he designs: the source photo and the rendered design of the same frame at the same
 * pixel dimensions, plus a sidecar that says what the design was, what the app proposed, and what he did with it.
 *
 * 1.3.0 is additive: every tooth row now carries a review verdict, with not_reviewed written explicitly for a tooth he never
 * decided on, and accepted_ref says "proposal" when he accepted the proposal as it stands, so a zero delta is written down
 * instead of inferred from the absence of an edit. Nothing was removed or renamed, and a 1.2.0 file still reads.
 *
 * Field names are frozen with the schema author. Two facts this file must never blur:
 *  - calibration is recorded as ABSENT when no ruler scale was set. The app's 8.5 mm central-width figure is an assumption, not a
 *    measurement, and it is never written as a scale.
 *  - view is a suggestion from captureType, and it says so in view_basis. It is not a dentist-entered measurement.
 *
 * Coordinates: photo pixels, origin top-left, y down. autoDesign already returns photo pixels (it adds the region offsets), so
 * toPhotoSpace() is called with a zero origin; the function exists and is tested so that a future change feeding crop-space
 * points cannot write a silently shifted polygon.
 */
import type { AutoDesign } from "./autoDesign";
import { outlineSentence } from "./autoDesign";
import { KEY_SCOPE_NOTE, isPatientKey, validReview, collectionOf, isDataOrigin, reviewForExport, type ToothReview, type DataOrigin, type ExportedReview } from "./review";

export const CASE_PAIR_SCHEMA = "1.3.1";
/** The shared picture: two panels side by side and a caption bar under them. Recorded so the file describes its own image. */
export const SHARE_PANEL_W = 900;
export const SHARE_BAR_H = 90;
export const CASE_GRADE_SCALE = "app_grade_v1";

export type Pt = { x: number; y: number };

export interface CaseToothInput {
  fdi: number;
  name: string;
  side: string;
  /** what the Design view actually DISPLAYED for this tooth: the traced edge where the trace was accepted, else the
   *  parametric crown. This is the polygon he looked at and judged, so it is the one a training pair has to carry. */
  design: Pt[];
  /** which of the two the displayed polygon is - required, so no row can claim a proposal without saying where it came from */
  displaySource: "traced edge" | "proportions";
  /** the ideal-width layer: measured against the published width, drawn only above tolerance and inside the planning limit */
  ideal?: { width_px: number | null; ideal_width_px: number | null; delta_px: number | null; layer: "drawn" | "withheld" | "within_tolerance"; note?: string; low_confidence?: string } | null;
  /** the parametric crown on its own, whether or not it was the one displayed */
  parametric: Pt[];
  /** the traced tooth as photographed, when there is one */
  traced?: Pt[];
  /** the outline the trace produced when it was REFUSED, with the reasons, so a refusal is not lost from the case file */
  refused?: { outline: Pt[]; reasons: string[] };
  /** the cervical point used for height */
  cervical: Pt;
  /** his own contour for this tooth, when he retraced it */
  manual?: Pt[];
  outlineSource: "traced" | "proportions";
  marginSource: "measured" | "estimated" | "not_measurable";
  marginShiftPx: number;
  /** where the drawn crown's top came from, in the app's own words */
  heightSource: "visible tooth" | "measured gum line" | "standard proportion" | "not stated";
  /** the dentist's verdict on this tooth, when he gave one. Absent means not reviewed, never approved. */
  review?: ToothReview | null;
  /** the traced crown height against the proportional one, and whether the two were close enough to adopt */
  traceVsProportion?: { prop_h_px: number; trace_h_px: number; delta_pct: number; state: "agreed" | "disagree_kept_proportion" } | null;  /** the app's own confidence flag, kept apart from the dentist's verdict */
  confidence?: { low: boolean; reasons: string[] } | null;
  sentence: string;
}

export interface CaseCalibration {
  mm_per_px: number;
  method: "iris" | "interpupillary" | "face-width" | "manual";
  confidence: number;
  reference_px: number | null;
  label: string;
}

export interface CasePairInput {
  id: string;
  at: Date;
  appVersion: string;
  frame: { w: number; h: number };
  photoName: string;
  designName: string;
  view: { value: "posed" | "relaxed" | "retracted" | "closeup"; basis: string };
  calibration: CaseCalibration | null;
  /** the incisal plane the design was drawn to: which curve was used and which teeth were left out of it */
  incisal?: { basis: string; rejected: { fdi: number; reason: string }[] } | null;
  /** the gum line as drawn: measured margins, the teeth it interpolated across, and any central pair levelled for a clipped mask */
  gum?: { line: string; interpolated: { fdi: number; note: string }[]; levelled: { fdi: number; note: string }[] } | null;
  grade: "A" | "B" | "C";
  ageYears?: number | null;
  /** 32 hex characters made on the device at patient creation. Absent => the export says so and no held-out claim is possible. */
  patientKey?: string | null;
  /** what the dentist was reviewing: the rules proposal, or a named model's output */
  proposalSource?: { kind: "rules" | "model"; id: string } | null;
  /** the local collection the case was made in: an opaque profile id and the origin. Null => held-out metrics are refused. */
  collection?: { profile: string; origin: string } | null;
  /** reviews the app refused to write, with the reason, so a contradictory verdict is visible instead of silently dropped */
  reviewIssues?: { fdi: number; reason: string }[];
  /** what kind of evidence this is. Absent or unknown => unspecified; never inferred from the photo. */
  dataOrigin?: DataOrigin | null;
  /** true when the dentist tied this case to a selected local patient record. Absent => no patient is claimed. */
  patientRecordSelected?: boolean;
  /** the observation identity: a random local id for the case and the number of this save of it */
  localId?: string | null;
  saveSeq?: number | null;
  /** the crop the shared picture is taken from, in photo pixels, and the scale it is drawn at: a reader can reproduce it */
  designCrop?: { x: number; y: number; w: number; h: number; scale: number } | null;
  teeth: CaseToothInput[];
}

const round = (v: number) => Math.round(v * 10) / 10;
const bbox = (p: Pt[]) => {
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const poly = (p: Pt[] | undefined) => (p && p.length >= 3 ? p.map((q) => [round(q.x), round(q.y)]) : null);
const pt = (p: Pt | undefined) => (p ? [round(p.x), round(p.y)] : null);

/** Crop-space points to photo-space. Origin is the crop's top-left in photo pixels. */
export function toPhotoSpace(pts: Pt[], origin: { x0: number; y0: number }): Pt[] {
  return pts.map((q) => ({ x: q.x + origin.x0, y: q.y + origin.y0 }));
}

/** The cervical point of a written outline: the middle of its own top edge. The design's zenith is not used directly because a
 * cervical correction can place it above the drawn crown, and a cervical point that is not on the polygon is worse than useless to
 * a trainer. */
export function cervicalOnOutline(o: Pt[]): Pt {
  const yTop = Math.min(...o.map((q) => q.y));
  const band = o.filter((q) => q.y <= yTop + Math.max(1, 0.04 * (Math.max(...o.map((p) => p.y)) - yTop)));
  const xs = band.map((q) => q.x).sort((a, b) => a - b);
  return { x: xs[Math.floor(xs.length / 2)], y: yTop };
}

function measurement(t: { outline: Pt[]; traced?: Pt[]; cervical: Pt; source: string; marginSource: string }) {
  const o = t.outline;
  if (!o || o.length < 3) {
    return { outline_px: null, cervical_px: null, width_px: null, height_px: null, source: "not_measurable" };
  }
  const b = bbox(o);
  return {
    outline_px: poly(o),
    cervical_px: pt(cervicalOnOutline(o)),
    width_px: round(b.w),
    height_px: round(b.h),
    source: t.source,
  };
}

export function buildCaseSidecar(inp: CasePairInput): Record<string, unknown> {
  return {
    schema_version: CASE_PAIR_SCHEMA,
    case_id: inp.id,
    created_at: inp.at.toISOString(),
    app_version: inp.appVersion,
    // identity never enters this file: no name, no date of birth, no record number. The key is opaque and made on the
    // device, and the scope of that key is written next to it so nobody later pools cases that are not the same patient.
    patient: { age_years: inp.ageYears ?? null, key: isPatientKey(inp.patientKey) ? inp.patientKey : null },
    provenance: {
      key_present: isPatientKey(inp.patientKey),
      key_scope: KEY_SCOPE_NOTE,
      // only a person can say a case is clinical evidence. The app starts at unspecified and never upgrades it by looking
      // at the photo, so a non-patient fixture cannot be counted as clinical by accident.
      data_origin: isDataOrigin(inp.dataOrigin) ? inp.dataOrigin : "unspecified",
      // a case is patient-linked only when a record was explicitly selected; free text alone is not a patient
      patient_record: inp.patientRecordSelected && isPatientKey(inp.patientKey) ? "selected" : "none",
    },
    // the widest scope inside which the patient keys above can be trusted. Absent or mixed scope means no held-out number.
    collection: collectionOf(inp.collection?.profile, inp.collection?.origin),
    proposal_source: inp.proposalSource ?? { kind: "rules", id: inp.appVersion },
    // observation identity: random, made on the device, unchanged across navigation, reopen and every save of this case.
    // case_id above stays the salted receipt of one export; this is what a reader groups saves by.
    local_id: isPatientKey(inp.localId) ? inp.localId : null,
    save_seq: typeof inp.saveSeq === "number" && inp.saveSeq > 0 ? Math.floor(inp.saveSeq) : null,
    // a verdict that could not be written is listed here rather than quietly lost
    review_issues: inp.reviewIssues ?? [],
    source_photo: {
      ref: inp.photoName,
      width_px: inp.frame.w,
      height_px: inp.frame.h,
      view: inp.view.value,
      view_basis: inp.view.basis,
    },
    // absent, not substituted, when the dentist has not set a scale on a ruler
    calibration: inp.calibration,
    // the plane every crown bottom is drawn to, and the teeth whose own biting tip was left out of it
    incisal_plane: inp.incisal ?? null,
    gum_line: inp.gum ?? null,
    grade: { value: inp.grade, scale: CASE_GRADE_SCALE, source: "algorithm" },
    design_render: {
      ref: inp.designName,
      width_px: inp.frame.w,
      height_px: inp.frame.h,
      coordinate_space: "source_photo",
      // HOW THE SHARED PICTURE IS MADE, in full: this crop of the render, drawn at panel_w per panel (before, design),
      // over a caption bar of bar_h. Those four numbers reproduce the shared file's size from the file alone.
      share_picture: inp.designCrop ? {
        crop: { x_px: Math.round(inp.designCrop.x), y_px: Math.round(inp.designCrop.y), w_px: Math.round(inp.designCrop.w), h_px: Math.round(inp.designCrop.h) },
        panel_w: SHARE_PANEL_W,
        bar_h: SHARE_BAR_H,
        panel_h: Math.round((inp.designCrop.h / inp.designCrop.w) * SHARE_PANEL_W),
        size_px: { w: SHARE_PANEL_W * 2, h: Math.round((inp.designCrop.h / inp.designCrop.w) * SHARE_PANEL_W) + SHARE_BAR_H },
        panels: ["before", "design"],
      } : null,
    },
    teeth: inp.teeth.map((t) => {
      // A row that carries a displayed proposal must say which path drew it. Refusing here is cheaper than shipping a
      // training pair whose provenance nobody can establish later.
      if (!t.displaySource) throw new Error(`case tooth ${t.fdi}: the displayed proposal has no display_source`);
      // A review that does not hold together is refused here, naming the tooth, rather than exported as something a report
      // would count. A tooth he never decided on is written as not_reviewed, so it has its own shape in the file.
      if (t.review && !validReview(t.review)) throw new Error(`case tooth ${t.fdi}: the review is not valid (verdict, target, regions or edit count)`);
      const reviewRaw: ExportedReview & { needs_reaccept?: boolean } = reviewForExport(t.review);
      // the flag lives on the row, not inside the verdict: the verdict stays the dentist's own words
      const { needs_reaccept: needsReaccept, ...review } = reviewRaw;
      const retraced = !!(t.manual && t.manual.length >= 3);
      return {
        fdi: t.fdi,
        outline_source: t.outlineSource,
        margin_source: t.marginSource,
        // where the drawn crown's TOP came from: the tooth in the photo, a measured gum line, or the standard proportion
        height_source: t.heightSource,
        margin_shift_px: Math.round(t.marginShiftPx),
        edited: !!t.manual,
        sentence: t.sentence,
        ideal: t.ideal ?? null,
        // the traced crown height against the proportional one: agreed (and adopted) or kept at the proportion because the
        // two disagree too far to trust either blindly. Null when this tooth had no accepted trace to compare.
        trace_vs_proportion: t.traceVsProportion ?? null,
        // what the Design view displayed, and where it came from
        proposal: { ...measurement({ outline: t.design, cervical: t.cervical, source: "displayed", marginSource: t.marginSource }), display_source: t.displaySource },
        // the parametric crown by itself, displayed or not
        parametric: measurement({ outline: t.parametric, cervical: t.cervical, source: "estimated", marginSource: t.marginSource }),
        traced: t.traced && t.traced.length >= 3
          ? measurement({ outline: t.traced, cervical: t.cervical, source: "traced", marginSource: t.marginSource })
          : { outline_px: null, cervical_px: null, width_px: null, height_px: null, source: "not_measurable" },
        // A refused trace used to be dropped from the export entirely, which left the case files holding only the traces
        // the app accepted. The refusals are the cases that teach most, so the rejected outline and its reasons are kept
        // here; nothing reads them as a measurement.
        refused: t.refused && t.refused.outline.length >= 3
          ? { ...measurement({ outline: t.refused.outline, cervical: t.cervical, source: "refused", marginSource: t.marginSource }), reasons: t.refused.reasons }
          : null,
        // what the dentist ended up with. Null unless he edited this tooth: a row where he did nothing must not read as a
        // row where he approved something, or a model learns that every case was accepted exactly as proposed.
        review,
        // An acceptance binds to the outline he actually saw. When the design changed after he accepted it, the row says
        // so: the verdict is kept, and needs_reaccept marks it for a second look rather than dropping it.
        needs_reaccept: !!needsReaccept,
        // when he accepted the proposal as it stands, the zero delta is written down here rather than left to be inferred
        // from the verdict alone. Null on every other row, including a retrace, whose own outline is in accepted below.
        accepted_ref: review.verdict === "accept_unchanged" && !retraced && !needsReaccept ? "proposal" : null,
        confidence: t.confidence ?? null,
        accepted: t.manual && t.manual.length >= 3
          ? measurement({ outline: t.manual, cervical: t.cervical, source: "edited", marginSource: t.marginSource })
          : null,
      };
    }),
  };
}

export function caseId(at: Date, salt: string): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `case-${stamp}-${salt}`;
}

/** Map a design's teeth to the sidecar input. Kept here so the mapping is testable without the UI. */
export function teethFromDesign(d: AutoDesign | null, manualFor: (centre: Pt, widthPx: number) => Pt[] | null): CaseToothInput[] {
  if (!d) return [];
  return d.teeth.filter((t) => !t.extra).map((t) => {
    // what the Design view draws: the parametric crown, on every tooth (designDraw.ts). The traced edge is the Outline
    // layer, not the design, so it must never be written as the proposal again.
    const displayed = t.poly;
    // the width passed here is the search radius for a manual contour near this tooth, so it must be in PHOTO PIXELS.
    // It was wMm, the width in millimetres, which shrank the radius about tenfold and meant a retrace was never matched:
    // no tooth ever came out of the export as edited, so the training loop could not see a single correction.
    // Match on the crown's CENTRE, not its biting tip: a retrace drawn in the cervical half of a tooth is still that
    // tooth's retrace, and matching against the tip left it unmatched whenever the contour sat low.
    const cx = t.poly.reduce((a, q) => a + q.x, 0) / Math.max(1, t.poly.length);
    const cy = t.poly.reduce((a, q) => a + q.y, 0) / Math.max(1, t.poly.length);
    const manual = manualFor({ x: cx, y: cy }, Math.max(1, t.wPx ?? (t.wMm || 1) * 10));
    return {
      fdi: t.fdi,
      name: t.name,
      side: t.side,
      design: displayed,
      displaySource: "proportions" as "traced edge" | "proportions",
      parametric: t.poly,
      traced: t.real,
      refused: t.real
        ? undefined
        : t.trace && t.trace.outline.length >= 3
          ? { outline: t.trace.outline, reasons: t.trace.reasons.length ? t.trace.reasons : ["trace refused"] }
          : t.approximate
            ? { outline: t.approximate.outline, reasons: [t.approximate.reason] }
            : undefined,
      cervical: t.zenith,
      manual: manual ?? undefined,
      outlineSource: (t.draw ? "traced" : "proportions") as "traced" | "proportions",
      marginSource: (t.marginFrom === "measured" ? "measured" : t.marginFrom === "estimated" ? "estimated" : "not_measurable") as "measured" | "estimated" | "not_measurable",
      marginShiftPx: t.marginShiftPx ?? 0,
      heightSource: (t.marginFrom === "measured" ? "measured gum line" : t.heightNote && /visible tooth/.test(t.heightNote) ? "visible tooth" : t.heightNote ? "standard proportion" : "not stated") as "visible tooth" | "measured gum line" | "standard proportion" | "not stated",
      sentence: outlineSentence(t),
      ideal: t.idealWPx === undefined ? null : {
        width_px: t.wPx ?? null,
        ideal_width_px: t.idealWPx ?? null,
        delta_px: t.idealDeltaPx ?? null,
        layer: t.idealPoly ? "drawn" as const : t.idealNotDrawn && /planning/.test(t.idealNotDrawn) ? "withheld" as const : "within_tolerance" as const,
        note: t.idealNotDrawn,
        low_confidence: t.lowConfidence,
      },
    };
  });
}

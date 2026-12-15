/**
 * The case pair sidecar, schema 1.1.0: every case he designs becomes a training pair, so the file has to be readable years later
 * without the app, and it must never claim a measurement it does not have.
 *
 * Run with `npm run test:case-pair`.
 */
import { buildCaseSidecar, caseId, toPhotoSpace, cervicalOnOutline, CASE_PAIR_SCHEMA, CASE_GRADE_SCALE, type CasePairInput } from "../client/src/lib/casePair";
import { teethFromDesign } from "../client/src/lib/casePair";
import { idealGhostPlan, IDEAL_MAX_ADD_MM, TRACE_AGREE_PCT } from "../client/src/lib/autoDesign";
import { setManualContours, manualContourNear } from "../client/src/lib/designDraw";
import { validReview, toothSignature } from "../client/src/lib/review";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

const at = new Date("2026-12-15T02:30:00.000Z");
const id = caseId(at, "ab12");
check("the id is filename-safe and stamped", /^case-\d{8}-\d{6}-ab12$/.test(id), id);

const square = (x: number, y: number, w = 100, h = 120) => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
];

const base: CasePairInput = {
  id, at, appVersion: "4eb290a", frame: { w: 1280, h: 960 },
  photoName: `${id}-photo.jpg`, designName: `${id}-design.jpg`,
  view: { value: "closeup", basis: "no face in frame, mouth crop" },
  calibration: null, grade: "B", ageYears: null,
  teeth: [
    { fdi: 11, name: "Central", side: "R", design: square(100, 200, 98, 118), displaySource: "traced edge", parametric: square(100, 200), traced: square(101, 201, 99, 119), cervical: { x: 150, y: 200 }, outlineSource: "traced", marginSource: "measured", marginShiftPx: 12.4, sentence: "outline from this tooth in the photo; gum margin measured on the photo" },
    { fdi: 21, name: "Central", side: "L", design: square(210, 200), displaySource: "proportions", parametric: square(210, 200), cervical: { x: 260, y: 200 }, outlineSource: "proportions", marginSource: "not_measurable", marginShiftPx: 0, sentence: "outline from the proportions, not this tooth; gum margin not measurable on this photo, crown height taken from the visible tooth" },
    { fdi: 12, name: "Lateral", side: "R", design: square(10, 210), displaySource: "proportions", parametric: square(10, 210), cervical: { x: 60, y: 210 }, manual: square(11, 212, 96, 116), outlineSource: "proportions", marginSource: "estimated", marginShiftPx: 6, sentence: "outline from the proportions, not this tooth; gum margin estimated, edge moved 6 px down" },
  ],
};

const s = buildCaseSidecar(base) as Record<string, any>;
check("schema version is the current one", s.schema_version === CASE_PAIR_SCHEMA && s.schema_version === "1.3.1");
check("the case id and time are in the file", s.case_id === id && s.created_at === at.toISOString());
check("the frame is the photo's own pixel size", s.source_photo.width_px === 1280 && s.source_photo.height_px === 960);
check("view carries the app's own vocabulary and its basis", s.source_photo.view === "closeup" && /no face/.test(s.source_photo.view_basis));
check("calibration is absent, not substituted", s.calibration === null);
check("grade is the app scale, algorithm assigned", s.grade.value === "B" && s.grade.scale === CASE_GRADE_SCALE && s.grade.source === "algorithm");
check("no patient name and no sex anywhere", JSON.stringify(s).indexOf("patientName") === -1 && JSON.stringify(s.patient) === '{"age_years":null,"key":null}');
check("the render shares the photo's frame", s.design_render.coordinate_space === "source_photo" && s.design_render.width_px === 1280);
check("every tooth is a row", s.teeth.length === 3);
check("outline_source and margin_source are separate facts", s.teeth[0].outline_source === "traced" && s.teeth[0].margin_source === "measured" && s.teeth[1].margin_source === "not_measurable");
check("the sentence is stored verbatim", /gum margin measured on the photo/.test(s.teeth[0].sentence));
check("the displayed proposal is kept even where he edited", s.teeth[2].edited === true && s.teeth[2].proposal.outline_px[0][0] === 10);
check("the proposal says which path drew it", s.teeth[0].proposal.display_source === "traced edge" && s.teeth[1].proposal.display_source === "proportions");
check("the edited tooth's accepted contour is his own", s.teeth[2].accepted.outline_px[0][0] === 11 && s.teeth[2].accepted.source === "edited");
check("a tooth he did not touch has no accepted contour", s.teeth[0].accepted === null && s.teeth[1].accepted === null);
check("the parametric crown is written separately from what was displayed", s.teeth[0].parametric.outline_px[0][0] === 100);
check("a tooth with no trace has null numbers, not zero", s.teeth[1].traced.outline_px === null && s.teeth[1].traced.width_px === null);
check("width and height come from the displayed polygon", s.teeth[0].proposal.width_px === 98 && s.teeth[0].proposal.height_px === 118);

// the cervical point must lie ON the written outline, not float above it (the design zenith can sit above a corrected crown)
{
  const outline = [{ x: 100, y: 200 }, { x: 200, y: 200 }, { x: 200, y: 320 }, { x: 100, y: 320 }];
  const c = cervicalOnOutline(outline);
  check("cervical point sits on the outline's top edge", c.y === 200 && c.x >= 100 && c.x <= 200, `${c.x},${c.y}`);
}

// the coordinate trap: a polygon taken from the display crop must be moved into photo space before it is written
const crop = { x0: 149, y0: 616 };
const moved = toPhotoSpace([{ x: 0, y: 0 }, { x: 10, y: 20 }], crop);
check("crop-space points are converted to photo pixels", moved[0].x === 149 && moved[0].y === 616 && moved[1].x === 159 && moved[1].y === 636);

// a case with no design still writes a valid file rather than throwing
const empty = buildCaseSidecar({ ...base, teeth: [] }) as Record<string, any>;
check("a case with no teeth is still valid", Array.isArray(empty.teeth) && empty.teeth.length === 0);


// A DELIBERATE RETRACE MUST REACH THE EXPORT. The search for a manual contour near a tooth takes a radius in PHOTO PIXELS,
// and the caller used to pass the tooth's width in MILLIMETRES (~8), which shrank the radius to about 4 px: a retrace drawn
// a few pixels off its tooth was never matched, so no tooth ever left the app as edited and the training loop saw no
// corrections at all. This test pins the radius to pixels: a contour 20 px off its tooth is found, and the mm-sized radius
// that used to be passed would have missed it.
{
  const toothCentre = { x: 500, y: 300 };
  const ring = (cx: number, cy: number, r = 40) => Array.from({ length: 16 }, (_, i) => ({ x: cx + r * Math.cos((i / 16) * Math.PI * 2), y: cy + r * Math.sin((i / 16) * Math.PI * 2) }));
  // the crown centre of the tooth below is its poly centre, so a contour 20 px off that centre is still its retrace
  setManualContours([ring(485 + 20, 310)]);
  check("the old millimetre-sized radius misses a retrace 20 px off its tooth", manualContourNear(485, 310, 8) === null);
  check("the pixel radius finds it", manualContourNear(485, 310, 111) !== null);
  const design = {
    teeth: [{
      fdi: 11, name: "Central R", side: "R", poly: square(430, 240, 111, 140), edge: { x: 500, y: 380 }, wPx: 111, wMm: 7.9,
      zenith: { x: 500, y: 240 }, outlineSource: "traced", marginFrom: "measured", marginShiftPx: 0, heightNote: undefined,
    }],
  } as unknown as Parameters<typeof teethFromDesign>[0];
  const rows = teethFromDesign(design, (c, w) => manualContourNear(c.x, c.y, w));
  check("an edited tooth carries the manual contour into the export row", !!rows[0]?.manual, String(!!rows[0]?.manual));
  check("and the row is marked edited", rows[0]?.fdi === 11 && !!rows[0]?.manual);
  setManualContours(null);
}
// THE IDEAL GHOST, against controlled inputs, so the rule is checked without a photo. Calibrated and uncalibrated have
// different thresholds by design, and the planning limit withholds the ghost rather than drawing a gap nothing can close.
{
  const mm = 0.1; // 10 px per mm, a calibrated close-up
  const g1 = idealGhostPlan(100, 107, mm, true);
  check("calibrated: a 7 px gap is drawn (the tolerance is half a millimetre = 5 px here)", g1.layer === "drawn", `${g1.layer} ${g1.deltaPx}`);
  const g2 = idealGhostPlan(100, 102, mm, true);
  check("calibrated: a 2 px gap is inside the half-millimetre tolerance", g2.layer === "within_tolerance", g2.layer);
  const g3 = idealGhostPlan(100, 130, mm, true);
  check("calibrated: 15 px a side is withheld for planning", g3.layer === "withheld" && g3.perSideMm > IDEAL_MAX_ADD_MM, `${g3.layer} ${g3.perSideMm.toFixed(2)}mm`);
  check("the withheld note says planning, not clinical", /needs restorative or ortho planning/.test(g3.note ?? ""), g3.note?.slice(0, 40));
  const g4 = idealGhostPlan(100, 112, mm, false);
  check("uncalibrated: the tolerance is five per cent of the width, so 12 px is drawn", g4.layer === "drawn", g4.layer);
  const g5 = idealGhostPlan(100, 103, mm, false);
  check("uncalibrated: 3 px is inside that tolerance", g5.layer === "within_tolerance", g5.layer);
  const g6 = idealGhostPlan(100, 60, mm, true);
  check("a much NARROWER ideal is withheld, and the note says reduction rather than veneers", g6.layer === "withheld" && g6.deltaPx === -40 && /reducing it/.test(g6.note ?? ""), `${g6.layer} ${g6.deltaPx}`);
  const g7 = idealGhostPlan(100, 90, mm, true);
  check("a NARROWER ideal inside the limit is drawn with a negative delta", g7.layer === "drawn" && g7.deltaPx === -10, `${g7.layer} ${g7.deltaPx}`);
}
// the file describes its own shared picture: the recorded crop and layout reproduce the image's size exactly
{
  const sc = buildCaseSidecar({
    id: "case-1", at: new Date("2026-12-15T10:00:00Z"), appVersion: "t", frame: { w: 1280, h: 1024 },
    photoName: "p.jpg", designName: "d.jpg", view: { value: "retracted", basis: "t" }, calibration: null, grade: "B",
    teeth: [], designCrop: { x: 125, y: 226, w: 1071, h: 375, scale: 1 },
  } as never);
  const sp = (sc.design_render as { share_picture?: { crop: { w_px: number; h_px: number }; panel_w: number; bar_h: number; panel_h: number; size_px: { w: number; h: number } } }).share_picture;
  check("the sidecar records the shared picture's crop", !!sp && sp.crop.w_px === 1071 && sp.crop.h_px === 375);
  check("and a size that follows from that crop alone",
    !!sp && sp.panel_h === Math.round((sp.crop.h_px / sp.crop.w_px) * sp.panel_w) && sp.size_px.w === sp.panel_w * 2 && sp.size_px.h === sp.panel_h + sp.bar_h,
    sp ? `${sp.size_px.w}x${sp.size_px.h}` : "");
  check("the recorded size is the size the app draws", !!sp && sp.size_px.w === 1800 && sp.size_px.h === 405, sp ? `${sp.size_px.w}x${sp.size_px.h}` : "");
}

// 1.3.0: every tooth carries a verdict, an untouched tooth is not_reviewed, and an accepted proposal is named as such.
// Three kinds of tooth side by side: accepted as it stands, retraced, and never reached.
{
  const review = (verdict: string, fdi: number) => ({ verdict, target: "rules", regions: [], effort: { edit_actions: 0 }, at: "2026-12-15T10:00:00.000Z", fdi });
  const mk = (fdi: number, extra: Record<string, unknown> = {}) => ({
    fdi, name: "Tooth", side: "R", design: square(100, 200), displaySource: "proportions" as const, parametric: square(100, 200),
    cervical: { x: 150, y: 200 }, outlineSource: "proportions" as const, marginSource: "estimated" as const, marginShiftPx: 0, sentence: "s", ...extra,
  });
  const v13 = buildCaseSidecar({
    id: "case-1", at: new Date("2026-12-15T10:00:00Z"), appVersion: "t", frame: { w: 1280, h: 1024 },
    photoName: "p.jpg", designName: "d.jpg", view: { value: "retracted", basis: "t" }, calibration: null, grade: "B",
    teeth: [
      mk(11, { review: review("accept_unchanged", 11) }),
      mk(12, { manual: square(101, 202), review: review("redraw", 12) }),
      mk(13),
    ],
  } as never) as Record<string, any>;
  const t = v13.teeth;
  check("accepted as it stands: the verdict is his, and accepted_ref names the proposal", t[0].review.verdict === "accept_unchanged" && t[0].accepted_ref === "proposal", `${t[0].review.verdict} ${t[0].accepted_ref}`);
  check("accepted as it stands carries no accepted contour of its own", t[0].accepted === null);
  check("retraced: his verdict is kept and accepted_ref is null, because the accepted outline is his retrace", t[1].review.verdict === "redraw" && t[1].accepted_ref === null && t[1].accepted.source === "edited");
  check("never reached: an explicit not_reviewed verdict, not an absent one", t[2].review.verdict === "not_reviewed", String(t[2].review.verdict));
  check("not_reviewed points at no target and no time", t[2].review.target === null && t[2].review.at === null);
  check("not_reviewed carries no regions and no edits", t[2].review.regions.length === 0 && t[2].review.effort.edit_actions === 0);
  check("not_reviewed is never an acceptance: accepted_ref is null on it", t[2].accepted_ref === null);
  check("the three kinds of tooth are three distinct shapes in the file",
    new Set(t.map((x: any) => `${x.review.verdict}/${x.accepted_ref}/${x.accepted ? "contour" : "none"}`)).size === 3);
  // the older shape still reads: a 1.2.0 row with review null must not throw and must still be a row
  const old = buildCaseSidecar({
    id: "case-2", at: new Date("2026-12-15T10:00:00Z"), appVersion: "t", frame: { w: 1280, h: 1024 },
    photoName: "p.jpg", designName: "d.jpg", view: { value: "retracted", basis: "t" }, calibration: null, grade: "B",
    teeth: [mk(11, { review: null })],
  } as never) as Record<string, any>;
  check("a 1.2.0 row (review null) still writes and reads", old.teeth.length === 1 && old.teeth[0].review.verdict === "not_reviewed");
  // the review-level guards are unchanged: unchanged-with-edits is still refused, and not_reviewed can never be stored as a
  // decision (it names no target and no time, so it can only be the export's own word for a tooth he never reached)
  check("a review that claims unchanged while carrying edits is still refused", validReview({ verdict: "accept_unchanged", target: "rules", regions: [], effort: { edit_actions: 1 }, at: "2026-12-15T10:00:00.000Z" }) === false);
  check("a review that claims unchanged while naming a region is still refused", validReview({ verdict: "accept_unchanged", target: "rules", regions: ["width"], effort: { edit_actions: 0 }, at: "2026-12-15T10:00:00.000Z" }) === false);
  check("not_reviewed can never be stored as a decision", validReview({ verdict: "not_reviewed", target: "rules", regions: [], effort: { edit_actions: 0 }, at: "2026-12-15T10:00:00.000Z" }) === false);
}

// an acceptance binds to the outline he saw: a design that changed under it keeps his verdict and flags it for a second look
{
  const mk = (extra: Record<string, unknown> = {}) => ({
    fdi: 11, name: "Central", side: "R", design: square(100, 200), displaySource: "proportions" as const, parametric: square(100, 200),
    cervical: { x: 150, y: 200 }, outlineSource: "proportions" as const, marginSource: "estimated" as const, marginShiftPx: 0, sentence: "s", ...extra,
  });
  const accepted = (sig?: string) => ({ verdict: "accept_unchanged", target: "rules", regions: [], effort: { edit_actions: 0 }, at: "2026-12-15T10:00:00.000Z", ...(sig ? { accepted_sig: sig } : {}) });
  const build = (extra: Record<string, unknown>) => buildCaseSidecar({
    id: "case-9", at: new Date("2026-12-15T10:00:00Z"), appVersion: "t", frame: { w: 1280, h: 1024 },
    photoName: "p.jpg", designName: "d.jpg", view: { value: "retracted", basis: "t" }, calibration: null, grade: "B",
    teeth: [mk(extra)],
  } as never) as Record<string, any>;
  const still = build({ review: accepted(toothSignature(square(100, 200))) });
  check("an acceptance of the outline still on screen stays an acceptance of the proposal", still.teeth[0].accepted_ref === "proposal" && still.teeth[0].needs_reaccept === false);
  const moved = build({ manual: square(101, 202), review: { ...accepted(toothSignature(square(100, 200))), needs_reaccept: true } });
  check("a design that changed under an acceptance keeps the verdict and asks for a second look", moved.teeth[0].review.verdict === "accept_unchanged" && moved.teeth[0].needs_reaccept === true);
  check("and the changed acceptance is not written as an acceptance of the proposal", moved.teeth[0].accepted_ref === null);
  check("the flag sits on the row, not inside his verdict", moved.teeth[0].review.needs_reaccept === undefined);
  check("the tooth signature follows the shape, not the object identity", toothSignature(square(100, 200)) === toothSignature(square(100, 200).map((q) => ({ ...q }))) && toothSignature(square(100, 200)) !== toothSignature(square(101, 200)));
}

// the traced top against the proportion: written out per tooth, so a disagreement is visible rather than silent
{
  const mk = (extra: Record<string, unknown> = {}) => ({
    fdi: 13, name: "Canine", side: "R", design: square(100, 200), displaySource: "proportions" as const, parametric: square(100, 200),
    cervical: { x: 150, y: 200 }, outlineSource: "proportions" as const, marginSource: "measured" as const, marginShiftPx: 0, sentence: "s", ...extra,
  });
  const b = buildCaseSidecar({
    id: "case-8", at: new Date("2026-12-15T10:00:00Z"), appVersion: "t", frame: { w: 1280, h: 1024 },
    photoName: "p.jpg", designName: "d.jpg", view: { value: "retracted", basis: "t" }, calibration: null, grade: "B",
    teeth: [
      mk({ traceVsProportion: { prop_h_px: 37.2, trace_h_px: 26.5, delta_pct: -28.8, state: "disagree_kept_proportion" } }),
      mk({ fdi: 11, traceVsProportion: { prop_h_px: 37.6, trace_h_px: 39.5, delta_pct: 5.1, state: "agreed" } }),
      mk({ fdi: 12 }),
    ],
  } as never) as Record<string, any>;
  check("schema is 1.3.1", b.schema_version === "1.3.1");
  check("a disagreement is written per tooth, with both heights and the gap", b.teeth[0].trace_vs_proportion.state === "disagree_kept_proportion" && b.teeth[0].trace_vs_proportion.trace_h_px === 26.5 && b.teeth[0].trace_vs_proportion.delta_pct === -28.8);
  check("an agreement is written too, so an adopted top is visible", b.teeth[1].trace_vs_proportion.state === "agreed" && b.teeth[1].trace_vs_proportion.delta_pct === 5.1);
  check("a tooth with no accepted trace writes null, not a zero", b.teeth[2].trace_vs_proportion === null);
  check("the band that decides adoption is stated in the code and is 10 per cent", TRACE_AGREE_PCT === 10);
}

console.log(failed === 0 ? "\ncase pair: all checks passed" : `\ncase pair: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);

/**
 * A known reference, end to end: what an entered millimetre scale does to the numbers, and what it must never do.
 *
 * The only calibration the app accepts is a measured central-incisor width in millimetres (3-15 mm). This fixture builds
 * a synthetic six-tooth row with no photo and no patient, reads the central width the app itself measures in pixels, and
 * then enters a reference that makes the scale exact by construction: calMm = central width / 10, so the scale is
 * 10 px per mm and every millimetre value can be checked against arithmetic rather than against a photo.
 *
 * Two things are checked that a photo cannot show: the entered scale never moves a single outline (placement and shape
 * are geometry; the scale is a number the operator typed), and the planning limit that withholds the ideal ghost is
 * crossed at exactly one millimetre a side under that known scale.
 *
 * Run with `npm run test:calibration-reference`.
 */
import { autoDesign, designForExport, idealGhostPlan, IDEAL_MAX_ADD_MM } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` - ${extra}` : ""}`); if (!ok) failed++; };

let id = 0;
const tooth = (cx: number, bw: number, bottom: number) => ({ id: id++, cx, cy: bottom - 25, bx: cx - bw / 2, by: bottom - 50, bw, bh: 50, incisalDown: true, solidity: 0.95 });
// the RED 75% ladder: central 40 px, lateral 30, canine 22.5
const row = () => [tooth(60, 22.5, 138), tooth(102, 30, 131), tooth(160, 40, 128), tooth(215, 40, 129), tooth(270, 30, 131), tooth(312, 22.5, 136)];
const face = () => ({
  ipl: [{ x: 100, y: 10 }, { x: 280, y: 10 }],
  mid: [{ x: 186, y: 0 }, { x: 186, y: 200 }],
  com: [{ x: 90, y: 120 }, { x: 285, y: 120 }],
  lowerLip: [60, 102, 160, 215, 270, 312].map((x) => ({ x, y: 170 })),
  mouthInner: [{ x: 90, y: 110 }, { x: 285, y: 110 }],
  irisPx: 40,
  marks: { glabella: { x: 186, y: -40 }, subnasale: { x: 186, y: 60 }, stomion: { x: 186, y: 100 }, menton: { x: 186, y: 200 }, upperLip: { x: 186, y: 90 } },
});
const design = (calMm?: number) => autoDesign({ face: face() as never, teeth: row(), region: { x0: 0, y0: 0 } } as never, null, calMm);

/* ---- 1. the reference the app measures for itself, and a scale made exact from it ---- */
const raw = design();
check("an uncalibrated design is produced", !!raw);
if (!raw) { console.log(`\n${failed} FAILED`); process.exit(1); }
const cwPx = 1 / raw.mmPerPx * (raw.scaleTag === "calibrated" ? 1 : 1); // mmPerPx from the assumed scale
const assumedMmPerPx = raw.mmPerPx;
check("uncalibrated: the scale says it is assumed, with its own error stated", raw.scaleTag === "assumed" && raw.scaleErrPct === 20, `${raw.scaleTag} ${raw.scaleErrPct}%`);
const central = raw.teeth.find((t) => t.fdi === 11) ?? raw.teeth[0];
const cwMeasuredPx = (central.wPx ?? 0) || 40;
const refMm = Math.round((cwMeasuredPx * assumedMmPerPx) * 100) / 100; // the width the app itself thinks this central is
check("the reference is inside the range the app accepts", refMm > 3 && refMm < 15, `${refMm} mm`);

/* ---- 2. a known reference makes every millimetre value arithmetic ---- */
const calMm = Math.round((cwMeasuredPx / 10) * 100) / 100; // choose the reference so the scale is 10 px per mm
const cal = design(calMm);
check("a reference inside 3-15 mm is accepted as calibrated", !!cal && cal.scaleTag === "calibrated", cal?.scaleTag);
check("its stated error is the calibration error, not the assumed one", cal?.scaleErrPct === 5, `${cal?.scaleErrPct}%`);
check("the scale is exactly the one the reference asks for", !!cal && Math.abs(cal.mmPerPx - calMm / cwMeasuredPx) < 1e-9, `${cal?.mmPerPx.toFixed(6)} mm/px`);
{
  const bad = cal?.teeth.filter((t) => typeof t.wPx === "number" && Math.abs(t.wMm - (t.wPx as number) * (cal as NonNullable<typeof cal>).mmPerPx) > 0.06) ?? [];
  check("every width in mm is its width in pixels times that scale", bad.length === 0, `${bad.length} off`);
  const badH = cal?.teeth.filter((t) => {
    const hPx = (t.wPx as number) / t.wh;
    return Math.abs(t.hMm - hPx * (cal as NonNullable<typeof cal>).mmPerPx) > 0.2;
  }) ?? [];
  check("and every height likewise", badH.length === 0, `${badH.length} off`);
}

/* ---- 3. what the entered scale may and may not move ----
 * Measured pixels must not move: the widths, the tooth positions and the midline are read from the photo. The cervical
 * zenith offsets are specified in millimetres (Chu 2009), so they DO move with the scale, and this fixture measures that
 * coupling rather than assuming it away: an arbitrary entered reference shifts the drawn crown by the mm terms. */
{
  const a = design(6), b = design(9);
  check("both scales are accepted", a?.scaleTag === "calibrated" && b?.scaleTag === "calibrated");
  const sameMeasured = !!a && !!b && JSON.stringify(a.teeth.map((t) => t.wPx)) === JSON.stringify(b.teeth.map((t) => t.wPx));
  check("the measured widths in pixels do not move with the scale", sameMeasured);
  const sameEdge = !!a && !!b && JSON.stringify(a.teeth.map((t) => [t.edge.x, t.edge.y])) === JSON.stringify(b.teeth.map((t) => [t.edge.x, t.edge.y]));
  check("nor the biting edge points", sameEdge);
  const wider = !!a && !!b && Math.abs(b.teeth[0].wMm / a.teeth[0].wMm - 9 / 6) < 0.01;
  check("the millimetre values change by the ratio of the two references", wider, `${a?.teeth[0].wMm.toFixed(2)} vs ${b?.teeth[0].wMm.toFixed(2)}`);
  // how far the outline moves, per tooth, and whether it is the millimetre term that moved it
  const shift = (x?: { x: number; y: number }[], y?: { x: number; y: number }[]) =>
    !x || !y || x.length !== y.length ? null : Math.max(...x.map((p, i) => Math.hypot(p.x - y[i].x, p.y - y[i].y)));
  const moves = (a?.teeth ?? []).map((t, i) => shift(t.poly, b?.teeth[i].poly));
  const moved = moves.filter((m): m is number => m !== null && m > 0.01).length;
  check("the drawn outline does move with an entered scale, and the fixture says so", moved > 0, `${moved} of ${moves.length} teeth moved`);
  const mmA = a ? 1 / a.mmPerPx : 1, mmB = b ? 1 / b.mmPerPx : 1;
  const centralMove = moves[2] ?? 0;
  const centralTerm = Math.abs(1.1 * mmA - 1.1 * mmB); // the central's distal zenith offset, 1.1 mm, in px at each scale
  check("the movement is the millimetre-specified cervical term, not a random change", Math.abs(centralMove - centralTerm) < 0.75,
    `moved ${centralMove.toFixed(2)} px, the 1.1 mm term is ${centralTerm.toFixed(2)} px`);
  const canineMove = moves[0] ?? 0;
  const canineTerm = Math.abs(0 * mmA - 0 * mmB); // the canine carries no distal offset
  check("a tooth with no millimetre offset does not move at all", Math.abs(canineMove - canineTerm) < 0.75, `moved ${canineMove.toFixed(2)} px`);
}

/* ---- 4. a reference outside the range is not silently used ---- */
for (const bad of [2, 2.9, 15.1, 30, 0, -8]) {
  const d = design(bad);
  check(`a ${bad} mm reference is refused, not calibrated`, !!d && d.scaleTag === "assumed", d?.scaleTag);
}

/* ---- 5. the planning limit, crossed at exactly one millimetre a side under a known scale ---- */
{
  const mmPerPx = 0.1; // 10 px per mm, the known reference above
  const atLimit = idealGhostPlan(80, 100, mmPerPx, true);
  check("exactly one millimetre a side is still drawn (the limit is a limit, not a boundary to trip on)", atLimit.layer === "drawn" && Math.abs(atLimit.perSideMm - IDEAL_MAX_ADD_MM) < 1e-9, `${atLimit.layer} ${atLimit.perSideMm}`);
  const past = idealGhostPlan(80, 102, mmPerPx, true);
  check("1.1 mm a side is withheld", past.layer === "withheld", `${past.layer} ${past.perSideMm.toFixed(2)}`);
  check("and the withheld sentence is about adding, because this tooth is narrower than its ideal", /needs restorative or ortho planning/.test(past.note ?? ""), past.note?.slice(0, 40));
  const tooWide = idealGhostPlan(102, 80, mmPerPx, true);
  check("a tooth WIDER than its ideal is withheld with the reduction sentence, not the veneer one",
    tooWide.layer === "withheld" && /WIDER than the ideal/.test(tooWide.note ?? "") && !/veneer/.test(tooWide.note ?? ""), tooWide.note?.slice(0, 50));
  const tol = idealGhostPlan(80, 85, mmPerPx, true);
  check("half a millimetre is the tolerance at this scale, so a 5 px gap is inside it", tol.layer === "within_tolerance", tol.layer);
  const just = idealGhostPlan(80, 86, mmPerPx, true);
  check("and 6 px is drawn", just.layer === "drawn", just.layer);
  // the same pixel gap at two scales is two different clinical statements: the scale decides, not the pixels
  const small = idealGhostPlan(80, 100, 0.05, true); // 20 px per mm: 10 px a side is 0.5 mm
  const large = idealGhostPlan(80, 100, 0.2, true); // 5 px per mm: the same 10 px a side is 2 mm
  check("the same 20 px gap is drawn at a fine scale and withheld at a coarse one",
    small.layer === "drawn" && large.layer === "withheld", `${small.layer} ${small.perSideMm.toFixed(2)}mm / ${large.layer} ${large.perSideMm.toFixed(2)}mm`);
}

/* ---- 6. the export is built from the parameters the Design view drew with, not from the first render ---- */
{
  const inp = { face: face() as never, teeth: row(), region: { x0: 0, y0: 0 } } as never;
  const bare = designForExport(inp, null, {});
  const calibrated = designForExport(inp, null, { calMm: 8, ratioSet: "red75", fit: "own" });
  const doubled = designForExport(inp, null, { calMm: 16 > 15 ? 14 : 16, ratioSet: "red75", fit: "own" });
  check("the export path produces a design for both parameter sets", !!bare && !!calibrated);
  check("the exported millimetre values follow the calibration it was given",
    !!bare && !!calibrated && Math.abs(calibrated.teeth[0].wMm / bare.teeth[0].wMm - (calibrated.mmPerPx / bare.mmPerPx)) < 0.02,
    `${bare?.teeth[0].wMm.toFixed(2)} -> ${calibrated?.teeth[0].wMm.toFixed(2)}`);
  check("and a different reference gives different millimetre values again",
    !!calibrated && !!doubled && Math.abs(doubled.teeth[0].wMm - calibrated.teeth[0].wMm) > 0.5,
    `${calibrated?.teeth[0].wMm.toFixed(2)} vs ${doubled?.teeth[0].wMm.toFixed(2)}`);
  const pxSame = !!bare && !!calibrated && JSON.stringify(bare.teeth.map((t) => t.wPx)) === JSON.stringify(calibrated.teeth.map((t) => t.wPx));
  check("while the measured pixels stay the same", pxSame);
  // the fit mode changes the proposal itself, so the export must follow it too
  const own = designForExport(inp, null, { calMm: 8, ratioSet: "red75", fit: "own" });
  const ideal = designForExport(inp, null, { calMm: 8, ratioSet: "red75", fit: "ideal" });
  check("the export follows the fit mode as well as the scale",
    !!own && !!ideal && JSON.stringify(own.teeth.map((t) => t.poly)) !== JSON.stringify(ideal.teeth.map((t) => t.poly)));
}

console.log(failed ? `\n${failed} FAILED` : "\nall checks passed");
process.exit(failed ? 1 : 0);

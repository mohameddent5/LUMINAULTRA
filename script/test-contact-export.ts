/**
 * Coordinates out of the app, and the scoring that reads them back.
 *
 * Checks the plumbing and the rule, not the model: nothing here measures how well the pipeline finds a landmark on a real
 * photograph. What it does check is that a document carries the landmark version, the frame, the gates and the contacts;
 * that the scorer prints median and worst per frame in px and % of pitch; that closed contacts are never pooled; that a
 * not-visible contact is excluded and counted; that the pitch comes from visible neighbours only and is refused when there
 * are fewer than two gaps; that an unmatched contact is listed rather than dropped; that an uncertified trace-validity gate
 * stops every number; that two different landmark versions are refused rather than compared; that writing the document does
 * not modify the design it reads; and that no identifier reaches the file.
 */

import { buildContactExport, buildMarkerExport, LANDMARK_V1, MODEL_LANDMARK, parseContactExport, type ContactExport } from "../client/src/lib/contactExport";
import { comparable, scoreFrame, scoreSet, scoringPitch } from "../client/src/lib/contactScore";
import type { AutoDesign } from "../client/src/lib/autoDesign";
import { incisalEmbrasureApex, rowApexes, type Pt } from "../client/src/lib/contacts";

let bad = 0;
const ok = (name: string, cond: boolean, extra?: string) => {
  if (!cond) bad++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra && !cond ? ` :: ${extra}` : ""}`);
};
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

// Two crowns that meet at the top and open toward the incisal edge: the V the apex is defined in.
const trapezoid = (xBottom0: number, xBottom1: number, xTop0: number, xTop1: number): Pt[] => [
  { x: xTop0, y: 0 },
  { x: xTop1, y: 0 },
  { x: xBottom1, y: 19 },
  { x: xBottom0, y: 19 },
];
const design = {
  teeth: [
    { fdi: 11, real: trapezoid(0, 9, 0, 14) },
    { fdi: 21, real: trapezoid(19, 28, 14, 28) },
    { fdi: 22, real: trapezoid(33, 42, 28, 42) },
  ],
} as unknown as Pick<AutoDesign, "teeth">;

const frame = { id: "frame-abc123def456", widthPx: 100, heightPx: 40 };
const pipeline = { commit: "test", config: "unit" };
const before = JSON.stringify(design);
const model = buildContactExport({
  frame,
  design,
  producer: { kind: "model", name: "pipeline", landmarkEmitted: MODEL_LANDMARK, landmarkVersion: LANDMARK_V1.version },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
});

/* ---- the document ---- */
ok("export writes one contact per neighbouring pair", model.contacts.length === 2, JSON.stringify(model.contacts.map((c) => c.x)));
ok("export carries landmark v1 with its date", model.landmark.version === "landmark v1" && model.landmark.date === "2026-12-07");
ok("export names what the model actually emits", model.producer.landmarkEmitted === "incisal-embrasure-apex");
ok("export computes the frame pitch from its own contacts", model.pitch.px === 14.5, String(model.pitch.px));
ok("export keeps the gates it was given, including unknown", model.gates.traceValid === true && model.gates.overlayChecked === null);
ok("export names the frame with its pixel size", model.frame.id === "frame-abc123def456" && model.frame.widthPx === 100);
ok("export states the pitch basis", model.pitch.basis.includes("median spacing"));
ok("writing the document does not modify the design it reads", JSON.stringify(design) === before);

/* ---- the landmark itself, on shapes whose answer is known ---- */
const apexOf = (a: Pt[], b: Pt[]) => incisalEmbrasureApex(a, b);
// Two crowns that narrow towards the incisal edge and stop 1 px short of each other: the notch bottom is on the edge, and the
// pair is open, so it is not flagged closed.
const v = apexOf([{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 14, y: 19 }, { x: 0, y: 19 }], [{ x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 19 }, { x: 16, y: 19 }]);
ok("the apex of an open V is the bottom of the notch, not the incisal end", v !== null && Math.abs(v.x - 15) < 1 && v.y >= 18 && !v.closed && v.gapPx === 1, JSON.stringify(v));
const fused = apexOf(rect(0, 9, 0, 19), rect(9, 18, 0, 19));
ok("crowns that touch all the way down are a closed V, not an open one", fused !== null && fused.closed, JSON.stringify(fused));
const diastema = apexOf(rect(0, 9, 0, 19), rect(19, 28, 0, 19));
ok("a diastema has no apex, and nothing is invented for it", diastema === null);
const refusedRow = rowApexes([
  { fdi: 11, poly: rect(0, 9, 0, 19) },
  { fdi: 21, poly: rect(19, 28, 0, 19) },
]);
ok("a refused pair is reported with its reason", refusedRow.apexes.length === 0 && refusedRow.refused.length === 1 && refusedRow.refused[0].reason.includes("notch bottom"), JSON.stringify(refusedRow));

/* ---- privacy: nothing identifying reaches the file ---- */
const json = JSON.stringify(model).toLowerCase();
for (const k of ["patient", "dob", "birth", "casename", "caseid", "firstname", "lastname", "phone", "email"])
  ok(`the document carries no ${k} field`, !json.includes(`"${k}`), `found ${k}`);
ok("the document's own keys are the fixed set", Object.keys(model).sort().join(",") === "contacts,frame,gates,landmark,pipeline,pitch,producer,refusals,schema", Object.keys(model).join(","));

/* ---- the marker's own document, same schema ---- */
const marker = buildMarkerExport({
  frame,
  producer: { name: "dentist" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
    { a: 23, b: 24, x: 54, y: 15 },
  ],
});
ok("marker document uses the same schema", marker.schema === model.schema);
ok("marker document says it emits the v1 landmark", marker.producer.landmarkEmitted === LANDMARK_V1.id);
ok("marker document computes its own pitch", marker.pitch.px === 14, String(marker.pitch.px));

/* ---- reading it back ---- */
ok("parse accepts a document it wrote", parseContactExport(JSON.parse(JSON.stringify(marker))).contacts.length === 4);
let threw = "";
try {
  parseContactExport({ ...JSON.parse(JSON.stringify(marker)), schema: "lumina.contacts/0" });
} catch (e) {
  threw = (e as Error).message;
}
ok("parse refuses an unknown schema", threw.includes("lumina.contacts/1"), threw);
threw = "";
try {
  const broken = JSON.parse(JSON.stringify(marker)) as ContactExport;
  delete (broken.contacts[0] as unknown as Record<string, unknown>).visible;
  parseContactExport(broken);
} catch (e) {
  threw = (e as Error).message;
}
ok("parse refuses a contact with no visible flag", threw.includes("visible"), threw);

/* ---- the scoring rule ---- */
const identity = scoreFrame(marker, marker);
ok("identical coordinates score zero", identity.open.medianPx === 0 && identity.open.worstPx === 0);
ok("a scored frame prints the landmark version and date", identity.line.includes("landmark v1") && identity.line.includes("2026-12-07"));
ok("a scored frame prints px and per cent of pitch", identity.line.includes("px") && identity.line.includes("% of pitch"));
ok("a scored frame says how the pitch was obtained", identity.line.includes("visible neighbours"), identity.line);

const shifted = buildMarkerExport({
  frame,
  producer: { name: "shifted" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 14, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
    { a: 23, b: 24, x: 54, y: 15 },
  ],
});
const sh = scoreFrame(marker, shifted);
ok("a 2 px shift reads as 2 px", sh.open.worstPx === 2, String(sh.open.worstPx));
ok("the same shift reads as a share of pitch", Math.abs((sh.open.worstPct ?? 0) - (2 / 14) * 100) < 1e-9, String(sh.open.worstPct));
ok("the median is printed beside the worst", sh.open.medianPx !== null && sh.open.worstPx !== null);

const withClosed = buildMarkerExport({
  frame,
  producer: { name: "closed" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18, closed: true },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
    { a: 23, b: 24, x: 54, y: 15 },
  ],
});
const cl = scoreFrame(marker, withClosed);
ok("a closed contact is scored on its own", cl.closed.n === 1 && cl.open.n === 3, `open ${cl.open.n} closed ${cl.closed.n}`);

/* ---- the pitch rule: visible neighbours only, refused below two gaps ---- */
const oneHidden = buildMarkerExport({
  frame,
  producer: { name: "one hidden" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17, visible: false },
    { a: 22, b: 23, x: 40, y: 16 },
    { a: 23, b: 24, x: 54, y: 15 },
  ],
});
const hv = scoreFrame(oneHidden, oneHidden);
ok("a not-visible contact is excluded from the error", hv.open.n === 3, String(hv.open.n));
ok("a not-visible contact is counted and given a rate", hv.notVisible.n === 1 && hv.notVisible.rate === 0.25, String(hv.notVisible.rate));
ok("the pitch skips the not-visible contact's gaps", scoringPitch(oneHidden).px === 21, String(scoringPitch(oneHidden).px));
ok("the frame line says the pitch came from visible neighbours", hv.line.includes("visible neighbours"), hv.line);

const twoVisible = buildMarkerExport({
  frame,
  producer: { name: "two visible" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17, visible: false },
    { a: 22, b: 23, x: 40, y: 16, visible: false },
  ],
});
const tv = scoreFrame(twoVisible, twoVisible);
ok("one gap between visible neighbours refuses the frame", !tv.included && tv.pitchPx === null, JSON.stringify({ inc: tv.included, px: tv.pitchPx }));
ok("the refusal names the missing pitch", (tv.excludedReason ?? "").includes("no scoring pitch"), tv.excludedReason ?? "");
ok("a refused frame prints no number", tv.line.includes("no number printed"));

const missing = buildMarkerExport({
  frame,
  producer: { name: "missing" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
  ],
});
const ms = scoreFrame(marker, missing);
ok("a contact the candidate does not have is listed, not dropped", ms.unmatched.refOnly.length === 1 && ms.unmatched.refOnly[0] === "23-24", JSON.stringify(ms.unmatched));
ok("an unmatched contact does not enter the error", ms.open.n === 3, String(ms.open.n));

const extra = buildMarkerExport({
  frame,
  producer: { name: "extra" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
    { a: 23, b: 24, x: 54, y: 15 },
    { a: 24, b: 25, x: 68, y: 14 },
  ],
});
const ex = scoreFrame(marker, extra);
ok("a contact only the candidate has is listed", ex.unmatched.candOnly.length === 1 && ex.unmatched.candOnly[0] === "24-25");

/* ---- the gates: the trace gate belongs to a producer that makes a trace ---- */
const modelUncertified = buildContactExport({
  frame,
  design,
  producer: { kind: "model", name: "pipeline", landmarkEmitted: MODEL_LANDMARK, landmarkVersion: LANDMARK_V1.version },
  pipeline,
  gates: { traceValid: null, overlayChecked: null },
});
const un = scoreFrame(modelUncertified, modelUncertified);
ok("a model document with an uncertified trace gate stops every number", !un.included && un.open.n === 0 && un.open.medianPx === null);
ok("the refusal says why", (un.excludedReason ?? "").includes("trace-validity gate"));
ok("an excluded frame prints no number", un.line.includes("no number printed"));

const markerPassTwo = buildMarkerExport({
  frame,
  producer: { name: "dentist, second pass" },
  pipeline,
  gates: { traceValid: null, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 13, y: 18 },
    { a: 21, b: 22, x: 27, y: 17 },
    { a: 22, b: 23, x: 39, y: 16 },
    { a: 23, b: 24, x: 55, y: 15 },
  ],
});
const scatter = scoreFrame(marker, markerPassTwo);
ok("two marker passes are scored without a trace gate, because neither carries a trace", scatter.included && scatter.open.n === 4, scatter.excludedReason ?? "");
ok("their scatter is measured in px and % of the marker's own pitch", scatter.pitchPx === 14 && scatter.open.worstPx === 1, `${scatter.pitchPx} ${scatter.open.worstPx}`);

const setWithExcluded = scoreSet([{ reference: marker, candidate: markerPassTwo }, { reference: modelUncertified, candidate: modelUncertified }]);
ok("the set reports how many frames were excluded", setWithExcluded.framesSeen === 2 && setWithExcluded.framesIncluded === 1);
ok("the set line carries its frame count", setWithExcluded.line.includes("1 of 2 frames scored"), setWithExcluded.line);

/* ---- comparability ---- */
ok("the same target version is comparable", comparable(marker, shifted) === null);
const v2 = JSON.parse(JSON.stringify(shifted)) as ContactExport;
v2.landmark.version = "landmark v2";
ok("a different landmark version is refused", (comparable(marker, v2) ?? "").includes("landmark version differs"));
const otherFrame = JSON.parse(JSON.stringify(shifted)) as ContactExport;
otherFrame.frame.id = "another-frame";
ok("two different frames are refused", (comparable(marker, otherFrame) ?? "").includes("different frames"));

console.log(bad ? `${bad} FAILED` : "all contact-export checks passed");
process.exit(bad ? 1 : 0);

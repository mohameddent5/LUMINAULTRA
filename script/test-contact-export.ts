/**
 * Coordinates out of the app, and the scoring that reads them back.
 *
 * Checks the plumbing and the rule, not the model: nothing here measures how well the pipeline finds a landmark on a real
 * photograph. What it does check is that a document carries the landmark version, the frame, the gates and the contacts;
 * that the scorer prints median and worst per frame in px and % of pitch; that closed contacts are never pooled; that a
 * not-visible contact is excluded and counted; that an unmatched contact is listed rather than dropped; that an uncertified
 * trace-validity gate stops every number; and that two different landmark versions are refused rather than compared.
 */

import { buildContactExport, buildMarkerExport, LANDMARK_V1, parseContactExport, type ContactExport } from "../client/src/lib/contactExport";
import { comparable, scoreFrame, scoreSet } from "../client/src/lib/contactScore";
import type { AutoDesign } from "../client/src/lib/autoDesign";
import type { Pt } from "../client/src/lib/contacts";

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

const design = {
  teeth: [
    { fdi: 11, real: rect(0, 9, 0, 19) },
    { fdi: 21, real: rect(14, 23, 0, 19) },
    { fdi: 22, real: rect(28, 37, 0, 19) },
  ],
} as unknown as Pick<AutoDesign, "teeth">;

const frame = { id: "synthetic-a", widthPx: 100, heightPx: 40 };
const pipeline = { commit: "test", config: "unit" };
const model = buildContactExport({
  frame,
  design,
  producer: { kind: "model", name: "pipeline", landmarkEmitted: "contact-min-gap", landmarkVersion: LANDMARK_V1.version },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
});

/* ---- the document ---- */
ok("export writes one contact per neighbouring pair", model.contacts.length === 2, JSON.stringify(model.contacts.map((c) => c.x)));
ok("export carries landmark v1 with its date", model.landmark.version === "landmark v1" && model.landmark.date === "2026-12-07");
ok("export names what the model actually emits", model.producer.landmarkEmitted === "contact-min-gap");
ok("export computes the frame pitch from its own contacts", model.pitch.px === 14, String(model.pitch.px));
ok("export keeps the gates it was given, including unknown", model.gates.traceValid === true && model.gates.overlayChecked === null);
ok("export names the frame with its pixel size", model.frame.id === "synthetic-a" && model.frame.widthPx === 100);
ok("export states the pitch basis", model.pitch.basis.includes("median spacing"));

/* ---- the marker's own document, same schema ---- */
const marker = buildMarkerExport({
  frame,
  producer: { name: "dentist" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
  ],
});
ok("marker document uses the same schema", marker.schema === model.schema);
ok("marker document says it emits the v1 landmark", marker.producer.landmarkEmitted === LANDMARK_V1.id);
ok("marker document computes its own pitch", marker.pitch.px === 14, String(marker.pitch.px));

/* ---- reading it back ---- */
ok("parse accepts a document it wrote", parseContactExport(JSON.parse(JSON.stringify(marker))).contacts.length === 2);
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
ok("a scored frame prints the landmark version", identity.line.includes("landmark v1") && identity.line.includes("2026-12-07"));
ok("a scored frame prints px and per cent of pitch", identity.line.includes("px") && identity.line.includes("% of pitch"));

const shifted = buildMarkerExport({
  frame,
  producer: { name: "shifted" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 14, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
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
  ],
});
const cl = scoreFrame(marker, withClosed);
ok("a closed contact is scored on its own", cl.closed.n === 1 && cl.open.n === 1, `open ${cl.open.n} closed ${cl.closed.n}`);

const hidden = buildMarkerExport({
  frame,
  producer: { name: "hidden" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18, visible: false },
    { a: 21, b: 22, x: 26, y: 17 },
  ],
});
const hv = scoreFrame(hidden, hidden);
ok("a not-visible contact is excluded from the error", hv.open.n === 1 && hv.open.worstPx === 0, JSON.stringify(hv.open));
ok("a not-visible contact is counted and given a rate", hv.notVisible.n === 1 && hv.notVisible.rate === 0.5, String(hv.notVisible.rate));

const missing = buildMarkerExport({
  frame,
  producer: { name: "missing" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [{ a: 11, b: 21, x: 12, y: 18 }],
});
const ms = scoreFrame(marker, missing);
ok("a contact the candidate does not have is listed, not dropped", ms.unmatched.refOnly.length === 1 && ms.unmatched.refOnly[0] === "21-22", JSON.stringify(ms.unmatched));
ok("an unmatched contact does not enter the error", ms.open.n === 1, String(ms.open.n));

const extra = buildMarkerExport({
  frame,
  producer: { name: "extra" },
  pipeline,
  gates: { traceValid: true, overlayChecked: null },
  points: [
    { a: 11, b: 21, x: 12, y: 18 },
    { a: 21, b: 22, x: 26, y: 17 },
    { a: 22, b: 23, x: 40, y: 16 },
  ],
});
const ex = scoreFrame(marker, extra);
ok("a contact only the candidate has is listed", ex.unmatched.candOnly.length === 1 && ex.unmatched.candOnly[0] === "22-23");

/* ---- the gates ---- */
const uncertified = buildMarkerExport({
  frame,
  producer: { name: "uncertified" },
  pipeline,
  gates: { traceValid: null, overlayChecked: null },
  points: [{ a: 11, b: 21, x: 12, y: 18 }],
});
const un = scoreFrame(uncertified, uncertified);
ok("an uncertified trace-validity gate stops every number", !un.included && un.open.n === 0 && un.open.medianPx === null);
ok("the refusal says why", (un.excludedReason ?? "").includes("trace-validity gate"));
ok("an excluded frame prints no number", un.line.includes("no number printed"));
const setWithExcluded = scoreSet([{ reference: marker, candidate: marker }, { reference: uncertified, candidate: uncertified }]);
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

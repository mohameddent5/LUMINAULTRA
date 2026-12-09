import { suggestCaptureType, lipEdgeClearanceCrowns, RETRACTED_CLEARANCE_CROWNS } from "../client/src/lib/captureType";
import { toNorm, fromNorm, cropToNorm, normToCrop, inUnit } from "../client/src/lib/canonical";
import { metricStates } from "../client/src/lib/metricStates";
import { readFileSync } from "node:fs";
let bad = 0; const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } };
ok(suggestCaptureType({ hasFace: false }).type === "closeup", "no face -> closeup");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.05 }).type === "relaxed", "closed lips -> relaxed");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.6 }).type === "posed", "open -> posed");
// retracted: only a lip held away from the crowns clears this, and the cut is ours, not published
const rA = suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: 0.2 });
const rB = suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: 0.9 });
const rC = suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: 0.45 });
const rD = suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: null });
const rE = suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: NaN });
ok(rA.type === "posed", "clearance 0.2 crowns -> posed");
ok(rB.type === "retracted", "clearance 0.9 crowns -> retracted");
ok(rC.type === "posed", "clearance 0.45 crowns stays inside the smile range -> posed");
ok(rD.type === "posed" && /clearance/i.test(rD.basis), "missing clearance -> posed, and the basis says the clearance was not measurable");
ok(rE.type === "posed", "NaN clearance -> posed, never retracted");
ok(/no accuracy figure|has no accuracy/i.test(readFileSync("client/src/lib/captureType.ts", "utf8")), "the heuristic states that it has no accuracy figure");
ok(suggestCaptureType({ hasFace: true }).type === "posed", "unknown gap -> posed");

// lip-to-edge clearance, the one signal a retractor leaves that the mesh can see. Synthetic landmarks: horizontal eye line,
// two central boxes 10 px tall with their incisal edge at y = 10, lip contour placed by hand.
const clr = (lipY: number | null, teethN = 2) => lipEdgeClearanceCrowns({
  lowerLip: lipY === null ? null : [0, 12, 25, 37, 50, 62, 75, 88, 100].map((x) => ({ x, y: lipY })),
  ipl: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
  teeth: Array.from({ length: teethN }, (_, k) => ({ cx: 40 + k * 20, by: 0, bh: 10, incisalDown: true })),
  region: { x0: 0, y0: 0 },
});
const c0 = clr(10), c9 = clr(19), cN = clr(null), c1 = clr(15, 1), cOut = lipEdgeClearanceCrowns({ lowerLip: [0, 1, 2, 3, 4, 5].map((k) => ({ x: 400 + k * 10, y: 90 })), ipl: [{ x: 0, y: 0 }, { x: 100, y: 0 }], teeth: [{ cx: 40, by: 0, bh: 10 }, { cx: 60, by: 0, bh: 10 }], region: { x0: 0, y0: 0 } });
ok(c0 !== null && Math.abs(c0) < 1e-9, "lip at the incisal edge -> clearance 0 crown heights");
ok(c9 !== null && Math.abs(c9 - 0.9) < 1e-9, "lip 9 px below a 10 px crown -> clearance 0.9 crown heights");
ok(cN === null, "no lower lip from the mesh -> clearance not measurable, null rather than a guess");
ok(c1 === null, "one tooth -> clearance null");
ok(cOut === null, "lip contour that does not span the centrals -> clearance null");
ok(Math.abs(RETRACTED_CLEARANCE_CROWNS - 0.5) < 1e-9, "the retractor cut is half a central crown height");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: c9 }).type === "retracted", "end to end: 0.9 crown clearance suggests retracted");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.6, clearanceCrowns: c0 }).type === "posed", "end to end: lip on the edge suggests posed");

const p = { x: 123.5, y: 77 }; const n = toNorm(p, 400, 300); const b = fromNorm(n, 400, 300);
ok(Math.abs(b.x - p.x) < 1e-9 && Math.abs(b.y - p.y) < 1e-9, "norm round trip");
const c = cropToNorm({ x: 10, y: 20 }, 100, 50, 400, 300); const d = normToCrop(c, 100, 50, 400, 300);
ok(Math.abs(d.x - 10) < 1e-9 && Math.abs(d.y - 20) < 1e-9, "crop round trip");
ok(inUnit([n, c]) && !inUnit([{ x: 1.2, y: 0 }]), "unit square");
// retracted capture type must abstain arc/gum metrics, posed must not
const rows: any[] = [{ id: "smile-arc", value: "x" }, { id: "gum-show", value: "x" }, { id: "lower-third", value: "x" }];
const r = metricStates(rows, null, "retracted", null), q = metricStates(rows, null, "posed", null);
// The capture type no longer abstains a metric: it marks a measured metric as not shown in its natural state. Abstaining it
// made the coverage counter rise when the lower lip was lost, because the lost lip flipped the suggested type to posed.
ok(r.filter((m) => m.caveatForType).length >= 3, "retracted caveats >= 3 measured metrics");
ok(r.every((m) => !m.reasons.some((s) => s.includes("capture type"))), "retracted abstains nothing for the capture type");
ok(q.every((m) => !m.caveatForType), "posed caveats none");
ok(r.filter((m) => m.state === "measured").length === q.filter((m) => m.state === "measured").length, "the capture type does not change how many metrics are measured");
const rc = metricStates(rows, null, rB.type, null);
ok(rc.filter((m) => m.caveatForType).length >= 3, "retracted suggested from the clearance caveats >= 3 metrics");
console.log(bad ? `${bad} failed` : "capture type + canonical coords: all checks passed"); process.exit(bad ? 1 : 0);

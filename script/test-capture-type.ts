import { suggestCaptureType } from "../client/src/lib/captureType";
import { toNorm, fromNorm, cropToNorm, normToCrop, inUnit } from "../client/src/lib/canonical";
import { metricStates } from "../client/src/lib/metricStates";
let bad = 0; const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } };
ok(suggestCaptureType({ hasFace: false }).type === "closeup", "no face -> closeup");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.05 }).type === "relaxed", "closed lips -> relaxed");
ok(suggestCaptureType({ hasFace: true, lipGapIris: 0.6 }).type === "posed", "open -> posed");
ok(suggestCaptureType({ hasFace: true }).type === "posed", "unknown gap -> posed");
const p = { x: 123.5, y: 77 }; const n = toNorm(p, 400, 300); const b = fromNorm(n, 400, 300);
ok(Math.abs(b.x - p.x) < 1e-9 && Math.abs(b.y - p.y) < 1e-9, "norm round trip");
const c = cropToNorm({ x: 10, y: 20 }, 100, 50, 400, 300); const d = normToCrop(c, 100, 50, 400, 300);
ok(Math.abs(d.x - 10) < 1e-9 && Math.abs(d.y - 20) < 1e-9, "crop round trip");
ok(inUnit([n, c]) && !inUnit([{ x: 1.2, y: 0 }]), "unit square");
// retracted capture type must abstain arc/gum metrics, posed must not
const rows: any[] = [{ id: "smile-arc", value: "x" }, { id: "gum-show", value: "x" }, { id: "lower-third", value: "x" }];
const r = metricStates(rows, null, "retracted", null), q = metricStates(rows, null, "posed", null);
ok(r.filter((m) => m.reasons.some((s) => s.includes("capture type"))).length >= 3, "retracted withholds >= 3 metrics");
ok(q.every((m) => !m.reasons.some((s) => s.includes("capture type"))), "posed withholds none by capture type");
console.log(bad ? `${bad} failed` : "capture type + canonical coords: all checks passed"); process.exit(bad ? 1 : 0);

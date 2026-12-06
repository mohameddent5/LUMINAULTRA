import { metricRole } from "../client/src/lib/dsd";
import { EVIDENCE_BY_ID } from "../client/src/lib/dsdEvidence";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

const all = [...EVIDENCE_BY_ID.values()];
ok("every metric has a role", all.every((e) => ["target", "readout", "comparison"].includes(metricRole(e))));

const golden = EVIDENCE_BY_ID.get("golden_percentage")!;
ok("golden proportion is comparison only", metricRole(golden) === "comparison", metricRole(golden));

const wl = EVIDENCE_BY_ID.get("central_wl_ratio")!;
ok("the central width-to-height ratio is a target", metricRole(wl) === "target", metricRole(wl));

const scored = all.filter((e) => metricRole(e) === "target");
const compared = all.filter((e) => metricRole(e) === "comparison");
ok("some metrics are targets", scored.length > 0, String(scored.length));
ok("the report-only metrics are the comparison rows", compared.length === all.filter((e) => e.reportOnly).length, String(compared.length));
// Some report-only metrics do carry an effect weight: they can move the harmony
// score while never showing a pass or fail, which is why the role is separate
// from the weight rather than derived from it.
const weighted = compared.filter((e) => e.weight.lay !== 0 || e.weight.dental !== 0).map((e) => e.id);
ok("a comparison row is a report-only metric, whatever its weight", compared.every((e) => e.reportOnly === true));
ok("report-only metrics with a weight are still comparison rows", weighted.every((id) => metricRole(EVIDENCE_BY_ID.get(id)!) === "comparison"), weighted.join(","));
console.log("     comparison rows carrying a score weight: " + (weighted.join(", ") || "none"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

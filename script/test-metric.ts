/**
 * M13 schema + composite renormalization tests.
 * Run: npm run test:metric
 */
import {
  abstain, measured, inferred, isAbstained, compositeScore,
} from "../client/src/lib/metricResult";
import { METRIC_REGISTRY, TOTAL_WEIGHT, missingEvidence } from "../client/src/lib/confidenceTiers";

let failures = 0;
function ok(cond: boolean, name: string) {
  if (!cond) { failures++; console.error("FAIL", name); }
  else console.log("ok", name);
}

// taxonomy + wrapper
const a = abstain<number>(["no teeth"], ["teeth.count>=3"]);
ok(a.status === "INSUFFICIENT_VISUAL_EVIDENCE" && a.confidenceTier === "NONE" && a.value === null, "abstain shape");
const m = measured(3.2, "B", ["face.eyeLine"], { margin: 0.4, unit: "deg", method: "variant-spread" });
ok(m.status === "MEASURED" && m.value === 3.2 && m.uncertainty?.unit === "deg", "measured shape");
const i = inferred(1.4, ["teeth.upperRow"], "from template, not evidence");
ok(i.status === "INFERRED" && i.confidenceTier === "C", "inferred labeled and capped at C");
ok(isAbstained(a) && !isAbstained(m), "isAbstained");

// composite: never impute abstained metrics
const all = [
  { weight: 30, result: measured(80, "A", []) },
  { weight: 18, result: measured(70, "A", []) },
  { weight: 15, result: measured(60, "B", []) },
  { weight: 14, result: abstain<number>(["lip covers cervix"], []) },
  { weight: 10, result: measured(50, "B", []) },
  { weight: 6, result: measured(90, "A", []) },
  { weight: 5, result: measured(40, "B", []) },
  { weight: 2, result: measured(75, "B", []) },
];
const c1 = compositeScore(all);
ok(!c1.withheld && c1.observedWeightPct === 86, "composite renormalized, 86% observed weight");
// expected: (80*30+70*18+60*15+50*10+90*6+40*5+75*2)/86 = (2400+1260+900+500+540+200+150)/86 = 5950/86
ok(Math.abs((c1.score ?? 0) - 5950 / 86) < 1e-9, "composite value uses active weights only");

// composite withheld when abstained weight > 25%
const mostly = [
  { weight: 30, result: abstain<number>(["x"], []) },
  { weight: 18, result: abstain<number>(["y"], []) },
  { weight: 15, result: measured(60, "B", []) },
  { weight: 14, result: measured(50, "B", []) },
  { weight: 10, result: measured(50, "B", []) },
  { weight: 6, result: measured(50, "B", []) },
  { weight: 5, result: measured(50, "B", []) },
  { weight: 2, result: measured(50, "B", []) },
];
const c2 = compositeScore(mostly);
ok(c2.withheld && c2.score === null && c2.observedWeightPct === 52, "composite withheld when 48% abstained");

// registry
ok(TOTAL_WEIGHT === 100, "weights sum to 100");
const miss = missingEvidence("cant", new Set(["teeth.count>=3"]));
ok(miss.some((x) => x.includes("contour.incisalEdge")) && miss.some((x) => x.includes("capture.rollCorrected")), "cant needs incisal edge + roll correction");
const ret = missingEvidence("smileArc", new Set(["teeth.count>=3", "contour.incisalEdge", "lip.lowerCurve", "capture.type"]), "retracted");
ok(ret.some((x) => x.includes("retracted")), "arc withheld in retracted view");
ok(missingEvidence("smileArc", new Set(["teeth.count>=3", "contour.incisalEdge", "lip.lowerCurve", "capture.type"])).length === 0, "arc computable with full evidence");

if (failures) { console.error(failures + " failures"); process.exit(1); }
console.log("metric schema tests passed");

/**
 * Unit test for ruling 6's data layer: one analysis resolution per case, with a named cause when the stages disagree.
 * Run: npm run test:resolution
 */
import { resolutionVerdict, resolutionLine, EMPTY_RESOLUTION, type AnalysisResolution } from "../client/src/lib/analysisResolution";

let fails = 0;
const ok = (cond: boolean, what: string) => { if (!cond) { fails++; console.error("FAIL:", what); } else console.log("ok:", what); };
const same: AnalysisResolution = { px: 1024, stages: { finder: 1024, fit: 1024, refine: 1024 }, stepDown: [] };
const mixed: AnalysisResolution = { px: 512, stages: { finder: 512, fit: 1024, refine: 1024 }, stepDown: ["worker, auto threads, 1024 px: failed after 90000 ms"] };
const partial: AnalysisResolution = { px: 1024, stages: { finder: 1024, fit: null, refine: null }, stepDown: [] };

const a = resolutionVerdict(same);
ok(a.ok === true, "one resolution at every stage passes");
const b = resolutionVerdict(mixed);
ok(b.ok === false && b.cause === "mixed_resolution", "a 512 finder with 1024 fits is a refusal");
ok(b.ok === false && /finder at 512 px/.test(b.message) && /fit at 1024 px/.test(b.message) && /refine at 1024 px/.test(b.message), "the refusal names each stage and its resolution");
ok(b.ok === false && /no width, ratio or millimetre is printed/.test(b.message), "the refusal says what is not printed");
const c = resolutionVerdict(EMPTY_RESOLUTION);
ok(c.ok === false && c.cause === "no_resolution", "no recorded resolution is a refusal, not a pass");
const d = resolutionVerdict(null);
ok(d.ok === false && d.cause === "no_resolution", "a missing object is a refusal, not a pass");
ok(resolutionVerdict(partial).ok === true, "a stage that has not run yet is not a disagreement");
ok(resolutionLine(same) === "Analysis at 1024 px", "the line prints the resolution");
ok(resolutionLine(EMPTY_RESOLUTION) === "Analysis at: not recorded", "the line says so when nothing is recorded");
ok(resolutionLine(mixed) === "Analysis at 512 px", "the line prints the case's own resolution, not the stage's");
ok(JSON.stringify(resolutionVerdict(same)) === JSON.stringify(resolutionVerdict(same)), "the verdict is deterministic");

if (fails) { console.error(fails + " failing"); process.exit(1); }
console.log("resolution: all checks pass");

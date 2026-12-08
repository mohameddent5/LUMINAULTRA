/**
 * Unit test for ruling 6's data layer: one analysis resolution per case, with a named cause when the stages disagree.
 * Run: npm run test:resolution
 */
import { resolutionVerdict, resolutionLine, resolutionFromRecord, EMPTY_RESOLUTION, RESOLUTION_RECORD_VERSION, type AnalysisResolution } from "../client/src/lib/analysisResolution";
import { noOutlinesLine, shareFooterText, resolutionLineText } from "../client/src/lib/withholdText";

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

// The silence rule: a case that reaches a surface with nothing traced prints a reason in both locales, and the card carries it.
const en = noOutlinesLine("en"), ar = noOutlinesLine("ar");
ok(/no tooth outline/.test(en) && /add the teeth by hand/.test(en), "the empty-case sentence names the cause and what to do");
ok(ar.length > 40 && !/[A-Za-z]{4}/.test(ar), "the empty-case sentence exists in Arabic and carries no English words");
ok(en !== ar, "the two locales are different strings");
const card = shareFooterText({ acceptable: false, tier: "C", refused: [], detectedNotMeasured: [], nothingTraced: true, lang: "en" });
ok(card.includes(en), "the share card carries the reason when nothing is traced");
const card2 = shareFooterText({ acceptable: false, tier: "C", refused: [22], detectedNotMeasured: [], lang: "en" });
ok(!card2.includes(en) && card2.includes("No measurement for 22"), "a card with a refused tooth is unchanged by the new line");

// The saved-case migration: a record from before the field refuses, a record that carries it reads back exactly.
ok(RESOLUTION_RECORD_VERSION === 2, "the record version that carries a resolution is 2");
const old = resolutionFromRecord({ tier: "C", engine: "smile-studio/1" });
ok(resolutionVerdict(old).ok === false, "a record written before the field is pre-guard and refuses");
const neu = resolutionFromRecord({ analysis_resolution_px: 1024, analysis_stages: { finder: 1024, fit: 1024, refine: 1024 }, resolution_step_down: [], confidence_grade: "C" });
ok(resolutionVerdict(neu).ok === true && neu.px === 1024, "a record that carries the field reads back and passes");
ok(resolutionFromRecord(null).px === 0, "a missing record has no resolution");

const card3 = shareFooterText({ acceptable: false, tier: "C", refused: [], detectedNotMeasured: [], resolution: resolutionLine(same), lang: "en" });
ok(card3.includes("Analysis at 1024 px"), "the share card carries the resolution line");
ok(card3.includes("confidence C") && card3.indexOf("confidence C") < card3.indexOf("Analysis at 1024 px"), "the grade and the resolution are separate and the grade comes first");
ok(!shareFooterText({ acceptable: false, tier: "C", refused: [], detectedNotMeasured: [], lang: "en" }).includes("Analysis at"), "a card with no resolution prints no line");

ok(resolutionLineText(1024, "ar").includes("1024") && !/[A-Za-z]{3}/.test(resolutionLineText(1024, "ar")), "the Arabic resolution line carries no English words");
ok(resolutionLineText(1024, "en") === "Analysis at 1024 px", "the English line is unchanged");
ok(resolutionLineText(null, "ar") !== resolutionLineText(null, "en"), "the not-recorded sentence is localized too");
const cardAr = shareFooterText({ acceptable: false, tier: "C", refused: [], detectedNotMeasured: [], resolution: resolutionLineText(1024, "ar"), lang: "ar" });
ok(!/Analysis at/.test(cardAr), "an Arabic card carries no English resolution fragment");

if (fails) { console.error(fails + " failing"); process.exit(1); }
console.log("resolution: all checks pass");

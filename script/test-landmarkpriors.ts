import {
  applyClamp, cchAchRatio, verdictFor, WIDTH_HEIGHT, PROPORTION, ZENITH_DEFINITION, PHOTO_LIMITS,
  perceptualBand,
} from "../client/src/lib/detectionPriors";
import { scoreLandmarks, pointErrorPx, scaleFromKnownSize } from "../client/src/lib/landmarkScore";
import { CLINICAL_SEQUENCE, ANALYSIS_ORDER, orderedStages } from "../client/src/lib/clinicalSequence";
import { PRIOR_ROWS } from "../client/src/lib/detectionPriors.data";
import { CLAMP_VERDICTS } from "../client/src/lib/clampVerdicts.data";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// --- the tables loaded
ok("67 prior rows", PRIOR_ROWS.length === 67, String(PRIOR_ROWS.length));
ok("40 clamp verdicts", CLAMP_VERDICTS.length === 40, String(CLAMP_VERDICTS.length));
ok("every clamp row names what it depends on", CLAMP_VERDICTS.every((v) => !!v.dependsOn));
ok("every prior row carries a source", PRIOR_ROWS.every((r) => !!r.source && !!r.url));

// --- hard clamps pull into the possible range and say so
const z = applyClamp("gingival_zenith_position", "maxillary_central", 2.6);
ok("central zenith above 2.5 is clamped to 2.5", z.value === 2.5 && z.status === "clamped", JSON.stringify(z));
const zm = applyClamp("gingival_zenith_position", "maxillary_central", -0.4);
ok("central zenith below -0.3 is clamped up", zm.value === -0.3 && zm.status === "clamped");
ok("a study-mean zenith passes through", applyClamp("gingival_zenith_position", "maxillary_central", 1.1).status === "inside");
ok("lateral zenith above 1.8 clamps to 1.8", applyClamp("gingival_zenith_position", "maxillary_lateral", 2.0).value === 1.8);

// --- the canine must not be required to have a distal zenith
const canineMesial = applyClamp("gingival_zenith_position", "maxillary_canine", -0.5);
ok("a mesial canine zenith is inside the bound", canineMesial.status === "inside", JSON.stringify(canineMesial));
ok("canine bound is the wide one", verdictFor("gingival_zenith_position", "maxillary_canine")!.low === -0.6);

// --- width/height is a sanity bound only
ok("a normal central 0.87 is inside", applyClamp("width_height_ratio", "maxillary_central", 0.87).status === "inside");
ok("a worn central 0.70 is inside", applyClamp("width_height_ratio", "maxillary_central", 0.70).status === "inside");
ok("1.2 is clamped to 1.05", applyClamp("width_height_ratio", "maxillary_central", 1.2).value === 1.05);
ok("natural and ideal ratios are different bands", WIDTH_HEIGHT.naturalCentral[0] !== WIDTH_HEIGHT.idealCentral[0]);

// --- soft priors report, never correct
const prem = applyClamp("gingival_zenith_position", "maxillary_first_premolar", 1.0);
ok("a premolar outside its soft prior keeps its value", prem.value === 1.0 && prem.status === "outside_soft_prior", JSON.stringify(prem));

// --- refused and not evaluable landmarks cannot be quoted
const golden = applyClamp("golden_proportion", "maxillary_anterior", 0.618);
ok("golden proportion is refused", golden.status === "refused" && golden.usable === false);
ok("golden percentage is refused", applyClamp("golden_percentage", "maxillary_anterior", 25).status === "refused");
ok("RED is a score band, not a clamp", applyClamp("red_proportion", "maxillary_anterior", 55).status === "score_band");
ok("golden proportion is flagged unsupported", PROPORTION.goldenSupported === false);
ok("contact-to-bone is not evaluable from a photo", applyClamp("contact_point_to_bone", "all anterior", 5).usable === false);
ok("biologic width is not a photo clamp", applyClamp("biologic_width", "all", 2).usable === false);

// --- the one anatomical consistency check
const good = cchAchRatio(9.67, 11.43)!;
ok("9.67/11.43 is consistent", good.status === "consistent" && Math.abs(good.ratio - 0.846) < 0.01, JSON.stringify(good));
ok("a margin apical to the CEJ is flagged", cchAchRatio(12, 11)!.status === "inconsistent");
ok("zero height returns null", cchAchRatio(0, 11) === null);

// --- definitions that the data settled
ok("zenith is on the free gingival margin", ZENITH_DEFINITION.fromFreeGingivalMargin && !ZENITH_DEFINITION.fromCervicalLine);
ok("hidden crown is 1.3-1.8 mm", PHOTO_LIMITS.hiddenCrownMm[0] === 1.3 && PHOTO_LIMITS.hiddenCrownMm[1] === 1.8);
ok("perceptual cant depends on audience", perceptualBand("incisal_plane_cant", "clinician")!.detectable === 1 && perceptualBand("incisal_plane_cant", "layperson")!.detectable === 3);

// --- the scalar metric
const pairs = [
  { kind: "incisal_mid", tooth: 11, errorPx: 4 },
  { kind: "zenith", tooth: 11, errorPx: 8 },
  { kind: "mesial_corner", tooth: 21, errorPx: 12 },
  { kind: "distal_corner", tooth: 21, errorPx: 20 },
];
const uncal = scoreLandmarks(pairs, { crownWidthPx: 80 });
ok("uncalibrated score has no mm figure", uncal.meanErrorMm === null && uncal.verdict === "no_scale", JSON.stringify(uncal));
ok("uncalibrated score reports pixels", uncal.meanErrorPx === 11);
ok("uncalibrated score reports crown-width fraction", Math.abs((uncal.meanErrorCrownWidth as number) - 11 / 80) < 1e-9);
ok("uncalibrated line says no mm", /uncalibrated/.test(uncal.line));

const scale = scaleFromKnownSize(8.58, 80, "known-tooth-width", "central incisor width 8.58 mm")!;
const cal = scoreLandmarks(pairs, { scale, crownWidthPx: 80 });
ok("calibrated mean is 11 px * 0.107 mm", Math.abs((cal.meanErrorMm as number) - 11 * 8.58 / 80) < 1e-9, JSON.stringify(cal));
ok("within-1mm share computed", cal.within1mm !== null && cal.within1mm > 0 && cal.within1mm < 1);
ok("verdict follows the 2 mm bar", cal.verdict === "within" && cal.meanErrorMm! <= 2);
ok("a bad score reads over the bar", scoreLandmarks([{ kind: "zenith", tooth: 11, errorPx: 40 }], { scale }).verdict === "over");
ok("empty input is empty, not zero", scoreLandmarks([]).verdict === "empty");
ok("a nonsense scale is ignored", scoreLandmarks(pairs, { scale: { mmPerPx: 0, basis: "known-object", reference: "x" } }).meanErrorMm === null);
ok("point error is euclidean", Math.abs(pointErrorPx({ x: 0, y: 0 }, { x: 3, y: 4 }) - 5) < 1e-9);

// --- clinical order comes from the guide, not from us
ok("nine clinical stages", CLINICAL_SEQUENCE.length === 9);
ok("stages are numbered 1..9 in order", CLINICAL_SEQUENCE.every((s, i) => s.order === i + 1));
ok("the app covers the first five", orderedStages(true).length === 5 && orderedStages(true).at(-1)!.id === "preview");
ok("analysis sub-order starts at facial lines and ends at proportions", ANALYSIS_ORDER[0].key === "facial_reference_lines" && ANALYSIS_ORDER.at(-1)!.key === "proportions");
ok("calibration comes before phonetics", ANALYSIS_ORDER.findIndex((a) => a.key === "calibration") < ANALYSIS_ORDER.findIndex((a) => a.key === "phonetics"));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

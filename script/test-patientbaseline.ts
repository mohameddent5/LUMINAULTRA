import {
  mirrorFdi, contralateralReference, successiveBaseline, expectedFromNeighbour, sizeFreeMeasures,
  symmetryIndex, fitTemplate, patientTemplate, deviation, rankFindings, describeDeviation,
} from "../client/src/lib/patientBaseline";
import type { PatientTooth } from "../client/src/lib/patientBaseline";
import { orderFindings, DENTIST_REASONING_ORDER } from "../client/src/lib/clinicalSequence";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// a mouth with one narrow lateral: 21 is 22% narrower than its contralateral 12
const teeth: PatientTooth[] = [
  { fdi: 15, widthPx: 70, heightPx: 85, intact: true },
  { fdi: 14, widthPx: 75, heightPx: 90, intact: true },
  { fdi: 13, widthPx: 80, heightPx: 120, intact: true },
  { fdi: 12, widthPx: 90, heightPx: 125, intact: true },
  { fdi: 11, widthPx: 160, heightPx: 200, intact: true },
  { fdi: 21, widthPx: 158, heightPx: 198, intact: true },
  { fdi: 22, widthPx: 70, heightPx: 120, intact: true },
  { fdi: 23, widthPx: 82, heightPx: 118, intact: true },
];

ok("mirror 11 is 21", mirrorFdi(11) === 21);
ok("mirror 24 is 14", mirrorFdi(24) === 14);
ok("mirror 36 is 46", mirrorFdi(36) === 46);
ok("mirror rejects a bad tooth number", mirrorFdi(19) === null);

const ref = contralateralReference(teeth, 22, "width")!;
ok("contralateral reference is the patient's own tooth", ref.kind === "patient" && ref.value === 90, JSON.stringify(ref));
ok("the reference names the tooth", /12/.test(ref.basis));

const d = deviation(teeth, 22, "width")!;
ok("the narrow lateral is flagged", d.verdict === "outside", JSON.stringify(d));
ok("its deviation is measured against the patient, not the population", d.referenceKind === "patient");
ok("relative deviation cancels size", Math.abs(d.relative! - (70 - 90) / 90) < 1e-9);
ok("the sentence names the tooth and the reference", /Tooth 22 .*contralateral/.test(describeDeviation(d)), describeDeviation(d));
ok("a symmetrical central is within", deviation(teeth, 21, "width")!.verdict === "within");

// neighbour baseline
const base = successiveBaseline(teeth)!;
ok("the patient's own successive ratio is measured", base.n >= 4 && base.ratio > 0 && base.ratio < 2, JSON.stringify(base));
const nb = expectedFromNeighbour(teeth, 22)!;
ok("a missing contralateral falls back to the neighbour baseline", nb.kind === "patient" && nb.value > 0);

// size-free measures
const sf = sizeFreeMeasures(teeth);
const c11 = sf.find((s) => s.fdi === 11)!;
ok("width share is 1 for the central", c11.widthShare === 1);
ok("width/height is computed per tooth", Math.abs(sf.find((s) => s.fdi === 11)!.widthHeight! - 0.8) < 1e-9);
ok("symmetry index is zero for equal widths", symmetryIndex(100, 100) === 0);
ok("symmetry index is scale free", Math.abs(symmetryIndex(100, 80)! - 20 / 180) < 1e-9);

// template fit
const pts = [{ x: 0, y: 70 }, { x: 1, y: 80 }, { x: 2, y: 90 }, { x: 3, y: 100 }];
const fit = fitTemplate(pts, 1)!;
ok("a straight line fits exactly", fit.residualRms < 1e-9 && Math.abs(fit.predict(4) - 110) < 1e-6, JSON.stringify(fit));
ok("too few points returns null", fitTemplate([{ x: 0, y: 1 }], 1) === null);

const tpl = patientTemplate(teeth, "width", [22]);
ok("the patient template predicts the narrow tooth wider than it is", tpl.accepted && tpl.predictions[0].value > 70, JSON.stringify(tpl));
const impossible: PatientTooth[] = [
  { fdi: 11, widthPx: 160, heightPx: 40, intact: true },
  { fdi: 12, widthPx: 90, heightPx: 40, intact: true },
  { fdi: 21, widthPx: 158, heightPx: 40, intact: true },
];
const rej = patientTemplate(impossible, "width", [22]);
ok("an impossible fit is rejected, not corrected", rej.accepted === false && !!rej.rejected, JSON.stringify(rej));

// reading order
const ranked = rankFindings([deviation(teeth, 21, "width")!, deviation(teeth, 22, "width")!]);
ok("what is off comes first", ranked[0].fdi === 22);
ok("dentist order starts with the other side", DENTIST_REASONING_ORDER[0].key === "contralateral");
const ordered = orderFindings([{ k: "complaint" }, { k: "lip" }, { k: "contralateral" }], (x) => x.k);
ok("findings sort into the dentist's order", ordered.map((o) => o.k).join(",") === "contralateral,lip,complaint");

// tiers
import { selectTier, poseAllowsRatios, boltonAnteriorPercent, boltonDiscrepancy, readPair, tieredDeviation, TIER_LABEL, ASYMMETRY_FLOOR_MM } from "../client/src/lib/patientBaseline";
ok("no reference is tier 1", selectTier({}).tier === 1);
ok("a usable contralateral is tier 2", selectTier({ contralateralUsable: true }).tier === 2);
ok("a comparable prior photo is tier 3", selectTier({ priorPhoto: { widthPx: 100, heightPx: 120 }, priorComparable: true, mmPerPx: 0.1 }).tier === 3);
ok("a prior photo without a scale stays tier 2", selectTier({ priorPhoto: { widthPx: 100, heightPx: 120 }, priorComparable: true, contralateralUsable: true }).tier === 2);
ok("every tier carries a label", [1, 2, 3].every((t) => !!TIER_LABEL[t as 1 | 2 | 3]));
ok("pose past 7 degrees is rejected", poseAllowsRatios(8) === false && poseAllowsRatios(6) === true);
const td = tieredDeviation(teeth, 22, "width", { contralateralUsable: true })!;
ok("a tiered deviation carries its tier", td.tier === 2 && /tier 2/.test(td.tierLabel));
const t3 = tieredDeviation(teeth, 22, "width", { priorPhoto: { widthPx: 60, heightPx: 120 }, priorComparable: true, mmPerPx: 0.1 })!;
ok("tier 3 compares with the earlier photo", t3.tier === 3 && t3.reference === 60);
const posed = tieredDeviation(teeth, 22, "width", { contralateralUsable: true, headRotationDeg: 12 })!;
ok("a bad pose is flagged", !!posed.poseFlag && /12 deg/.test(posed.poseFlag));
ok("bolton anterior ratio from own teeth", Math.abs(boltonAnteriorPercent([160, 90, 80], [140, 80, 70])! - (330 / 290) * 100) < 1e-9);
const bd = boltonDiscrepancy([160, 90, 80], [140, 80, 70], 0.1)!;
ok("bolton discrepancy reports z and mm", bd.zScore !== 0 && bd.mm !== null && typeof bd.significant === "boolean");

// symmetry says the pair differ, not which one is wrong
const floor = ASYMMETRY_FLOOR_MM[0];
ok("a difference inside the floor is not a finding", readPair(100, 100 + floor * 0.5, { floor })!.verdict === "consistent");
const differ = readPair(100, 120, { floor })!;
ok("a difference past the floor reads as differ", differ.verdict === "differ");
ok("and it refuses to say which tooth is wrong", /cannot be decided/.test(differ.text));
const bilat = readPair(100, 100.2, { floor, absoluteWh: 0.62 })!;
ok("symmetric but atypical is its own verdict", bilat.verdict === "symmetric_but_atypical");
ok("and it never says normal", !/\bnormal\b(?!,)/.test(bilat.text.replace("not normal", "")));
const unver = readPair(100, 100, { floor })!;
ok("unmeasurable absolute form is not called normal", unver.absolute === "unverified" && /not a verdict of normal/.test(unver.text));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

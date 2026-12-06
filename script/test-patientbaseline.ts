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

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

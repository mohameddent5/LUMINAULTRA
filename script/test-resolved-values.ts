// The one data path: every withholding rule in docs/value-dependencies.md, exercised through resolveValues rather than through a
// renderer, so the dialog, the PDF and Share cannot each decide differently.
import { compareReferences, REFERENCE_WORDING, resolveFromDesign, resolveReference, resolveValues, whSurface } from "../client/src/lib/resolvedValues";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  if (cond) { pass++; console.log(`ok   ${name}`); } else { fail++; console.log(`FAIL ${name}${detail ? " :: " + detail : ""}`); }
};
const rect = (l: number, r: number, t: number, b: number) => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const doc = (n: number, pitch: number | null) => ({
  contacts: Array.from({ length: n }, (_, i) => ({ i, a: 11, b: 12, x: 100 + i * 40, y: 200, gapPx: 6, bandRows: 3, heightSharePct: 30, separated: true, closed: false, visible: true, note: "" })),
  pitch: { px: pitch, basis: "t" },
});

const good = { fdi: 11, real: rect(0, 30, 0, 40), poly: rect(0, 30, 0, 40), widthRel: 1.05, wh: 0.8, tiltDeg: 3 };
const good21 = { fdi: 21, real: rect(40, 70, 0, 40), poly: rect(40, 70, 0, 40), widthRel: 0.95, wh: 0.8, tiltDeg: -2 };
const shifted = { fdi: 22, real: rect(140, 170, 0, 40), poly: rect(80, 110, 0, 40), widthRel: 0.7, wh: 0.9, tiltDeg: 9 };
const absent = { fdi: 23, widthRel: 0.6, wh: 0.9, tiltDeg: 1 };

const r = resolveValues({ teeth: [good, good21, shifted, absent], widthBasis: "central width from the two detected centrals", doc: doc(2, 109.5) as never });
ok("a shifted contour is named unverified", r.unverified.join(",") === "22", JSON.stringify(r.unverified));
ok("a missing contour is named not detected, not unverified", r.notDetected.join(",") === "23", JSON.stringify(r.notDetected));
ok("the named message names both teeth once", r.namedMessage.startsWith("22 and 23 unverified:"), r.namedMessage);
ok("an unverified tooth's width carries no value", "withheld" in r.teeth.find((t) => t.fdi === 22)!.widthPct);
ok("its tilt carries no value either", "withheld" in r.teeth.find((t) => t.fdi === 22)!.tiltDeg);
ok("a verified tooth still carries its value", "value" in r.teeth.find((t) => t.fdi === 11)!.widthPct);
ok("the width column is withheld when a central is unverified", resolveValues({ teeth: [good, { ...good21, real: rect(400, 430, 0, 40) }, shifted], widthBasis: "b", doc: doc(3, 100) as never }).widthColumnWithheld);
ok("the width column survives when both centrals verify", !r.widthColumnWithheld);
ok("two surviving contacts refuse the pitch", "withheld" in r.pitch, JSON.stringify(r.pitch));
ok("three surviving contacts state their basis", ("value" in resolveValues({ teeth: [good, good21], widthBasis: "b", doc: doc(3, 109.5) as never }).pitch));
ok("the symmetry warning is replaced, not shown beside a withheld value", "replaced" in r.symmetry);
ok("the cant is held when any contributing crown is unverified", "withheld" in r.cant);
ok("the edge height is released when both centrals verify", "value" in resolveValues({ teeth: [good, good21, shifted], widthBasis: "b", doc: doc(3, 100) as never }).edgeHeightPct);

// ---- The width reference as an input (docs/value-dependencies.md, 7 Dec 2026) -------------------------------
const good13 = { fdi: 13, real: rect(300, 330, 0, 40), poly: rect(300, 330, 0, 40), widthRel: 0.75, wh: 0.85, tiltDeg: 2 };
const good12 = { fdi: 12, real: rect(100, 130, 0, 40), poly: rect(100, 130, 0, 40), widthRel: 0.9, wh: 0.82, tiltDeg: 1 };
const bad23 = { fdi: 23, real: rect(500, 530, 0, 40), poly: rect(440, 470, 0, 40), widthRel: 0.6, wh: 0.9, tiltDeg: 8 };
// f687dfecca's shape: both centrals verify, the lateral and the canine do not.
const frame687 = resolveValues({ teeth: [good, good21, good12, shifted, bad23], doc: doc(5, 109.5) as never });
ok("both centrals verifying select the central average", frame687.reference.state === "central_average", frame687.reference.state);
ok("the central average carries its own code", frame687.reference.code === "central_average", frame687.reference.code);
ok("the central average depends on 11 and 21 and nothing else", frame687.reference.dependsOn.join(",") === "11,21", frame687.reference.dependsOn.join(","));
ok("22 and 23 failing does not withhold the column", !frame687.widthColumnWithheld && !frame687.reference.withheld);
ok("the verified teeth still print their widths", "value" in frame687.teeth.find((t) => t.fdi === 12)!.widthPct);
ok("the unverified teeth do not", "withheld" in frame687.teeth.find((t) => t.fdi === 22)!.widthPct);
ok("the footer wording comes from the table", frame687.reference.label === REFERENCE_WORDING.central_average, frame687.reference.label);

// The acceptance case: the fallback fires and an end tooth is bad, so no width prints at all.
const fallbackBadEnd = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40) }, good21, good12, good13, bad23], doc: doc(5, 109.5) as never });
ok("a failed central with a failed end tooth is the refusal, not the fallback", fallbackBadEnd.reference.state === "widths_refused", fallbackBadEnd.reference.state);
ok("a refused reference lists the centrals and both ends it needed", fallbackBadEnd.reference.dependsOn.join(",") === "11,21,13,23", fallbackBadEnd.reference.dependsOn.join(","));
ok("a bad end tooth withholds the fallback", fallbackBadEnd.reference.withheld && fallbackBadEnd.reference.code === "widths_refused", fallbackBadEnd.reference.code);
ok("the refusal names the end tooth it needed", /23/.test(fallbackBadEnd.reference.reason), fallbackBadEnd.reference.reason);
ok("no width prints anywhere when the reference is withheld", fallbackBadEnd.teeth.every((t) => "withheld" in t.widthPct));
ok("a refused reference prints the refusal wording", /No widths/.test(fallbackBadEnd.reference.label), fallbackBadEnd.reference.label);

// The same fallback with both ends verifying prints, and says which reference it used.
const fallbackOk = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40) }, good21, good12, good13, { ...bad23, real: rect(500, 530, 0, 40), poly: rect(500, 530, 0, 40) }], doc: doc(5, 109.5) as never });
ok("a fallback with both ends verifying prints widths", !fallbackOk.widthColumnWithheld && fallbackOk.reference.code === "smile_width_fallback", fallbackOk.reference.code);
ok("the fallback label says it is not comparable with other photos", /not comparable with other photos/.test(fallbackOk.reference.label), fallbackOk.reference.label);
ok("the fallback names the central that pushed it there", /11/.test(fallbackOk.reference.reason), fallbackOk.reference.reason);

// Two documents on different references are not comparable and the scorer refuses the pair.
const mixed = compareReferences(frame687.reference, fallbackOk.reference);
ok("a mixed reference pair is refused", mixed.ok === false && mixed.code === "mixed_reference_pair", JSON.stringify(mixed));
ok("two documents on the same reference compare", compareReferences(frame687.reference, resolveValues({ teeth: [good, good21], doc: doc(3, 100) as never }).reference).ok);

// A page that draws on one reference and reports against the other carries a code instead of disagreeing silently.
const mismatched = resolveValues({ teeth: [good, good21, good12, shifted, bad23], designAnchor: "smile_width_fallback", doc: doc(5, 109.5) as never });
ok("a geometry anchored on the smile width while the centrals verify is coded", mismatched.reference.mismatchCode === "reference_mismatch", JSON.stringify(mismatched.reference));
ok("a matching anchor is not coded", frame687.reference.mismatchCode === null);

// The three outcomes, one test each, and the third one names every tooth that failed.
const threeStates = resolveValues({ teeth: [good, { ...good21, real: rect(800, 830, 0, 40) }, good12, good13, bad23], doc: doc(5, 109.5) as never });
ok("a failed central and a failed end tooth refuse the widths", threeStates.reference.state === "widths_refused", threeStates.reference.state);
ok("the refusal names the failed central and the failed end tooth", /21/.test(threeStates.reference.reason) && /23/.test(threeStates.reference.reason), threeStates.reference.reason);
// The document prints this reason to a dentist: it must name the check (the outline could not be confirmed as that tooth), not
// deliver a verdict on the tooth. "Failed identity" read as though the tooth had failed something.
const refusalReason = threeStates.reference.reason;
ok("the refusal names the check, not a verdict on the tooth", /the outlines for 21 and 23 could not be confirmed as those teeth/.test(refusalReason) && !/failed identity/i.test(refusalReason), refusalReason);
const oneCentral = resolveReference({ verified: (f) => ![11].includes(f), outermost: [13, 23] }).reason;
ok("and the fallback's reason names the check too, for the one tooth that failed", /the outline for 11 could not be confirmed as that tooth,/.test(oneCentral) && !/failed identity/i.test(oneCentral), oneCentral);
ok("one tooth reads as a singular sentence, several as a plural one", !/outlines for 11 could not be confirmed as those teeth/.test(oneCentral) && /the outlines for 21 and 23 could not be confirmed as those teeth/.test(refusalReason), { oneCentral, refusalReason });
ok("the refusal prints no width anywhere", threeStates.teeth.every((t) => "withheld" in t.widthPct) && threeStates.widthColumnWithheld);
ok("a refused reference is not comparable", threeStates.reference.comparable === false);

// Identity is not accuracy: the spread of what passed is reported, and no stricter bar is invented.
ok("the measured identity spread is reported", frame687.identitySpread !== null && frame687.identitySpread!.n === 3 && frame687.identitySpread!.min === 1, JSON.stringify(frame687.identitySpread));

// The 11 against 21 split is measured and never gated; its level is not invented.
ok("the central split is measured", frame687.centralDisagreement.pctDiff !== null && Math.abs(frame687.centralDisagreement.pctDiff! - 10) < 0.05, JSON.stringify(frame687.centralDisagreement));
ok("no warning level is invented from one frame", frame687.centralDisagreement.levelPct === null && frame687.centralDisagreement.warned === null);
ok("a large split does not withhold a width", !resolveValues({ teeth: [{ ...good, widthRel: 1.2 }, { ...good21, widthRel: 0.8 }], doc: doc(3, 100) as never }).widthColumnWithheld);

// The PDF's width column is a MEASUREMENT (traced millimetres over the reference's own denominator), not the proposal's ratio,
// so the resolver carries both and the reference decides the denominator.
const measured = resolveValues({
  teeth: [{ ...good, wMm: 8.5 }, { ...good21, wMm: 8.1 }, { ...good12, wMm: 6.2 }],
  doc: doc(3, 100) as never,
});
const m12 = measured.teeth.find((t) => t.fdi === 12)!.widthPctMeasured;
ok("the measured width column is taken against the centrals' mean", "value" in m12 && Math.abs((m12 as { value: number }).value - (6.2 / 8.3) * 100) < 0.01, JSON.stringify(m12));
ok("the denominator names its reference and its sample", ("value" in measured.widthDenominatorMm) && (measured.widthDenominatorMm as { value: { from: string; n: number } }).value.from === "central_average" && (measured.widthDenominatorMm as { value: { n: number } }).value.n === 2, JSON.stringify(measured.widthDenominatorMm));
ok("the proposal ratio is still its own field", "value" in measured.teeth.find((t) => t.fdi === 12)!.widthPct);

const fbNoSpan = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40), wMm: 8.5 }, good21, good12, good13, { ...bad23, real: rect(500, 530, 0, 40), poly: rect(500, 530, 0, 40) }], doc: doc(5, 100) as never });
const fbNoSpanReason = (fbNoSpan.widthDenominatorMm as { reason: string }).reason;
ok("a fallback without the smile width prints no measured ratio", "withheld" in fbNoSpan.widthDenominatorMm && /smile width has no value in millimetres/.test(fbNoSpanReason), JSON.stringify(fbNoSpan.widthDenominatorMm));
// The document prints this sentence to a dentist, so it must not carry the resolver's state code or its word for the denominator.
ok("and the reason reads as a sentence, with no internal state code in it", !/smile_width_fallback|central_average|denominator/.test(fbNoSpanReason), fbNoSpanReason);
const centNoMm = resolveValues({ teeth: [{ ...good }, { ...good21 }, { ...good12 }], doc: doc(3, 100) as never });
ok("a central average with no traced millimetres says which widths are missing", "withheld" in centNoMm.widthDenominatorMm && /11 and 21 were not both measured/.test((centNoMm.widthDenominatorMm as { reason: string }).reason), JSON.stringify(centNoMm.widthDenominatorMm));
ok("and no tooth carries one either", fbNoSpan.teeth.every((t) => "withheld" in t.widthPctMeasured));

const fbSpan = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40), wMm: 8.5 }, { ...good21, wMm: 8.1 }, { ...good12, wMm: 6.2 }, { ...good13, wMm: 7.0 }, { ...bad23, real: rect(500, 530, 0, 40), poly: rect(500, 530, 0, 40) }], smileWidthMm: 42, doc: doc(5, 100) as never });
ok("a fallback with the smile width measures against it", ("value" in fbSpan.widthDenominatorMm) && (fbSpan.widthDenominatorMm as { value: { from: string } }).value.from === "smile_width_fallback");
ok("and the measured ratio prints", "value" in fbSpan.teeth.find((t) => t.fdi === 13)!.widthPctMeasured);

ok("a refused reference prints no measured ratio anywhere", threeStates.teeth.every((t) => "withheld" in t.widthPctMeasured) && "withheld" in threeStates.widthDenominatorMm);

// The one adapter a renderer calls: a design in, the resolved object out.
const fromDesign = resolveFromDesign({
  design: {
    teeth: [{ ...good, wMm: 8.5 }, { ...good21, wMm: 8.1 }, { ...good12, wMm: 6.2 }],
    traced: [{ fdi: 11, wMm: 8.5, wh: 0.81, axisDeg: 2.5 }, { fdi: 21, wMm: 8.1, wh: 0.79, axisDeg: -1.5 }, { fdi: 12, wMm: 6.2, wh: 0.84, axisDeg: 4 }],
    spanPx: 700, spanMm: 42, widthAnchor: "central_average",
  },
});
ok("the adapter resolves from a design", fromDesign.reference.state === "central_average" && !fromDesign.widthColumnWithheld, fromDesign.reference.state);
ok("the adapter takes the measured width from the traced millimetres", "value" in fromDesign.teeth.find((t) => t.fdi === 12)!.widthPctMeasured);
ok("the adapter takes the W/H and the tilt from the traced rows", (fromDesign.teeth.find((t) => t.fdi === 12)!.wh as { value: number }).value === 0.84 && (fromDesign.teeth.find((t) => t.fdi === 12)!.tiltDeg as { value: number }).value === 4);
ok("without a contact document the pitch says so instead of reading zero", "withheld" in fromDesign.pitch && /no contact document/.test((fromDesign.pitch as { reason: string }).reason), JSON.stringify(fromDesign.pitch));
ok("the adapter carries the design's own anchor through", resolveFromDesign({ design: { teeth: [{ ...good, wMm: 8.5 }, { ...good21, wMm: 8.1 }], widthAnchor: "smile_width_fallback" } }).reference.mismatchCode === "reference_mismatch");
// A tooth whose height is only the visible part (the lip covers the neck) cannot print an unqualified crown ratio.
const cappedOnly = resolveFromDesign({ design: { teeth: [{ ...good, wMm: 8.5, wh: 1.28, heightFrom: "visible part only (lip covers the neck)" }, { ...good21, wMm: 8.1, wh: 1.28, heightFrom: "ideal (width / 0.78)" }], widthAnchor: "central_average" } });
ok("a capped tooth with no traced ratio prints no W/H", !("value" in cappedOnly.teeth.find((t) => t.fdi === 11)!.wh));
ok("an uncapped tooth with no traced ratio prints no W/H either: the design ratio is a constant, not an observation", !("value" in cappedOnly.teeth.find((t) => t.fdi === 21)!.wh));
const cappedTraced = resolveFromDesign({ design: { teeth: [{ ...good, wMm: 8.5, wh: 1.28, heightFrom: "visible part only (lip covers the neck)" }], traced: [{ fdi: 11, wMm: 8.5, wh: 0.81, axisDeg: 2.5 }], widthAnchor: "central_average" } });
ok("a capped tooth keeps a traced ratio, which comes from a real margin", (cappedTraced.teeth.find((t) => t.fdi === 11)!.wh as { value: number }).value === 0.81);
const noRatio = resolveFromDesign({ design: { teeth: [{ ...good, wMm: 8.5, wh: 1.28, heightFrom: "visible part only (lip covers the neck)" }], traced: [{ fdi: 11, wMm: 8.5, wh: null, axisDeg: 2 }], widthAnchor: "central_average" } }).teeth.find((t) => t.fdi === 11)!.wh as { reason?: string };
ok("a verified tooth with no traced ratio says why, and does not claim its identity failed", !!noRatio.reason && /no traced crown height/.test(noRatio.reason) && !/overlaps/.test(noRatio.reason), JSON.stringify(noRatio));
ok("the code for a verified tooth with no traced height is its own, not 'unverified'", (noRatio as unknown as { withheld?: string }).withheld === "no_traced_height", JSON.stringify(noRatio));
ok("whSurface: a withheld ratio writes no entry and flags nothing", whSurface({ withheld: "no_traced_height", reason: "x" }).entry === null && !whSurface({ withheld: "no_traced_height", reason: "x" }).checkByEye);
// The check-by-eye flag is a projection of the withheld height and not a second test of the ratio (e2fa379), so a ratio on its
// own never flags it: the amber colour is what a ratio outside the band changes, and the flag follows the row's reason. The
// old clause asserted the flag from the ratio alone, which the resolver had stopped doing before this gate was ever run.
ok("whSurface: a real traced ratio is written, amber past the margin, and no flag without a withheld height",
  whSurface({ value: 0.84 }).entry === 0.84 && whSurface({ value: 0.84 }).colour === "slate" && whSurface({ value: 0.9 }).colour === "amber" &&
  whSurface({ value: 1.3 }).checkByEye === false && whSurface({ value: 0.84 }, "out of proportion").checkByEye === true);
console.log(fail ? `${fail} checks failed` : `all resolved-value checks passed (${pass})`);
process.exit(fail ? 1 : 0);

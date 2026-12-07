// The one data path: every withholding rule in docs/value-dependencies.md, exercised through resolveValues rather than through a
// renderer, so the dialog, the PDF and Share cannot each decide differently.
import { compareReferences, REFERENCE_WORDING, resolveValues } from "../client/src/lib/resolvedValues";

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
ok("both centrals verifying select the central average", frame687.reference.kind === "central_average", frame687.reference.kind);
ok("the central average carries its own code", frame687.reference.code === "central_average", frame687.reference.code);
ok("the central average depends on 11 and 21 and nothing else", frame687.reference.dependsOn.join(",") === "11,21", frame687.reference.dependsOn.join(","));
ok("22 and 23 failing does not withhold the column", !frame687.widthColumnWithheld && !frame687.reference.withheld);
ok("the verified teeth still print their widths", "value" in frame687.teeth.find((t) => t.fdi === 12)!.widthPct);
ok("the unverified teeth do not", "withheld" in frame687.teeth.find((t) => t.fdi === 22)!.widthPct);
ok("the footer wording comes from the table", frame687.reference.label === REFERENCE_WORDING.central_average, frame687.reference.label);

// The acceptance case: the fallback fires and an end tooth is bad, so no width prints at all.
const fallbackBadEnd = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40) }, good21, good12, good13, bad23], doc: doc(5, 109.5) as never });
ok("an unverified central fires the fallback", fallbackBadEnd.reference.kind === "smile_width_fallback", fallbackBadEnd.reference.kind);
ok("the fallback depends on the outermost teeth", fallbackBadEnd.reference.dependsOn.join(",") === "13,23", fallbackBadEnd.reference.dependsOn.join(","));
ok("a bad end tooth withholds the fallback", fallbackBadEnd.reference.withheld && fallbackBadEnd.reference.code === "reference_withheld", fallbackBadEnd.reference.code);
ok("the fallback names the end tooth it needed", /23/.test(fallbackBadEnd.reference.reason), fallbackBadEnd.reference.reason);
ok("no width prints anywhere when the reference is withheld", fallbackBadEnd.teeth.every((t) => "withheld" in t.widthPct));
ok("the fallback label says it is not comparable with other photos", /not comparable with other photos/.test(fallbackBadEnd.reference.label), fallbackBadEnd.reference.label);

// The same fallback with both ends verifying prints, and says which reference it used.
const fallbackOk = resolveValues({ teeth: [{ ...good, real: rect(900, 930, 0, 40) }, good21, good12, good13, { ...bad23, real: rect(500, 530, 0, 40), poly: rect(500, 530, 0, 40) }], doc: doc(5, 109.5) as never });
ok("a fallback with both ends verifying prints widths", !fallbackOk.widthColumnWithheld && fallbackOk.reference.code === "smile_width_fallback", fallbackOk.reference.code);

// Two documents on different references are not comparable and the scorer refuses the pair.
const mixed = compareReferences(frame687.reference, fallbackOk.reference);
ok("a mixed reference pair is refused", mixed.ok === false && mixed.code === "mixed_reference_pair", JSON.stringify(mixed));
ok("two documents on the same reference compare", compareReferences(frame687.reference, resolveValues({ teeth: [good, good21], doc: doc(3, 100) as never }).reference).ok);

// A page that draws on one reference and reports against the other carries a code instead of disagreeing silently.
const mismatched = resolveValues({ teeth: [good, good21, good12, shifted, bad23], designAnchor: "smile_width_fallback", doc: doc(5, 109.5) as never });
ok("a geometry anchored on the smile width while the centrals verify is coded", mismatched.reference.mismatchCode === "reference_mismatch", JSON.stringify(mismatched.reference));
ok("a matching anchor is not coded", frame687.reference.mismatchCode === null);
console.log(fail ? `${fail} checks failed` : `all resolved-value checks passed (${pass})`);
process.exit(fail ? 1 : 0);

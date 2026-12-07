// The one data path: every withholding rule in docs/value-dependencies.md, exercised through resolveValues rather than through a
// renderer, so the dialog, the PDF and Share cannot each decide differently.
import { resolveValues } from "../client/src/lib/resolvedValues";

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
console.log(fail ? `${fail} checks failed` : `all resolved-value checks passed (${pass})`);
process.exit(fail ? 1 : 0);

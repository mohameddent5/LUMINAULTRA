// dsdConsistency.ts
import { rng, decideProportion } from "./dsdRobust";
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;

// 1. BREAKEVEN ANGLE: how wrong would my angle bound have to be for the verdict to change?
// Turns "valid within 20 deg" into a number the clinician can check against how the photo was taken.
export function breakeven(apparentRatio: number, band: [number, number]) {
  if (apparentRatio > band[1]) // TOO_WIDE survives pitch up to acos(hi/r); yaw only makes it wider
    return { verdict: "TOO_WIDE", voidIfPitchAboveDeg: deg(Math.acos(band[1] / apparentRatio)) };
  if (apparentRatio < band[0]) // TOO_NARROW survives yaw up to acos(r/lo)
    return { verdict: "TOO_NARROW", voidIfYawAboveDeg: deg(Math.acos(apparentRatio / band[0])) };
  return { verdict: "INSIDE_OR_STRADDLES", note: "no angle needed to flip it" };
}

// 2. ONE CALIPERED TOOTH (width AND crown length, mm) replaces the angle assumption for the whole frame.
// Same camera, same instant: v = (px/mm vertical)/(px/mm horizontal) = cos(pitch)/cos(yaw), combined.
// Crown length must be defined the same way the engine defines it (gingival margin to incisal edge).
export function foreshorteningFromCaliper(wMm: number, lMm: number, wPx: number, lPx: number, pxSd = 1, mmSd = 0.05) {
  const v = (lPx / lMm) / (wPx / wMm);
  // The caliper reading is an INPUT with its own error. Omitting it understates sd by about 2x on real numbers
  // (1 mm on 10 mm beats 1 px on 200 px), and this sd is the bar on every ratio in the frame.
  const sd = v * Math.hypot(pxSd / lPx, pxSd / wPx, mmSd / lMm, mmSd / wMm);
  return { v, sd, usable: v > 0.5 && v < 1.2, mmSd };
}
// The VERDICT form. A point ratio cannot answer "inside the band or not" when v has an sd, so the answer is an
// interval and the caller must say which of three things it is. trueRatio below is kept for arithmetic only.
export function trueRatioRange(apparent: number, v: number, vSd: number, apparentRel = 0) {
  const ratio = apparent * v, rel = Math.hypot(vSd / v, apparentRel);
  return { ratio, range: [ratio * (1 - rel), ratio * (1 + rel)] as [number, number], rel };
}
// true ratio = apparent ratio * v   (apparent length = true length * v, so true L is LARGER than apparent,
// and width/length gets SMALLER). Physical check: 8.5 x 10 mm tooth at v=0.88 reads 0.966; 0.966*0.88 = 0.85.
export const trueRatio = (apparent: number, v: number) => apparent * v; // all teeth in that frame

// 3. WHERE DOES THE SPREAD COME FROM? Flags outliers on log-ratio (robust z), then ranks which
// per-tooth diagnostic separates outliers from the rest. The top one is where the bug probably is.
export interface ToothRec { id: string; ratio: number; diag: Record<string, number>; }
export function diagnoseSpread(recs: ToothRec[], zCut = 3.5) {
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const lr = recs.map(r => Math.log(r.ratio)), m = med(lr), mad = med(lr.map(x => Math.abs(x - m))) || 1e-9;
  const z = lr.map(x => (0.6745 * (x - m)) / mad);
  const out = recs.filter((_, i) => Math.abs(z[i]) > zCut), inn = recs.filter((_, i) => Math.abs(z[i]) <= zCut);
  if (out.length < 2 || inn.length < 3) return { status: "TOO_FEW_TO_DIAGNOSE", outliers: out.map(r => r.id) };
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const sd = (a: number[]) => { const u = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - u) ** 2, 0) / Math.max(1, a.length - 1)) || 1e-9; };
  const ranked = Object.keys(recs[0].diag).map(k => {
    const o = out.map(r => r.diag[k]), n = inn.map(r => r.diag[k]);
    return { diagnostic: k, effect: (mean(o) - mean(n)) / Math.sqrt((sd(o) ** 2 + sd(n) ** 2) / 2) };
  }).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return { status: "OK", medianRatio: Math.exp(m), outliers: out.map(r => r.id), ranked };
}

// 4. HOMOLOGOUS PAIRS: left/right of the same type must agree (same photo, shared bias cancels).
export function pairCheck(r: Record<string, number>, tolLog = 0.15) {
  return [["t11", "t21"], ["t12", "t22"], ["t13", "t23"]].filter(([a, b]) => r[a] && r[b]).map(([a, b]) => {
    const d = Math.abs(Math.log(r[a] / r[b]));
    return { pair: `${a}/${b}`, logDiff: d, status: d <= tolLog ? "CONSISTENT" : "AT_LEAST_ONE_FAILED", rule: `declared tolerance ${tolLog}` };
  });
}

// 5. YOUR TARGET from your finished cases (final ratio you delivered), per tooth type, with bootstrap CI.
// Below 30 it reports what it has but is forbidden from driving a decision.
export function learnTarget(finalRatios: number[], seed = 1, minN = 30, boot = 1000) {
  const n = finalRatios.length, rand = rng(seed), s = [...finalRatios].sort((a, b) => a - b);
  const pct = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  if (n === 0) return { status: "NO_CASES", mayDriveDecisions: false };
  const draws = Array.from({ length: boot }, () => {
    const b = Array.from({ length: n }, () => s[Math.floor(rand() * n)]).sort((x, y) => x - y);
    return [pct(b, 0.1), pct(b, 0.5), pct(b, 0.9)];
  });
  const ci = (j: number) => { const c = draws.map(d => d[j]).sort((a, b) => a - b); return [pct(c, 0.025), pct(c, 0.975)]; };
  return { status: n >= minN ? "OK" : "PROVISIONAL", n, mayDriveDecisions: n >= minN,
           median: pct(s, 0.5), band: [pct(s, 0.1), pct(s, 0.9)], bandLowCI: ci(0), bandHighCI: ci(2) };
}

export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  const b = breakeven(0.99, [0.75, 0.85]) as any;
  ok(Math.abs(b.voidIfPitchAboveDeg - 30.8) < 0.5, "breakeven pitch ~30.8");
  // PHYSICAL CASE, independent of the formulas under test: a tooth truly 8.5 x 10 mm photographed at
  // pitch 12 deg, yaw 5 deg, 10 px/mm. Pixels are produced by projection, not by the code being tested.
  const P = rad(12), Y = rad(5), wPx = 8.5 * 10 * Math.cos(Y), lPx = 10 * 10 * Math.cos(P);
  const f = foreshorteningFromCaliper(8.5, 10, wPx, lPx);
  ok(Math.abs(f.v - Math.cos(P) / Math.cos(Y)) < 1e-9, "v = cos(pitch)/cos(yaw)");
  ok(Math.abs(trueRatio(wPx / lPx, f.v) - 0.85) < 1e-9, "true ratio recovered = 0.85");
  // the textbook case: v = 0.88 reads 8.5 x 8.8 -> 0.966 apparent -> 0.85 true (not 1.098)
  ok(Math.abs(trueRatio(8.5 / 8.8, 0.88) - 0.85) < 1e-12, "8.5x10 at v=0.88 gives 0.85");
  // cross-module: the interval from dsdRobust must contain the truth when real angles are inside its bounds
  const dp = decideProportion(wPx, lPx, [0.75, 0.85], { maxPitchDeg: 20, maxYawDeg: 10, maxRollDeg: 5 }) as any;
  ok(dp.trueRatioRange[0] <= 0.85 && 0.85 <= dp.trueRatioRange[1], "interval contains the true ratio");
  const recs: ToothRec[] = [0.95, 1.0, 0.98, 1.02, 0.97, 0.99, 0.48, 1.37].map((r, i) => ({
    id: "t" + i, ratio: r, diag: { marginCoverage: r < 0.6 || r > 1.2 ? 0.4 : 0.9, probeSpread: 2 + (i % 3) } }));
  const d = diagnoseSpread(recs) as any;
  ok(d.status === "OK" && d.ranked[0].diagnostic === "marginCoverage", "finds the separating diagnostic");
  ok(pairCheck({ t11: 0.98, t21: 0.5 })[0].status === "AT_LEAST_ONE_FAILED", "pair fails");
  // REGRESSION: the caliper's own mm error must be in v's sd, not only the pixel edges
  const s0 = foreshorteningFromCaliper(8.5, 10, 85, 88, 1, 0), s1 = foreshorteningFromCaliper(8.5, 10, 85, 88, 1, 0.05),
        s2 = foreshorteningFromCaliper(8.5, 10, 85, 88, 1, 1.0);
  ok(s1.sd > s0.sd && s2.sd > 3 * s0.sd, `the caliper's own mm error must be in v's sd: ${s0.sd} -> ${s1.sd} (0.05mm) -> ${s2.sd} (1mm)`);
  // REGRESSION: a point ratio that sits on the band edge is not a verdict
  const rr = trueRatioRange(8.5 / 8.8, 0.88, 0.0144);
  ok(rr.range[0] < 0.85 && 0.85 < rr.range[1], "0.850 with a bar of 0.014 straddles the 0.85 edge");
  ok(learnTarget([0.8, 0.82, 0.78]).mayDriveDecisions === false, "provisional cannot drive");
  const a = JSON.stringify(learnTarget([0.8, 0.82, 0.78], 3)), c = JSON.stringify(learnTarget([0.8, 0.82, 0.78], 3));
  ok(a === c, "deterministic");
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1] ? /dsdConsistency(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false) console.log(selfTest());

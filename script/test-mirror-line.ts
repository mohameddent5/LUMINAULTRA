/**
 * The robust mirror line: does it recover a known line, does the Huber weighting actually stop one bad pair from tilting
 * it, and does a residual carry the status of the scale it was converted with rather than looking measured.
 *
 * Every check builds its own truth, so a change that makes the fit agree with itself does not make this pass.
 */
import { calibrateFromLandmarks, manualCalibration } from "../client/src/lib/clinicalScale";
import {
  APP_MESH_PAIRS,
  PLACEHOLDER_HUBER_K,
  PLACEHOLDER_MAD_TO_SD,
  PLACEHOLDER_MAX_ITERATIONS,
  fitMirrorLine,
  meshPairs,
  reflectAcross,
  type LandmarkPair,
  type Pt,
} from "../client/src/lib/mirrorLine";

let f = 0;
const check = (n: string, ok: boolean) => {
  console.log(ok ? "  ok  " : "  FAIL", n);
  if (!ok) f++;
};
const throws = (fn: () => unknown) => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};

// ---- a vertical line, exact -------------------------------------------------------------------------------------------
const C = 320;
const symmetric: LandmarkPair[] = [
  { id: "eye", left: { x: C - 60, y: 200 }, right: { x: C + 60, y: 200 } },
  { id: "cheek", left: { x: C - 110, y: 260 }, right: { x: C + 110, y: 260 } },
  { id: "mouth", left: { x: C - 45, y: 330 }, right: { x: C + 45, y: 330 } },
  { id: "lip", left: { x: C - 25, y: 345 }, right: { x: C + 25, y: 345 } },
];
const sym = fitMirrorLine(symmetric);
check("a symmetric face fits a vertical line", sym.status === "fitted" && Math.abs(sym.line!.nx - 1) < 1e-9 && Math.abs(sym.line!.ny) < 1e-9);
check("the offset is the line's position", Math.abs(sym.line!.offset - C) < 1e-9);
check("a vertical line reads zero tilt", Math.abs(sym.line!.tiltDeg) < 1e-9);
check("every residual is zero on a symmetric face", sym.pairs.every((p) => p.px < 1e-9));
check("the weights settle and the loop says so", sym.converged && sym.iterations >= 1 && sym.iterations <= PLACEHOLDER_MAX_ITERATIONS);

// ---- a tilted line, exact ----------------------------------------------------------------------------------------------
const ANG = (4 * Math.PI) / 180;
const n = { x: Math.cos(ANG), y: Math.sin(ANG) };
const tan = { x: -n.y, y: n.x };
const C2 = 300;
const onLine = (t: number): Pt => ({ x: C2 * n.x + t * tan.x, y: C2 * n.y + t * tan.y });
const tilted: LandmarkPair[] = [40, 90, 140, 190, 240].map((off, i) => {
  const p = onLine(i * 30 - 60);
  return {
    id: `pair-${i}`,
    left: { x: p.x + off * n.x, y: p.y + off * n.y },
    right: { x: p.x - off * n.x, y: p.y - off * n.y },
  };
});
const fit = fitMirrorLine(tilted);
check("a line tilted 4 degrees is recovered", fit.status === "fitted" && Math.abs(fit.line!.tiltDeg - 4) < 1e-6);
check("and so is its offset", Math.abs(fit.line!.offset - C2) < 1e-6);
check("reflecting a left point lands on its right partner", (() => {
  const r = reflectAcross(tilted[0]!.left!, fit.line!.nx, fit.line!.ny, fit.line!.offset);
  return Math.hypot(r.x - tilted[0]!.right!.x, r.y - tilted[0]!.right!.y) < 1e-6;
})());

// ---- one asymmetric pair must not tilt the line, and the weighting must be what stops it --------------------------------
const withOutlier: LandmarkPair[] = tilted.map((p, i) => (i === 2 ? { ...p, right: { x: p.right!.x + 20, y: p.right!.y + 6.0 } } : p));
const robust = fitMirrorLine(withOutlier);
const plain = fitMirrorLine(withOutlier, { huberK: 1e9 }); // weights never leave 1, so this is the unweighted fit
check("one grossly bad pair does not tilt the robust line", robust.status === "fitted" && Math.abs(robust.line!.tiltDeg - 4) < 0.01);
check("the same bad pair tilts the unweighted fit more than ten times as far", Math.abs(plain.line!.tiltDeg - 4) > 10 * Math.abs(robust.line!.tiltDeg - 4) && Math.abs(plain.line!.tiltDeg - 4) > 0.1);
console.log(`      tilt from truth: robust ${Math.abs(robust.line!.tiltDeg - 4).toFixed(3)} deg, unweighted ${Math.abs(plain.line!.tiltDeg - 4).toFixed(3)} deg`);
check("the bad pair is down-weighted and no honest pair is", (() => {
  const bad = robust.pairs.find((p) => p.id === "pair-2")!;
  const honest = robust.pairs.filter((p) => p.id !== "pair-2");
  return bad.downWeighted && bad.weight < 0.1 && honest.every((p) => !p.downWeighted && Math.abs(p.weight - 1) < 1e-9);
})());
check("the bad pair still carries the largest residual, and is reported rather than dropped", (() => {
  const worst = [...robust.pairs].sort((a, b) => b.px - a.px)[0]!;
  return worst.id === "pair-2" && robust.pairs.length === withOutlier.length;
})());

// ---- the residual in millimetres carries the scale's status -------------------------------------------------------------
const caliper = manualCalibration(10, 100)!; // 0.1 mm per px, a clinician's own reference
const uncalibrated = calibrateFromLandmarks([] as never, 1000, 1000); // mmPerPixel 0
const withMm = fitMirrorLine(withOutlier, { calibration: caliper });
const bad = withMm.pairs.find((p) => p.id === "pair-2")!;
check("a calibrated frame reports the residual in millimetres", (() => {
  const mm = bad.mm!;
  return mm.status === "estimated_no_sd" && Math.abs(mm.value - bad.px * 0.1) < 1e-9;
})());
check("the millimetre residual carries the scale's own status, not a measured one", bad.mm!.status !== "measured");
check("an uncalibrated frame says the millimetres are not observable instead of printing them", (() => {
  const m = fitMirrorLine(withOutlier, { calibration: uncalibrated }).pairs[0]!.mm!;
  return m.status === "not_observable" && !("value" in m);
})());
check("with no calibration supplied the residual is pixels only", fitMirrorLine(withOutlier).pairs[0]!.mm === null);

// ---- a pair that cannot be judged says so -------------------------------------------------------------------------------
const withMissing: LandmarkPair[] = [...symmetric.slice(0, 3), { id: "iris", left: { x: C - 15, y: 210 }, right: null }];
const partial = fitMirrorLine(withMissing);
check("a pair missing its landmark is not judged, with the reason", (() => {
  const nj = partial.notJudged.find((p) => p.id === "iris");
  return !!nj && /right landmark/.test(nj.reason) && partial.pairs.every((p) => p.id !== "iris");
})());
check("and leaving it out changes nothing, because it was never used", (() => {
  const without = fitMirrorLine(withMissing.slice(0, 3));
  return Math.abs(partial.line!.offset - without.line!.offset) < 1e-12 && Math.abs(partial.line!.tiltDeg - without.line!.tiltDeg) < 1e-12;
})());
check("both landmarks missing is reported as its own reason", (() => {
  const r = fitMirrorLine([...symmetric.slice(0, 2), { id: "gone", left: null, right: null }]);
  return r.notJudged.some((p) => p.id === "gone" && /neither/.test(p.reason));
})());

// ---- what must be refused rather than fitted -----------------------------------------------------------------------------
check("one pair is refused, not fitted", (() => {
  const r = fitMirrorLine([symmetric[0]!]);
  return r.status === "not_observable" && r.line === null && /at least 2/.test(r.reason!);
})());
check("coincident pairs have no direction and are refused", (() => {
  const p: Pt = { x: 100, y: 100 };
  const r = fitMirrorLine([{ id: "a", left: p, right: p }, { id: "b", left: { x: 5, y: 9 }, right: { x: 5, y: 9 } }]);
  return r.status === "not_observable" && /no direction/.test(r.reason!);
})());
check("a nonsense Huber constant is refused", throws(() => fitMirrorLine(symmetric, { huberK: 0 })) && throws(() => fitMirrorLine(symmetric, { maxIterations: 0 })));

// ---- the mesh adapter ----------------------------------------------------------------------------------------------------
const mesh = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
mesh[33] = { x: 0.4, y: 0.3 };
mesh[263] = { x: 0.6, y: 0.3 };
mesh[234] = { x: 0.25, y: 0.45 };
mesh[454] = { x: 0.75, y: 0.45 };
mesh[61] = { x: 0.42, y: 0.6 };
mesh[291] = { x: 0.58, y: 0.6 };
mesh[78] = { x: 0.45, y: 0.62 };
mesh[308] = { x: 0.55, y: 0.62 };
mesh[468] = { x: 0.44, y: 0.3 };
mesh[473] = { x: 0.56, y: 0.3 };
const pairs = meshPairs(mesh, 1000, 800);
check("the adapter turns mesh indices into pixel pairs", pairs.length === APP_MESH_PAIRS.length && Math.abs(pairs[0]!.left!.x - 400) < 1e-9 && Math.abs(pairs[0]!.left!.y - 240) < 1e-9);
check("a mesh without the iris points reports that pair as missing, it does not skip it", (() => {
  const short = mesh.slice(0, 468);
  const p = meshPairs(short, 1000, 800).find((q) => q.id === "iris")!;
  return p.left === null && p.right === null;
})());
check("a five-pair mesh fit gives a line through the middle of the frame", (() => {
  const r = fitMirrorLine(meshPairs(mesh, 1000, 800));
  return r.status === "fitted" && Math.abs(r.line!.offset - 500) < 1e-6 && Math.abs(r.line!.tiltDeg) < 1e-6;
})());
check("the placeholders are named and positive", PLACEHOLDER_HUBER_K > 0 && PLACEHOLDER_MAD_TO_SD > 0 && PLACEHOLDER_MAX_ITERATIONS >= 1);

if (f) {
  console.log(`mirror line: ${f} FAILED`);
  process.exit(1);
}
console.log("mirror line: all checks passed");

/**
 * The measurement type, its error bars, and the two decisions the user took on proportions and on iris millimetres.
 *
 * Written against the ADOPTED modules (their measurement.ts / stats.ts / propagate.ts as the base, plus the one state we
 * added: `estimated_no_sd`). The last block is the one that matters most: it runs tsc on fixtures that pass a raw number
 * to the display path and read `.value` off a state that has none, and REQUIRES the compiler to refuse both. If someone
 * widens the display signature, drops the brand, or gives `not_observable` a value, this suite goes red instead of the
 * guarantee quietly disappearing.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Measurement,
  canGate,
  censoredLower,
  estimated,
  estimatedNoSd,
  format,
  hasNumber,
  measured,
  notObservable,
  rejected,
} from "../client/src/lib/measurement";
import { PLACEHOLDER_DECISION_P_HIGH, PLACEHOLDER_DECISION_P_LOW, decide } from "../client/src/lib/stats";
import {
  PLACEHOLDER_SD_FLOOR_PX,
  covFromSamples,
  distancePx,
  lengthMm,
  outlineBand,
  propagate,
  ratioFromPx,
} from "../client/src/lib/propagate";
import { calibrateFromLandmarks, calibrationMeasurement, formatMillimetres, lengthMeasurement, manualCalibration } from "../client/src/lib/clinicalScale";
import { PLACEHOLDER_COVERAGE_K, achievableToleranceMm, checkResolution, requiredPxPerMm, toleranceBreakdown } from "../client/src/lib/resolutionGate";
import { CENTRAL_W_OVER_H_TARGET, SIDE_W_OVER_H_TARGET } from "../client/src/lib/proportionTargets";
import { W_OVER_H } from "../client/src/lib/detectEdges";
import { DECLARED_W_OVER_H } from "../client/src/lib/anchorOutline";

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

// ---- the guards in the constructors ---------------------------------------------------------------------------------
check("a measured value needs a finite sd", throws(() => measured(8.4, Number.NaN, "mm", "x")));
check("a negative sd is refused", throws(() => measured(8.4, -0.1, "mm", "x")));
check("NaN is refused", throws(() => measured(Number.NaN, 0.2, "mm", "x")));
check("an estimate must carry sd > 0", throws(() => estimated(8.4, 0, "mm", "x", "iris scale")));
check("an estimate with no sd must name why", throws(() => estimatedNoSd(8.4, "mm", "iris scale", "iris 11.7 mm", "")));
check("an estimated value with no sd carries the reason it has none", (() => {
  const m = estimatedNoSd(8.4, "mm", "iris scale", "iris 11.7 mm", "no cited sd for iris diameter");
  return m.status === "estimated_no_sd" && m.sdUnknown.length > 10 && !("sd" in m);
})());
check("not_observable holds no value and no sd", (() => {
  const m = notObservable("mm", "the margin is under the lip");
  return !("value" in m) && !("sd" in m) && m.status === "not_observable";
})());
check("rejected holds no value and no sd", (() => {
  const m = rejected("mm", "the frame failed the yaw gate");
  return !("value" in m) && !("sd" in m);
})());
check("only a measured value may gate", (() => {
  const gate = measured(8.4, 0.2, "mm", "caliper");
  return (
    canGate(gate) &&
    !canGate(estimated(8.4, 0.2, "mm", "iris", "population prior")) &&
    !canGate(estimatedNoSd(8.4, "mm", "iris", "iris 11.7 mm", "no cited sd")) &&
    !canGate(censoredLower(9.1, 0.3, "mm", "under the lip")) &&
    !canGate(notObservable("mm", "hidden")) &&
    !canGate(rejected("mm", "yaw"))
  );
})());

// ---- how a number becomes text --------------------------------------------------------------------------------------
check("a measured value prints its number, unit and 95% band", format(measured(8.42, 0.2, "mm", "caliper")) === "8.4 ± 0.4 mm");
check("digits are the caller's, not a hidden default", format(measured(78, 1, "ratio", "x"), 0) === "78 ± 2 ratio");
check("an estimated value prints the approximate mark and the word", (() => {
  const s = format(estimated(8.4, 0.2, "mm", "iris scale", "population prior"));
  return s.startsWith("≈") && /estimated/.test(s) && /8\.4/.test(s) && /mm/.test(s);
})());
check("an estimated value with no sd prints the reason, not a fake bar", (() => {
  const s = format(estimatedNoSd(8.4, "mm", "iris scale", "iris 11.7 mm", "no cited sd for iris diameter"));
  return s.startsWith("≈") && /approximate/.test(s) && /no cited sd/.test(s) && !/±/.test(s);
})());
check("a censored value prints as a lower bound", format(censoredLower(9.1, 0.3, "mm", "under the lip")) === "≥ 9.1 mm");
check("a missing value prints its reason and no number", (() => {
  const s = format(notObservable("mm", "the margin is under the lip"));
  return s.includes("the margin is under the lip") && !/\d/.test(s);
})());

// ---- the three-way decision ------------------------------------------------------------------------------------------
const near = measured(8.0, 0.2, "mm", "x");
const far = measured(11.0, 0.2, "mm", "x");
const unsure = measured(8.6, 1.4, "mm", "x");
check("a clear miss is a deviation", decide(far, 8.0, 0.5).verdict === "deviation");
check("a clear match is within", decide(near, 8.0, 0.5).verdict === "within");
check("a wide error bar against a tight tolerance is indeterminate", decide(unsure, 8.0, 0.5).verdict === "indeterminate");
check("an estimate with no sd is always indeterminate, never a pass", (() => {
  const d = decide(estimatedNoSd(8.0, "mm", "iris", "iris 11.7 mm", "no cited sd"), 8.0, 0.5);
  return d.verdict === "indeterminate" && d.p === null && d.basis === "estimated_no_sd";
})());
check("a censored value never decides, even when it is far", (() => {
  const d = decide(censoredLower(11.0, 0.2, "mm", "under the lip"), 8.0, 0.5);
  return d.verdict === "indeterminate" && d.p === null;
})());
check("the probability it reports is symmetric about the target", (() => {
  const a = decide(measured(8.6, 0.4, "mm", "x"), 8.0, 0.5).p!;
  const b = decide(measured(7.4, 0.4, "mm", "x"), 8.0, 0.5).p!;
  return Math.abs(a - b) < 1e-12;
})());
check("the cut-offs are arguments, so a calibration can replace the placeholders", (() => {
  // p = 0.744 on this case: indeterminate under the placeholders, "within" if a calibration says pLo = 0.8.
  const strict = decide(unsure, 8.0, 0.5, 0.9, 0.8);
  return strict.verdict === "within" && PLACEHOLDER_DECISION_P_HIGH > PLACEHOLDER_DECISION_P_LOW;
})());

// ---- error bars from repeats, and their propagation ------------------------------------------------------------------
check("fewer than three repeats cannot state a covariance", throws(() => covFromSamples([{ x: 0, y: 0 }, { x: 1, y: 0 }])));
check("identical repeats give exactly the floor", (() => {
  const c = covFromSamples([{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }]);
  return Math.abs(Math.sqrt(c[0]![0]!) - PLACEHOLDER_SD_FLOOR_PX) < 1e-12 && Math.abs(Math.sqrt(c[1]![1]!) - PLACEHOLDER_SD_FLOOR_PX) < 1e-12;
})());
check("spread and floor combine in quadrature", (() => {
  const c = covFromSamples([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }], 0.5); // sample sd of x = 1.0
  return Math.abs(Math.sqrt(c[0]![0]!) - Math.sqrt(1 + 0.25)) < 1e-12;
})());
check("first-order propagation matches Monte Carlo on a ratio", (() => {
  const fn = (x: number[]) => [x[0]! / x[1]!];
  const x = [7.0, 10.0];
  const cov = [
    [0.09, 0],
    [0, 0.16],
  ];
  const first = propagate(fn, x, cov);
  const sdFirst = Math.sqrt(first.cov[0]![0]!);
  // Independent check, written here so the test does not lean on the code under test for its own reference value.
  let s = 7;
  const uni = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(uni())) * Math.cos(2 * Math.PI * uni());
  const n = 40000;
  let sum = 0;
  const draws: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = (x[0]! + 0.3 * normal()) / (x[1]! + 0.4 * normal());
    draws.push(r);
    sum += r;
  }
  const mean = sum / n;
  const sdMc = Math.sqrt(draws.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (n - 1));
  console.log(`      first-order sd ${sdFirst.toFixed(4)} ratio, Monte Carlo ${sdMc.toFixed(4)} ratio (n=${n})`);
  return Math.abs(sdFirst - sdMc) / sdMc < 0.05;
})());
check("a distance between two landmarks carries their covariances", (() => {
  const c = [
    [0.25, 0],
    [0, 0.25],
  ];
  const d = distancePx({ x: 0, y: 0 }, { x: 10, y: 0 }, c, c);
  return Math.abs(d.value - 10) < 1e-12 && Math.abs(d.sd - Math.sqrt(0.5)) < 1e-9;
})());
check("a band sits k sd off the outline", (() => {
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const b = outlineBand(sq, [0.5, 0.5, 0.5, 0.5], 2);
  const out = Math.hypot(b.outer[1]!.x - sq[1]!.x, b.outer[1]!.y - sq[1]!.y);
  const inn = Math.hypot(b.inner[1]!.x - sq[1]!.x, b.inner[1]!.y - sq[1]!.y);
  return Math.abs(out - 1.0) < 1e-9 && Math.abs(inn - 1.0) < 1e-9;
})());
check("a band needs one sd per point", throws(() => outlineBand([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], [0.5])));
check("the placeholders say they are placeholders", PLACEHOLDER_SD_FLOOR_PX > 0 && PLACEHOLDER_DECISION_P_HIGH < 1 && PLACEHOLDER_DECISION_P_LOW > 0);

// ---- pixels to millimetres, and the ratio that needs no scale ----------------------------------------------------------
check("a ratio is measured without any calibration", (() => {
  const r = ratioFromPx({ value: 78, sd: 1 }, { value: 100, sd: 1.2 }, "central width/height from landmarks");
  const expect = 0.78 * Math.sqrt((1 / 78) ** 2 + (1.2 / 100) ** 2);
  return r.status === "measured" && Math.abs(r.value - 0.78) < 1e-12 && Math.abs(r.sd - expect) < 1e-12;
})());
check("a measured scale makes a measured length", (() => {
  const m = lengthMm({ value: 100, sd: 1 }, measured(0.03, 0.001, "mm_per_px", "caliper reference"), "crown height");
  return m.status === "measured" && Math.abs(m.value - 3) < 1e-12;
})());
check("a scale with no sd carries that gap into the length, with its reason", (() => {
  const scale = estimatedNoSd(0.03, "mm_per_px", "iris 11.7 mm", "iris reference", "no cited sd for iris diameter");
  const m = lengthMm({ value: 100, sd: 1 }, scale, "crown height");
  return m.status === "estimated_no_sd" && Math.abs(m.value - 3) < 1e-12 && m.sdUnknown === scale.sdUnknown && !("sd" in m);
})());
check("no usable scale gives no millimetres", (() => {
  const m = lengthMm({ value: 100, sd: 1 }, notObservable("mm_per_px", "uncalibrated"), "crown height");
  return m.status === "not_observable";
})());
check("a scale in the wrong unit is refused", (() => {
  const m = lengthMm({ value: 100, sd: 1 }, measured(3, 0.1, "mm", "not a scale"), "crown height");
  return m.status === "not_observable";
})());

// ---- iris millimetres are estimated, labelled, and never gate ---------------------------------------------------------
// MediaPipe refined mesh indices for the iris ring: 469/471 left, 474/476 right. Everything else is filler.
const mesh: { x: number; y: number }[] = Array.from({ length: 480 }, () => ({ x: 0.5, y: 0.5 }));
mesh[469] = { x: 0.40, y: 0.5 };
mesh[471] = { x: 0.42, y: 0.5 };
mesh[474] = { x: 0.60, y: 0.5 };
mesh[476] = { x: 0.62, y: 0.5 };
const iris = calibrateFromLandmarks(mesh as never, 1000, 1000);
check("an iris scale is estimated, not measured", iris.method === "iris" && iris.status === "estimated" && iris.approximate);
check("the iris sd is a named unknown, not a number", typeof iris.sdUnknown === "string" && iris.sdUnknown.length > 10);
check("an iris scale may not gate a clinical decision", iris.mayGateClinical === false);
check("iris millimetres print as approximate", /approximate/.test(formatMillimetres(lengthMeasurement(100, iris))) && /mm/.test(formatMillimetres(lengthMeasurement(100, iris))));
check("the iris scale as a Measurement carries no sd, only the reason it has none", (() => {
  const m = calibrationMeasurement(iris);
  return m !== null && m.status === "estimated_no_sd" && !("sd" in m) && typeof m.sdUnknown === "string";
})());
const caliper = manualCalibration(10, 100)!;
check("a clinician's own reference may gate", caliper.mayGateClinical === true && caliper.status === "measured");
check("a clinician's reference keeps its own representation, no Measurement is invented for it", calibrationMeasurement(caliper) === null);
check("an uncalibrated frame prints no millimetres at all", (() => {
  const none = calibrateFromLandmarks([] as never, 1000, 1000);
  const s2 = formatMillimetres(lengthMeasurement(100, none));
  return none.mmPerPixel === 0 && !/\d/.test(s2) && /unavailable/.test(s2);
})());

// ---- the two proportion targets ---------------------------------------------------------------------------------------
check("the central target is 0.78 and governs the central only", CENTRAL_W_OVER_H_TARGET.value === 0.78 && CENTRAL_W_OVER_H_TARGET.appliesTo.length === 1 && CENTRAL_W_OVER_H_TARGET.appliesTo[0] === "central");
check("the central target names its source", CENTRAL_W_OVER_H_TARGET.source.length > 20);
check("the central target says it is not checked for Egyptian patients", CENTRAL_W_OVER_H_TARGET.checkedForEgyptianPatients === false && /Egyptian/.test(CENTRAL_W_OVER_H_TARGET.note));
check("the side value is 0.73 and does not govern the central", SIDE_W_OVER_H_TARGET.value === 0.73 && !SIDE_W_OVER_H_TARGET.appliesTo.includes("central"));
check("both drawing constants read the target, so there is one number to edit", W_OVER_H === CENTRAL_W_OVER_H_TARGET.value && DECLARED_W_OVER_H === CENTRAL_W_OVER_H_TARGET.value);

// ---- the resolution refusal gate (extras.py section D, the one part of that file we took) -------------------------------
check("their own self-test identity: 0.5 mm at a 1 px sd needs 1.96*sqrt(2)/0.5 px/mm", Math.abs(requiredPxPerMm(0.5, 1.0) - (PLACEHOLDER_COVERAGE_K * Math.SQRT2) / 0.5) < 1e-12);
check("the tolerance round-trips through the requirement", Math.abs(achievableToleranceMm(requiredPxPerMm(0.5, 1.0), 1.0) - 0.5) < 1e-12);
check("a budget that clears the requirement passes", checkResolution({ pxPerMm: 10, sdPx: 1, tolMm: 0.5 }).ok);
check("a budget that cannot support the claim refuses, and names the numbers", (() => {
  const v = checkResolution({ pxPerMm: 3, sdPx: 1, tolMm: 0.5 });
  return !v.ok && Math.abs(v.requiredPxPerMm - 5.544) < 1e-3 && Math.abs(v.achievableTolMm - 0.924) < 1e-3 && /px\/mm/.test(v.reason!) && /0\.92 mm/.test(v.reason!);
})());
check("halving the tolerance doubles the pixels per millimetre", Math.abs(requiredPxPerMm(0.25, 1) - 2 * requiredPxPerMm(0.5, 1)) < 1e-12);
check("a noisier landmark needs proportionally more pixels per millimetre", Math.abs(requiredPxPerMm(0.5, 2) - 2 * requiredPxPerMm(0.5, 1)) < 1e-12);
check("a budget with no pixel density, no tolerance or a negative sd throws", throws(() => checkResolution({ pxPerMm: 0, sdPx: 1, tolMm: 0.5 })) && throws(() => checkResolution({ pxPerMm: 10, sdPx: 1, tolMm: 0 })) && throws(() => checkResolution({ pxPerMm: 10, sdPx: -1, tolMm: 0.5 })));
check("the refusal arrives as a Measurement with no number, before anything is formatted", (() => {
  const m = lengthMeasurement(100, iris, { sdPx: 1, tolMm: 0.5 });
  const s2 = formatMillimetres(m);
  return m.status === "not_observable" && !("value" in m) && s2.startsWith("\u2014") && /not observable/.test(s2) && /px\/mm/.test(s2);
})());
check("the gate only refuses, it never promotes: a frame that clears it gives the same estimate", (() => {
  const bare = lengthMeasurement(100, iris);
  const cleared = lengthMeasurement(100, iris, { sdPx: 0.1, tolMm: 2 });
  return bare.status === "estimated_no_sd" && cleared.status === "estimated_no_sd" && cleared.value === bare.value && cleared.sdUnknown === bare.sdUnknown;
})());

check("a tolerance the pixels can back and the scale cannot is refused", (() => {
  // the ruler frame: 21.3 +/- 1.1 px/mm, so the scale's own relative sd is 1.1/21.3
  const v = checkResolution({ pxPerMm: 100, sdPx: 1, tolMm: 0.5, scaleRelSd: 1.1 / 21.3, lengthMm: 8 });
  return !v.ok && v.dominant === "scale" && /scale/.test(v.reason!) && /per cent/.test(v.reason!);
})());
check("the scale term grows with the length, the pixel term does not", (() => {
  const short = toleranceBreakdown({ pxPerMm: 100, sdPx: 1, tolMm: 0.5, scaleRelSd: 1.1 / 21.3, lengthMm: 4 });
  const long = toleranceBreakdown({ pxPerMm: 100, sdPx: 1, tolMm: 0.5, scaleRelSd: 1.1 / 21.3, lengthMm: 8 });
  return Math.abs(short.pixelMm - long.pixelMm) < 1e-12 && Math.abs(long.scaleMm - 2 * short.scaleMm) < 1e-12;
})());
check("the breakdown splits the two terms and combines them in quadrature", (() => {
  const b = toleranceBreakdown({ pxPerMm: 21.3, sdPx: 2.7, tolMm: 0.5, scaleRelSd: 1.1 / 21.3, lengthMm: 8 });
  return Math.abs(b.pixelMm - (1.96 * Math.SQRT2 * 2.7) / 21.3) < 1e-9
    && Math.abs(b.scaleMm - 1.96 * 8 * (1.1 / 21.3)) < 1e-9
    && Math.abs(b.totalMm - Math.hypot(b.pixelMm, b.scaleMm)) < 1e-12
    && b.scaleMm > b.pixelMm;
})());
check("a tolerance the scale can back passes even with a poor pixel budget", checkResolution({ pxPerMm: 21.3, sdPx: 2.7, tolMm: 1.5, scaleRelSd: 1.1 / 21.3, lengthMm: 8 }).ok);
check("a scale sd without the length it applies to throws", throws(() => toleranceBreakdown({ pxPerMm: 100, sdPx: 1, tolMm: 0.5, scaleRelSd: 0.05 })));
check("a scale sd of zero leaves the pixel term alone", (() => {
  const withZero = checkResolution({ pxPerMm: 10, sdPx: 1, tolMm: 0.5, scaleRelSd: 0, lengthMm: 8 });
  const without = checkResolution({ pxPerMm: 10, sdPx: 1, tolMm: 0.5 });
  return withZero.ok === without.ok && Math.abs(withZero.achievableTolMm - without.achievableTolMm) < 1e-12;
})());
check("lengthMeasurement passes the length it computed to the gate, so the scale term is evaluated", (() => {
  const m = lengthMeasurement(100, iris, { sdPx: 1, tolMm: 0.5, scaleRelSd: 0.05 });
  return m.status === "not_observable" && /scale/.test(m.reason) && /per cent/.test(m.reason);
})());

// ---- the revert proofs: what must NOT compile ------------------------------------------------------------------------
const dir = join(process.cwd(), "script", ".tmp-measurement-guard");
mkdirSync(dir, { recursive: true });
const tsc = join(process.cwd(), "node_modules", ".bin", "tsc");
const compile = (file: string) => {
  try {
    execFileSync(tsc, ["--noEmit", "--strict", "--skipLibCheck", "--target", "es2022", "--module", "esnext", "--moduleResolution", "bundler", file], {
      stdio: "pipe",
      encoding: "utf8",
    });
    return { ok: true, out: "" };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    return { ok: false, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
};
try {
  const bad = join(dir, "raw-number.ts");
  writeFileSync(
    bad,
    'import { format } from "../../client/src/lib/measurement";\nexport const s = format(8.4);\n',
  );
  const badRun = compile(bad);
  check("a raw number into the display path does not compile", !badRun.ok);
  check("and the compiler says why: the argument is not a Measurement", /Measurement/.test(badRun.out) && /number/.test(badRun.out));

  const noValue = join(dir, "no-value.ts");
  writeFileSync(
    noValue,
    'import { notObservable, type Measurement } from "../../client/src/lib/measurement";\n' +
      'export const v = notObservable("mm", "hidden").value;\n' +
      'const literal: Measurement = { status: "measured", value: 5, sd: 0.2, unit: "mm", source: "x" };\n' +
      'export const l = literal;\n',
  );
  const noValueRun = compile(noValue);
  check("a state with no value cannot be read for one, and a hand-built Measurement does not compile", !noValueRun.ok);
  check("and the compiler names both refusals", /value/.test(noValueRun.out) && /brand/.test(noValueRun.out));

  const good = join(dir, "with-measurement.ts");
  writeFileSync(
    good,
    'import { format, measured } from "../../client/src/lib/measurement";\nexport const s = format(measured(8.4, 0.2, "mm", "caliper"));\n',
  );
  check("a Measurement does compile", compile(good).ok);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (f) {
  console.log(`measurement: ${f} FAILED`);
  process.exit(1);
}
console.log("measurement: all checks passed");

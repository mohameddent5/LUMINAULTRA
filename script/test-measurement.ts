/**
 * The measurement type, its error bars, and the two decisions the user took on proportions and on iris millimetres.
 *
 * The last block is the one that matters most: it runs tsc on a fixture that passes a raw number to the display path and
 * REQUIRES the compiler to refuse it. If someone widens the display signature, or drops the brand, this suite goes red
 * instead of the guarantee quietly disappearing.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  censoredLower,
  decide,
  estimated,
  formatMeasurement,
  interval,
  measured,
  notObservable,
  probExceeds,
  rejected,
} from "../client/src/lib/measurement";
import {
  PLACEHOLDER_DECISION_TOL_PX,
  PLACEHOLDER_SD_FLOOR_PX,
  bandPolyline,
  monteCarlo,
  propagate,
  sdFromRepeats,
} from "../client/src/lib/uncertainty";
import { calibrateFromLandmarks, calibrationMeasurement, formatMillimetres, lengthMeasurement, manualCalibration } from "../client/src/lib/clinicalScale";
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
check("a measured value needs an sd", throws(() => measured(8.4, null as unknown as number, "mm", "x")));
check("a negative sd is refused", throws(() => measured(8.4, -0.1, "mm", "x")));
check("NaN is refused", throws(() => measured(Number.NaN, 0.2, "mm", "x")));
check("an estimated value must name why its sd is unknown", throws(() => estimated(8.4, "mm", "iris scale", "")));
check("not_observable holds no value and no sd", (() => {
  const m = notObservable("mm", "the margin is under the lip");
  return m.value === null && m.sd === null && m.status === "not_observable";
})());
check("rejected holds no value and no sd", (() => {
  const m = rejected("mm", "the frame failed the yaw gate");
  return m.value === null && m.sd === null;
})());

// ---- how a number becomes text --------------------------------------------------------------------------------------
check("a measured value prints its number and unit", formatMeasurement(measured(8.42, 0.2, "mm", "caliper")) === "8.4 mm");
check("a percent has no space before it", formatMeasurement(measured(78, 1, "%", "x"), { decimals: 0 }) === "78%");
check("an estimated value prints the approximate mark and the word", (() => {
  const s = formatMeasurement(estimated(8.4, "mm", "iris scale", "no cited sd"));
  return s.startsWith("~ ") && /approximate/.test(s) && /8\.4 mm/.test(s);
})());
check("a censored value prints as a lower bound", formatMeasurement(censoredLower(9.1, 0.3, "mm", "under the lip")) === ">= 9.1 mm");
check("a missing value prints its reason and no number", (() => {
  const s = formatMeasurement(notObservable("mm", "the margin is under the lip"));
  return s === "the margin is under the lip" && !/\d/.test(s);
})());

// ---- the three-way decision ------------------------------------------------------------------------------------------
const near = measured(8.0, 0.2, "mm", "x");
const far = measured(11.0, 0.2, "mm", "x");
const unsure = measured(8.6, 1.4, "mm", "x");
check("a clear miss is a deviation", decide(far, 8.0, 0.5) === "deviation");
check("a clear match is within", decide(near, 8.0, 0.5) === "within");
check("a wide error bar against a tight tolerance is indeterminate", decide(unsure, 8.0, 0.5) === "indeterminate");
check("no sd is always indeterminate, never a pass", decide(estimated(8.0, "mm", "iris", "no cited sd"), 8.0, 0.5) === "indeterminate");
check("probExceeds is symmetric about the target", (() => {
  const a = probExceeds(measured(8.6, 0.4, "mm", "x"), 8.0, 0.5)!;
  const b = probExceeds(measured(7.4, 0.4, "mm", "x"), 8.0, 0.5)!;
  return Math.abs(a - b) < 1e-12;
})());
check("an interval exists only where an sd does", (() => {
  const withSd = interval(measured(8.0, 0.5, "mm", "x"));
  const without = interval(estimated(8.0, "mm", "iris", "no cited sd"));
  return withSd !== null && Math.abs(withSd[1] - withSd[0] - 1.96) < 1e-9 && without === null;
})());

// ---- error bars from repeats, and their propagation ------------------------------------------------------------------
check("fewer than three repeats cannot state an sd", throws(() => sdFromRepeats([8.0, 8.2])));
check("three identical repeats give exactly the floor", Math.abs(sdFromRepeats([8, 8, 8]) - PLACEHOLDER_SD_FLOOR_PX) < 1e-12);
check("spread and floor combine in quadrature", (() => {
  const s = sdFromRepeats([7.0, 8.0, 9.0], 0.5); // sample sd = 1.0
  return Math.abs(s - Math.sqrt(1 + 0.25)) < 1e-12;
})());
check("first-order propagation matches Monte Carlo on a ratio", (() => {
  const f = (x: readonly number[]) => [x[0] / x[1]];
  const x = [7.0, 10.0];
  const cov = [
    [0.09, 0],
    [0, 0.16],
  ];
  const first = propagate(f, x, cov);
  const mc = monteCarlo(f, x, cov, 20000, 7);
  const sdFirst = Math.sqrt(first.cov[0][0]);
  const sdMc = Math.sqrt(mc.cov[0][0]);
  console.log(`      first-order sd ${sdFirst.toFixed(4)} mm, Monte Carlo ${sdMc.toFixed(4)} mm`);
  return Math.abs(sdFirst - sdMc) / sdMc < 0.05;
})());
check("no sd draws no band", bandPolyline([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], null) === null);
check("a band sits k sd off the outline", (() => {
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const b = bandPolyline(sq, 0.5, 2)!;
  const d = Math.hypot(b.outer[1].x - sq[1].x, b.outer[1].y - sq[1].y);
  return Math.abs(d - 1.0) < 1e-9;
})());
check("the placeholders say they are placeholders", PLACEHOLDER_SD_FLOOR_PX > 0 && PLACEHOLDER_DECISION_TOL_PX > 0);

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
check("the iris scale as a Measurement carries no sd", (() => {
  const m = calibrationMeasurement(iris);
  return m !== null && m.sd === null && m.status === "estimated";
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

// ---- the revert proof: a raw number must not compile into a display path -----------------------------------------------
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
    'import { formatMeasurement } from "../../client/src/lib/measurement";\nexport const s = formatMeasurement(8.4);\n',
  );
  const badRun = compile(bad);
  check("a raw number into the display path does not compile", !badRun.ok);
  check("and the compiler says why: the argument is not a Measurement", /Measurement/.test(badRun.out) && /number/.test(badRun.out));

  const good = join(dir, "with-measurement.ts");
  writeFileSync(
    good,
    'import { formatMeasurement, measured } from "../../client/src/lib/measurement";\nexport const s = formatMeasurement(measured(8.4, 0.2, "mm", "caliper"));\n',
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

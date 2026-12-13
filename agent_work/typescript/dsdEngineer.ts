// dsdEngineer.ts -- the engineer that checks the engineer.  Run: npx tsx dsdEngineer.ts   (exit 1 on any problem)
//  1. strict type-check (catches wrong argument counts, missing exports)
//  2. every module's self-test
//  3. MUTATION TEST: plant known bugs (inverted formulas, flipped comparisons, disabled rules) one at a time.
//     If the tests still pass, the tests have a hole. This is the check that would have caught trueRatio.
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MODULES = ["dsdRobust", "dsdConsistency", "dsdPipeline", "dsdGuard", "dsdVerify", "dsdRuler"];
interface Mut { name: string; file: string; from: string; to: string; }
export const MUTANTS: Mut[] = [
  { name: "trueRatio inverted", file: "dsdConsistency", from: "apparent * v; // all", to: "apparent / v; // all" },
  { name: "caliper v inverted", file: "dsdConsistency", from: "(lPx / lMm) / (wPx / wMm)", to: "(wPx / wMm) / (lPx / lMm)" },
  { name: "breakeven inverted", file: "dsdConsistency", from: "Math.acos(band[1] / apparentRatio)", to: "Math.acos(apparentRatio / band[1])" },
  { name: "pair test flipped", file: "dsdConsistency", from: "d <= tolLog ?", to: "d >= tolLog ?" },
  { name: "provisional target may drive", file: "dsdConsistency", from: "mayDriveDecisions: n >= minN", to: "mayDriveDecisions: true" },
  { name: "pitch bound inverted", file: "dsdRobust", from: "const lo = r * Math.cos(rad(b.maxPitchDeg));", to: "const lo = r / Math.cos(rad(b.maxPitchDeg));" },
  { name: "yaw ignored", file: "dsdRobust", from: "const hi = r / Math.cos(rad(b.maxYawDeg));", to: "const hi = r;" },
  { name: "roll allowance removed", file: "dsdRobust", from: "interEdgeDistPx * Math.sin(rad(maxRollDeg))", to: "0" },
  { name: "central difference always a finding", file: "dsdRobust", from: "differs: Math.abs(r - 1) > 2 * sd", to: "differs: true" },
  { name: "level offset significant when 0", file: "dsdRobust", from: "significant: beyondRoll > 2 * sd", to: "significant: beyondRoll >= 0" },
  { name: "tier forced to 2", file: "dsdPipeline", from: "out.tier = f.v === undefined ? 0 :", to: "out.tier = 2; void (f.v === undefined ? 0 :" },
  { name: "actionable without your band", file: "dsdPipeline", from: "actionable: f.bandIsFromYourCases && !held", to: "actionable: !held" },
  { name: "margin gate reversed", file: "dsdPipeline", from: "t.diag.marginCoverage < g.minMarginCoverage", to: "t.diag.marginCoverage > g.minMarginCoverage" },
  { name: "margin-disagreement gate off", file: "dsdPipeline", from: "t.diag.marginDisagree > g.maxMarginDisagree", to: "false" },
  { name: "level offset not passed width", file: "dsdPipeline", from: "Math.abs(L.widthPx + R.widthPx) / 2)", to: "0)" },
  { name: "crown length from mid column", file: "dsdGuard", from: "const top = Math.min(...(kept.length ? kept : [sorted[0]]))", to: "const top = marginYs[marginYs.length >> 1]" },
  { name: "disagreement never refused", file: "dsdGuard", from: "if (disagree > maxDisagree)", to: "if (disagree > 9)" },
  { name: "rule C3 (no action untiered) off", file: "dsdGuard", from: "a.actionable && out.tier !== 2", to: "false" },
  { name: "rule C6 (impossible tooth) off", file: "dsdGuard", from: "x < 0.4 || x > 1.5", to: "false" },
  { name: "mirror check maps teeth to themselves", file: "dsdVerify", from: 's === "1" ? 2 : 1', to: 's === "1" ? 1 : 2' },
  { name: "metamorphic check can never fail", file: "dsdVerify", from: "pass: n > 0 && worst.dev <= tol", to: "pass: true" },
  { name: "unstable refusals ignored", file: "dsdVerify", from: "failed.length === 0 && unstable.size === 0", to: "failed.length === 0" },
  { name: "hand comparison bias never flagged", file: "dsdVerify", from: "n >= 3 && Math.abs(bias) > 2 * se", to: "false" },
  { name: "release never withholds", file: "dsdGuard", from: "if (violations.length) return", to: "if (false) return" },
  { name: "rule C5 accepts a bare ratio", file: "dsdGuard", from: "if (!hasRange) add(", to: "if (false) add(" },
  { name: "band verdict uses the point, not the bar", file: "dsdPipeline", from: 'lo >= band[0] && hi <= band[1] ? "INSIDE"', to: 'rr.ratio >= band[0] && rr.ratio <= band[1] ? "INSIDE"' },
  { name: "straddling tooth may be actionable", file: "dsdPipeline", from: '&& (bandVerdict === "OUTSIDE_WIDE" || bandVerdict === "OUTSIDE_NARROW")', to: "&& true" },
  { name: "v uncertainty not required", file: "dsdPipeline", from: "if (f.vSd === undefined) {", to: "if (false) {" },
  { name: "spread diagnosed on every tooth", file: "dsdPipeline", from: "diagnoseSpread(usable.map(", to: "diagnoseSpread(f.teeth.map(" },
  { name: "caliper mm error dropped from v", file: "dsdConsistency", from: "pxSd / lPx, pxSd / wPx, mmSd / lMm, mmSd / wMm", to: "pxSd / lPx, pxSd / wPx" },
  { name: "occlusal ill-conditioning only warns", file: "dsdRuler", from: "if (ratio > 0.9) {", to: "if (false) {" },
  { name: "ruler width bar drops the scale error", file: "dsdRuler", from: "Math.hypot(p, c.xRel, 2 / wPx)", to: "Math.hypot(p, 2 / wPx)" },
];

const here = import.meta.dirname ?? process.cwd();
const tsxCmd = (dir: string) => existsSync(join(dir, "node_modules/.bin/tsx")) ? [join(dir, "node_modules/.bin/tsx")] : ["npx", "-y", "tsx"];
function runTests(dir: string) {
  writeFileSync(join(dir, "_all.ts"), MODULES.map(m => `import { selfTest as t_${m} } from "./${m}";`).join("\n") + "\n" +
    MODULES.map(m => `t_${m}();`).join("\n") + "\nconsole.log('ok');");
  const c = tsxCmd(here); const r = spawnSync(c[0], [...c.slice(1), join(dir, "_all.ts")], { cwd: dir, encoding: "utf8" });
  return { pass: r.status === 0 && r.stdout.includes("ok"), msg: (r.stderr.match(/Error: (.*)/)?.[1] ?? "").slice(0, 120) };
}

function main() {
  let bad = 0;
  const tsc = join(here, "node_modules/.bin/tsc");
  if (existsSync(tsc)) {
    const r = spawnSync(tsc, ["--noEmit", "--strict", "--target", "es2022", "--module", "esnext", "--moduleResolution", "bundler", "--types", "node", ...MODULES.map(m => m + ".ts")], { cwd: here, encoding: "utf8" });
    console.log(r.status === 0 ? "typecheck  OK" : "typecheck  FAIL\n" + r.stdout); if (r.status) bad++;
  } else console.log("typecheck  SKIPPED (npm i -D typescript @types/node tsx)");
  const base = runTests(here); console.log("self-tests", base.pass ? "OK" : "FAIL " + base.msg); if (!base.pass) return process.exit(1);
  let survived = 0;
  for (const m of MUTANTS) {
    const dir = mkdtempSync(join(tmpdir(), "mut-")); for (const f of readdirSync(here)) if (f.endsWith(".ts") && f.startsWith("dsd")) cpSync(join(here, f), join(dir, f));
    if (existsSync(join(here, "node_modules"))) symlinkSync(join(here, "node_modules"), join(dir, "node_modules"));
    const p = join(dir, m.file + ".ts"), src = readFileSync(p, "utf8");
    if (!src.includes(m.from)) { console.log(`mutant     STALE   ${m.name} (pattern not found: update the mutant list)`); bad++; continue; }
    writeFileSync(p, src.replace(m.from, m.to));
    const r = runTests(dir);
    console.log(`mutant     ${r.pass ? "SURVIVED" : "killed  "} ${m.name}${r.pass ? "   <-- tests have a hole" : ""}`); if (r.pass) survived++;
  }
  console.log(`\n${MUTANTS.length - survived}/${MUTANTS.length} planted bugs caught`); process.exit(bad || survived ? 1 : 0);
}
if (process.argv[1] ? /dsdEngineer(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false) main();

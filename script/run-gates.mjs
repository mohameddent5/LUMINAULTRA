#!/usr/bin/env node
/**
 * Run every gate, aggregate the results, and keep going past a failure.
 *
 * A chain written as `a && b && c` stops at the first red suite, so every gate behind it is unrun and unmentioned:
 * on 12-08 the chain stopped at step 47 of 86 and the four suites wired that night never executed in a full pass.
 * This runner runs every suite in package.json's "gates" list, in order, records each result, and reports all of them.
 *
 * - A suite that exits non-zero is FAIL and its own last lines, with its own numbers, go in the summary.
 * - A suite that exits 0 having printed nothing is SILENT and is not green: a pass nobody can read is a skip.
 * - Every suite's full output is written to /tmp/gates/NN-<suite>.log and the path is printed beside its result.
 * - The process exits non-zero if anything failed or was silent.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const root = new URL("..", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const gates = pkg.scripts?.gates ?? pkg.gates;
if (!Array.isArray(gates) || gates.length === 0) {
  console.error("run-gates: package.json has no \"gates\" list, so there is nothing to run");
  process.exit(2);
}

// tsc prints nothing when it passes, and prints diagnostics and exits non-zero when it does not, so its silence is
// the pass rather than a skip. Every other suite has to print something before it counts as green.
const SILENT_OK = new Set(["typecheck"]);

const OUT = "/tmp/gates";
mkdirSync(OUT, { recursive: true });
const results = [];
const started = Date.now();

for (const [i, name] of gates.entries()) {
  const t = Date.now();
  const r = spawnSync("npm", ["run", "-s", name], { encoding: "utf8", maxBuffer: 1 << 28, cwd: root.pathname });
  const ms = Date.now() - t;
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const log = `${OUT}/${String(i + 1).padStart(2, "0")}-${name.replace(/:/g, "-")}.log`;
  writeFileSync(log, out);
  const rc = r.status === null ? 1 : r.status;
  const silent = rc === 0 && out.trim() === "" && !SILENT_OK.has(name);
  results.push({ name, rc, silent, ms, out, log });
  console.log(`${rc !== 0 ? "FAIL" : silent ? "SILENT" : "ok  "} ${name} (${(ms / 1000).toFixed(1)}s)`);
}

const bad = results.filter((r) => r.rc !== 0);
const silent = results.filter((r) => r.silent && !SILENT_OK.has(r.name));

console.log("");
console.log(`run-gates: ${results.length} suites, ${results.length - bad.length - silent.length} passed, ${bad.length} failed, ${silent.length} silent, ${((Date.now() - started) / 1000).toFixed(0)}s`);

const tail = (r, n = 8) => r.out.split("\n").filter((l) => l.trim() !== "").slice(-n);

for (const r of bad) {
  console.log("");
  console.log(`FAILED ${r.name} (exit ${r.rc}) - last ${Math.min(8, tail(r).length)} lines of its own output:`);
  for (const l of tail(r)) console.log(`  ${l}`);
  console.log(`  full output: ${r.log}`);
}

for (const r of silent) {
  console.log("");
  console.log(`SILENT ${r.name} (exit 0, printed nothing) - counted as not green; full output: ${r.log}`);
}

if (bad.length || silent.length) {
  console.log("");
  console.log(`run-gates: NOT GREEN - ${bad.length} failed (${bad.map((r) => r.name).join(", ") || "none"}), ${silent.length} silent (${silent.map((r) => r.name).join(", ") || "none"})`);
  process.exit(1);
}
console.log("run-gates: every suite in the list ran and passed");

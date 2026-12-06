// Agreement statistics for repeated measurements.
// Input CSV: subject,condition,metric,value   (one row per subject x condition x metric)
// Usage: node script/agreement-stats.mjs captures.csv   |   node script/agreement-stats.mjs --selftest
// Output per metric: n subjects, k conditions, ICC(2,1), within-subject CV%, and Bland-Altman bias and 95% limits for each condition against the first.
import { readFileSync } from "node:fs";
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
export function icc21(M) { // M: n subjects x k raters (two-way random, absolute agreement, single)
  const n = M.length, k = M[0].length, g = mean(M.flat());
  const rm = M.map(mean), cm = Array.from({ length: k }, (_, j) => mean(M.map((r) => r[j])));
  const SSR = k * rm.reduce((s, x) => s + (x - g) ** 2, 0), SSC = n * cm.reduce((s, x) => s + (x - g) ** 2, 0);
  const SST = M.flat().reduce((s, x) => s + (x - g) ** 2, 0), SSE = SST - SSR - SSC;
  const MSR = SSR / (n - 1), MSC = SSC / (k - 1), MSE = SSE / ((n - 1) * (k - 1));
  return (MSR - MSE) / (MSR + (k - 1) * MSE + (k * (MSC - MSE)) / n);
}
export function blandAltman(a, b) { const d = a.map((x, i) => x - b[i]), m = mean(d), s = sd(d); return { bias: m, lo: m - 1.96 * s, hi: m + 1.96 * s }; }
export function cvPct(M) { const c = M.map((r) => (mean(r) ? (sd(r) / Math.abs(mean(r))) * 100 : NaN)).filter(Number.isFinite); return c.length ? mean(c) : NaN; }
export function analyse(rows) {
  const out = {};
  for (const metric of [...new Set(rows.map((r) => r.metric))]) {
    const R = rows.filter((r) => r.metric === metric), subj = [...new Set(R.map((r) => r.subject))], cond = [...new Set(R.map((r) => r.condition))];
    const M = subj.map((s) => cond.map((c) => { const x = R.find((r) => r.subject === s && r.condition === c); return x ? x.value : NaN; })).filter((r) => r.every(Number.isFinite));
    if (M.length < 3 || cond.length < 2) { out[metric] = { note: "need >= 3 subjects with all conditions and >= 2 conditions", n: M.length }; continue; }
    out[metric] = { n: M.length, k: cond.length, icc21: +icc21(M).toFixed(3), cvPct: +cvPct(M).toFixed(1), blandAltmanVsFirst: Object.fromEntries(cond.slice(1).map((c, j) => [c, Object.fromEntries(Object.entries(blandAltman(M.map((r) => r[j + 1]), M.map((r) => r[0]))).map(([k, v]) => [k, +v.toFixed(3)]))])) };
  }
  return out;
}
const runDirectly = (process.argv[1] || "").endsWith("agreement-stats.mjs");
if (!runDirectly) {
  // imported as a library (script/agreement-run.mjs): export only, do not read a file
} else if (process.argv[2] === "--selftest") {
  const rows = []; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let s = 0; s < 20; s++) for (const [c, off] of [["phoneA", 0], ["phoneB", 0.5], ["phoneC", -0.3]]) rows.push({ subject: "s" + s, condition: c, metric: "cant", value: s * 0.5 + off + rnd() * 0.2 });
  const r = analyse(rows).cant; const ok = r.icc21 > 0.9 && Math.abs(r.blandAltmanVsFirst.phoneB.bias - 0.5) < 0.15;
  const M = [[1, 5], [2, 1], [3, 4], [4, 2], [5, 3]]; const bad = icc21(M) < 0.5;
  console.log(ok && bad ? "agreement-stats selftest passed" : "SELFTEST FAILED", JSON.stringify(r)); process.exit(ok && bad ? 0 : 1);
} else if (process.argv[2]) {
  const [h, ...ls] = readFileSync(process.argv[2], "utf8").trim().split("\n"); const cols = h.split(",");
  console.log(JSON.stringify(analyse(ls.map((l) => { const v = l.split(","); const o = Object.fromEntries(cols.map((c, i) => [c, v[i]])); o.value = parseFloat(o.value); return o; })), null, 1));
}

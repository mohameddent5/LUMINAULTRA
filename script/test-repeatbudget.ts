/** Repeatability budget tests. Run with `npm run test:budget`. Pins the verdict logic and the stored aggregates. */
import { REPEAT_BUDGET, spreadVerdict, rangeOf, budgetLines } from "../client/src/lib/repeatBudget";
import { summarizeStability, runStability } from "../client/src/lib/stability";
let f = 0;
const check = (n: string, ok: boolean) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) f++; };
check("rangeOf needs 2 values", rangeOf([1]) === null && rangeOf([null, null]) === null && rangeOf([1, 3.5, null]) === 2.5);
check("cant 1.4 deg range is repeatable", spreadVerdict("cant", 1.4).ok);
check("cant 3.0 deg range is still within target", spreadVerdict("cant", 3).ok);
check("cant 3.1 deg range is not repeatable, says check by eye", !spreadVerdict("cant", 3.1).ok && /Check by eye/.test(spreadVerdict("cant", 3.1).text));
check("count 0 range repeatable, 1 not", spreadVerdict("count", 0).ok && !spreadVerdict("count", 1).ok);
check("null range gives not-enough-reads, not ok", !spreadVerdict("cant", null).ok && /not enough/.test(spreadVerdict("cant", null).text));
check("every verdict says agreement or check, never accuracy claim", !/accurate|accuracy of|perfect/i.test(spreadVerdict("cant", 0.5).text.replace("not accuracy", "")));
check("metrics with under 5 dev photos state no budget", budgetLines().filter((l) => /no budget/.test(l)).length === 2 && REPEAT_BUDGET.filter((b) => b.n < 5).length === 2);
check("aggregates are consistent (within <= n)", REPEAT_BUDGET.every((b) => b.withinTarget <= b.n));
(async () => {
  const cv: any = { width: 10, height: 10 };
  (globalThis as any).document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(400) }), putImageData() {}, filter: "" }), width: 0, height: 0 }) };
  const seq = [1, 2, 6, 1.5]; let i = 0;
  const r = await runStability(cv, 6, async () => ({ n: 6, cant: seq[i++] }), undefined, 1);
  check("runStability collects cants incl. the original", !!r.cants && r.cants.length === 5 && r.cants[0] === 1 && rangeOf(r.cants) === 5);
  const r2 = await runStability(cv, 6, async () => 6);
  check("plain numeric readers still work, no cants", r2.cants === undefined && r2.stable);
  check("summarizeStability unchanged", summarizeStability([6, 6, 6, 6, 6]).stable);
  if (f) { console.log(`budget: ${f} FAILED`); process.exit(1); } else console.log("budget: all checks passed");
})();

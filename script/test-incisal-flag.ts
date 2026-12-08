// The flag turns the acceptance check's verdicts into the one sentence a dentist reads. It measures nothing, so these
// checks are about the sentence: the right teeth named, the two failures kept apart, no row numbers on the drawing.
import { incisalFlag, incisalFrameFlag, parseCheckOutput, type IncisalRow } from "../client/src/lib/incisalFlag";
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n + (extra ? " :: " + extra : "")); } };
const rows = (v: Record<number, IncisalRow["verdict"]>): IncisalRow[] => Object.entries(v).map(([fdi, verdict]) => ({ fdi: Number(fdi), verdict }));

// clinical-sample as the check prints it: 12 +0, 11 +1, 21 +1, 14 +1 pass; 13 -34 and 23 -16 stop short; 22 has no line.
const sample = incisalFlag(rows({ 13: "short", 12: "pass", 11: "pass", 21: "pass", 22: "no-line", 23: "short", 14: "pass" }));
ok("clinical-sample: the two short teeth are named, in order", JSON.stringify(sample.short) === "[13,23]", JSON.stringify(sample.short));
ok("clinical-sample: 22 is kept apart as unmeasured, not as short", JSON.stringify(sample.unmeasured) === "[22]" && !sample.short.includes(22));
ok("clinical-sample: the sentence names the teeth and the fix",
  !!sample.text && sample.text.includes("13 and 23") && sample.text.includes("stops short of the incisal edge") && sample.text.includes("Redraw those tips."), sample.text ?? "");
ok("clinical-sample: the no-line failure reads as its own reason, not as a short outline",
  !!sample.text && /22: no incisal edge was found in its own columns, so this outline could not be checked/.test(sample.text) && !/22: the outline/.test(sample.text), sample.text ?? "");
ok("no row numbers reach the drawing", !!sample.text && !/\b(34|16|33|49)\b/.test(sample.text), sample.text ?? "");

const one = incisalFlag(rows({ 13: "short", 12: "pass" }));
ok("one tooth reads singular", !!one.text && one.text.includes("Redraw that tip.") && !one.text.includes("tips"), one.text ?? "");

const over = incisalFlag(rows({ 14: "over" }));
ok("an overshoot is its own sentence and its own list", over.over[0] === 14 && !!over.text && over.text.includes("runs past the incisal edge") && over.text.includes("Redraw that edge."), over.text ?? "");

const clean = incisalFlag(rows({ 11: "pass", 21: "pass" }));
ok("an all-pass frame says nothing at all", clean.text === null && clean.short.length === 0 && clean.over.length === 0 && clean.unmeasured.length === 0);

const three = incisalFlag(rows({ 13: "short", 23: "short", 22: "short" }));
ok("three teeth list in ascending order with a comma and an and", !!three.text && three.text.includes("13, 22 and 23") && three.text.includes("Redraw those tips."), three.text ?? "");

const empty = incisalFlag([]);
ok("no teeth drawn means no flag", empty.text === null);

// frame-level: the check could not measure any tooth. What could not be done, why in terms a dentist can see, what would
// make it checkable. No threshold, no colour value, no row count.
const colour = incisalFrameFlag("colour");
ok("a colour refusal says what could not be done and what would make it checkable",
  colour.includes("could not be checked") && colour.includes("too close in colour") && colour.includes("can be checked"), colour);
ok("a colour refusal carries no colour value and no row number", !/rgb|\d/.test(colour), colour);
const small = incisalFrameFlag("small");
ok("a size refusal says the teeth are too small and what to do", small.includes("too small") && small.includes("closer to the teeth"), small);
ok("a size refusal carries no number", !/\d/.test(small), small);
const unknown = incisalFrameFlag("unknown");
ok("an unexplained refusal still says what would make it checkable", unknown.includes("could not be checked") && unknown.includes("can be checked"), unknown);

// the bridge: the check's printed table in, the flag's input out. These lines are the check's own output on
// clinical-sample at a17eb0b, copied verbatim from the run.
const printed = `     13       384-390             356       -34         20      rgb(232, 175, 129)       0.00           0.76  FAIL
     12       385-391             391        +0         51      rgb(208, 143, 105)       0.00           0.81  pass
     11       417-420             421        +1         80       rgb(206, 137, 93)       0.00           0.89  pass
     21       405-408             409        +1         82       rgb(190, 120, 83)       0.00           0.87  pass
     22       no line             409  n/a        n/a       rgb(223, 124, 94)       0.56           0.84  FAIL
     23       323-329             313       -16         24      rgb(219, 165, 129)       0.00           0.54  FAIL
     14       347-353             354        +1        104        rgb(124, 63, 41)       0.00           0.70  pass`;
const parsed = parseCheckOutput(printed);
ok("the printed table parses to seven verdicts", parsed.rows.length === 7 && parsed.refusal === null, String(parsed.rows.length));
ok("the two short teeth come out short, not over", JSON.stringify(parsed.rows.filter((r) => r.verdict === "short").map((r) => r.fdi)) === "[13,23]");
ok("22 comes out with no line", parsed.rows.find((r) => r.fdi === 22)?.verdict === "no-line");
ok("the bridge and the sentence agree", incisalFlag(parsed.rows).short.join() === "13,23");
const refused = parseCheckOutput("20261207: NOT RUN (lip and enamel are 47 apart in (R-G, R-B), under the 60 this check needs)");
ok("a refused frame parses as a frame refusal, not as teeth", refused.rows.length === 0 && refused.refusal === "colour", String(refused.refusal));

console.log(fail ? `${fail} of ${pass + fail} incisal-flag checks FAILED` : `all incisal-flag checks passed (${pass})`);
if (fail) process.exit(1);

/**
 * The margin verdict: three states, and the one that matters is that it never reports a pass it did not earn.
 */
import { marginVerdict } from "../client/src/lib/captureMargin";
import type { AutoDesign } from "../client/src/lib/autoDesign";

let fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) console.log(`  ok   ${n}`); else { fail++; console.log(`  FAIL ${n}${extra ? " :: " + extra : ""}`); } };
const design = (fdis: number[], without: number[], gumShown: boolean) =>
  ({ traced: fdis.map((fdi) => ({ fdi, name: "x", heightNotPlaced: without.includes(fdi) })), gumShown }) as unknown as AutoDesign;

const cases: [string, AutoDesign | null][] = [
  ["no design at all", null],
  ["a design with no traced teeth", design([], [], false)],
  ["no margin on any tooth, lip covering the gum", design([11, 21, 22, 12, 13, 23], [11, 21, 22, 12, 13, 23], false)],
  ["no margin on two teeth, gum line found elsewhere", design([11, 21, 12, 22], [12, 22], true)],
  ["a margin on every tooth", design([11, 21, 12, 22], [], true)],
];
for (const [label, d] of cases) {
  const v = marginVerdict(d);
  console.log(`\n  ${label}\n     state ${v.state}${v.state === "checked" ? `, without margin [${v.teethWithoutMargin.join(", ")}]` : ""}\n     ${v.sentence}`);
  if (v.state === "unavailable") ok("unavailable is not a pass", !/found at the neck of every/.test(v.sentence));
  if (v.state === "checked" && v.teethWithoutMargin.length) ok("a missing margin names its teeth and the retake", /retake/i.test(v.sentence) && v.teethWithoutMargin.every((f) => v.sentence.includes(String(f))));
}
const none = marginVerdict(null);
ok("no design reports unavailable, never a pass", none.state === "unavailable");
const all = marginVerdict(design([11, 21, 22, 12, 13, 23], [11, 21, 22, 12, 13, 23], false));
ok("every tooth without a margin says so, in the symptom's words, with the retake", all.state === "checked" && all.teethWithoutMargin.length === 6 && /not visible in this photograph/.test(all.sentence) && /retake/i.test(all.sentence));
// The lip cause was withdrawn (27462ee) because this verdict never checked it. This gate still asserted the lip, so it failed
// while being reported green: an assertion that outlives its sentence is worse than none, because it hides the regression.
ok("the verdict states no cause it did not check", all.state === "checked" && !/upper lip|lip (covers|covered)/i.test(all.sentence));
ok("the verdict offers no hand placement the app cannot do", all.state === "checked" && !/by hand/i.test(all.sentence) && !/by hand/i.test(all.actionOnly));
ok("the action form drops the tooth names and keeps the retake and the count", all.state === "checked" && !/\b11\b/.test(all.actionOnly) && /6 of 6 traced teeth/.test(all.actionOnly) && /retake/i.test(all.actionOnly));
ok("the full form still names every tooth, because the printed page has no note above it", all.state === "checked" && all.teethWithoutMargin.every((f) => all.sentence.includes(String(f))));
console.log(fail ? `\n${fail} FAILURE(S)` : "\ncapture margin verdict gate passes");
if (fail) process.exit(1);

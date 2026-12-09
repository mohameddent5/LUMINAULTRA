/**
 * THE CARD NAMES EVERY TOOTH ONCE.
 *
 * The design card used to draw the crowns it could and say nothing about the rest: a tooth the resolver withheld was simply
 * absent from the sentence, which reads as a tooth this case does not have rather than one the frame could not confirm. The
 * card now names each tooth in one of three states - drawn with its width printed, drawn with its width withheld, or not drawn
 * with the reason - and the withheld words are handed in by the caller that resolved the case (numberStateOf), never written a
 * second time here.
 *
 * THE INJECTION: with every tooth allowed a number, the withheld clauses must disappear. If they do not, they were never doing
 * any work.
 */
import { canvasSentence, crownOf } from "../client/src/lib/panelRender";
import type { Crown } from "../client/src/lib/panelRender";

let failures = 0;
const fail = (m: string) => {
  console.log(`  FAIL ${m}`);
  failures++;
};
const ok = (m: string) => console.log(`  ok   ${m}`);

const box = (cx: number): { x: number; y: number }[] => {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    out.push({ x: cx + 20 * Math.cos(a), y: 100 + 26 * Math.sin(a) });
  }
  return out;
};
const crown = (fdi: number, cx: number, refused = false): Crown => {
  const c = crownOf(fdi, box(cx), 6, refused, false, 0, null, false, 0, "verified");
  if (!c) throw new Error(`crownOf returned nothing for ${fdi}`);
  return c;
};

const c11 = crown(11, 300);
const c21 = crown(21, 260);
const c12 = crown(12, 340, true);
c21.numberWithheldReason = "width withheld: distal open embrasure";
c12.notDrawnReason = "outline not confirmed";
const sentence = canvasSentence([c11, c21, c12]);
console.log(`  card: ${sentence}`);

const per = sentence.slice(sentence.indexOf("Per tooth:"));
const count = (fdi: number) => (per.match(new RegExp(`#${fdi}\\b`, "g")) || []).length;
for (const fdi of [11, 12, 21]) if (count(fdi) !== 1) fail(`tooth ${fdi} appears ${count(fdi)} times in the card's per-tooth list, not once`);
if (count(11) === 1 && count(12) === 1 && count(21) === 1) ok("every tooth appears on the card exactly once");
if (!/#11 drawn, width printed/.test(per)) fail("a drawn tooth whose width prints is not named as such");
else ok("a drawn tooth with a printed width is named");
if (!/#21 a form is proposed and its width is withheld, width withheld: distal open embrasure/.test(per)) fail("a drawn crown with a withheld number does not say so in the row state's words");
else ok("a drawn crown with a withheld number says so in the row state's words");
if (!/#12 not drawn, outline not confirmed/.test(per)) fail("a tooth with no form does not name its reason");
else ok("a tooth with no form names its reason");
// a withheld line carries no size: a number with no row state behind it is the failure this exists to remove
const withheldLine = (per.match(/#21 [^;]*/) || [""])[0];
if (/\d+(\.\d+)? (px|mm)/.test(withheldLine)) fail(`the withheld line prints a size: "${withheldLine}"`);
else ok("the withheld line prints no size");

// THE INJECTION: every tooth allowed a number, and the withheld clauses must go
const allOk = [c11, c21, c12].map((c) => ({ ...c, numberWithheldReason: null, notDrawnReason: null }) as Crown);
const injected = canvasSentence(allOk);
console.log(`  injected: ${injected.slice(injected.indexOf("Per tooth:"))}`);
if (/withheld|outline not confirmed/.test(injected)) fail("the withheld clauses survived every tooth being allowed a number, so they were never doing any work");
else ok("with every number allowed, no withheld clause remains");

console.log(failures ? `\n${failures} FAILURE(S)` : "\ncard naming gate passes");
process.exit(failures ? 1 : 0);

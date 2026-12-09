/**
 * One card names every withheld crown exactly once, and no crown twice.
 *
 * The share footer carries several segments that can name a tooth: the width check's "No measurement for ...", the count line,
 * the design sentence, and the sentence for a frame that draws nothing. They come from different lists, so before this gate a
 * card could say "No measurement for 13" and "13, 22 and 23 are withheld" (the same tooth refused twice), and on a frame that
 * draws nothing the withheld crowns the sentence did not name vanished entirely (22 and 23 on the clinical sample).
 *
 * Run with: npm run test:footernames
 */
import { shareFooterText } from "../client/src/lib/withholdText";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

const REFUSED_SENTENCE = "No design is drawn from this placement: the outline of tooth 13 is not confirmed, so the check does not accept it. Place tooth 13 in the Tooth outlines panel, and the design is drawn from a placement the system accepted.";
const base = { acceptable: false, tier: "C", caseId: "LU-0001", detectedNotMeasured: [] as number[], resolution: "Analysis at 1024 px", designRefused: REFUSED_SENTENCE };

const segments = (footer: string) => footer.split("  |  ");
const fdisIn = (s: string) => (s.match(/\b(1[1-9]|2[1-9]|3[0-9])\b/g) ?? []).map(Number);
/** every crown the footer names, with how many segments name it */
const counts = (footer: string) => {
  const c = new Map<number, number>();
  for (const s of segments(footer)) for (const f of new Set(fdisIn(s))) c.set(f, (c.get(f) ?? 0) + 1);
  return c;
};

/** The rule, applied to one footer: every withheld crown named, once, and nothing named twice. */
const rule = (label: string, footer: string, withheld: number[], drawn: number[] = []) => {
  console.log("  footer: " + footer);
  const c = counts(footer);
  const twice = [...c.entries()].filter(([, n]) => n > 1).map(([f]) => f);
  ok(`${label}: no crown is named in two segments`, twice.length === 0, `named twice: ${twice.join(", ")}`);
  const missing = withheld.filter((f) => !c.has(f));
  ok(`${label}: every withheld crown is named`, missing.length === 0, `missing: ${missing.join(", ")}`);
  const extra = [...c.keys()].filter((f) => !withheld.includes(f) && !drawn.includes(f));
  ok(`${label}: no crown outside the drawn and withheld sets is named`, extra.length === 0, `extra: ${extra.join(", ")}`);
};

// A. a frame that draws: 11 and 21 drawn, the panel withheld 13, 22 and 23, the width check already named 13
const drawnCase = shareFooterText({ ...base, acceptable: true, tier: "A", refused: [13], designDrawn: [11, 21], designWithheld: [13, 22, 23] });
rule("drawn", drawnCase, [13, 22, 23], [11, 21]);
ok("drawn: the design sentence names only the crowns not already named", /The design is drawn for 11 and 21; 22 and 23 are withheld\./.test(drawnCase), drawnCase);

// B. the clinical sample as it stands: nothing drawn, the sentence names 13, so 22 and 23 must still appear
const noneCase = shareFooterText({ ...base, refused: [13], designDrawn: [], designWithheld: [13, 22, 23] });
rule("nothing drawn", noneCase, [13, 22, 23]);
ok("nothing drawn: the sentence is byte-identical to c3f7303", noneCase.includes(REFUSED_SENTENCE), noneCase);
ok("nothing drawn: the crowns the sentence does not name get their own segment", /22 and 23 are withheld\./.test(noneCase), noneCase);

// C. every withheld crown is already named as having no measurement: nothing left to say, and no second complaint
const allNamed = shareFooterText({ ...base, acceptable: true, tier: "A", refused: [13, 22, 23], designDrawn: [11, 21], designWithheld: [13, 22, 23] });
rule("all already named", allNamed, [13, 22, 23], [11, 21]);
ok("all already named: no withheld sentence is added", !/are withheld|is withheld/.test(allNamed), allNamed);

// D. singular, both branches
const one = shareFooterText({ ...base, acceptable: true, tier: "A", refused: [], designDrawn: [11], designWithheld: [13] });
rule("singular drawn", one, [13], [11]);
ok("singular drawn: wording", /The design is drawn for 11; 13 is withheld\./.test(one), one);
// the nothing-drawn sentence itself names tooth 13, so nothing is left to add and no second complaint is made
const oneNone = shareFooterText({ ...base, refused: [], designDrawn: [], designWithheld: [13] });
rule("singular nothing drawn", oneNone, [13]);
ok("singular nothing drawn: the sentence names it, so no segment repeats it", !/13 is withheld\./.test(oneNone), oneNone);

// D2. the card is showing the traced outlines or the map, so it does not show the design layer at all
for (const layer of ["traced", "map"] as const) {
  const card = shareFooterText({ ...base, refused: [13], designDrawn: [], designWithheld: [13, 22, 23], cardLayer: layer });
  rule(`card on the ${layer} layer`, card, [13, 22, 23]);
  ok(`card on the ${layer} layer: says the design layer is not shown`, /The design layer is not shown/.test(card), card);
  ok(`card on the ${layer} layer: names what it does show`, new RegExp(layer === "traced" ? "traced outlines" : "add/reduce map").test(card), card);
}
const designCard = shareFooterText({ ...base, refused: [13], designDrawn: [11, 21], designWithheld: [13, 22, 23], cardLayer: "proposal" });
ok("a card on the design layer does not carry the not-shown sentence", !/design layer is not shown/.test(designCard), designCard);

// E. a clean design says nothing about withholding
const plain = shareFooterText({ ...base, acceptable: true, tier: "A", refused: [], designDrawn: [11, 21], designWithheld: [] });
ok("a clean design adds no design sentence", !/drawn for|withheld/.test(plain), plain);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

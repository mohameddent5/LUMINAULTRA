/**
 * THE PHOTO'S LABELS AGREE WITH THE TABLE, tooth for tooth.
 *
 * The fault this pins: on one frame the table named three teeth with no confirmed outline and the photo carried the word for
 * one of them. 13 said "outline not confirmed"; 22 and 23 said nothing, because their contours were found and refused and a
 * refused contour has no traced row, and the label set was built by skipping every contour without one. A reader comparing the
 * picture with the table saw agreement on one tooth and silence on two.
 *
 * Run with: npm run test:photochips
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chipEntries } from "../client/src/lib/photoChips";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const refused = (fdi: number) => ({ fdi, identity: { withheld: "unverified", reason: `tooth ${fdi} overlaps its neighbour` }, widthPctMeasured: { withheld: "unverified" } });
const measured = (fdi: number, pct: number) => ({ fdi, identity: { value: { iou: 0.9 } }, widthPctMeasured: { value: pct } });

// THE CASE THE PARENT SAW: 13, 22 and 23 all without a confirmed outline, none of them carrying a traced row
const contours = [{ fdi: 13 }, { fdi: 22 }, { fdi: 23 }, { fdi: 12 }];
const resolved = { teeth: [refused(13), refused(22), refused(23), measured(12, 87)] };
const entries = chipEntries({ contours, resolved, widthWithheld: new Set(), tracedMm: new Map([[12, 6.4]]), calibrated: false, lang: "en" });
const byFdi = new Map(entries.map((e) => [e.fdi, e]));

console.log(`\n  labels on the photo: ${entries.map((e) => `${e.fdi} "${e.text}"`).join(", ")}`);

ok("every contour with a refused outline carries the word, not just the first", () => {
  for (const fdi of [13, 22, 23]) {
    assert.ok(byFdi.has(fdi), `no label at all for ${fdi}`);
    assert.equal(byFdi.get(fdi)!.text, "outline not confirmed", `${fdi} must carry the table's word`);
    assert.equal(byFdi.get(fdi)!.refused, true);
  }
});
ok("a contour whose outline was confirmed prints its number", () => {
  assert.equal(byFdi.get(12)!.text, "87 %");
  assert.equal(byFdi.get(12)!.refused, false);
});
ok("the calibrated path prints the traced width and names its unit", () => {
  const cal = chipEntries({ contours: [{ fdi: 12 }], resolved, widthWithheld: new Set(), tracedMm: new Map([[12, 6.4]]), calibrated: true, lang: "en" });
  assert.equal(cal[0].text, "6.4 mm");
});
ok("a width the table withholds prints the tooth number and no value", () => {
  const w = chipEntries({ contours: [{ fdi: 12 }], resolved, widthWithheld: new Set([12]), tracedMm: new Map([[12, 6.4]]), calibrated: true, lang: "en" });
  assert.equal(w[0].text, "12", "a bare number still says which tooth the label belongs to");
  assert.ok(!/\d\.\d|%/.test(w[0].text), "and no value of any kind");
});
ok("a contour the case carries no state for gets no label, so nothing is pointed at without a word", () => {
  const extra = chipEntries({ contours: [{ fdi: 14 }], resolved, widthWithheld: new Set(), tracedMm: new Map(), calibrated: false, lang: "en" });
  assert.equal(extra.length, 0);
});
ok("no label ever prints a number for a tooth whose outline was refused", () => {
  for (const e of entries) if (e.refused) assert.ok(!/\d/.test(e.text.replace(String(e.fdi), "")), `a refused label carries a number: ${e.text}`);
});
ok("the photo's label set no longer requires a traced row", () => {
  const src = readFileSync(new URL("../client/src/components/RefLinesEditor.tsx", import.meta.url), "utf8");
  assert.ok(/chipEntries\(/.test(src), "the component must read its labels from lib/photoChips");
  assert.ok(!/!listed\.has\(c\.fdi\)/.test(src), "the traced-row test that silenced 22 and 23 must be gone");
});

console.log(`\nphoto chips: ${pass} passed, ${fail.length} failed`);
if (fail.length) { for (const f of fail) console.log(`  FAILED ${f}`); process.exit(1); }

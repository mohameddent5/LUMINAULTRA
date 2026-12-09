/**
 * The patient's footer on the Share step carries the count line, in both locales, from the count object.
 *
 * Why: the Design, Tracing and Report surfaces name a detected tooth that no row can use ("Detected, not measured: 13") and the
 * Share card did not, so the patient's copy was the one place the case could look complete while the case itself said a tooth
 * was unmeasured. His ruling: Share reads the same count object, not a copy of the string, it appears on a refusing case and is
 * absent on a printing one, and "No measurement for 22, 23" still sits beside it.
 *
 * The assertions on the Arabic strings are not decoration: an Arabic card that lists teeth in an English sentence is the same
 * guard failing in the other direction.
 *
 * Run with: npm run test:sharecount
 */
import assert from "node:assert/strict";
import { countLine, shareFooterText } from "../client/src/lib/withholdText";

const refusing = { acceptable: false, tier: "C", capReason: "4 of 5 outlines not confirmed: 12, 21, 22, 23", caseId: "abc123", refused: [12, 21, 22, 23], detectedNotMeasured: [13] };
const printing = { acceptable: true, tier: "A", capReason: null as string | null, caseId: "def456", refused: [] as number[], detectedNotMeasured: [] as number[] };

/* 1. A refusing case names the detected tooth and the refused teeth, in English. */
const en = shareFooterText({ ...refusing, lang: "en" });
assert.match(en, /Detected, not measured: 13/, `the count line is on the card: ${en}`);
assert.match(en, /No measurement for 12, 21, 22, 23: outline not confirmed/, `the per-tooth refusal is still there: ${en}`);

/* 2. The same case in Arabic, from the same source: the teeth are named in Arabic, not in an English sentence. */
const ar = shareFooterText({ ...refusing, lang: "ar" });
assert.match(ar, /مكشوف، غير مقيس: 13/, `the count line is in Arabic: ${ar}`);
assert.match(ar, /لا قياس للأسنان 12، 21، 22، 23/, `the per-tooth refusal is in Arabic: ${ar}`);
assert.ok(!/Detected, not measured|No measurement for/.test(ar), `no English refusal survives on the Arabic card: ${ar}`);

/* 3. A case that prints everything carries neither line, in either locale. */
const enOk = shareFooterText({ ...printing, lang: "en" });
assert.ok(!/Detected, not measured/.test(enOk), `no count line when nothing is detected-but-unmeasured: ${enOk}`);
assert.ok(!/No measurement for/.test(enOk), `no refusal when nothing is refused: ${enOk}`);
const arOk = shareFooterText({ ...printing, lang: "ar" });
assert.ok(!/مكشوف|لا قياس/.test(arOk), `no Arabic count or refusal line on a printing case: ${arOk}`);

/* 4. It reads the object: give it a different list and the sentence follows. A copied string would not move. */
assert.match(shareFooterText({ ...refusing, detectedNotMeasured: [13, 14], lang: "en" }), /Detected, not measured: 13, 14/);
assert.match(shareFooterText({ ...refusing, detectedNotMeasured: [13, 14], lang: "ar" }), /مكشوف، غير مقيس: 13، 14/);

/* 5. One source with the grade reason: the card carries countLine's own output, so the two surfaces cannot drift apart. */
assert.ok(en.includes(countLine([13], "en")), "the card's count line is countLine's output");
assert.ok(ar.includes(countLine([13], "ar")), "and in Arabic");
assert.equal(countLine([], "en"), "", "an empty list says nothing rather than printing a bare label");

console.log("share count line: OK");

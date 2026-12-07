/**
 * Export provenance: the check that replaced the colour guard.
 *
 * The colour measure is retired because no cut-off on it sits below a clean frame and above an inked one: it missed thin
 * outlines (0.159 % of an inked frame, under the 0.2 % cut-off) and fired on blue nitrile gloves in a clean retracted view
 * (0.273 %, over it). This test pins the replacement's behaviour and, just as importantly, its stated limit.
 *
 * Run with: npm run test:provenance
 */
import assert from "node:assert/strict";
import { HASH_TOLERANCE, IMPORT_PROMPT, differenceHash, hammingHex, matchExport, provenanceText, recordExport } from "../client/src/lib/exportProvenance";

const frame = (w: number, h: number, blockAt: number): { data: Uint8ClampedArray; width: number; height: number } => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inBlock = x > w * 0.4 && x < w * 0.6 && y > h * 0.4 && y < h * 0.6 && blockAt > 0;
      // Smooth, so a smaller render of the same formula is a genuine resize and not a different picture.
      const v = inBlock ? 240 : 40 + (x / w) * 100 + (y / h) * 60;
      data[i] = v; data[i + 1] = v; data[i + 2] = v; data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
};

const card = frame(400, 300, 1);
const inverted = (f: { data: Uint8ClampedArray; width: number; height: number }) => {
  const d = new Uint8ClampedArray(f.data);
  for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
  return { data: d, width: f.width, height: f.height };
};
const other = inverted(card);
const hashCard = differenceHash(card);

assert.ok(hammingHex(hashCard, differenceHash(other)) > HASH_TOLERANCE, `different pictures sit outside the tolerance: ${hammingHex(hashCard, differenceHash(other))}`);
const resized = frame(200, 150, 1);
assert.ok(hammingHex(hashCard, differenceHash(resized)) <= HASH_TOLERANCE, `a resized copy is within the tolerance: ${hammingHex(hashCard, differenceHash(resized))}`);

const rec = recordExport("patient preview card", card);
assert.ok(rec.hash && rec.at && rec.kind === "patient preview card", "the record carries a hash, a time and a kind");
const hit = matchExport(hashCard);
assert.ok(hit && hit.hash === rec.hash, "the export's own hash matches the record");

const text = provenanceText(rec);
assert.match(text, /matches one this app saved on this device/, `it says what it found: ${text}`);
assert.match(text, /screenshot, another device or another tool will not be recognised/, `and it states the limit: ${text}`);

assert.equal(matchExport(differenceHash(other)), null, "a frame that was never exported matches no record");
assert.match(IMPORT_PROMPT, /Saved from this app or another tool\?/, "the import prompt asks the question");
assert.ok(IMPORT_PROMPT.length < 160, "it is one line");

console.log("export provenance: OK");

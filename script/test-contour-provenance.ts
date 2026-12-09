/**
 * The provenance record: where each line in front of the dentist came from.
 *
 * The rule under test is that nothing is inferred from geometry. A line's origin is a fact recorded when the line was made,
 * and the cases that matter are the ones where a shape looks like something it is not: an untouched suggestion that fits
 * well is still a suggestion, and a line he dragged is his even if he dragged it nowhere.
 *
 * Run with: npm run test:line-provenance
 */
import { ORIGIN_WORDS, buildRecord, getProvenance, originOf, setProvenance, type LineProvenance } from "../client/src/lib/contourProvenance";

let f = 0;
const check = (name: string, ok: boolean, detail?: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`); if (!ok) f++; };

console.log("where a shape came from, in the order the rules apply");
{
  const moved = originOf({ fromMovedProposal: 21, editedByHand: true });
  check("a proposal he moved and took is his edit with its origin, not a plain correction", moved.origin === "proposal-moved" && moved.fromProposal === 21, JSON.stringify(moved));
  const hand = originOf({ editedByHand: true });
  check("a line he corrected is his correction", hand.origin === "hand" && hand.fromProposal === null, JSON.stringify(hand));
  const added = originOf({ added: true });
  check("a line he placed where the finder saw no tooth is his estimate, not a finding", added.origin === "added", JSON.stringify(added));
  const addedAndEdited = originOf({ added: true, editedByHand: true });
  check("...and stays his estimate after he corrects it", addedAndEdited.origin === "added", JSON.stringify(addedAndEdited));
  const finder = originOf({});
  check("a line he never touched is the app's own outline", finder.origin === "finder", JSON.stringify(finder));
  const movedOnly = originOf({ fromMovedProposal: 0 });
  check("slot 0 is a real proposal name and not treated as absent", movedOnly.origin === "proposal-moved" && movedOnly.fromProposal === 0, JSON.stringify(movedOnly));
}

console.log("\na suggestion he accepted as it stood is never his line");
{
  // An untouched take does not change the line: the app's outline stays the app's, and the suggestion is recorded beside it.
  const line: LineProvenance = { fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: 21, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false };
  const rec = buildRecord("case-a", [line]);
  const got = rec.lines[0];
  check("the outline is still the app's own", got.origin === "finder", got.origin);
  check("the accepted suggestion is recorded beside it, not as the line's origin", got.acceptedUntouched === 21, String(got.acceptedUntouched));
  check("accepting a suggestion names no tooth of its own on the line", got.fdi === 11, String(got.fdi));
}

console.log("\na line split from another is derived, not fresh");
{
  const fromFinder = originOf({ splitFrom: { fdi: 12, origin: "finder" } });
  check("half of a split app outline inherits the app origin, not \"his estimate\"", fromFinder.origin === "finder", JSON.stringify(fromFinder));
  const fromHand = originOf({ splitFrom: { fdi: 12, origin: "hand" }, editedByHand: true, added: true });
  check("half of a split line he had corrected inherits his correction, even though the half itself was placed by him", fromHand.origin === "hand", JSON.stringify(fromHand));
  const fromMoved = originOf({ splitFrom: { fdi: null, origin: "proposal-moved" } });
  check("half of a split line from a moved proposal keeps that origin", fromMoved.origin === "proposal-moved", JSON.stringify(fromMoved));
  const inserted = originOf({ added: true });
  check("an inserted line has no parent outline to inherit, so it is his estimate", inserted.origin === "added", JSON.stringify(inserted));
}

console.log("\na refused outline can never read as a finding");
{
  const refused = buildRecord("case-a", [{ fdi: 13, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: true }]).lines[0];
  const confirmed = buildRecord("case-a", [{ fdi: 12, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false }]).lines[0];
  check("the refused state travels with its own line", refused.outlineRefused === true && confirmed.outlineRefused === false, JSON.stringify([refused.outlineRefused, confirmed.outlineRefused]));
  check("...and does not change the origin, so the report can say both facts", refused.origin === "finder" && confirmed.origin === "finder", JSON.stringify([refused.origin, confirmed.origin]));
}

console.log("\nthe band note is a note on the line");
{
  const withBand = buildRecord("case-a", [{ fdi: 13, origin: "hand", fromProposal: null, acceptedUntouched: null, band: "lip-coloured enamel, so the band reads as lip", derivedBy: null, splitFromFdi: null, outlineRefused: false }]).lines[0];
  const without = buildRecord("case-a", [{ fdi: 12, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false }]).lines[0];
  check("a measured band note travels with its own line", /lip-coloured/.test(withBand.band ?? ""), String(withBand.band));
  check("a line with no measurement carries null, not an empty note", without.band === null, String(without.band));
  check("the note does not become the line's origin or its name", withBand.origin === "hand" && withBand.fdi === 13, JSON.stringify(withBand));
}

console.log("\na record belongs to one case");
{
  setProvenance(buildRecord("case-a", [{ fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false }]));
  check("the case that wrote the record reads it", (getProvenance("case-a")?.lines.length ?? 0) === 1);
  check("another case is refused rather than handed this case's lines", getProvenance("case-b") === null);
  setProvenance(null);
  check("no record reads as none, so the report can say it cannot tell", getProvenance("case-a") === null);
}

console.log("\nthe words the report will use");
{
  check("every origin has words", (Object.keys(ORIGIN_WORDS) as (keyof typeof ORIGIN_WORDS)[]).every((k) => typeof ORIGIN_WORDS[k] === "string" && ORIGIN_WORDS[k].length > 0));
  check("no origin is called a measurement", !Object.values(ORIGIN_WORDS).some((w) => /measure/i.test(w)), JSON.stringify(ORIGIN_WORDS));
}

console.log(f === 0 ? "\nline provenance: all checks passed" : `\nline provenance: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

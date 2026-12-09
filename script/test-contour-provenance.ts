/**
 * The provenance record: where each line in front of the dentist came from.
 *
 * The rule under test is that nothing is inferred from geometry. A line's origin is a fact recorded when the line was made,
 * and the cases that matter are the ones where a shape looks like something it is not: an untouched suggestion that fits
 * well is still a suggestion, and a line he dragged is his even if he dragged it nowhere.
 *
 * Run with: npm run test:line-provenance
 */
import { ORIGIN_WORDS, TAKE_REFUSED_WHY, buildRecord, getProvenance, originOf, provenanceReportLines, setProvenance, takeRefusedText, type LineProvenance } from "../client/src/lib/contourProvenance";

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
  const line: LineProvenance = { fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: 21, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null };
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
  const refused = buildRecord("case-a", [{ fdi: 13, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: true, erosionPx: null, maskFragments: null }]).lines[0];
  const confirmed = buildRecord("case-a", [{ fdi: 12, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null }]).lines[0];
  check("the refused state travels with its own line", refused.outlineRefused === true && confirmed.outlineRefused === false, JSON.stringify([refused.outlineRefused, confirmed.outlineRefused]));
  check("...and does not change the origin, so the report can say both facts", refused.origin === "finder" && confirmed.origin === "finder", JSON.stringify([refused.origin, confirmed.origin]));
}

console.log("\nthe band note is a note on the line");
{
  const withBand = buildRecord("case-a", [{ fdi: 13, origin: "hand", fromProposal: null, acceptedUntouched: null, band: "lip-coloured enamel, so the band reads as lip", derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null }]).lines[0];
  const without = buildRecord("case-a", [{ fdi: 12, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null }]).lines[0];
  check("a measured band note travels with its own line", /lip-coloured/.test(withBand.band ?? ""), String(withBand.band));
  check("a line with no measurement carries null, not an empty note", without.band === null, String(without.band));
  check("the note does not become the line's origin or its name", withBand.origin === "hand" && withBand.fdi === 13, JSON.stringify(withBand));
}

console.log("\na record belongs to one case");
{
  setProvenance(buildRecord("case-a", [{ fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null }]));
  check("the case that wrote the record reads it", (getProvenance("case-a")?.lines.length ?? 0) === 1);
  check("another case is refused rather than handed this case's lines", getProvenance("case-b") === null);
  setProvenance(null);
  check("no record reads as none, so the report can say it cannot tell", getProvenance("case-a") === null);
}

console.log("\nthe report's lines say no more than the record holds");
{
  const line = (o: Partial<LineProvenance>): LineProvenance => ({ fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, ...o });
  const none = provenanceReportLines(null);
  check("a missing record says it cannot tell, and never guesses the app drew them", none.lines.length === 1 && none.lines[0] === "Not recorded for this photo, so this report cannot say.", JSON.stringify(none));
  const one = (l: LineProvenance) => provenanceReportLines(buildRecord("c", [l])).lines[0];
  check("the app's own outline", one(line({ fdi: 11 })) === "11: the app's own outline.", one(line({ fdi: 11 })));
  check("his correction", one(line({ fdi: 21, origin: "hand" })) === "21: his correction of the app's outline.", one(line({ fdi: 21, origin: "hand" })));
  check("his edit of a suggestion", one(line({ fdi: 12, origin: "proposal-moved", fromProposal: 12 })) === "12: his edit of a suggested outline.", one(line({ fdi: 12, origin: "proposal-moved" })));
  check("a tooth he placed, with no tooth name", one(line({ fdi: null, origin: "added" })) === "No tooth name: a tooth he placed himself.", one(line({ fdi: null, origin: "added" })));
  check("a refused outline says refused and says not a finding", one(line({ fdi: 22, outlineRefused: true, erosionPx: null, maskFragments: null })) === "22: the app's own outline; refused by the width check, so not a finding.", one(line({ fdi: 22, outlineRefused: true, erosionPx: null, maskFragments: null })));
  check("an accepted suggestion says it is not a measurement", one(line({ fdi: 13, acceptedUntouched: 13 })) === "13: the app's own outline; a suggestion he accepted as it stood, so not a measurement.", one(line({ fdi: 13, acceptedUntouched: 13 })));
  check("a split half says which tooth it came from", one(line({ fdi: 11, origin: "hand", derivedBy: "split", splitFromFdi: 11 })) === "11: his correction of the app's outline; split from 11.", one(line({ fdi: 11, origin: "hand", derivedBy: "split", splitFromFdi: 11 })));
  check("a measured band note is carried as the note it is", one(line({ fdi: 12, band: "lip-coloured enamel" })) === "12: the app's own outline; lip-coloured enamel.", one(line({ fdi: 12, band: "lip-coloured enamel" })));
  const many = provenanceReportLines(buildRecord("c", [line({ fdi: null, origin: "added" }), line({ fdi: 21 }), line({ fdi: 11 })]));
  check("lines are in tooth order, with the unnamed one last", many.lines.map((l) => l.slice(0, 2)).join(",") === "11,21,No", JSON.stringify(many.lines));
  check("every line is one sentence and names its tooth", many.lines.every((l) => (l.match(/\./g) ?? []).length === 1), JSON.stringify(many.lines));
}

console.log("\na suggestion the app could not place is refused, not captioned");
{
  const t = takeRefusedText();
  check("the refusal talks about the outline, not about the record's missing name", /could not be placed on a tooth/.test(t) && !/no tooth named|FDI|record/i.test(t), t);
  check("...and says what is missing in his terms", /the app drew no tooth where it sits/.test(t), t);
  check("...and says it stays a suggestion", /stays a suggestion/.test(t), t);
  check("...and gives him the way to use it", /insert a tooth/.test(t), t);
  check("...with no hedging and no stacked qualifiers", (t.match(/\./g) ?? []).length <= 3 && !/perhaps|possibly|may |might /i.test(t), t);
  const rec = buildRecord("c", [], [null, 12]);
  const lines = provenanceReportLines(rec).lines;
  check("the report says how many suggestions could not be placed", lines.length === 1 && lines[0] === "2 suggested outlines could not be placed on a tooth, so they were not used.", JSON.stringify(lines));
  const one = provenanceReportLines(buildRecord("c", [], [null])).lines;
  check("...and says it in the singular for one", one[0] === "A suggested outline could not be placed on a tooth, so it was not used.", JSON.stringify(one));
  const none = provenanceReportLines(buildRecord("c", [], [])).lines;
  check("...and says nothing at all when none was refused", none.length === 0, JSON.stringify(none));
}

console.log("\nthe words the report will use");
{
  check("every origin has words", (Object.keys(ORIGIN_WORDS) as (keyof typeof ORIGIN_WORDS)[]).every((k) => typeof ORIGIN_WORDS[k] === "string" && ORIGIN_WORDS[k].length > 0));
  check("no origin is called a measurement", !Object.values(ORIGIN_WORDS).some((w) => /measure/i.test(w)), JSON.stringify(ORIGIN_WORDS));
}

console.log(f === 0 ? "\nline provenance: all checks passed" : `\nline provenance: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

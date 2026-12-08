/**
 * The no-design note may only carry refusal phrases.
 *
 * The three strings below are copied verbatim from the live dump of the clinical frame (sam-perf-fate-660460d.txt): the
 * box-fate line, and the two row-provenance lines. None of them is a refusal reason and none may reach the operator. The
 * last string is a real refusal line, and it must pass.
 */
import { refusalNoteLines } from "../client/src/lib/refusalNote";

const FATE = "box fate [call 1]: 8 in (8 upper measured, 0 lower excluded), 4 named, 2 dropped, 1 extra, 1 no slot, 0 lower row: #1 x170-233 y187-291 extra Premolar R 14 (also recorded: no slot (not one of the three nearest the midline on its side)) | #6 x825-913 y252-336 dropped: overlap_and_width";
const PROV1 = "row provenance: 8 boxes (mask 8): x173-228 y190-285 mask | x228-330 y185-288 mask";
const PROV2 = "row provenance: 7 boxes (refined 1, gapfill 1, mask 5): x3-228 y194-356 refined | x238-325 y186-346 gapfill";
const REFUSAL = "pass 1024x478: refused, no tooth row found";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };

console.log("\nA. the diagnostic lines do not reach the note");
ok("the box-fate line is excluded", refusalNoteLines([FATE]).length === 0);
ok("the pass-1 provenance line is excluded", refusalNoteLines([PROV1]).length === 0);
ok("the pass-2 provenance line is excluded", refusalNoteLines([PROV2]).length === 0);
ok("all three together still yield nothing", refusalNoteLines([FATE, PROV1, PROV2]).length === 0);

console.log("\nB. a real refusal still gets through");
ok("a refusal line passes", refusalNoteLines([REFUSAL]).length === 1);
ok("and it is the refusal, not a neighbour", refusalNoteLines([FATE, REFUSAL, PROV2]).join("") === REFUSAL);
ok("the app's own pass-refusal wording passes", refusalNoteLines(["pass 1024x478: refused, only 2 tooth/teeth in the row (3 needed)"]).length === 1);

console.log("\nC. the note cannot be fed the diagnostic by a word that merely appears in it");
ok("a line mentioning the word region but not a refusal is excluded", refusalNoteLines(["grid decode 11.1 s after the encoder started, 35 candidates, 54 decoder calls"]).length === 0);
ok("an empty log yields nothing", refusalNoteLines([]).length === 0);

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nrefusal note: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);

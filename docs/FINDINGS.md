# FINDINGS

Notes that stop the next person re-deriving something the hard way. Each entry says what changed, why, and where the evidence lives.

## The word "verified" named two different tests. It now names one.

**Old word, new word, and which test each belongs to.**

| test | what it decides | old word | new word |
| --- | --- | --- | --- |
| identity (the row state) | whether this contour is the tooth it is labelled as | "not verified" | **"outline not confirmed"** |
| edge support | whether the contour sits on the visible enamel boundary | "verified" / "partial" / "none" | **unchanged** |

Why: on one screen the grade line read "3 of 6 teeth not verified: 13, 22, 23" while the design card read "tooth 12 (partial edge support)". The first "verified" meant the identity check, the second meant the edge tier, and a reader could not tell which test any given "verified" belonged to. A reader who stopped at the cap line could conclude the fourth tooth was fine. That is the same disease as the deleted word "traced": one word, two claims.

What changed: only the name. The identity state's English word is now "outline not confirmed" and its Arabic is "لم يُؤكَّد المحيط", in `client/src/lib/withholdText.ts` (`TEXT.not_verified`), which every surface reads: the per-tooth table, the report, the photo chips, the SVG title, the card, the grade line and the archive. `gradeCapReason` reads "N of M outlines not confirmed: ...". No tooth changed category, and no threshold moved.

Where the mapping is proved: `npm run test:gradeline` (the cap line names the identity refusals and never the partial tooth, and the partial sentence names it beside them), `npm run test:report` (the width cell prints "outline not confirmed" for a refused outline), `npm run test:refusal` and `npm run test:sharecount` (the page and the share footer print the new word), `npm run test:cardnames` (the card names a tooth with no form and its reason), `npm run test:units` (no unit word disagrees with the state the surface was rendered in).

The word "verified" still appears in the codebase where it belongs to edge support, to a contact wall check, and in historical comments that quote the old wording. If you are grepping for "not verified" and find nothing, this is why it is gone.

## A directory-wide `git add` takes another agent's uncommitted work. Stage by path.

**What happened.** A commit whose subject was a vocabulary change staged with `git add -A client/src script docs/FINDINGS.md`. The tree also carried two uncommitted files that were somebody else's work in progress (`client/src/lib/detectEdges.ts`, `script/probe-frame.ts`, owned by segmentation). `-A` plus a directory pathspec took them. The pathspec I thought I wrote was not the one git applied: a directory matches everything under it, including files I had never read.

**Where it lives in history.** `ba6124f` on `luminultra/panel-wiring` carries both files and should not. `86555c3` immediately after it restores both to the tip's version and puts the working-tree edits back uncommitted. The tip's tree is clean; a checkout of `ba6124f` alone will show segmentation's unfinished depth work, which is what it is. If you find that commit by surprise, that is why it is there, and it is not a decision anyone made about that work.

**The rule.** Stage by path, never by directory, whenever the tree is shared or carries work you did not write. `git add <file> <file>` or `git add -p`, and check `git status` after staging rather than before. If a staging command has a directory in it, list the files it matched and read the list.

**Recovering from it.** Restore the files to the tip's version in a new commit (no history rewrite), then put the working-tree content back uncommitted with `git show <bad-commit>:<path> > <path>`, and hand the owner a patch: `git diff -- <paths>`. A patch file is a home for work in progress; a shared working tree is not, and neither is a commit that should not have it.

## The report and the table asked different questions about one tooth.

**What happened.** On one case the per-tooth table said no crown height was measured on that photo and the dentist report printed tooth 12 at W/H 0.80 in the row beside it. Neither surface was wrong about its own input. The table read a case-level decision: the gum margin was placed at too few teeth to trust a height, so the case withholds every height (`client/src/components/RefLinesEditor.tsx`, `const noGum = !dd?.gumShown`, over `gumShown: nGumFound >= 4` in `client/src/lib/autoDesign.ts`). The report read the row: `t.wh`, the width over the height that one tooth's own traced edges gave (`client/src/lib/dentistReport.ts`, `toothRowCells`). Both were answering honestly. They were answering different questions, and nobody had written down which one was the question.

**Why it is worth a paragraph.** This is the failure mode that survives every kind of local correctness: no function is wrong, no number is invented, and the defect only exists in the relation between two surfaces. It is also invisible to a suite that tests either surface on its own. The gate that catches it has to name the decision, not the function: `npm run test:report` now asserts that both report tables pass the case's own height decision, and that a withheld height prints no digit.

**The rule.** Where a case-level decision and a per-row decision can both govern one number, one of them is the authority and it is named in the code that prints it. The row state outranks the row's own computation, the same way it already outranked the row's existence: a surface that prints a number reads the decision, never a re-derivation of it. The inverse matters too. A measurement the case does genuinely have is not withheld to make two surfaces agree: the axis tilt on the same row stands, because it is measured from the traced outline and does not use the crown height.

**Still open, and not a wording question.** Whether one placed gum margin is enough to trust that tooth's height, on a photo where the case as a whole does not have enough of them to trust any, is a clinical decision for the dentist. The wording was changed so it states the decision the app actually made (the case did not have enough placed margins) rather than asserting a cause it cannot see (that no margin was placed at that tooth). The rule itself is untouched.

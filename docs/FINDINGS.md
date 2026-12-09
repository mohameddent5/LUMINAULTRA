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

## One product, two stances on golden proportion. Nobody has picked one.

**What the pages say.** `client/src/pages/clinical-guidelines.tsx` lists "Golden Proportion, 1.618:1:0.618" as a standard with the description "Ideal ratio of central:lateral:canine incisor widths" and the use "Design anterior esthetic dentistry restorations". `client/src/pages/design-page.tsx` prints "golden proportion is not a target", and `client/src/lib/dsdEvidence.ts` records why: golden proportion, RED proportion and golden percentage were not found in natural dentition in the 26-study meta-analysis of 3,786 people behind our evidence file, and must never be pass/fail.

**Why it is worth writing down.** Both pages are reachable in the app today. A dentist who reads one and then the other is told two different things by the same product, and the reference package the user sent (`dental_kb`, docs 01 and 04, references R09/R10) reaches the same conclusion as our evidence file, so the disagreement is ours and not the kit's. Nobody has said which page carries the product's stance, so this pass changed neither: rewording a clinical claim is a product decision, not a cleanup.

**The rule for now.** A number that our own evidence file calls unsupported is printed as report-only, with the study and its size named beside it, and never as a goal a design is scored against. If the guidelines page is to keep the row, it has to say what the evidence says.

## Nothing in the app can be "measured" yet, and the new type says so out loud.

`client/src/lib/measurement.ts` is now the reference package's own file, adopted as the base along with its `stats.ts` and `propagate.ts`, and it carries the rule in the type: `not_observable` and `rejected` cannot hold a number, and `measured` cannot exist without an sd. Their type has no state for a number we hold whose error we cannot state, so it has one here, added and marked WHERE WE DIFFER in the header: `estimated_no_sd`, which carries the reason its sd is unknown in `sdUnknown` and cannot gate. The display path (`formatMillimetres`) takes only a `Measurement`, and `npm run test:measurement` type-checks three fixtures that must not compile (a raw number passed to the display path, `.value` read off a state that has none, a hand-built `Measurement` without the brand) and one that must.

**The consequence, stated rather than hidden.** No width, height or contour in the app has an sd today, so under that rule almost nothing can be called `measured`. Iris-based millimetres are `estimated_no_sd`: approximate, no interval, and they may not gate a clinical decision. The clinician's own caliper reference keeps its existing representation, because we have no sd for that entry either and inventing one would be worse than the gap. The panel draws no interval on any outline: `outlineBand` is wired and tested on a fixture, and nothing feeds it, so no band appears.

**What would close it.** Repeats. The app already re-reads a photo four times under photometric variants (`client/src/lib/stability.ts`), but it returns tooth counts, not per-tooth boxes, so `covFromSamples` has no caller. Making the stability re-reads return boxes is a measurement job on real frames, not a port, and it is the step that would let a width carry a number instead of an estimate.

## ALG-19 gap recovery was read, run, and not ported. Do not re-propose it without new evidence.

**What it does.** `ts/src/missingTeeth.ts` in the reference package proposes search windows for the three anterior slots per side when the detector found nothing in them. It never creates a tooth: a window is a prompt for a second pass, and `confirmCandidate` plus the caller's own outline-validity and typicality checks decide whether anything comes back. I read it and ran it on synthetic arches with known spacing. Every number below comes from that, with the geometry stated so it can be rebuilt: midline at x = 200 px, central width 40 px, the package's own relative widths (central 1, lateral 6.5/8.5, canine 7.5/8.5), so slots of 40.00, 30.59 and 35.29 px and a canine centre chained contact to contact at 88.24 px from the midline.

**Verdict: not ported.** It solves a problem we have not measured. Our four weak teeth are not missed: they have boxes, masks and contours, and it is their edges that do not support the drawn outline. A search window does nothing for a tooth the segmenter already found. The package's own docs say the recovery rate on photographs is unknown. Where it could earn a place is a slot the identity gate refuses outright, as a prompt for a second pass, and that is a decision for a measurement we do not have yet.

**Defect 1: a bracketed window and an extrapolated one are indistinguishable.** A window bounded by two known teeth and a window stretched past the outermost tooth carry the same `status: 'search_window'`, the same fields and no flag. The stated centre uncertainty is `sigmaCenterFrac` times the predicted width in both cases, so it moves only from 4.59 px (bracketed lateral) to 5.29 px (extrapolated canine): a function of the missing tooth's own predicted size, not of how far the window sits from the nearest anchor or whether anything bounds it on the far side. The extrapolated window is placed by chaining off the nearest anchor's edge (the canine window starts at the lateral's detected edge), so its position inherits that anchor's edge and nothing in the output records the distance. With only the two centrals detected, the call returns four windows, all `search_window`, and no flag at all.

**Defect 2: a displaced canine flips the label in silence.** Centrals and canines detected, laterals missing, canine at its contact-chained centre: the result is a lateral window (12/22), which is right. Move the canine 6.8 px toward the midline (0.193 of a canine width, 7.7 per cent of its distance from the midline) and the same detection is assigned to the lateral slot, so the app proposes a canine window (13/23) instead. No flag, no status change, no field that says the label moved. The threshold is scale-invariant: at a central width of 60 px it is 10.2 px, again 0.193 of a canine width. In this probe both detections carry the exact prior widths, so the width term cannot separate the two labels and the position term (`sigmaPosFrac` 0.35) against the skip penalty (1.5) is what decides. Those are the package's ASM defaults, not calibrated on our data, and `labelCost`, the one hook that could defend the label, is null because we have no fitted classifier to feed it.

**If it is ever taken.** Behind the identity gate, never as a substitute for edge support. Every window labelled bracketed or extrapolated with its distance to the nearest anchor, `sdCenter` derived from that geometry rather than from the predicted width alone, `labelCost` fed by a fitted classifier, and the false-window rate measured on annotated frames before any of it reaches a case. A plausible wrong label with nothing marking it is the failure mode this app is trying to stop, so the label has to carry its own provenance before the window is drawn.

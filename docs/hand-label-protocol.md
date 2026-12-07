# Hand-label protocol, and the pre-registered independence criterion

7 Dec 2026, written before any label exists. The labels are placed by someone who reads anatomy, blind to the app's output. The
point of the fixture is that it is the only thing in the system not derived from the segmenter, so the protocol exists to keep it
that way.

## The protocol

1. **Hide everything, not only the proposal.** No traced contours, no overlays, no earlier numbers on the page. Every one of those
   anchors the eye. The label page is the raw photograph and nothing else.
2. **Label the FDI number and the outline together.** A tooth that cannot be confidently identified is recorded as `unclear`, never
   guessed. Unclear is a real answer and it maps where identity is genuinely ambiguous, which is also where the app should refuse.
   A tooth that is not in the photograph is recorded as `absent`.
3. **Measure the hand's own noise first.** One frame is labelled twice, at least a day apart, and the overlap between the two passes
   is computed. That is the hand-versus-hand spread, and it is the yardstick for everything else.
4. **Freeze the labels before the comparison.** No touch-ups after seeing how they score. A wrong label gets a dated correction and
   the original stays in the file.
5. **Provenance in the file, per frame and per pass:** who placed the labels, with what tool, the timestamp, and whether the app's
   proposal had been seen at any point before the labels were frozen.
6. **Two frames, corrected 2026-12-07:** out1 and clinical-sample.png. f687dfecca was listed here as a fourth frame and is not one: it is the app's case id, the first ten hex of sha256 over the working canvas, so no file can match it (see docs/fixtures.md). face3b and face2 are later frames, biased by having been traced already. The original list read: out1, face3b, face2, and f687dfecca as a fourth, because it is the frame the output-level test is built on and it
   carries a known fault. It is labelled blind like the others.

## The criterion, pre-registered

Written now, before any hand label exists, so it cannot be tuned to the result:

- Per tooth, compute the intersection over union of two outlines with the same function the app uses for identity (`polyIoU`).
- **Hand-versus-hand**: for the frame labelled twice, the per-tooth IoU between pass A and pass B. The **noise floor** is the
  *lowest* per-tooth IoU in that comparison, not the mean: a criterion built on the mean can be met by a majority while the worst
  teeth disagree completely.
- **Hand-versus-proposal**: the per-tooth IoU between the frozen hand outline and the app's traced outline for the same FDI.
- **The fixture counts as independent** when, on at least half of the labelled teeth, hand-versus-proposal IoU falls **below the noise
  floor**. That is a derived bar, not a round number: it says the proposal disagrees with the hand by more than the hand disagrees
  with itself, on most of the teeth.
- If the noise floor cannot be measured (no second pass), the criterion is **not evaluated** and the fixture is reported as
  unverified for independence. It does not default to passing.
- Teeth labelled `unclear` or `absent` are excluded from the comparison and counted separately, never folded in as agreement.

## The claim, capped

With three or four frames the fixture can show that the proposal is not a copy of the hand labels. It cannot show the pipeline is
accurate in general. The wording everywhere is **"independent check on three frames"**, and nothing stronger.

## Where the pieces are

- `script/label-pack.mjs` builds the label pages (raw photo only) and the empty label files with their provenance fields.
- `script/label-score.mjs` is the mechanical comparison: it reads two hand passes for the noise floor, then the hand against the
  proposal, applies the criterion above, and refuses to score if the provenance says the proposal had been seen before the labels
  were frozen.

## Amendment, 2026-12-07T17:57:30+02:00, before any label exists

The criterion above is left standing, unedited, and this amendment supersedes it. It was written before a single label was placed.

**The flaw he found:** the original rule conflated independence with disagreement. If the labels are placed blind and the proposal happens to be accurate,
hand-versus-proposal overlap will be HIGH. That is the pipeline working, not circularity. Requiring a gap of at least 0.15 would have marked an accurate
proposal as "not independent", which is the one result worth keeping.

**Two readings per frame, both reported per frame, never averaged:**

1. **Contamination check.** Hand-versus-proposal overlap ABOVE hand-versus-hand overlap flags the labels as suspect. This is the circularity tripwire and
   it runs the other way: if the labels match the proposal better than they match the second pass, they were anchored on it. It matters most on the three
   frames that had already been seen.
2. **Accuracy reading.** The gap between hand-versus-hand and hand-versus-proposal, read against the hand's own noise. A gap inside that noise means
   "cannot distinguish", not "the proposal is wrong".

**Three named outcomes, per frame:**

- **contaminated**: the labels were anchored; the fixture is void on that frame.
- **inconclusive**: the gap sits inside the two-pass noise, so the frame cannot separate the two. Neither a pass nor a fail.
- **independent and distinguishable**: the labels are not anchored and the gap is larger than the noise. Only then does the gap carry an accuracy reading.

**The numbers, made mechanical so they cannot drift:** the hand's noise is `1 - mean(hand-versus-hand overlap)`, its own mean disagreement. The gap is
`mean(hand-versus-hand) - mean(hand-versus-proposal)`. Contaminated when `mean(hand-versus-proposal) > mean(hand-versus-hand)`. Inconclusive when
`gap <= noise`. Otherwise independent and distinguishable, and the gap is read against the 0.15 margin below.

**The 0.15 is recorded as CHOSEN, NOT DERIVED.** His reason, which stands: the 0.56 to 0.81 band comes from traced-versus-proposal overlap, which is a
different comparison from hand-versus-proposal, so it borrows scale without proving it. The number is kept, and its reason is stated honestly rather than
dressed up as a derivation.

**The failure condition stands, and it is now a named third outcome.** If the two passes disagree as much as the hand and the proposal do, the result is
**inconclusive**, and it can never be read as a pass or a fail.

The rest holds: face2 first, per-frame reporting, and the labelling running in parallel with the two Thursday must-haves.

## Amendment 2, 2026-12-07T17:58:02+02:00: the tripwire's tolerance, and what it may and may not say

Still before any label exists. This extends the amendment above; the original entry and the first amendment both stand unedited.

**The tripwire gets a tolerance of 0.05, recorded as CHOSEN, NOT DERIVED.** Hand-versus-proposal will sometimes exceed
hand-versus-hand by a hair through ordinary noise, and a strict "above" would flag a clean frame. The flag is raised only when
hand-versus-proposal exceeds hand-versus-hand by MORE than 0.05. A reading inside that margin is **"no contamination signal"**, and
it is never to be written or spoken as "clean".

**The tripwire can only raise a flag. It can never certify independence.** That is the difference between a detector and a
certificate, and it is written here so that a "no signal" reading can never be quoted back later as proof the labels were clean.

**The decision table, written once:**

| contamination flag | gap versus the hand's noise | outcome |
| --- | --- | --- |
| raised (hand-vs-proposal above hand-vs-hand by more than 0.05) | any | **labels suspect**; the fixture is void on that frame, whatever the accuracy reading says, and nothing is scored |
| not raised | gap inside the noise | **inconclusive**: the frame cannot separate the two; not a pass and not a fail |
| not raised | gap larger than the noise | **independent and distinguishable**: only here does the gap carry an accuracy reading |

The outcome set, stated in full: the contamination flag (raised or not raised), the accuracy reading (the proposal is
distinguishable from the hand's noise, or not), and inconclusive as its own outcome.

**Only face2 may be called clean.** On out1, face3b and f687dfecca the traced outlines had already been seen before labelling, so
on those three the tripwire catches only GROSS anchoring; subtle anchoring would pass it. That limitation is stated next to their
results, not in a footnote.

With that, the labelling work is: the dumb tool, this harness with the three outcomes and the decision table, and the two passes on
face2 a day apart. Nothing else. The finder refusal and the f687dfecca output-level withholding test stay the critical path.

## The outline colours in the five frames are the photo, not the app (recorded 2026-12-07)

All five frames the dentist sent are screenshots of an earlier session with that session's coloured tooth outlines burned into
the JPEG. The app assigns no colour to a tooth, so there is no colour-to-FDI table to derive and none should be invented: on
out1 the coloured shapes are pixels, and this build's own outlines are drawn separately in white (and, after the ruling at
74201103, not drawn at all on a tooth the width check refused). By position the pink shape sits on the fifth tooth of the row
(22) and the yellow on the sixth (23), which is what the dentist read by eye; the attribution is positional and the shapes
cannot be removed from the photo without inpainting, which he has ruled out.

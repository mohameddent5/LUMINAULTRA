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
6. **Four frames:** out1, face3b, face2, and f687dfecca as a fourth, because it is the frame the output-level test is built on and it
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

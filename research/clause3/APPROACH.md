# Clause 3: a contour per tooth, from image evidence

Status: design plus harness, research track. Branch `luminultra/clause3-contour`, new files only.
No result in this document is a clinical result. There is **no annotated clinical ground truth in
this repository** (`docs/annotation-protocol.md`: "No contour-level annotations yet; border points
only", single annotator, +/-10-30 px), so nothing here can be called accuracy on a patient, and
every number below comes from synthetic frames with geometry known by construction.

## 0. What exists today, in this repository

Checked at the clone (origin has one branch, `appjet`):

| Fact | Where |
|---|---|
| The only detection contract is boxes plus keypoints | `client/src/lib/detection.ts:38` |
| A tooth's geometry is a box, area, solidity, tilt | `client/src/lib/smileEngine.ts:20` (`Tooth`), `:167` (`segmentTeeth`) |
| A closed per-tooth polygon is generated from row width, RED 75% steps, width/length 77.5% | `client/src/lib/proposedOutline.ts:49` |
| A tooth is labelled `src: "traced"` when its **box width** is within 25% of the ratio width | `client/src/lib/proposedOutline.ts:47`, `:101`, `:147` |
| Per-tooth mesial / distal / incisal / cervical curves are named as the target and not implemented | `docs/structure-segmentation-plan.md` ("Status: plan. Nothing here is implemented in the engine yet.") |

So the gap clause 3 describes is in this repo, not only in tonight's branch: a box can already be
labelled "traced" without a single boundary pixel being examined, because the test for "traced" is a
width coincidence.

## 1. (a) The approach, and why this one

One sentence: **find each of the four boundaries independently as a curve in the image, each with its
own evidence score and its own right to fail, and join them into a contour only when all four are
established.**

Why not the alternatives:

- **Not a learned segmenter.** There are no contour labels to train on (protocol gap above), and
  clause 7 forbids claiming accuracy without independently annotated clinical photographs. The
  repo's existing network is trained on synthetic renders only and says so on its own model card.
  Training another one on the same world would add a model, not evidence.
- **Not SAM.** `client/src/lib/samTeeth.ts` already prompts SAM with a box; the output is a mask with
  no named boundaries, and its extent is anchored to the prompt box. That cannot satisfy clause 3's
  four named boundaries, and it inherits exactly the box-anchoring that clause 1 forbids.
- **Not the outline of a mask.** One closed curve does not tell you which part is mesial, which is
  cervical, or how well each part is supported. Clause 3 asks for four boundaries; a mask gives one
  undifferentiated loop, and at an interproximal contact that loop is two teeth's shared boundary
  drawn twice.

**What the box is allowed to do, and nothing else:** it is a search window and a row-axis estimate.
Both are geometry, not measurement. No number is read off a box. Today width = box width, which is
the thing clause 5 names.

Three rules the method enforces, each one visible in the code:

1. A boundary is a curve with a support count, a residual and a contrast value. Below threshold it is
   `not_found`, and the contour is `not_established`.
2. **Priors veto, never fill.** Shape and proportion checks can reject a contour. No code path draws a
   boundary the image did not supply. The ratio polygon still exists as a *diagnostic*, printed in its
   own labelled column, and it is never measured.
3. Every printed number carries the boundaries it came from. A width with a missing mesial boundary is
   not printed at all.

## 2. (b) Each of the four boundaries, from image evidence

Work happens in a rectified patch per tooth (row angle from the box centres), so mesial and distal are
vertical searches and incisal and cervical are horizontal ones.

| Boundary | What the image shows | What is measured | It abstains when | The prior's only role |
|---|---|---|---|---|
| Mesial and distal (one shared curve per contact) | a luminance trough and a gradient ridge where two crowns meet, enamel-bright on both sides, a darker incisal embrasure | per-column score S(u) = gradient + trough depth across the contact band; peak SNR against the band's robust noise; then per-row peak positions fitted as a line with slope <= 0.4 and >= 60% row support. One curve, given to both teeth | SNR < 4; row support < 60%; no enamel-bright pixels on one side (no neighbour); or, at the outer ends and at a diastema, tooth-to-background contrast < 0.10 | none |
| Incisal | enamel ends and something darker or differently coloured begins (cavity, lower lip, lower teeth) | per-column falling edge in the lower third, robust quadratic fit, >= 70% columns supporting, residual MAD <= 1.2 px | the edge is behind the lower lip (no contrast) or fewer than 70% of columns agree (a ragged edge is not a boundary) | a curvature bound, used to reject a fit, never to extend one |
| Cervical / gingival | enamel ends and **gingiva** begins, and gingiva differs in chroma (red over green), not only in brightness | per-column rising edge with a gingiva-likeness check above and an enamel-likeness check below, robust quadratic fit, concave-up | no gingiva-like pixels in frame above the crown ("margin not in frame") or support/contrast below threshold ("margin indistinct") | the sign of curvature (the margin dips interproximally) is a veto only |

Each of the four reports method, support, residual MAD, contrast and endpoints, for every tooth,
found or not. That is what makes a refusal auditable instead of a shrug.

## 3. (c) How the app knows the contour is absent, and says so

Per tooth: `not_detected` (no box) -> `detected_not_contoured` (box, one or more boundaries missing)
-> `contoured` (4/4 and every gate passed). `contour_rejected` is the fourth state: 4/4 found, a
validation gate failed. **Only `contoured` carries a measurement.**

Four gates, in order:

1. **Boundary evidence**, per side, as in the table above.
2. **Continuity**: the four curves must meet within 2 px. Independently fitted curves that do not
   meet are a sign one of them is wrong, so this fails rather than trimming silently.
3. **Shape**: a simple polygon (no self-intersection), positive area, fill fraction inside the box
   between 0.40 and 0.95.
4. **Plausibility**: width/height ratio 0.45-1.15, solidity > 0.90.

Gates 3 and 4 are vetoes: failing removes the measurement, passing adds nothing. That asymmetry is the
whole point of clause 3's closing line.

On failure the app prints clause 5's sentence verbatim, then the named cause from a closed list, for
example `gingival margin is not in the frame (covered by the upper lip)`. The list is closed because
"could not be identified" with no reason is the behaviour he rejected.

Why "absent" is knowable rather than a low confidence: the contour is not the thing being judged. The
four boundaries are, and each has a support count and a residual, so absence is a fact about the pixels
(no ridge above threshold), not a small number on a polygon. A contour with three found sides is not
drawn at all: not dashed, not drawn with a guessed side. And because the ratio polygon is computed on a
separate labelled path, the screen can always show what the prior *would* have claimed without that
claim ever entering a measurement.

## 4. (d) The comparative harness, built before the method

`research/clause3/run.ts`.

**Inputs are frozen before either method runs:** the frame pixels, and one set of boxes. The box source
is printed on every row (`fixture`, `segmentTeeth`, or `detectEdges`), and the harness asserts both
columns received byte-identical boxes. Comparing contour logic on different boxes would measure the
detector instead.

**Column A, existing.** Box width and box height as the measurement, plus the app's own proposal
polygon with the `src` label `proposeOutline` gives it. Status is always "measured", because that path
has no way to abstain. The polygon comes from the app's function, not from my reconstruction of it.

**Column B, contour.** The four-boundary table (found / not found, support, residual, contrast), the
contour status, width and height with uncertainty from the fit residuals, or clause 5's sentence plus
the named cause.

**Printed per frame, per tooth:** FDI, box, A's claim, B's four boundaries, B's claim or refusal, and
the delta where both have a number. Then a frame summary and a corpus summary: teeth boxed, teeth A
measured, teeth B certified, teeth B refused by cause, and **the count of teeth where A prints a number
and B found no boundary at all**. That last count needs no ground truth: it is a disagreement about
whether a measurement exists, which is the claim he cares about.

**Guard assertions** (`script/test-clause3-harness.ts`): both columns for every frame and tooth;
identical boxes to both; no B width unless all four boundaries are found and validation passed; the
refusal sentence byte-identical to clause 5; the word `synthetic` on every frame heading; and a frame
with no boxes printing "no comparison possible" instead of a win.

**Test matrix** (clause 7): 15 synthetic frames x 6 teeth covering distance, lighting, tooth shape,
rotation, crowding, interproximal contact, occlusion, gingival morphology and focus, each with exact
boundary geometry known by construction. Real clinical frames drop into the same folder with the same
JSON schema; until they exist the harness prints `clinical frames: 0`.

**What it can conclude:** whether the two systems disagree about which teeth are measurable, and how
far each lands from known geometry on synthetic frames. **What it cannot:** anything about a patient.
Synthetic geometry is not clinical accuracy, and the harness prints that line above its own summary so
a screenshot cannot travel without it.

## 5. Tonight's numbers

Scope: **15 synthetic frames, 90 boxed teeth, 0 clinical frames.** Nothing in this section is
clinical accuracy. There is no annotated clinical photograph in this repository
(`docs/annotation-protocol.md`: "No contour-level annotations yet; border points only"), so the only
truth available is the geometry the frame generator drew. A number that matches drawn geometry
proves the code recovers a known outline; it says nothing about a patient.

Reproduce with:

```
tsx research/clause3/run.ts                 # prints both columns, writes out/
python3 research/clause3/compose_overlays.py  # burns the colour key into the overlays
tsx script/test-clause3-harness.ts          # 17 guard assertions on the harness itself
```

### Coverage

| column | printed a number | refused |
| --- | --- | --- |
| A: box width/height (the app today) | 90 / 90 | 0 |
| B: contour from image evidence | 65 / 90 | 25 |

**25 teeth carry a number from A and no contour from B.** That set is the whole point of the
exercise: on those teeth the application currently prints a measurement it did not find. Ten of
the 25 are crowns whose cervical third is behind a lip, where A still reports a height from the
box and B declines.

### Why B refused, by cause

```
10 x gingival margin is not in the frame (the tissue above this crown is lip, not gingiva)
 3 x interproximal edge not continuous on the mesial side
 2 x interproximal edge not continuous on the distal side
 2 x no interproximal edge above threshold on the distal side
 2 x no interproximal edge above threshold on the mesial side
 2 x no boundary evidence on the distal side
 2 x no boundary evidence on the mesial side
 2 x the visible crown is too small to search
 1 x interproximal edge too oblique on the mesial side (slope -0.60)
```

Every refusal names a side and a reason. None says only "could not be identified". The clause 5
sentence is printed under each of them, byte for byte.

### Error against the drawn geometry (median absolute, px)

| | width | height | n |
| --- | --- | --- | --- |
| B contour | 1.5 | 2.0 | 65 |
| A box ratio | 1.4 | 1.5 | 90 |

Read this honestly: **on these frames the box ratio is not less accurate than the contour, and is
slightly better on height.** That is expected. The synthetic teeth were drawn at proportions close
to the ratio A assumes, so the assumption is nearly true by construction and there is little for a
traced outline to win. The difference between the two columns is not accuracy on well-behaved
teeth; it is that A prints a number on the 25 teeth where the pixels do not support one.

A real photograph is where the ratio assumption stops being nearly true (crowns of different
heights, tilted axes, recession, wear), and this corpus cannot show that. Until annotated clinical
frames exist, the honest claim is: **B measures only when it finds the boundary, A measures always,
and on frames drawn to A's own assumption the two agree.**

### The box is a window, not the measurement

The mechanical test that separates the two: widen every box by 20% and re-measure.

| | shift in measured width |
| --- | --- |
| A, box-derived | 13.4 px, i.e. the full 20% |
| B, contour-derived | 1.9 px worst case, 2.8% of a 67.5 px tooth, over 5 teeth |

B's residual movement is the box acting as a search window: the window moves, the ridge found
inside it moves a little. It is bounded and small; it is not zero, and the harness asserts under
4% rather than under 1 px so the assertion does not overclaim.

### Visual record

`research/clause3/out/<frame>-overlay.png`, one per frame, each carrying its own colour key and
the not-clinical line. Red box, blue A polygon, green accepted contour, orange rejected contour,
cyan the drawn truth, and a four-tick row per tooth showing which of M, D, I, C were found.

On `01_base` the green contour sits on the drawn crown edge and the blue A polygon sits inside it,
consistently short on all four sides. On `11_occluded_cervical` and `12_gingiva_hidden` no contour
is drawn, the cervical tick is red on every tooth, and the reason printed under each tooth names
the lip.

## 6. Not done, and why

- **`detectEdges.ts` is on `luminultra/panel-wiring`, not on `appjet`.** I first read the remote
  as having one branch and reported the detector unreachable; that was wrong, and it was wrong
  because I checked `appjet` and generalised to the remote without running `git ls-remote`. The
  remote has 15 heads. The harness now sits on `luminultra/panel-wiring` at 9dba6f7 and imports
  `client/src/lib/detectEdges.ts` directly. Section 5b is the re-run at that base.
- **No clinical ground truth**, as stated at the top.
- **The gates were tuned on these 15 frames.** I wrote the method while looking at this corpus, so the
  65/90 contoured rate is an in-sample number, not an out-of-sample rate. The guards test mechanics
  (a number only when four boundaries were found, the sentence, the box test), not generalisation.
- **No repeat capture.** One frame per condition, so there is no test-retest number: I cannot say how
  much the contour moves between two photographs of the same tooth.
- **Pixels, not millimetres.** The generator knows `pxPerMm` and the harness reports px. Nothing here
  validates a px-to-mm scale against a real reference (a known-width ruler, a crown of known size), so
  no millimetre claim is made.
- **Nothing pushed.** This environment has no credentials for the repository; the work is delivered as
  a bundle and a patch on top of `appjet`.

## 5b. At the base the app is actually being built on (`luminultra/panel-wiring`, 9dba6f7)

Provenance: live run, `tsx research/clause3/run.ts --detector detectEdges` and
`tsx research/clause3/probe_real.ts`, at commit 9dba6f7 with the harness rebased on it. Gates
unchanged from the run in section 5; nothing was re-tuned for the new tree.

**Column A is now the application's real detector.** `detectBoundaries(pixels, w, h)` from
`client/src/lib/detectEdges.ts` supplies the boxes, and both columns receive those same boxes.

| | at `appjet` (fixture boxes) | at `panel-wiring` 9dba6f7 (detector boxes) |
| --- | --- | --- |
| blocks the detector returned | not run, the file is absent | 155 over 90 drawn crowns |
| count matches the crowns present | n/a | no, on all 15 frames |
| A printed a number | 90 / 90 | 155 / 155 |
| B contoured | 65 / 90 | 7 / 155 |
| B refused, cause named | 25 | 148 |
| B width error, canvas px, median | 1.5 | 1.3 (n=7) |
| A width error, canvas px, median | 1.4 | 20.5 |
| A height error, canvas px, median | 1.5 | 26.7 |

Two things are being measured at once here and they must not be merged.

1. **The detector's blocks are not crown boxes on these frames.** On `01_base`, where six crowns
   were drawn, it returns eleven blocks: two 4 px wide slivers, one block with a NaN row, and blocks
   120 px tall where the drawn crown is 80 px, so it is reading crown plus what lies below the
   incisal edge. A's own error against the drawn crowns goes from 1.4 px to 20.5 px, which is the
   box, not the contour, moving.
2. **My method assumes the box hugs the crown.** Its search windows are fractions of the box, so
   with blocks 40 px too tall and slivers 4 px wide it refuses almost everything. B's 7/155 is not
   a placement and not a correct result; it is my method declining boxes it was not built for, and
   the causes name which window failed.

The sliver and NaN behaviour is **not only synthetic-frame behaviour**. Running the same detector
over the photographs that are actually in this repository (`img0.png` to `img7.png` and
`client/public/samples/img0.png` to `img3.png`, all 192x128) returns 6 to 9 blocks per image, and
every one of the twelve includes a NaN block and at least one 4 px wide sliver. That is a
build-order item A finding, for the build agent, with the block lists printed by
`research/clause3/probe_real.ts`. It is not mine to fix.

What this does not establish: whether those blocks are the right crowns on a photographed arch. I
have not hand-checked a real frame, and there is no annotated clinical ground truth to check
against. Until that exists, the detector's count on a real photograph is unverified either way.

### One contour per crown, centroid inside the crown

Live run, `tsx research/clause3/run.ts` at 9dba6f7, fixture boxes:

- contours printed: 65 of 90
- centroid inside the box it was given: **65 of 65**
- centroid inside the crown the frame was drawn from: **65 of 65**
- no contour had a centroid outside its own outline, and none was adjusted to make it so

The second test uses the four drawn curves as bounds at the centroid's own row and column, so it
needs a drawn crown; on a photographed frame only the box test can run, and the line says that
rather than passing silently.

The count line names the refused crowns in the same breath as the count, because "5 of 6" alone
reads as a miss:

| frame | printed | refused crown, and why |
| --- | --- | --- |
| `01_base`, `02_far`, `03_near`, `06_rot8`, `07_rot15`, `09_contact_strong`, `14_thin_gingiva` | 6 of 6 | none |
| `04_side_light` | 5 of 6 | 12, gingival margin is not in the frame (the tissue above this crown is lip, not gingiva) |
| `08_crowded` | 5 of 6 | 23, interproximal edge not continuous on the mesial side (support 0%) |
| `10_diastema` | 5 of 6 | 11, interproximal edge not continuous on the mesial side (support 0%) |
| `13_shapes` | 5 of 6 | 21, interproximal edge not continuous on the mesial side (support 0%) |
| `15_defocus` | 2 of 6 | 13 no boundary evidence on the distal side (trough 0.08, step 0.03); 11 interproximal edge not continuous on the distal side; 21 the same at 54% support; 23 no boundary evidence on the mesial side |
| `05_dim` | 1 of 6 | 13, 11, 21, 22, 23, the interproximal reads below SNR 4 on a dim frame |
| `11_occluded_cervical` | 0 of 6 | five of them the lip, one too oblique on the mesial side |
| `12_gingiva_hidden` | 0 of 6 | four the lip, two with a 37x3 px visible crown |

### The hand check, which is not done

`out/handcheck-sheet.png` is the artifact the acceptance criterion asks for: three frames at the same
scale, the printed count under each. `out/handcheck-record.md` carries two separate annotator columns
and they are **empty**. Filling them in from the code would defeat the check, so the criterion
"hand-checked overlays across at least three frames from at least two people" is **not met**, and
that file is the evidence that it is not met yet.

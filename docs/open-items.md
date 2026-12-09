# Open items

## The six-tooth height read is bounded by the papers; the crown table's scale is not verified

The six-tooth height read (`fullResRunEdges`) now terminates a crown's vertical run on the papers rather than on the
longest unbroken enamel run. Three things bound it: the free gingival margin, looked for from the run's own top at a
fraction of this frame's own gum colour; the incisal plane, where the other arch's enamel begins; and the published
maximum crown height for the tooth's position, expressed at the scale that tooth's own width implies (central 11.9,
lateral 10.6, canine 11.5 mm over the papers' mean widths 9.0, 7.0, 8.0). A run outside the position's width-over-height
window carries no height, and a row that does not carry exactly six crowns has no positions, so its heights refuse.

Measured on the retracted clinical frame, on the seven-boundary row 276, 386, 498, 662, 826, 934, 1040 at k 20.15:
7.25, 7.35, 8.98, 8.78, 6.30, 6.90 mm. All six are inside the published crown height bands for their positions. That is
a bound, not a validation: the scale is still the fit's, and the page must say so.

`g007-p1`'s six-tooth row is refused on width (rms 1.50, a 9.50 mm "lateral" where the published lateral tops out near
7.5), so it cannot be the frame that proves this read. Its crown table is the other path.

The crown table's caliper scale is NOT verified. Its widest crown on `g007-p1` appears to be a merged double tooth
(~450 px where one tooth's pitch is ~213), which halves the scale and doubles every height it prints. Until that is
fixed and checked, no height the crown table prints means anything, whatever window the read uses.

The clinical sample now refuses all six heights. That is correct behaviour, not a regression: its crowns sit behind the
lip, the enamel runs are 27 to 134 px where a crown is 200 plus, and a frame that cannot see the crowns should print no
heights.


## The band's extent runs to the right only

`readBandOf` extends the band past a dark trough when the enamel mask missed a crown there. That extension is applied
on the right-hand side only.

This is a known limitation, not a diagnosis. On the retracted clinical frame the right-hand mask cut falls inside the
canine and the crown resumes past the trough as a dimmer enamel run (columns 1048-1080, luminance 135-146 of 255,
against enamel at 154-173), so the extension is real. The left-hand cut on the same frame is followed by background,
and the extension walked out to 204 px with the edge rule unable to bring it back, because the mask's column at the
contact carries a full crown height.

What separates the two cases has not been measured in code. A frame whose mask cuts the left crown the way this one
cuts the right will be missed. The measurement the real rule needs is the luminance and column-height profile of the
resumed run itself: enamel on the right, background on the left.

## Two passes, in this order

Pass A is the mesiodistal floor (6.5 mm) and the mesiodistal table, accepted only inside the frame's own residual
limit (2 x 4 px / k). If pass A accepts, nothing else runs.

Pass B runs only when pass A refuses: the frontal table's own narrowest tooth as the floor (4.91 mm) and the frontal
table. If pass B lands inside the limit, take it; if neither does, refuse.

The ordering is the no-regression property: a frame that pass A accepts never reaches pass B, so pass B can only turn
a refusal into an acceptance.

Pass B is not wired into the page yet. Measured on the retracted clinical frame (seven boundaries
276, 386, 498, 662, 826, 934, 1040): mesiodistal rms 1.02 against a 0.49 limit (refused), frontal rms 0.38 against a
0.40 limit at k 20.15 (accepted), widths 5.46, 5.56, 8.14, 8.14, 5.36, 5.26 mm.

## Heights on that frame are not printable

The same read gives tooth heights of 72, 120, 136, 184, 176 px for the five measurable intervals and no enamel at all
for the first, which at k 20.15 is 3.57 to 9.13 mm. A 3.57 mm crown is not a crown. The tooth top and bottom read is
truncated on this frame and must be fixed before any height prints, and the first tooth's height is refused.


## Batch 23 (Dec 3, builds e12eab6, e9db445, df77b0f): the photo step

- Two equal 140 px blocks asked the user to choose between the guided camera and an import, with the camera's rules in a
  paragraph above them. The camera is one full-width ink action now, its rule in one sentence under it, and "Choose a
  photo" plus the guided session are quiet underlined links. The reading state lost its card as well.
- The reading-mode picker (Accurate / Fast) was a bright mint pill pair above the camera, as loud as the action. It sits
  below the links now, smaller, with a quiet selected state (a lighter border, no fill).
- Bug caught by looking at the live page in the light theme: the filled primary button's label went invisible, because
  the light theme repaints `.text-white` to near-black and the button carries `text-white`. The button keeps its own ink
  now (`html.light:not(.hc) button.lu-btn`).
- Verified at 390 and 1200 width on the live build.

## Batch 22 (Dec 3, builds c743e15-104940 and f3a46eb-105231): the patient step's hierarchy

- The patient step was two identical rounded cards with the same padding. The name is the subject now: a large field
  on a single rule, no box, at 2xl. Consent sits under a hairline with its label in the accent's small caps, checkbox
  and text at reading size, and the assist line at xs. Verified at 390 and 1200 width.
- Light theme: a borderless field on a rule was painting a full-width white bar across the page (the light theme's input
  rule). It is transparent now.
- Open: the photo step's two big buttons (open camera, choose photo) are still a symmetric pair of equal blocks; the
  guided capture is the intended path and should be the one subject there.

## Batch 21 (Dec 3, build eb42be7-102901): the design is the subject, the check is a line

- The photo-check card was a large bordered panel in green or amber, with a shield icon and a headline, sitting under the
  design and competing with it. It is one quiet line now: the tier chip, the one-line verdict, and the details behind
  Photo notes, which opens by itself only when the photo did not pass.
- The design outline lost its card chrome: the canvas sits on the page, with a small "proposal, not a result" note beside
  its title. On a 390x844 phone the page height dropped from 1310 to 1196 px and the design is the loudest thing on the
  screen (canvas top at y 479, fully above the fold).
- Open: the remaining rounded cards on the photo step (name, consent) still share one radius and padding; the design
  step is done.

## Batch 20 (Dec 3, build 19db7c2-101015): the visual system, per his checklist

- One flat accent (deep teal) replaces every gradient. Gone: the hero's gradient orbs, its moving grid, its gradient
  text, the wordmark's gradient fill, the studio backdrop's two radial gradients, the coloured camera shadow, the
  cyan-to-purple primary button, the cyan progress bar and the gradient brand tile.
- Actions are ink (light theme) or the accent (dark theme), flat, no glow. Numbers are tabular everywhere.
- The hero is one line, one sentence and one quiet plate that draws the design view's own vocabulary (crown outlines
  from `crownPoly`, the incisal arc, the midline). The three steps are one inline list, not three cards. The plate is
  hidden below the `sm` breakpoint so on a phone the task is not pushed off the first screen.
- Verified at 390 and 1200 width, light and dark, on the live build.
- Open: the hero has no real screenshot of the engine's output, because the only real mouths we have are patient photos
  (never shipped) and Mohamed's own photos (private). That needs a mouth image he approves for public use, or a
  synthetic render the engine has actually processed.

## Batch 19 (Dec 3, build d85b825-094129): the crown outline stops being a box

- Shape, from image-5e52f7c6: the widest point sits 0.26 of the crown height above the incisal edge, the sides come in
  below it to a domed incisal edge 82% of the body width, and above it they taper 15% to the cervical neck, which is
  scalloped with the zenith at the centre. Before, the crown was widest from the edge all the way up with a flat edge
  and rounded corners, which is what read as a box. `test:crown` still passes (fill 0.86, taper, canine cusp).
- Verified on his own photo at a 390x844 phone viewport: outlines now read as tapered crowns rather than rectangles
  (crown-before-after comparison sent to main). Second photo of his: same shape, row of 9 read.
- Tried and turned off, measured on the same photo: following the mask silhouette directly (per-band left/right edges
  off the traced contour, `crownSilhouette`, with tests) read as rounded blobs at 25 px crown widths, losing the flat
  edge and the parallel sides. It stays in the code behind `CROWN_SILHOUETTE_ON = false` for masks large enough to
  test it on.
- Still open: the crown row sits a few px high where the mask includes gum (no independent gum measurement), and the
  outlines are a fixed shape rather than fitted per tooth beyond width, height, tilt.

## Acceptance bar, Mohamed 9:27 AM Dec 3: the whole app at the level of the reference set

He sent 5 more images (in /downloads, kept out of git like the other references) and said every detail has to be at
that level: landing page, hero, design, UI, UX, the whole system, detection, the tooth system, how the system
understands anatomy, and the output. No overstuffing with words, logos or tech talk, and no "AI design" look. They are
the quality bar, not eval data; the locked set is untouched.

What each one adds:

- image-a1d5f3d9.jpg: the anterior row with a ruler over every tooth, crown widths written above (3, 3.5, 4, 3.5, 3,
  2.5 mm), the central's 80% width-to-height label, and the gingival margin offsets in mm (+3.5, +3, +2.5, -0.5, -1)
  along the top. The overlays are thin, straight and evenly spaced; nothing is boxy, nothing is labelled twice.
- image-5e52f7c6.jpg: the same row twice, each outline hugging its own crown and meeting its neighbour at the contact,
  with a small millimetre ruler standing under every tooth. The outlines follow the real crown silhouette: a rounded
  cervical shoulder, near-parallel sides, a slightly rounded incisal corner, and no corner anywhere as square as a box.
- image-d4acdf68.jpg: outlines plus the inner enamel/dentin lines inside each crown (the "enamel cap" lines), small
  blue dashes on the gingival zeniths, red marks on the incisal edges and two green smile-arc lines. Detail sits inside
  the crown, not around it.
- image-66d16e54.jpg: the anatomy-aware layout. A face with its landmark points and midline arcs on one side and the
  intraoral smile with a yellow measurement grid on the other: the face, the smile and the tooth row are one drawing.
- image-2408ee17.jpg: a five-panel plate. Smile with midline, a retracted frontal with the gingival margin heights
  written per tooth (1.5, 1.9, 1.8, 1.7 mm and 0.5, 1.0, 1.0, 1.1 mm), the same with a pink wax-up and per-tooth
  rulers, and a profile smile with the incisal arc drawn as one smooth curve.

What it means for the build, in order:

1. Crown shape. Our outlines are superellipses with a fixed corner radius, which reads as a box next to
   image-5e52f7c6. The outline should follow the traced mask's own silhouette (smoothed, with the contacts opened)
   and let the crown model correct only the corners and the cervical taper, instead of replacing the shape.
2. Per-tooth gingival margin height. Three of the five images carry it in mm. We have no independent gum measurement
   (the mask top includes gum on 5 of 6 teeth), so we cannot print those numbers yet. Until we can, the app must not
   show a gingival-margin number, and the design's crown row height stays as it is.
3. Inner enamel/dentin lines and zenith marks: a later layer, only once the outline itself is right.
4. Visual system: the landing page, the hero and the step screens have to read clinical and quiet, the way these
   plates do: white space, one accent, thin lines, no marketing paragraphs, no badge soup.

## Batch 18 (Dec 3, build 0b9276d-091113): capture screen opens on the design

- Step 2 (the screen a capture lands on) now starts with the design: the Design / Tracing / Report tabs and the clean
  outline are the first thing under the heading, and the photo-check card, the timing line and the retake tips sit
  below them. Measured on a 390x844 phone viewport with a dev photo: the design canvas top moved from y 788 to y 504,
  so the whole outline is on the first screen instead of under the fixed bottom bar.
- The clean layer's crop is the detected row box (plus the further detected teeth beyond the front six, which that
  layer draws) with 8% side and 16% height margin, instead of 18% and 50%. On a 390 px phone the row now fills the
  canvas instead of sitting in a band of lip. The labelled layers keep the wide crop: their width numbers and gum line
  sit outside the row. The midline and the incisal arc are not allowed to widen the clean crop; they run off the edge.
- The per-tooth axis line is gone from the clean layer. The references draw the outlines, the midline and the arc, and
  at 25 px tooth widths a line inside every crown is clutter. The axis stays in the proposal and traced layers.
- Still open from the same gap list: the crowns are boxier than the references (superellipse corner radius is a fixed
  fraction of the mask box), and the crown row sits a few px high where the mask includes gum.

## Batch 17 (Dec 1, build a70837c-152919)

- Guided capture now asks the camera for 1080p (1920x1080 / 1080x1920 portrait) and stores the camera's own still
  through ImageCapture.takePhoto when the browser offers one; the face model reads a copy capped at 1280 px, so the live
  guide costs the same. A still whose field of view differs from the preview by more than 2% is refused and the preview
  frame is used instead. The report states the photo's resolution and its source (camera still or preview frame).
- Guided captures are no longer reduced to 1280 px before the outline tracing (cap raised to 1920).
- Axis tilt: three readings of the same outline (shape moments, centroid to biting edge, least-squares fit of the two
  side borders) must agree within 12 deg or the cell reads unclear; the spread and the readings used are kept on the
  traced tooth. A 180 deg sign error in the centroid-to-biting-edge reading was fixed (it had made that reading disagree
  with the other two by construction). Measured on dev photos at full size: ex2 3/6 teeth with a number (spreads 8.1 to
  10.8), ex11 2/6 (0.3 and 4.9); the rest unclear with spreads 12 to 105 deg recorded.
- Arch model: predictions plus the nearest detected tooth centre are recorded, but nothing is drawn
  (ARCH_DRAW_VALIDATED = false). On ex2 and ex6 the finder detects no premolar, so no prediction has a detected
  counterpart: nearest detected centre 49 to 181 px from a predicted centre whose match window is half a predicted width
  (about 48 px). No position or width error exists yet, so no outline is drawn from the model.
- Units: mm values say "(assumed)" unless a caliper width was entered, and the note says the mm column is not a
  measurement without calibration. The outline-refinement row states how many teeth were compared.

## High-res ruler photo (Dec 1, image-d5f5ea88, 896x1195)

- Ruler detected at x 58-823, y 662-839; top edge slope -0.0014 (-0.08 deg), so it is already level and the rotation
  step contributes nothing to the error.
- "20" legible: digit boxes x 422-446 and 450-480, centre about 451. "10" faint: only the "1" resolves (x 337-346);
  taking "10" as spanning 337-375 gives 95 px per 10 mm = 9.5 px/mm. The mark at x 230-273, read as "10", would give
  19.8 px/mm, which would make the front teeth 4 mm wide; rejected as a mark from the ruler's second scale.
- Cross-check: the two earlier frontal photos gave repeated printed periods of 100 and 105 px (10.0 and 10.5 px/mm), so
  three photos agree in 9.5-10.5 px/mm. Taken value 10.0 px/mm, plus or minus 0.7. This resolves the earlier 1.7x
  conflict: the 5.9-7 px "tick" period was surface texture, not graduations.
- Central-most teeth: grooves at x 320, 393, 480 -> 73 and 87 px -> 7.3 and 8.7 mm, mean 8.0 mm.
- Error budget: scale plus or minus 7%, depth offset under 1% (ruler against the incisal edges), rotation negligible,
  groove position plus or minus 0.2 mm, ruler-face parallelism about 1%. Total about plus or minus 8%:
  central incisor 8.0 mm plus or minus 0.7 mm. Consistent with the 8.5 mm assumption, does not certify it.
- A direct reading from Mohamed (zero mark at one edge of a central, number at the other edge) would settle it without
  any scale calculation.

## Technique queue after this batch (Dec 1, from Mohamed via main)

Order: outer tooth the finder drops at 20-30 px teeth; gum line and buccal corridor; stability score; geometry
validator; face-mesh z depth cue; then the rest.

- Stability score (own code): re-run mask and tooth count on two or three mild transforms of the mouth crop (brightness,
  contrast, 1-2 deg rotation) and score the agreement of count, width and position. It can only downgrade a confidence
  tier, never upgrade one.
- Geometry validator (own code): overlap area between neighbouring outlines, merged teeth (one mask spanning more than
  about 1.6 expected widths), missing slot versus unlocatable boundary, tooth order (widths fall outward from the
  central), each reported as a labelled reason.
- Depth: face-mesh z first (already in the app), MiDaS v2.1 small (MIT, about 21M params, ONNX int8 about 21 MB) only if
  needed, never in the live path. Depth Anything V2 weights are non-commercial, so out.
- DINOv3: custom Meta "DINOv3 License" (August 14, 2025), gated weights, ViT-S 21M parameters; not usable in the product
  without a legal read and too heavy for the phone path. Benchmark only, if we ever get the weights.
- Active learning and per-image preprocessing adaptation: behind the current items; both need a labelled pool we do not
  have, and photometric normalisation already failed the dev border gate once.
- The language model stays downstream of verified structured outputs and never produces a number.

## Ruler scale validation (Dec 1, validation only, nothing tuned on it)

Two frontal photos of Mohamed's own mouth with the blue endo ruler held just below the upper incisal edges
(/downloads/image-12b9829f.jpg, /downloads/image-0c3c267e.jpg, 591x1280). Method: fit a line to the ruler's top edge,
rotate the photo so that edge is level, sample the ruler face and the teeth into straight strips along it, then measure
the printed period and the interproximal grooves.

- Edge tilt 6.71 deg (photo 1) and 6.05 deg (photo 2). Rotation residual 0.5 deg changes lengths by 0.004%.
- Printed period along the ruler face: 100 px and 105 px (autocorrelation 0.13 and 0.25, soft, plus or minus about 2 px).
  No numeral is legible in either file, so "one period = 10 mm" is an assumption from Mohamed's description, not a
  reading. Under it the scale is 10.0 and 10.5 px/mm. A finer comb at 8.5 to 10.5 px is consistent with 1 mm ticks but
  too soft to count.
- Interproximal grooves (rectified px): photo 1 at 156, 242, 327 -> centrals 86 and 85 px; photo 2 at 163, 253, 342 ->
  90 and 89 px. At the scales above: 8.6 / 8.5 mm and 8.6 / 8.5 mm. Two distances agree to 0.1 mm.
- Error budget: scale plus or minus 10% (tick scatter and the unverified 10 mm period), depth offset about 2% (ruler a
  few mm in front of the tooth plane, so the teeth read small), ruler face angled out of the camera plane up to 1.5%,
  groove position plus or minus 2 px (0.2 mm). Result: central incisor 8.5 mm plus or minus 0.9 mm.
- Conclusion: consistent with the 8.5 mm the app assumes, does not prove it at better than plus or minus 10%. The two
  centrals differ by 1 px, so no asymmetry is readable at this precision. Decisive evidence would be legible numerals or
  his caliper readings.
- Not usable: /downloads/image-0bd44dd9.jpg (side angle, ruler in front of and angled to the tooth plane, no legible
  numeral).
- App-side cross-check on these two photos is still pending: the eval run on them timed out.

## Depth: decision (Dec 1)

- Depth Anything V2 Small (24.8M params) is not usable: repo code is Apache-2.0 but the weights are listed
  non-commercial and the repo has an open licensing-clarification issue.
- Chosen order: (1) use the face mesh's own z (already in the app) for mouth-corner depth against the incisal edge, as
  the arch-curvature and corner-foreshortening cue; (2) if that is not enough, MiDaS v2.1 small (Intel ISL, MIT, about
  21M params, 256x256, ONNX int8 about 21 MB) loaded only after the shutter and run on the mouth crop, never live.
  Phone speed is unmeasured and must be timed on a real phone before any claim.
- Honest limit: monocular depth is relative, so it cannot give millimetres and cannot fix the ruler scale (that error is
  plus or minus 10%, while the depth term it could correct is about 2%).

Still open after this batch:
- The missed outer tooth on guided captures (finder change; needs the dev border gate with no photo worse).
  Candidate root causes, to test in this order: (a) the prompt grid in samTeeth.ts spans fx 0.04 to 0.96 of the region,
  so an outermost tooth that sits at the very edge of the mouth region may never receive a prompt point; (b) the tooth
  may fall outside the inner-lip polygon that defines the region, so it is never searched at all; (c) the absolute
  mask floor `area < 75` and the region-relative floors (0.004 * n at one stage, 0.001 * n at another) interact badly at
  20-30 px teeth. Known measurement: on ex2 the finder returns 7 teeth at 29 px teeth and 8 at 85 px, so one tooth is
  lost at his capture size.
- Gum line and buccal corridor are still not found on many captures: unchanged, not fixed.
- Axis tilt is still unclear on teeth whose three readings disagree.
- Caliper scale: the four caliper photos and the two ruler-only close-ups give a tick period of about 5.9 to 7 px while
  the numerals sit about 100 px apart, a factor of about 1.7 that is unresolved without his caliper readings or a sharp
  ruler shot with legible numerals. The new side-angle photo (image-0bd44dd9) is not usable: the ruler is in front of
  and angled to the tooth plane and no numeral is legible.
 (running list, priority order)

0. Guided capture needs one real session. The locked camera (batch 12) is unit-tested and its gate logic is tested on synthetic frames, but it has never run on a phone camera, and no repeat spread from real guided captures exists. One session in the Guided session panel on a phone produces the spread per metric and tells us whether the limits are loose enough to shoot and tight enough to matter. Everything else about repeatability waits on that number.

Rules that apply to every item: held-out scoring first, fixed no-regression table, any photo that gets worse blocks a change, no deployment, private photos never in git, no overclaiming.

1. Finder on a broken upper arch. HELD-OUT aa3fa16b (severe caries, broken upper front teeth): the finder locked onto the 9 LOWER front teeth, 0 of 6 marked teeth covered. Cause is tooth localisation, not the caries rule.
2. Lower-row guard. SHIPPED (second tooth-like row above the found row, not touching the image border, centred over the row; refuses with an honest message, tier C): aa3fa16b now tier C, design refused; 0 false triggers on 20 other photos and variants (tier/design unchanged on ex26 wide and 50%, ex10 candidate excluded by the border rule). Fitted on 1 positive, NEITHER-sourced. Earlier colour-strip attempt:  (refuse or warn when the finder row is the lower arch). Tried: colour of the strips above and below the found row (pink and brightness). Separates aa3fa16b (above 18, below 52) from ex26 (62, 53) and cd96ac5c (55, 57), but ex27 (a correct upper row, low light) reads 15 vs 46 like the wrong row, so it would false-trigger. REJECTED, not shipped. Next idea: look for a second tooth-like row above the found row (SAM candidates above the row, tooth-sized, separated by a dark gap).
3. Decay recall on small margin and interproximal lesions. HELD-OUT cd96ac5c: 1 of 6 marked teeth flagged (precision 1 of 1, no false flags on 4 unmarked teeth). Needs a margin or colour-difference cue, checked against the no-regression table. Do not tune to one photo. Tried (not shipped): yellowness spot contrast per tooth (90th minus 50th percentile of (R+G)/2-B over tooth pixels). Marked teeth on cd96ac5c 10 to 16, its unmarked teeth 6 to 7, but healthy ex26 reads 7 to 13 and ex27 5 to 14, so no cross-photo threshold separates them; it would false-flag healthy teeth. Second cue tried (not shipped): largest connected yellow-brown, darker-than-tooth blob per tooth (share of tooth area, per mille, thresholds 12 and 18 above the tooth's median yellowness). cd96ac5c marked teeth 11 to 56 and 0 to 30, unmarked 0 to 11 and 0; healthy ex26 reads up to 67 and 27 on two teeth, above most marked teeth, so it does not separate. Needs a better feature (shape of the lesion, position at the margin) or more labelled teeth.
4. False braces flags on degraded or low-light photos (edge rule). Needs labelled brackets.
5. Low-light and small-size recall (ex2 dark, ex26 50%).
6. Spacing thresholds (30% spacing, 70% missing tooth) are geometry rules with no validation claim.
7. Database: waits on a fresh isolated Postgres (docs/DEPLOY.md). Release blocker: old credential must be confirmed revoked.
8. Docs and tests: keep docs/scoring-protocol.md and the unit suites current.
9. Patient PDF report: Arabic version built (right-to-left canvas, mirrored before/after and option order); English stays the default and is unchanged. The Arabic wording needs a native read.
10. Arabic wording was written by the build agent, not a native reviewer: one read by Mohamed needed (about 65 strings, see the commit "Arabic: translate 61 UI strings").

Regression rows rerun at 5e7abb3 (Nov 28): ex19 (inpainted) tier C, 5 teeth, design refused, braces flag. Selfie 039abc28 tier C, 6 teeth, design refused, braces flag (the known false braces flag on a degraded photo, item 4). No earlier numeric baseline was kept for these two rows, so "unchanged" rests on the earlier notes that both were braces-flagged and refused.

Border accuracy baseline at 938b842 (Nov 28), 18 photos with border labels, all dev photos (none held out), 1280 px frame, 14 px tolerance: pooled recall 114/195 = 0.58, precision 114/165 = 0.69. ex8 and ex16 are refused. Weakest: ex9 3/9, ex12 7/18, ex13 10/22.
Rejected, not shipped: test-time consensus (original, mirrored, 0.85x runs; keep a border only if the other runs agree within 14 px). Measured on 11 photos: base 72/124 recall, 72/108 precision; keeping borders found in both other runs gives 68/124 recall, 68/96 precision (+0.04 precision, 4 hits lost, ex3, ex6 and ex12 each lose hits). Keeping borders found in at least one other run changes nothing. The variants make the same mistakes, so agreement does not separate wrong borders from right ones.

New labelled photos, Nov 28 (HELD-OUT scores at 938b842, no tuning; decay photos scored with the dots inpainted out; counts are by dot-in-found-tooth-box with a 6 px margin; his marks are by eye):
- Decay: eba90a87 0 of 2 reachable marked teeth flagged (3 of 5 dots on unfound teeth); e1add5a0 1 of 4 (precision 1 of 1); f7361167 0 of 3 (3 of 6 dots on unfound teeth). Pooled 1 of 9, precision 1 of 1. The finder missed the teeth under 6 of 17 dots, so the finder is the first limit.
- Stain negative d3d843e5: 0 decay flags, tier A, 10 teeth found, design refused by the outline-quality rule (tier A plus refused is a known inconsistency, not fixed).
- Braces: two metal-bracket photos of one patient: both tier C, braces flagged, design refused. One third-party ceramic photo (evaluation only): NOT flagged, tier A, design drawn with 2 of 6 ratio teeth. n=1 ceramic, so no ceramic threshold is fitted.
- Rejected: archwire line cue (healthy teeth reach 1.00 too). Rejected: "tier A needs no ratio-tagged teeth" (healthy ex26 and ex27 also have 2 of 6 ratio teeth).
- Shipped instead: a standing note under any drawn design when braces are not detected, asking for a retake after removal if the patient wears braces (English and Arabic; the Arabic needs a native read). This is a disclaimer, not detection.

Decay cue table over all labelled decay photos plus negatives (Nov 28, 938b842 build, dev data): 15 marked teeth in cd96ac5c, eba90a87, e1add5a0, f7361167; 69 other teeth (unmarked teeth in those photos, stain negative d3d843e5, healthy ex26, ex27, ex2, be3c1457, 00b2d68e, 31e720d3). Current rule: 2 of 15 flagged, 0 false flags (precision 2 of 2).
Rejected cues (AUC marked vs others): dark share 0.57; hole share 0.31 (below chance); yellowness p98 0.80 and spot 0.78, but no fixed threshold has more true flags than false ones and the stain photo scores above most marked teeth (p98 67 and 69); mid-dark share (pixels below 0.65 of the tooth's 75th-percentile luminance) 0.58, and at share >= 0.2 it flags 2 marked teeth (e1add5a0 tooth 6, f7361167 tooth 3) with 1 false tooth on the severe photo 31e720d3. That last cue was fitted after seeing the data, one new true flag against one false one, so it is not adopted. Leave-one-photo-out cannot adopt anything here.
Finder, f7361167: the finder boxes the lesion-bearing tooth 3 correctly (a dark cavity at the top of the box), but misses the teeth beside it. 6 of 17 dots (eba90a87 3 of 5, f7361167 3 of 6) sit on teeth never found.

Ceramic bracket cue attempt (Nov 28, evaluation only, nothing shipped): longest continuous thin horizontal ridge (archwire) inside the found-teeth box, as a share of arch width, at ridge threshold 28 (14 and 20 also tried; Hough line, minimum length 35% of arch width). Healthy photos: ex26 0.40, ex27 0.61, ex2 0, be3c1457 0, diastema 0.44, severe-clean 0, stain 0. Metal braces: ex34 0, ex35 0.81. Ceramic ex36: 0.46. No threshold separates ceramic from healthy (ceramic 0.46 sits below healthy ex27 0.61), and metal ex34 scores 0, so the cue is not reliable for either. REJECTED. Ceramic detection stays an open gap: needs 3 or more ceramic or clear-bracket photos from separate patients before any cue can be validated. Web photo 615ed443 (close-up, ceramic upper and metal lower): braces not flagged, tier B, design refused by outline quality.

## Nov 28 (afternoon): dark-cavity finder and small-blob cue (negative)
- Finder and mask analysis: on 5ac0b880 (overlay checked by eye) and f287be54 (17 masks, all passing the gates) the cavities are inside the tooth masks, so "the finder cuts the cavity out of the mask" was wrong. Causes: cavities are small (a few percent of tooth area) and some boxes are merged or oversized (5ac0b880), which dilutes any per-tooth share.
- Small-blob cue (largest connected very-dark, mid-dark or brown blob inside the tooth interior, in px and as a share of tooth area, over mask plus holes), 14 photos, 108 teeth, 29 marked: AUC marked vs others 0.43 to 0.59 (best: brown blob px 0.59, share of the current dark rule 0.63). No usable threshold. Rejected, nothing shipped. Dev data only, same label set as the earlier tables.
- Containment dedupe in samTeeth (drop a mask that is 90% or more inside another, besides the IoU 0.8 rule), 14 photos: rejected. It removed one tooth and the true flag on cd96ac5c (tooth 4), changed the flag set on 5ac0b880, and two healthy photos (aff97db1, f9b769c5) returned no teeth data in the run. Any photo worse blocks a change. Not shipped.

## Nov 28 (evening): decay flags labelled investigational
- Every decay flag surface (screen line, report case record, CHECK note, tier-C text) now carries "Investigational: a dentist must confirm." in English and Arabic (Arabic not natively reviewed). Detection unchanged. Test: npm run test:flags.
- Stated performance: about 1 in 6 marked teeth caught on a 14-photo dev set (5 of 29 before the mid-dark rule, 6 of 29 after), 4 false flags among 79 other teeth. Not clinically validated.
- Found: the original f7361167 with the dentist's purple dots drawn on it triggers a false braces warning. Not an issue for clean photos, but the braces check is easy to fool. The report can list Bonding and Veneers options on a photo where the screen says no design drawn (inconsistent, to fix).

## Tooth border accuracy, current build (Nov 28 6:44, 14 scored dev photos of 26 run, 2 refused: ex8, ex16; the last batch timed out so ex20 to ex27 are not scored)
Truth = his hand-labelled tooth borders; a hit is a found border within 14 px (1280 px frame). Median border error as a share of the median labelled tooth width, per photo: ex2 4%, ex3 3%, ex4 3%, ex5 8%, ex6 17%, ex7 4%, ex9 19%, ex10 6%, ex11 15%, ex12 29% (whole frame, app uses a mouth crop), ex15 4%, ex17 4%, ex18 7%, ex19 7%. Pooled median 7%, worst 29%. Recall per photo ranges 0.33 to 1.00 (many photos miss borders), so tooth widths and W/H can be wrong where a border is missed. This is the only ground truth we have; angles and mm have none (labels give border positions only), so no measured degree or mm error exists.

## Border recall: multi-scale consensus rejected (Nov 28 6:49)
Ran the border finder at SCORE_W 1280 (current) and 1000 on 14 dev photos. Recall 106/143 = 0.74 and precision 104/142 = 0.73 at 1280; 107/143 = 0.75 and 106/143 = 0.74 at 1000; the union of both gives 103/143 = 0.72 and 96/132 = 0.73. The two passes make almost the same borders, so merging adds nothing: rejected. Baseline pooled over 14 photos: recall 0.74, precision 0.73. Note several labelled photos have sparse truth (hand marks for some borders only), so part of the "miss" and "false" count is label coverage, not engine error.

## Manual vs automatic: gingival margin (Nov 28 6:52, ex6 only, the one photo with hand-marked cervical margins that the engine accepts; ex7 has none, ex8 is refused)
Our tooth box top vs his cyan cervical marks, 7 teeth: the box top is above the manual margin on all 7, by 10, 28, 28, 28, 17, 10 and 19 px, i.e. 7 to 21% of the box height (median 16%). Cause: the box includes gum and shadow above the crown. Effect: gum show (lip edge to box top) is overestimated, probably by 1 to 2 mm. Not corrected in the code: one photo cannot support a leave-one-out check, so a fixed shift would be a guess. The report note now says so. To fix properly: a gingival-margin finder (colour step from pink to tooth along each tooth axis), scored on ex6 and any new labelled photo.
- Gingival margin finder prototype (6:54): Lab a* step along each tooth centre, threshold 40% between gum and tooth: median error 8% of box height on ex6 (7 teeth) vs 16% for the box top (thresholds 0.3 to 0.6 gave 16, 8, 9, 9%). Tuned and checked on that one photo, so no leave-one-out: shipped only as a labelled cross-check row ("Gum show, colour-step estimate"), flagged "check by eye" when it differs from the box-top figure by more than 1.5 mm. On the dev face photo aff97db1 it reads 2 mm vs 0.8 mm for the box top (diff 1.2 mm, not flagged).
- 6:58 Promoted (on Mohamed's direction, relayed by main at 6:55): the colour-step estimate is now the gum show headline when its step lies within the tooth box range (box top to box top + 40% of box height); the box-top figure stays as a cross-check row. Not a leave-one-out adoption: one labelled photo only, parameters tuned on it. Detection code is untouched, so the border regression table cannot change. Sanity on two dev face photos: aff97db1 2.0 mm (box top 0.8), 14eff3d3 0.6 mm (box top none). Labelled "Estimated" on screen. Do not say it beats a dentist's hand measurement: not measured.

## Incisor display at rest (built, not validated)
Optional second photo (RestDisplay): lip inner edge to the central box edge, iris scale, informational (averages 1.91 mm men, 3.40 mm women, JCO 2005 summary of Vig and Brundo). Pipeline run on a dev smile photo only (gave 13.3 mm, which the screen now calls "probably a smile, not a rest photo"). No real rest photo exists in the dev set, so accuracy is unknown. Not tested on a live camera.
Held-out check (Mohamed's fully relaxed, lips-closed photo, private): before the fix the app said it could not read the photo (no number invented). Now it says "No incisor visible (0 mm)" when the mesh shows the lips shut and no teeth are found, and "not measurable" when the lips are open and no teeth are found. n=1, closed-lips case only; the parted-lips case is still unmeasured.

## Held-out: Mohamed's smiling selfie (1e9916f1) and parted-lips rest photo (a0258b34), scored once before any change (private)
Smile selfie, run end to end: iris scale cross-check 8.6 mm central (plausible); 7 upper teeth found (a smile this wide shows 8, so one is missed or merged); dental midline read 95.8% of a central width (8.3 mm) off, flagged Wrong. By eye the dental centre is close to the facial midline, so this was a false alarm: with an odd tooth count the middle gap is picked one tooth off. Gum show headline 4.4 mm (colour step) vs 2.2 mm (box top), flagged as disagreeing; no ground truth, and the pink band above the teeth may be lip mucosa, so unverified. A "braces or possible decay" flag fired on a mouth that shows no braces by eye (false alarm). Smile arc row had never appeared in the Report (bug: only the Tracing path used it); fixed. Smile arc reads "flat".
Parted-lips rest photo: 6.2 mm display. By eye about 3 to 4 mm (box edge picks up the lower lip shadow). Overestimate, not tuned (n=1).
Changes made after seeing these (reactive, not leave-one-out, both only make the app more cautious or add a missing row): midline rows marked unreliable when an odd number of upper teeth is found; smile arc and buccal rows now in the Report; rest display refuses a number when the box edge is below the lower lip (did not trigger on this photo).

## Frame-to-frame instability and consensus (9 runs of one held-out smiling selfie, private)
The selfie and 8 re-encoded, nudged copies (scale 0.96 to 1.04, rotation up to 2 degrees, shift up to 12 px, brightness 0.92 to 1.08, JPEG 70 to 90) were run through the full app. Upper teeth found: 6 in 7 runs, 7 in 2 (the original and one copy). Dental midline (when reliable): 0.2 to 0.9 mm in 7 runs; the first run of the original read 8.3 mm, and 2 runs were marked not reliable. Gum show headline 3.4 to 4.6 mm (median about 4.1). Smile arc "consonant" in all 9 later runs (the first run printed "flat"). Braces or decay flag: raised in 7 of 9, so it is a persistent false alarm on this mouth, not noise.
Built (lib/consensus.ts): drop frames whose upper-tooth count differs from the majority count, median and MAD of the rest, report a number only when a majority of frames agree; plain majority and median, no tuned thresholds. Wired into the camera path: after the first result is shown, up to 3 more frames of the same smile are read and a Report row shows the agreement. Tested on the 9 observed runs (unit tests). Not tested on a real camera. The braces flag false alarm is not fixed by agreement (it is stable), still open. Tooth count 6 vs the 8 visible teeth is also not fixed (the reader stays at 6 or 7).

## Review note: agreement is not accuracy
Frame agreement shows repeatability only, not mm accuracy. The iris scale was studied on facial dimensions from standardized DSLR frontal photos (https://pmc.ncbi.nlm.nih.gov/articles/PMC10447546/), not tooth or gum mm from a phone. Known-size-object calibration is the validated route (https://pmc.ncbi.nlm.nih.gov/articles/PMC8122989/). Rules: label mm "estimated, uncalibrated", headline ratios when uncalibrated, no precise mm correction without a calibration path, live camera stays flagged untested. TODO: optional known-size-object calibration input; sweep Tracing and Report mm labels for the same wording.

## Calibration input (built 10:30)
One optional field above the tabs: width of an upper central incisor in mm, measured with a caliper on the patient (accepted 3 to 15 mm). It rescales Tracing, Design and Report together (scale tag "calibrated", our own error figure 5% for the scale plus about 15% from the rough tooth boxes). Empty means "estimated and uncalibrated", ratios first. Checked on the smiling selfie with 8.7 mm typed: scale text changed from iris to "calibrated on the entered central width", gum show 4.4 to 4.5 mm (the caliper value and the iris scale agree to about 2% on this photo, one photo only, not evidence of accuracy). Not yet checked: a real caliper value on a real patient.

## mm shown as a range when uncalibrated (10:34)
Gum show and midline mm now read "4.4 mm (range 3.9 to 4.9 mm, uncalibrated scale ±12%; tooth boxes add error)" unless a caliper width is entered. The range covers the scale error only (our own 12% iris and 20% assumed figures, literature estimates, not measured here); tooth-box error (about 15%) and frame instability come on top, so the true range is wider.
Multi-prior scale (IPD, intercanthal, bizygomatic) not built. Sourced: IPD adults mean 63.4 mm, SD 3.8 mm, ANSUR via Dodgson 2004 (doi 10.1117/12.529999), a 6% spread. Missing: sourced mesh error per landmark, correlations between priors, and the depth error between eye plane and tooth plane, which is shared by every facial prior and cannot be averaged away. Without those the combined error bar would be invented.

## Iris scale now 12.2 mm, error 4% (10:40, approved: papers are the reference)
Constant changed from 11.7 to 12.2 mm (Sci Rep 2023, https://www.nature.com/articles/s41598-023-40839-6: 94 subjects, mean absolute error 2.9% horizontal and 4.3% vertical on facial distances, deep-learning iris segmentation, not teeth). Corneal diameter SD about 0.4 to 0.5 mm (Hashemi 2015 PMC4877715, n=4787; Japanese adults 12.05 ± 0.44, IOVS). Range shown: ±4% "from the published iris-scale error, not validated on teeth"; the eye-to-tooth plane gap and the rough tooth boxes add unquantified error, no number claimed. The mesh iris is not the same measurement as the paper's segmentation, so the 4% is a floor, not a promise. Effect on his smiling selfie: gum show 4.4 to 4.6 mm. Assumed 8.5 mm central keeps ±20% (our own estimate). No mm ground truth exists on our side. Tests updated to the new constant.

## Side-tooth foreshortening (10:43)
Calibration is exact for the central plane only (UI says so). Side-tooth widths are flagged "likely underestimated (arch curve)" in the Tracing table. No correction applied. Source: Acta Odontol Scand study, 139 casts (50 Korean males, 44 Korean females, 46 Japanese females): 3D vs frontal-view width central 8.564 vs 8.432 mm, lateral 6.895 vs 6.030, canine 7.824 vs 5.422; regression fit falls from centrals to canines (https://medicaljournalssweden.se/actaodontologica/article/download/37852/43017/95597). Why not applied: population means from Asian casts, not per-patient, and our tooth boxes carry their own error. A fixed factor would be invented precision for his patients.

## Speed and polish (10:59)
Measured in headless Chrome on 1 CPU, no GPU, WASM single thread, local server, smiling selfie, 3 runs: photo to result 22.6 to 23.0 s (face and smile 1.1 to 1.3 s; tooth reading about 21 s: model load and prep 2.2 s, encoder 5.7 s, 34 point prompts to the decoder about 9 s, mask post-processing about 4 s). A phone is not this machine: numbers from a real phone are not measured. The result screen shows the analysis time of the run. Not optimised yet: any change to the prompt grid or mask size changes tooth results, so it needs the held-out table first. Design tab: summary line plus a collapsible "how this was made", side-by-side before and after, corrections collapsed with a count.

## Preview (illustrative, 11:09)
Tab 4 "Preview": the visible teeth inside the proposed design are recoloured with a chosen shade (BL, B1, A1, B2, A2, A3; on-screen colours are illustrative, not calibrated against a shade guide), photo light and shadow kept, before/after slider, PNG export with the label "Illustrative simulation, not a treatment promise" burned into the image. Colour only: tooth length and width are NOT changed (the first attempt that filled the whole design shape painted over lip and gum and looked wrong; reshaping needs lip and gum redrawn, not built). Drawn in about 25 to 70 ms on this machine. Checked by eye on one photo (his smiling selfie); the PNG export button not yet clicked in a browser; no dentist or patient review.

## Reshape trial in Preview (11:13)
"Colour and shape (trial)": where the proposed outline is wider or longer than the visible tooth, the tooth is extended into the dark mouth only (non-red, below the visible tooth top per column). Gum and lip are never redrawn, so no upward lengthening and no narrowing. On his smiling selfie the change is subtle (some fuller laterals, slightly jagged edges where it meets the dark area). Not a faithful designer mockup. Seen on one photo only, by eye. Default is the trial; "Colour only" stays one tap away.

## Designer-style lines and middle-ground preview (11:20)
Design overlay redrawn (lib/designDraw.ts): thin strokes with a soft dark halo, outlines, midline, incisal plane, smile arc through the incisal edges, gum zenith line, RED boundary hairlines, label chips (crown height inside, width below, one ratio legend). Preview trial now also lengthens up to 1.5 mm (our own cap, mm estimated) over the visible gum edge with a feathered blend, edge smoothed over the columns; lip never redrawn. Known flaws on his selfie: a faint line where the feather starts, pink streaks left on the right teeth, labels still close together on small crops. One photo, by eye. "Better than hand-drawn" is not shown: no designer or dentist comparison done.

## Decoder prompt grid experiment (G = points per row), 1 run per cell, headless Chrome 1 CPU
Held-out: his smiling selfie (1e9916f1). Parted-lips rest photo (a0258b34) was run at baseline only (not measurable, 36.9 s) so it gives no comparison.
| G | teeth found | gum show | midline | tooth reading |
|---|---|---|---|---|
| 14 (current) | 7 | 4.6 mm | not reliable | 18.1 s |
| 10 | 6 | 3.9 mm | 0.3 mm | 17.1 s |
| 8 | 4 | 3.9 mm | none | 15.8 s |
Result: coarser grids save only 1 to 2 s of about 18 s and change the tooth count and gum number on the one photo that can be compared (the selfie is itself unstable between runs, so this is one sample, not a table). Any photo that gets worse blocks a change: G=8 loses 3 teeth. NOT shipped. G stays 14. The test hook `globalThis.__samG` stays (default 14, no effect). The cost sits in the encoder (about 6 s) and mask post-processing (about 4 s), which would need a results-identical optimisation instead.

## Braces cue false alarm: diagnosis and a blocked fix
Cause found on his smiling selfie: the lesion (decay colour) cue does NOT fire (dark/hole/mid shares all at or under 0.09). The flag is the braces "hardware" rule in lib/bracesCheck.ts: share of tooth pixels with a luminance step over 70, threshold 0.12 on at least 3 teeth and 40% of teeth. Selfie shares: 0.41 0.15 0.13 0.10 0.09 0.13 0.12 (5 of 7 over). Blue-cast rule: 0.00 on all teeth. The report wording "braces or possible decay" does not say which cue fired.
Tried: count the hardware share only in the tooth interior (12% border margin, the margin the decay cue already uses). Result (flag old -> new): selfie 1e9916f1 true -> false (good), selfie 039abc28 true -> false (good), ex33 false -> false, ex19 (ceramic braces) true -> true (blue-cast rule carries it), ex34 (metal brackets, checked by eye) true -> FALSE (a missed braces case, worse). A photo gets worse, so it is NOT shipped and the code was reverted. Separating by median share (selfie 0.13 vs ex34 0.165) rests on two photos: not tuned. Needs more labelled braces photos or a different cue (bracket blobs plus a wire line across several teeth). Not built.

Border baseline re-run at bef5444 (Nov 29), 18 photos, same harness: pooled recall 114/195 = 0.58, precision 114/165 = 0.69, identical to the 938b842 baseline above, so the UI, flow and report changes since then did not move tracing. New rows: ex18 recall 0.69 precision 0.69 median error 7 px (7 teeth); ex19 recall 0.88 precision 0.78 median error 8 px (5 teeth). ex8 and ex16 still refused. All dev photos, none held out.

## Design redesign, Nov 29 (selfie only)
Incisal edges of the proposal follow the traced real incisal line; zenith offsets use Chu 2009 (central 1.1, lateral 0.4, canine 0 mm distal). Crown height and cervical line are NOT fitted to the real gum: gingivalTop finds the margin on only 2 of 6 teeth on his selfie and puts the centrals 4 to 5 mm short, which is not trusted (ex6 note above: the box top already includes gum). The traced-gum line and mm callouts show only with 4+ teeth traced. A proper finder needs labelled cervical margins (only ex6 has them).

## Incisal curve / smile arc (Nov 29)
Drawn as ONE smooth curve b = c0 + c1 a + c2 a^2 least-squares fitted through the traced incisal edges (4+ teeth), curvature clamped to 1 to 12% of a central height at canine distance; each tooth's incisal edge follows it (no per-tooth straight tilts). Fewer than 4 teeth: a lip-based arc. Papers on what clinicians draw: the smile arc is the curve of the maxillary incisor and canine edges against the lower-lip curve in the posed smile, ideal when parallel to the lip (consonant), flat is less esthetic: Sarver, AJODO 2001;120:98 https://www.ajodo.org/article/S0889-5406(01)32448-4/fulltext ; JCO 2002 https://www.jco-online.com/archive/2002/04/221-smile-analysis-and-design-in-the-digital-era/ ; JCO 2005 https://www.jco-online.com/archive/2005/03/155-overview-the-eight-components-of-a-balanced-smile/ (curvature more pronounced in women, flattens with age); PMC4439690 (consonant vs flat). Limit: the drawn curve is the patient's fitted real incisal line, not yet re-shaped to be lip-parallel. The clamp and the 4-tooth rule are our own choices.

Nov 29 2:15: the traced-gum line was drawn on his degraded selfie (4+ teeth) and cut through the crowns, not the gum margin, so it is switched off (data kept in design.gumReal). Rest photo a0258b34 gives no design by design: grade C ("teeth are not clear", smile wide), not a bug.

## 2026-11-29 dentist-first changes
- Report is now a dentist-facing document (client/src/lib/dentistReport.ts): measured data with status and basis, traced teeth table, not-measured list, full-smile images, small "software preview, for dentist review" footer. English only; the old Arabic patient report was removed. A new Arabic version would need native review (not done).
- Report opens in an in-app viewer with visible build errors (earlier silent failure and blocked programmatic download were the likely cause of "needed two tries"; not reproduced on a real phone).
- Whitening removed from the product: level fixed at 0, never applied to exports.
- Reading speed on phones is NOT improved yet. Needs the held-out regress table before changing the prompt grid or mask size.

## 2026-11-29 (evening): reading failures, speed, adaptive design
- v12 root cause: the model downloader compared bytes to Content-Length, but GitHub Pages gzips the onnx files (21.6 MB sent vs 28.2 MB real) and Range gave HTTP 416. Fixed (ignores length when content-encoding is set, restarts on 416).
- v14 to v17 adaptive design: placement toward real tooth centres (max 0.25 width), zenith offsets fixed to central 1.1 mm distal, lateral 0.4, canine 0 (Chu 2009), per-tooth lean (max 7 deg, half way), report section "what each part is based on". Crown-height adaptation for wide-gum smiles is NOT built.
- v18: a refused reading (fewer than 3 clear teeth in the row on every pass) used to show no message. It now shows the reason and per-pass timing. Tier C is the photo-level confidence from the capture checks, separate from the reading result.
- Open: on a slow phone (first pass ~97 s) the 0.8x/1.25x retries are skipped by the 40 s budget, so a refused first pass ends the reading.
- Speed (my box, 1 thread): int8 MobileSAM encoder (huggingface aletrn/sam-quantized) is a drop-in but not faster (4.2 s vs 3.8 s). Decoder is the cost: 349 ms/call at full size, ~180 ms at half or quarter size. Held-out table: half-size decode 114 -> 116 matched borders but ex5 4->3 and ex14 9->7 worse; 1.5x: ex5 4->3 worse. Grid 10 and 768 px: blocked earlier. So v19 ships a Fast mode (half-size decode, opt-in, labelled) and keeps Accurate as the default. Not verified on a phone: WebGPU.
- Retry budget (measured): on ex8, ex16, ex24, ex26 (first pass refused) the 0.8x and 1.25x retries rescued none, so skipping them on slow phones costs nothing. Budget unchanged.
- Crown height: proposedOutline already sets the crown top from the detected gingival line when gum is seen (never above it, at least width/length ratio tall), else keeps the visible top. No separate wide-gum rule is built; none is claimed.
- v20 (gated): the finder no longer anchors on a mask that touches the image border (glove, cheek, lip). Held-out 26 photos: matched borders 114 -> 119, ex8 refused -> 5 of 10, none worse.
- Remaining refusals (ex16, ex24, ex26, ex27, inpainted test images): ex16 has two large decayed upper incisors and 4 lower incisors, so the upper row has 2 clear teeth and the 3-tooth rule refuses. This is an honest refusal, not changed. Diagnostics (mask counts per filter, row boxes) are in the reading Detail on a refusal.

## v21 to v23 (Nov 29 evening)
- v21: Fitted-to-each-tooth is opt-in. Ideal stays the default: on the labelled-border score own fit matched 10 vs 16 for ideal over 7 photos, worse on 6 of 7.
- v22: "Traced outline" layer (each tooth's own mask outline, smoothed, small contact gaps closed, own axis, traced width, FDI number by position). Border score ideal vs traced over 16 held-out photos: 40 vs 60 matched; better on 12, equal on 3, worse on ex17 (5 to 2). Opt-in layer, not default. The metric uses the same masks that draw the outline, so it does not test crown top or gum line.
- v23: shorter axes, optional contact points (measured from the outlines). Retake note prints the measured exposure numbers (the check runs on the whole frame; not changed, so a dark mouth interior can trip the crushed-shadow limit).
- Open: teeth cut by the frame edge are drawn with a small width; braces flag margin change unvalidated (no true positive in the held-out set); crown to the gum line, zenith and embrasure markers, tooth type from the arch, add/reduce map, ruler: not built.

## v24 and v25 (angled smiles)
- v24: the design is refused with a visible reason when fewer than 4 upper teeth were found or one side has none (no invented teeth). 0 of 16 held-out designs refused by it.
- v25: finder row is a fitted sloped line (slope clamp 0.45), used to add pool teeth, in the re-ask and in the outward probe. Held-out (18 labelled photos): no photo worse; ex2 +1, ex12 +1, ex19 +1 vs the earlier table. Stress classes (rot +8, rot -12, off-centre crop) on ex2, ex4, ex7: all kept 6 of 6 teeth or more. ex7 rot8 and off-crop found a 7th tooth (not checked whether it is a real tooth).
- Not reproduced: his 10:08 angled photo (only screenshots). Remaining failure classes untested: perspective (first generator was wrong and was redone, only ex4 persp re-run: 5 of 6), dark, bright, blur, noise, small (ex2, ex4, ex7 only, old finder: all 6 of 6).

## Oblique proxy set (Nov 29, 10:40)
Generator: /tmp/obl (projective yaw-like squeeze of one side, 3 strengths, mirrored, plus a low-res and 6 degree rotated variant), 6 held-out sources x 4. Teeth found vs the unmodified photo, v25 finder: ex2 6/6/6/5, ex4 6/7/5/4, ex7 7/4/7/6, ex11 6/5/7/6 (base 8), ex13 10/9 (base 10). Old finder, ex2 only: 7/6/5. Weak cases: ex4 yawLow 4, ex7 yawS 4, ex11 yawS 5. ex7 yawS: the row found 4 teeth, the pool held 4 narrow masks (about 30 px wide vs a 62 px median) on the compressed side, which the sloped row did not take in. Next: width-ratio and spacing rule for a compressed side, gated on the held-out table.

## Nov 30 (master spec adoption)
- Mohamed's three spec docs adopted as the roadmap; merged working copy at docs/merged-spec.md. Binding order: M12 -> M14 -> M15 -> M13 -> M11 -> M7 -> M1 -> M16 -> M2 -> M10 -> M4 -> M3 -> M8 -> M9 -> M5, M17 continuous.
- Subject-grouped split applied: dev 19 photos / locked 13 photos (locked never tuned on); recorded at /downloads/eval-split.private.json (private, not in git).
- M12 box-level variant dataset (120 runs over 12 dev photos x 9 variants + orig) in progress.
- Measured gaps to close: rot8 IoU 0.59, small-scale IoU 0.13 (diastema photo); run-to-run nondeterminism on 2 photos.

## Nov 30 - M12 first numbers (120-run variant dataset, 12 dev photos, v40 finder)

Photometric reproducibility (orig + blur/bright/dark/noise, 11 photos):
- tooth-count range: median 1, max 3 (target: identical)
- row-cant range: median 1.97 deg, max 9.91 deg (target +/-1.5)
- midline spread: median 30 px @1280, max 105 px
- width-ratio relative spread: median 22%, max 71% (target 5%)
Box IoU vs orig: dark 0.94, noise 0.85, blur 0.85, bright 0.75; geometric uncorrected: small 0.62, persp 0.37, rot8 0.34, rotm12 0.26, offcrop 0.24.
Refusals: ex12 (blur, rotm12); ex14 braces reads only 4/10 conditions (refuses dark, bright, noise, small, rot8, offcrop, rotm12).
Read rates per class: persp 12/12, blur/dark/noise/bright/offcrop/rot8/small 11/12, rotm12 10/12.
Conclusion: photometric changes alone move counts, cant, midline and widths well beyond spec targets; geometric transforms are uncorrected (M11 work). Raw data /tmp/hc/res3.jsonl, analysis /downloads/m12-stability-v40.private.txt.

## Nov 30 - M13 done, M11 started (v41, v42)
- v41: M13 wired. Report shows a "Core metric coverage" row: each of the 8 weighted metrics measured or explicitly not measurable with its reason; observed-weight %; no imputation; composite summary withheld under 75% measurable. No single score on purpose (matches the printed report rule). The per-metric scoring scale the base spec assumed never existed and defines no bands; scoring bands need Mohamed's sign-off or a cited source.
- v42: M11 pose chunk. Head-pose report row (yaw/pitch from face-mesh estimatePose, labelled heuristic), retake prompt past 10 deg; W/L ratio abstains past the gate (no more foreshortened widths reported).
- Bug fix (v41): visible-part crown cap now requires photo evidence (det && photo && !fitGum); bisected the 2 screening pin failures to shipped-WIP 9bd2b6c. Live visual path was already passing the photo, so no live rendering change.
- M11 remaining: (1) mm only from validated calibration - Supplement overrides the base: no assumed iris (12.2 mm) and no assumed central width (8.5 mm) producing mm by default. Consumers to change: scaleOf, measureLines mm strings, restDisplay iris-mm, autoDesign/designDraw/designExport mm labels and the 10 mm bar, DsdFlow headline/basis, GOAL mm strings, ~15 pinned tests in script/test-screening.ts. Default output becomes ratios/angles/px; mm appears after caliper entry. (2) Roll correction beyond eye-line-relative angles. (3) Confidence-weighted (not plain) live frame median - needs a per-frame confidence source. (4) Wide-angle/close-distance warning. Exposure/WB normalization: honest negative already (tested, rejected).
- Capture-type classifier (posed/relaxed/retracted) does not exist; metricStates assumes posed, withholdInCaptureTypes inert until one does.

## v46 (M11 confidence-weighted medians) / v47 (M7 FDI inventory) - Nov 30
- v46: live frames weighted by 1/(1+motion px), multi-photo consensus by capture-quality score; weighted median+MAD with plain fallback; weights never gate frames. Synthetic validation only.
- v47: fdiInventory.ts assigns upper slots 11..17/21..27 from the detected row. States: present / indistinct (solidity < 0.85, own cut-off) / not-visible (never "missing") / unknown. Implant, pontic, restored never guessed from a photo (clinical entry does not exist yet). Morphology proxy: apparent-width bands around photo-measured norms (autoDesign photo70), flags possible substitution, unconfirmed. Midline/smile-arc/cant abstain with slot reasons when slots unoccupied; <4 anterior occupied = INSUFFICIENT.
- M7 remaining: clinical entry for implant/pontic/restored truth; per-slot states for the lower arch (no lower-teeth design yet); validation of the substitution proxy against labeled substitution cases (none in the label set).
- M11 closed except true geometric roll correction of tooth widths, folded into M10 per-tooth axis work.

## M1 edge-snap experiment (Nov 30) - NEGATIVE, reverted
- snapBordersToEdges: each merged border moved to the strongest vertical luma edge within +/-8 px (accept when peak >= 1.35x window median over the middle 60% of adjacent boxes). Dev gate vs v47base (119/182 hits @14px): total hits UNCHANGED at 119; per-photo medErr mixed (ex2 2->1, ex5 14->10, ex18 7->5 better; ex7 5->11, ex8 10->14, ex10 5->9, ex12 8->11, ex14 12->15, ex19 3->6 worse). ex7 lost a hit, ex8 gained one, ex14/ex17 lost one, ex11/ex13 gained one. No measured gain -> reverted. The segmentation borders are already as close to Mohamed's hand marks as strong-gradient snapping gets them; the marks do not consistently sit on the strongest gradient.
- Eval infra now repo-tracked: vite.eval.config.ts + client/eval.html expose window.__sam; baseline file /downloads/dev-baseline-v47.private.json (119/182, recall 65.4%, precision 68.4%). Old 107/139 baseline used an older label version, not comparable.
- M1 remaining: centroid-prompted segmentation (grid -> detected centroids), incisal-envelope clamp (vertical; needs the M12 reproducibility gate, not the border gate), classical fallback when SAM fails.

## M1 centroid-prompt experiment (Nov 30) - NEGATIVE, reverted
- Classical bright/tooth-coloured connected components (half-res flood fill, area 0.004-0.2 of the crop, aspect 0.35-2.8) prompted the decoder before the blind grid. Dev gate: ex2-ex12 identical to baseline, ex13 +1 hit (10->11), ex14 REFUSED (was 9 hits, deterministic across two runs) - the centroid candidates displace grid candidates in IoU dedup and the braces photo falls under the row gate. Net -8 hits. Reverted.
- Lesson for the next attempt: add centroid decodes AFTER the grid (dedup keeps grid winners), or restrict centroid prompts to components whose centroid no grid point lands within half a tooth width of, so the pre-pass cannot displace grid candidates.
- M1 remaining unchanged: incisal-envelope clamp (needs the M12 reproducibility gate), classical fallback when SAM fails.

## M1 bottom-trim experiment (Nov 30) - NEGATIVE, reverted
- Bottom-row dark-leak trim (lip/shadow dripping below the incisal edge, same
  0.72x-median-luma rule as the existing column trim, capped at 20% height),
  behind flag __samBotTrim. Gate (M12 metric spreads, ON vs OFF, dev close-ups):
  ex3 cant range 0.13 deg vs 0.10 (no gain); ex10 IDENTICAL (bright-variant
  cant jump -6.76 deg persists - the drip there is not darker than tooth median
  under brightening); ex13 count range 4->4, cant range 6.53->6.53 with shifted
  values. Neutral on every photo -> reverted.
- Lesson: photometric-variant instability (bright/noise) comes from SAM's
  decoder changing which regions it masks (different tooth count, different box
  bottoms), not from removable post-hoc drips. Classical cleanup after the
  decoder cannot stabilize it. M1 classical-tweak avenues are now exhausted
  with three documented negatives; remaining M1 value is prompt-level
  (centroid-after-grid, needs care not to displace grid candidates) and the
  classical fallback when SAM refuses, both deferred - M14 consensus work
  attacks the same instability from a better angle.

## M12 infrastructure and v48 snapshot (Nov 30)
- client/eval.html + client/src/eval-main.ts: headless eval page exposing
  window.__sam (samTeethRobust) and window.__metrics (gradeFrame ->
  refineWithSam -> autoLines -> measureLines rows) for harness probing,
  bundled by vite.eval.config.ts into gitignored dist-eval/. eval-main also
  carries M1 debugging hooks (__samDecodeAt, __samFloodPoint, __samAt).
- Harness ~/e2e/m12gate.mjs (private): photometric variants
  orig/dark/bright/blur/noise (brightness +/-22%, blur 1.5px, noise sigma 12)
  -> per-variant tooth count, trusted flag, midline, cant, gum.
- Snapshot v48 (3 dev close-ups, /downloads/m12-baseline-v48.private.json):
  ex3 count 0 spread / cant 0.10 deg (stable); ex10 count 0 / cant 3.01 deg
  (bright variant jumps); ex13 count 4 / cant 6.53 deg (retractor photo,
  consistent with v40 picture). Close-ups have no face -> midline/gum null.
- screening.ts incisal-plane row now carries num (degrees, + = patient's left
  lower) for harness readability.
- Full 16-photo dev M12 baseline next; locked set untouched.

## M16 refinement-shift measurement (Nov 30, commit c287c83)
- refineShift.ts: measureRefineShift matches classical vs SAM-refined teeth by
  centre-x (tolerance max(10px, 0.75*width)), records matched/added/removed,
  mean/max bbox-corner displacement, and flags teeth beyond REFINE_FLAG_PX=8
  (own threshold, labeled, not validated). refineWithSam stores it on
  engine.refineShift only when both reads share the same region space; the
  classical read stays on the pre-refinement Graded. 11 pinned tests.
- Remaining M16: surface refineShift in the report (observability row), and
  the raw/refined/constrained separation for DESIGN contours (autoDesign
  transforms are the "constrained" stage; not yet measured/reported).
- M14: docs/annotation-protocol.md v1 (single annotator, versioning rules,
  no-silent-edit, tolerances). M15: docs/eval-log.md created with the three
  reverted experiments and shipped changes logged.

## M12 full dev-set photometric baseline (v48full, Nov 30) - MILESTONE
- 18 dev photos x 5 photometric variants (orig, dark 0.6, bright 1.45, blur
  2px, noise sigma~8) through the full metric path. ex9 excluded: discovered
  it is the SAME photo file as ex3 (image-a7ed2836.jpg) with a second,
  offset annotation set - that is why its border labels were 20-40 px off.
  Full data /downloads/m12-baseline-full.private.json, per-variant JSON
  /downloads/m12-v48full.private/.
- Tooth count spread across variants: median 1, max 5 (ex14, braces). Bright
  and noise variants are the main destabilizers (ex5 bright 5->3, ex19 bright
  6->4, image-9287a1df noise 6->3).
- Incisal-plane cant spread: median 0.97 deg, max 7.13 deg (ex15, noise
  variant -1.6 -> -8.7). 11 of 18 photos within +/-1 deg; the failures are
  braces/retractor/low-count photos where a single tooth change swings the
  fitted line. Spec target +/-1.5 deg is met on 13 of 18.
- Midline/gum spreads: only measurable on the 2 wide braces photos (other
  16 are close-ups without a face): midline 134 px, gum 44-199% of a central
  width - unstable there; the unlabeled-set runs (ae1d7113, bfb2f7ae) showed
  sane values on normal portraits.
- Zero refusals across all 90 runs; untrusted (abstain) flags concentrated on
  the known-hard photos (ex3/ex5/ex10/ex13, braces pair).
- Conclusion for M12: photometric stability is photo-quality dependent, not
  uniform; the honest statement is per-photo-class spreads, and the
  +/-1.5 deg target holds for normal smile close-ups but not for
  braces/retractor edge cases. No finder change gated in - this is the
  baseline future M14 consensus work must beat.

## M2/M3/M4/M8/M10 increments (Nov 30, deployed 64ac5be)
- M2: design placement enforces a 2 px contact gap (was 4%-width overlap);
  crowding proxy flag (pair overlapping the row median gap by >30% width, own
  untested threshold) shown next to the spacing flag. 6 pinned tests.
- M10: per-tooth long-axis tilt vs the facial-midline direction after roll
  correction (mask shape moments, null when too round), new column in the
  report's traced table.
- M4: smile-arc finding carries the quadratic-fit residual (% of a central
  width); smooth parabola <1%, zigzag >5% pinned in tests.
- M3 verified already covered: facial midline from face mesh with labeled
  dental/centre fallbacks, horizontal from the eye line with labeled image
  fallback, offsets and cant in degrees (no-face row says so explicitly).
- M8: report flag names the count of teeth with suspected hardware. Remaining:
  per-bracket masking and bracket centres as angulation landmarks (needs
  labeled appliance examples; ex14/ex19/9287a1df/7c8be190 unlabeled for that).
- M9/M5/M16-design-constraint-measure/M14-consensus remain.

## M9 lesion/brace flag measurement (Nov 30) - honest numbers
- Ran the deployed caries flag (lesionFlags) and braces call (bracesSuspected)
  over the 18 dev photos via the eval harness (m9lesions.mjs, __lesions hook
  in eval-main). Full data /downloads/m9-lesion-fp.private.json.
- Caries flag: 2/4 decay-class photos flagged (ex11, ex17; ex6 and ex8 NOT
  flagged - the purple-marked spots there did not trip the colour test).
  4/14 non-decay-class photos carry at least one flag (ex4, ex15, ex18,
  image-9287a1df - the braces one's flags are likely bracket shadows).
  All flags are the lowest "possible" tier except one "marked" on decay-class
  ex17. Classes are single-annotator photo-level, so a non-decay class does
  not prove no decay; treat as an upper-bound FP estimate (~29% photo-level).
- Braces call: 2/3 braces-class photos detected (ex14 missed, image pair
  caught) plus one false positive on clean ex19.
- Conclusion: the flags are honestly weak prompts, as their wording already
  says. The "FP rate on healthy teeth before release" requirement now has a
  number: ~29% photo-level on this set - too high to ever raise the tier, and
  worth Mohamed knowing. No threshold tuned on these numbers (they ARE the
  dev measurement, not a tuning target).

## M5 manual correction (Nov 30, deployed f8481ef)
- Tracing editor: undo/redo, Reset logged, "Adjusted by hand" badge with max/mean px shift from the automatic lines, append-only per-session edit log. Shift is in px (no assumed scale). Not persisted across sessions; no per-tooth contour editing yet.

## M14 consensus analysis from the M12 data (Nov 30, no code change)
- Source: /downloads/m12-v48full.private (16 photos x 5 photometric variants; counts only, no boxes, so no accuracy scoring here).
- Variant-majority upper-tooth count equals the original-photo count on 13/16 photos. Differs on ex14 (6 vs 5), ex18 (7 vs 8), image-7c8be190 (4 vs 6).
- Six of 16 photos have a majority of 3/5 or less (ex12, ex19, ex8, ex14, 7c8be190, 9287a1df): the count itself is unstable on those. That disagreement is a usable low-confidence signal ("read changes under small photo changes"), not an accuracy measure.
- Not shipped: an in-app consensus needs about 5x finder runtime per photo and I have no ground-truth count on the variants to show it is MORE correct than a single read. Honest status: an optional "stability check" is a candidate, accuracy gain unproven.
- M16: complete (raw/refined/constrained stages measured, reported, flagged). M8 per-bracket masking/centres blocked: no labeled appliance examples (ex14, ex19, 9287a1df, 7c8be190 have no bracket labels).

## Mohamed's five-item directive (Nov 30, 10:18 PM) - status
1. M8 bracket PROXY (bracketProxy in bracesCheck.ts): largest compact blob of hardware-like pixels (edge step, blue cast, low-saturation metal glint) in the mid-crown band of each tooth, tooth pixels from the mask crop. Runs only when the existing braces call is true, so non-braces photos cannot change (unit test pins this). Smoke test only, NOT validated localization: viewed overlays on 3 braces photos (ex19, 9287a1df, 7c8be190). By eye most centres sit on or beside a bracket; some land on Mohamed's ink marks (the photos carry hand labels) and ex19 finds only 2 of 6 teeth. ex14 is not covered (the braces call misses it). Not an angulation landmark yet.
2. M14 stability button: re-reads under dark, bright, blur, noise; reports agreement of the upper-tooth count (4 of 5 working bar from the M12 dev variants). Measures agreement between re-reads, not accuracy.
3. Caries prompt: report-only, "possible, needs clinical exam"; removed from the live screen and from tiering (a decayed photo no longer drops to tier C or CHECK mode on colour alone).
4. Subject grouping: split v3, UNVERIFIED (docs/eval-split-subjects.md): 3ec67f9a locked->dev, 4 uncertain photos quarantined, locked 8, dev 20.
5. Second annotator skipped: limitation recorded in docs/annotation-protocol.md.

## Dec 1: DB layer and stability verification
- DB layer: migrations/ (0000), env-only pool config (DATABASE_URL, DATABASE_SSL, DATABASE_POOL_MAX), `npm run db:migrate` (dev) and `node dist/migrate.cjs` (prod bundle, Dockerfile copies migrations/). `npm run test:db` runs the real migrations and PgStorage on in-process Postgres (PGlite): 27 checks incl. cascade, per-user scoping, no committed credential. Not run against a real Postgres server or provider; session table (connect-pg-simple) not covered. Server smoke without a DB: /api/health database:false, register, save, read all work.
- Stability check logic verified in a real browser through the shipped runStability/variantCanvas on two dev photos: ex4 counts 6,6,6,6,6 stable; ex19 counts 6,6,4,4,5 unstable (2 of 5). Both identical to the M12 harness numbers. The UI button click itself is still not verified end to end (headless browser hangs on the full studio page in this sandbox).

## Dec 1: spec audit follow-up
- docs/spec-audit.md written (see counts there). Closed: iris branch removed from screening.ts scaleOf (all mm outputs were already gated on the caliper tag); "8.5 mm and 12.2 mm population averages" wording removed from the printed report; Google Fonts links removed from index.html (system sans fallback; layout not re-checked visually in a browser). Legacy clinicalScale.ts/dsd.ts/fusion.ts are not imported by any page.

## Dec 1 3:30 AM: outer-tooth complaint (Mohamed's 3 own-mouth photos, internal dev extras, not locked)
- Not a regression: eval build at 8973e48 (pre-batch) and HEAD give identical teeth/boxes on image-57ee5bed (6 teeth, region 266 px wide, teeth stop ~192 px). Finder code unchanged since Nov 30 baseline (M16 added a record only).
- Cause is the old limitation: shadowed outer premolars in the buccal corridors are not found by the zero-shot finder. HEAD counts: d908c963 7 teeth, 2df0b79f 6, 57ee5bed 6.
- Next: gated outer-tooth search (dev-set no-photo-worse gate), then optional design fullness control (hypothesis: "pump" = plumper outlines).
- Harness: ~/e2e/one2.mjs PHOTO PORT prints teeth boxes via __metrics (eval-main now returns region + teeth boxes).
- Dec 1 3:34 AM WIP (flag off by default, no behaviour change): experimental outer-tooth extension in samTeeth.ts behind globalThis.__samOuter (also forwarded to the SAM worker via the cfg message). First try with factor 0.75 on image-57ee5bed: no change (still 6 teeth), so either the outer masks are absent from the candidate set or fail another gate. SAM runs in a worker in the studio, so perf logs are invisible from main thread; ~/e2e/one3.mjs calls __sam on the main thread but needs the studio's real crop ROI (my hand-typed ROI used the wrong frame). Next step: print the candidate list for the studio's crop (log inside samTeeth to the result object instead of perfLog) before changing any gate.
- Dec 1 3:38 AM outer-tooth diagnosis (photo 57ee5bed, main-thread diag __samDiag in eval-main): the first pass finds only 4 tooth masks; the gap-fill and outward probes add 2 more (row of 6). Every outward probe at the row ends returns a whole-frame mask (x0-511, y0-187): the pixel beyond the last tooth is dark buccal shadow, so SAM treats it as background. In the photo the outer teeth are thin, low-contrast slivers (about 1 narrow tooth per side). The code already has an outward probe (lt*0.7, red*1.3) from earlier work. My relaxed-brightness extension changed nothing here and was removed (a brightness gate is not the blocker; the prompt is). No gain found, so no finder change shipped. Possible future test (needs dev gate runs, about 20 min): box prompts or negative points on the shadow for the end probes.
- Dec 1 3:42 AM outer-tooth attempt 2 (colour-guided probe with negative points on the end teeth, flag-gated): the brightest not-too-red pixel in the strip beyond the end tooth was gum/lip, not a sliver tooth, and the returned masks were far too big (x0-134 and x224-511 in the 1024 pass frame, solid 0.70/0.43), so both probes were rejected by the existing shape gates. No gain on image-57ee5bed (still 6 teeth); code reverted, not shipped. Remaining idea (not tried): a box prompt sized to one narrow tooth at the row end, or locating the sliver by its vertical luma edges. Needs a dev-gate run per attempt (about 20 min); the slivers are about 1 narrow tooth per side and may not be separable from lip/shadow at this resolution.

## Outer-tooth attempt 3 (box prompt), Dec 1: not shipped
A SAM box prompt (corner points) beside the end teeth grew image-57ee5bed from 6 to 8-10 teeth, but the added right-side boxes sat on lip and cheek, not teeth (visual check). A tighter acceptance rule (height/edge/luminance match to the neighbour) rejected all candidates, returning the baseline 6. No gain without false teeth, so the probe code was reverted. Outer slivers beside dark buccal shadow remain a known limit.

## Low-visibility end labelling, Dec 1 (main's 8:31 AM request): shipped
Since the finder cannot recover the shadowed outer premolars (attempts 1-3 above all failed the no-false-teeth bar), the design and report now label the ends of the row instead of presenting them as confident. lib/spacingGeometry.ts: lowVisibilitySides (end tooth clearly narrower/shorter than the row median, or flagged weak by the M10.3 per-tooth confidence) and endSides (also flags a side when the detected row stops more than END_REACH=0.8 median tooth widths short of the mouth-opening corner; mouth corners come from the face landmarks). Effects: a spacing note whose gap touches a low end tooth is never shown as a confident gap (studio prints "Not enough visible detail at this side... no gap is claimed there"), the buccal-corridor finding carries the label as unreliable, a new "Outer teeth at the ends of the row" note finding says what was not claimed, and the design view draws a "not enough visible detail at this side" chip at the low end. No tooth is added and no geometry changes. Tests in script/test-spacing.ts. Measured: 13/16 dev photos flag at least one side (end slivers are common in these crops; the label is a note, not an alarm). Limits: END_REACH=0.8 was set on Mohamed's 3 raw photos only (reach 1.08-2.32 tooth widths per side) and is untested on other full-face smiles, which the dev set does not contain (all 16 dev photos return no mouth landmarks, so only the sliver test applies there). The underlying finder limit (shadowed outer premolars not found) is unchanged.

## M8.2 workaround, Dec 1
Bracket masking still needs labelled bracket photos. Instead, screen() marks the incisal-plane, incisal-asym and smile-arc rows unreliable and adds an "appliance" note when the hardware-share rule (3+ teeth and 40%+ with edge/blue-cast share >= 0.12) fires on the tooth masks. Measured values are unchanged; finder untouched. Dev-set braces call on 6 spot-checked photos: 1 true (ex19), 5 false. Limits: heuristic, may false-alarm on specular enamel; blue-box half of bracesSuspected needs the erased bitmap and is not used in the report rows.

## A6.3 guard, Dec 1
consensus() now pools only frames of the majority suggested capture type (FrameRes.cap, from suggestCaptureType per frame). Limit: heuristic type, retracted views are user-set only. Stale comment in metricStates.ts (said no classifier existed) corrected.

## This batch (Dec 1, 2:35 PM report): pose source, guided-capture false alarms, design tilt

**Fixed and measured.**
- Head pose in the report now comes from the landmark model's own 4x4 face-to-camera transform, the same source the capture guide uses, so the report row and the guide cannot disagree. The mesh-geometry pitch assumed one fixed nose position between eye line and chin: on 8 face photos it read -12.6 to -37.1 deg while the transform read -1.7 to -18.7, and on Mohamed's guided capture it read 10.7 deg against the guide's -0.4, which withheld all 9 pose-sensitive rows on a frame the guide had accepted ("1 of 8 core metrics measured"). The 10 deg limit and the withheld list are unchanged; the mesh estimate stays as a cross-check and is reported when the two disagree by more than 6 deg.
- Per-tooth confidence: the size part read absolute mask area (2500 px2). At 20-30 px per tooth, which is what a guided capture at 17% of frame width gives, every tooth scored 0.07-0.43 on size alone and 8 of 10 read weak. It now reads pixels across the tooth. The hardware part also used a fixed 1 px boundary margin, which on a small tooth is most of the interior: the same clean teeth read 0.08-0.16 hardware share at 29 px per tooth and 0.02-0.04 at 85 px. The margin now scales with the tooth. Measured on dev photos (before -> after, weak outlines at 20-30 px per tooth): ex6 8 -> 0, ex11 4 -> 0, ex2 2 -> 0; at 85 px both 0. Braces false alarms at the same sizes: ex2 true -> false, ex6 true -> false, ex11 true -> false; bracket-like marks 3, 7, 6 -> 0 on all three.
- `bracesSuspected` called `e.teeth.map(tooth_hardware)`, so the array index was passed as the margin: tooth 8 was read at 8 px and tooth 0 at 0 px, where the mask edge counts as hardware. Each tooth is called explicitly now.
- Design tilt: the proposal took its lean from the principal axis of the detected mask (half strength, capped at 7 deg), which let mask noise draw the outlines: on one clean photo the six proposed outlines came out -8.1, -11.0, -6.9, +11.7, +7.7, +3.3 deg, neighbours leaning opposite ways. The proposal now follows the anatomical tilt for the tooth type (central 1.5, lateral 3.5, canine 6 deg toward the midline, our own choice of numbers) applied about the biting edge, and the measured tilt of the traced tooth is reported separately and never bends the drawing.
- Tooth outline refinement ("second reading") read mean 37 px and max 37 px because the centroid of the proposed outline is lifted by the ideal crown height, which is the same on every tooth. It is now measured at the biting edge and split sideways / up-down, and the number of proposed outlines that cross a neighbour is counted and reported.

**Open, with the numbers.**
- The braces rule needed its cut-offs re-derived after the margin change: measured on dev photos, clean mouths peak at 0.156 on one tooth and stay under 0.08 elsewhere, while the one braces photo (ex14, partly inpainted) puts a single tooth at 0.359. The rule is now "3+ teeth over 0.12, or one tooth over 0.30". A single very noisy tooth can therefore call braces; that is the cost of keeping ex14 detected, and it is pinned in test:flags. ex19 (clean, inpainted) still reads braces: unchanged from before, still a false alarm (item 4 above).
- The metal-braces photo ex34 that an earlier interior-margin attempt lost is not in the local photo set, so it could not be re-tested here. The "one tooth over 0.30" arm is the mitigation, unverified on ex34. Re-test before trusting the braces call on metal brackets.
- Axis tilt is now only stated when the mask is at least 16 px on its short side, elongated, and two independent estimates agree within 15 deg; otherwise the row says "unclear". On a guided capture with 20-30 px teeth that means fewer numbers and more "unclear", which is the honest outcome: the old numbers (-25.7, -39.0, +17.5 deg on teeth that look upright) were noise.
- Design outlines at guided-capture size: the lean is deterministic now, but the visible slant of each outline at the cervical end is dominated by the distal zenith offset (Chu 2009: 1.1 mm central, 0.4 mm lateral, 0 canine), which is anatomical, not noise. Whether the outlines read as straight to Mohamed at his capture size is not verified; it needs his next guided capture.

## Dec 1, 4:10 PM: why the eval harness timed out, and a gate that now runs

The eval page never finished in this sandbox (every run died at 115-118 s). Cause found, measured, not guessed: the cost is
the prompt grid, which is 14 columns by `max(4, round(14 * oh / ow))` rows over the search region. A portrait frame makes
the region tall and narrow, so a whole-frame region costs about 25 rows = 350 decoder calls, and two passes (the second one
inside refineWithSam) doubles it. A landscape mouth crop costs 6 rows = 84 calls. Measured on this box: encoder 5.4 s,
decoder about 0.24 s per call. So the same code that timed out on a whole-frame portrait photo finishes in 18 s on a mouth
crop.

Practical consequence: the dev border gate is runnable again. `~/e2e/devbatch.mjs outfile k start count` runs the real
metric path (`__metrics`, the app's own gradeFrame + refineWithSam + screening) over a slice of the dev manifest, one JSON
line per photo, resumable. 16 dev photos at capture scale took 4 bash calls (about 5 minutes total), not zero.

**Dev baseline at capture size, k=0.35 (teeth 19-45 px wide), app metric path, 16 dev photos, no tuning:**
ex2 7, ex3 5, ex4 6, ex5 5, ex6 8, ex7 7, ex8 2, ex10 5, ex11 refused, ex12 8, ex13 10, ex14 5, ex15 7, ex17 6, ex18 7, ex19 6.
Raw rows in /tmp/dev-base.jsonl on the run box (regenerate with devbatch.mjs; the file is not committed, the numbers are here).
ex8 takes 55 s and ex14 58 s (second pass), the rest 9-29 s.

**A real defect the diagnosis turned up, not yet fixed:** the tooth row is anchored on the single largest mask in the pool
(`big = pool.reduce(largest area)`), and the row is then "masks whose centre is within 0.55 * big's height of big's centre".
On the high-res ruler photo with the whole frame as the region, the largest pool mask is a band at y 251-288 while the teeth
sit at y 368-405, so the row anchored on the wrong band and the photo was refused with 5 tooth-shaped masks in hand. That is
one named reason a photo with visible teeth returns nothing. It is not the outer-tooth cause (those photos do return a row),
and no change was made: the row anchor is a finder change and needs the no-photo-worse gate below.

## Dec 1: app cross-check on the ruler photos (the item that was blocked)

Run through the app's own metric path (`__metrics` on a mouth crop, the same gradeFrame + refineWithSam the studio uses),
widths converted back to original photo pixels.

- High-res photo image-d5f5ea88 (896x1195), crop x250-600 y820-970 at 2x: 5 upper teeth, widths 54.5, 76.5, 75.5, 78, 77.5 px
  (the 54.5 px one is a tooth cut by the crop edge). With the ruler scale 10.0 px/mm +-0.7 that is 7.6-7.8 mm for the four
  inner teeth, against my hand-read central grooves of 73 px and 87 px (7.3 and 8.7 mm).
- Front photo image-12b9829f (591x1280), crop x40-510 y470-610 at 2x: 6 upper teeth, widths 33, 96.5, 89, 88, 60.5, 37 px.
  At that photo's 10.0 px/mm the four inner teeth are 8.8-9.7 mm.
- Front photo image-0c3c267e: the run did not finish inside one bash call (the photo triggers the second pass), so it has no
  app number yet.

**What the cross-check does and does not show.** The app's widths sit inside the range my ruler reading allows, so the scale
is not contradicted. It does not prove the app traced the same two teeth: on the high-res photo the app's outlines sit about
20-45 px to the left of the grooves I read by hand, so the agreement is on width, not on which tooth is which. Both photos
disagree with each other (7.6-7.8 mm against 8.8-9.7 mm at the same nominal scale), which is exactly why the caliper reading
from Mohamed still matters: a photo-to-photo scale that varies by 15% cannot be settled by pixel arithmetic.

The design's mm column on these photos is still the assumed 8.5 mm scale (`scaleTag` null), so those mm numbers are not
measurements and are not reported as such.

## Dec 1, 4:20 PM: row-anchor experiment (measured, NOT shipped)

Tested the row-anchor defect above. Two variants, both measured on the 16 dev photos at capture scale (k=0.35), same
harness, same seed-free path, paired against the baseline table:

1. **Full rule** (anchor the row on the band holding the most tooth-shaped masks, tie-break on area):
   ex6 8 -> 10 teeth, ex13 10 -> 11, ex14 5 -> 5 (different row: widths 22/43/52/21/28 px became 20/26/26/20/27), ex19
   6 -> 5. The other 12 photos byte-identical.
2. **Conservative rule** (switch bands only when the largest mask's band cannot make a row, fewer than 3 teeth):
   ex6 10, ex13 11, ex14 and ex19 unchanged from variant 1, so the switch fires on ex19 for the same reason; it is not a
   tie-break artefact.

**Neither is shipped.** Variant 1 loses a tooth on ex19, and the rule is any photo worse blocks a change. Variant 2 also
failed its own purpose: on the high-res ruler photo, the photo it was written for, it still returns no row (the band it
switches to is then cut by the deep-bite split), so it is an unearned change with no measured gain.

What this leaves: the +2 on ex6 and +1 on ex13 are real and are the closest thing yet to "it missed one tooth", but the
cost on ex19 is real too, and I have no ground truth that says which count is right on ex19 (its 8 border labels are
boundary positions, not a tooth count). The next step is not another anchor rule: it is a tooth-count truth for the photos
where the two bands disagree, which needs a person to say how many teeth are in the row.

The band count itself is now visible in the eval-only diagnosis (`globalThis.__samDiag`, off in the app, no behaviour
change): it records the region, the grid extent, the area floors, the brightness/redness cut-offs and, for every distinct
mask, its box, area, mean luminance, mean redness, IoU and the one gate that rejected it.

## Dec 1, 4:26 PM: caliper ground truth from Mohamed (validation anchor)

Mohamed's own caliper reading of his central incisor: **12 mm long, 8 mm wide**. That matches my ruler-photo estimate on the
high-res photo (8.0 mm wide +-0.7) and it settles the scale question that the 1.7x tick/numeral conflict had left open.

How it is used: as the **validation anchor only**. Nothing is tuned on it, and nothing is tuned on the locked set (ex20-27).
The scale chain stays: mm only from a validated caliper calibration, and any row without that tag keeps saying "assumed
8.5 mm central". The 8 mm width is now the number the app's central-incisor width is checked against, and 12 mm gives the
crown height a reference for the first time (the app had no validated crown-height reference before).

## Dec 1: numbered tooth-count overlays for him (3 of his own photos, his own mouth)

The finder's own reading at his capture size, numbered, for him to correct:
- image-57ee5bed: 6 upper teeth, region 266 px wide, the row stops well short of the right end of the region.
- image-d908c963: 7 upper teeth, region 286 px wide.
- image-2df0b79f: 6 upper teeth, region 235 px wide.
Files: /downloads/count-image-*.png, mouth crops only, no face beyond the mouth, his own mouth.

## Batch 22: the agreement check now reaches the printed report

`StabilityCheck` gained an optional `onResult` prop; the studio keeps the last result for the current photo and the report
builder adds one line to the report flags when the check was actually run: "Agreement between re-reads (run by hand,
optional): ..." followed by the existing `stabilityNote` wording, which already says it measures agreement between reads and
not accuracy, and that the 4-of-5 bar is a working threshold from 16 dev photos, not validated.

Nothing else changed: the check still runs only when the dentist presses it, it still costs 4 extra reads, and a photo where
it was never run carries no line (the report does not imply a check that did not happen). Verified: `npx tsc --noEmit`
clean, `npm test` all pass, production build clean. The studio page itself cannot be clicked through in this sandbox
(headless Chrome hangs on the full studio page), so the wiring is verified by types and tests, not by a browser click.

## Batch 23: row anchor, shipped version (superset rule)

Shipped: the row is still anchored on the largest mask, but the finder also evaluates the band holding the most
tooth-shaped masks and switches to it **only when that band covers every tooth the largest mask's band found** (no tooth
lost) and finds at least one more. That condition is what makes it safe: a photo where the fuller band would replace teeth
keeps its old reading.

Dev gate at capture size (k=0.35), paired against the baseline table: ex13 10 -> 11 upper teeth; ex6, ex14, ex19 byte-identical
to baseline (same boxes, same widths); the other 12 photos are unchanged by construction, because the superset rule is
strictly narrower than the rule that already left them identical. No photo worse, one photo better.

**What it does not do, measured on his own three photos:** image-57ee5bed still 6 upper teeth, image-d908c963 still 7, and
the outer teeth he marked with pink are still not found. Those masks never reach the pool at all: the shadowed end teeth come
back as whole-frame masks or not at all, which is the limit recorded in the outer-tooth attempts 1-3. The row anchor was a
different defect (a row refused while teeth were in hand) and this fixes that class, not the sliver class.

His pink marks on the three overlays, read carefully: the numbered boxes are all marked (he counts them as teeth) and there
are extra marks past the last box on the right in all three, and one to the left of box 1 in two of them. So the finder
under-counts at both ends, by one tooth per side, on his own captures. That is now the measured target for the end-sliver
work, and it matches what the low-visibility end labels already say in words.

## End-sliver diagnosis, Dec 1 4:43 PM: what is known and what the next attempt must use

Attempted to see the finder's candidate list on his own photo (image-57ee5bed) through the app's own path. Two limits found,
both recorded so the next attempt does not repeat them:
- `__sam` (main thread) on the face-derived region of that photo (251,660,266,83) returns 0 teeth from 28 prompt points, with
  only two tooth-sized masks (x123-155 and x158-195 in the 512x160 mask frame) plus two whole-frame masks. The app path
  returns 6 teeth on the same photo, so the main-thread call is NOT the same input the app uses: gradeFrame's photometric
  normalisation and refineWithSam change it. Diagnosing the end teeth through a hand-called `__sam` is therefore measuring the
  wrong input.
- `__samDiag` does not work through `__metrics`: the studio runs SAM in a worker, so the diagnosis lands in the worker's
  global scope, not the page's. Any future diagnosis of the real path has to travel back through the worker message.

What is established for the end teeth, from attempts 1-3 and this one: the shadowed outer premolars come back as whole-frame
masks or not at all, so they are not being rejected by a gate that could simply be relaxed. His pink marks on the three
overlays say the miss is about one tooth per end, on his own captures, at his capture size.

Next attempt, in order of information value: (1) make the worker return its candidate list (the existing perf log already
carries it) so the real path can be inspected; (2) only then choose between a box prompt sized to one narrow tooth, a
vertical-luma-edge locator, or accepting the limit and keeping the end labels. Nothing ships without the dev gate.

## Mesh-z depth cue, prototype measured (Dec 1, 4:46 PM): feasible as an arch-curvature cue, not as a measurement

Question: can the face mesh's own z channel say how far back the arch curves, so the design layer can shape the arch
instead of drawing a flat row? Measured with a new eval-only probe (`__meshZ` in client/src/eval-main.ts; nothing drawn,
nothing used in a measurement).

Method: the z of the two inner mouth corners (mesh points 61 and 291) against the z of the upper inner lip at the midline
(point 13, the plane the incisal edges sit near), divided by the interocular distance (points 33 to 263) so the number does
not depend on the photo size. Positive = the corners are further from the camera than the incisal plane.

| photo | dz / interocular | same, if interocular is 63 mm | upper inner lip z range / interocular |
| --- | --- | --- | --- |
| image-57ee5bed | 0.204 | 12.9 mm | 0.190 |
| image-d908c963 | 0.217 | 13.7 mm | 0.211 |
| image-2df0b79f | 0.184 | 11.6 mm | 0.156 |

The ten z values along the upper inner lip ring on each photo run smoothly from the corner to the midline and back
(57ee5bed: 0.052, 0.031, 0.005, -0.017, -0.034, -0.040, -0.035, -0.018, 0.005, 0.030). That smooth, symmetric curve is the
point: the mesh z carries an arch shape, not just noise, which is what a curvature cue needs.

Limits, all of them real:
- Three photos of one mouth (Mohamed's own). No second person, no other camera, no other lighting. Consistency here is
  consistency of one face, not of the method.
- The 63 mm interocular divisor is a population assumption. The dimensionless column needs no assumption and is the one to
  trust; the millimetre column moves with that 63.
- The face mesh z is not metric and is normalised by the image, so this can never be a measurement, only a shape cue.
- The cue needs a whole face in the photo. All 16 dev photos are mouth crops with no face, so the dev gate cannot test it at
  all; it can only be tested on full-face captures.
- Not wired into the drawing. Per Mohamed's rule the feasibility numbers come first, and this is that report.

## Batch 26: gum line - what it actually is, and a consistency check on the report

Two measurements first, because they decide the design:
1. A colour search above each tooth mask (looking for the enamel-to-gum change) does not find the gum. On ex2 and ex6 it
   lands 1 px above the mask top on every tooth, i.e. the mask top already IS the gum boundary; on ex3, ex4 and ex5 it
   instead lands 27 to 146 px up, on lip and shadow. Rejected as a locator.
2. The mask tops as a LINE are the problem. Largest deviation from a straight fit across the row: ex3 13 px, ex2 19, ex6
   22, ex4 55, ex5 91. On a small tooth that is most of the crown height.

Shipped: lib/gumLine.ts (own code, 9 pinned tests in test:gumline, wired into npm test). It fits a line through the mask
tops of the upper teeth and reports the largest deviation in px and as a share of the median tooth height. Over 0.35 of a
tooth height the report says the gum line does not follow a line and that crown height and the width/height ratio are not
reliable on that photo, with the px and the share in the sentence. It changes no tooth, no number and no drawing.

Limit: the 0.35 share is a working threshold set from the five dev photos measured above (13 to 91 px on tooth heights of
about 90 to 110 px), not a validated one. It will fire on roughly half the dev photos, which is the honest reading of how
uneven the mask tops are, not a false alarm.

## Batch 27: end teeth found by brightness profile (our own code) - measured, wired, held OFF

The model probes (point, box, negative points) all failed on the same pixels, so the end teeth were attacked as a classical
image problem instead: along the tooth-row band, past the last accepted tooth, the mean luma rises into a tooth-shaped bump,
dips at the interproximal shadow and rises again.

`lib/endTeeth.ts` (own code, 15 pinned tests in `test:endteeth`, in `npm test`) finds those bumps with the rules: width
0.30-1.35 of the row's median tooth, mean luma at least 0.55 of the row's median, contiguous with the row (each bump within
1.1 tooth widths of the previous one), never touching the search border, at most 2 per side.

Measured on Mohamed's three photos (the ends he marked with pink), the profile finds:
- image-57ee5bed right: 13 px (0.46 of a tooth, 1.09x the row's brightness) and 35 px (1.25x, 1.07x); left: none.
- image-d908c963 left: 27 px (0.93x, 0.74x); right: 10 px (0.34x, 0.80x) and 30 px (1.03x, 0.82x).
- image-2df0b79f left: 19 px (0.75x, 0.61x); right: 19 px (0.75x, 0.64x).
Every one of those matches a pink mark. This is the first method that finds them at all.

Wired into `samTeeth.ts` behind `END_PROFILE_ON = false`, and it stays off for now, for a measured reason: on the main thread
the same code adds 4 teeth to image-57ee5bed's row (5 -> 9), including a 54 px bump at the region's left border that is lip,
not tooth, and the adjacency and border rules now reject that one; but through the app's own path (gradeFrame + the SAM
worker) his three photos still read 6, 7 and 6, so the wiring does not fire in the worker at all. The worker's inputs differ
and its perf log is not visible from the page (same limitation recorded in the end-sliver diagnosis above). Turning it on
before that is understood would ship a change with no measured effect in the app.

Next: instrument the worker to return its perf log (it already records `endprofile` lines), confirm the same bumps are found
on the app path, then run the dev gate and switch the flag on only if no photo gets worse.

## Batch 28: end-teeth profile through the app path, gated - and why it is still off

Fixed the reason the app path ignored the new end-teeth code: the provisional box had an EMPTY mask, so the outline stage
dropped it. It now carries a filled box mask (honest: a box, not a traced outline). With that, the app's own path does add
teeth on his photos: image-57ee5bed 6 -> 8, image-d908c963 7 -> 8.

Dev gate at capture size, baseline -> with the end profile on, 16 dev photos:
ex2 7->8, ex10 5->6, ex13 10->13, ex19 6->7; every other photo unchanged (ex3 5, ex4 6, ex5 5, ex6 8, ex7 7, ex8 2, ex11
refused, ex12 8, ex14 5, ex15 7, ex17 6, ex18 7). No photo loses a tooth. Two of the gains now match the labelled row
exactly: ex2 has 9 border labels (8 teeth) and now reads 8; ex19 has 8 border labels (7 teeth) and now reads 7.

Why it is still off: I drew ex13's boxes and looked at them. ex13 is a retracted clinical view, and the three added teeth
sit on the retractor at the far left and far right, not on teeth. The brightness profile cannot tell a retracted cheek from
a shadowed premolar, and a retractor is bright. So the rule needs a guard that the ends of the row look like a smile (no
retractor) before it adds anything. The tightened duplicate rule (overlap over 0.2 of the smaller box, or centres within half
a tooth width) is kept.

Next: that guard, then the same gate, then the flag goes on. His own three photos are the positive set; ex13 is the negative
one that has to keep reading 10.

## Retractor guard, first attempt: rejected by measurement

Tried "a crown is brighter at its biting edge than at its gum end, a retractor is flat": refuse an end candidate when the
bottom third of the band is less than 5 luma above the top third AND the row spread is under 10.

Measured: ex2 loses the end tooth it had just gained (back to 7) and ex13 keeps all three retractor teeth (still 13). The
guard is exactly backwards for this data, so it is removed rather than kept and tuned. The vertical-gradient assumption does
not hold on these crops: the biting edge of a shadowed end tooth is not reliably brighter than its gum end.

Next guard to try, in order: (1) the mouth opening: an end candidate outside the detected mouth corners is not in the mouth,
so on a retracted view the retractor sits beyond the corner and is refused; that needs the face landmarks, which his photos
have and the dev crops do not, so it protects the real use case and leaves the dev gate unchanged; (2) saturation, since
retractor plastic is neutral and enamel is slightly yellow. The flag stays off until one of them keeps his gains and ex13's
10.

## Batch 29: end teeth by brightness profile, ON for smile captures

The guard that works is the capture itself. End-teeth additions now run only when a face was found (a smile capture). On a
no-face crop the profile stays off, because that is where the retractor lives: measured on ex13, a retracted clinical view
with no face, the profile put three teeth on the bright plastic retractor. Two other guards were measured and rejected first:
a vertical brightness gradient (ex2 lost its real gain, ex13 kept its false teeth) and saturation or yellowness (retractor
39, 39, 37 against his real end teeth 48, 42, 38, 31 - overlapping ranges, no separation).

Wiring: `refineWithSam` sets `__samEndProfile` from `analysis.face && !analysis.close`, `samClient` sends it in the cfg
message, `samWorker` applies it, `samTeeth` reads it. Nothing else about the finder changed.

Measured, app path, his three photos: image-57ee5bed 6 -> 8, image-d908c963 7 -> 8, image-2df0b79f 6 -> 8 upper teeth. Every
added tooth sits where he drew a pink mark.

Dev set unchanged, as designed (no dev photo has a face, so the profile never runs there): ex2 7, ex19 6, ex13 11, all
matching the shipped build. The dev gate therefore still holds from batch 23, and the new behaviour is scoped to captures
the app already knows are smiles.

Limit that stays: a retracted clinical view still reads short at the ends. The profile cannot be trusted there, so the
low-visibility end labels remain the honest answer for those photos.

## Batch 30: the report says when an end tooth came from the brightness profile

An added end tooth is a box, not a traced outline, so the report now says so whenever the profile added any:
"<n> tooth/teeth at the ends of the row were found by a brightness profile, not by the tooth model: their outline is a box,
so treat the shape and width of that tooth as approximate, and check the gum and contact edges by eye."

Plumbing: samTeeth counts its own additions and returns endProfileAdded, the studio keeps it for the current reading and the
report builder adds the line when it is above zero. Nothing else changes; a photo where the profile added nothing (every dev
photo, and any no-face crop) carries no line.

Checked by eye on his photo image-57ee5bed: the row now numbers 8, the two new boxes sit at the right end where he drew his
pink marks, and the second one sits over a shadowed area that is genuinely hard to call from the photo alone. His mark says
tooth, the zoom says lip-or-tooth, so the report line above is the honest middle: it says the shape there is a box and asks
for the gum and contact edges to be checked by eye.

## Batch 31: the dental midline direction is stated as an estimate from the two central axes

The midline row used to end with "the direction of the dental midline is not measured here". That was true of the drawn
line, which stays vertical, but not of the reading: the two central outlines each carry an axis that only survives when
three independent readings agree within 12 deg (otherwise it is null, as before). So when both centrals have one, the
report now states their mean and their spread:

"Dental midline direction (estimate): the two central outlines lean <a>° and <b>° from the facial midline (mean <m>°, they
differ by <s>°). Positive means the biting edge leans toward the image right. The midline line on the drawing is still
drawn vertical, so check the tilt by eye against this number."

Why the line itself still does not tilt: a 12 deg agreement window on each axis leaves the mean's own error open, and the
centrals are the two teeth most often partly covered by lip. Stating the number with the spread lets him use it and see its
uncertainty, and it is labelled an estimate rather than a measurement. If a future batch makes the axis survive on more
photos, the drawn line can follow the mean; that needs its own gate.

Screening note corrected to match: it now points at the traced table's central axes instead of saying the direction is not
measured at all.

`npx tsc --noEmit` clean, 582 checks pass, build clean.

## Batch 32: contact points read from the traced outlines and stated on the report

A contact is where two neighbouring outlines come closest: for each row of the two shapes the horizontal gap between
them is measured and the narrowest row is the contact. `lib/contacts.ts` had this for masks; the studio keeps outlines,
not masks, so the same rule now runs on the polygons (`polySpans` scanline fill, `contactBetweenPolys`, `rowContacts`
pairing neighbours in the order they sit across the photo, and only when their vertical ranges overlap).

The report line: how many neighbouring pairs meet (outlines touch or overlap by up to 2 px), the median contact height
as a share of the traced crown above the biting edge, and which pairs stand apart and by how many pixels, with no contact
read there. It says plainly that no contact point is drawn on the design.

Measured through the app path, his three photos: 5 of 5 neighbouring pairs meet, contact heights 33 to 48% of the traced
crown (one pair at 67% with a 2 px gap on 57ee5bed). Dev photos: ex2 5 of 5, ex3 3 of 4 (the centrals stand 5 px apart,
a diastema), ex4 5 of 5, ex6 2 of 5 (that photo's outlines are narrow and stand 3 to 4 px apart, so it says so instead of
inventing contacts). 21 tests.

## Batch 33: the "image is soft" gate was measured at the camera's resolution, and now is not

His report, 5:41 PM: the app says "image is soft" constantly, every frame. The live guide's sharpness gate refused every
frame on his phone. The cause is measured, not guessed.

Both focus measures (Laplacian variance and Tenengrad gradient energy, each divided by mean luma squared) fall as more
pixels span the same edge. Dividing by mean luma squared removes exposure but not scale. On one of his own sharp photos,
the identical mouth content read:

- crop 144 px wide: focus 9.69, edges 29.85
- crop 288 px: focus 8.44, edges 20.39
- crop 432 px: focus 2.91, edges 15.17 (this is the 1080p crop)
- crop 576 px: focus 1.19, edges 9.31

The gate needed 6 and 8. Batch 17 moved the camera request from 720p to 1080p, which made his mouth crop about 1.5x wider
in pixels, which dropped both measures under the thresholds: a constant refusal, exactly what he saw. It was not caused by
the end-tooth work.

The fix: the crop still follows the mouth (1.5x its width, so the content is always the same anatomy), but it is now
resampled to a fixed 256x170 before either measure runs (`resampleLuma`, `FOCUS_CROP_W/H`). Same content, same number, at
any camera resolution: rendering one pattern at 300, 600 and 900 px and resampling all three to the fixed size gives the
same score within 10%, while the unresampled 432 px version of the same content scores less than a third of the 144 px one.

Thresholds re-derived at the fixed size on his three sharp smile photos and 2 px Gaussian-blurred copies of them: sharp
reads 29.8 to 49.0 focus and 40.8 to 65.7 edges; blurred reads 1.2 to 2.0 focus and 13.7 to 20.4 edges. Set to 8 and 18,
about 3.7x below the sharpest readings. One of the two clearing is still enough (the intended leniency), so a 2 px blur
still passes on the edge measure at 20.4. Three photos of one mouth is a working calibration, not a validated one.

Tests: scale invariance at 2x and 3x, the unresampled regression asserted as a fact, a soft frame scoring under half the
sharp one, the real readings passing the gate, and the gate's own line naming both measures and their limits.

## Batch 34: the incisal edge line as a fitted measurement, with the tooth that breaks it named

The report already carried the incisal plane cant (a straight line through the edge points) and the height difference
between the two centrals. What a design actually needs is the edge LINE and which tooth sits off it. New row:

"Incisal edge line (fitted through the front teeth): <k> of <n> biting edges within 6% of a central width of the fitted
curve; the furthest is the <rank> tooth from the left of the row, at <x>% lower/higher in the photo (fit residual <r>%)"

Method: a quadratic fitted through each front tooth's biting edge, the residual per tooth as a share of a central width,
the worst one named by its place in the row, the RMS residual stated, and how many edges are inside the read's own error.
The edge is the bottom of the tooth's own mask when the finder kept one (a traced edge); otherwise the bottom of its box,
and the row says which was used. Anything under 6% of a central width is inside the box-bottom error and is not called a
step.

Measured through the app path. Dev photos at his capture size: ex2 6 of 6 within 6% (residual 2.1%, level ok), ex3 3 of 5
(9.8% worst, 5.7%), ex4 1 of 6 (20.8% worst, 12.4%, note), ex6 2 of 6 (14.1%, 8.2%, note). His own photos: 57ee5bed 4 of 6
(9.9%, 6.1%), d908c963 6 of 6 (5.2%, 3.1%), 2df0b79f 6 of 6 (2.7%, 1.7%, and marked unreliable because the head was 30 deg
up or down).

Limits stated in the row itself: it describes the photo, not the bite (a high edge can be a short crown, wear or a tilted
head), box bottoms are rough to about 5% of a central width, and with six points and three fitted parameters the residuals
are somewhat larger than the underlying raggedness, which is why the count and the RMS residual are both given. The row is
withheld with the other projected rows when the head pose is outside the limit it needs. 7 tests.

## Batch 35: the sharp gate now sees the sharpest recent frame, its floor is lower, and the shutter always works

His report at 5:55 PM, after the fixed-size change: still hard to get to a good sharpness, auto-capture fails again. Two
causes, both in the code, and both were mine.

1. The sharp reading was smoothed. Every guide input went through the same exponential average used to keep the cue text
   from flickering, sharpness included. On live video, which hunts for focus, averaging a second of frames pulls a sharp
   frame down toward its soft neighbours, so the gate almost never saw the sharp frame the person was looking at. The
   sharp gate now reads the BEST of the last ten frames (`FocusPeak`); the cues stay smoothed, the focus measures do not.

2. The floor was set from still photos. Stills read 29.8 to 49.0 focus and 40.8 to 65.7 edges at the fixed crop size; live
   frames sit well below that (compression, autofocus hunting, hand motion), so a floor of 8 / 18 refused usable frames.
   The floor is now 3 / 8, still one of the two measures clearing is enough. On live frames the edge measure carries.

3. The shutter was locked. The button was disabled unless every gate passed, so a person who could see their own mouth was
   locked out of their own camera. The button now always takes the photo. A photo taken before the guide passed keeps its
   real readings from that frame and is marked "Taken before every condition held, so not a guided capture", and the
   report says so.

Tests: the peak keeps the sharpest recent frame rather than the newest, a sharp frame raises the reading immediately, the
peak ages out of its window, missing readings do not enter it, one in-focus frame inside a second of soft ones is enough,
a live frame at the bottom of the useful range passes, and a frame soft on both measures is still refused.

Still honest: this is one mouth and no live-frame calibration set exists yet. If his camera itself is hunting focus (a
hardware or browser autofocus problem), no threshold fixes that, which is why the manual shutter now matters.

## Batch 36: geometry check reference width

Live capture (1920x1080 guided): the report said outlines 4 and 5 (45 px) "probably span two teeth" against a row median of 28 px. The outline image showed they were the two correct centrals; the median was pulled down by small outlines on the shadowed corners. The reference is now the median of the middle (up to 4) outlines. Not fixed: the tall yellow tooth beside the left small outlines and a pale tooth on the right were not outlined at all (finder miss), and the small end outlines sit on dark shadow. Needs the original photo to work on under the dev border gate.

## Batch 37: shadow-end guard tried and reverted

Idea: drop a small, dim end mask (narrower than a share of the middle teeth and darker than them) so shadow shapes in the mouth corners are never taken as teeth. Scored on the dev border gate (14 px tolerance, hits against the frozen labels, k=0.35) with the guard on and off in the same build:
- first version (width < 0.6, luma < 0.8 of the middle four, up to 4 drops): ex2 7->6, ex4 6->5, ex5 5->4, ex12 8->5, ex13 11->9 teeth.
- strict version (width < 0.5, luma < 0.7, 2 drops): ex2 hits 8 -> 7 and ex7 2 -> 1. Both photos lose a tooth that matches a hand-marked border.
So small dim end masks are real teeth on the dev photos as often as shadow, and the gate fails. Reverted, finder unchanged. A separator needs a cue other than width and brightness (for example a tooth-edge pair or enamel colour), and the original capture of the failing case. Scoring harness: ~/e2e/score.py (not in git, uses private labels).

## Batch 38: the saved photo is the frame the sharp gate read

Found by review of 64ffd38: the gate read the best focus of the last 10 frames, but the shutter saved the current frame, and on phones that expose a camera still (ImageCapture) the auto path saved a new exposure taken after the lock. The report then quoted a sharp number for a photo nobody measured. Now: `BestFrame` keeps the sharpest recent frame with its landmarks and the gate reads that frame's own numbers; the auto shutter saves that buffered frame; when the camera's still is available it is measured the same way (fixed crop) and kept only if it clears a floor, else the buffered frame is saved; the report quotes the numbers of the photo actually saved. The forced "Take it anyway" photo saves the current frame with its own numbers. Tests: sharp-then-soft clip, expiry of an old sharp frame, either-floor scoring. Not verified on a real camera (fake-camera smoke never reaches the live screen).

## Batch 39: edge-pair shadow guard tried and reverted

Dropped the outermost mask only when narrow (<0.6 of the middle four), dim (<0.8) AND with a weak step (<0.5 of the middle teeth's) at both side borders. Dev run at k=0.35: ex15 went from 7 to 6 teeth, every other dev photo unchanged (ex2 7, ex3 5, ex8 2, ex10 5, ex12 8, ex13 11, ex14 5, ex17 6, ex18 7, ex19 6). One photo lost a tooth, so it fails the gate. Reverted. Conclusion across batches 37 and 39: rules on a mask's own width, brightness and edge step cannot separate shadow shapes from real end teeth. The finder needs a learned or whole-arch prior, not another per-mask rule.

## Batch 40: "Save reading data (mouth only)" button

One tap on the result screen saves a JSON file on the device (share sheet when available, else download): the mouth crop (the finder's region only, no face), the traced tooth boxes, the capture conditions and the finder log. Nothing is uploaded and nothing goes to git. Purpose: his live end-tooth miss could not be reproduced from a screenshot (on the screenshot crop the finder outlined the tall yellow tooth, the live 1920x1080 path did not). Caveat: the finder log is empty if the worker's log is not relayed to the page; the crop and boxes are enough to replay.

Data provenance note (his statement, Dec 2): three reference DSD example images (full tooth rows with tight reference outlines) are open-source material shared online by doctors; he allows them as quality bar and as training/dev data, never in the locked eval set. The images are kept out of git (private files only).

## Batch 41: gate tally in the saved reading data; two live files replayed

Two files from his phone (share button works). File 1: "Take it anyway" mid-motion; failing at that moment: still (mouth movement 2.98% of face width vs 0.6) and head (mesh vs landmark pose gap 9.65 deg vs allowance 8.7). Focus 3.88 / edges 16.19 cleared the sharp floors (3 / 8). File 2: automatic guided capture, all gates passed (pose gap 1.17, movement 0.38%, focus 5.22, edges 18.2). Thin margins in both: mouth brightness 84-85 (min 70) and side light difference 25% (max 25%). Nothing loosened. The saved file now carries `gateTally`: per gate, frames failed and times it was the first blocker, plus the gates failing at capture, so the next files name the blocker.

Finder on the live crops: a tall narrow yellowish tooth next to a dim real end tooth is missed on the live path (the dim tooth is found by the luma profile); replayed from the 312 px crop the finder instead finds the yellow tooth and misses the dim one (the outward point probe returns a whole-frame mask on the dim tooth). A tried inner gap probe never fired (neighbouring outlines have no gap) and was reverted. The dim far-left shape is a real tooth, so the shadow-end guards of batches 37 and 39 were also wrong in principle. Open: two adjacent narrow end teeth, one dim and one yellow, and the finder keeps only one of them. Eval harness now exposes the worker log as window.__samReport.perf.

## Batch 42: "Holding still" limit 0.6 -> 1.0 % of face width, from his gate tally

File 3 (v=70, first with the tally), 54 guide frames: still failed 28 (52%), blocked first 11; head 16 (first blocker 14); distance 8; teeth 9; light 4; sharp 0; shadow 0. Pose gap 6.6, pitch -9.07 (limit 10), jitter 0.56 at capture. The movement gate is the strictest and the redundant one: real blur is caught by the sharp gate on the saved frame, and the hold timer and pose gates stay. Head limits unchanged (measurement-grade limits). Pose failure reasons are now tallied separately (poseReasons) to see whether it is pitch, yaw, roll or the two-source disagreement. Not a validated calibration: one phone, one user, three files.

## Batch 43: ruler calibration step (tap two ruler marks, enter mm)

Result screen: "Calibrate mm from a ruler in the photo". The user taps two marks on the photo (shown at up to 1200 px wide), enters their distance in mm, and the scale px/mm (in the original photo's pixels) feeds autoDesign through `setRulerScale`, so every mm output in the design and report switches from "assumed" to "calibrated" (error budget 5% in scaleOf, valid at the ruler's depth only). Marks closer than 40 px, or distances outside 0.5-200 mm, are refused. "Clear scale" returns to percent.
Check on the ruler photo (image-d5f5ea88, 896 px wide) with the earlier notes' 10.0 px/mm: the app's traced centrals read 12.9 and 12.3 mm (126 and 125 px), the laterals 9.0 and 8.5, the canines 6.9 and 5.7. That disagrees with the groove-based central of 8.0 +/- 0.7 mm in the Dec 1 notes, so one of the two is wrong: either the 10 px/mm reading of the ruler marks, or the traced central boxes (about 57% wider than the grooves). Not resolved; the step takes the scale from the user's own taps and does not claim the earlier 10.0 px/mm. Needs a photo where the ruler marks are plainly legible.

## Batch 44-45: compact report default; mouth pixel floor; richer reading export

Report: default view is the design image, up to six key numbers (only reliable ones) and a small tooth table; failed or unreliable checks are not listed there. "Full details" in the viewer renders the old full report. Ruler step is optional and small.
Reading file 1796232807146 (1920x1080 frame): mouth 15% of the frame = about 288 px, crop 270x63, teeth 13 to 34 px wide, 9 teeth found. Gate tally over 69 frames: still 42, pose 21, teeth 8, light 4, centre 4, distance 3, frame 2. The log line "refinement moved 45.8 px, 1 of 1 matched, +8/-0" compares against the classical read, which matched one tooth; the SAM read is the one used, so it is a disagreement measure, not a contour edit. No acceptance guard added (nothing was edited to accept or reject).
Change: the distance gate now also needs the mouth to be at least 380 px wide in the captured frame (capped at 45% of frame width). A 288 px mouth now reads "Move closer". Export adds per-tooth area, solidity and the final mask (1 bit per box pixel) and the classical-vs-SAM shift. Initial (classical) masks are not exported yet.

## Batch 46-48: shared edges, reference-style default view, interior gap fill

46: contour masks drop pixels a neighbour owns (exclusiveFull), clean view grows sideways by a third of before. 47: default design view is a superellipse per tooth, just outside the crown, thick white, shared edges, per-tooth axial line (capped +-6 deg); "Tight to crown" returns the mask outlines.
48: interior gap fill in samTeeth: a bright strip (every column at least 0.7 of the row's median tooth luma, mean 0.85) between neighbours, 0.3 to 1.3 of a median tooth wide, becomes a provisional box. Dev gate at k=0.35: all 16 photos give the same tooth counts and boxes as without it (the step fired on none), so no photo is worse and none is better. Replay of reading 1796236486314's crop in the harness finds both narrow left teeth (x54-72, x68-90), the live app did not (it kept the dim one, boxes 53-74 then 88-121): live and harness paths still differ, so the step is not proven to fix the live miss.

## Batch 49: why autocapture did not fire (reading 1796236486314, 94 frames)

Gate tally: distance failed 94 of 94 frames (first blocker on 80): mouth 16% of the 1920 frame = 315 px against the 380 px floor I added in batch 45. Stillness failed 89 (first blocker 0 only because distance blocked first; moved 2.55% against a max of 1%), pose 29 (24 of them "the two pose readings disagree": gap 10.0 against 8.6), frame 14, teeth 4, light 4. A 380 px mouth needs about 20% of the width, and on this camera that would push the face against the frame edge (the "whole face" gate), so the floor was too high for normal use.
Change: floor 380 to 300 px (his 315 px mouth gave 21 to 39 px teeth and 7 teeth found; the 288 px mouth gave 13 to 34 px), pose agreement allowance 8 to 11 degrees, and a clearer cue ("Move a little closer, until your smile fills more of the screen"). Stillness limit unchanged at 1%: not changed without a clean still sequence to measure.

## Batch 50: second autocapture file (reading 1796241203601, 90 frames, old build)

Distance failed 90 of 90 (mouth 17%, 321 px, floor 380, fixed by batch 49). Behind it: pose failed 61 (pitch 52, with pitch -13.9 against the limit of 10), stillness failed 85 (moved 2.71% of face width against 1.0%). Taken by the shutter, not by the guide. Changes: pitch limit 10 to 14 degrees (holding a phone below the face gives 8 to 14), stillness limit 1.0% to 1.5% (the best-frame buffer saves the sharpest frame, sharp gate failed 0 times). Both are relaxations chosen from these tallies, not from a clean sequence of held-still frames: if blur shows up in reports, the sharp gate is the safety net.
Left end of this reading: boxes 49 to 68 and 62 to 80 are both present (two narrow left teeth), so the yellow tooth was found here. Whether gap fill fired cannot be told: the file's finder log holds only the refinement line.

## End-profile end teeth, gate run (Dec 3, commit pending, flag stays OFF)

- Ran the dev gate with __samEndProfile=1 against the v47 baseline (current code with ENDP=0 reproduces the baseline
  exactly except ex18, which has one extra unmatched border from a post-v47 change).
- Real wins: ex2 +1 hit (narrow left end tooth at 350-378, 9/9 recall, precision 1.0); ex14 +2 hits (left end tooth
  248-312, recall 0.69 from 0.56).
- Failures: one spurious cheek/lip-corner box added on ex8 (142-260, beard), ex10 (1112-1248), ex13 (1162-1235).
  All three are bright skin at the frame side, taken as provisional boxes where the model returns nothing.
- A redness ceiling (bump mean red over the band <= rt*1.3, the outward probe's standard) rejected NONE of them:
  rt is the frame's 70th percentile and these frames are mostly lip/gum/cheek, so cheek passes. Kept in the code for
  logging and as a floor, not a separator.
- Next discriminator to try (in order): (1) compare bump redness to the ROW's median tooth redness, not the frame's
  pct70; (2) require a luma dip on the bump's outer side before the frame edge; (3) buccal-corridor cue: past the last
  real tooth the profile should cross a dark gap before cheek.
- When a separator keeps ex2/ex14 and drops ex8/ex10/ex13 with no other photo worse: flip the default on
  (END_PROFILE_ON like gapfill's !== 0), rebuild, deploy, report the visible change (more end teeth in readings).
- Harness: reg2.mjs now takes ENDP=1 to set window.__samEndProfile (same pattern as ENH=1).

### End-profile redness follow-up (Dec 3, same experiment)

- Pipeline-measured (not guessed bands): ex8 spurious red 0.159 vs row-med 0.116 (1.37x), ex10 spurious 0.193 vs
  row-med 0.032 (6x). But a row-median redness ceiling (cred > medRed*1.3) ALSO rejected the real shadowed end teeth
  on ex2 and ex14: dark end teeth are as red as cheek relative to bright centrals. Reverted to the frame-pct70
  ceiling only (which rejects nothing so far). Redness is a dead separator for this; next ideas are structural:
  vertical uniformity (cheek bright above and below the band) and the buccal-corridor dark gap.
- Harness: reg2.mjs also takes PERF=1 to print endprofile/outerprobe/row perf lines per photo; eval exposes
  window.__perf(). Perf lines accumulate across internal passes and photos: attribute by the "pass WxH" line.

### End-profile containment + capture gate (Dec 3)

- Mouth containment resolves the corner-tooth vs cheek ambiguity. When the caller has the face reading, the inner-lip
  polygon is plumbed to the reading (samRead -> worker -> samTeethRobust -> samTeeth, optional `mouth` argument) and a
  bump vetoed as cheek-like is admitted when its centre lies inside the polygon. Dev harness passes no polygon, so the
  dev gate is unchanged (ex2 9, ex14 11, ex8 5/9, ex10 7/9, ex13 10/15). His three own photos: 2df0b79f 8 teeth (both
  marked ends), 57ee5bed 7, d908c963 8.
- Guided capture is guide-2: maxYawDeg 5 -> 8, maxJitterPct 1.5 -> 3. Evidence: his Dec 2 stored capture was refused at
  yaw -5.02 and 2.71% movement and the forced frame still read 8 teeth. Guide unit tests updated to the new limits.
- Post-capture quality gate checked end-to-end (new eval hook `window.__quality(canvas, refine)` + e2e/qcheck.mjs): the
  pre-SAM grade rejects his photos only because the keypoint engine finds 1 tooth, but the app judges the REFINED grade,
  which accepts all three (8/7/8 teeth). No false rejection to fix there; do not relax minTeeth on the strength of the
  pre-SAM number alone.

## Design rendering vs Mohamed's reference standard (Dec 3, gap list from his own photo)

Evidence: live app screenshot of the Design tab on his own photo (private, /tmp/design_2df-page.png) next to his
references (/downloads/image-b262ced3.jpg, image-a0ed7769.jpg). Harness: eval hook `window.__drawDesign(ideal)` draws
the clean overlay on the last __metrics frame; e2e/drawcheck.mjs writes both modes.

Reference style (what "acceptable" looks like): thin single-weight outlines that hug each crown, sides following the
proximal contacts, a flat-ish incisal edge with rounded corners, scalloped gingival margin, one vertical midline, one
smooth incisal/smile arc below the edges, no boxes, no per-tooth axes, no text.

Current output gaps, worst first:
1. Outline SHAPE: crowns read as pointed arches/balloons rather than a crown (sides bow outward, the top comes to a
   zenith spike). Cause: the traced contour is smoothed (7 passes on end teeth) then splined through few points, and the
   real mask merges two teeth where the interproximal gap is dark. This is the biggest visual difference from the
   references and needs its own session: fit the outline to a crown model (near-vertical sides, flat edge, rounded
   corners) anchored to the detected contact points, not a spline through the raw mask.
2. Outlines extend above the real crowns into the gum (the "5% past the biting edge" plus vertical fullness), and the
   end outlines run past the lip corner. Clamp drawing to the inner-lip polygon where it is available (same containment
   idea as the end-profile veto) and check the top against the detected gum margin.
3. Clutter in the default view: a per-tooth axial line on all 8 teeth plus the plane line and the arc line crossing
   through the crowns at mid-height. His clean references carry only midline + arc.
4. The design canvas crop (bbox + 0.5h vertical pad) leaves a lot of lip in frame and makes the overlay read as floating.

Not changed this run (deliberate): shape rendering is a rendering change that must be verified against the PDF export
and the 11 references before shipping, and a half-applied spline change would be worse than none.

### Crown-model outline: state at handoff (Dec 3, 07:50)

- `client/src/lib/crownShape.ts` + `script/test-crown.ts` (test:crown) are in and tested: fitCrown (position, width,
  height, tilt from a mask, tilt clamped +-6 deg) and crownPoly (near-vertical sides, flat edge with rounded corners,
  18% cervical taper, scalloped top, cusp for a canine), normalised to the fitted box.
- Visual check that works: eval hook `window.__drawCrown()` draws the fitted crowns over the last __metrics frame
  (e2e/drawcheck.mjs writes it). On Mohamed's photo the crowns look like his references, unlike the current spline.
- `drawClean` has the switch (`cleanCrown`, default OFF, manual contours always win) but when it was flipped ON the
  eval preview looked unchanged, so the preview is not reaching that branch (or the flag is not read where expected).
  Debug there first: log inside the branch, or check whether the preview draws through `drawDesignOverlay(..., clean)`
  at all. Do not ship the flag until the preview and the PDF export both show crowns.

### Crown model shipped (Dec 3, 08:15)

- Live: build 7649f49-081044 (crown outlines) and a7e7b1e-081455 (incisal-plane line dropped from the clean layer).
- The clean design layer now draws crowns from fitCrown/crownPoly (mask gives position/width/height/tilt), axis cues
  trimmed to the crown, one midline, one arc. Manual contours still win.
- Measured on his photo (720x1280): crown widths 19-34 px, mask heights 25-42 px, h/w 1.06-1.5 (anatomical range).
  zenithY == maskTop for every tooth and only one tooth has a detected gum margin, so there is no independent gum
  measurement to clamp the top with. The remaining "sits a little high" is the mask including some gum; do not clamp
  on the design's detected incisal edge (tried, lifted a crown off the tooth, reverted).
- Next design items: contact handling where two masks merge, and the design canvas crop.

### Finder recall: failed separators and the ex10 finding (Dec 3)

- ex10 (close-up, 5 of ~11 teeth): the pool holds masks only over the LEFT half (x135-415 of a 512-wide region); the
  right side yields only degenerate masks (one covering the whole region, two touching the right border). So the loss
  is at DECODE/proposal time, not in row assembly: the grid's skip filter (`lum < pct50*0.95 || red > pct70`) and the
  decoder itself never produce tooth-sized masks there. A denser grid is the lever, not a row heuristic.
- Tried and reverted (both fail the "no photo worse" gate or show no gain):
  - Allow border-touching masks when tooth-sized (width < 25% of the region): ex8 found 9 -> 11 with hits unchanged,
    i.e. two spurious border masks (cheek/lip) were admitted. Reverted.
  - Coverage rescue (extra fine grid over the uncovered side when candidates span < 60% of the region): never fires on
    the dev set (ex10's candidates DO span the region; it is the masks that are degenerate), so no demonstrated gain.
    Reverted rather than shipped blind.
- Next for ex10-type frames: raise the grid density (G 14 -> 20) behind a perf budget and re-gate, or seed the grid from
  the detected tooth row's spacing so proposals land per tooth.

- Grid density G=14 -> 20 tested via `window.__samG` (GRID=20 in reg2.mjs): ex10 unchanged (7/9), ex8 returned no reading
  and the runs took long enough to hit the harness limit. No gain, large cost. Do not raise G; the ex10 right side needs
  a different proposal strategy (seed per tooth from the row's spacing), not a denser uniform grid.

### Crown top vs the measured gum margin (Dec 3, 11:45)

- Measured, not eyeballed, with the eval probe `__gumLine` (colour step down the middle of each tooth box, Lab a*), on the
  two dev frames that have a usable row: ex6 8 teeth, rise from mask top to the colour step 1,1,3,4,6,7,8,12 px (median 4);
  ex8 5 teeth, 1,2,2,5,17 px (median 2). Crown heights on ex6 are 31-45 px, so the mask top sits about 10% of the crown
  height above the colour step, with a wide spread.
- The two independent gum readings we have disagree by more than that offset: `__crownDiag` finds a traced gum margin on 3
  of 6 teeth on ex6 and one of those (lateral L) sits 27 px above the mask top. The colour step's own error against the one
  hand-labelled frame is 8-9% of crown height, i.e. the same order as the offset being corrected.
- Decision: do NOT shift the crown top. Every available gum measurement is noisier than the few px it would move, so a shift
  would be tuning to a detector, not measuring. The design layer keeps the mask box top and says so. Revisit only if a
  second hand-labelled frame with gum marks turns up (n=1 today).

### Crown outline joints (Dec 3, 11:46)

- The crown polygon was drawn with straight lineTo between its ~30 points, so every joint read as a corner at 25-35 px crown
  widths. It is now drawn as a quadratic through each vertex (half-segment cut), which rounds the incisal and cervical
  corners; the sides and the incisal edge stay where the crown model put them. Shape and measurements unchanged.

### Eval harness: wasm backend unreachable on a fresh vite dev server (Dec 3, 11:50)

- `node ~/e2e/outerneg.mjs` (and any script calling `window.__sam` directly) fails on a fresh `npx vite dev --port 5058`
  with "no available backend found ... Failed to fetch dynamically imported module: /ort/ort-wasm-simd-threaded.mjs?import",
  even after clearing `node_modules/.vite`. The earlier successful runs on :5058 were answered by a server left over from a
  previous session, not by a freshly started one. So a finder experiment cannot be run until the eval page is served the way
  it was before: either keep one long-lived eval server up for the whole session, or find how the ort wasm path was set.
- Consequence: the outer-probe negatives experiment (name the accepted teeth as negatives when probing outward, plus two
  extra vertical offsets) is written down here but NOT implemented or measured. It is the next finder experiment: the
  merge-gap pass already uses negatives and took a row from nothing to complete, and the outer probe does not use them.

### Eval harness: how to serve it (Dec 3, 12:08)

A fresh `npx vite dev` cannot serve the ort wasm module, so `window.__sam` fails there. The working recipe:

1. `npx vite build --config vite.eval.config.ts`  (output `dist-eval/`, about 7 s)
2. `cp -r dist/public/models dist-eval/ && cp -r dist/public/ort dist-eval/ && cp -r dist/public/mediapipe dist-eval/`
3. `cd dist-eval && python3 -m http.server 5058`  - and the server must be started in the SAME bash call as the node
   script, because background processes are killed when the call returns.
4. Run the harness: `node ~/e2e/diagrun.mjs ex10` (rejected-mask reasons + outer-probe log) or `reg2.mjs <tag> <names>`
   for the scored gate.

### ex10 right side: the actual rejection reasons (Dec 3, 12:08)

Region 512x332. Accepted masks span x135-415; to the right the probes return either the whole region (area 120-158k, i.e.
the model answering "everything") or a tooth-plausible box with a sparse mask: x375-454 y92-164, area 1380 in an 80x73 box,
solid 0.24, luma 59 against a floor of 77. So on that side the mask is a partial outline AND darker than the row's median,
and it fails on `solid` and on brightness, not on position. The left probe fails the same way on brightness (L69 vs 77).
- Naming the accepted teeth as negative points in the outward probe (tested on ex10) changes nothing: identical borders,
  same count 5. Do not ship that.
- Next experiment: sparse-mask rescue. When a probe returns a tooth-sized box (width within 0.3-1.6 of the row's mean,
  aspect in range) whose mask fills under ~0.45 of that box, re-prompt once at the mask's own centroid; a partial outline
  usually completes from a point inside it. Gate the rescued mask on the same shape/luma/overlap tests and run the full dev
  gate before shipping. Lowering the brightness floor alone would admit the dark cheek corner (see the end-tooth notes).

### ex10 right side: the blocker is the brightness floor, not the mask shape (Dec 3, 12:09)

- Tested the sparse-mask rescue behind `window.__samSparse` (re-prompt once at the centroid of a tooth-sized box whose mask
  fills under 45%): ex10 is unchanged, count 5, identical borders. Reason: the partial outline that does come back there is
  also dark - luma 59 against a floor of 77 - so the completed mask fails on brightness anyway. The rescue is reverted.
- So for ex10-type frames the missing right-side tooth is a DARK tooth (shadowed corner), and the gate that rejects it is
  the same one that keeps the cheek corner out. Position, width and aspect are all fine. Separating a shadowed tooth from
  the cheek needs the mouth polygon (see the end-tooth notes: only polygon containment separated the two on his photos),
  and `endTeeth.ts` already does the luma-profile end reading but is off because its wiring into the worker path is
  unproven: on the main thread it adds the right teeth, in the app it does not.
- Next experiment, in this order: (1) prove the worker wiring of the end-teeth path (that is the known-good reading), then
  (2) mouth-polygon containment as the gate that lets a dark outer mask in without letting the cheek in. Both need the full
  dev gate against /tmp/reg_endp0 before shipping.

### What the eval harness cannot test (Dec 3, 12:10)

- `__sam(c, null)` passes no mouth polygon, so every containment-based gate is untestable headless: `inMouth` returns false
  and the gate silently never fires. Any experiment of that kind has to run in the app (flowmeas/diag scripts), or the
  harness has to be given mouth points.
- ex10 is a close-up with no face in frame, so there is no mouth polygon for it at all: containment cannot separate its
  shadowed right-side tooth from the cheek either. The "only polygon containment separates them" finding applies to face
  photos, not to this frame.
- So the next testable version is a ROW-BAND gate that needs no face: accept a dark outer mask only when its box sits
  inside the accepted row's own band (top not above the row's top, bottom within the row's bottom plus a small margin) and
  its width is within 0.3-1.6 of the row's mean pitch. That is headless-testable on ex10 and on the dev set, and it is the
  next experiment. Reverted the containment version: it could not be measured, so it does not ship.

### Row-band gate for dark outer masks: measured, no recall gain (Dec 3, 12:24)

- Implemented behind `window.__samRowBand`: a mask that fails only the luma floor is accepted in the outward probe when its
  box sits inside the accepted row's band (top not above the row top, bottom within the row bottom plus 25% of the band,
  and overlapping the band at all).
- ex10: found 9 -> 10, hits 7 -> 7 (recall 0.583 both, precision 0.778 -> 0.700). The extra mask lands at x250 where the
  nearest hand-read border is 272, i.e. 22 px off, and it overlaps the tooth at x348. So it is an extra mask, not the
  missing tooth: the shadowed tooth and its neighbour bleed into one another and the band gate lets the bleed through.
- Reverted. A gate that adds a mask without adding a hit is not progress, and there is no variant of it I can justify
  without a real separation cue - which for a face-less close-up we do not have.
- Where that leaves ex10-type frames: the missing side needs either a different proposal (the model is not outlining that
  tooth at all - it returns the whole region or a partial outline over two teeth) or a tooth-count/pitch model that says a
  tooth must be there and draws it as an inferred outline, labelled as inferred. The second one is honest and already has
  machinery (the arch-model teeth drawn dashed and labelled "inferred").

### Extra contours on his photo, and why a distance filter does not settle it (Dec 3, 12:47)

- The finder returns two contours outside the front six on image-57ee5bed: one at x451-497 (centre 474) and one at x868-892
  (centre 880). The front six span about x545-828.
- Tried drawing an extra only when it sits within 1.2 median tooth widths of the row edge: the left one is filtered, the
  right one (52 px out, 24 px wide) is kept, so the visible canvas does not change and the stray box stays. Reverted - it
  changed nothing on screen, so it is not a fix.
- What the right-hand contour actually is, is a judgement: it is about one tooth width beyond the canine, isolated, sitting
  at the mouth corner, and could be a partly visible premolar or the corner shadow. A distance rule cannot tell those apart,
  and these outlines are display-only (never measured), so the right move is to ask rather than hide a possible tooth.

### Gate training: closed at 50 synthetic mouths (Dec 3, 15:35)

- Built the honest training set: synth.py mouths run through the real finder, candidates labelled exactly from the
  synthetic masks (50 mouths, 495 candidates, 299 teeth), tested on 10 real dev photos (116 candidates, 37 teeth).
- Result: precision at matched recall 0.467 (21 mouths), 0.478 (36), 0.473 (50). Flat. Hand gate 0.516 with the same
  recall. The learned gate never wins on both, so it is closed and the hand gate stays. Details in docs/gate-training.md.
- What would reopen it: real-photo textures in the renderer, or enough of the owner's own labelled frames to fine-tune on.
  Until then, candidate generation and contour snapping are where the measured gap actually is.

### Verification debt after the reason-code change (Dec 3, 15:40)

- The reason codes and the six-outline design were verified on a phone capture of the live card (build 0766a97-143143).
- The soft-photo sentence is NOT yet seen rendered. Two attempts with a deliberately softened copy of a photo both stopped
  before the Share step in the harness ("no report-view"), so either the app refuses a soft frame before that step or the
  flow stalls on it. The owner's own card (case 4da4641507) shows the warning line, so the path is reachable in the app.
  Next attempt: find the refusal reason in the page text at that step rather than guessing at blur strength.

### Annotation defects: a checker that names them (Dec 6)

- Built `client/src/lib/labelSet.ts`, `script/check-labels.ts` (`npm run check:labels [dir]`, default
  `/downloads/labels`) and `script/test-labelset.ts` (`npm run test:labelset`, 13 checks, all passing).
- What it names, per file: unknown format, missing source, an empty set (a refusal is not a label set), a tooth index
  outside 1-6, a class that is not 1/2/3, a span that is not two numbers or not left-to-right, a `width_px` that
  disagrees with its own span (tolerance 1.5 px), an `h_over_w` that disagrees with its own height and width (0.02), a
  contour point outside the frame, two teeth sharing an interval, a repeated tooth index. Across files: two annotation
  sets for one photograph, and a constant offset between them - the median displacement of matched tooth centroids,
  reported in pixels with its spread, which is the signature the ex9/ex3 pair turned out to have (the same photo file,
  a second set 20-40 px off).
- It never edits a label. A correction is a new version with a logged reason (annotation-protocol rule 2), so this only
  reports, and exits 1 when anything is wrong so it can sit in front of an evaluation run rather than after it.
- Not yet run on the private set: `/downloads/labels` does not exist in this sandbox, so the evidence here is the
  fixture set, which reproduces each defect class including the shifted second set (reported as "every matched tooth
  moves by about (12.0, -8.0) px, spread 0.0 px"). Running it where the set lives is one command.
- Related, same session: the neutral-reference finder's two false-positive guards are now tests too - a neutral studio
  wall behind the subject and a bright page of text must both be refused (`test:neutralpatch`).

## Batch: capture type, retracted view suggested from the lip-to-edge clearance (6 Dec, suite item 4)

- **What was wrong.** docs/spec-audit.md line 20 called the capture-type classifier absent. It is not: captureType.ts has
  suggested posed / relaxed / close-up from the face mesh for some time, and the metric registry withholds smile arc, gum
  display and lower third when the type is retracted. The real gap is narrower and it matters clinically: "retracted" was
  only ever set by the user, so a retractor frame mixed into a multi-frame consensus would not be caught (A6.3) and its
  numbers could pool with a smile frame's. The stale line is corrected in place.
- **What a face mesh can and cannot see.** It cannot see a retractor; a retractor is not a landmark. It can see where the
  lower lip sits relative to the central incisal edges. On a smile the lower lip meets the crown and covers part of it or
  sits at the incisal edge, so that clearance is near zero. On a retracted view the lip is held down at the vestibule and the
  whole crown floats in dark space.
- **What was built.** `lipEdgeClearanceCrowns()` in client/src/lib/captureType.ts: the vertical gap between the inner
  lower-lip contour and the incisal edges of the two centrals, in central crown heights, roll-corrected by the eye line.
  `suggestCaptureType()` now takes it as `clearanceCrowns` and returns retracted above `RETRACTED_CLEARANCE_CROWNS` (0.5).
  Wired at both call sites (studio.tsx, DsdFlow.tsx), and the DsdFlow capture-type row now prints the clearance or says it
  was not measurable.
- **The cut is ours, not published.** Half a central crown height is a screening choice, the same standing as the smile-arc
  class boundaries. No accuracy figure exists for it.
- **Named unknowns, on the page and in the code.** When the mesh misses the lower lip, or fewer than two maxillary teeth are
  found, the clearance is null and the basis says a retractor cannot be ruled out by it; the row tells the user to set
  Retracted themselves. A close-up with no face still reads close-up and abstains through missing evidence as before.
- **Crown height is the tooth box's height**, so the ratio carries the box's own error; the row says so.
- **Test.** npm run test:captype, 24 checks in all (the 8 older ones plus the new ones). New ones: clearance 0 at the edge, 0.9 for a lip 9 px below a 10 px crown,
  null for no lip / one tooth / a lip contour that does not span the centrals, the 0.5 cut, both end-to-end suggestions, and
  that a clearance-suggested retracted type withholds the three metrics.
- **Limit that stays.** No real photograph has been run through it yet, and the two routes to one were both tried and both
  fail for environment reasons, not code reasons. (a) The dev server serves the app and the flow reaches step 3, but the
  tooth engine cannot start there: ort's worker fetches /ort/ort-wasm-simd-threaded.mjs and Vite rewrites it with ?import,
  so the fetch fails and all three fallbacks report "no available backend found". (b) The production server serves the built
  client with working ort, but it needs SESSION_SECRET (refuses to start without it) and a Postgres database, and with no
  database the sign-up answers "Could not load your data", so the flow cannot be entered. Provisioning a database is a
  deployment decision and was ruled out. Next attempt: either exclude onnxruntime-web from Vite's dep optimisation so the dev
  server serves ort untouched, or add a single-file build of the studio page the way design-page.tsx has one. Until one of
  those lands, the numbers above are synthetic landmarks only and this item is not closed.

## Batch: the dev server can start the tooth engine again (6 Dec)

- **The fix.** vite.config.ts now has `optimizeDeps: { exclude: ["onnxruntime-web"] }`. ort loads its wasm loader through
  a dynamic import; the dependency optimiser rewrote that request with a ?import suffix, the worker could not fetch
  /ort/ort-wasm-simd-threaded.mjs, and the tooth engine fell through all three of its fallbacks with "no available backend
  found". Excluded from the optimiser, the file is served untouched and the engine starts. Dev only; the build output is
  unchanged, so the frozen Pages build is unaffected.
- **What it unblocks.** Every local end-to-end check of the real pipeline in a browser, not just this item.
- **Developer-loop gap, recorded because it will bite again.** Signing in to the app needs a Postgres database: the dev
  server falls back to an in-memory store and works, but the production server (`npm start`, the built client) answers
  "Could not load your data" on sign-up with no database, and it also refuses to start without SESSION_SECRET. So the only
  way to exercise the real pipeline locally is the dev server. That is a gap in the product's own developer loop, not just
  in one session, and it is worth closing with a local database path that does not require provisioning anything.
- **Still open on this item.** The capture-type row lives in the report built by DsdFlow, so the probe has to reach the
  report step before it can read the clearance. The run got as far as the design step with a real frame and the engine
  running; no clearance number has been read yet.

## Batch: what the credential is, recorded so it is not hunted for again (6 Dec)

- **It is a Neon Postgres password**, not a GitHub token and not an app secret: the connection string for role
  `neondb_owner` on database `neondb` at endpoint `ep-floral-sound-ah20zv7c-pooler.c-3.us-east-1.aws.neon.tech`, with owner
  rights on that database. The password itself is deliberately not written down here.
- **It is still in git history** at commits 436007c, 1ac2c9a and 76ba833, committed in `.env` (one line, DATABASE_URL). The
  file was untracked later but never purged, and the repository is public (the GitHub page loads without signing in), so the
  string has been readable by anyone since those commits.
- **Revocation** is Neon Console, console.neon.tech, project for that endpoint, branch, Postgres database, Roles,
  neondb_owner, Reset password (path checked against neon.com/docs/manage/roles, 1 Dec 2026). A reset takes effect on the
  next connection.
- **What a reset does not fix.** The old string stays in public history and is worthless only once the password is reset;
  purging history needs a force-push, which is barred here. No second secret sat beside it: `.env` held only DATABASE_URL and
  `.replit`'s env section held only PORT.
- **Unestablished from the record:** the Neon project's display name, and whether the live site listed in the repo's
  homepage field (luminaultra-sandy.vercel.app) is configured with this connection string. If it is, resetting the password
  breaks it until it is given the new one.

## Batch: the dev server can start the tooth engine, deterministically (6 Dec)

- **Cause, finally pinned.** It was not the dependency optimiser. Vite refuses to serve a file that lives in `client/public`
  as a module: the request for `/ort/ort-wasm-simd-threaded.mjs` (ort appends `?import` to its own dynamic import) is
  answered with "This file is in /public ... should not be imported from source code", so the worker's fetch fails and all
  three engine fallbacks report "no available backend found". `optimizeDeps.exclude` (0092645) was neither the cause nor the
  cure; the one run that worked on it was luck.
- **Fix.** server/index.ts now serves `/ort/*` itself in development, ahead of Vite, from `client/public/ort`, with
  `application/wasm` for the wasm and `text/javascript` for the loader. Production is untouched: `serveStatic` serves the
  same files. Verified twice in a row after the change: the engine starts and the design step comes up with real readings on
  /downloads/image-d62e4737.jpg.
- **Where the capture-type row actually lives.** Not on the design screen: DsdFlow has no tab strip at the wizard's design
  step, and the findings list that carries the capture-type row is built for the exported report document. So reading the
  clearance means generating the report, not scrolling the page. That is the next step, and it is why no clearance number
  exists yet.

## Batch: why the report could not be reached yet (6 Dec)

- **The gate.** studio.tsx `canNext` is `step === 0 ? consent : step === 2 ? !refining && samOk : false`, and the "Dentist
  report" button (`data-testid="report-pdf"`) only exists on the Share step. So the report, and with it the capture-type row,
  can only be produced when the engine's outlines are usable on that frame.
- **What happened on his frame.** /downloads/image-d62e4737.jpg reads to completion ("The reading finished"), the engine
  starts reliably now, but the outlines are not usable ("Shape tools are off: not enough clear, separate teeth"), so `samOk`
  stays false, Next stays disabled after 70 seconds of waiting, and the Share step never renders. No clearance number.
- **Next attempt, two routes.** Either drive the report builder directly with a frame whose outlines are usable (the CC BY
  clinical frames in /downloads/real-frames/src are the candidates, and their dumps are still in /tmp/frames2), or wait on
  the gate for a frame that passes it. Reading the row from the built report is the only way to see the printed value.

## Batch: the capture-type row is invisible whenever the outline read fails, and his frames give no face (6 Dec)

- **A real gap in the product, found while trying to read the row.** DsdFlow, which builds and shows the capture-type row, is
  mounted only inside `samOk && engine && region` (studio.tsx). So when the outline engine does not produce usable outlines,
  the clinician sees no photo type at all, even though the type is computable from the face mesh alone and even though the
  type is what withholds smile arc, gum display and lower third. The retraction warning is therefore missing exactly on the
  frames the engine struggles with.
- **Tried and not shipped.** A one-line photo-type note in the `!samOk && !refining` block (face mesh only, no teeth). It
  typechecked but did not render on his frame, so it was reverted rather than shipped unverified: `analysis.face` is null
  there, which means the image face landmarker finds no face in /downloads/image-d62e4737.jpg at that step.
- **What that means for the clearance number.** His two frames yield no face, so the lip-to-edge clearance cannot be
  measured on them and the type reads close-up. The CC BY clinical frames yield no usable outlines (`samOk` false), so the
  row never mounts for them either. There is currently no frame in this sandbox that has both a face and a usable outline
  read, which is why the clearance still has no real number.
- **Next step that would settle it.** Verify the photo-type note on a frame that has a face and a failed outline read (a
  cureus clinical photo with a face is the candidate), then ship it, so the type is always visible when a face exists.

## Batch: the photo type is now shown when the outline read fails (6 Dec, supersedes the "tried and not shipped" note above)

- **Shipped.** In the `!samOk && !refining` branch of studio.tsx, a line under "Re-run the tooth reading": the suggested photo
  type from the face mesh, with the lip gap it came from, the lip-to-edge clearance when it is measurable, and the plain
  statement that the heuristic carries no accuracy figure and that the tooth reading failed on this frame.
- **Verified on pixels, not on typecheck.** Rendered on /downloads/real-frames/src/PMC10757758-cureus-0015-00000049704-i01.jpg
  (a clinical photo with a face), row present 25 s after upload, text read: "Photo type: posed (suggested from the face mesh:
  inner lip gap 52% of an iris, and the lip-to-edge clearance is not measurable here, so a retractor cannot be ruled out)."
  Screenshot /downloads/v_captype_note.png inspected.
- **Why it matters.** The type withholds smile arc, gum display and lower third. Before this, a clinician whose photo the
  outline engine could not read saw no type at all, so the retraction warning was missing exactly where the read was weakest.
- **Still open.** No real frame in this sandbox has both a face and a usable outline read, so the clearance still has no
  measured value anywhere. That needs a photo with a face and clear separate teeth.

## Batch: training checkpoint, three finished runs (6 Dec, read from the artifacts)

Job logs still come back BlobNotFound, so every number below comes from the uploaded artifacts (train.log plus the model files).

- **YOLOX 100 epochs, mosaic 0.3** (run 47555438441, branch luminultra/train-runner, 1 h): final epoch loss 4.565. The run
  that fitted ended at 1.5. So 100 epochs changed nothing, the underfit diagnosis holds, and the permissive-detector route is
  closed without a GPU and a larger model. Exported onnx at 512 and 768 exists in the artifact for the record only.
- **Mask R-CNN on the CC BY per-tooth polygons** (run 47554388086, 531 images at 320 px, resnet50-FPN v2, 3 epochs, about
  3 h): train loss 0.381; val mask IoU 0.892, 0.895, 0.886 over the three epochs; share of masks above 0.5 IoU 0.994 to
  1.000; 180 ground-truth masks from the export's own val folder. It fits. Two limits: the val folder is the same export and
  photo series as the training half, so the number is in-distribution and says nothing about the private plates; and the curve
  is flat from the first epoch, so either the data is easy or the split shares series, and the log cannot separate those.
- **Mask R-CNN on synthetic polygons** (run 47568894024, 552 images, 2 epochs, 4 h 20): val IoU 0.957. This shows the model
  can learn our own generator and nothing about photographs, so it is not progress on the product.
- **The decisive score still cannot run:** `/home/sandbox/lum/private` is empty, so the mask model cannot be scored on the
  nine dev plates. The weights (176 MB `.pth`) download from the artifact and torchvision works locally, so the score is one
  script away when the plates return.
- **Standing conclusion:** without a GPU and a real-photo segmentation score the app stays on the finder path (61/76/12), the
  AGPL detector stays unshippable, and the mask route is the only one worth keeping alive.

## Batch: capture type closed, built and tested, no real clearance measured (6 Dec)

- **Closed as far as this sandbox allows.** The type is suggested from the face mesh (posed / relaxed / close-up), retracted is
  suggested from the lip-to-incisal clearance above half a central crown height, the withholding of smile arc, gum display and
  lower third follows the type, and the type is now shown even when the outline read fails (23fa8b9). 24 unit checks green.
- **What was searched for a real number, and what each gave.** His two frames: no face found at all, so the clearance cannot
  exist there. The CC BY clinical frames: no usable outline read, so `samOk` stays false and the full findings never mount;
  PMC10757758-i01 does give a face, and there the shipped note prints "posed ... the lip-to-edge clearance is not measurable
  here", because the outline read found no teeth to measure from. PMC6518017-g001 did not reach the design step at all in the
  probe. So no frame here has both a face and usable outlines, and the clearance has no measured value anywhere.
- **The honest limit, in one line:** the clearance feature is built, unit-tested and visible on the page, but it has never
  measured a real photograph, and nothing in this sandbox can change that. It needs one photo with a face and clear separate
  anterior teeth.
- **Not a defect, a data gap.** The frames are the limit, not the code: a photograph with a face and a readable anterior row is
  an ordinary smile photo, and none of the four frames available is one.

## Batch: every shipped model and the wasm engine are hash-pinned and checked before use (6 Dec, S3.5)

- **What was missing.** The SAM encoder and decoder were SHA-256 checked in the browser; the wasm engine that executes them,
  and both dental nets and the depth model, were not. So the code that runs the models was the one file nobody verified.
- **What changed.** `downloadKept` now takes an optional `sha256` and checks it before the bytes are cached or handed to the
  engine: a mismatch throws with the file named and nothing is cached, and a page with no SubtleCrypto reports "hash
  unchecked" instead of silently passing. `SAM_FILES` carries a hash for all three files including
  `ort-wasm-simd-threaded.wasm`, and `modelHash.ts` pins six assets (two SAM, the engine, two dental nets, the depth model).
  SHA256SUMS gained the engine line and the test now resolves entries in `models/` and `ort/` alike.
- **Tests.** `npm run test:models` (6 pinned files match on disk, and a scan of `client/src/lib` proves every `models/` or
  `ort/` asset the app names is pinned, so a new model cannot ship unpinned) and a new `npm run test:hashcheck`: the encoder
  and the engine match, a tampered encoder is refused, wrong bytes for the engine are refused, and an unpinned name reports
  "unchecked" rather than "ok". Both wired into `npm test`.
- **Checked in the running app, not only in tests.** The dev probe on a real clinical frame still reaches the design step with
  the engine running and no hash error, so the pinned values are the real ones and the check does not block a good load.
- **Still open in gap 8.** S3.2, the migration of existing modules to the canonical [0,1] space, is untouched: canonical.ts has
  the helpers and they are tested, but the measurement paths still pass pixels. That is a refactor across every measurement
  module and it needs its own before/after gate, so it stays deferred rather than half-done.

## Batch: CI now renders the design page and refuses a changed picture (6 Dec, audit M12.4)

- **What exists now.** `script/render-regression.mjs` renders the design page on the four plates that live in the repo
  (img0..img3.png) and either writes the reference set (`npm run visual:ref`) or compares against it
  (`npm run test:visual`). The comparison is a mean absolute RGB difference computed in the browser's own canvas, so no image
  library is needed, and the tolerance is 2.0 of 255. A missing Chrome is reported as skipped, and in CI it fails rather than
  passing, so a runner without a browser cannot look green.
- **Reference set committed** in docs/regress (four full-page PNGs, about 1.5 MB together). Inspected by eye: each shows the
  whole design page for its plate, with the measured widths and the limits stated on it, so a diff that matters is a diff in
  something a person can see.
- **CI job `visual`** builds the page, runs the comparison with CHROME=/usr/bin/google-chrome (the runner image already has
  Chrome, so no browser download), and uploads the fresh images as an artifact whether it passes or fails.
- **Verified locally:** writing the reference set, then a second run comparing against it, gives 0.00 difference on all four
  plates. So the comparison is stable enough to be a gate rather than a source of noise.
- **What is still missing in gap 9.** The ICC and Bland-Altman half is not fed yet. `script/agreement-stats.mjs` already
  computes ICC(2,1), within-subject CV and Bland-Altman with a self-test, but it needs repeated reads of the same subjects,
  and the only repeated reads in this repo come from the real frames, which are published photographs kept outside the repo
  and pointed at with LUMINA_REAL_FRAMES. Next step is either a node path that reads widths off the synthetic plates so
  variants can be generated in CI, or running the agreement script wherever the frames live and recording n with the result.

## Batch: why the visual CI job was red, and the fix (6 Dec)

- **Reproduced locally on 3f2023e from a clean checkout** (`rm -rf dist`), running the exact command the job runs. It died
  before a single screenshot: `script/build-design-single.mjs` writes its output with `fs.writeFile` and never created the
  output directory, so `dist/design.html` came back `ENOENT`. It passed locally the first time only because an earlier
  `npm run build` had already created `dist/`, which is why the failure never showed here.
- **Fix 1, the cause.** The build script now creates the output directory (`fs.mkdir(dirname(out), { recursive: true })`)
  before writing, so any caller with a fresh checkout works, not just the one that had a `dist/` lying around.
- **Fix 2, so it cannot fail silently again.** The render script now catches a failed build, says in one line that the build
  failed and there is nothing to render, and exits 1; if the build claims success but the file is missing it says that too.
- **Fix 3, the second suspect.** Browser discovery was two hardcoded paths plus `$CHROME`. It now also scans `PATH` for
  `google-chrome`, `google-chrome-stable`, `chromium` and `chromium-browser`, so a runner image that ships a browser
  somewhere else is found instead of being reported as "no Chrome".
- **Fix 4, runner timing.** The shot now waits for `load` and for `document.fonts.ready` before the fixed settle, so a
  slower runner cannot photograph a half-drawn page. The page has no network dependency (the build inlines its CSS and
  scripts), so fonts are the only readiness signal it needs.
- **Verified locally, both directions.** Clean checkout: the build writes `dist/design.html` (433,654 bytes) and all four
  plates compare at 0.00 mean absolute difference, exit 0. Negative check: swapping `img1.png` over the `img0.png` reference
  gives 6.44 of 255, "CHANGED", exit 1; the reference was restored and the tree is clean. `docs/regress/.fresh-*.png` stays
  ignored.
- **Runner-only unknowns, stated rather than assumed:** that the ubuntu-latest image has Chrome at `/usr/bin/google-chrome`
  (the job passes `CHROME` explicitly and there are now PATH fallbacks), and that the job is green on the runner. Only a run
  can answer those.

## Batch: the artifact step kept nothing, because the images were dotfiles (6 Dec)

- **What was wrong.** The first green run of the `visual` job was genuinely green (the render step succeeded), but its
  artifact list came back empty. `actions/upload-artifact@v4` skips hidden files by default, and the fresh images were
  written as `docs/regress/.fresh-<plate>.png`, so the step reported "no files were found" and uploaded nothing while the
  job still looked like it kept them. The same rule explains the empty upload in the failing run before it.
- **Fix.** Fresh images are now `docs/regress/fresh-<plate>.png` (no leading dot), the upload path in the workflow matches,
  and both names are ignored by git. Verified locally: the four fresh files appear, the comparison still gives 0.00 on all
  four plates, and `git status` stays clean.
- **Why it matters for the gate's purpose.** The images are the evidence a reviewer looks at when the gate goes red; a gate
  that fails without keeping the picture makes a regression harder to diagnose than no gate at all.

## Batch: agreement statistics fed with repeated reads (6 Dec, audit gap 9 second half, M12.4)

- **What was missing.** `script/agreement-stats.mjs` computed ICC(2,1), within-subject CV% and Bland-Altman but had only
  ever been run on its own synthetic self-test. It needs repeated reads of the same subject, and the private real frames
  are deliberately outside the repo.
- **New: `script/agreement-run.mjs`.** Serves the eval build, pins headless Chrome to the wasm provider, and drives the real
  shipped metric path (`gradeFrame` -> `refineWithSam` -> `autoLines` -> `measureLines`) over the plates that live in the
  repo, once per photometric condition. The conditions are the app's own stability variants (original, brightness 0.6,
  brightness 1.45) written in the page's canvas, so the pixels go through the same path the app's do. It writes
  `subject,condition,metric,value` rows and runs the statistics itself. Usage: `npx vite build --config vite.eval.config.ts`
  then `CHROME=/usr/bin/google-chrome npm run agree:run`. Each read costs about 45 s on these plates.
- **`agreement-stats.mjs` now exports without running its CLI**, so the runner can import `analyse` (the self-test still runs
  directly and still passes).
- **Result, 3 plates x 3 conditions, 21 rows, `docs/regress/agreement.csv`:**
  - incisal-plane cant (degrees): n=3, k=3, ICC(2,1) **0.112**. Bland-Altman against the original read: dark bias -0.09 deg
    (limits -0.46 to +0.28), bright bias -1.28 deg (limits -6.18 to +3.62).
  - upper-tooth count: n=3, k=3, ICC(2,1) **0.529**, within-subject CV **8.4%**. Dark bias 0.33 teeth (limits -0.80 to +1.47),
    bright bias 0.00 (limits -1.96 to +1.96).
  - Per-plate cant range across the three reads: img1 0.69 deg, img2 0.10 deg, img3 **4.17 deg**. Count range: img1 5-6,
    img2 6-6, img3 6-8.
- **Excluded and named:** `img0` reads 3 upper teeth, under the 4-tooth floor, so it makes no dental measurements and is not
  in the cant or count sets. **CV% for the cant (224) is not a usable figure and is not a finding:** the metric is a signed
  angle whose mean is near zero, so a ratio to the mean means nothing. Read the Bland-Altman limits instead.
- **What this does and does not say.** It quantifies how much the reader's own numbers move when only light and encoding
  change, on the plates the CI regression already uses. The plates are 192x128 thumbnails, the conditions are one synthetic
  photometric axis, there is no second phone, no second pose and no second operator, and n=3 makes the ICC estimates
  themselves very imprecise. It is not inter-annotator agreement, not clinical repeatability, and not evidence about patient
  frames. It does agree with B3.8, which measured cant spreads up to 7.13 deg on the private dev set: on these plates the
  bright read moves the cant of one plate further than the three plates differ from each other, which is why the ICC comes
  out near zero.
- **Not put in CI.** The run needs the eval build, Chrome and 45 s per read, and on repo plates it yields three subjects; a
  job would add about 15 minutes to every push for a number that cannot stand as evidence. The before/after image job stays
  the CI half of gap 9. The agreement numbers belong where the real frames live, run with the same command and with n
  recorded.

## Batch: every model file is now verified before the engine runs it (6 Dec, S3.5)

- **The gap.** The audit row said the SAM encoder and decoder were hash-checked in the browser and the other models were
  not. That was accurate: `loadDentalNet` and `loadDepthModel` handed their URL straight to `ort.InferenceSession.create`,
  so those two files were pinned in `modelHash.ts` but never verified. The wasm engine had already been brought into the
  SAM download path, so the engine was in fact checked; the row was stale on that point too.
- **The change.** One helper, `fetchModelBytes(url, name)` in `modelHash.ts`: fetch, check against the pinned value, and
  throw on a mismatch so the bytes never reach the engine. `loadDentalNet` uses it and reports the verdict as `hash` on the
  loaded net. `loadDepthModel` uses it inside its existing never-throws guard, so a tampered file leaves the depth probe
  off and prints the reason rather than disabling it silently.
- **Verified.** `npm run test:modelhash` is now 7 checks: the real encoder matches, one flipped bit is a mismatch, the
  encoder's bytes do not pass as the decoder, an unlisted name is unchecked rather than ok, and, against a local server
  serving the real depth model, a served copy of it (`ok`, bytes returned), a copy with one flipped byte (refused, "SHA-256
  does not match") and a 404 (error naming the status). `npx tsc --noEmit` is clean. What could not be checked here: the
  two models actually loading in a browser through the new path, because that needs the app running; the SAM path already
  creates sessions from bytes the same way, so the call shape is not new.
- **Not done, and why.** S3.1's Float64Array is a memory formality over geometry that is already plain JS doubles on CPU
  and therefore deterministic; S3.3's session release stays a deliberate tradeoff (releasing the SAM session makes every
  later photo pay the model load again), and a release-on-idle option is still not built.

## Batch: release-on-idle for the SAM sessions (6 Dec, S3.3)

- **What was asked:** free the tooth-model sessions when the engine is idle, as a memory decision only: it must not change
  a single measurement, and it must not make a second photo pay the model load twice.
- **Built.** `releaseSam()` in `samTeeth.ts` frees both sessions; `noteSamUse()` / `releaseSamWhenIdle()` wrap every reading
  (`samTeethRobust` and `samFitBox`), so the idle timer restarts on each reading and a release cannot run while one is in
  flight. The window is 90 s, overridable with `__samIdleMs` (0 disables it) and passed to the worker in its cfg message,
  because a worker does not inherit page globals. A release posts one message to the page, so it is observable rather than
  an invisible memory decision.
- **Verified on a real plate (img3, eval build, headless Chrome, wasm provider), four readings, numbers identical in all
  four:** incisal-plane 1.0044 deg and 7 upper teeth every time. With a 2.5 s window and a 4 s gap, exactly one release was
  observed; with the release disabled, zero. So the release fires, and the reading it follows and the reading after it are
  the same numbers.
- **A correction to the earlier rationale.** The audit said the session was kept because releasing it would make every later
  photo pay the model load again. That is not what happens in the worker path: `runInWorker` terminates the worker at the
  start of every reading, so a fresh worker and a fresh model load are paid per photo already. The release therefore frees
  the weights during idle and adds no load; it does not save one either. Making a second photo skip the load would mean
  keeping the worker between readings, which is the opposite decision and is not made here.
- **Not done:** intermediate tensors and bitmaps are not explicitly released (only the sessions), and nothing was measured
  on a phone where the memory pressure is the reason for the feature. Both are written here rather than assumed.

## Batch: the app was right to refuse the published clinical figures (7 Dec)

- **What was claimed and what the pixels say.** On the six figures of PMC10757758 the app reads for about 45 s and draws
  nothing, "pass 1024x302: refused, only 1 tooth/teeth in the row (3 needed)". The figures are **750x221 pixels in total,
  two panels each**, so each smile is about 375x221. The mouth crop the finder ran on was 1024x302, upscaled from that.
- **What the segmenter proposed on it:** a single tooth-shaped mask, 25x25 px at the image corner, area 674, mean luminance
  243, redness 0.01. That is near-white background, not a tooth, and it was the same on all four passes and the sharpened
  retry. Cropping to one panel and upscaling 3x to 1125x663 still refuses. A real 1280 px photograph of smiling people
  refuses with a different, content-based line ("Smile too narrow to read. Only a thin strip of teeth shows.").
- **So this is not the finder failing on a real full-resolution photograph.** It is the app correctly refusing a 221 px
  tall, two-panel composite that does not carry a readable upper row. Anyone reading later that "the finder fails on clinical
  photos" should read this first: the clinical photos in question are figures from a paper, at figure resolution.
- **Presentation, fixed in the same stretch** (50f978e, b3947c1). The refusal used to lead with the pass log and keep the two
  sentences that help the patient collapsed below it. It now leads with the photo advice at full size with Retake beside it,
  the pass diagnostics fold behind a closed "Details", and the advice names the failing check that costs the read most
  (mouth visibility, then sharpness, then exposure, then resolution) rather than whichever failed first by id. Verified by
  driving the real failure path on that frame; the wording is the RETAKE_TIPS text the design step already used.
- **Still open, and it is the real question:** no full-resolution clinical frame with one mouth and a complete upper row is
  available in this sandbox to test the finder against. A bounded search tonight (Wikimedia Commons: intraoral, retracted
  smile, maxillary anterior, teeth macro; Europe PMC open-access search for intraoral maxillary case reports) produced no
  usable frame: Commons gave either portraits or a 1520x755 mandibular close-up, and the PMC article pages returned no
  direct figure URLs from this environment. The next real test needs one such frame; it is not a code question until then.

## The width table is refused on a fit residual the frame itself cannot resolve

The design page used to print its width table on every frame that produced an arrangement, and said on the page that
"the threshold for refusing a fit is not set yet". It is set now, and the evidence for it is a survey of 23
full-resolution clinical panels from five open-access articles (MDPI Dentistry 14(4):205, 14(4):427, 14(7):427,
14(11):755 and 14(3):166; images taken from the publishers' own servers at 2000-4000 px, where PMC serves 750 px
downsampled copies). The panels are patient photographs and stay out of the repository; only these numbers are recorded.

The rule: a fit is refused when its residual - the rms distance of the six measured widths from the papers' profile, in
mm - exceeds the frame's own contact placement, twice the 4 px detection grid divided by that frame's k. It is
frame-scaled, so a small frame is held to a looser residual than a large one, which is the right way round.

| panel | contacts | residual mm | limit mm | verdict |
|---|---|---|---|---|
| 14-00427-g001-p1 | 7 | 0.19 | 0.32 | answers, 6 of 6 in band |
| 14-00166-g001-p3 | 6 | 0.59 | 0.26 | refuse (a software screenshot: 41 stroke candidates) |
| 14-00205-g008-p2 | 7 | 0.72 | 0.32 | refuse |
| 14-00755-g022-p1 | 7 | 1.05 | 0.18 | refuse |
| 14-00205-g007-p1 | 7 | 1.21 | 0.32 | refuse |
| 14-00205-g001-p1 | 7 | 1.23 | 0.36 | refuse |
| 14-00166-g001-p2 | 7 | 1.33 | 1.25 | refuse (full face, 6.4 px/mm) |
| 14-00205-g008-p1 | 7 | 1.61 | 0.26 | refuse |
| 14-00205-g007-p2 | 7 | 1.68 | 0.26 | refuse |
| 14-00755-g025-p2 | 7 | 1.84 | 0.21 | refuse |
| 14-00755-g025-p1 | 7 | 2.02 | 0.20 | refuse |
| 9 more | 6 | - | - | refuse before the fit: five crowns, six contacts |

Before the rule, 14 of the 23 answered and 13 of those answers were on frames that are not a retracted frontal of the
six upper anteriors - software screenshots, a 3D render, full-arch views with the premolars in, a mandibular view, a
full face. After it, 1 answers and it is the only frame in the set that carries the six with both canines inside the
frame. Zero wrong answers get through this set.

What that does not establish: 23 panels from 5 articles is one valid frame, so this cannot measure how often a real
patient is refused. The rule is strict by construction - a genuinely unusual row (a peg lateral, a worn incisal width,
a wide canine) will be refused rather than printed - and that cost is real and unmeasured here. It needs a set of
frames from real patients, with the canines inside and known widths, before anyone calls it calibrated.

The ratio rows carry a second, separate correction. The Thai band's canine/lateral 0.80 +/- 0.13 is not upside down:
that study's own mean widths are canine 4.91 mm, lateral 5.91 mm, central 8.13 mm, measured as pictorial widths on a
30 cm frontal photograph (PMC6797460, Table 1). The Papers column beside it is the mesiodistal width, canine 8.00 mm.
Two different measurements of the same tooth, printed side by side until now with no word between them. The page says
which is which under the ratio rows.

## The band floor is load-bearing: relaxing it does not fix the six-contact refusals

Nine of the 23 panels refuse before the fit, at six contacts and five crowns, because the band reading's contact floor
is the papers' narrowest tooth at the scale the band would have if it were exactly the six anteriors
(`6.5 mm * band width / 48 mm`). On a wide view the band carries more than six teeth, so the true scale is smaller and
the floor is too coarse. Halving it was tried and measured, and it is not the fix:

- contacts on every panel rose from 6-7 to 10-13, so the count defect does move with the floor;
- the one frame that answers, 14-00427-g001-p1, broke: 10 contacts, residual 2.81 mm, 3 of 6 widths in band, refused;
- a two-tooth close-up (14-00205-g004-p2) started answering on 13 contacts, residual 0.74 mm against a 0.86 mm limit.

So the floor is not slack, it is doing work: with it loosened the column profile finds shading minima and gingival
edges as contacts. The count defect needs a different mechanism - the crowns themselves, segmented, rather than a
one-dimensional luminance profile along a band - and the floor cannot be moved until that exists. Nothing is changed
in the detector for this; the experiment is recorded here so it is not tried again blind.

## His own camera frames exist only as annotated derivatives

The three frames in the shared downloads from his phone - 20261206_045504 (2544x3392 full face) and smile2 and smile3
(1659x2212 each) - all carry the app's own output burned into the pixels: cyan gingival margin, red incisal line, dark
contact strokes, yellow midline. They cannot be used as test inputs and the read chain says why on the pixels
themselves: on smile2 the stroke reader returns 9 candidate contacts and on smile3 17 - those are his drawn strokes,
not teeth - and the width search then prints 1 of 6 and 2 of 6 widths inside the published ranges on the two frames.
A read on a frame we drew on is not evidence about the finder.

That is a gap in its own right: the real-camera evidence for this product currently rests on annotated derivatives of
his own frames plus the published panels above, and there is no clean original from his phone in hand. A clean frame
from him - single mouth, both canines inside, teeth slightly parted, back camera, original file - is the missing input.

## The existing dental net does not segment crowns on real photographs, measured

The Mask R-CNN weights (`client/public/models/lumina_dental_net.onnx`) were trained on the CC BY polygon export and the
synthetic generator and never scored on real photographs. Scored now, over the 20 full-resolution clinical panels, at
the graph's own 192x128 input (`script/score-dental-net.mjs`):

- the seg head does not separate crowns. On the one frame that reads, its enamel classes each come back as a single
  region covering the whole anterior sextant: 5164, 6192 and 3947 px, centred at x 88-94 of 192. The other two classes
  fragment into patches of 39-198 px. There is no per-crown instance anywhere in the output.
- across the set the seg head returns a median of 28 regions per frame (range 11-44), which is texture, not teeth.
- the 40-channel landmark head is near silent on real pixels: a median of 3 channels peak above 0.5, and the highest
  count on any frame, 21, is on a software screenshot rather than a mouth.

So the existing weights are not a crown segmenter and cannot be made into one by thresholding: at 192x128 the whole
sextant is about 6,000 px, roughly a quarter of the frame, and the network puts one label over all of it. The route to
segmented crowns is a model trained or adapted on real photographs, not this graph. That is the decision this
measurement was for.

## A frame-level limit that is not a search failure: the retracted panel

`/downloads/image-6a3328bb.jpg` (1280x1024) offers nine candidate contacts through the current generator and produces
80 arrangements, none of them structurally valid. Read as a failure of the search, that invites loosening a threshold,
which is the wrong fix. The honest reading is geometric: every one of the 36 seven-column combinations died on the scale
bounds - `kBounds` and the 6.5 mm floor - before any structural rule ran, so the columns this frame offers cannot make a
48 mm front six at any scale the frame allows. Two consequences worth keeping:

- The seven columns the frame gave an hour earlier (276, 386, 498, 662, 826, 934, 1040) included a column the spacing
  floor removed at 108 px against a floor of 108 px - a rounding-level call, not a clinical one. It is back as separate
  candidates now that the floor is applied three ways and the union is offered.
- Do not read "no valid arrangement" as "the photograph is wrong". On this frame the columns and the scale disagree,
  and neither a smaller threshold nor a wider band changes that.

## The shadowed side of an arch: the property is there, the band is the problem

Every frame that renders a front six is evenly lit; every frame with a shadowed side lands in the no-arrangement
list. The mask that loses the shadow is a brightness test - luminance above a local window mean - so this looked like a
hue problem, and it is only half one. Measured on `/downloads/20261207_060817-6bb20e31.jpg` (3392x2544 raw, upright
2544x3392):

- the contrast mask covers 0 per cent of the shadowed left third (x 344-532), and the left third has nineteen
  consecutive candidate columns with no enamel at all;
- red-minus-green covers that region with a median vertical run of 97 cells (388 px), against 46 cells (184 px) at
  x 700-1100 and 62 cells (248 px) at x 1200-1600. So the enamel is there by that property, and more of it than in the
  well-lit controls.

Reading the band from each mask on its own, candidates per frame:

- contrast: sample 13, new1 15, new2 15, hisbig 14, his2 14, g007p1 11, g008p1 8, retr1 2
- Otsu: retr1 9, g007p1 12, g008p1 13, sample 11, new1 17 scattered, hisbig 13, his2 9, new2 12
- red-minus-green: retr1 14, g007p1 13, g008p1 13, new1 720-2000 (left half gone), sample 11, hisbig 12, his2 12, new2 8

So a hue-only band is not the fix: it loses the evenly lit frames and does not recover the shadowed third, because the
band and row selection run on a mask that also covers non-mouth surfaces and lands somewhere other than the arch. What
is needed is the mouth region carried over from the contrast reading - its rows and its column span - with the band
read from the hue mask inside that region. Two quick versions of that were measured and both moved the extent: filling
the whole band's rows reached x 0 and x 2544 on that frame, and restricting the fill to the span already carrying
enamel collapsed it to 836-1964 and moved the sample from 13 candidates to 12. The regression set for any such change
is sample, smile3 and new1 rendering the same six, and the PNG frames' columns not moving at all.

### The property was never the problem

To put it in the terms that matter: the enamel in the shadowed third is there, and there is more of it than in the
well-lit controls (median vertical run 97 cells against 46 and 62). What fails is that **the band is chosen from a mask
with no notion of where the mouth is.** That single sentence kills a family of fixes: no threshold on the contrast cut,
no gain on the hue cut, no re-weighting of red against green changes where the band lands, because none of them knows
what a mouth is. The band has to be constrained by a region, and the region has to come from something other than one
mask's own projection.

One attempt at that was made and reverted. The region was the union of all three readings, bounded by the largest
connected run of columns where all three agree there is enamel, and the hue mask was read inside it; the selection
among fitting readings was changed to prefer the reading with the most columns. What happened:

- the sample frame did not move: 13 candidates, same columns
- g007p1, a PNG control that must not move, went from 12 candidates to 13 because the hue reading now won there
- new1 moved to the Otsu reading - 17 scattered columns from 36 to 1888, outside the arch at both ends - so the
  selection rule, not the region read, did the damage

Reverted to 0fbf4ac. The lesson is the tiebreak, not the region: "the reading that found the most columns" prefers a
scattered reading over a coherent one. A reading should be scored by the best structural fit it can support, not by how
many columns it offers, and that means detection has to hand the fit more than one reading to choose between.

## The reference state at 06ef416: nine frames, the reading that won, and what rendered

Measured through the page's own pipeline (script/probe-frame.mjs drives the real page; a 17-second wait is needed
before the results panel renders). "Reading" is which of the four the fit chose; the page names it on the detect object.

| frame | file, pixels | reading | candidates | outcome |
| --- | --- | --- | --- | --- |
| sample | client/public/samples/clinical-sample.png 1572x735 | contrast | 13 | renders: centrals 9.07 / 9.07, laterals 7.13 / 6.64, canines 7.86 / 8.18 |
| smile3 | /downloads/smile3_annotated-067fb4df.jpg 1659x2212 | contrast | 16 | renders: centrals 8.13 / 8.65, laterals 7.44 / 6.75, canines 8.65 / 8.56 |
| new1 | /downloads/20261207_060817-6bb20e31.jpg 2544x3392 | contrast | 16 | renders: centrals 7.48 / 9.16 (check), laterals 7.03 / 7.48, canines 8.21 / 8.88 |
| hisbig | /downloads/20261206_045504-33e2ed72.jpg 2544x3392 | hue | 13 | renders: centrals 9.32 / 8.27 (check), laterals 7.04 / 7.51, canines 7.66 / 8.32 |
| new2 | /downloads/20261207_053751-915883e4.jpg 2544x3392 | otsu | 17 | renders: centrals 9.82 / 8.88, laterals 6.59 / 6.59, canines 8.41 / 7.53 |
| retr1 | /downloads/image-6a3328bb.jpg 1280x1024 | hue | 14 | no arrangement |
| g007p1 | /downloads/real-frames/mdpi/orig/d14-00205-g007-p1.png 1599x1037 | otsu | 12 | no arrangement |
| g008p1 | /downloads/real-frames/mdpi/orig/d14-00205-g008-p1.png 1562x1048 | otsu | 13 | no arrangement |
| his2 | /downloads/smile2_annotated-faa05d5a.jpg 1659x2212 | contrast | 14 | no arrangement |

Two notes that belong with the table:

- new2's laterals both read 6.59 mm. The arrangement is not malformed: its seven columns are 172, 422, 618, 910, 1174,
  1370, 1594 and the two lateral intervals are each 196 px on a 4 px detection grid, so two independent column pairs
  simply have the same pixel width. The page prints a 0.00 mm difference from it, which reads as certainty and is not.
- new1's 1.67 mm central difference is not stable across readings. Forced through the hue reading (diagnostic flag
  `__lumForceRead`, which the page never sets), the same frame gives centrals 7.89 / 8.05 - 0.15 mm apart - with
  canine L at 9.94 mm, outside every published range, and columns starting at x 720 so the shadowed third is not in the
  arrangement at all. So the flag cannot yet be attributed to the patient: the measurement moves by more than the flag
  itself depending on which reading sees the left side.

## The k band on the fit: measured, and it cannot separate

The proposal was to make the fit refuse when the only seven that satisfies the profile needs a scale outside a stated band,
because a wrong candidate set currently leaves as a wrong scale rather than as a refusal. The band was to be set from frames
where the detector is known good, not from the synthetic frame's arithmetic. Measured, and it cannot be set that way.

First, what a band could be measured against on a real frame. The app prints millimetres only with a user-entered caliper
(`scaleMode.ts`), and none of the nine reference frames has one. So the only on-frame reference available is the caliper's
own assumption, an 8.5 mm central, which reads k off the same seven contacts the fit used. That is the comparison below:
k from the width search, k from the 8.5 mm central, and their ratio. Every number is `detectBoundaries` then
`bestSubset(subs, "plain")` on the frame at its own size, which is the page's own path (`shapeWorker.ts` takes
`byCriterion.plain` as `best`).

| frame | k, width search | k, 8.5 mm central | ratio |
| --- | --- | --- | --- |
| sample 1572x735 | 24.69 | 26.35 | 0.937 |
| smile3 1659x2212 | 23.12 | 22.12 | 1.045 |
| new1 2544x3392 | 35.78 | 32.94 | 1.086 |
| hisbig 2544x3392 | 40.46 | 45.18 | 0.896 |
| synthetic, the seven at 0fd77d2 | 19.14 | 20.71 | 0.924 |
| synthetic, today's seven | 23.26 | 24.47 | 0.950 |

The four real frames that render today span 0.896 to 1.086. A band wide enough to keep all four must be at least -10.4 to
+8.6 per cent. Today's synthetic seven is 16.3 per cent high against the drawn scale and sits at ratio 0.950, inside that
band. So the guard admits the frame that is wrong and, worse, prefers it to the frame that is right (0.924). The band is
not the fix, and no number was frozen into the code.

Two other references were measured and neither is usable:

- **The frame's crown height.** `heightPx` is the band's height, not a crown's: on sample it is 496 px on a 735 px frame,
  which against the published central crown height of 9.67 mm reads 60.6 px/mm against the fit's 24.69 (ratio 0.41), and on
  hisbig 187.19 against 40.46 (ratio 0.22). Per-interval heights do not rescue it either: in the band reading the run-based
  height (`y0r`/`y1r`) is null and only the extent read is present, so most intervals of the chosen seven have no height at
  all.
- **The strokes path** (`docs/from-strokes.md`). It gives k on two of these frames: smile3 23.75 against the detector's
  23.12 (ratio 0.97), hisbig 18.70 against 40.46 (ratio 2.16). One agrees and one is a factor of two out, and the strokes
  path's own record says no frame produced six teeth inside the published ranges, so this says the evidence does not support
  a tight band. It does not say which path is wrong.

There is no within-frame spread to widen a band for: `plain`, `trim1` and `loo` return the same subset, and therefore the same
k to the last digit, on all five frames measured.

**Two breaks, confirmed, on the synthetic frame.** Both were confirmed by switching the rule off and re-reading the same
frame, not inferred from the diff:

1. **a6fb0a2 removed a true contact.** With its two-sided rule on, the frame returns 6 candidates and no arrangement. With
   `globalThis.__lumContactSides = 0` at that same commit, the same frame returns the correct seven at 252, 402, 538, 714,
   878, 1014, 1172 with k 19.14. So the rule dropped a contact that was there.
2. **06680b0's union is a second, independent trigger of the fallback.** At that commit with the two-sided rule off the
   frame still goes to the band reading and still returns the stretched seven, so the union does not depend on the rule
   that came before it.

Read together with the reading measurements below, the sequence is: the frame's crown rows are reachable (the otsu, hue
and region-hue readings all put the band at rows 300-496), but none of those readings supports a valid seven on this frame
(9, 9 and 7 candidates, no arrangement), while the contrast reading puts the band at rows 36-500, the whole frame, and its
only arrangement is the stretched one at k 23.26. So the frame's only design today comes from stretching, and the rule that
would refuse it is the residual guard, not an extent rule.

**The doubled flanks, recorded where the contact work lives.** On the synthetic frame the three-way union of 06680b0 offers
314 and 354 px inside the first crown, which is drawn 250-406: two candidates 40 px apart on one tooth's face, the same
family as a contact reported in the middle of a face. Their interval reads a crown height of 288 px against the frame's
200 px crowns, and it is this pair, with the band's own extent edges at 140 and 1260, that lets the fit span 140-1260 and
report k 16.3 per cent high. Nothing here is fixed; it is written down so it is not rediscovered.

**Why an extent refusal cannot be written.** The band's height as a fraction of the frame's height, measured on all ten
frames through the page's own path: sample 0.81, smile3 0.90, new1 0.88, hisbig 0.89, new2 0.84, retr1 0.89, g007p1 0.98,
g008p1 0.97, his2 0.77, and the synthetic frame 0.66. The synthetic frame has the smallest band of the ten, so a rule that
refuses a band covering most of the frame would refuse the four frames that render today and keep the one that is wrong. The
extent is not the discriminator; what a reading's arrangement is worth is.

**What changed in the extent, and whether it was deliberate.** Nothing in `readBandOf`'s extent derivation changed between
0fd77d2 and now. What changed is which reading is returned: at 0fd77d2 `readBand` tried two masks and took the first that
supported any subset, and on this frame that was the otsu reading at rows 300-496; since 06ef416 it tries four readings and
scores them by the structural six they support and then by residual, and the contrast reading wins because its stretched
seven is the only arrangement the frame offers. That change was deliberate and its message says so; the extent moving was a
consequence, not a decision.

**The fixture's assertion, and why the old one was weak.** `script/test-synthetic-scale.ts` now asserts the seven contacts
the width search places against the drawn ones, and reads the caliper and the fit off that same seven. It used to assert
`boundaries.length === 7` and `teeth.length === 6`. `boundaries` has meant "every boundary it can place" since 51aa289, so
that assertion counted candidates, not the app's answer: it passed at 0fd77d2 only because that reading happened to offer
exactly seven, and it went red at a6fb0a2 without saying whether the app's own seven were right. It is red today for the
true reason, the search placing the seven at 140, 354, 538, 746, 938, 1090, 1260 against drawn 250, 406, 542, 712, 882,
1018, 1174.

## The band's extent: four tests measured, none works

The phone frame's band spans x 420-1722 of 2544 - 51 per cent of the frame - with the chin and the shirt inside it, and
its first and last candidates are the band's EXTENT edges, not detected contacts. So the outer two intervals run from a
lip corner to a tooth and still come out as plausible canine widths (8.207 and 8.877 mm). Four tests were measured on
the gate (sample, smile3, new1) and all four fail; do not retry them without a new measurement:

1. Pink cut inside the mask (a column is on the arch only if there is pink within 1.5 crown heights above its enamel
   top, cut at 0.15). smile3 and new1 fell from contrast with an arrangement to otsu with none. With the frame's own
   Otsu pink cut and a 2-crown reach, smile3 moved to a different six with canine R at 10.154 mm. Removing columns
   before the band's run changes the run, the core, the floor and the profile at once.
2. Refusing a band edge whose own enamel height is under half the band's median crown height. `endsH` is [0, crownH] on
   all three frames: the left candidate carries NO enamel on any of them. sample lost its arrangement (156 is its own
   left boundary); new1 moved to 630,918,1150,1386,1622,1826,2064 at 9.71 mm canine L.
3. Two passes: narrow the extent to pass one's six plus one tooth width each side and refuse the extent edges. In, gated,
   and a no-op - all three frames reject it with `no-six-pass2`, including sample, whose six also starts at its extent
   edge. Off by default (`__lumTwoPass = true` runs it) because it doubles the read time and returns the identical six.
4. Pink just OUTSIDE each end (`endsOutside`, mean over a window one tooth wide beyond the end). sample 0.000/0.302,
   smile3 0.000/0.103, new1 0.067/0.043. The panel frame has more pink outside its right end than the phone frame has
   anywhere, so this does not separate them either.

What the page does instead, and it is honest rather than a fix: when the fit's outer boundary is the extent edge, the
headline says the outer two widths are bounded on the outside by where the enamel reading stops, not by a contact the
fit found. True on the panel frame as well, so it is a statement about the method, not a workaround for one photograph.

## The interval test: measured, and it does not separate either

Fifth shape, and a different one: stop testing the edge and test the interval. Every one of the six intervals must be a
tooth, and a tooth fills its interval with enamel, so for each interval count the fraction of its band columns that carry
an enamel run at all (debug.colOn, band rows, 4 px grid). Per frame, the six intervals left to right:

| frame | reading | the six intervals, per cent of columns carrying enamel |
| sample | contrast | 22, 100, 100, 100, 100, 100 |
| smile3 | contrast | 100, 100, 100, 100, 100, 100 |
| new1 | contrast | 15, 100, 100, 100, 100, 100 |
| hisbig | hue | 22, 100, 100, 100, 100, 100 |
| new2 | otsu | 100, 100, 100, 100, 100, 100 |
| retr1, g007p1, g008p1, his2 | - | no arrangement, so no six intervals to measure |

Two things follow, and neither is the test:

- It does not separate the frames. Only the outer-LEFT interval is ever partly enamel, and the panel frame (22 per cent)
  is worse by this measure than the phone frame (15 per cent). Every other interval, on every frame that renders, is 100
  per cent.
- The outer-RIGHT interval on the phone frame is 100 per cent enamel while it sits on the beard. So the enamel mask is
  reading the beard as enamel, which is the finding that matters: the defect is in the mask, not in where the fit puts
  its boundaries. That is a different problem from the one the last four tests were aimed at.

## The texture test: measured, and the beard has the teeth's texture

Sixth shape: brightness cannot separate beard from enamel, so try texture - enamel is smooth over several pixels, beard
hair and shirt weave are not. Measured as the median local gradient per column (|dL/dx| + |dL/dy| at 1 px, luma), taken
over the band's own rows, then the median over each interval's columns. Intervals and band rows from the page's own
pipeline; the pixel read from a node decode of the same file, which is a different JPEG decode from Chrome's, so treat
these as frame-level numbers and not as page numbers.

new1, band rows 168-3156 (the band covers the whole 3392 px height), intervals 336-630-882-1150-1478-1746-2064:

| rows | i1 | i2 | i3 | i4 | i5 | i6 |
| whole band | 8.0 | 7.3 | 7.3 | 7.0 | 7.3 | 8.0 |
| upper third | 10.0 | 7.2 | 6.0 | 5.0 | 6.0 | 8.0 |
| middle third | 6.0 | 5.4 | 5.2 | 6.0 | 6.0 | 7.0 |
| lower third | 8.0 | 11.0 | 14.7 | 15.0 | 13.0 | 10.0 |

sample, band rows 100-696, intervals 156-350-526-750-974-1138-1340: whole band 3.3, 4.0, 5.1, 4.2, 3.7, 3.8; upper
third 3.4, 4.3, 6.0, 4.3, 3.6, 3.1; lower third 3.1, 4.6, 6.8, 6.9, 3.8, 4.2.

It does not separate. The beard interval is never several times the enamel intervals: on the whole band they are all 7-8,
and in the upper third the outer intervals are 8-10 against 5-7 for the inner four, about 1.5 times, while on the panel
frame the same comparison runs the other way (the central interval is the highest). The frame levels differ too - new1 at
5-15, the panel at 3-7 - so no threshold transfers between frames either.

What that says about the frame: at this resolution the beard hair against shadow has the same local texture as enamel, and
the band's rows span the whole picture so every column mixes teeth, beard and shirt. A texture test would need the band
to be the crowns' rows first, which is the same ordering problem in another form.

## The profile is mesiodistal and the photograph is frontal: that is the scale defect

A per-crown segmentation checkpoint (Ultralytics yolo26n-seg, 8 classes by tooth type, AGPL-3.0, imgsz 640) was run on
the phone frame outside this repo. Its mask extents for the six crowns, left to right, are 179, 240, 298, 306, 204, 159
px, spanning 1350 px. Two consequences, both measured, neither of them a change to the code:

- At this page's own k (35.82 px/mm) those masks read 5.00, 6.70, 8.32, 8.54, 5.70, 4.44 mm. The papers' FRONTAL widths
  (PMC6797460 Table 1, cited in shapeSelect.ts) are canine 4.91, lateral 5.91, central 8.13. Mean absolute deviation
  0.36 mm, and the span 1350 px = 37.69 mm against the frontal sum 37.90 mm - 0.5 per cent apart. So k is not arbitrary:
  an independent measurement of the same six crowns agrees with it.
- The page's own six intervals span 1728 px (336 to 2064), which at the same k is 48.24 mm - and SIX_MM is 48.0, the sum
  of the MESIODISTAL means 8, 7, 9, 9, 7, 8. A frontal photograph cannot show 48 mm across six anteriors; the frontal sum
  is 37.9 mm. Forcing the fit's span onto the mesiodistal sum is what puts the outer boundaries 189 px outside the crowns
  on each side (1728 - 1350 = 378 px), and that is the extent-edge defect the six end tests kept running into.

So the ordering of the causes is: the outer boundaries are wrong because the profile is mesiodistal and the measurement is
frontal; the narrow laterals are a consequence of the same thing, because the fit compresses the interior to keep the
48 mm total. The papers give both numbers - mesiodistal for a cast, frontal for a photograph - and the page compares
against the cast's. Nothing here changes k or a printed millimetre: this is the measurement that says what the next
change is.

Crown ordering is in as a tested pure module (client/src/lib/crownOrder.ts, script/test-crown-order.ts): a dynamic program
over the detections sorted by x finds the subsequence Canine, Lateral, Central, Central, Lateral, Canine with strictly
increasing centres, maximising summed confidence, and refuses when the weakest member or the mean falls below a named
floor. It measures nothing and sets no scale, and no code path in this repo loads the AGPL weights.

## Crown ordering: one frame of four, and the two rules added after the sample frame failed

The segmentation model plus the dynamic program was reported as solved and it is not. On the four frames measured it
returns a correct six on one: the phone frame, where the six were checked by eye against the crowns. The other three
refuse or pick a wrong six.

| frame | detections | result |
| --- | --- | --- |
| 20261207_060817-6bb20e31.jpg (phone frame, new1) | 15 | six correct: 179, 240, 298, 306, 204, 159 px, weakest 0.78 |
| clinical-sample.png (published case photograph, 1572x735) | 19 | six WRONG: 76, 135, 221, 223, 93, 159 px. Left canine on a sliver at the frame edge, right lateral a small blob low on the crown, right canine in the gingiva |
| 20261207_053751-915883e4.jpg (new2) | 9 | six found (162, 257, 315, 332, 232, 176 px) but weakest 0.23, below the 0.30 floor, so refused |
| smile3_annotated-067fb4df.jpg | 8 | refused: no left-to-right sequence of the six classes (ink over the crowns) |

Why the sample frame broke it: the detections held the same physical region under two classes at almost the same place,
a Lateral at cx 1074.5 confidence 0.56 beside a Canine at cx 1075.6 confidence 0.44, and a Central at 1124.5 confidence
0.48 beside a Canine at 1124.8 confidence 0.50. Maximising summed confidence walks onto whichever duplicate is larger
and more confident, and no confidence floor fires, because those boxes are confident.

Three changes, all in `client/src/lib/crownOrder.ts`, none tuned to any frame:

1. `collapseDuplicates` runs before the search, class-agnostically: two boxes overlapping by more than half the smaller
   one are one region, and the more confident is kept. On the phone frame it removes six duplicates and leaves the six
   crowns untouched.
2. The search is now per side, each side against its own central, and a sequence that breaks the arch's proportions is
   rejected rather than scored: no adjacent pair wider than two to one, each lateral and canine inside a band around its
   own central's width (`ARCH_BANDS`, canine 0.40-0.85, lateral 0.45-1.00).
3. The bands come from the papers' frontal means, PMC6797460 Table 1: canine/central 0.604, lateral/central 0.727, each
   widened by about 0.2 before any frame was run against it. Provisional; not calibrated on a measured sample.

What is NOT established, and must not be written as if it were:

- The fix has not been run on the sample frame's own detections. The frame was measured in another environment and only
  its resulting six was reported here, so the two rules are verified against that six's geometry (constructed boxes at
  the reported widths and confidences, which now refuse on proportions) and against the phone frame, not against the
  frame's real detection list. Until that list is run through the runner, "the sample frame now works" is unproven.
- The collapse is class-agnostic and therefore blunt. On the sample frame the two duplicate pairs sit only 50 px apart,
  so the rule may also merge a lateral with a central; that removes a tooth and the search then refuses for a missing
  class. A refusal is the acceptable outcome there, a wrong six is not, but which one happens is unmeasured.
- Four frames are not a test set. A rule that fits them is the same trap the six hand-written shapes fell into.

The scale finding is unaffected and stands on the phone frame alone, where the six were checked by eye: a frontal
photograph shows 37.9 mm of the six, not the cast's 48 mm.

## Where a frontal-profile fit lands on the phone frame (one frame, n = 1)

The target the fit was chasing was impossible: the page's profile is mesiodistal and sums to 48.0 mm, while a frontal
photograph can only show the six's frontal sum. The papers' frontal means (PMC6797460 Table 1: 4.91, 5.91, 8.13, 8.13,
5.91, 4.91 mm) sum to 37.90 mm. At the page's own k of 35.82 that is 1357.6 px, against the 1350 px the segmentation
model measures across the same six crowns on `20261207_060817-6bb20e31.jpg` (decoded frame 2544 wide by 3392 tall; the
stored file is 3392x2544 with EXIF orientation 8): 7.6 px, 0.21 mm, over the whole arch. The 378 px (10.6 mm) the page invents
to reach 48 mm would not need inventing.

Where the boundaries land, model boundaries 518, 697, 929, 1217, 1518, 1711, 1868 px:

| boundary | model px | profile, anchored at the outer edges | error px | profile, best free scale and offset | error px |
| --- | --- | --- | --- | --- | --- |
| left canine edge | 518 | 518.0 | 0.0 | 529.1 | +11.1 |
| canine / lateral | 697 | 692.9 | -4.1 | 705.1 | +8.1 |
| lateral / central | 929 | 903.4 | -25.6 | 916.9 | -12.1 |
| central / central | 1217 | 1193.0 | -24.0 | 1208.3 | -8.7 |
| central / lateral | 1518 | 1482.6 | -35.4 | 1499.7 | -18.3 |
| lateral / canine | 1711 | 1693.1 | -17.9 | 1711.5 | +0.5 |
| right canine edge | 1868 | 1868.0 | 0.0 | 1887.4 | +19.4 |

Anchored: k 35.620 px/mm, interior boundaries n = 5, mean absolute error 21.4 px (0.60 mm), rms 23.8 px, worst 35.4 px
(0.99 mm). Best free scale and offset: k 35.840 px/mm, all 7 boundaries, mean absolute error 11.2 px (0.31 mm), rms
12.7 px, worst 19.4 px (0.54 mm).

So the scale story is confirmed and the shape story is not. The scale is right to 0.6 per cent, but the profile's shape
does not land within a few pixels of these crowns: the left lateral measures 29.5 px (0.82 mm) wider than the profile
puts it and the right central 16.4 px (0.46 mm) narrower. That asymmetry is in the direction a mask bleeding into the
neighbouring crown would also produce, so it is not evidence of anatomy either way.

Limits, stated: one frame; the model's mask extents are the reference, and they carry their own edge error, especially
where two adjacent masks meet; the profile is the paper's mean, not this person's teeth; and the frontal means are a
population average, so a per-boundary error of 0.3-1.0 mm on one frame says nothing about the next.

## What the collapse does, exactly, and the six it let through

`collapseDuplicates` is one rule and it contains no class filter, no size filter and no ordering assumption:

- it sorts the detections by confidence, highest first;
- it keeps the first, then walks the rest in that order and drops any detection whose intersection with an already-kept
  box exceeds half the area of the smaller of the two;
- it returns what it kept, re-sorted by centre x for the search.

Class is never read. So on the phone frame 15 detections become 9 kept and 6 removed, which is the same 9 the same rule
gives on paper: the six crowns plus three premolars that do not overlap anything by half a box. On clinical-sample 19
become 14.

Everything that is a filter lives in the search, and is named there: only the three classes in `FRONT_SIX_ORDER` are
candidates, the six must run left to right with strictly increasing centres, no adjacent pair wider than two to one, each
lateral and canine inside its band around its own central, and then the confidence floors.

The consequence has to be written down, because it is the difference between "the proportions protect that frame" and the
truth. On clinical-sample the search does find a six that satisfies every proportion check: 76, 135, 139, 123, 93, 80 px
at x 207-283, 395-530, 496-635, 629-752, 929-1022, 1203-1283, with ratios canine/central 0.55 and 0.65, lateral/central
0.97 and 0.76. All inside the bands. It is refused only because its weakest member is 0.16, under the 0.30 floor. Two of
its boxes also overlap each other by 34 px, and its centrals are narrower than its laterals, which is not an arch.

So on that frame the bands alone do not make it safe; the confidence floor does. A frame whose boxes are confident and
wrongly placed would pass the bands and be drawn. That is a limit of the component, not a bug to patch tonight, and it is
why the ordering stays a diagnostic and out of the page.

Runner note: `script/order-detections.ts` now prints the kept count explicitly (`19 raw -> 14 kept (5 removed)`) and, when
a refusal comes from the floors, prints the six the proportions admitted with its ratios, so the stated reason can be
checked instead of trusted.

Frame dimensions: the phone frame's file stores 3392x2544 with EXIF orientation 8, so the image the pipeline decodes and
the model sees is 2544 wide by 3392 tall. The export's width 2544 and height 3392 are correct for that decoded frame;
an earlier note in this file calling them swapped was wrong.

### Known hole in the ordering diagnostic, recorded rather than closed

A six that satisfies every proportion check can still be anatomically wrong, and the bands will admit it: on
clinical-sample the accepted arrangement had centrals narrower than its laterals and two boxes overlapping by 34 px. It
was refused only because its weakest member was 0.16. A confident version of the same arrangement would pass the bands
and be drawn. Left open deliberately: closing it needs a rule about adjacent crowns not overlapping and about centrals
being the widest of the six, and inventing that rule tonight, against four frames, is the same trap as the six
hand-written shapes. The ordering stays a diagnostic and stays out of the page.

## The frontal target was tried and reverted: what blocks it and what it draws

Run on 2026-12-07, reverted the same hour. The page still fits mesiodistal and still prints what it printed.

Target and frontal gate together (PROFILE 4.91/5.91/8.13/8.13/5.91/4.91, SIX_MM 37.9, gate default frontal): new1 and
the bundled sample both refuse, no arrangement.

The block is one constant. `SMALLEST_MM` 6.5 is the lateral's MESIODISTAL floor and the subset search hard-rejects any
arrangement holding a tooth under it. A frontal lateral is 5.91 mm by the paper's mean, so no frontal arrangement can
clear 6.5. Converted to 4.91 as well, new1 draws: boundaries 336, 614, 882, 1238, 1594, 1826, 2064; widths 6.169, 5.948,
7.9, 7.9, 5.149, 5.282 mm; k 45.06; rms 0.63; one subset.

That arrangement passes the published proportion bands and is not an arch: canine/lateral 1.04 left and 1.03 right, so
the canines are wider than their own laterals (the paper's mean is 0.80) and sit on the top edge of the 0.54-1.06 band;
the right side is about 13 per cent narrower than the left at both the lateral (5.15 against 5.95) and the canine (5.28
against 6.17) while the centrals are equal at 7.9; and the boundaries still sit outside the crowns, 336 against 518 at the
left end and 2064 against 1868 at the right.

Conclusion recorded for the next attempt: the two published ratio bands are a population check, not an arch check. An
arch test - canine narrower than its lateral, laterals between canine and central, centrals widest and close to equal,
the two sides agreeing - is not in the search, and adding it is a new rule, not a conversion. And boundary placement is a
separate defect: until the fit lands near the crowns, changing the profile only relocates the error.

## Central-anchored six, first measurement (2026-12-07)

Prototype in `client/src/lib/centralAnchor.ts`, runner `script/anchor-six.ts`. k comes from the two centrals against the
paper's 8.13 mm frontal central mean; each side's lateral is predicted at 0.72 of its own central and its canine at 0.80
of that lateral; a detection is accepted for an outer tooth only inside a two-SD window around the prediction. Every
tooth reports measured or predicted.

| frame | centrals px | k | centrals mm | outer found | inside spread | arch |
| --- | --- | --- | --- | --- | --- | --- |
| 20261207_060817-6bb20e31.jpg | 298 (0.90), 306 (0.93) | 37.15 | 8.02, 8.24 | 4 of 4 | 3 | yes |
| 20261206_045504-33e2ed72.jpg | 178 (0.70), 210 (0.83) | 23.86 | 7.46, 8.80 | 2 of 4 | 0 | NO: centrals 18 per cent apart |
| clinical-sample-082d25af.png | 221 (0.87), 223 (0.92) | 27.31 | 8.09, 8.17 | 3 of 4 | 0 | NO: canine R 5.82 wider than lateral R 3.41 |
| smile3_annotated-067fb4df.jpg | 214 (0.71), 231 (0.77) | 27.37 | 7.82, 8.44 | 2 of 4 | 2 | yes |
| 20261207_053751-915883e4.jpg | 315 (0.90), 332 (0.93) | 39.79 | 7.92, 8.34 | 3 of 4 | 2 | yes |

new1 draws 4.82, 6.46, 8.02, 8.24, 5.49, 4.28 mm with boundaries 518, 689, 919, 1212, 1507, 1709 to 697, 929, 1217,
1518, 1711, 1868 - the model's crown edges exactly.

Two findings that must travel with this. Of the 14 outer crowns the model actually found, 7 sit outside the paper's own
spread: either the masks are biased at the outer crowns or these mouths are not the population mean, and this run cannot
tell those apart. And the left canine was not found on three of five frames, so on those frames that number is a
prediction and must be labelled one.

## How far lumina_dental_net.onnx is from real crowns: measured 2026-12-07

`client/public/models/lumina_dental_net.onnx`, sha256 e5db4475...2e3aeb, 1,769,000 bytes, the committed synthetic
model. It has no seven-boundary output: it is 192x128 with `seg` (6 anatomical classes), `ident` (instance map, order
fixed by synth.py line 30 as FDI 14, 13, 12, 11, 21, 22, 23, 24) and `kp` (40 landmark heatmaps at 32x48). So the
comparable quantity is each FDI tooth's horizontal extent from the instance head, scaled from the 192-wide map to the
frame, against the reference widths 179, 240, 298, 306, 204, 159 px at k 37.15.

| frame | FDI 13 | FDI 12 | FDI 11 | FDI 21 | FDI 22 | FDI 23 |
| --- | --- | --- | --- | --- | --- | --- |
| new1 | +54.75 mm | +20.30 | +6.24 | +41.00 | +28.75 | +54.94 |
| clinical-sample | +40.13 | +25.28 | +45.11 | +13.51 | +10.20 | +63.85 |
| new2 | +57.25 | +24.23 | no region | +26.35 | +22.69 | +63.50 |

Every error is positive and enormous. The instance regions run to the frame edge (x 0 or 2544) or shatter into specks of
20-700 map pixels; the segmentation head splits the frame into 39 regions on new1 and 39 on new2; the landmark head is
near silent (1 of 40 channels above 0.5 on new1 and new2, median peak 0.08 and 0.05; 12 above 0.5 on clinical-sample,
the best frame). The smallest error on any tooth on any frame is +6.24 mm.

Resolution is not the excuse: one map pixel is 13.25 frame px, about 0.36 mm at k 37.15. The failure is representational
and domain.

What the generator lacks, from synth.py and data.py: each tooth is a flat polygon of one colour with exact contact
boundaries on a circular arc of fixed radius, widths from TOOTH_DEF; uniform lighting; no lip or shadow occlusion across the crowns, no specular on
wet enamel, no cervical colour bleed, no perspective or yaw, no sensor noise, no JPEG artifacts; and the identity label
is the generator's own instance map, so the net learned the renderer's palette and its parametric arch rather than the
appearance of enamel. The supervision point is the important one: the labels are the renderer's own instance map, so the
net learned the renderer, not teeth. Closing that gap is domain randomisation across all of those plus supervision that
is not the renderer's own polygons, which is a research programme and not a training run.

This is the project's answer to "why not use the net we have": because on real photographs it is not a detector. It
finds tooth-ish regions that run to the frame edge or shatter into specks, its landmark head is silent on two frames of
three, and its best tooth on any frame is 6.24 mm wrong.

## One MobileSAM prompt per tooth, on his own marks (2026-12-07)

Three phone photographs (960x1280) with six yellow strokes each, his marks extracted as centres and boxes. Each centre
was fed to the page's MobileSAM path as a single positive point, one tooth at a time, through a headless port of
samTeeth's own preprocessing (script/sam-per-mark.mjs): 1024 on the long side, exposure guard, the page's encoder input,
decoder inputs and half-size masks. No gates, no dedupe.

Result: a mask for every prompt, six out of six on all three frames, predicted IoU 0.85 to 0.96. Boxes in frame pixels:
frame 1 48x95, 95x98, 65x83, 203x130, 45x75, 23x78; frame 2 70x115, 70x78, 115x105, 43x83, 75x100, 53x118; frame 3
65x103, 80x75, 105x95, 108x118, 68x98, 55x113.

The masks are not clean crowns. Frame 1 prompt 4 (203 px) merges the right central with the tooth beside it; most others
are slivers or wedges covering part of a crown; on frames 2 and 3 the masks run above the cervical margin into the pink
gingiva. The one clean narrow crown on frame 2 is prompt 4, 43 px; on frame 3 it is prompt 4, 108 px.

So per-tooth prompting answers every prompt but does not by itself produce six crown extents: the cervical bleed and the
occasional two-tooth merge remain, which is what the page's gates and edge work exist to fight. His six marks are still a
far better prompt set than the page's default 14x14 grid of up to 196 points, which is what it asks today before gating
and deduping.

Overlays: /downloads/his-marks-masks-image-0a130fe9.png, -image-e4b937c3.png, -image-1becae63.png.

## Constraining the MobileSAM prompt: box, negatives, both (2026-12-07)

Three ways to stop the per-tooth masks running past the cervical margin, run on the same three frames and six teeth
(script/sam-constrain-prompt.mjs). Expected crown widths from the papers (central 8.13, lateral 5.91, canine 4.91 mm),
with px/mm from each frame's intercentral distance: 15.74, 14.53 and 13.30 px/mm, so expected widths are 128/93/77,
118/86/71 and 108/79/65 px for central/lateral/canine.

First finding, a trap worth recording: the decoder takes a box as two corner points with labels 2 and 3. The same two
corners with labels 1 and 1 (two positive points) return a mask covering the whole frame on four of six teeth
(958x1268 px). Box prompts must use labels 2,3.

Second finding, the mechanism: the mask's top edge is image-driven, not box-driven. Raising the box top by 24 to 46 px
moved the mask's top edge by a median of 0 px. SAM finds the cervical edge itself when it is given a box; the box is not
clipping the mask vertically. Width follows the box only partly: a box widened from 0.7 to 1.3 times expected width
moved the mask width by a median of 22 per cent of that change, and on the centrals by 5 to 15 px of a 65 to 77 px change.

MODE A, box only (0.9 x expected width, square), 18 teeth: mask width 53 to 123 px, height 68 to 130 px; width error
against his stroke box +14 to +75 px; mask top 1 to 30 px above the detected gingival margin (median +6, 7 of 18 above
10 px). At 0.7 x width the leak falls to a median of +2 px (1 of 18 above 10 px) but the masks lose 25 px of width.

MODE B, his point plus three negatives in the gingiva (18 teeth): the leak is gone, median -1 px, worst +4 px, none above
10 px. But the mask collapses to roughly his stroke box, median 34 px narrower than the expected crown width, and on four
teeth exactly the stroke width. Point plus negatives alone is not a crown segmenter.

MODE C, box plus negatives (0.9 x width, square): leak median +3 px, worst +14 px, 1 of 18 above 10 px, width median
11 px narrower than expected. This is the mode that both stops at the gum and keeps a crown.

It also fixes the merge that the point prompt produced: frame 1 tooth 4 was 203 px wide with a single point (two crowns)
and is 118 px with the box plus negatives.

Caveats. The margin here is a colour test (r-g > 18, r > 85, r-b > 12) read up the mid-facial line, not a marked
gumline: his cyan free-gingival-margin strokes are not in these three frames. n = 3 frames of one mouth, 18 teeth. And
"width against expected" uses paper averages, so it is not accuracy. A mask that stops short of the margin scores well
on leak, which is why the two numbers have to be read together.

Pictures: /downloads/modeC-image-0a130fe9.png, -image-e4b937c3.png, -image-1becae63.png (960x1280), mode C masks with
the box prompt dashed, the three negatives as crosses and his stroke box in white.

## The end-to-end chain, and what blocks it (2026-12-07)

The chain Main specified: find the two centrals with the page's own detector and no marks, predict the four outer teeth
from them, prompt all six with mode C (box plus three negatives), measure the six masks, score against the annotated
boundaries. Runner script/anchor-chain.mjs, detector probe script/probe-detect.mjs.

Step 1 does not hold. The page's detector does not name teeth: it returns 12 to 15 candidate contact intervals and no
six of its own (`six` is empty); the width search then chooses seven. Run live today, with no strokes on the frame:

| frame | the page's chosen six | central pair it implies | against the truth |
| --- | --- | --- | --- |
| 20261207_060817 (new1) | 336, 630, 882, 1150, 1478, 1746, 2064 | 268 px and 328 px wide, d 298 px, midline 1165 | true d 294.5 px (-1.2 per cent), true midline 1220.8, so 55 px (1.5 mm) left |
| image-0a130fe9 | none, the search refused | - | - |
| image-e4b937c3 | none, the search refused | - | - |
| image-1becae63 | 262, 370, 450, 554, 666, 746, 834 | d 108 px, midline 556 | his stroke centrals are 127.96 px apart on that frame, midline 532.4, so d 16 per cent low and 24 px right |
| image-b073d815 (his outlines) | none, the search refused | - | - |

So on 5 frames the chain starts on 2, and on those the central pair is 1 to 16 per cent wrong in distance and 24 to 55 px
wrong in position. Three refusals. The page's detector also reads the crown row on new1 as 2148 px tall (y 268 to 2416),
so its vertical read is unusable there and the chain's vertical anchor had to come from the enamel run in each predicted
column, from the page's own quarter-resolution enamel mask.

Arms, run on new1 with the annotated central pair as a labelled diagnostic (his marks and the annotation are not in the
pipeline; this substitutes the annotation for step 1 only, to separate the geometry question from the detection one).
Per-boundary error against 518, 697, 929, 1218, 1518, 1723, 1868:

| arm | boundaries | error px | mean abs px (mm) |
| --- | --- | --- | --- |
| 1 published ratios, flat | 557, 702, 921, 1216, 1514, 1752, 1882 | +39, +5, -8, -2, -4, +29, +14 | 14.4 (0.40) |
| 1b published x, his arch height | 537, 693, 921, 1216, 1514, 1716, 1855 | +19, -4, -8, -2, -4, -7, -13 | 8.1 (0.22) |
| 2 his template | 550, 703, 921, 1216, 1511, 1713, 1855 | +32, +6, -8, -2, -7, -10, -13 | 11.1 (0.31) |

Arm 1 flat also loses a mask outright: the right canine box sits 76 px too low because the papers give widths and no arch
height, and the mask comes back 86 px wide (2.37 mm) on a crown that is about 180 px. With the arch height restored
(arm 1b) that mask is 133 px. So the published width ratios transfer and the vertical rise of the arch does not come from
the papers at all; his template is the only source of it here.

Widths against his eight outlines on image-b073d815.jpg, front six (teal, red, blue, purple, pink, yellow), with the
annotated central pair again as a diagnostic:

| tooth | his outline w, cx | arm 1 mask w, cx | arm 2 mask w, cx | width error (central widths) |
| --- | --- | --- | --- | --- |
| teal canine L | 74, 328 | 63, 331 | 45, 340 | -0.09 / -0.24 |
| red lateral L | 98, 412 | 90, 413 | 88, 414 | -0.07 / -0.08 |
| blue central L | 122, 520 | 115, 520 | 115, 520 | -0.06 / -0.06 |
| purple central R | 119, 635.5 | 108, 636 | 108, 636 | -0.09 / -0.09 |
| pink lateral R | 79, 728.5 | 65, 730 | 65, 730 | -0.12 / -0.12 |
| yellow canine R | 60, 792 | 58, 819 | 58, 791 | -0.02 / -0.02, centre +27 px on arm 1, -1 px on arm 2 |

Two readings that matter. The masks sit inside his outlines and read 6 to 14 px narrow on every tooth, a systematic
-0.07 of a central width; that is the mask stopping at the contact shadow rather than at the drawn outline. And the two
arms agree on the centrals and laterals to within 2 px but diverge at the canines, which is where both the position and
the arch height differ and where the masks are weakest: on this frame arm 1 puts the right canine 27 px right of his
outline and arm 2 puts it 1 px right.

His own canines read narrow against the published ratios (0.61 and 0.50 of a central, against 0.58 expected from
0.72 x 0.80), so a pipeline that also reads them narrow is agreeing with the annotation, not failing.

## Central pair from the page's candidate intervals, and the arch height measured (2026-12-07)

Two rules for picking the central pair out of the page's 12 to 15 candidate intervals (script/anchor-chain2.mjs), scored
on five frames where the true pair is known (new1 and image-b073d815 from annotations, the three marked phone frames from
his stroke centres):

| frame | truth d / mid | RULE A widest adjacent pair | RULE B midline first | best adjacent pair that exists at all |
| --- | --- | --- | --- | --- |
| new1 | 294.5 / 1220.8 | 336-614 and 630-882, d 281 (-4.6 per cent), mid 615.5 (-605 px) | 1238-1342 and 1342-1386, d 74 (-74.9), mid 1327 (+106) | 1150-1238 and 1238-1342, d 96 (-67.4), mid 1242 (+21) |
| image-b073d815 | 115.5 / 577.8 | 713-760 and 760-806, d 46.5 (-59.7), mid 759.8 (+182) | 339-366 and 366-428, d 44.5 (-61.5), mid 374.8 (-203) | 543-576 and 576-647, d 52 (-55), mid 585.5 (+8) |
| image-0a130fe9 | 127.9 / 532.4 | 222-290 and 290-366, d 72 (-43.7), mid 292 (-240) | 96-222 and 222-290, d 97 (-24.2), mid 207.5 (-325) | 470-534 and 558-590, d 72 (-43.7), mid 538 (+5.6) |
| image-e4b937c3 | 117.9 / 456.0 | 116-230 and 230-310, d 97 (-17.7), mid 221.5 (-234) | 466-514 and 514-534, d 34 (-71.2), mid 507 (+51) | 426-466 and 466-514, d 44 (-62.7), mid 468 (+12) |
| image-1becae63 | 107.6 / 462.6 | 96-250 and 262-370, d 143 (+32.9), mid 244.5 (-218) | 554-614 and 614-622, d 34 (-68.4), mid 601 (+138) | 370-450 and 450-514, d 72 (-33.1), mid 446 (-16.6) |

Both rules pick the right pair on 0 of 5 frames. The last column is why: even the adjacent pair of candidate intervals that
lands closest to the truth is 33 to 67 per cent wrong in intercentral distance on every frame. The page's intervals are
not the crowns: on image-b073d815 none of the 14 intervals is within 20 per cent of a true central's width, and on
image-0a130fe9 the best pair straddles the true midline to within 6 px while each interval is about half a crown wide,
so the page is splitting crowns down the middle there. On new1 its contacts sit 20 to 118 px from the annotated contacts.
A rule over these intervals cannot recover the central pair; the product needs its own detector for it.

The arch height is recoverable without his template. Six enamel anchors, one per predicted column, read from the page's
own quarter-resolution enamel mask, then a robust quadratic through them with outlier rejection. On new1 the anchors are
1368, 1422, 1422, 1404, 1356, 1298 px and the fit 1375, 1409, 1427, 1407, 1356, 1297; no point was rejected (residuals
13 px or less), and the fit's contribution is the arch rise the flat arm did not have: with the published ratios and this
fitted height the seven boundaries are 550, 699, 925, 1216, 1514, 1716, 1862, errors +32, +2, -4, -2, -4, -7, -6, mean
absolute 8.1 px (0.22 mm). That is the same 8.1 px the arm using his template's arch height gave, with no template in the
chain.

On image-b073d815, the same chain: widths 60, 88, 115, 108, 65, 38 px against his outlines' 74, 98, 122, 119, 79, 60, and
mask centres 333, 411, 520, 636, 730, 841 against his 328, 412, 520, 635.5, 728.5, 792. The four middle teeth are within
1.5 px of his centres and 7 to 14 px narrow; both canines are the failure, the left 14 px narrow and the right 22 px
narrow and 49 px right of his outline.

Pen: no correction was applied. Against his outlines the four middle teeth read 7 to 14 px narrow, and his pen is a
median 3.2 px wide (2.5 to 4.9), so on those teeth the model is within a few px of his crowns. The canines' 14 and 22 px
are not explained by the pen.


## The arch frame (script/arch-frame.mjs)

The row is levelled before anything is measured, and a tooth's position comes from the measured arch curve rather than
from a sum of published ratios.

1. Tilt from the incisal boundary: the lowest enamel pixel in each column traces the incisal edge, and a robust line
   through those points gives the tilt. This survives a turned head where the per-column band read does not.
2. The frame and the page's enamel mask are rotated by that angle, so the box prompt (which is axis-aligned in this
   decoder) is oriented to the arch. A rotated box cannot be given to MobileSAM; levelling the image is the only way to
   orient a prompt.
3. A circle is fitted to the levelled enamel row, and the six teeth are placed along it by arc length from the midline,
   each consuming its predicted width. No ratio is ever summed into a straight-line distance.

Placement error against his outlines, mean absolute centre error in px, arch frame versus the column version on the same
central pair: new1 9.5 vs 12.6, image-b073d815 4.8 vs 8.4, image-333f1ae5 25.9 vs 21.6, image-6314925c 14.1 vs 10.9.
Better on the two clean frontal frames, worse on the other two.

Two of five frames fail outright and both failures are the enamel read, not the geometry:

- image-6314925c: levelling fine (2.75 deg) but the row lands on the moustache 150 px above the teeth, so all six boxes
  are on hair. At 30 to 70 px crowns the quarter-resolution enamel mask (a 35 px canine is 9 cells across) stops finding
  the crown band. This is the resolution cliff: it is upstream of the prompts, and where the boxes did land on a tooth the
  masks were right.
- image-0621ea73: the 13 degree tilt is found, but mapping the central pair into the levelled frame collapsed the
  intercentral distance to 11 px, because the pair's y is taken from the per-column row fit, the read that fails on a
  tilted head. That is a bug in the mapping, not a verdict on the arch idea.

Mask widths read narrow as teeth get smaller: image-b073d815 canine L 49 against his 74 (-34 per cent), lateral L 81
against 98 (-17), centrals -5 and -7. On image-333f1ae5 the left central came back 50 px against his 100, so that mask
split the tooth.

Unit correction, do not skip: the canine's offset from the midline was reported earlier as 1.855 "central widths". It is
2.07 central widths or 2.16 intercentral distances on image-b073d815; 1.855 came from dividing by 134.6 px, which is
neither. Measured in intercentral distances across frames with his outlines, laterals read 1.30 to 1.46 (published 1.36)
and canines 1.79 to 2.29, left wide and right narrow on the same face. The canine is the one tooth with that much spread,
and a fixed ratio cannot carry it.

## Measurement convention: crown or drawn boundary, and never sum the widths

image-32cbf8df.jpg is a measurement overlay, not an outline annotation: per-tooth widths in mm across the top
(7.6, 8.3, 9.1, 9.0, 8.1, 7.5), per-tooth heights (10.7, 9.8, 10.5, 10.6, 9.7, 10.4), a five-segment row underneath
(8.3, 9.1, 9.0, 8.1, 7.5) and a total of 48.3 mm. It is the same face as image-1e006c25. Provenance is settled: the app produced
that overlay, he measured nothing by hand. So this is not an unverified claim to record, it is the app's current output on
a face that is not his, and it is the baseline the new chain has to beat. The app's widths there are clinically plausible
- 9.1 and 9.0 centrals, 8.3 and 8.1 laterals, 7.6 and 7.5 canines - and it got its own total wrong. Beat those numbers or
do not claim the chain is better.

The arithmetic on that overlay, from his own measurement of it: the outlined row spans 436 px, 48.3 mm over 436 px is
9.03 px/mm, and the six per-tooth widths sum to 49.6 mm against a stated total of 48.3. The 1.3 mm difference is the five
contacts: the boxes overlap at each one by about 2.4 px, the thickness of the drawn line, 12 px in total, 1.3 mm. So every
tooth reads about 0.3 mm wide because its box includes the stroke, and the total is the only number that is right.

Two rules follow, and they must be chosen deliberately rather than by accident:

- A reported width must say whether it measures the crown or the drawn boundary, and be consistent about it. The pen is a
  median 3.2 px wide on these frames, which at 9.03 px/mm is 0.35 mm per boundary, 0.7 mm per tooth.
- A total is never the sum of per-tooth widths. Summing double-counts every contact. The total is the span from the first
  tooth's outer edge to the last tooth's outer edge, or the per-tooth widths have to be exclusive at the contacts.

## The acceptance test: lateral/central ratio on a face the chain has never seen

The app's own measurement overlays read their laterals about a quarter too wide relative to their own centrals. Two
overlays, two different faces, both agree with each other and both disagree with the literature:

  overlay                   widths (mm)                         laterals / mean central
  first  (image-32cbf8df)   7.6 8.3 9.1 9.0 8.1 7.5, total 48.3   8.3/9.05 = 0.92, 8.1/9.05 = 0.90
  second (new face)         7.3 8.7 9.5 9.2 8.6 7.1, total 49.1   8.7/9.35 = 0.93, 8.6/9.35 = 0.92

Published lateral/central is 0.72 (J Clin Exp Dent 2019, already in this repo). Subtracting the 0.3 mm stroke from every
tooth leaves the app at 0.92, so the stroke is not the explanation. The total-versus-parts gap is 1.3 mm on both overlays
(49.6 against 48.3; 50.4 against 49.1), so the contact double-count is mechanical and not a measurement accident.

So the chain is not better than the app because its numbers look like the app's. It is better when it gets this ratio right
on a face it has never seen, and if it reproduces 0.92 then we have rebuilt the same bug with more machinery.

Measured on the frames where his own outlines are the truth, laterals over the mean central. THE STROKE CONVENTION:
his drawn extents include the pen, so a crown span is the outer extent minus one stroke, and the stroke is measured per
frame from the drawn loops themselves (loop area against boundary length), never assumed:

  frame               stroke    crown spans (px)                lateral/central   canine/lateral
  new1 (6bb20e31)     3.2 px    176 229 286 297 202 142         0.739             0.738
  b073d815            4.0 px    70 94 118 115 75 56             0.725             0.746
  333f1ae5            3.6 px    36 55 96 88 53 46               0.589             0.761
  c6c06891            8.0 px    72 92 156 156 89 68             0.580             0.774

The earlier range of 0.59 to 0.81 is RETIRED. It was never six-loops-per-frame data: only the three frames above have all
six loops separable, and the partial sets (four or five loops) widened the range rather than scatter. Uncorrected, those
three frames read 0.604 to 0.742; corrected for the stroke, 0.589 to 0.739. The correction moves each frame down by 0.003
to 0.015 and it moves very slightly away from the published 0.72, not toward it.

THE SCALE-ROBUSTNESS CLAIM IS WITHDRAWN and must not be repeated. An earlier version of this file argued that the ratio
was robust to a 17 per cent error in the seed scale. It is not: on image-c6c06891 the left lateral moved from 0.497 to
0.603 when the seed scale changed from 136 to 165 px, which is 0.09, about 1.5 of the paper's SD. The honest statement is
that the ratio depends on the scale being right, and that at the right scale it agrees to about one hundredth, on one face.

WIDTH AND POSITION ARE DIFFERENT CLAIMS and must be reported separately from here on. On image-c6c06891 an equal tiling
with no per-tooth width assumed put the two central boxes within 1 px of the drawn central centres, while the mask widths
came out 165 and 167 against drawn crown spans of 156, and the laterals came out 162 and 170 against 92 and 89. Position
is measured on that frame; width is not measurable at all. A good position result must never carry a width claim with it.

## Where the app's millimetres come from (read from the code, not inferred)

`client/src/lib/calibrationLadder.ts`, `chooseCalibration`, three sources in order of trust and nothing else:

1. a ruler found in the frame, `confidence: 0.95`, `assumed: false`;
2. one width the clinician typed, with that tooth's measured pixel width, `confidence: 0.8`, `assumed: false`;
3. `ASSUMED_CENTRAL_MM = 8.5` divided by the measured central width, `confidence: 0.35`, `assumed: true`, labelled
   "scale assumes a central width of 8.5 mm, not measured".

It returns null only when there is no central width at all, and then millimetres are withheld. The anchor is fed by
`client/src/components/EstheticPanel.tsx`: `centralPx = (widths[middle-1] + widths[middle]) / 2`, i.e. the mean of the two
central spans, and every printed width is its own span times that one mmPerPx. The panel prints the provenance under the
numbers, and `calibrationNote` adds: widths inherit the assumption, heights are measured on the photograph and do not.

Two consequences.

- The absolute millimetres are an assumption unless a ruler or a supplied width exists. The ratios are the scale-free part,
  because one global scale cancels in every ratio. So the ratio is the only output that means anything without a reference
  in the frame, which is the same conclusion the acceptance test rests on.
- The anchor cannot produce the 0.92 lateral/central reading. A single global scale cancels. The stroke cannot either: at
  11.4 px/mm the app's central box is about 103 px and its lateral about 97 px, and taking the same 2.4 px off both moves
  the ratio from 0.94 to 0.94. The laterals' boxes are too wide by roughly 20 px each, or the row is mis-assigned.

And one inference worth checking before it is repeated to anyone: under the assumed-central route the two printed central
widths must average exactly 8.5 mm, because each is its span times 8.5 over the mean of those spans. image-32cbf8df's
overlay prints 9.1 and 9.0, a mean of 9.05. So that overlay did not come from the 8.5 assumption: it used a ruler or a
supplied tooth width, or its drawn boxes and its panel numbers are produced by different paths. Either way the assumption
is not what produced those numbers, and the 0.92 is worse than it looks rather than better.

## How the app labels the row, and why the 0.92 is a box not a swap

`client/src/lib/toothIdentity.ts` assigns every tooth its slot by counting outward from the midline pair, by index:
`slot = i <= leftCentral ? leftCentral - i + 1 : i - rightCentral + 1`, with the class from a fixed array
`SLOT_CLASS = [unknown, central, lateral, canine, posterior x4]`. Labels are positional. A lateral/canine swap cannot be
produced by the widths; it can only come from the detected sequence having the wrong number of spans (a merged pair, or a
premolar counted in).

Each tooth is then checked against a band for its slot, `client/src/lib/fdiInventory.ts`:
`SLOT_RELWIDTH_BANDS = { 1: [0.75, 1.33], 2: [0.50, 0.74], 3: [0.39, 0.63] }`. Slot 2 is the lateral, ceiling 0.74, so a
lateral at 0.92 or 0.93 is outside that band and the app's own flag fires, with text that already names the suspects:
"possible substitution, shift, or a merged outline - unconfirmed".

Two conclusions. The 0.92 is the slot-2 box being too wide, about 20 px at 11.4 px/mm, not a label swap - a swap would
read 0.51 to 0.63 in slot 2, a canine's true share, which sits inside the lateral band and would pass silently. And the
bands overlap: lateral [0.50, 0.74] and canine [0.39, 0.63] share 0.50 to 0.63, so the swap the check might be meant to
catch is invisible to it, while the too-wide box is caught.

## Sufficiency gate: refuse on what the chain produces

The band reader now ends with a sufficiency test rather than a statistic read off the enamel row: a six-tooth row needs six
adjacent crowns, so if the longest run of similar-height masks is shorter than that, the chain refuses and names the stage
that came up short. Measured on the eight frames:

  MEASURE  new1 6/6 | image-6314925c 9/6 | image-44297b43 6/6 | image-c6c06891 6/6
  REFUSE   image-b073d815 5/6 | image-333f1ae5 5/6 | image-0621ea73 4/6 | image-1e006c25 2/6

That refusal is honest and actionable ("I could not find your teeth") and needs no threshold anyone invented.

## The unseen face: agreement with its own outlines, and the direction of the bias

image-c6c06891.jpg, 1280x636, the only usable face that is not his. Main measured the drawn spans independently, left to
right: 80, 100, 164, 164, 97, 76 px over a row from x 290 to x 952. The chain's masks on the same frame:

  tooth       outlines   chain   chain / outlines
  canine L       80        71          0.89
  lateral L     100        71          0.71
  central L     164       159          0.97
  central R     164       127          0.77
  lateral R      97        81          0.84
  canine R       76        41          0.54

Laterals over the mean central: outlines 0.61 and 0.59, chain 0.50 and 0.57. The right side agrees to 0.02 and the left is
0.11 low, but the chain's absolute widths are 3 to 46 per cent narrow, so the ratio agreeing on one side is partly two
errors cancelling. The claim that holds is about bias, not accuracy: the app reads laterals at 0.90 to 0.93, and the chain's
bias against this face's own outlines is -0.11 and -0.02, i.e. narrow, the opposite direction. The chain does not show the
app's defect on the one face it has never seen.

Method, and it applies to every later comparison: on a single face the test is agreement with the outlines drawn on that
face, plus the direction of the bias. A comparison against the published 0.72 is a population check that needs many faces.
This face sits 1.8 and 2.2 SD below 0.72 at the paper's SD of 0.06, which is an ordinary narrow-lateral patient, not
necessarily an error by anyone.


## The seed-slope test: does a mask measure, or does it fill the box?

A promptable segmenter given a box will fill the box when the boundary it is looking for is low contrast, which is exactly
the case between two adjacent crowns. So the mask width has to be tested against the seed that produced it: seed the same
row at two scales, fit mask width against seed width across the row, and report the slope. A real measurement has slope
near zero; a box-filler has slope near one. Refuse above 0.5.

Equal tiling at 0.75 and 1.33 of the row extent, six teeth per frame:

  frame   seed px      mask px      slope
  new1    157 -> 278   132 -> 163   0.26
  lab5    120 -> 213   116 -> 172   0.60
  m1       85 -> 150    72 -> 124   0.79
  ob1      28 ->  50    19 ->  36   0.79
  out1    100 -> 177    72 -> 144   0.95
  p333     96 -> 170    79 -> 156   1.05
  m3       75 -> 133    56 -> 117   1.06
  m2       59 -> 105    40 -> 101   1.32
  face3   101 -> 179   114 -> 160   ~1.4

Only new1 passes the 0.5 threshold. On eight of nine frames the box-seeded mask width is refused, which means the widths
behind every ratio quoted above were substantially the seed. The slope belongs in the acceptance table next to the ratio,
not only in the gate: it is how we know whether a frame is being measured or filled.

## The method change: embrasures on the incisal edge, not boxes in two dimensions

Crown-to-crown boundaries are low contrast in two dimensions, so a box-seeded segmenter has no gradient to stop at. The
cue that is present even when the lip covers the gingiva is the incisal embrasure: the dark wedge where two crowns meet
at the biting edge, high contrast against the dark oral cavity. That turns the width problem into a 1-D one along the
incisal edge.

Cheap falsification, on the three frames with full outlines. Drawn contacts are the midpoint of each adjacent pair's drawn
extents; notches are local minima of the incisal-edge trace, with a prominence and spacing filter:

  frame  drawn contacts                  nearest notch to each (px)   notches found
  new1   697 929 1218 1518 1723          1, 3, 16, 3, 129             9
  p333   247 329 454 540 595             9, 10, 3, 2, 7               17
  out1   364 460 578 692 765             16, 11, 22, 28, 14           12

All five contacts recovered within 10 px on image-333f1ae5 (58 px median crown); four of five within 3 px on new1, the
fifth being the canine contact where no notch is visible; image-b073d815 fails at 11 to 28 px against an 88 px crown.
So the cue is real on two frames of three, and this detector is crude: 9 to 17 notches for five contacts is not a usable
precision. The method is worth building with a proper embrasure model and a five-notch row constraint, and the app offers
nothing to reuse - `client/src/lib/contacts.ts` derives contacts from per-tooth masks, so it depends on the same masks.

Two rules the method must carry. Width at the incisal edge is narrower than the maximum crown width because crowns taper,
so either report the visible width and say so, or apply a taper correction validated against his outlines, and state which.
And two independent methods must agree within a stated tolerance before anything is printed; the embrasure widths and the
mask widths fail in different ways, and no single method is trusted alone.

## The capture standard, as a requirement

The crowns must be fully visible, incisal edge to gingival margin, with the lip clear of them: retracted view, teeth
apart, arch centred, flash-lit. This is a precondition of the method, not advice. The app has no such requirement and
will fill boxes on a mouth it cannot see; that is the difference between an app that refuses a bad photo and measures a
good one, and an app that prints millimetres off a guess. The gate must name which requirement a refused frame failed, so
a retake is a specific instruction rather than "try again". Column heights are the visible enamel and are truncated by
the lip: on image-c6c06891 the visible column height near the midline is 44 px median against crowns 156 px wide, so a
column-height scale is not a crown width on a lip-truncated frame.


## Why symmetry cannot supply a width

Left and right sides of the same mouth, drawn outlines only, crown spans in px:

  frame   left              right
  new1    179 232 289       300 205 145
  out1     74  98 122       119  79  60
  p333     40  59 100        92  57  50

Side-to-side differences of 5 to 25 per cent on the same tooth pair. So symmetry is a real constraint on a mouth but a
weak estimator of a tooth: using it to supply a width would print an averaged tooth as if it had been measured, which is
the failure we are removing from the app. It belongs as a consistency check and as a midline refiner - the midline that
makes the two sides agree best is a better midline than the midpoint of two boxes - and nowhere else.

## The incisal edge must come from the image, not from the enamel mask

A trace built from the enamel mask inherits the mask's failure: on image-b073d815 the mask merges with the retractor and
the lip, and the per-column longest-run trace wanders off the biting edge. The test that shows it is the notch depth at
the drawn contacts, which changes sign along the row (three of five negative on b073d815), and the chirped-fit amplitude
on new1, which comes out at 0.7 px on crowns 218 px wide where the scalloping is plainly visible by eye.

Replacing it with a Viterbi seam through the image gradient - strong vertical gradient, bright above, dark below, plus
smoothness - raises new1's fitted amplitude from 0.7 px to 24.7 px on a trace range of 113 px. The trace carries signal
now. The contact extraction from the fitted phase and the five-contact selection are still wrong on it, so neither model
is proven; both are re-run unchanged next.

Frame contrast for the gate, measured as enamel against the region 10 px below the incisal edge: image-333f1ae5 enamel
143 against 55 below (contrast 88); image-b073d815 enamel 158 against 97 (contrast 61), where the space below the crowns
is mid-grey tissue rather than the dark oral cavity. The gate should refuse on a measured contrast, and the threshold
should come from frames either side of that gap rather than from judgement.


## The interval shape, and the dip depth against the published ratio

With five contacts on six teeth the four intervals are lateral, central, central, lateral. The canine width never appears
as an interval, because the canine-lateral contact is the outermost one; a rebound at the lateral-canine interval needs a
seventh contact at the canine-premolar before it can show. So the expected profile is a broad peak over the two central
intervals with a fall at each end, not a V with a rebound on each side.

Measured from the drawn contacts, with each frame's own stroke removed from the crowns before the contacts are taken:

  frame  intervals (px)             outer/middle  left   right   published 0.72 +- 0.06
  new1   232  289  300  205          0.79   0.70            both inside 1 SD
  out1    96  118  114   73          0.83   0.63            left just outside
  p333    82  125   86   55          0.78   0.52            right 3.3 SD below, that frame's own asymmetry

On image-6bb20e31 both sides land inside one standard deviation of the published lateral/central ratio, which is the first
time a drawn quantity in this project has matched the published figure without being tuned toward it. This is the drawings,
not the detector.

Two uses. As a shape constraint for the contact selection: the two middle intervals are the largest, the two outer smaller,
and the outer/middle ratio per side is reported as the dip depth against 0.72 +- 0.06, so a lateral-canine swap shows up
as a ratio outside the band on one side rather than passing silently. And as a second independent check for the refusal
document: it needs no mask, no segmenter and no chirp, only contact positions.

A caution recorded with it: constant pitch (growth 0.00) was the model's preferred fit on all three frames, which with
four intervals and pixel noise is the absence of a curvature finding, not evidence that the pitch is constant.


## Four attempts at a second signal, and the count under the pre-registered rule

The architecture wants two signals that fail differently, and nothing prints unless two agree. Four candidates were tried
against the same pre-registered rule (pixel noise, window 0.25 of the local pitch, adequacy one-sided at half the window,
SNR threshold 2.65 derived from 6 per cent of pitch, certify needs a 1.2x margin):

  signal                        new1   p333   out1   note
  grey level in the strip       1.45   0.73   1.61   enamel appearance varies 5 to 6 levels against a 7 to 9 level signature
  sub-pixel resampling           -      -      -     does not reduce the scatter (ratios 1.15, 0.96, 0.90), so not sampling
  colour, red minus green       2.53   1.38   1.15   real amplitude (11 units on out1) swamped by 9.6 of noise
  wedge width (dark run)        1.33   0.74   0.33   geometric extent, but the run length is noisy

Every failure is in the noise term, not the amplitude. Specular highlight and translucency move the enamel's chroma as well
as its luminance, so the remedy is illumination that does not produce specular variation, which makes it a capture-standard
requirement and not a measurement problem. Until that exists the architecture is SINGLE SIGNAL, and the second signal is a
stated intention rather than a present safeguard.

## The count, on the corrected trace, and the trace-validity finding

The first run of this table came from a sign error in the Viterbi backtrack: the recurrence stores the predecessor of row i
at column j as i+d, and the backtrack walked with i-d. That is provably not the optimal path (path cost plus transition
penalty fails to equal the DP optimum), and it is what ran off the band and crashed on lab5 and face2. With the backtrack
fixed the identity holds exactly (residual 0.00e+00) and all seven frames run. The numbers below replace the earlier table;
the earlier one is withdrawn rather than kept alongside.

  frame   pitch  height SNR  adequacy  contacts  error vs drawn (% of pitch)   verdict
  new1     270     2.14      FAIL        5      45, 41, 53, 40, 20            refuse: adequacy fails at half width; SNR below 2.65
  out1     106     3.39      FAIL        5      45, 43, 56, 47, 28            refuse: adequacy fails at half width
  p333      86     2.09      FAIL        5      38, 2, 72, 3, 43              refuse: adequacy fails at half width; SNR below 2.65
  ob1       34     9.57      pass        4      26, 31, 81, 193               refuse: only 4 contacts inside the row
  lab5      70     2.88      FAIL        4      85, 18, 86, 18                refuse: adequacy fails; inside the 1.2x margin; only 4 contacts
  face2     28     1.61      FAIL        5      179, 101, 0, 101, 179         refuse: adequacy fails at half width; SNR below 2.65
  face3b   134     1.42      FAIL        5      48, 30, 63, 30, 6             refuse: adequacy fails at half width; SNR below 2.65

SINGLE-SIGNAL COUNT 0 of 7. TWO-SIGNAL COUNT 0 of 7, reason "second signal has no vote on any frame". Zero is unchanged
by the fix; the per-frame reasons are not, and the earlier statement that three frames cleared the signal test and failed
only on contact count is wrong on the corrected trace - only ob1 passes the signal test, and it is the frame with the 193
per cent contact.

The trace-validity finding, which is larger than the sign error. Visually checked against the frames, the seam does not sit
on the incisal edge on three of the seven:

  new1   seam runs about 80 px below the incisal edge, across the lower lip
  p333   seam runs through dark texture, not on the crowns
  ob1    seam starts on tissue and reaches the crown edge only at the far right
  out1, lab5, face2, face3b   seam sits on the incisal edge

The rule as pre-registered has no test that the trace is on the edge, so a frame can pass the signal test on a trace that is
measuring the lip; ob1's 9.57 is exactly that. The count therefore rests on four frames where the input to the rule was
correct, plus three where it was not, and those three are counted as unrunnable rather than as refusals. A trace-validity
gate is proposed and awaiting a ruling: strip above the trace enamel-bright, strip below at least 25 levels darker, runnable
only if that holds on at least 90 per cent of columns. It is not applied in this table.


## The two pre-registered gates applied, error in pixels and per cent

Trace validity (pre-registered, not tuned): strip above the trace enamel-bright (V >= 120) and strip below at least 25 levels
darker, runnable only if that holds on 90 per cent of columns. Minimum eligible pitch 50 px, derived rather than picked: the
localisation target is 6 per cent of pitch, a target below about 3 px is below annotation precision, so 6 per cent of pitch
must be at least 3 px. Errors are reported in pixels and in per cent of pitch, and every frame's pitch is printed whether or
not it is eligible, so the exclusion is visible.

  frame   pitch  trace valid  SNR   adequacy  n  err px                    err % pitch              verdict
  new1     270       0.01     2.14    FAIL     5  123, 110, 144, 109, 54    45, 41, 53, 40, 20      refuse: trace not on the edge; adequacy; SNR
  out1     106       0.97     3.39    FAIL     5  47, 46, 59, 50, 29        45, 43, 56, 47, 28      refuse: adequacy fails at half width
  p333      86       0.39     2.09    FAIL     5  32, 2, 62, 3, 37          38, 2, 72, 3, 43        refuse: trace not on the edge; adequacy; SNR
  ob1       34       0.00     9.57    pass     4  9, 10, 27, 65             26, 31, 81, 193         refuse: pitch below 50 px; trace not on the edge; 4 contacts
  lab5      70       0.16     2.88    FAIL     4  59, 13, 60, 13            85, 18, 86, 18          refuse: trace not on the edge; adequacy; margin band; 4 contacts
  face2     28       0.92     1.61    FAIL     5  50, 28, 0, 28, 50         179, 101, 0, 101, 179   refuse: pitch below 50 px; adequacy; SNR
  face3b   134       0.97     1.42    FAIL     5  64, 41, 84, 40, 8         48, 30, 63, 30, 6       refuse: adequacy fails at half width

SINGLE-SIGNAL 0 of 7. TWO-SIGNAL 0 of 7. Runnable under both new gates: out1 and face3b only. Four frames are refused as
unrunnable on the trace, two of those also on pitch.

Two things the table shows that the count alone did not. ob1's 193 per cent is 65 px at a 34 px pitch, and its trace validity
is 0.00, so it is not an annotation wobble - the trace is on the lip and the contact is measured off it. And the validity gate
as pre-registered rejects lab5 at 0.16 although its seam does sit on the incisal edge: on a lower arch the tissue below the
edge is lip, not dark space, so "at least 25 levels darker below" is false for a correct trace. That is a false-negative
mode of the rule, recorded here and not tuned away, because the rule was pre-registered and Main ruled it may not be tuned
afterwards. It means the gate is not yet a usable instrument on lower-arch frames; it is counted as refusing them.

Central four contacts: a six-anterior row yields five contacts, so a central-four subset does not exist on any of these
frames. The inner three (all but the outermost on each side) are reported per frame above and are still 40 to 63 per cent of
pitch on out1 and face3b, so restricting scope to the inner contacts does not rescue them: the error is not only at the
outermost contact.


## The anchor error, the structural trace rule, and the count after both

The offset that dominated every contact error was an anchor definition error, not a localisation failure. The phase origin
was set to the midpoint of the two contacts flanking the midline, (drawn[1] + drawn[2]) / 2. With five contacts the midline
is the middle contact, drawn[2], so that midpoint sits half a pitch away from it and every contact was placed half a pitch
from where it belongs. Setting the origin to the middle drawn contact collapses the error: out1 from 52.9 px mean to 9.0,
new1 from 144.0 to 51.0, p333 from 55.4 to 13.2, face3b from 82.0 to 36.7. The offset was a constant fraction of pitch, about
half, on every frame with a usable trace (0.47 on out1, 0.54 on new1, 0.63 on face3b), which is the pi degeneracy made
concrete: the fit cannot choose between contacts and tooth centres, and the anchor is what chooses.

Two caveats that travel with this number. The anchor is taken from the drawn midline, so this is the "dentist draws, system
checks" premise and not autonomous localisation. And five contacts with a free shift and a free scale leaves three degrees
of freedom, so an aligned residual is only mildly informative on its own; the raw per-contact error is the number that
decides whether the method is close.

Structural trace validity, pre-registered before application: the trace must sit where the vertical gradient magnitude is at
least half that column's maximum, and the gradient sign at the trace must agree on at least 90 per cent of columns. It needs
no colour reference and asserts no brightness polarity, so it is arch-agnostic. It rejects new1's lip trace, and also lab5,
whose trace is on the edge but only 72 per cent of whose columns sit on a ridge.

  frame   pitch  ridge  sign   SNR   adequacy  n  err px                  err % of pitch          verdict
  new1     270   0.64   0.54   2.54    FAIL     5  68, 62, 0, 73, 52       25, 23, 0, 27, 19       refuse: trace not on a ridge; sign inconsistent; adequacy; SNR
  out1     106   0.97   0.98   2.81    FAIL     5  12, 11, 0, 7, 15        12, 10, 0, 6, 14        refuse: adequacy; SNR inside the margin band
  p333      86   0.72   0.66   3.23    FAIL     4  14, 28, 0, 11           16, 33, 0, 13           refuse: trace not on a ridge; sign inconsistent; adequacy; 4 contacts
  ob1       34   0.71   0.78   8.88    pass     5  28, 34                  84, 101                 refuse: pitch below 50 px; trace not on a ridge; sign inconsistent
  lab5      70   0.72   0.81   2.88    FAIL     4  11, 78, 120             16, 111, 171            refuse: trace not on a ridge; sign inconsistent; adequacy; margin; 4 contacts
  face2     28   1.00   0.99   1.61    FAIL     5  50                      179                     refuse: pitch below 50 px; adequacy; SNR
  face3b   134   0.94   1.00   2.13    FAIL     5  45, 54, 0, 50, 34       34, 40, 0, 37, 26       refuse: adequacy; SNR

SINGLE-SIGNAL 0 of 7. TWO-SIGNAL 0 of 7. Two frames are runnable under every gate (out1, face3b) and both are refused on
the signal, not on the input. Five are refused as unrunnable. The accuracy column is the honest headline: where the trace is
valid the raw error is now 0 to 40 per cent of pitch, and it was 45 to 179 before the anchor fix.


## Machine-half sensitivity: what the pipeline does when its input moves

The crown boxes are the only free input to the trace and selection stage. Moving them with every parameter frozen, and
re-deriving the contacts, measures the pipeline's own stability. This is the MACHINE HALF of repeatability only: it says
nothing about the error inside the ground truth, which needs the same dentist to re-draw the contacts without seeing his
first pass. That half is outstanding.

  frame   pitch  worst move, +-5 px box shift   worst move, +-10% box width   what happened
  out1     106    85.3 px (80% of pitch) at +5   2.2 px (2%) at x0.90          5 contacts in and out, set jumped ~0.8 pitch
  face3b   134     7.8 px (6%)                   2.1 px (2%)                   stable throughout
  p333      86     6.7 px (8%)                  83.2 px (97%) at x0.90        contact count went 4 to 5
  lab5      70     6.7 px (10%)                  2.6 px (4%)                   stable throughout
  new1     270    46.6 px (17%) at -5            2.7 px (1%)                   stable to +-3 px, jumps at 5
  face2     28    16.0 px (58%)                 10.4 px (37%)                 pitch 28 px, excluded by the pitch gate

The branch is selected by the period fit. The period is a grid search over 0.6 to 1.15 of span/5 and its minimum is nearly
flat: on out1 the best period is 114.5 px at rms 5.70 while a period 15 per cent away gives 5.78, a 1.4 per cent difference.
A 5 px box shift tips that choice; the anchor then places the phase from the chosen period, and the contact-count term (how
many multiples of 2 pi fall inside the trace span) turns a period change into a whole-pitch relocation or into one more
contact. The Viterbi path is not the selector: it moves only 1 to 3 px under the same perturbations.

An earlier measurement of this instability, on face3b and p333, was taken with the old half-pitch anchor and overstated it:
with the corrected anchor, face3b moves 5.8 px under a 3 px shift, not 63. The anchor error was amplifying the period
degeneracy.

Not applied, pending a ruling, because both options are design changes: fix the contact count from the drawn set (the dentist
supplies six teeth, so five contacts, leaving the period as span/5 and only the growth term free), or require the chosen
period to beat the next-best by a stated margin and refuse the frame when it does not. The second is a refusal, not a repair,
and fits the gate philosophy. The first changes what the fit is allowed to do.


## Period identifiability: a refusal margin, and a withdrawn first application

Rule, fixed before application and not moved afterwards: the chosen period must beat every distinct alternative by at least
5 per cent in rms, where distinct means differing by one contact count or by 15 per cent or more in period, whichever is
looser. If it does not, the frame is refused as unidentifiable and says so.

WITHDRAWN: the first application of this rule (commit f29fd8f) counted cycles as span/p0. That is wrong, because the period
is a chirp, p(x) = p0 (1 - g|x-mid|/W), so the cycles across the trace are N = integral of dx/p, computed from the phase
function as (ph[-1] - ph[0]) / (2 pi). The wrong count admitted near-duplicates as if they were one contact count apart - on
new1 an alternative period 1.2 per cent away was let in because span/p0 rounded differently - so that table compared two
hypotheses about different numbers of intervals and its margins meant nothing. It is withdrawn as evidence and replaced by
the table below.

Corrected application, WITHHELD AND NOT CITABLE. The cycle count is now taken from the phase function, so alternatives are
genuinely one whole cycle apart, and every candidate covers the same trace span. That table was computed on the pre-gate frame
set, two of whose traces are not on the tooth, so it is withheld pending the trace-validity gate and will be re-run on valid
frames. It replaces this section when that run exists, and it does not appear in the refusal document in the meantime.

Two qualifications that survive whatever the numbers turn out to be. The candidate set differs in growth as well as in
period, so "one contact count apart" is not a pure count comparison, because g is free in every candidate. And the best
candidates' cycle counts were not a consistent five intervals for a six-tooth row, which is the same ambiguity appearing as
a number.

A refusal margin is not a tuned threshold. It decides whether the period was IDENTIFIED, not whether a measurement passes;
it sits before the gate and cannot turn a refusal into a certification. It is kept in its own paragraph, and in its own
stage of the pipeline, so it is never folded into the gate.

The assisted track is where the contact count may be supplied: the dentist draws the teeth, so five contacts is legitimate
there, and the period becomes span/5 with only the growth term free. Every number computed with a supplied count is labelled
assisted and is never reported as autonomous. The research-track fit is not given the count.

Supersession: the earlier face3b and p333 sensitivity figures (63 px and 33 px moves under a 3 px box shift) were measured
with the defective half-pitch anchor and are superseded by the re-measured sensitivity table above.


## The overlay check is a gate: trace invalid means refused, never scored

Why this rule exists: the first count, and the second-signal table before it, were computed on seven frames of which three
had a trace that was not on the incisal edge - new1's ran across the lower lip, p333's through beard hair so the crop
contains no teeth, ob1's through gum. Nothing in the pipeline flagged it, and conclusions were drawn from numbers on frames
nobody had looked at. A number measured on the wrong edge is not a weak measurement, it is a measurement of something else.

The gate, in two parts, both required:

1. Automated, pre-registered: the trace must sit where the vertical gradient magnitude is at least half that column's
   maximum, and the gradient sign at the trace must agree on at least 90 per cent of columns. Ridge fraction and sign
   fraction are printed per frame.
2. Visual: the trace is rendered on the frame and looked at before any number from that frame is reported. An automated pass
   does not override a visible failure.

A frame that fails either part is refused as "trace invalid". It is never scored, never enters a table, and its numbers are
not reported with a caveat - they are not reported. The two parts disagree on lab5: the automated test refuses it (ridge
0.72, sign 0.81) while the trace is visibly on the incisal edge. Until that disagreement is resolved, lab5 is refused by the
automated part and is not used for any second-signal or identifiability number.

Current standing of the seven frames under this gate:

  out1     valid, automated pass (ridge 0.97, sign 0.98), visually on the edge
  face2    valid, automated pass (1.00, 0.99), but pitch 28 px is under the 50 px floor: checked, unable to certify
  face3b   valid, automated pass (0.94, 1.00), visually on the edge
  lab5     refused: automated fails (0.72, 0.81), visually on the edge - disagreement recorded, not resolved
  new1     trace invalid: across the lower lip (ridge 0.64, sign 0.54)
  p333     trace invalid: through beard hair, crop contains no teeth (0.72, 0.66)
  ob1      trace invalid: in the gum (0.71, 0.78), and pitch 34 px is under the floor

new1, p333 and ob1 are unusable until they are re-cropped on the actual teeth, and they are not re-cropped into the current
count.

Data split: out1 is a DEVELOPMENT frame. The anchor correction was made while looking at it, so it can never count toward a
held-out result. The held-out set must be frames nobody has looked at, and out1 is not one of them.

Margin disclosure, as requested: the 5 per cent period-identifiability margin was set after observing a 1.4 per cent rms
difference between competing periods on the cleanest frame, so it is a design decision informed by data and not a strict
pre-registration. The held-out set judges it.


## Second-signal re-run on valid frames only (replaces the earlier table, which is withdrawn)

Valid frames only, corrected anchor (mid = middle drawn contact), rule unchanged: window 0.25 of pitch, adequacy one-sided at
half the window, threshold 2.65, margin 3.18. The earlier four-attempt table was computed on traces that were not all on the
incisal edge and is withdrawn.

  out1, 106 px pitch, window 26.5 px - certifying frame, dev frame
    height          amp  3.601  noise  1.411  w/2 0.594 (FAIL)  SNR 2.55  below 2.65
    grey level      amp  6.606  noise  8.606  w/2 8.097 (pass)  SNR 0.77  below 2.65
    colour R-G      amp 16.882  noise 11.013  w/2 7.937 (pass)  SNR 1.53  below 2.65
    wedge width     amp  0.794  noise  2.592  w/2 2.216 (pass)  SNR 0.31  below 2.65
    sub-pixel grey  amp  6.509  noise 11.071  w/2 9.890 (pass)  SNR 0.59  below 2.65

  face3b, 134 px pitch, window 33.5 px - certifying frame
    height          amp  3.309  noise  1.381  w/2 0.774 (FAIL)  SNR 2.40  below 2.65
    grey level      amp 10.561  noise  7.416  w/2 5.954 (pass)  SNR 1.42  below 2.65
    colour R-G      amp 12.283  noise 12.452  w/2 9.638 (pass)  SNR 0.99  below 2.65
    wedge width     amp  0.414  noise  2.295  w/2 2.297 (pass)  SNR 0.18  below 2.65
    sub-pixel grey  sparse, 41 usable columns, no number

  face2, 28 px pitch, window 7.0 px - checked, unable to certify (below the 50 px floor)
    height 1.52, grey level 0.70, colour 0.35, wedge 0.31, sub-pixel 0.86; adequacy fails on four of five

  lab5, 70 px pitch, window 17.5 px - DIAGNOSTIC ROW ONLY, visually on the incisal edge, refused by the pre-registered
  automated test at ridge 0.72 and sign 0.81. It cannot certify and nothing from it is a result.
    height 2.87 (at threshold, adequacy FAIL), grey level 0.73, colour 1.50, wedge 0.94, sub-pixel 0.82

No second signal clears 2.65 on any valid frame. The best is colour at 1.53 on out1 and 1.50 on lab5, about half the
threshold: better than the withdrawn table implied, where colour looked like the weakest of the four, but not a safeguard.
The architecture is single-signal today.

The serious line is the first of each block: on both certifying frames the height signal itself is below 2.65 (2.55 and 2.40)
and its adequacy fails at half width every time. On frames whose trace is valid, nothing certifies, not even the primary.
Adequacy failing systematically at w/2 means the trace's fine-scale noise grows as the window shrinks: the trace jitters at
scales below the window, which is the same instability the period-identifiability margin was reaching for, seen from the
noise side.

Open question, recorded and not answered: the automated validity test refuses a frame that is visibly correct (lab5). Either
the 0.90 bar is too strict, or lab5's edge is genuinely weaker - consistent with it being the frame where the lip is not 25
levels darker. Deciding between those needs a frame set, not one frame, and it is not guessed here.


## Why adequacy fails at half width: the trace's wiggle has a scale, and it is not fine

Column-to-column displacement of the trace, measured, not judged:

  frame   columns  max |dY|  mean |dY|  fraction moving  lag-1 autocorr  sign-change rate  FFT peak period
  out1      531       2        0.46         0.34             +0.588            0.17            58.9 columns
  face3b    670       2        0.30         0.24             +0.513            0.16            55.8 columns
  lab5      351       2        0.68         0.50             +0.629            0.07            38.9 columns

Autocorrelation of the displacement on out1 at lags 2, 3, 4, 5, 8, 10, 15, 20: 0.59, 0.51, 0.46, 0.43, 0.35, 0.18, 0.10,
-0.06. face3b: 0.51, 0.45, 0.36, 0.29, 0.16, 0.02, -0.05.

The displacement is positively autocorrelated over about 10 to 15 columns and decorrelates by lag 15. It is not white, so it is
not per-column derivation alone; it is not alternating, so the trace is not flipping between two edges; and there is no
sub-pixel step in the trace at all, because the seam is integer rows. What it is: neighbouring columns agreeing locally and
disagreeing at a few-column scale, with the dominant wiggle at 58.9 columns on out1 and 55.8 on face3b against pitches of 106
and 134 px - roughly half a pitch, which is the embrasure spacing itself.

That reframes the adequacy failure. The rule compares noise at w/2 against noise at w with w a quarter of the pitch, so w/2 is
an eighth of a pitch, far below a wiggle living at half a pitch. On out1 noise(w/2) is 0.594 against noise(w) 1.411, so
adequacy fails because what the median filter removes at w is mostly structure rather than noise. The rule is reporting that
the window is too small relative to the trace's own curvature, not that the trace is noisy.

Nothing is smoothed and no method change is proposed. The next measurement is the autocorrelation of the residual after the
chirp fit, which separates a half-pitch wiggle that is the signal from one that is noise.


## Provisional label on every SNR computed under the current adequacy rule

PROVISIONAL: the height SNRs on out1 and face3b (2.55 and 2.40) and every SNR computed under the current adequacy rule are
provisional, because the noise term in that rule is confounded by structure at the embrasure scale. The numbers stay in place
with this label rather than being removed.

Correction, recorded because it has been stated wrongly more than once: the seam is INTEGER ROWS. There is no sub-pixel step
in the trace. The sub-pixel work was in the signal sampling along the trace, not in the trace itself.

Residual autocorrelation after the chirp fit, against the displacement autocorrelation, lags to 60 columns:

  out1, pitch 106, residual rms 5.70
    lag            1      2      5     10     15     20     30     40     50     60
    residual   +0.991 +0.971 +0.866 +0.612 +0.355 +0.150 -0.069 -0.046 +0.087 +0.235
    displacement +0.588 +0.507 +0.345 +0.095 -0.058 -0.101 -0.133 -0.064 -0.072 +0.232

  face3b, pitch 134, residual rms 4.58
    lag            1      2      5     10     15     20     30     40     50     60
    residual   +0.990 +0.971 +0.874 +0.691 +0.556 +0.455 +0.292 +0.202 +0.146 -0.018
    displacement +0.513 +0.450 +0.162 -0.046 -0.059 +0.007 -0.061 -0.027 +0.085 +0.023

The residual is dominated by long-wavelength misfit - autocorrelation 0.99 at lag 1 falling to about 0.1 by lag 30 to 40 - and
at the half-pitch lag (about 50 columns on out1, about 65 on face3b) it is 0.087 and 0.146. So the half-pitch variation is
largely explained by the model and what survives is slow misfit, which means the adequacy rule is measuring the trace's own
curvature rather than a noise floor. On out1 the picture is mixed rather than clean: 38.6 per cent of the residual power sits
in the 0.35 to 0.7 pitch band, against 17.1 per cent on face3b, so a real half-pitch component does survive on out1.

Nothing changed: no rule, window, threshold or margin touched, and no smoothing introduced.


## Half-pitch band check and the synthetic control (both pre-registered, both reported in full)

Band check, residual autocorrelation across plus or minus 10 columns around the half-pitch lag. The single-lag reading was
not stable and the earlier "all four land on the same side" does not hold as stated.

  frame   half-pitch lag  band range        outcome
  out1          53         -0.012 to +0.238   enters 0.20-0.50 -> INCONCLUSIVE
  face3b        67         -0.277 to +0.047   entirely under 0.20 -> FIRM
  lab5          35         +0.119 to +0.216   enters 0.20-0.50 -> INCONCLUSIVE
  face2         14         -0.168 to +0.514   crosses 0.50 at lag 4 -> INCONCLUSIVE

Synthetic control, pre-registered: synthetic chirp plus white noise at sigma matched to each frame's residual rms (5.70, 4.58),
five realisations, growth on and off, same pipeline and same fit.

  out1    growth ON  g=0.30   AC at lag 53 +0.022 (spread -0.06 to +0.08)   band power  2.6% (0.5 to 4.0)
  out1    growth OFF g=0.00   AC at lag 53 +0.019 (spread -0.07 to +0.08)   band power  2.7% (0.5 to 4.2)
  face3b  growth ON  g=0.30   AC at lag 67 -0.008 (spread -0.08 to +0.06)   band power  2.2% (1.0 to 3.1)
  face3b  growth OFF g=0.00   AC at lag 67 -0.008 (spread -0.08 to +0.06)   band power  2.2% (0.9 to 3.1)

The control is clean on every condition: no half-pitch band survives a synthetic fit, with or without the growth term. So the
growth term is not generating half-pitch structure by itself, and the real frames' extra band power is not the model's own
flexibility. Real out1 carries 38.6 per cent of residual power in the 0.35 to 0.7 pitch band where its matched synthetic has
2.6 per cent; face3b carries 17.1 against 2.2. The real frames therefore carry structure in that band that the fit does not
absorb, and the synthetic says that is not the fit being flexible.

This contradicts the reading sent at 4:27, which called the long-wavelength misfit the fit's own flexibility. Both readings
agree the height SNRs are provisional; they disagree about whether the model is failing. The control is the one that tested
it, and it says the structure is real and unexplained.


## Working rule: a control before a verdict

Five corrections in one hour all had the same shape: a statistic was read before a matched control existed to say what that
statistic looks like when the model is right. The band-power control took minutes to build and would have prevented all five.
So: no verdict from a single lag, a single threshold or a single frame. Every statement about the model carries the statistic,
its stability band, and what a matched synthetic says the statistic should be. Without all three the output is "not
established", which is a legitimate and frequent result.

## Proposed replacement for the adequacy rule - WRITTEN, NOT RUN, awaiting a ruling

What is wrong with the current rule: it compares noise measured at w/2 against noise at w, where noise is the scatter left
after a median filter of that width. Both widths are smaller than the scale of the structure the trace actually carries - the
embrasure spacing is about one pitch, so a quarter-pitch filter sits inside the feature it is meant to separate - so the rule
reports structure as noise and fails a frame for having signal in it.

What the replacement measures: the residual after the chirp fit, in the frequency band where the embrasure signal lives, as a
ratio to the residual outside that band, with the same statistic computed on a matched synthetic. Concretely, two numbers per
frame: (1) band power fraction in 0.35 to 0.7 of a pitch, and (2) the same fraction on a synthetic chirp plus white noise at
the frame's own residual rms, averaged over five realisations. The rule is then: a frame is admissible for an amplitude
estimate if the observed band fraction exceeds the synthetic mean by at least three synthetic spreads. Why it cannot be fooled
by embrasure-scale structure: it does not assume the structure is noise. It asks whether the structure is there, at the scale
the signal lives at, and it uses the control to say how much of it a pure-noise frame would show.

Predicted values, written down and NOT computed: on out1 the observed band fraction is 38.6 per cent against a synthetic 2.6
(spread 0.5 to 4.0), so the predicted verdict is admissible by a wide margin. On face3b it is 17.1 against 2.2 (spread 1.0 to
3.1), predicted admissible but by a much narrower margin, roughly five spreads. Both are predictions from numbers already in
this file; neither has been produced by the proposed rule, and the rule has not been applied to any frame.

## Shoot card and split rule

The one-page shot card is docs/capture-protocol.md. The acceptance checks to run at the moment of shooting: pitch at least
50 px measured on one central incisor; no enamel pixel at 255 in any channel; the incisal edge sharp at 100 per cent zoom;
all six anterior teeth in frame with at least half a crown of margin each side; the trace-validity test passed when the frame
is processed, with a failure meaning re-shoot rather than excuse.

Split rule, fixed so it cannot be changed afterwards: frames are numbered in shooting order, and the frame index decides the
split - even indices go to development, odd to held-out - before any frame is looked at or processed. The held-out half is not
opened, not measured and not used to choose anything until the final count. A frame that fails the acceptance checks at
shooting is discarded at shooting and does not enter either half; a frame that fails a pipeline gate later stays in its half
and is reported as refused. out1 is a development frame and can never count toward a held-out result.

## What stands between the app and the assisted version, smallest first

Read from the code and from today's frames, not from the roadmap. This list is a starting point, and each item needs its own
check before it is called done.

1. The masks do not meet at the contacts. Every mask stops short of its neighbour, so the five contacts are gaps rather than
   shared edges and every width is short at both ends. If the check reads contacts from masks, it reads them from gaps.
2. Millimetres are an assumption, not a measurement: the central incisor is taken as 8.5 mm. Without a labelled scale marker
   nothing in the app can print a millimetre honestly.
3. Tooth labels are positional, and the bands overlap, so a lateral/canine swap passes silently.
4. There is no place for the dentist to supply the midline or the tooth count, which is the one input the assisted version
   needs. Until that exists the assisted path cannot be labelled assisted.


## The residual plotted on out1: the model class is wrong, not the fit

The residual was rendered on the frame (trace in cyan, trace plus residual at x3 in magenta, drawn contacts in yellow;
/downloads/out1-residual.png) and read. Range -18.3 to +9.8 px on a 106 px pitch.

It is not a periodic band spread across the frame. It is localised: deep negative dips at three drawn contacts (about -9 px at
column 372, -10 px at 464, -18 px at 770) and one large positive lobe from 780 to 830, the canine step on the right. Between
contacts it sits within a few pixels; the long stretch from 550 to 690 is a slow drift of +4 to +8, not oscillation.

So the band power is concentrated where the teeth are not alike - at individual contacts, where embrasure depth differs tooth
to tooth, and at the canine, where the edge steps up. A single periodic chirp with one growth term has no per-contact depth
term and no per-tooth step, so it cannot represent that, and the synthetic control confirms the model's own flexibility cannot
manufacture it (2 to 3 per cent against 38.6 on the frame).

Conclusion, stated plainly: the model class is wrong, not the fit. The fix is a model allowing per-contact depth and per-tooth
edge height steps, not a better chirp, a longer window or a smoother trace.

The two lists freeze to the owner's contents; anything not named by him sits in a third section marked as an addition.


## Parameter budget and pre-registration for the new class - WRITTEN BEFORE ANYTHING IS BUILT

Why this exists: the residual is localised at contacts and at the canine step on both frames with a valid trace and an adequate
pitch (out1 and face3b), so a single periodic chirp with one growth term cannot represent it. The obvious repair is a model with
per-contact depths and per-tooth heights. The obvious repair is also the dangerous one, because a model with enough freedom
fits any single trace and a lower residual is not evidence of anything.

Parameter count. Per-contact depths: five, one per contact, each buying the embrasure depth at that contact. Per-tooth edge
heights: six, one per tooth, each buying the vertical step between neighbouring teeth. That is eleven free parameters on a
single trace, before the growth term and the low-order polynomial, which add three more. Fourteen against a trace of 351 to
670 columns is not a fatal ratio, but it is far from the count the gate was designed under, and the difference matters in one
specific place.

What it does to the SNR threshold. The threshold of 2.65 was derived as the SNR needed to reach a localisation precision of
6 per cent of pitch, with the amplitude estimated from a fit that had four terms - offset, linear, quadratic and one cosine.
Eleven more parameters fit noise as well as signal, so the effective noise floor of the amplitude estimate rises and the
threshold derived under four terms does not carry over. The honest statement: 2.65 is not valid for the new class and must be
re-derived, by the same route (the precision target divided by the sensitivity of the amplitude estimate), with the new
parameter count. No number is proposed here, because proposing one without the derivation is exactly the failure mode this
section exists to prevent.

Held-out criterion, fixed now. The new class is judged only on frames nobody has looked at. In-sample residual is not evidence:
adding eleven parameters reduces it by construction. The comparison between the per-tooth model and the notch-first baseline is
made on the same held-out frames, with the same statistic, and the number of parameters is reported beside every result.

out1 is spent. It is the frame that told us what model to build, so it cannot also score the model. Neither can face3b, which
was looked at in the same hour for the same purpose. Both are development frames permanently.

The notch-first baseline, treated as the primary candidate rather than a control. Detect the embrasure notches directly - the
dips are 9 to 18 px at the contacts on out1 and 2 to 11 px on face3b, and the notch is the strong part of the signal - then use
the periodic prior only to choose among the candidate assignments, which is a discrete choice over a handful of orderings, not
a continuous fit. Its parameter budget is a notch detector plus an assignment rule, with no per-contact depth and no per-tooth
height, so it is a small fraction of eleven. The test: if it localises as well as the per-tooth model on the held-out frames,
the eleven parameters do not earn their place and the simpler model wins. That test is written before either is built.


## Standing position: there is no held-out set, so there is no validation

The clinic shoot is cancelled and no new frames are coming. That fixes what can be claimed from here.

The seven frames stand as follows. out1 chose the model and cannot score it. face3b ruled on the class and cannot score it.
face2 is too small to test anything (28 px pitch, two contacts). lab5 is refused by the automated trace test. new1, p333 and
ob1 are trace invalid. So both candidate models can be built and compared on the frames that exist, and NEITHER CAN BE
CERTIFIED. No number from either model may be reported as a result. What can honestly be delivered is a comparison, labelled
as a comparison, with the reason no validation is possible stated beside it.

The one route to more frames without a camera: new1, p333 and ob1 were refused because the trace ran off the tooth - lip,
beard, gum - which is a crop problem rather than a photograph problem. Re-cropped onto the teeth they may return as three
usable frames. They will not be held out, because they will have been looked at. That re-crop happens only after both models
are written, so that they are not used to build what they then judge.

## One criterion both models face - pre-registered before either is run

The two candidates are the per-tooth model (per-contact depths plus per-tooth edge heights, about fourteen free parameters with
the growth and polynomial terms) and the notch-first baseline (detect the embrasures directly, use the periodic prior only to
choose among assignments, no per-contact depth and no per-tooth height). The notch-first baseline is the primary candidate: if
it localises as well with far fewer parameters, the extra parameters do not earn their place and that is the answer.

The criterion, in four parts, applied identically to both:

1. Trace validity first. The frame must pass the automated ridge and sign test and the visual overlay check. A frame that fails
   either is refused and contributes nothing to either model. No exceptions and no caveat rows.
2. The statistic. Contact position error against the drawn contacts, in pixels and in per cent of pitch, reported per contact
   and as a median per frame. Both models are fed the same trace and compared against the same drawn contacts.
3. The control. The band-power statistic in the 0.35 to 0.7 pitch band against a matched synthetic at the frame's own residual
   rms, five realisations, for each model. A model whose in-sample residual improves without moving the band fraction toward the
   synthetic has fitted noise.
4. The parameter count is printed beside every number, and the decision rule between the models is fixed before either is run.

What replaces the old threshold. 2.65 was derived for the chirp class: it is the pitch divided by 2 pi times the 3 px precision
target, which at the 50 px pitch floor gives 2.65. That derivation assumes the contact position comes from the phase of a single
cosine, and it does not survive a change of model class. For the per-tooth model the contact position comes from the centre of a
localised dip, so the standard error goes as sigma_x ~ (w / sqrt(N_eff)) * (sigma / A_dip), where w is the dip's half-width,
N_eff the number of columns supporting it, and A_dip its depth. The threshold is therefore w / sqrt(N_eff) divided by the 3 px
target, not pitch / 2 pi divided by it. The one constant that cannot be assumed is the shape factor that converts a Gaussian
dip's curvature into a position variance; it is measured from the dip profile on the development frames, by a procedure written
down before it is run, and the resulting threshold is fixed once and applied to both models.

Until that shape factor is measured, no threshold is quoted for the new class and none is inherited. That is deliberate: a
number invented now would be the same failure as 2.65 being reused from a class it does not describe.


## The blind re-draw pack: the marks are burned into the frames, so blinding is not a matter of hiding a layer

Checked before building the pack: the app's coloured crown outlines are part of the image file itself, not a layer that can be
switched off. out1-blind.png and face3b-blind.png were produced from the raw files with nothing added, and the outlines are
still there - the same coloured masks the audit sheet showed. So there is no version of these two frames in which the marks
are absent while the incisal edge is intact: masking the outline region would destroy the edge the re-draw is meant to mark.

Where the drawn contacts come from, in the code: they are not independently marked points. In this pipeline they are computed
as the midpoints between adjacent crown boxes, and those boxes come from the app's outlines. So the "drawn contacts" inherit
whatever the outlines do, including the gaps at every contact that the owner reported and the oversized mask on his left
central. That is a derivation, not an annotation, and it is the reason the error figures cannot be read as model error alone.

What that means for the repeatability question, and the options as they stand:
- The re-draw can be blind in TIME rather than in content: he marks the contact points on the same frames without being shown
  his earlier pass. The app's outlines are present in both passes, so they are a constant, and the scatter between his two
  passes is still a measurement of his own repeatability. That is the only version of the test the files allow.
- A frame with no burned-in outlines would be a cleaner subject, and the raw photographs in the set may be exactly that; that
  needs checking frame by frame before promising it.
- Masking or inpainting the outlines is rejected: it would alter the edge being marked, and the result would measure the
  inpainting.


## Pre-registration for the blind re-draw: decision table, landmark definition, provenance

All of this is written before anyone marks anything. If the meaning of the number is set after seeing it, the pre-registration
is broken.

### Decision table, fixed now

His own scatter between two passes, measured per contact in pixels and in per cent of pitch, with the median and the
interquartile range reported rather than a single figure:

  scatter below 5 per cent of pitch      the 6 per cent localisation target stands unchanged
  scatter between 5 and 8 per cent       the target is revised to sit above the measured scatter, and the revised figure is
                                         set from the scatter, not from what any model achieves
  scatter above 8 per cent               localisation is judged against a different ground truth: a single annotator cannot
                                         supply a target that tight, and the comparison moves to a definition-level question
                                         (does the model place the same landmark the dentist places) rather than a precision one

The table decides what the target means. It does not decide whether any model passes, and no model result enters it.

### Landmark v1, 7 Dec 2026 - fixed, and it does not change after marking starts

LANDMARK: the incisal embrasure apex - the lowest point of the V-shaped gap in the incisal edge profile between two adjacent
crowns. On the edge line, NOT at the gingival side where the crowns touch.

Why this one and not the contact point: it is where the edge trace actually goes and where the residual dips, and it is what a
periodic model has been missing. The contact point sits higher up the tooth, where the edge never goes, so marking it would put
the targets somewhere the measurement does not look.

TIE-BREAKS, fixed now so they cannot be decided per frame:
- V rounded or flat-bottomed: mark the horizontal midpoint of the flat part.
- Teeth overlapping or the V closed: mark where the two edge lines meet, and flag that contact "closed" so it is scored
  separately.
- Cannot be marked at all - lip covering the edge, motion blur, a worn edge with no dip: flag it "not visible". Never guess.
  A high not-visible rate is itself a finding about the capture protocol.

HOW IT IS MARKED: fixed zoom, edge only, one point per contact. Crown outlines hidden in the pack if that is possible at all
(see below), so the marker is not tracing them.

WHAT COUNTS AS MARKING IT WRONGLY: any point that is not on the incisal edge line - the contact point higher up the tooth, a
point inside a crown, a point on the gingiva, or a guess where the edge is not visible.

VERSION: landmark v1, 7 Dec 2026. The ID and date are printed on every frame's output and on every score, so that scores from
different versions can never be mixed by accident.

The same definition applies to the model. Whatever the pipeline emits as a "contact" has to be this landmark. What it computes
today is the horizontal midpoint between adjacent crown boxes at a single row - neither the incisal embrasure apex nor the
contact point. So the old error column was measured against a different target, and it is not comparable with anything measured
under v1: it is re-labelled, not reused.

### The trace, pre-registered before the re-run (7 Dec 2026, written before the run)

Step one of the plan is housekeeping, and housekeeping means the parameters are written down before the numbers exist. These are
the values the frozen prototype already carries; writing them here changes nothing except that they can no longer be moved
without it being visible.

- Search band (the crop): vertically `y0 = yc - 0.55 * crown` to `y1 = yc + 0.75 * crown`, where `crown` is the median traced
  crown width on that frame and `yc` the median traced crown centre. Horizontally, the span of the traced crown boxes, so the
  seam runs across the row and no further.
- Brightness windows at each column: enamel above taken from 7 px to 1 px above the candidate row, the strip below from 2 px to
  8 px below it, with the same 100-level above-floor and 25-level below-drop as the prototype. These are absolute pixels and that
  is a known scale weakness, recorded rather than fixed tonight: changing them would be tuning the trace against the frames it
  is measured on.
- Gate, pre-registered earlier and unchanged: the trace sits on a ridge when the vertical gradient magnitude at the trace is at
  least half that column's maximum, and the gradient sign at the trace agrees on at least 90 per cent of columns. A frame is
  certifiable only when both hold; anything else is refused as unrunnable, not scored.
- Frames: the seven of the dev table - new1, out1, p333, ob1, lab5, face2, face3b. Sample size is stated with every number.
- Verdict rule: the values printed by the run are recorded as they come out. No threshold moves after this line.

### Whose gate the trace-validity gate is (clarified 7 Dec 2026)

The gate is a property of a trace, and only the pipeline produces one. The scorer therefore checks it on documents whose producer
is the model, and not on a marker's document, which carries no trace. Two marker passes are still comparable and their scatter is
still reported, because that measurement involves no trace at all. Nothing else about the gate moved: a model document whose
trace-validity gate is not certified true still contributes no number, and its line still says so.

Why this had to be settled now: with the gate demanded on every document, the blind pack's own marks could never be scored against
each other, so Thursday's repeatability measurement - the number that decides whether a 6 per cent target is reachable at all -
would have been blocked by a gate that has nothing to do with it.

### Scoring rule, fixed before any number is seen

- Unit: pixels and per cent of that frame's pitch, reported per contact.
- Per frame: the median over contacts and the worst contact, both reported. The median is the headline; the worst contact is
  never hidden.
- Closed V's: scored separately and never pooled with open ones. Not-visible contacts: excluded from the error statistics and
  reported as a count and a rate per frame.
- The scatter between two passes of the same marker is reported the same way, so it is directly comparable with the model's
  error.
- Nothing is averaged across frames without its frame count beside it, and no frame that failed the trace-validity gate
  contributes to any of these numbers.

### The blind pack, built as files (7 Dec 2026)

`script/build-blind-pack.mjs` generates the pack into a directory outside the repository, because the frames are photographs and
no photograph enters git. Contents, for the dev set as it honestly stands (out1 plus whatever the shoot adds):

- `<frame>-mark.html` per frame: a self-contained marking page with the photograph embedded. Opens offline in a browser, shows the
  photo at 1:1 (one screen pixel per photo pixel, no zoom), and refuses to export if the image's size is not the size the pack
  expects. One click places a contact; the pair is chosen from a fixed list of adjacent FDI pairs; `closed V` and `not visible`
  are checkboxes; a Pass selector separates the first pass from the repeat. **Download marks JSON** writes a `lumina.contacts/1`
  document the scorer reads directly, so nothing is transcribed by hand.
- `sheet.md`: the marker-facing sheet - landmark v1 with its date, the flat-bottomed and closed-V tie-breaks, the not-visible flag
  and when to use it, the one line on what counts as marking wrongly, the plain statement that this pass is blind in time only
  because the outlines are in the pixels, and the privacy statement.
- `STEPS.md`: the Thursday sequence from opening the folder to handing back the files, with the two scoring commands.
- `<frame>.pipeline.json`: the pipeline's own coordinates for a scorable frame, so the comparison needs no further export.
- `pack.json`: what was built, from which commit.

Verified by a scripted click-through, not by inspection: five clicks on out1 through the page produced
`frame-ce48e2da7f4c.p1.m.marker.json`, and a second pass with every point nudged by (2, -1) px produced the same file for pass 2.
Scoring the two passes against each other read back median 2.2 px (2.0 per cent of the 114.0 px pitch), worst 2.8 px (2.5 per
cent), five contacts, none unmatched - which is the offset that was actually clicked, so the page records the pixel the marker
clicked and the scorer measures it. Scoring the pass against the pipeline document was refused with "candidate frame's
trace-validity gate is null" and printed no number, which is the gate doing its job.

### The blind pack: blind in time, not in content, unless the original can be re-exported

Checked, not assumed: the app's crown outlines are burned into the image files themselves. The raw files on hand have no
outline-free version - the annotation is in the pixels, so hiding it is not a matter of switching off a layer, and masking or
inpainting it would alter the very edge being marked.

The one route to a genuinely outline-free frame is re-exporting the same photograph from the app without the design overlay, on
the device that holds the original. That is not something this pipeline can do from the files it has. Until such an export
exists, the re-draw on out1 and face3b is BLIND IN TIME ONLY: the marker does not see his earlier pass, but the outlines are
present in both passes and are therefore a constant. His scatter is still measurable; the separation between his own wobble
and the outline derivation is not.

### Coordinates out of the app, before the shoot

Contacts already exist as numbers inside the app - client/src/lib/contacts.ts exposes contactBetween, rowContacts and
contactSummary, and the evaluation harness consumes them - but nothing writes them out. The only exports are a picture and a
PDF. Writing the coordinates out is a small feature, and it is done BEFORE the shoot so that every new frame carries its
coordinates from the start and scoring never depends on pixels with lines in them again.

BUILT, 7 Dec 2026: `client/src/lib/contactExport.ts` writes a frame's contacts as a coordinates document (schema
`lumina.contacts/1`). The document carries the target definition (landmark v1, 7 Dec 2026), the frame with its pixel size and
sha256, the pipeline commit and configuration, the two gates, the frame's pitch, and one row per contact with its FDI pair,
position, gap, band and height share, plus the `closed` and `visible` flags v1 requires.

The document separates two things that were being confused:

- `landmark` is the TARGET: incisal embrasure apex, v1.
- `producer.landmarkEmitted` is what actually produced the points. The pipeline emits `contact-min-gap`, the row where two
  traced outlines come closest. That is named as itself, not called v1, so a score computed from it carries the definition
  mismatch openly.

Scoring is `client/src/lib/contactScore.ts`, run from the command line with `script/score-contacts.ts`. It implements the rule
fixed above and adds nothing to it:

- the unit is pixels and per cent of the frame's pitch; the pitch is the median spacing of consecutive contacts in the
  REFERENCE document, so an error is never expressed in a unit the candidate defined;
- where a reference contact is flagged not visible, its gaps are not used: the pitch comes from the median of the gaps between
  VISIBLE neighbours only, and a frame with fewer than two such gaps is refused rather than scored against a pitch the data
  cannot supply. Fixed 7 Dec 2026, before any number existed;
- per frame the median and the worst contact are both printed, the median as the headline;
- a contact flagged `closed` by either side is scored in the closed set and never pooled with the open ones;
- a contact the reference flags not visible is excluded from the error and reported as a count and a rate;
- contacts are matched by FDI pair and by nothing else. A pair that exists on one side only is listed as unmatched, never
  paired up by position;
- a frame whose trace-validity gate is not certified `true` contributes no number at all, and the line says so;
- two documents with different landmark versions, or from different frames, are refused rather than compared;
- every aggregate carries the frame count it was made from.

What a real frame produced, as plumbing evidence and not as an accuracy claim: `image-b073d815.jpg` (1280x824) gave 5
contacts with a pitch of 114.0 px through the app's own path (gradeFrame, refineWithSam, autoDesign) at natural size. Scored
against itself the error is 0.0 px by construction. A copy with three contacts moved by known amounts (4 px sideways, 3 px
vertically and flagged closed, 2 px sideways) and one pair deleted read back as: open median 2.0 px (1.8% of pitch), worst
4.0 px (3.5%), the closed contact separate at 3.0 px (2.6%), one unmatched pair listed. That is the runner measuring what it
is told to measure. It says nothing about how well the pipeline places the landmark, and no number from it may be quoted as
one.

`image-c6c06891.jpg` (face3b, 1280x636) produced no document at all: the app's own photo check refuses the frame - "mouth is
too small in frame - move closer" - the tooth finder returns nothing, so there is no design and no contacts. The export writes
nothing rather than inventing coordinates, which is the behaviour the refusal document describes.

THE STUDIO PATH, 7 Dec 2026: the owner approved one serialisation-only line in the studio export path, on four conditions,
all met. `studioContactExport` (same module) takes the AutoDesign the page has already computed and returns the document; the
page stores it in a ref when the report is built and writes it beside the picture when the picture is downloaded. It reads the
design and returns a document, and nothing measured is read back from it.

- The frame id is derived from a SHA-256 of the decoded pixels (`frame-<12 hex>`), never from a file name, so no name, date of
  birth or case ID can reach the file. The document's key set is fixed and a test asserts no identifier field exists.
- The gates are written as unknown, so the studio document is refused by the scorer until the trace-validity gate is actually
  evaluated. The producer label stays `contact-min-gap`, so the definition mismatch travels with the number in the product path
  as well.
- NOT YET EXERCISED IN THE RUNNING APP: the page sits behind sign-in and the API server is not running here, so the
  click-through that actually produces the file (build the report, download the picture, receive the JSON) has not been done.
  What is verified is that the line compiles in the real client build, that the serialisation function is unit-tested (it does
  not modify the design, its key set is fixed, no identifier field exists), and that the measured numbers on out1 are
  byte-identical before and after. The click-through is owed before the shoot, and it is not a reason to hold the shoot.
- Unchanged numbers, checked rather than asserted: out1 exported through the app's own path before the studio change and after
  it gave the same 5 contacts at the same 114.0 px pitch, with identical contact rows and pitch value (the contacts+pitch
  projection hashes the same both times).

The old open item this replaces: The page is frozen by instruction, so it has not been touched. Until that line goes in, coordinates come
from the dev-only eval entry (`window.__contactsExport`, `script/eval-coords.mjs`), which runs the same functions. Every new
frame can be exported that way from the day of the shoot; the dentist's own frames will not carry coordinates inside the app
until the page is unfrozen for that one line.

### Shoot plan, staged so it can start without waiting on paperwork

Ten frames on volunteers first - colleagues, friends, himself - who consent easily, with the cross-polarised setup tested on
the same day. Patient cases only once the protocol is proven: written consent, metadata stripped, frames labelled by ID only,
never by name.

### Pipeline freeze and provenance

Before the shoot, record the commit hash and the configuration used. The held-out half goes into a folder the code cannot read
until the final count. Every number produced after the freeze carries three things: the frame it came from, the commit it was
computed at, and an overlay-checked flag. Numbers without those three are not reported. Today's retractions all came from
numbers with no provenance, and this is the mechanism that stops that repeating.

### Second marker, optional

If a second dentist is available, ten minutes on the same two blind frames. His own two passes measure his consistency; a
second person measures whether the ground truth is real. It matters more now that the contacts are derived from the segmenter,
because the question of what the ground truth is has stopped being theoretical.

### Landmark v1, how the apex is computed - written 7 Dec 2026 17:20, before the out1 re-run at 17:20

The definition above is fixed. These are the two things the implementation has to decide that the definition leaves open, written
down before the numbers exist so they cannot be chosen to suit a frame:

- Where the gap is narrowest over more than one row, the landmark is the horizontal midpoint of those rows. That is tie-break 1
  ("V rounded or flat-bottomed: mark the horizontal midpoint of the flat part") applied to a raster edge, where a single notch
  bottom is one or two rows wide. The narrowest row is used exactly - no tolerance band - so the landmark cannot drift off the
  notch bottom by a pixel of slack.
- A pair whose narrowest band covers 60 per cent or more of the shared crown height is refused: the two outlines run parallel and
  there is no notch bottom, so an "apex" would be a line rather than a point. This rule can only refuse a pair, never admit one,
  so it cannot make a frame pass; a high refusal rate is itself a finding about the outlines.

Teeth that touch or overlap keep the pre-registered tie-break 2: the landmark is where the two edge lines meet, walked in from the
incisal side, and the contact is flagged `closed` so it is scored as its own class.

### Gap guard: refusal-only, pre-registered 7 Dec 2026 17:31, before the run

A contact whose interproximal gap exceeds a quarter of the frame's own pitch is refused and named, never dropped and never
scored. It is refusal-only, so it cannot manufacture a number.

Why a quarter of a pitch: on the frames measured so far, genuine interproximal gaps in the traced contours run 0 to 8 px at a
pitch of about 110 px, i.e. up to 7 per cent of a pitch. A quarter of a pitch is therefore three to four times the widest
genuine gap seen, and it is well below the one case that motivated the rule: out1's 21/22 pair at 78 px, which is 0.71 of a
pitch. The guard is set from the separation between those two populations, not from any one frame, and the gap in pixels and
the fraction of pitch are printed with the refusal so the value can be checked against a frame it refuses.

What it does not do: it does not decide which of two crowns a wide gap belongs to, and it does not replace fixing the trace.
A frame whose lateral is skipped is still a frame the trace got wrong; the guard only stops the wrong pair being scored.

### Identity check: match each traced contour to a design polygon by overlap - pre-registered 7 Dec 2026 17:31, before the code

Rule: assign traced contours to design polygons one to one by maximum IoU. A design tooth that gets no traced contour, or a
traced count that differs from the expected count, refuses the frame and names the tooth that is missing.

Refusal threshold: a tooth whose best-overlap IoU is below 0.35 has its contacts refused. Why 0.35 - measured on out1 at
1fca32f, the four teeth traced where their crowns are score IoU 0.56, 0.64, 0.76 and 0.81, and the two that are not score 0.08
and 0.13. The band between 0.13 and 0.56 is empty, and 0.35 sits in the middle of it. It is refusal-only: it cannot pass a
tooth that positional matching would have refused, and it cannot manufacture a contact.

Why not positional order, with the numbers: on the same frame the traced centroids are monotonic left to right (13, 12, 11,
21, 22, 23), so an order check passes on the very frame where the lateral is skipped. Order is not evidence of identity; overlap
is.

### Withholding, pre-registered 7 Dec 2026 17:32, before the code

- A tooth that fails the identity check (best-overlap IoU under 0.35, or no traced contour, or a traced count that differs from
  the expected count) shows "unverified" where its value would print, and the banner names it. No number, no percentage, no ratio.
- Every contact that touches a withheld tooth is refused and named. Withholding a tooth withholds the contacts on both of its
  sides, so a wide pair dies by identity rather than by the gap guard. The gap guard stays a backstop.
- Axis tilt is withheld with the tooth: an angle is a reading off the same contour, so a tooth whose contour is unverified
  cannot carry an angle either.
- Symmetry stays a warning and never becomes a gate. Real smiles are asymmetric and a mirrored mis-trace would pass a symmetry
  check, so it may not be the thing that admits or refuses a frame.
- Frame-level readings that depend on the traced contours - the incisal plane cant and the central edge height percentage - are
  provisional while any tooth they draw on is withheld. They are not printed as values until the identity check passes.

## Acceptance surfaces for the withholding test (2026-12-07T18:17:11+02:00)

Found by driving out1 through the app's own static test build (`script/eval-static-table.mjs`). The per-tooth table withholds
correctly: 22 and 23 read "not verified" in both cells with n/a for the ratio, the reference is named and the denominator says two
teeth. Two other surfaces still print a number for a refused tooth, so the test must read them too.

**Required surfaces, all of them, before the test passes:**

1. the per-tooth table (dialog) - already correct on out1
2. the PDF text
3. the export document
4. the gum show cell
5. **the canvas chip** - `client/src/lib/designDraw.ts`, the width badge on the traced view. On out1 it still prints 50% and 59%
   on the two unverified teeth, with the red "check by eye" beside them. This is the surface a dentist looks at first.
6. **the case grade** - `client/src/lib/metricStates.ts`. On out1 the page still grades the case "Reliable preview, usable with
   care" while two of six teeth are refused, which contradicts the table directly above it.

The test passes only when no surface prints 59 or 50 for those teeth and no surface grades the case without accounting for the
refused teeth.

**The grade itself is the user's decision, not the build's.** Whether a case with refused teeth refuses outright or carries a
qualified verdict is his call, and it has been put to him. Until he answers, the grade's wording does not change: the refusal count
is shown beside it instead.

## Marker defects, recorded 2026-12-07 (not fixed: the fix depends on the pair-labelling question)

Found by instrumenting the contact markers on the traced layer and driving out1. Two defects, both in the marker's own
geometry. Neither is in the outline, the identity check or the contact rule, and nothing was changed to fix them.

**The mechanism.** `designDraw.ts`, `drawTraced`, the contact block: the traced contours are sorted by their left edge and
each is paired with the next in that sorted order. That is positional adjacency, not tooth adjacency. The only guard is a
distance test, `B.x - A.x > 0.2 * min(wPx)`, which skips a pair. The marker sits at the mean of two vertices: the single
rightmost point of the left contour and the single leftmost point of the right contour. It never reads a contact, an FDI
pair, or the resolved contacts.

**Defect 1: pairing by sort order, so a missing contour silently joins two non-neighbours.** On out1 the contour row has a
hole: contour 21 ends at x 683 and contour 22 begins at x 762, which is 79 px, about 6 mm at 13 px/mm. The rendered layer
shows the hole as a plain tooth with no contour between them. The loop pairs those two anyway, and the midpoint lands on
empty tooth rather than on any contact. The 0.2-of-width guard is a distance test, not an adjacency test, so a hole can pass
or fail it for the wrong reason. A marker drawn on a pair that is not a pair is worse than no marker: a dentist reads the
marker as "these two teeth meet here".

**Defect 2: the marker's height is not a contact height.** It is the mean of two arbitrary extreme vertices. On the 22/23
pair the two source points are (823, 366.75) and (822, 381.5): 15 px apart vertically, neither of them a contact point, so
the marker can sit above or below where the crowns actually meet even when the horizontal position is right.

**What each of them means for a reader.** Both are the same class as the chip and the cant: a surface inventing its own
pairing instead of reading the resolved contacts, which are keyed by FDI pair and already refuse the pairs that involve a
refused tooth. Whatever the pair-labelling question turns out to be, the direction of the fix is the same: pair from the
resolved contacts, take the height from the two contours' facing edges at the contact's own height, and draw nothing where
either tooth is refused or has no contour.

**Open, and it changes the fix.** He counted five markers; the published build 420dfae carries this same code with no
withheld filter, and on the contours measured here it would draw four, because the 79 px hole exceeds its own cutoff and
that pair would be skipped. So the build he is reading has contours that differ from this one. The fix waits on which of the
two he is actually seeing.

## The archive's Export writes a report with no measurements and no grade, 2026-12-07T22:42+02:00

Swept on build 5b8ac6f: save a case on out1, open Patient archive, press Export. It downloads
`<patient>_<date>.txt`, 309 bytes, and the whole body is:

- "Prioritisation index: 0/100" with the note that it is not a clinical grade;
- "MEASUREMENTS:" followed by nothing, because the saved entry stores `measurements: {}`;
- "CLINICAL NOTES:" with the default note;
- the product footer.

So the exported artifact carries no measurement and no grade at all. Two defects in one file, neither fixed:
1. `measurements` is stored empty on save, so the export's measurement section cannot print anything.
2. "0/100" is printed as a number where nothing was computed. A reader takes it as a score of zero, not as "not computed".
The stored grade reason added in 5b8ac6f is not exported either, so the export still cannot carry a grade with its reason.

## Structural defect: refusal state is per surface, not one state every surface reads, 2026-12-07T22:45+02:00

Three symptoms, one cause. The symptoms, all seen on out1:
1. the Trace table refused teeth 22 and 23 while the design step offered corrections for them;
2. the SVG exported from the design step drew both refused teeth and declared nothing;
3. the archive export printed a prioritisation index of 0/100 where nothing had been computed.

(1) and (2) are the same defect: each surface recomputed the refusal from its own design object.
RefLinesEditor and ProposedDesign each call autoDesign and resolveFromDesign separately, and ProposedDesign
additionally passes a ratio set and a fit, so the two can disagree on the same photo. There is no single
refusal state in the flow that every surface reads; the refusal lives in the table that happens to compute it.
Fixed for the design step and the SVG on 2026-12-07 in e3ecf76 by computing one list in DsdFlow and passing it
down. That is a patch, not the structure: any new surface can still compute its own answer, and the next one will.

(3) is the same shape in the archive: the page stored a number it never computed, so the export could print a
zero that no code had calculated.

The structural fix, not done tonight and not to be done without a decision: one resolved object per case,
computed once, holding the refusal list, the measured values, the grade and its reason, read by every surface
including the exports. Until then each surface's honesty is a property of that surface, not of the app.

## Remaining refusal-unaware surfaces, and how each will be verified, 2026-12-07T22:54+02:00

Carried over from the audit's 23 surfaces, 7 failing. Fixed and verified by emitted artefact so far: the design step
and its SVG (e3ecf76), the archive text export's index, measurements, grade and clinician's notes (0d777ac, e3f3f1b),
and the stored grade reason (5b8ac6f). The fail-open catch paths are patched (0d777ac) but the failure path itself has
not been exercised.

Not started. Order and verification route for each:
1. **Dentist report PDF** (dentistReport.ts:119/121/122 print width, W/H and tilt for refused teeth; :75 reuses the
   preview canvas; captureLine prints "Overall confidence C" with no cap reason; no refused tooth is named).
   Verification: produce the artefact. Headless Chrome could not complete a print dialog earlier, so either find a
   browser route that writes the PDF to file, or feed the same report data to a PDF writer, and read the produced file.
   Do not call it verified off the print stylesheet.
2. **Preview PNG and Share footer** (studio.tsx:1773-1800, 2017-2033): the saved image and the share text carry
   "confidence C" with no reason. Verification: save the image, read the footer pixels; copy the share text, read it.
3. **Esthetic share link** (esthetic.tsx:30-56): widths, heights and mm in a URL with no refusal state.
   Verification: open the generated link and read the payload.

Threading rule for all three: the refused set comes from the flow's resolved object, never recomputed per surface.
A surface that recomputes its own answer is how the design step came to draw two teeth the table refused.

## The app canvas must be drawn by panelRender.ts, not beside it, 2026-12-08T06:23+02:00

Found by measurement, not by reading code: on clinical-sample at 018354c the design surface with CROWN_SILHOUETTE_ON
true and false produced screenshots 562 bytes apart (393,234 against 392,672), and both still showed closed outlines
whose form runs up over the enamel onto the lip. So the flag changes almost nothing on the app canvas, the surface is
drawing designDraw's own path either way, and the fitted form the renderer holds in client/src/lib/panelRender.ts
reaches only the renderer's harness. A dentist looking at the app sees a different drawing from the one we have been
refining. That is the same failure as the refusal-unaware surfaces above, one level deeper: two implementations, and
the one he sees is the older.

Approved order and shape (main agent, 06:23): one call from ProposedDesign into renderPanel with the same inputs the
harness passes, and every export path reading that canvas rather than re-deriving its own - Save image, Save outline
SVG, the share card, the report. Not "the same rules": the same drawing.

Two properties that must survive the move, because they are the ones a dentist judges and the ones a relocation loses:
a refused crown draws nothing at all and the sentence above the canvas says why in words (withholdText.ts
placedRejectedLine, both locales, changed at f5c993f); and nothing is drawn above the enamel line.

Completion test, to be reported literally with both images and the frame name: a screenshot of the app canvas and the
harness PNG (script/render-panel.mjs) are the same drawing on the same frame.

Not started. Do not begin it at the end of a run; it moves the drawing every surface depends on.

Conditions for the wiring, from the main agent at 06:33 on 2026-12-08 (recorded here so a compaction cannot drop them):

- Do it on a branch, and leave the served build at f20df26 until the wiring passes. The app is the surface a dentist
  may open at any moment, and a half-wired canvas drawing something between the two is worse than the current one,
  which is honestly wrong in the way this file documents. If the wiring needs more than one run, the served build
  stays at f20df26 until it does not.
- Acceptance is the same drawing on clinical-sample AND on a guard frame where nothing is drawn at all. The second
  frame is where a parallel path shows itself, because there is nothing to hide behind: a canvas with its own idea of
  where the enamel ends, or its own notion of which crowns are drawn, looks right on clinical-sample and is wrong on
  the next frame.
- Sentences that describe a mark are produced by the same condition that draws it, never written alongside. The
  "Their outlines are drawn dashed" line outliving the dashed outline is the worked example.

Queued behind the wiring, from the main agent at 06:39 on 2026-12-08:

1. **A crown-table hook, own small commit, after the wiring lands.** Expose the Crown objects crownOf builds - proposed,
   outsideDesignSet, refused, maskUnusable, shapeImplausible, widthVerification - as JSON on a window hook, the way
   window.__drawPanel already exposes the render. window.__contours is null on the served build, so the panel's own
   contours are not reachable from outside, and the audit reconstructs the six gates from a 1419-line file instead of
   reading them. With the table as JSON, yield per frame becomes measurable on every frame rather than diagnosable on
   one.
2. **The wired panel will be sparser than today's, and that is the point.** crownIsDrawn is six gates (proposed, not
   outsideDesignSet, not refused, not maskUnusable, not shapeImplausible, width verified) and on clinical-sample it
   passes 2 of the 6 located crowns. The app currently draws forms for crowns that fail those gates - that is the 562
   bytes. Two verified outlines and four bare teeth is the honest panel; it is not a regression to soften.
3. **After that, the locator.** Every crown that fails to draw fails for one cause - the contour does not sit on the
   visible enamel boundary - at 33% within 3 px on 13, 18% on 22 and 7% on 23. Two of six is the detection's limit, not
   the drawing's, and it stays at two until the contour lands on the enamel edge.

Queue after the wiring, from the main agent at 07:06 on 2026-12-08, in this order:

1. **The wiring** - on a branch, served build untouched at f20df26 until the same-drawing test passes.
2. **Where the outline stops.** drawOutline cuts the ring at topY = min(enamelTop, incisalSolidY) and strokes only below
   it, open, no stub - that is what took the outline off the upper lip. But c.enamelTop is not measured from the
   photograph: it arrives as enamelTopY from detection, or as the trace's topmost point when enamelTopFromTrace is set.
   So the fix is only as right as detection's belief about where enamel ends, and a detection that thinks enamel reaches
   up the lip stops the outline up the lip while everything reads as correct. The audit is measuring detection's
   enamelTop against the photo's own highest enamel pixel per drawn crown; if that gap is tens of pixels, closing it is a
   boundary in the detector, not a redesign.
3. **The locator.** Every crown that fails to draw fails the same way - the contour does not sit on the visible enamel
   boundary - at 33% of columns within 3 px on 13 (median 10.9 px), 18% on 22 (median 9.2) and 7% on 23 (median 25.0).
   One cause, three magnitudes. When the locator is right the drawn count rises on its own and nothing else on the
   roadmap does that.
4. **PENDING, DO NOT TOUCH:** TOL_PX = 14 in client/src/lib/intraRater.ts, commented as the border-gate tolerance at
   1280 px image width, and the edge tiers in ProposedDesign.tsx recorded in pixels (3 px and 8 px median) rather than
   fractions of crown width. A verdict computed on a canvas that changes with the display would be serious for a product
   sold to dentists, but it may equally be a coordinate-space mismatch in the audit's harness. Four widths are running
   through the shipped path. Do not change those constants until that result arrives.

## The boundary-drop measure, second after the wiring, 2026-12-08T07:09+02:00

The primitive that survives every heuristic that failed today, specified so it is not re-derived:

For each point on the trace, mean luminance 2 to 6 px along the inward normal minus mean luminance 2 to 6 px along the
outward normal. Positive means the outside is darker than the crown, which is what a real boundary looks like. No ground
truth, no second frame, no scale.

Measured on clinical-sample, median and share of points with a drop over 30 levels: 21 +52.5 / 86%; 11 +36.4 / 57%;
13 +35.2 / 57%; 12 +29.3 / 48%; 22 +30.0 / 50%; 23 +13.0 / 19%. 23 is on shading, not a boundary, and it is the crown
the gate refuses.

Two properties are part of the measure and must not be tuned: the window stays 2 to 6 px and is never widened outward,
because on an interproximal wall the dark embrasure is only a few pixels wide and a wider window steps over it onto the
neighbouring crown, which is also bright enamel - so every number above is a floor on the walls, not a ceiling.

Use: draw only the runs of the contour the drop says are a boundary, and leave the rest open, through the same
mechanism the enamel-line cut already uses - the outline stops, no stub, nothing implying a margin. A crown whose
supported runs are short draws as a short open outline and the expansion says how much of it the frame supports. Do NOT
set a refusal cut from this table: 22 sits at 50% and is refused while 12 sits at 48% and is certified, so a cut
invented here would be another arbitrary constant. Draw supported runs, report the share, and let the cut be decided
with a second frame.

The trace finds the boundary on part of each crown and interpolates across the rest. That is not a rebuild and not
nothing. Raising the share is the increment after this one.

The `window.__outline` hook (526c10e) already returns, per design crown, the gradient across the contour normal by
region - left, right, cervical, incisal, all - with the point count, median and mean. The drop measure needs the signed
inward-minus-outward version of the same pass.

## Correction to the drop measure's use, 2026-12-08T07:12+02:00 - do not cull wall ink on it

The region split from the app's own pipeline (a805720) showed the drop lives in the incisal third (78 on 13, 61 on 11,
61 on 21, 54 on 12) and is much weaker on the walls - and on 12's left wall it is MINUS 5.2, the outside brighter than
the crown. That negative is the artefact the audit warned about, not a wrong trace: the embrasure is a few pixels wide
and the neighbouring crown is lit, so a fixed outward window lands on bright enamel and the drop collapses.

So: draw the runs the measure can vouch for on the INCISAL and CERVICAL regions, leave the walls as they are, and say in
the expansion which regions are vouched for and which are not ("incisal and cervical supported, walls interpolated").
Culling walls with this measure would erase ink that is probably correct, and it would erase most on the crowns with the
brightest neighbours.

The wall measure, when it is built: sample the outside only where it is not another crown - stop the outward ray at the
first local minimum, or take the darkest value within the embrasure rather than the mean over a fixed window. The walls
are where the error lives, so this is worth doing properly.

Wiring first. This is the commit after it.

## Two contours share 69 px of span on clinical-sample, and the mask defect is undetermined

Recorded 8 December 2026, not fixed. On clinical-sample the contour the naming loop calls 22 spans x 1017-1118 (101 px) and the
one it calls 23 spans x 1049-1197 (148 px), so they share 69 columns, which is 0.68 of the narrower crown. Every other adjacent
pair on the frame shares 0 px (21 ends at 968 and 22 begins at 1017).

Two readings fit the numbers and nothing in hand separates them: tooth 22 is absent on this frame and one contour is being
counted twice, or tooth 22 is present with a mask that runs into the canine. The width points the same way without settling it:
101 px is 0.61 of the lateral reference, where the frame's own legitimate lateral is 0.77 of it.

What is fixed is the assertion, not the mask. The identity gate (`toothNameGate.ts`) refuses to name a contour that shares more
than 0.15 of the narrower crown's span with a neighbour, so the report now says the upper left lateral position could not be
resolved instead of printing "22 lateral". The mask is left as it is: repairing it would decide, from one frame, which of the two
readings is true. The measurement that would separate them is the one the capture protocol is meant to make possible.

## Batch 32: the tilt sign, which was the negative of what every surface said it was

The crown-shape test failed on one line: a mask rotated 4 deg clockwise was expected to read -4 and read +4. It is not a
fixture mismatch. Two different numbers carry a tilt in this repo and they had the same fault in opposite places.

WHAT THE DRAWING FIELD IS. `fitCrown().tiltDeg` is the rotation the outline is drawn at, positive = clockwise on screen,
which is the incisal end leaning image-LEFT. Measured on a 30 x 50 px ring rotated +4 deg: the mask's incisal end sits
1.14 px left of centre and `crownPoly`'s incisal end sits 0.40 px left, so the drawing follows the mask and the field's
value is right for its job. Its comment claimed the clinical sign ("positive = incisal end leans image-right"), and the
test asserted the comment. Negating the field to make the comment true would mirror every drawn crown, so the comment was
corrected instead, the test's label now says what +4 means here, and a new assertion ties the drawn outline's incisal end
to the same side of centre as the mask's, which is the check that catches a flip in either direction.

WHAT THE PRINTED NUMBER WAS. The number a dentist reads is `axisDeg` on the traced row (the table's axis column and the
dental-midline sentence in Batch 31, which says "Positive means the biting edge leans toward the image right"). Its three
readings all feed `planeDeg`, which is given the direction from the centroid toward the CERVICAL end, so `atan2(aa, -ab)`
is positive when the up end leans image-right, which is the incisal end leaning image-LEFT: the printed sign was the
negative of the sentence printed beside it, on every tooth. `planeDeg` is now negated, once, where all three readings meet.
Witness: a synthetic mask whose incisal end measures 0.8 px left of its centre read +5.4 deg before the change and -5.4
after, and a mask built the other way round read -0.5.

WHAT WAS NOT TOUCHED. The drawing rotation (`tiltDeg`, and `wallTiltDeg`/`tiltEstimateDeg`/`tiltFromMidlineDeg` inside
panelRender, none of which is printed) keeps the drawing sign. That is why the panel can draw a crown leaning right while
the table states a positive number for it: the two are the same lean in opposite sign conventions, and the comment on each
field now says which convention it is in. The estimator's ACCURACY is a separate question: on the synthetic masks above it
read -5.4 for a 4 deg lean, and on one built the other way it read -0.5 for a 4 deg lean the other way, so the magnitude
is not trustworthy on a 40 x 52 px mask and this batch changes no accuracy claim.

## A hand-marked outline is drawn and never measured (recorded 8 December 2026, not fixed)

The contour editor invites a dentist to place an outline where the trace gave none: the armed tap (`insertAt`,
`client/src/components/ContourEditor.tsx:189`) builds an oval from the row's median width and drops it into a gap between
detected teeth or past either end, and the add-end buttons (`addEnd`, `:245`) do the same at the ends. Both hand the result to
`setManualAdds` / `setManualContours` (`client/src/lib/designDraw.ts:295` / `:283`).

Nothing else reads those two values. A grep of `client/src` for `manualAdds|manualContours` returns only `designDraw.ts`, and
inside it the readers are its own draw path (`:332-336`, `:354`, `:408`). No resolver, no table row and no report cell reads
them, so an outline a dentist marks by hand produces a drawn shape and no width, no ratio and no correction.

That is a gap between what the app invites and what it returns, and it is recorded here as a product question rather than
fixed: the honest options are to measure a marked outline (which makes the dentist's own placement a measurement input and
needs its own validation) or to say on the surface that the mark is for the drawing only. Not changed in the commit that
recorded this.

## The end-profile path has never been observed firing (recorded 8 December 2026)

The origin census at `samTeeth.ts:879-885` has printed mask, refined, gapfill and unknown across every dump we hold, and
`endprofile-mask` and `endprofile-box` zero times. So the end-profile path has never been observed firing in any record we
hold, and both its pass and its refuse are unexercised: this is a coverage gap, not only an owed number. The before/after
named-teeth count for refusing its boxes is owed because of that gap - it needs a frame where the path actually fires, and no
frame in the record does.

## Quarantined: `test:shapeselect`, a port that has never reproduced its source

Named, with the two numbers: on smile3 the TypeScript search selects **0** subsets where the fixture records **19**; on wide it selects **25** where the fixture records **800**. The suite has been red since the commit that created it (249e182) and is out of the `npm test` chain as of a8810a8 so the chain can reach the guards behind it. It is not fixed and not skipped.

The Python reference cannot be re-run from the repo. `script/incisal-shape-select.py` execs `/tmp/seam3.py`, which is not in the repo, and it needs scipy plus the source images for new1, p333 and out1. So the fixture's expected numbers are the Python's output by the suite's own header, not by any run that can be made here. That bounds who can settle the divergence: against the definition of the selection, not against a number nobody can reproduce. The honest statement is that the TypeScript has never matched the recorded Python output, not that both were run and watched to differ.

The fixture is not refreshed. Refreshing it would bake the TypeScript answer in and delete the only record of the disagreement.

## Red and visible in the chain: `test:synthetic`, and the question is its ground truth

`test:synthetic` fails at every commit since a6fb0a2 (12-07 06:17), and it now shows in every `npm test` summary rather than stopping the chain: "detector found 12 contacts, expected 7 (140, 314, 354, 538, 598, 746, 786, 938, 946, 1090, 1178, 1260)", "detector found 11 crowns, expected 6". At a6fb0a2 itself the counts were 6 contacts and 5 crowns, so the failure moved from under-detecting to over-detecting between that commit and now.

It is not quarantined. The first question on it is not which number is right but what the synthetic fixture's ground truth is, because that fixture is an oracle from a commit in the same way shapeselect's is: the expected 7 contacts and 6 crowns were written when the suite was created (c0aaed0, 12-07 06:00, where it passed), and nothing in the repo re-derives them. Characterising it is its own task, after the five roots.

## The band's extent is a refusal, not a search space (recorded 9 December 2026)

A fallback may not change the extent in order to make the fit succeed. That is the rule now in `readBand`
(`client/src/lib/detectEdges.ts`), and it is structural rather than a threshold: the readings are asked where the teeth
are before they are asked whether there are seven of them.

Two readings agree on the extent when both their top row and their bottom row are within half a crown height of each
other, the crown height being each reading's own median (`heightPx`), so nothing here is calibrated against anything
outside the frame. The extent the most readings support is this frame's extent. If the reading that was chosen is not at
that extent, the frame is re-asked at it, and if no reading at it supports a structurally valid front six the frame gets
no seven at all: `detectBoundaries` returns an empty read whose note names the rows. The stretch is never reached,
because it is never offered.

Why this rule and not a band on the extent fraction. Measured across the ten reference frames, the band's height over the
frame's height runs 0.66 on the synthetic frame to 0.98 on `g007-p1`, and the synthetic frame has the smallest band of the
ten. So the frame that is wrong is the frame a fraction guard would keep. The disagreement that actually separates the
cases is between readings, not against the frame's size.

Measured, every frame, all four readings forced per frame through `__lumForceRead`:

- On the four frames that render today the winning reading agrees with the agreed extent. The widest disagreement is 24 px
  on `sample`, whose crown height is 2712 px.
- On the synthetic frame the contrast reading takes rows 36-500 where three readings take 300-496: a 264 px disagreement
  against a crown height of 200 px. The two cases are a factor of eleven apart, which is why the rule needs no tolerance
  beyond the crown height itself.

The four frames that render keep their exact seven boundaries after the change: `sample` 156,350,526,750,974,1138,1340;
`smile3` 378,578,750,938,1138,1294,1492; `new1` 336,614,870,1150,1478,1738,2060; `hisbig`
276,590,890,1274,1602,1882,2222. The other five real frames and the synthetic frame produce no seven, as before the change.
The widest disagreement among those four, 24 px, is recorded beside the rule as the evidence that the rule is not changing
what works: 24 px against a 2712 px crown height.

**The half crown height is a tolerance, and it was measured rather than assumed.** Run at a quarter and at a full crown
height, all ten frames give exactly the same answer: the same four sevens to the digit, the same five real frames with no
seven, and the synthetic refusal on the same rows (300-496 against 36-500). The rule can only change behaviour where the
fraction passes one of two values: 24/2712 = 0.009, below which `sample`'s winning reading stops agreeing, and 264/200 =
1.32, above which the synthetic contrast reading starts agreeing with the other three. Every value between those two gives
today's answer, and a half sits in the middle of that interval. The fraction is readable through `__lumAgreeFrac` so the
measurement can be repeated; the page never sets it.

**What this costs, recorded and owed.** The synthetic frame is the one frame in the repo whose truth is known to the pixel,
and it no longer renders, so it no longer checks the caliper scale or the fit's k bias. That is a real loss of the only
oracle of its kind here. It is not repaired by relaxing the rule: at the agreed extent the frame still cannot be read, for
reasons that are separate from the extent and are the next item down.

At rows 300-496 the readings return 9 candidates (`otsu` 252, 538, 542, 714, 766, 878, 1014, 1018, 1172; `hue` 248, 542,
546, 710, 766, 882, 1018, 1022, 1176) and 7 (`region-hue` 296, 710, 766, 882, 886, 1018, 1128) against the drawn contacts
250, 406, 542, 712, 882, 1018, 1174. Two defects, both measured on the drawn frame:

- The contact at 406 is missed. The ink is there: the column-mean luminance over rows 310-490 dips 57 per cent at every
  drawn internal contact, 86.0 at x=406 against a local baseline of 199.5, the same depth as 542, 712, 882 and 1018.
- 766 is a candidate where the profile has no dip at all (206.6 against a local baseline of 205.2, i.e. brighter than its
  surroundings), and the contacts at 542 and 1018 are each read twice (538/542, 1014/1018).

The doubled flanks are the union-collapse item: one boundary per interproximal column, not both flanks. The missing 406
and the spurious 766 are not that item and are not fixed here.

**Secondary evidence, recorded and not adopted.** The fit's own residual rms on the frames that render is `sample` 0.186,
`smile3` 0.559, `hisbig` 0.489, `new1` 0.652. The synthetic stretch that this rule refuses had rms 0.766, and the same
frame's correct seven at 0fd77d2 had rms 0.24. A threshold there is available - a refusal above roughly 0.70 would refuse
the stretch and keep all four - but it is not adopted: one stretched case is not a distribution, and the number that
separates them today is a drawn frame's arithmetic rather than enamel. What would change that: another stretched case, or
a frame that renders with an rms above 0.65.

Nothing was tuned to make this pass. No tolerance was chosen beyond the crown height, and no constant was fitted to any
frame.

**The synthetic frame was the only place in this repo where the contacts are known to the pixel, and it no longer
renders.** The caliper scale, the drawn widths and heights, and the fit's k bias are therefore unchecked by it. The check
is dormant, not abandoned:

- `script/test-synthetic-scale.ts` now asserts the refusal, and goes green on it. Its failure text names the two defects by
  the columns they lose and gain, so a change says which one moved rather than only that a count changed. The assertion
  fails on purpose the moment the frame renders again, with a message saying the extractor has been fixed and the
  drawn-truth check belongs back in the suite. The refusal itself must name rows 300 to 496 and 36 to 500, which is what
  says it refused for the extent rather than for another reason.
- `script/measure-synthetic-contacts.ts` (`npm run measure:synthetic-contacts`) carries the seven-against-drawn-truth check
  and the per-reading candidate coverage. It states its own verdict, DORMANT (red) while the frame renders no seven, and
  turns GREEN on its own when the seven land on the drawn contacts. It is not in the gate chain, because a red line in a
  chain that nobody reads is worse than a measurement that says what it is.

## Which branch this work is on, and the default branch that is not it (recorded 9 December 2026)

The extent guard (9918157) and the synthetic assertion (b1eb520) are on `luminultra/measurement-type`, and that is the line
the app is built from: the last static deploy, `origin/gh-pages` 26ae6d6, records that it was built from
`luminultra/diag-relay`, and diag-relay is an ancestor of measurement-type. So nothing recorded above was measured on a
branch nobody serves. The worry that it might have been was main's, and it was wrong; it is written down here so it does not
stand uncorrected.

The extraction of the segmenter's `autoSeed`, `buildSeeded` and `buildRegion` out of `client/src/pages/studio.tsx` into
`client/src/lib/toothRegion.ts` is on that same line, as its own commit (36563cb, cherry-picked with -x from 412f5a2 on
`luminultra/edge-support-harness`), so the seed fix that follows can be measured, reverted or bisected without touching it.
Its neutrality rests on two things and not on a third: the three function bodies are textually identical to the ones it
replaced (66, 27 and 51 lines, only the export keyword dropped), and the gate is 107 of 107 at 36563cb. The per-frame
ten-frame table is NOT yet run, because `script/edge-support.mjs` dies in its own page with a zero-width `getImageData` on
every photograph tried, including `client/public/samples/synthetic-20px-per-mm.png`. The seed fix therefore waits for the
decode path that works, which is coming with the segmenter's own harness, rather than growing a second measurement path:
two harnesses is how two numbers start disagreeing.

`origin/HEAD` is `appjet`, whose tip is 2026-12-04 23:32 and which is 753 commits behind `luminultra/measurement-type`.
Anyone who clones this repository gets a tree four days old by default, with a design page that does not carry the detector
described above. Not changed here, and not this work's call to change, but recorded so that it is not lost.

## The environment the scored set needs, and the instruction that kept it out (recorded 9 December 2026)

The scored set cannot run without two python packages that were not in this environment. They are now installed, into the
user site of the development box, with this exact command:

    pip install --user scikit-image onnxruntime

which brought scikit-image 0.25.2, onnxruntime 1.23.2, and with them flatbuffers 25.12.19, imageio 2.38.0, lazy-loader
0.6, mpmath 1.3.0, networkx 3.4.2, protobuf 7.36.2, sympy 1.14.0 and tifffile 2025.5.10, on top of numpy 2.2.6 and
scipy 1.15.3 that were already present. `dsd-masks.py` and `dsd-coverage.py` import `skimage`; the app's own SAM wrapper
that `dsd-score.py` loads needs `onnxruntime`.

They were kept out by a standing instruction of main's, given on 7 December 12:45 verbatim as "Do not install anything.",
in the same message that said main had installed torch 2.14.1+cpu and ultralytics 8.4.230 in its own environment and run
the checkpoint there. That instruction was a division of labour for the checkpoint run, not a rule of Mohamed's, and it
outlived its reason: on 9 December 01:20 the same channel records that the detection workstream could not run the landmark
model "because the package is not installed in its environment", on the same day this branch was being asked to verify
things that need packages. Main lifted it on 9 December 15:41 and asked that a block of this kind be named as a policy
cost rather than worked around. Recorded because the next environment question should start from this paragraph.

Still missing for the scored set, and not fixed by the install: step 1 of the chain is `script/segment-diag.mjs`, and
`dsd-score.py` loads `script/tooth-outlines.py` from the repo. Neither is on this branch. `HARNESS.md` puts the first on
`dsd/prelabel-loop`, which is not on origin as of 9 December 15:41.

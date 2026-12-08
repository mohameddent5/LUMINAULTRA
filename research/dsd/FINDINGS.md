# DSD workstream: what is measured, what is dead, what is owed

Every number here was produced by a run in this repository and names the frame or frame set it
came from. Coordinates are source-image pixels. The photographs are real patients and live
outside the repository.

## The scoring set

21 annotated clinical photographs, private, `$DSD_FIXTURES` or `~/lumina-fixtures/annotated`.
`research/dsd/extract_marks.py` recovers the hand-drawn strokes and reports, per image, outlines,
closed contours, contacts, zenith ticks, incisal and margin strokes. Every column names the colour
it came from.

The reference frame is `image-23d3965c`: 25 outlines drawn, 20 closed against the red incisal
edge, 31 black contacts, 0 yellow, 48 red fragments, 2 magenta, 0 green. Quote it in every report
so movement is visible.

One annotator. Anything scored against this set is a diagnostic of a detector, never agreement
between examiners, and nothing may call it validation.

### The colour key is not consistent across the set, and that is his to resolve

Yellow is the gingival margin as a continuous line on `image-2ee6cbe3` and a zenith tick elsewhere.
Magenta is the margin on most frames. Purple is the mouth aperture on the fixed frame and caries
on `image-a3a4fe01`. So the extraction has to be keyed per image, and the zenith column is not in
the scoring set until the key is settled. Outlines, closed contours and contacts are.

### Auditable exclusions

Bracket frame `image-9287a1df`: 17 dark-stroke candidates, 16 kept, 1 excluded (x826-852,
y501-543, 26x42 px) because it is the bracket and its shadow, not a stroke. One kept with a caveat:
x545-554 is a stroke cut by the frame edge. Recorded so the exclusion can be redone.

## Dead, with the number that killed each

1. **Colour lip ring.** The upper lip does not read as pink under moustache shadow at any
   saturation floor that still keeps the lower lip (largest pink structure is the lower lip,
   y705-823), and the enamel is yellow, so bright-and-neutral finds 0 px of tooth. Both halves of
   the ring are unavailable.
2. **Luminance-gradient flood.** A soft lip edge is not an edge: the flood walks through it.
   Best measured 48.5% of the predicted aperture outside the mouth.
3. **Edge counting.** A hundred hair edges outvote twelve tooth edges; the band lands on beard.
4. **Edge runs.** A contact line on a lit crown is 30 to 45 px against a 172 px band, because it
   fades where the enamel curves away from the light. Longest run inside the mouth band on the
   annotated frame: 67 px at a 10-level threshold, 34 px at 22. Columns with a 57 px run: 0.
5. **Contacts-with-bright-flanks as an enamel finder.** Beard produces contact-like short vertical
   runs with bright flanks at crown spacing; brightness, smoothness and row clustering all fail to
   separate them from a tooth row on these frames.
6. **Depth magnitude at the gingival margin.** The shipped MiDaS model's step across the drawn
   margin grows with offset on every frame (23d3965c -7.75 to -13.97, lower margin -13.32 to
   -41.68, 5ac0b880 -6.96 to -17.99, 96b3ff91 +3.52 to +4.91, a3a4fe01 -1.56 to -4.24), which is a
   ramp and not a step, and 100% of margin columns exceed 0.05 in absolute, so its magnitude cannot
   separate margin from no margin.
7. **Depth-normal curvature at the gingival margin.** Median distance from the curvature maximum to
   the drawn margin is 22.0 px pooled over 1234 columns, with 11.3% within 5 px, against a
   luminance rule that already reaches 12.0 px fitted and 20.0/17.0/23.0 px held out. Not better, so
   it dies.

## The aperture

Anterior scope is the requirement: the product draws six anteriors, so the aperture bounds the
arch span plus the lip directly above and below it. 20.0% of the drawn loop lies beyond that
window, and the product never uses it.

Best measured state (`aperture_photo.py`): the enamel band extended by 0.35 of the band's height
above and 0.18 below, inscribed as an ellipse. Outside share 25.5%, IoU 0.523, boundary median
28.3 px on the annotated frame. Tracing the lip line as one curve (`lip_line.py`) improves the
boundary to 23.0 px but not the outside share (27.4%).

The residual is vertical: the traced or symmetric top edge does not follow the dip of the upper
lip's inner line at the frenum. Apertures must err low when in doubt: a too-low aperture clips gum
and the gate says cannot-judge, a too-high one turns lip into tissue and passes a crown that has
no gum in the frame.


## The gingival margin is not photometric on these frames, measured at his own margin

Measured at the drawn magenta gingival margin on `image-23d3965c`, 870 columns on the upper margin
and 902 on the lower:

| offset either side of the drawn line | median luminance step, enamel minus gum |
|---|---|
| 8 px | +3.8 levels (lower margin -4.2) |
| 14 px | +4.9 |
| 20 px | +5.9 |
| 26 px | +7.6 |
| 34 px | +10.5 |

A step that grows with the offset is a ramp, not an edge. Colour carries nothing at all: at 8 px
the a* step is +0.3, the b* step +0.1, the saturation step 0.0, and no more than 3% of columns
reach a 10-unit step in any of them.

So the boundary between enamel and gum on these photographs is a gradual change of surface
direction, and the photometric signal is a soft ramp of about 3 to 10 levels spread over 30 px.

**Held-out error of the best parameter-free rule** (place the margin where luminance crosses the
midpoint of the bands 34 px either side). Fit frame first, then every other frame that carries a
drawn margin:

| frame | columns | median error | p75 | within 5 px |
|---|---|---|---|---|
| 23d3965c (fit frame) | 1772 | 12.0 px | 24.0 px | 24% |
| 5ac0b880 | 52 | 20.0 px | 25.0 px | 6% |
| 96b3ff91 | 86 | 17.0 px | 21.8 px | 12% |
| a3a4fe01 | 443 | 23.0 px | 32.0 px | 10% |

Bad on the frame it was fitted to and worse held out, which is what a threshold on a ramp must do:
it lands at a different anatomical offset on every frame. No threshold can find this boundary.
The ceiling of the aperture is therefore open until a shape cue is used, and the aperture stays at
the measured-lens state until then.

## Face landmarks are the live route only

Measured with mediapipe 1.3.0 and `face_landmarker.task`: 478 points on a full-face photograph,
**0 faces** on both fixed frames and on two intraoral retracted shots. The clinical set has no face
in it, so the landmark route cannot produce an aperture on any of the 21. Landmarks are the webcam
path; the photograph path is image-derived. Both must present the same shape downstream and say
which source produced them.

## One contact is one line, not two

The detector counted the two flanks of a drawn contact as two contacts. A drawn contact is a dark
line a few columns wide, so the smoothed profile offers one minimum per flank: on the drawn plate
the detector found 12 contacts and 11 crowns against 7 and 6 drawn, in pairs 4 px apart. The clean
tip does the same on its own pairs (938/946, 8 px apart), so the defect is not the depth stage's.

A candidate is now dropped when a darker column sits within 8 px of it, ties going left. That is two
profile cells, and a real contact is many cells from its neighbour, so nothing real can be inside
the window. The plate now gives 7 contacts and 6 crowns, each within 4 px of the drawn position,
heights 9.92 mm against 10.00 drawn, and the fit's k 19.31 px/mm against 20.00 (-3.5 per cent).

On the nine photographs the same rule costs 11 of 70 spans and 5 of 48 found incisal edges, and the
depth floor on top costs 18 more spans and 13 more found edges. Rates twice, surviving spans then
the original seventy: tip 48/70 (69%); dedupe 43/59 (73%) then 43/70 (61%); dedupe plus floor
30/41 (73%) then 30/70 (43%). The floor does not move the rate at all. It earns its place on the
drawn plate, where it rejects the shading valleys beside each drawn line, and not on photographs.
It sits behind `__lumDepthFloor` so the comparison runs the same code either way.

## The depth channel: a larger ramp is still a ramp, and the shape cue dies

MiDaS v2.1 small (`client/public/models/lumina_depth.onnx`, 1x3x256x256 in, 1x256x256 inverse depth
out, ImageNet mean and std, nearest upscale, as `client/src/lib/depthModel.ts` consumes it), read at
the drawn magenta margin of five frames, in the model's own depth units, below minus above at matched
offsets:

| frame | 8 px | 34 px |
| --- | --- | --- |
| image-23d3965c, upper margin | -7.75 | -13.97 |
| image-23d3965c, lower margin | -13.32 | -41.68 |
| image-5ac0b880 | -6.96 | -17.99 |
| image-96b3ff91 | +3.52 | +4.91 |
| image-a3a4fe01 | -1.56 | -4.24 |

Luminance on the same margin for comparison: +3.8 to +10.5 levels, a* +0.3, b* +0.1, saturation 0.0.
The depth ramp is larger and its sign is consistent on four of five frames (crown nearer the camera
than gum), but the magnitude grows with offset on every frame and 100% of columns exceed 0.05 in
absolute, so magnitude is not the discriminator and the channel does not give the boundary either.

Shape, not magnitude, was the next test: normals from the depth gradient, curvature taken as the
change of the normal down the column, and the row of maximum curvature compared with the drawn
margin. Pooled over 1234 margin columns on the six frames that carry a drawn margin: median distance
to the margin 22.0 px, 11.3% within 5 px, 22.2% within 10 px. Per-frame medians 16.0, 17.0, 22.0,
24.0, 26.0 and 28.0 px. The bar was the luminance rule's own 12.0 px fitted and 20.0/17.0/23.0 px
held out (within 5 px on 24%, 6%, 12%, 10%). It is not better, so it dies.

What follows is the workstream owner's decision on 9 December, not a measurement: the gingival
margin is the patient's own anatomy and the design does not move it, while the incisal edge, the
contacts and the widths are what the drawing has to get right and those are measurable. So the
aperture stays conservative and errs low, the margin is stated as approximate on the face of the
drawing, and the gum boundary becomes a named limitation for phase two.

## A guard that can pass because its bound moved is not a guard

Three times in one night, in three different forms, the same failure: a check that was green because
of something about the check rather than about the detector.

1. **The pin that pinned its own last output.** `test-synthetic-scale.ts` asserted the detector's
   previous heights, widths and k to 0.05. That can only fail when the detector improves, and it
   becomes the new truth the moment someone updates it, so it could never catch a regression. It now
   asserts the drawn geometry: 10.00 mm crowns, the drawn widths, 20.00 px/mm.
2. **The bound that could not be evaluated.** `test-dsd-anchors.ts` compared each anchor with its
   crown block's top edge, and the detector refuses that extent on both fixed frames (y0 and y1 are
   NaN), so the comparison was false for every anchor and the guard passed while three zeniths sat
   in the lip. It now fails closed: an anchor with no crown extent to place it in is a failure.
3. **The guard whose result nothing read.** The same test printed its FAIL lines and then exited 0,
   so a runner saw a pass. It exits 1 on any failure now.
4. **The guard that was never run.** `test-dsd-anchors` is not in the gates list, from f8efed8 to
   082f590, and run by hand on a machine without the fixed frames it printed "skipping cleanly,
   nothing measured" and exited 0. Everywhere but the machine holding the frames it was a silent
   pass. Absent fixtures now exit 1 and say nothing was measured.

The rule for the next one: before trusting a green, ask what the bound is made of, whether it can be
evaluated on this input at all, and whether anything reads the answer.

One consequence to keep in view: the anchor guard is verified only on a machine that holds the two
fixed frames (`~/lumina-fixtures/fixed`, or `$DSD_FIXTURES`), and those are deliberately outside the
repository. So no green gate covers the anchors, and a green `npm test` must never be read as one.

## Owed

- Enamel finder for the lip-down frame: the band lands on the lower lip (y724-899) and the
  aperture is then 86% outside the mouth. Nothing downstream of it can be trusted there.
- The lip line's top edge following the frenum dip.
- Landmark dump scoring, once a dump arrives: it is a reference for what a live aperture looks
  like, not for the annotated frames.
- `script/test-dsd-anchors.ts` fails now, on purpose, and it names four anchors it cannot place:
  three zeniths at (414,54), (442,61) and (466,76) and an incisal edge at (480,714) on the
  gum-visible fixed frame. The mechanism is not that a box grew: the detector refuses these
  crowns' vertical extent outright (y0 and y1 are NaN), so the old comparison `a.y < top - TOL` was
  false for every anchor and the guard could not fire. The enamel band on the same frames runs from
  y76 to y1256 on a 22 px wide span, 53.7 crown widths, so the band is not a crown either and no
  anchor placed from it can be placed at all. Owed: a crown extent on these frames, and an enamel
  band that is a crown.

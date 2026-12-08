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

## Owed

- Enamel finder for the lip-down frame: the band lands on the lower lip (y724-899) and the
  aperture is then 86% outside the mouth. Nothing downstream of it can be trusted there.
- The lip line's top edge following the frenum dip.
- Landmark dump scoring, once a dump arrives: it is a reference for what a live aperture looks
  like, not for the annotated frames.
- `script/test-dsd-anchors.ts` is red by design: it names the zenith at (426,74) on the gum-visible
  fixed frame, 290 px above that crown's top edge.

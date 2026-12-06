# What a finished page carries

**The papers are the arbiter. These pages supply the form and the names of the quantities, and no number
off any of them enters this system.** Every millimetre printed comes from a paper range held against the
patient's own teeth, and anything outside that range is flagged rather than printed as fact.

Written from the clinician's own analysis set he sent on 29 November, which he named as the level he will
not go below. Another clinician's design is a target for **form** and an operator's tracing, not a
measurement standard.

## The layers, in the order they are drawn

1. **Photograph**, unmodified. Nothing is drawn on the pixels that carries a number.
2. **Measurement layer**, separable and switchable off. This is the layer that exists to be checked:
   - one closed contour per tooth, canine to canine, following the clinical crown (cervical to incisal);
   - a vertical at every contact, extended above and below the crowns so it reads as a contact and not as
     an edge of the contour;
   - a box per tooth when width is being measured, because a width is a distance between two contacts and
     a box says which two;
   - the dental midline as a distinct vertical, and the facial midline when one is available, visually
     different from each other because they are different lines;
   - a horizontal reference through the incisal plane;
   - the numbers: width per tooth, and where a design proposes a change, the gingival increment per tooth
     relative to the current margin.
3. **Presentation layer**, what a patient is shown: the contours, the smile curve along the incisal edges,
   the proposed gingival line, and the proposed contours distinguished from the measured ones by both
   colour and line style. Measured and proposed never share a style, because a patient cannot tell them
   apart and a clinician will not look twice.
4. **Second panel**, the proposal beside the current state, not described in words. The set shows this two
   ways: stacked before and after, and a hatched zone marking where tissue is reduced.

## What we can produce now, and what we cannot

| element | state |
| --- | --- |
| one contour per tooth | partially: the ladder places contacts on the plate at 3 of 3, and on his photographs 3 to 6 of his own contacts; a closed contour per tooth is not yet drawn |
| contact verticals | yes, from the locator's contacts, with the confidence named per contact |
| dental midline | yes on a plate, 1 to 2 px from the ink; wrong on his frames, 13 to 82 px |
| facial midline | read from his own yellow stroke on the design frame only, 6.5 px from the dental midline; not detected |
| smile curve | no. The incisal curve needs the incisal edges of the anteriors in order, which needs the ladder complete |
| gingival increment per tooth | no. This is a proposal quantity: it needs the current margin and a proposed margin per tooth, and only the current margin is measurable today, and only where the enamel run is clean |
| width per tooth | yes in pixels; millimetres only through the papers' per-tooth ranges against the patient's own teeth, and flagged when outside |
| measurement layer separable | no. Nothing is layered yet; the page draws one SVG |
| second panel | no |
| numbers table | no |

So of the elements a finished page carries, this build can draw contours per tooth only partially, contact
verticals, and the dental midline where it is right. The rest are named here so the page is built towards
them rather than around what happens to work.

## Scale, the one route

There is one scale route and it is not an option list. **Scale comes from the papers' per-tooth mesiodistal
ranges held against the patient's own teeth**, with anything outside the range flagged. Central 8.5 to 9.5 mm,
lateral 6.5 to 7.5 mm, canine 7.5 to 8.5 mm; height over width central 1.08 to 1.13, lateral 1.15 to 1.21,
canine 1.11 to 1.19, the bound being the span between Nature 2018 (n = 2304 teeth, central 1.082) and Perez
2019 (central 1.127), as recorded in `crown-height-validation.md`. The two papers disagree by about 4 percent
on the central, which is worth knowing before anyone quotes a single number as the standard.

No millimetre is taken from any page he sends, ever. The bars in the reference figure measure 64, 95, 98 and
64 px for a 10 mm span, so that figure offers 6.4 to 9.8 px per mm, while its 774 px canine-to-canine row
needs 14.8 to 17.5 px per mm to be 44 to 52 mm of teeth. Half scale: the bars are a graphic device, not a
calibration, and the same holds for every ruler drawn on the other nine pages.

## Why a drawn ruler is not a scale source

Every millimetre figure in the set comes with a ruler drawn in frame: vertical rulers marked 5, 10, 15, 20,
a horizontal ruler across the crowns, and a bar under each tooth in the reference figure. They are digital
overlays, not objects photographed in the mouth. Three things say so:

- they are semi-transparent: the bar's own colour changes with what lies beneath it, measured at mean RGB
  174, 152, 106 over one region and 165, 144, 101 over another, which is alpha blending and not a
  material;
- their edges are perfectly straight and parallel over their whole length, crossing lip, gum and tooth with
  no shadow, no occlusion and no perspective compression, which a ruler lying against a curved arch cannot
  do;
- their labels are set in a clean sans-serif with comma decimal separators, which is program output.

A drawn ruler has no independent physical length. Its millimetres are that program's calibration and
nothing in the image can verify them, so it can never be a scale source: two programs would print two
different numbers for the same tooth and both would look equally authoritative. Scale comes from the
tooth-and-paper route: the papers' per-tooth mesiodistal ranges and width-to-height ratios, held against
the patient's own teeth, with anything outside the range flagged rather than printed as fact.

A physical graduated ruler in frame would be a different matter, because then the millimetres are in the
photograph. It is buildable: a straight high-contrast bar, detected as a line, with periodic ticks whose
spacing is uniform along the bar, giving pixels per millimetre directly with no tooth assumption. It needs
three things from the capture: the whole ruler in frame including both its ends, the ruler in the same
plane as the teeth so it is not foreshortened relative to them, and enough pixels per millimetre that a
tick spacing is measured to better than a tenth of a millimetre. None of that is in any frame he has sent.

## What the increments page prints, read off the page

IMG_20261129_214552_514, 1429x804. Upper panel: the maxillary anteriors with a closed black contour per
tooth, a black vertical at the midline, a black smile curve, and the tan vertical ruler standing on the
midline marked 5, 10, 15, 20. Lower panel: the mandibular arch with a black rectangle over each tooth, which
is the width-measurement box.

Six labels, each with a short vertical tick, read at their positions with the midline at x about 720 and the
patient's right to the left of it:

    1,5mm    zenith of the lateral on the patient's right
    2mm      zenith of the patient's right central
    1,25mm   zenith of the patient's left central
    0,75mm   incisal edge of the patient's right central
    1mm      incisal edge of the patient's left central
    0,75mm   incisal edge of the lateral on the patient's left

So three are gingival quantities and three are incisal quantities, and the tooth each sits on is as above.
Every tick marks the drawn black contour at its zenith or its incisal edge; none marks the natural tooth
edge and none marks the gap between contour and tooth. What the page does not print is the datum: there is
no reference line or second tick showing what each increment is measured from, so the increment's origin is
unstated on the page and cannot be read off it. That is the one thing needed before an increment of this kind
could be reproduced, and it is a reason to print the datum on our own page even if this one does not.

## The design page on the wide frame

script/design_page.py renders it from /tmp/design.json, which is the shape-selected boundary set for
20261206_045504 at k 19.64 px/mm. Two panels: what his strokes measured, and the papers' profile drawn on his own
teeth. The numbers it prints:

    tooth        measured mm    papers mm    change      increment    status
    canine L        7.13          8.0        +0.9        not read     lower bound (outer boundary is the arch edge)
    lateral L       6.92          7.0        +0.1        not read     -
    central L       9.47          9.0        -0.5        -1.4 mm      -
    central R       9.11          9.0        -0.1        -0.3 mm      -
    lateral R       7.33          7.0        -0.3        -0.1 mm      -
    canine R        7.99          8.0        +0.0        +3.4 mm*     flagged, not a design target

Widths: 5 of the 5 measurable teeth are inside the papers' ranges and nothing is out of range. canine L prints as
">= 7.1" because its outer boundary is where his incisal stroke begins, not a contact, so the tooth continues past
the frame's visible arch and its width is a lower bound. The same test applied to canine R passes: his incisal
stroke continues past its boundary, so that boundary is a contact.

Increments: four print. Two do not. canine L and lateral L print "n/r" because the peak of his cyan stroke sits at
31 percent and 23 percent of the tooth interval, which is the end of the tooth, not over the crown. canine R's
+3.4 mm prints with an asterisk: his stroke does give that reading, but it is 9.6 mm above the incisal edge and
sits at 61 percent of the interval, so it is printed as his stroke has it and is not used as a design target.

### The two limits this page states to a clinician

**Height is not measurable from a photograph of a smile.** His cyan stroke is the free gingival margin. The
papers measure anatomical crown height from the cervical margin, and the free margin sits 0.8 to 1.2 mm coronal to
it, so a height read from his line is short by about a millimetre. The papers' height-over-width ratio of 1.08 to
1.13 therefore cannot be tested from a smile photograph at all: not by us, not by a better detector, and not by a
different frame. It is a property of the method, and the app says so rather than reporting a number it cannot
support.

**No delta is ever printed against a lower bound.** A minimum has no measurable change: if the width could
already be the paper value or more, a proposed difference computed from it is a number derived from a value we have
just said we cannot measure. A tooth printed as a lower bound therefore carries no proposal delta anywhere, and the
paper value appears beside it marked as a reference only. This applies to the page, the app view and any export.

**A tooth whose distal is under the lip has a lower bound, not a width.** When the boundary at the edge of the
visible arch is where the tooth disappears rather than a contact, the measured width is a minimum and prints as
"at least". This is the difference between an app that reports a narrow canine and an app that knows it cannot see
one, and it is why the canines read 7.0 to 7.3 mm on two frames while the papers put them near 8.0.

What is testable photogrammetrically, and therefore what the page reports: width per tooth, the contact positions,
the incisal curve, and the gingival increments where his own stroke supports them.
### The proposal is conditional, and the mean is a reference not a target

A tooth is proposed for change only when its measured width falls outside the published range for that tooth, or
when a stated constraint requires it: incisal curve continuity, the midline, or the proportions where they are
testable. Inside its range there is nothing to propose, and the page prints "no change" and draws the measured
contour alone. On the wide frame that means the proposal is empty, which is the stronger result: five of five
measurable widths are inside the published ranges, the measured contours stand, and the only thing the page cannot
answer is canine L, whose width is a minimum. A proposal that moves every tooth is indistinguishable from one that
moves none, because it carries no judgement.

### What the fixture test proves, and what it does not

The TypeScript port is tested against fixtures written by the Python, and that test proves EQUIVALENCE, not
correctness. If the Python has a bug the fixture bakes the bug in, the TypeScript reproduces it faithfully and the
test passes. That is what the test is for: it stops silent drift between two implementations, which is the failure
mode that would otherwise go unnoticed. Correctness is established by two other things and never by a green suite:
the papers' published ranges, and the frames agreeing with each other where they actually bound the tooth. Keep the
two claims separate in anything written about this measurement.

### When a frame has no seven-boundary set

This is the normal case for a phone photograph, not an edge case, so it is answered rather than handled as an error.
When no seven-candidate subset survives the k bounds and the floor, the selection falls back to the partial fit:
the visible sub-sequence is matched against the matching part of the profile, the frame reports how many of the six
it measured, and every tooth it cannot bound is left unprinted rather than estimated. Measured on his own frames:
smile_annotated gives 4 of 6 at k 14.81 with rms 1.31, and smile2 gives 2 of 6 at k 20.33 with rms 0.05, which is
the tightest fit in the whole set. So a frame that shows only two boundaries still returns a scale and those two
widths, and says so; it does not fail, and it does not invent the teeth it cannot see.
### K-best, and what the runtime path is

K=4 reproduces the brute-force winner on both fixture frames (smile3: K=1 and K=2 pick the wrong subset, K=4
returns 1.820; the wide frame agrees at every K). The enumeration is kept as the REFERENCE implementation that the
test asserts against, not as the runtime path. If a future frame disagrees, the test catches it and the number to
raise is K, not the algorithm.

### What the fit residual means in clinical terms

The residual is how far the measured set of six sits from the published proportions, in millimetres. On his own
frames it is under half a millimetre when the photograph bounds the teeth and over a millimetre when it does not
(0.45 mm on the wide frame, 1.26 mm on smile3, whose central R does not reproduce across frames). So the number
tells a dentist what to do with it: under half a millimetre, the measurement stands; over a millimetre, retake the
photograph with the whole smile in frame. The threshold itself is not set, and the page says so, because setting it
needs more frames than these four.


## The margin replaced the verdict (2026-12-06)

Every measured tooth now prints three things: the width, the published range, and the margin - the signed distance in
millimetres to the nearest published bound, positive inside and negative outside. There is no inside/outside column.

Why: a hard yes/no at a published boundary turns a continuous measurement into a verdict the method cannot support. The
agreement we have measured across frames of the same mouth is 0.25 to 1.07 mm; central L on the wide frame sits 0.02 mm
over the upper central bound, twelve to fifty times smaller than that agreement. Calling that "out of range" and calling
it "in range" are both overclaims, so the page prints `-0.02` and the headline counts only what is unambiguous: how many
widths were measured, and how many have a margin of zero or better.

The change-against-the-mean column is gone with it. A number that says "narrow this central by half a millimetre" while
the proposal panel says nothing is proposed is a contradiction on the same screen, and the mean is a reference, not a
target.

At phone width the six teeth are one row each, two lines: the name and the measured width on the first line, the
published range, the margin and the increment under it. Five columns of prose at 390 px wrap into a block nobody can
read at a glance, and reading six rows at a glance is the point of the page.

## The proportions, and what the page is allowed to say about them (2026-12-06)

The ratio comparison is the page's primary result, above the millimetres, because a ratio of two intervals on the same frame
cancels the fitted scale and is the only number on the page the fit did not choose. Four rows in published terms, one per
side: lateral L / central L, lateral R / central R, canine L / lateral L, canine R / lateral R.

Two published patient bands are printed and neither is averaged into the other: Thai, n 140, natural dentition, front view at
30 cm, lateral/central 0.72 +- 0.06 and canine/lateral 0.80 +- 0.13, which is primary; and Korean, n 60, retracted frontal at
40 cm per the AACD guide, lateral/central 0.720 and canine/lateral 0.833 +- 0.092, in its own SD-distance column and named in
one line under the table. The claim on the page is the ordering, not the distance to the mean.

Three limits are stated with the rows rather than in a footnote:

- A canine width that is a minimum makes its ratio a minimum too, so canine L carries a minimum marker and the note that its
  true value is higher than printed and its SD distance an underestimate.
- The canine ratio is a drawing-dependent number, not a measurement, because the canine's distal boundary is not reliably on a
  visible edge in a frontal photograph. The page says exactly that and no more: not that the canine is wide, not that it is
  normal, not that the drawing is wrong.
- Each row carries its own boundary's distance to the nearest luminance minimum on this frame, and the pooled medians for the
  two classes sit in the sentence beneath with their n. On the wide frame, the one the page prints, the canine R distal stroke
  is the closest to an edge and one lateral boundary the furthest, so the page says that this frame is the exception rather
  than letting a pooled median stand in for it.

The numbers behind all of this are in docs/shape-selection.md, and the per-boundary table is in docs/from-strokes.md.

## A fitted scale cannot see a mislabelled boundary, and that is why proportions lead the page

The six widths on the design page come from a fit whose scale k is free. A free scale is a degree of freedom that absorbs a
lot: when a frame's seven boundary columns were assigned to the wrong teeth by one position, every width shifted by one place,
and the fit still passed on that frame - same residual, same k bounds, same winning subset - because stretching the whole set
is exactly what a free k does.

What caught it was a ratio. On that frame the lateral/central ratio came out 1.03, five standard deviations above the published
0.72 +- 0.06, and reading the same seven columns one interval across turned it into 6.85 / 9.48 = 0.722, which is 0.0 SD from
the published mean. A ratio of two widths on the same frame cancels k, so it is the only number on the page the fit did not
choose, and it is the only one that could see the error. The millimetres could not: they were fitted onto the profile by
construction and a shifted assignment fits as well as a correct one.

So the page leads with the four ratios, prints the millimetres below them as a model estimate, and carries one line saying
exactly this. The empirical reason is the failure above, not a preference for one number over another.

## One scale per frame, and which value the width table uses

`shared/fixtures/frame-scale.json` owns the scale: one k per annotated frame, in pixels per millimetre, written by
`script/frame_scale.py` from the shape-selected fit and read by the page fixture check, the silhouette support script and the
assignment script. Nothing quotes a second value for the same photograph.

| frame | k px/mm | fit |
| --- | --- | --- |
| wide | 19.63 | full |
| smile3 | 23.94 | full |
| smile_annotated | 14.81 | partial |
| smile2 | 20.33 | partial |

The page's width table prints the fit's own float widths at 19.63 px/mm: 7.11, 6.90, 9.52, 9.09, 7.33, 8.00 mm. Multiplying
those by the same k gives 139.6, 135.4, 186.9, 178.4, 143.9, 157.0 pixels, and the boundary columns the silhouette work uses
are 140, 136, 186, 179, 144, 157 - a gap of up to 0.88 px, which is 0.045 mm. That gap is the fit's residual spread across the
six teeth, not a second scale: the widths are optimised jointly with k, so each one sits a few tenths of a pixel off the exact
k times its columns. `script/test_frame_scale.py` asserts the two agree within 1 px (0.05 mm) and fails if anyone introduces a
third k.

What this means for a reader: dividing a width on the page by an interval derived from the columns can differ in the second
decimal from dividing two widths on the page. Both are the same scale; the difference is smaller than the marking tolerance by
a factor of ten, and the ratios, which is what the page leads with, are unaffected because k cancels in them.

## Why the best residual does not choose the assignment

The design page's live panel scores every arrangement of a frame's candidate columns against the papers' table at that
frame's own scale, and prints the best. It is worth having the number that shows why the winner is not the answer.

On the wide frame (20261206_045504, 2544 by 3392, 29 candidate columns from 27 contact clusters):

| fit | residual | scale | widths mm |
| --- | --- | --- | --- |
| curated seven columns, the assignment on the page | 0.45 mm | 19.63 px/mm | 7.11 6.90 9.52 9.09 7.33 8.00 |
| best of 560 scored arrangements, live search | 0.40 mm | 32.73 px/mm | 7.82 6.65 8.89 9.85 6.93 7.71 |

The machine search fits the published table better than the curated assignment does, on the same photograph. That is not a
criticism of the curated set and it is not a defect in the search: a search over 560 arrangements at a free scale will always
beat one hand-checked set on residual, while knowing nothing about which column belongs to which tooth. The two fits disagree
by up to 0.6 mm on a width and by 0.15 on a ratio, and both land inside the published ranges.

So residual cannot validate an assignment. It measures how well a set of six widths can be stretched onto a profile, and a
free scale plus seven columns chosen from twenty-nine candidates is enough freedom to fit almost anything. What separates the
two is a ratio against a published band, which is why the page leads with ratios, and curation, which is why the curated
section is the one that carries the stroke distances and the clinical tags.

### The rule for what a live row may print

An uncurated arrangement may report a candidate and may not report a finding. In practice:

- A number a reader can act on as a verdict comes off an uncurated row. Stroke-to-edge distance and the "check clinically" tag
  are that kind of number, and they appear only on curated rows, where they were measured for that frame.
- A number that tells the reader how far out the candidate is stays on the row. The standard-deviation distance from the
  published mean is that kind: deleting it would make an arrangement that is 5.3 SD out look like a modest deviation from a
  band, and the reader is meant to infer from "one of nineteen arrangements" plus "5.3 SD" that the arrangement is what is
  wrong. That inference is the page working.
- The count of arrangements that fit sits above the rows, not below them, because a reader has already believed a number by
  the time they reach a footnote.

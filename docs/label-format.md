# Annotation label format (lumina-annotation-v1)

The first two entries are his own hand annotations of his own photographs, drawn in the convention
the plates already use: cyan along the cervical, red along the incisal, blue or black vertical
strokes at the contacts, one closed contour per tooth.

## Where they live

Photographs and their labels are private and are **not** in this repository: the images and the
label files sit in `/downloads/labels/<image-stem>.label.json` on the build machine. This file is
the format, and it is versioned so the set can grow without reconstructing anything.

## Format

    {
      "format": "lumina-annotation-v1",
      "source": "<image file name>",
      "annotator": "user",
      "convention": {"cervical": "cyan", "incisal": "red", "contacts": "blue or black vertical stroke"},
      "teeth": [
        {"index": 1,
         "span_px": [x0, x1],          # between two of his contact strokes
         "width_px": 133.5,
         "height_px": 133.0,           # his cyan to his red at the tooth's mid-column
         "contour_px": [[x, y], ...],  # his closed contour, his cyan then his red back
         "class": 1,                    # 1 central, 2 lateral, 3 canine, by width; null if unassigned
         "h_over_w": 0.996,
         "paper_h_over_w": 1.127,       # Abdulkarim 2025 height over width for that class
         "h_over_w_vs_paper": -0.131,
         "paper_h_mm": 9.67,
         "paper_h_sd_mm": 1.09}
      ]
    }

A tooth is the interval between two adjacent contact strokes, never the span between them: that is
the rule the plates established and his annotation follows it.

A tooth whose line could not be read is left out of `teeth` and is named in the scorer's `unread`
block rather than filled in, because a filled-in contour is a contour he did not draw.

## What the scorer reads, and what it cannot

`script/annotation_reader.py` reads his palette. His crimson is median RGB (195, 72, 75), which the
chain's own red test rejects (it requires green and blue under 60), so the reader carries its own
looser red test with `R - G > 80`, measured: at `R - G > 45` it also picks up skin and the "incisal
line" comes out at rows 332-767 on a frame whose incisal line is at 578-658.

`script/score_annotation.py` scores the chain against a label: his contact strokes against the
finder's proposed contacts, his crown height against the paper's height over width, and the chain's
own refusal on the same frame. Nothing in either script changes the measurement chain.

## His cyan is the free gingival margin, not the cervical margin

Do not read a cyan stroke as the cervical margin. He draws the visible gum line, which on his own
plates sits a median 0.81 to 1.20 mm coronal to the cervical margin, with a tail to 2 mm. A
millimetre on a 9.67 mm central crown is about ten percent of its height, and that is exactly the
offset measured: his hand gives height over width 0.996 and 1.047 for the two widest teeth against
the paper's 1.127, so 8 to 12 percent flatter, and his hand and the paper agree once the landmark
is corrected.

Two consequences, both recorded here so nobody has to rediscover them.

1. Any label he draws carries the same correction. `height_px` in this format is the height of the
   **clinical crown he can see**, not the anatomical crown, and a comparison against a paper crown
   height must either correct for the gingival offset or be reported as a visible-crown comparison.
2. The correction is a stated prior of about 1 mm, not a measurement of his gum on a given frame.
   Where a frame shows the gum clearly enough to measure the free gingival margin, measure it and
   use the measured value; otherwise say the correction is the stated one.

## The standing metric

`script/reference.py` scores the chain against every label in this set and prints, per contact, the
pixel error against his stroke (a contact counts as found within 12 px), and per tooth, his height
against the chain's height or the chain's refusal. It runs on both frames every run.

Baseline at the first commit of the harness, nothing tuned:

    image-0affac0a.jpg   chain refused, 0 of 8 contacts found, no tooth measured
    image-b78b9292.jpg   chain refused, 0 of 10 contacts found, no tooth measured

## Why the contacts are missed, measured at his own strokes

At each of his contact positions the enamel mask's thickness profile has no embrasure minimum to
find. On image-0affac0a the mask calls 49 percent of the tooth band enamel and the thickness at his
contacts reads 202 to 208 px in a band 207 px tall, so the whole crown is "enamel" and there is
nothing to dip. Only 2 of his 9 strokes even clear the finder's own prominence gate (10 percent of
band height). On image-b78b9292 the mask covers 30 percent of the band and thickness at his strokes
reads 100 to 160 px against a 211 px band; 5 of 14 strokes clear the gate. The gate is not what
fails first: the mask is.

## The shadow locator, scored against the same labels

`script/shadow.py` finds a contact by the interproximal shadow: each column's darkness against the
columns either side of it, times the fraction of the crown height that darkness persists over,
thinned by spacing and required to form a regularly spaced run. Measured, same two frames, same
12 px window:

    image-0affac0a.jpg   enamel mask 0 of 8   shadow 5 of 8   (kept 8 candidates, 3 spurious)
    image-b78b9292.jpg   enamel mask 0 of 10  shadow 6 of 10  (kept 10 candidates, 4 spurious)
    plate c4278a6f       enamel mask 3 of 3   shadow 2 of 3   (misses the midline at 594)

So the shadow is the right instrument on a phone frame and the mask is the right one on a plate,
and neither alone is enough. The shadow misses the midline contact on the plate, which is the
faintest one anatomically, and it accepts shadows outside the front teeth. The next step is one
locator that scores both signals and lets geometry vote, scored on all three frames at once, with
the plate control required to stay at 3 of 3.

Two labelled frames, one mouth, one lighting, is two examples and not a test set. 8 of 8 and 10 of
10 on them would prove nothing. A change that improves these two while leaving the plates unchanged
has learned his mouth rather than teeth.

## The facial midline is its own field

A label may carry a `facial_midline` block, drawn by him in yellow, kept strictly separate from the
dental midline because they are different lines and conflating them is the classic error in this
work. The block records his line's sampled points, its x at the incisal row, its lean from vertical,
the head roll from the interpupillary line, the model's own facial midline at the philtrum, the
dental midline stroke, and the offset between them.

Measured on the first design frame, image-de2975e7.jpg:

    his facial line x at the incisal row (row 803)      460.5 px
    dental midline, the contact between his centrals    467.0 px
    offset                                                6.5 px, 0.68 percent of image width
    interpupillary roll                                  -2.47 deg
    his line's lean from vertical                         2.19 deg
    model facial midline at the philtrum (Face Mesh)     466.0 px at row 657

Three readings, and only the first two are measurements.

1. His line leans 2.19 degrees from vertical and the interpupillary line rolls 2.47 degrees, so his
   line is perpendicular to the interpupillary line within 0.28 degrees. The lean is head tilt, not a
   deviated facial midline.
2. The offset to the dental midline is 6.5 px, about the width of his own drawn stroke. It is below
   the precision of the annotation and it is **not** a clinical finding. Telling a dentist he has a
   midline deviation from a hand-drawn line on one frame is a claim we have no business making.
3. The model's own facial midline sits within 1 px of the dental midline and about 12 px right of his
   yellow line at the same row, so his hand and the model disagree by more than his line is wide.
   Which of them is right cannot be settled on one frame. Stability across frames is the test, and it
   needs frames from more than one session.

## Contacts on a full-face design frame

The same two locators on image-de2975e7.jpg, against his ten tooth strokes (several of which cluster
and merge, so only four intervals clear the 40 px floor):

    shadow locator   6 of 10 strokes within 12 px
    enamel mask      0 of 10 (it returns a single contact, at x=431)

So a full-face design frame is as findable as a close-up by the shadow locator, which means the
design shot can do its own contact localisation and the two frames need registering only for scale,
not for the contact set. And his own working practice is to annotate the full face and design on the
smile photograph, which is what DSD does, so the two-shot design follows his hands rather than our
tooling limits.

## His own precision, measured (2026-12-06)

His instruction, which governs how these labels are used: do not trust his handwriting much, the
papers are better ground truth, his marks are a reference. So his annotations carry an error bar,
and the error bar is measured rather than assumed. Three routes, cheapest first.

1. The width of his own drawn stroke. His cervical and incisal lines are 3.0 px thick on both close
   frames. His contact strokes are much wider: median 19.0 px on image-0affac0a and 21.5 px on
   image-b78b9292, with several merged (116, 61, 59 px) and excluded from the median by inspection.
   So a contact he draws carries about +-10 px of its own width before any question of his accuracy
   arises, while a cervical or incisal line carries about +-1.5 px.
2. Repeatability across his two frames of the same mouth, on quantities that are scale free because
   the frames are at different distances. Central crown height over width reads 1.047 on
   image-0affac0a and 0.996 on image-b78b9292, a difference of 0.051, which is 8.2 px at the first
   frame's 161 px central and 6.8 px at the second's 133.5 px central. Lateral over central width
   reads 0.590 and 0.678, a difference of 0.088, or 14.2 px and 11.7 px, which is noisier because
   which tooth is the lateral is ambiguous where his strokes cluster.
3. The same photograph annotated twice. Not available yet; this is his floor directly and it is worth
   asking for when he next annotates.

The number to carry: his own repeatability is about 7 to 8 px on a crown height, and about 10 px on
a contact position, bounded by the 19 to 21 px width of the stroke he draws with. The scorer's 12 px
match window sits inside his own error bar.

Consequences, and they are rules rather than remarks.

* A score is reported as inside or outside his tolerance, not as a match or a miss. A contact found
  13 px from his stroke is not a failure of the locator.
* Nothing is tuned to reduce the error against his strokes. His strokes contain his hand; fitting
  them is fitting handwriting, not teeth.
* The papers are the arbiter. Where his marks and a paper disagree, the paper wins and the
  disagreement is recorded as his hand, as the 8 to 12 percent height difference resolved once the
  gingival landmark was corrected. Where two papers disagree, both are reported and we say which we
  followed.
* The plate control is the regression guard. If a change moves the found contacts away from where he
  drew them by more than his tolerance, that is a real fault; if it lands inside the width of his own
  stroke, it is not a difference worth reporting.

## One locator, both signals, geometry voting (2026-12-06)

`script/shadow.py::locate` scores the shadow and the enamel-thickness minimum together, each
normalised by its own 95th percentile in that frame, then accepts only a chain of contacts whose
spacings stay inside a tooth's plausible range. The midline is placed as the symmetry axis between
the outermost accepted contacts.

    plate c4278a6f     contacts 261, 594, 923, 1136 against truth 260, 594, 922   (3 of 3, one spurious)
                       midline 595 against truth 594                              (1 px)
    image-0affac0a     5 of 8 of his strokes inside 12 px    midline 375, wrong
    image-b78b9292     6 of 10                               midline 235, wrong
    image-de2975e7     4 of 6                                midline 388, wrong against his 467

So the combined locator keeps the plate at 3 of 3 with one extra contact at 1136 that the gate did
not reject, and holds the phone frames at five, six and four. The symmetry midline is exact on the
plate, 1 px from the truth, and wrong on all three phone frames, because there the band carries lip,
cheek and beard and his smile is canted, so the axis of symmetry of the band is not the dental
midline. It is usable where the crowns are the dominant content of the band and not otherwise, and
that is the same regime boundary the whole chain has: close-up yes, portrait no.

## The band as a tooth-coloured region, and where it works (2026-12-06)

`script/tooth_region.py` defines the band by colour and connectivity rather than by rows: per pixel
high value, low saturation, hue in the white-to-yellow range; the largest connected component's
bounding box is the band. The saturation and value cuts are this frame's own percentiles.

    plate c4278a6f   accepted  coverage 21.5 percent  largest region 76 percent  border 0.00  bbox 268-922 x 176-501
    image-0affac0a   refused   coverage 1.6 percent   purity 0.35
    image-b78b9292   refused   coverage 0.7 percent   purity 0.13
    image-de2975e7   refused   coverage 12.7 percent  purity 0.60, largest region a bright corner
    image-d3384b8b   refused   coverage 1.4 percent   purity 0.34
    image-e8bf96e4   refused   coverage 0.6 percent   purity 0.11, largest region the bottom edge
    image-5a6a0b05   refused   coverage 0.8 percent   purity 0.21, largest region the bottom-left corner

So colour plus connectivity works where the crowns fill the frame and fails where the frame carries the
face, which is the same operating boundary the row band had, and the difference is that this one refuses
instead of returning a forehead. The cause is the normalisation, not the colour test: the cuts are the
whole frame's percentiles, and on his frames beard, skin and shadow dominate, so the 35th percentile of
saturation sits low and the tooth test becomes far stricter than enamel needs. The frame's photometry is
not the mouth's photometry. A mouth-sized region for the cuts, or absolute cuts in a colour space where
low saturation and a white-to-yellow hue are physical, are the two candidate fixes, neither measured yet.

## What his four frames can and cannot say about his precision (2026-12-06)

Central crown height over width, per frame, nothing pooled: 0affac0a 1.047 and 1.044; b78b9292 0.996
and 0.397; de2975e7 0.705 and 0.453; 5a6a0b05 0.831 and 0.981. The 0.397 is a 119.5 px wide tooth
given a 47.5 px height, and his two centrals inside one frame agree to 0.003, so the spread is the
reader pairing his red segment to the wrong cyan segment where the incisal line is partly drawn, not
his hand. Crown height repeatability therefore cannot be estimated from these frames.

Tooth width as a fraction of the frame's widest tooth repeats to about 2 percent on the first tooth and
9 percent on the second (5a6a0b05 0.451, 0.730, 0.991, 1.000 against de2975e7 0.449, 0.667, 0.573,
1.000). The central-to-central ratio is 1.41, 1.12, 1.50 and 1.01 across the four frames, and the
interval count changes with distance (six, five, four, four), so stroke pairing is the dominant error.
The contact tolerance stays at about 10 px, and it cannot be sharpened across frames until the pairing
is fixed.

Locator on the fourth frame, band from his own ink rows: contacts 181, 265, 346, 455, 562, 638, 686, 739
against his 225, 275.5, 354, 460.5, 568, so 4 of 5 inside 12 px and the miss is his 225 found at 265.
Midline 320 at correlation 0.658, wrong against his 460.5.

Bug fixed the same run: the thinning step rebuilt a candidate without its two per-signal scores, which
raised as soon as two candidates fell inside the minimum spacing. It fires only on a crowded frame, and
the fourth frame is one; the four earlier frames are unchanged by the fix.

## Reader 2: pairing, truncation and merged intervals (2026-12-06)

A red segment pairs only with the cyan segment between the same two contact strokes, and his blue and
black strokes are first clustered into one contact because they bracket one embrasure. A line must
cover 35 percent of the tooth's own columns or the tooth is unreadable and dropped with its reason. An
interval wider than 1.45 times the frame's own median tooth width is flagged as two teeth with a
missing contact stroke.

    image-0affac0a  6 teeth, 1 merged, 2 intervals under the floor
    image-5a6a0b05  4 teeth, 1 interval refused (cervical line covers 1 percent of its columns, no incisal line)
    image-b78b9292  6 teeth, 2 merged, 2 intervals refused, 1 under the floor
    image-de2975e7  4 teeth, 1 merged, 2 intervals refused, 1 under the floor

His precision after the fix, nothing pooled. One tooth seen in two frames: 78.5 px wide with a 73.5 px
height in 5a6a0b05, and 78.0 px wide with a 51.0 px height in de2975e7. Widths agree to 0.6 percent,
heights differ by 44 percent. So his widths repeat to about one percent and his heights do not repeat:
his incisal line is drawn at the incisal edge in one frame and above it in another. The contact
tolerance stays at about 10 px; there is no height tolerance to report, and for height the papers are
the arbiter.

## Absolute cuts from the plate, and why they do not transfer (2026-12-06)

Enamel measured on the plate inside its three known contacts, Lab, L on 0 to 255: lightness 138 or
above, chroma 13.4 or below, hue 11 to 90 degrees. Plate with those cuts: coverage 27.7 percent, purity
0.65, border 0.00, bbox 240-923 x 108-505, bracketing his contacts at 260, 594 and 922.

    image-0affac0a  coverage 2.3 percent   purity 0.62  bbox 548-888 x 379-546   on the teeth
    image-5a6a0b05  coverage 3.7 percent   purity 0.56  bbox 236-567 x 0-335     the top of the frame
    image-b78b9292  coverage 0.7 percent   purity 0.19  bbox 150-311 x 0-145     the top of the frame
    image-de2975e7  coverage 11.8 percent  purity 0.75  bbox 0-447 x 0-681       a bright corner
    image-d3384b8b  coverage 3.8 percent   purity 0.54  bbox 240-567 x 0-335     the top of the frame
    image-e8bf96e4  coverage 0.8 percent   purity 0.19  bbox 156-312 x 0-152     the top of the frame

So they transfer to one frame of five. On the plate enamel is essentially neutral white, lightness 220
with chroma 3.6; on his frames his lit forehead is equally neutral and brighter. Colour alone cannot
separate enamel from lit skin, because what separates them is not colour but that enamel is inside a
mouth and bounded by lips. The next route is the inner-lip contour from Face Mesh as the mouth region
with the colour test run inside it, or per-frame white balance from a neutral reference, and neither is
built yet.

## The crown row proposes the band, and it does not improve the contacts (2026-12-06)

`script/crown_row.py` inverts the order: tooth-coloured pixels from the plate's absolute cuts, joined
along the row, largest region that is wider than it is tall and does not run off the frame, and that
region's own rows are the band. It accepts eight of nine frames and takes the plate's whole frame as its
region (area 0.437, aspect 2.96), so on a plate it is too loose and the ink band stays the band there.

Same contact list, both bands, his contacts from reader 2's clusters:

    frame             ink-row band        crown-row band
    0affac0a          6 of 9, mid 375     6 of 9, mid 376
    5a6a0b05          4 of 6,  mid 320    4 of 6,  mid 306
    b78b9292          4 of 10, mid 235    3 of 10, mid 327
    de2975e7          3 of 8,  mid 388    3 of 8,  mid 386

So the band is not what limits these four frames: finding the crown row changes nothing on three and
loses one on the fourth, and the midline is wrong on all four either way. The mouth region matters for the
frames where the old band was a forehead and the chain found nothing, not for these.

And the denominators changed with reader 2: his contacts are now clusters, so 0affac0a has 9, 5a6a0b05
6, b78b9292 10 and de2975e7 8. The earlier 5 of 8, 6 of 10 and 4 of 6 were against raw strokes and are
not comparable; the numbers to carry forward are the ones above.

## The midline with the smile allowed to be canted (2026-12-06)

A vertical mirror search cannot find the axis of a canted smile, and his are canted. `midline_tilted`
shears the band over plus or minus 12 degrees and detrends the column profile so a lighting gradient
cannot pass for symmetry.

    frame             axis   tilt   correlation   truth   difference
    plate c4278a6f     596    1.0      0.848        594      +2
    image-0affac0a     747    3.0      0.574        687     +60
    image-5a6a0b05     543   -3.0      0.803      460.5     +82
    image-b78b9292     487    1.0      0.768      567.2     -80
    image-de2975e7     454    2.0      0.765        467     -13

Allowing the tilt moves his frames from 79 to 332 px wrong to 13 to 82 px wrong, and the plate stays at
2 px. So the cant was part of it and is not the whole of it: the axis is still outside tolerance on three
of his four frames. The remaining cause is that the band's dominant content is not the crowns. Gum, lip
and beard are symmetric about the face, so the best correlation in the band is the face's axis and not
the teeth's, which is the same statement as before with the tilt removed as an excuse.

## Four frames at full resolution, against the same four at 1280 (2026-12-06)

He sent four of his own photographs at native resolution, 2212x1659, 1659x2212 and 2544x3392, where the
tooth row carries 810 to 1280 px and a central sits at about 170 to 275 px. Scored against the contacts
that bound his own readable teeth, reader-2 clusters, nothing tuned:

    frame                        native              at 1280 long side
    smile_annotated-e08a287e     6 of 8   mid 663     5 of 7   mid 377
    smile3_annotated-067fb4df    5 of 13  mid 404     2 of 5   mid 234
    smile2_annotated-faa05d5a    5 of 6   mid 512     4 of 5   mid 319
    20261206_045504-33e2ed72     4 of 11  mid 1030    3 of 4   mid 388

Native is equal or better in absolute contact hits on four of four and a wash or worse in pass rate per
contact, because his strokes resolve into more clusters as resolution rises. So tooth pixel count buys a
little and does not change the character of the failure, and the chain misses a third to two thirds of
his contacts at 170 to 275 px, above the 131 px floor where the finder holds on a plate.

The midline truth beside those numbers is derived, not drawn: the contact shared by the two widest
adjacent readable teeth. It picks a canine on at least one frame, so the column shows that the locator's
axis moves with resolution and disagrees with his; it is not a measured error until his dental midline is
named on a frame.

## The per-tooth millimetre figure (2026-12-06)

1796282642668-6a1622b1.jpg, 800x533, is a DSD-style presentation figure: six upper anteriors traced with
white per-tooth contours over a real dentition, a vertical midline, and under each tooth a tan scale bar
marked 5 at the middle and 10 at the end, labelled 1 mm. Four of the six bars separate by colour and
measure 64, 95, 98 and 64 px. A 1.53 spread means they are not one global scale: each bar is drawn to its
own tooth, so the figure is a per-tooth millimetre standard and not a picture with a ruler in it.

It can serve as width ground truth with two conditions: the bars are overlays, so what they measure is the
drawn contour, which puts the figure at a paper's standing and not a patient's measurement; and its
calibration is unverifiable from the image, so each contour width divided by its own bar must give a
mesiodistal width inside the papers' ranges (central 8.5 to 9.5 mm, lateral 6.5 to 7.5, canine 7.5 to 8.5)
before it sets anything.

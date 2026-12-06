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

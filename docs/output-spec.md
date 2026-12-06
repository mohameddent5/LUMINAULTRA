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

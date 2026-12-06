# What a finished page carries

Written from the clinician's own analysis set he sent on 29 November, which he named as the level he will
not go below. Another clinician's design is a target for **form** and an operator's tracing, not a
measurement standard: no number is taken from these pages, and every millimetre this app prints comes from
the papers' ranges held against the patient's own teeth.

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

## The rulers in these pages, and why they are not a scale source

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

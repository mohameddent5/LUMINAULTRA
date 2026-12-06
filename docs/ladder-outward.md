# The ladder outward from the measured central

Status: measurement only, not yet wired into the API or the page. Written from the plates, not from
the literature's expectations.

## What the ladder is for

On a frontal close-up the contact finder returns the two interproximal contacts beside the midline and
little else. The measured set is therefore nearly all centrals: two teeth, when a smile is six to eight.
The ladder takes the measured central as its anchor and uses the paper's proportions to say where the
next tooth's distal contact should be, then confirms or refuses a contact locally, in a window around
that prediction.

Two ratio sets are carried because the literature gives two different quantities:

| set | lateral / central | canine / central | what it describes |
|---|---|---|---|
| perceived (golden proportion) | 0.62 | 0.51 | visible widths in a frontal smile, i.e. a projection |
| anatomical (crown table, `CROWN_MM`) | 0.78 | 0.90 | mesiodistal widths, i.e. the tooth itself |

A photograph is a projection, so the perceived ratios are the ones that should land on a contact in it.
Which set actually lands is a question for the plates, and both are run.

## The one search parameter, and why it is not a threshold of ours

The finder's neighbourhoods are fixed in pixels (about +-55 px for the enamel-thickness dip), so on a
close-up plate the same contact is seen differently at different crop widths. On `c4278a6f` the left
lateral's contact at x=35 is found on crops of 0.15 to 0.30 of the central's width, lost on 0.40, and
never proposed by the full-frame run. A single crop width would be an arbitrary cut dressed as anatomy.

So confirmation runs at five crop widths (0.15, 0.20, 0.25, 0.30, 0.40 of the central's apparent width),
at native scale, and a candidate is accepted only when at least two of them agree within 0.05 of the
central's width. A single-crop hit is reported as unstable and refused.

Two guards, both from the brief:

- a predicted contact whose acceptance window falls outside the frame is an **exclusion**, never an
  extrapolation;
- a window with no stable candidate means the tooth is **present but unmeasured**, never invented.

The frame-edge question was tested rather than assumed: the plate was reflect-padded by 160 px on the
left so no crop contained the frame's own edge, and the contact at x=35 survived at all three crop
widths on `c4278a6f` and `ex6x`. It is not an edge artefact. On `ex5x` the left contact at x=42 survived
one crop width only and is refused as unstable.

## Results, perceived ratio (0.62 / 0.51)

| plate | contacts found | teeth recovered | tooth | span px | offset from prediction | measured as fraction of central | crown h/w vs paper 1.21 |
|---|---|---|---|---|---|---|---|
| c4278a6f | 3 | 1 | left lateral | 35-260 (225 px) | -17.9 px (-0.05 w) | 0.67 | 1.27 (+0.06, +0.3 sd) |
| ex5x | 3 | 1 | right lateral | 924-1133 (209 px) | +3.8 px (+0.01 w) | 0.63 | 1.13 (-0.09, -0.5 sd) |
| ex6x | 3 | 1 | left lateral | 35-260 (225 px) | -17.9 px (-0.05 w) | 0.67 | 1.27 (+0.06, +0.3 sd) |
| 3ec67f9a | 3 | 0 | - | - | - | - | - |

Canines: refused on all four plates. On every plate the canine's predicted contact falls outside the
frame (the frame ends before it), so no search was made. That is an exclusion, not a failure of the
finder: these plates are cropped at the canines.

## Results, anatomical ratio (0.78 / 0.90)

One tooth recovered in total, and it is the same contact the perceived set found on `ex5x`, placed
49.2 px (-0.15 w) from its anatomical prediction. Everywhere else the anatomical prediction leaves the
frame or finds nothing. On these plates the anatomical ratios overshoot: the projected widths of the
teeth next to the central are closer to the golden proportion than to the crown table's mesiodistal
widths, which is what a projection does.

**Contacts disagreeing with the prediction by more than about a tenth of a tooth width: one**, the
`ex5x` right lateral under the anatomical ratio at 0.15 w. Under the perceived ratio nothing disagrees
by more than 0.05 w.

## Do the recovered teeth agree with the paper's height ratio?

Both recovered laterals were checked against the paper's height/width for the lateral class
(1.214, sd 0.182 from the crown table's own spread):

- c4278a6f and ex6x: 1.27, i.e. +0.3 sd inside the spread;
- ex5x: 1.13, i.e. -0.5 sd inside the spread.

Both inside one standard deviation of the paper's own spread, so the recovered tooth is a lateral in
proportion as well as in position. What they are not is the paper's lateral in millimetres: 5.83 mm and
5.50 mm against the table's 6.69 mm (0.87 and 0.82 of it), with heights 7.41 mm and 6.22 mm against
8.12 mm. That is consistent with the tooth sitting at the edge of a projected frame, and it is a
recorded difference, not something to adjust.

## What is not claimed

- x=35 on `c4278a6f` and `ex6x` is a contact the finder finds stably; that it is the anatomical distal
  contact of the lateral is not established by the finder alone.
- No canine was recovered on any plate. The ladder currently adds laterals only, and only on three of
  four plates.
- 3ec67f9a recovers nothing: both predictions land in windows where no contact survives the stability
  test. Reported as present but unmeasured, per the brief.
- The recovered tooth's height uses the contiguous enamel run over the recovered span, the same
  function the two centrals use; it is a projection height, not a mesiodistal one.

## The five face-distance photographs: would the ladder have found anything?

No, and the reason is the anchor rather than the frame.

| photograph | contacts found | anchor | verdict |
|---|---|---|---|
| image-8da56a4c.jpg | 0 | none | no anchor, so nothing to ladder from |
| image-adefee80.jpg | 2 | 21 px | under the 40 px floor; 1.9x more magnification needed before the ladder has an anchor |
| image-3b8772ff.jpg | 0 | none | no anchor |
| image-27fdc893.jpg | 0 | none | no anchor |
| image-f0805b96.jpg | 0 | none | no anchor |

The predictions themselves would have fallen inside the frame on the one photograph that had any
contacts (lateral and canine at 806/795 under the perceived set), so the frame guard is not what stops
the ladder at face distance. The anchor is: at this distance the central's projected width is 21 px,
below the 40 px floor where 0.3 mm cannot be represented. Had the teeth been large enough, the ladder
would have run; at face distance there is nothing to anchor it to.

## The input specification is part of the product

The chain refuses well and measures rarely, and the reason is the input rather than the maths. So the
photograph it needs is written down as a requirement, in the words used with a patient, and it sits at
the top of the page before the drop zone:

- **Retracted.** Lip held clear, or a retractor, so the gum line of the tooth to be measured is in the
  picture.
- **The upper front teeth fill the frame**, canine to canine, with a little margin around them.
- **Square on.** Camera level with the teeth, not from below and not from the side; a view from below
  swaps the incisal edge and the gum line.
- **One tooth's cervical margin and incisal edge in the same frame.** That pair is what a crown height is.
- **Something of known size in the frame**: a periodontal probe, a coin, a ruler. Without it the
  proportions and the left-right difference are still measured, but every millimetre is a paper
  millimetre.
- **A filled, heavily stained or calculus-covered gum line cannot be measured from a photograph.** Shoot
  a different tooth, or clean that one first. A cavity is not a short tooth.

A smile photograph is still useful, as the design input; the product is the two photographs, not one.

## The cervical-third threshold, recorded as provisional

The line between "enamel at the cervical third" and "material at the cervical third" is 0.60 of the
cervical third called enamel by the enamel mask. It is provisional, on eight teeth:

| plate | tooth span | cervical third enamel | verdict |
|---|---|---|---|
| 3ec67f9a | 319-562 | 0.44 | refused: material |
| 3ec67f9a | 146-319 | 0.30 | refused: material |
| c4278a6f | 260-594 | 0.83 | height reported |
| c4278a6f | 594-922 | 0.75 | height reported |
| ex5x | 267-593 | 0.70 | height reported |
| ex5x | 593-924 | 0.83 | height reported |
| ex6x | 260-594 | 0.83 | height reported |
| ex6x | 594-922 | 0.75 | height reported |

The gap is 0.44 to 0.70. The threshold moves only if a plate fails that a dentist says should pass, never
to make a plate pass.

## Can a recovered tooth have a margin drawn?

Tried, and the answer is not yet. The centrals' constrained scallop fit (zenith at 0.375 of the width,
exponent fitted) runs on a recovered lateral and its numbers are in the response as `margin_attempt`:

| plate | side | columns measured / confident | residual | exponent | height from the curve vs the contiguous run |
|---|---|---|---|---|---|
| c4278a6f | left | 226 / 180 | 31.8 px | 3.00 (at the search bound) | 289.6 px vs 286.0 px |
| ex6x | left | 226 / 184 | 26.7 px | 3.00 (at the search bound) | 286.4 px vs 286.0 px |
| ex5x | right | 210 / 167 | does not converge | - | - |

The centrals' residuals are 3.4 to 10.1 px on the same plates, so the fit on a recovered tooth is three
to ten times worse and its exponent sits on the bound: it is not a margin that can be drawn. So
`margin_drawn` stays false and the tooth keeps its bracket. What the attempt does give is a second,
independent height estimator, and it agrees with the contiguous enamel run to within 1% on the two
plates where it ran. That is worth keeping even though the curve is not.

## Why the perceived set is the locator and the anatomical set is the sizer

The golden proportion is a photographic rule: it describes how widths appear in a two-dimensional
projection. The crown table is an anatomical rule: it describes real mesiodistal width. So the app
locates with the photographic rule and sizes with the anatomical one, and says which rule is doing
which. That is not a compromise between two papers, it is each paper doing the job it was written for,
and it is exactly the difference between a photograph and a mouth.

Worth recording as a finding: on his plates the recovered laterals measure 0.67, 0.63 and 0.67 of the
central's apparent width against the golden 0.62, so the first time the ladder was tested against real
plates it held within a twentieth of the ratio. Three teeth is not a calibration and nothing was tuned
to it.

The honest sentence: **a lateral on three plates of four, never a canine, nothing on the fourth, on a
cropped set. Partial, not working.**

## Wired into the interface (API 1.2.0)

`POST /api/v1/contour` now carries a `ladder` object, and the page shows it:

- a confirmed tooth is shown as a measured tooth with its own provenance: the span, the width, how many
  crop widths confirmed the contact, the crown height against the paper's, and the note that no margin
  is drawn on a recovered tooth yet;
- `present_but_unmeasured` says the tooth should be there and nothing held up across search scales,
  with what to do about it;
- `not_in_frame` says the photograph ends before the tooth's contact: shoot wider, canine to canine in
  the frame. A missing canine because the photograph is cropped is not the same as a missing canine
  because the search failed, and he has to be able to tell those apart from the message alone;
- `not_reached` says the walk stopped at the tooth before it, because each tooth is placed from the
  contact of the one before it.

Direction is a parameter of the walk, not a special case: a walk is (anchor contact, sign, steps) where
a step is (name, ratio). Inward is the same walk with the sign flipped and the step list reversed,
which is how the contralateral tooth closes a pair. The other arch is the same walk with the band and
the incisal direction swapped; what is missing for it is finding the lower band, not the walk.

Also fixed on the way: 43 scripts in `script/` put `/tmp` at the front of `sys.path`, a leftover from
where they were developed, so a clean clone imported whatever happened to be in `/tmp` instead of the
repo's own modules. They now resolve their own directory, and `enamel_band.py` and `finder4.py`, which
the chain imports, are in the repo.

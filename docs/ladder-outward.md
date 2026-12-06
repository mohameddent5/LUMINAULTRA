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

## Next

Wiring this into the API and the page: each side's lateral reported as either a recovered span with its
offset and height check, or a named refusal (out of frame / present but unmeasured / unstable). The
refusals are the useful half of this at present, since only three plates of four recover one lateral.

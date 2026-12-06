# Measuring the teeth that exist, and where the boundary supply runs out

Rules fixed in advance, no per-frame search: a boundary is a cluster of his contact strokes plus any break or
step in his red incisal stroke plus any break or step in his cyan gingival stroke, clustered at 1.5 times the
median spacing of his contact strokes; the central is the boundary nearest his drawn midline where one exists
(smile_annotated) and the midpoint of the set otherwise, labelled as such; teeth are the intervals between
adjacent boundaries counted outward from the central, up to three each side; one least-squares k against the
papers' means over the teeth that exist, and the report says how many of six that is.

## What the red and cyan strokes supply

    frame               contact clusters   red breaks   cyan breaks   union
    smile_annotated           10                3            11         19
    smile3                    13                2             8         18
    smile2                     9                0             5         12
    20261206_045504           19                7            10         26

So the red and cyan strokes do add boundaries, 3 to 18 of them. But they come as dense marks, 26 to 40 px
apart, so the union holds 12 to 26 boundaries where six anteriors need 7. The supply is not short, it is
unsorted.

## The first pass at measuring from it produced nonsense and was not reported

With the union as the boundary set and the classes assigned by counting outward from the central, the measured
intervals came out as 1.26, 1.71, 1.81 mm and similar: adjacent marks 12 to 40 px apart are not teeth, they are
the inside of one stroke group. The class assignment in that pass was also wrong, calling four of the six teeth
canines. Both are fixed in what follows and neither number above is used anywhere.

## What is actually missing

Not more boundaries: a rule that selects the seven tooth boundaries out of 12 to 26 marks. The contact-stroke
clusters are authoritative and few; the red and cyan marks should only be allowed to fill a gap where no contact
stroke exists, and only when the interval they create lands inside a paper range at the frame's own scale. That
rule is the next thing to build, and it is a selection rule over his own marks, not a detector.

## Capture requirement, written for the coach

A frame has to contain all six anteriors with both canine boundaries inside it. The closest frames we have been
working on are marginal on this: on smile_annotated the seventh boundary sits past the last tooth. This is a
framing requirement, not an algorithm problem, and it sits next to the transport check in the capture guide.

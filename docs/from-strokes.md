# Measuring from his strokes only: the path is built, the boundary sets are not complete

The pivot: his strokes are the input, not a scored output. Blue and black are contacts, cyan the free gingival
margin, red the incisal edge. No mask, no band, no detector in this path. script/from_strokes.py.

Method: cluster the contact strokes into embrasure boundaries (two strokes bracketing one embrasure sit 1.3 to
1.8 mm apart), take a run of seven boundaries as the six anteriors, fit one scale k by least squares against the
papers' means (central 9.0, lateral 7.0, canine 8.0 mm), and check each width against its range. The gap and the
choice of the six-tooth run are searched, and the run reported is the one that puts the most teeth inside the
papers' ranges with the smallest residual, so the numbers below are the best case for each frame.

    frame                gap   boundaries   central x    k px/mm   six widths in mm                        inside  rms mm
    smile_annotated       95        7           1186      27.77    8.26 6.57 9.97 7.13 7.06 9.07          3/6    0.99
    smile3_annotated      35        8            917      23.75   12.94 11.61 9.08 7.58 4.35 2.86          1/6    3.68
    smile2_annotated      60        8            796      19.78    4.79 6.49 9.30 9.20 6.04 11.93         2/6    2.12
    20261206_045504       25       15           1226      18.70    5.91 7.81 10.13 11.45 7.11 5.25        1/6    1.82

No frame produces six teeth inside the papers' ranges, so the frame-to-frame spread of the millimetre widths
cannot be computed yet. That was to be the headline and it is not available.

The best case, smile_annotated, is 3 of 6 inside at k 27.77 px/mm, and its failure is visible rather than
numeric: the widths pair as canine, lateral, central on the left (8.26, 6.57, 9.97) and lateral, lateral, canine
on the right (7.13, 7.06, 9.07), which is not a symmetric set, and the seventh boundary sits off the teeth
entirely. So on that frame his strokes do not bound six anteriors: a boundary is missing on the right and one
mark lies outside the teeth. smile3 and the wide frame fail the same way with different numbers.

## What this means

The measurement path works in pixels: boundaries, intervals, the scale fit and the per-tooth residual all run,
and the scale is fitted the settled way, one k per frame against the papers. What fails is the completeness of
the boundary set, not the measuring.

Two ways forward, and they are not exclusive:
1. His strokes have to cover all seven boundaries of the six anteriors on a frame. That is an annotation
   requirement, it is his hand, and it is a note for him rather than something the build can fix.
2. The detector fills the missing boundaries. That is exactly the demoted role: it proposes, he corrects, and
   nothing it produces is ever the sole source of a number. The gap measured here is the size of the job it has.

## Direction, written down

The detector does not disappear, it is demoted to a pre-fill: it proposes contacts, he corrects them, and no
number is ever sourced from it alone. Every correction is a labelled pair, and that is how the model he wants
gets trained.

## Per-boundary image test, all four annotated frames (2026-12-06)

For every selected boundary, the distance from his stroke to the nearest local luminance minimum, searched in +-25 px and
restricted to local minima so a row cannot win by landing on the window edge, converted at each frame's own fitted scale.
Produced by `script/silhouette.py`; the pooled summary the page reads is `shared/fixtures/silhouette-support.json`.

| frame | boundary | px | mm |
| --- | --- | --- | --- |
| wide | canine L distal | 12 | 0.61 |
| wide | canine L/lateral L | 16 | 0.82 |
| wide | lateral L/central L | 9 | 0.46 |
| wide | central midline | 22 | 1.12 |
| wide | central R/lateral R | 23 | 1.17 |
| wide | lateral R/canine R | 24 | 1.22 |
| wide | canine R distal | 5 | 0.26 |
| smile3 | canine L distal | 18 | 0.75 |
| smile3 | canine L/lateral L | 10 | 0.42 |
| smile3 | lateral L/central L | 16 | 0.67 |
| smile3 | central midline | 22 | 0.92 |
| smile3 | central R/lateral R | 23 | 0.96 |
| smile3 | lateral R/canine R | 10 | 0.42 |
| smile3 | canine R distal | 23 | 0.96 |
| smile_annotated | canine L distal | 19 | 1.28 |
| smile_annotated | canine L/lateral L | 8 | 0.54 |
| smile_annotated | lateral L/central L | 3 | 0.20 |
| smile_annotated | central midline | none | none |
| smile_annotated | central R/lateral R | 5 | 0.34 |
| smile2 | canine L/lateral L | 14 | 0.69 |
| smile2 | lateral L/central L | 3 | 0.15 |
| smile2 | central R/lateral R | 11 | 0.54 |

## The labels in this table are under investigation on three of the four frames

The six names above are assigned by position in each frame's boundary set: index 0 is called the canine L distal edge, index 1
the canine L/lateral L contact, and so on to index 6, the canine R distal edge. That mapping assumes every set starts at a
canine's distal edge and covers exactly six teeth. The widths say it does not hold on three of the four frames.

Measured widths per interval, in millimetres at each frame's own k:

| frame | w0 | w1 | w2 | w3 | w4 | w5 |
| --- | --- | --- | --- | --- | --- | --- |
| wide | 7.13 (canine L) | 6.93 (lateral L) | 9.48 (central L) | 9.12 (central R) | 7.34 (lateral R) | 8.00 (canine R) |
| smile3 | 6.85 | 9.48 | 9.19 | 8.02 | 7.69 | 7.27 |
| smile_annotated | 6.75 | 10.53 | 7.02 | 7.77 | - | - |
| smile2 | 9.05 | 8.95 | - | - | - | - |

The two widest intervals are the centrals in every published band and in the wide frame. On smile3 the two widest are w1 and
w2, not w2 and w3, so the whole width pattern sits one interval to the left of where the names put it. On smile_annotated
w1 is 10.53 mm, wider than any central should be next to a 6.75 mm neighbour. On smile2 only two intervals exist and both are
about 9 mm, so the pair cannot be a lateral next to a central.

The reading consistent with the widths, stated as a hypothesis and not as a settled fact: on smile3 the set begins at the
canine L/lateral L contact rather than at the canine L distal edge, so its intervals are lateral L 6.85, central L 9.48,
central R 9.19, lateral R 8.02, canine R 7.69, and one more interval past the canine. On the wide frame the mapping does hold:
7.13, 6.93, 9.48, 9.12, 7.34, 8.00 is canine, lateral, central, central, lateral, canine, and 7.13 mm for the canine L is
printed as a minimum because it carries the width table's lower bound.

What this costs, stated plainly. The per-boundary pixel distances above are measurements of the pixels and stand whatever the
names are. The canine/lateral split is not: the pooled medians of 0.69 mm for canines (n 9) and 0.44 mm for laterals (n 6)
divide boundaries by those names, so three quarters of the canines in that pool are boundaries of some other tooth. Those
pooled medians are withdrawn. What is left is the wide frame, where the names hold: canine-related boundaries 0.26, 0.61 and
0.82 mm (median 0.61, n 3) and lateral-related boundaries 0.46 and 1.22 mm (median 0.84, n 2). On that frame the distance does
not separate the two classes at all, so it is not used as evidence about the teeth anywhere on the design page.

The frame-level comparison in the previous paragraph ("the canine median exceeds the lateral median on three of the four
frames") is withdrawn for the same reason. Fixing it needs a per-frame assignment that reads each boundary's own geometry -
the two widest intervals are the centrals, and the neighbours are lateral, canine, then premolar - instead of a fixed index.

## The re-assignment the widths support, run on all four frames

`script/assign_teeth.py` assigns names from interval widths alone: the two widest adjacent intervals are the centrals, their
neighbours the laterals, the next outward the canines, and anything past a canine is printed as unknown. Nothing in the
assignment looks at a ratio; the ratios are printed after it, as the check.

| frame | intervals as assigned | ratios |
| --- | --- | --- |
| wide | canine L 7.13, lateral L 6.93, central L 9.48, central R 9.12, lateral R 7.34, canine R 8.00 | lateral L/central L 0.731 (+0.2 SD), lateral R/central R 0.805 (+1.4), canine L/lateral L 1.029 (+1.8), canine R/lateral R 1.090 (+2.2) |
| smile3 | lateral L 6.85, central L 9.48, central R 9.19, lateral R 8.02, canine R 7.69, unknown interval 7.27 | lateral L/central L 0.723 (+0.0), lateral R/central R 0.873 (+2.5), canine R/lateral R 0.959 (+1.2) |
| smile_annotated | lateral L 6.75, central L 10.53, central R 7.02, lateral R 7.77 | lateral L/central L 0.641 (-1.3), lateral R/central R 1.107 (+6.4) |
| smile2 | central L 9.05, central R 8.95 | none: no lateral in the set |

The rule reproduces the wide frame's names exactly, which is the check that it is not inventing an assignment. It gives
smile3 a reading whose first ratio lands on the published band to a tenth of a standard deviation, which is the same evidence
that identified the shift in the first place, so smile3's reading is corroborated and not independent.

smile_annotated is not resolved by re-assignment. Four intervals cannot hold two laterals and two centrals plus their
neighbours, and the rule's best central pair leaves a lateral wider than a central by 6.4 SD. The likeliest reading is that
the 10.53 mm interval is two teeth whose contact was not marked, but that is a guess and it is named as one. The frame is
excluded from any ratio statement until someone reads its plate again.

smile2 holds two intervals of about 9 mm each: the two centrals with no laterals in the set. It supports no ratio and is
excluded from the same statements.

So of four frames, one is sound as originally labelled (wide), one is sound after a one-tooth shift (smile3, with its right
canine ratio at +1.2 SD and its right lateral ratio at +2.5 SD), and two support no ratio at all. Any statement of the form
"N of M frames" is a statement about two frames, and the design page carries no such line.

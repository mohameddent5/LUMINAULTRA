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

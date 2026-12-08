# Edge support as the identity check

The identity check compared each traced outline with the design's own proposal polygon. That can only agree with itself: when the
finder places the whole row off the crowns, the outline and the proposal are wrong together and both pass. Edge support asks the
photo instead.

**Operator, stated with the number it produces.** Sobel gradient magnitude on the luma channel, normalised by 4, an edge at or
above 40, and a chamfer 3-4 distance field from every pixel to the nearest edge pixel. Each contour is resampled to 120 evenly
spaced samples so a dense stretch cannot outvote a sparse one, and the report is the fraction of samples within a tolerance plus
the median distance, in pixels at the canvas's own resolution. `client/src/lib/edgeSupport.ts`; the node test is
`script/test-edgesupport.ts`.

**The check separates, on a fixture where the truth is known.** A bright rectangle on a dark field: a contour on its border scores
1.00 within 3 px (median 0), the same contour shifted 20 px on both axes scores 0.05 (median 19). The test asserts the gap, not one
side of it.

**On clinical-sample, build 25e5899, the finder's own contours, 1572x735:**

| tooth | within 2 px | within 3 px | within 5 px | within 8 px | median px |
| --- | --- | --- | --- | --- | --- |
| 13 | 0.29 | 0.33 | 0.39 | 0.45 | 10.9 |
| 12 | 0.38 | 0.43 | 0.49 | 0.55 | 5.4 |
| 11 | 0.59 | 0.62 | 0.69 | 0.75 | 2.0 |
| 21 | 0.68 | 0.71 | 0.78 | 0.83 | 1.0 |
| 22 | 0.15 | 0.18 | 0.31 | 0.47 | 9.2 |
| 23 | 0.07 | 0.07 | 0.10 | 0.18 | 25.0 |
| 14 | 0.28 | 0.35 | 0.40 | 0.48 | 9.4 |

**Verdict: this does not falsify 11 and 21, so the check is not yet right.** The falsification asked for was that the current
finder placement comes out unverified on 11 and 21. It does not: those two are the best-supported contours on the frame (median 1
to 2 px, 62 to 71 percent within 3 px), while the canines and the laterals are the poorly supported ones. A tolerance that fails
11 and 21 would have to be above 0.71, which would pass almost nothing, so no tolerance on this table separates a wrong placement
from a correct one. Per the rule: the check is what is wrong here, not the threshold story.

Two readings are open and neither is established yet. Either the contours for 11 and 21 really do sit on an image edge, in which
case the 181 and 186 px widths are a real measure of what the finder traced and the error is elsewhere, or they sit on some other
strong edge - the interproximal boundary, a shadow, the incisal line - which a per-sample nearest-edge distance cannot tell apart
from the crown's own border. The next measurement has to distinguish those: per side of each contour (mesial, distal, cervical,
incisal), where the nearest edge lies, and whether the contour's extent matches the visible crown's extent rather than merely
touching an edge somewhere.

No threshold has been tuned, and nothing in the pipeline reads this check yet: it is a measurement, off behind `dbgEdge`, with the
design gate still on the old rule.

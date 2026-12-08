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

## Per-side distances and the incisal-extent test

A single fraction cannot tell a contour on the gum from one on the crown, because the gum margin is a strong edge too. So the
same field is read three ways: per side of the contour (cervical third, incisal third, mesial third, distal third, median distance
in px), and the contour's own span at its incisal fifth against the crown's visible span on that same scanline, measured from the
image's own strong vertical edges (`incisalSpan`, ratio = image span / contour span).

On clinical-sample, build 7774fdc, the finder's contours, working image 1280x598:

| tooth | cervical px | incisal px | mesial px | distal px | contour px | crown px | ratio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11 | 4.0 | 1.0 | 5.2 | 1.4 | 176 | 220 | 1.25 |
| 21 | 4.0 | 1.0 | 1.4 | 1.0 | 181 | 169 | 0.93 |
| 12 | 9.2 | 2.0 | 14.8 | 2.0 | 104 | 115 | 1.11 |
| 13 | 14.5 | 2.0 | 9.9 | 14.5 | 106 | 113 | 1.07 |
| 22 | 10.0 | 14.5 | 5.4 | 13.4 | 82 | 385 | 4.72 |
| 23 | 29.7 | 10.7 | 20.6 | 26.4 | 121 | 315 | 2.60 |
| 14 | 26.5 | 1.4 | 5.2 | 26.4 | 58 | 229 | 3.95 |

**The incisal-extent ratio separates the two states cleanly.** The four contours that sit on crowns (11, 21, 12, 13) read 0.93 to
1.25; the three that do not (22 over the incisal area, 23 on the gum above the crown, 14 a small patch on a far tooth) read 2.60
to 4.72. That is the check that would have named 23 without anyone looking at the picture: on the gum, the crown's visible width at
that height is two and a half times the contour's own span.

**Read with the overlay, not instead of it.** The per-side numbers alone would have called 11 and 21 the healthiest contours on the
frame, and they are right: on `overlay-1to1-7774fdc.png` both follow their crowns' margins and incisal edges. The misplacements are
23, 22 and partly 13. Nothing in the finder has been changed yet; this is the measurement the fix will be judged by.

## Decisions taken without a reply (recorded so they can be reviewed)

Per the standing instruction to keep moving: these were called to keep progress, each with its reason.

1. **Only a crown whose contour matches its own visible width at the incisal third carries the incisal arc and the contact
   lines.** The ratio band is 0.7 to 1.6, taken from the measured table above: the four contours on crowns read 0.93 to 1.25 and
   the three that are not on crowns read 2.60 to 4.72. A single arc drawn through a contour sitting on the gum swings the whole
   curve across the lower teeth, which is worse than a shorter arc. The band is a drawing rule, not a gate: it decides what is
   drawn, not what is measured.
2. **A contour that fails that test is not drawn at all**, rather than drawn in a warning colour: a white outline a dentist would
   read as a crown must be on a crown. The consequence, recorded honestly, is that the panel shows four of six crowns on
   clinical-sample and says nothing about the two missing ones. Naming them on the panel is the next increment; silence is not an
   acceptable end state, it is just better than a wrong line for now.
3. **Surface anatomy is two faint labial lobe lines and no horizontal band.** The band plus the lobes plus the axis read as graph
   paper on enamel at panel scale, which is a line a dentist would call wrong. Anatomy is drawn at 0.3 alpha from the contour's
   own width, so it scales with the tooth instead of being a fixed template.

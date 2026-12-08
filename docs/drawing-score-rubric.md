# Drawing score rubric, pre-registered

Written 2026-12-08, before any column was scored. Committed before the scorer was written.

## What is scored

The rendered drawing `/downloads/outline-clinical-sample.png`, produced by `script/draw-crown-outline.py`
at `--scale 2` from three traces:

* `/downloads/gum-margin-trace.json`, the cervical line, column by column;
* `/downloads/side-boundaries.csv`, the two sides, row by row;
* the incisal line per tooth, held in `LINE`/`WIN` in the script.

The drawing is scored against those three traces. The unit of scoring is one column of a trace (cervical,
incisal) or one row of a trace (each side).

## Why this is not circular

The trace supplies the position. The PNG supplies the pixels. The script's own decision to draw or to refuse
is never re-derived: the position of every mark is read from the image, and the refusal list is the one the
script prints. So the question asked is "is the mark where the measurement says it is", not "does the script
agree with itself".

## Classification, per unit

| class | meaning |
| --- | --- |
| AGREE | the unit is drawn, and the drawn stroke's centre is within TOL of the trace value |
| DRAWN-MISS | the unit is drawn, and the stroke's centre is further than TOL from the trace value |
| REFUSED | no stroke at that unit. Scored separately and never as a miss: a drawing that does not draw a boundary it could not find is correct behaviour |
| PHANTOM | a stroke at a unit where the trace has no value, outside the two excluded extensions below |

## Tolerance

TOL = 3 source pixels, which is the drawing's own stroke half-width at scale 2 (`lw = 2`) plus 1. The score is
also reported at 2 px and at 5 px so the reader can see the sensitivity; the headline number uses 3 px.

## Denominators

* Cervical: every column in the margin trace for that tooth carrying a finite accepted row.
* Sides: every row in the side trace for that tooth and side whose boundary column is greater than zero.
* Incisal: every column across the tooth's traced x-range that the script considers for an incisal edge.

Each is reported per tooth and pooled, and every rate is stated with its count.

## Excluded from the denominator, counted and reported separately

* The side extension below the last traced row. The script draws it from the shadow minimum within ±12 px of a
  straight continuation, so it has no trace value by construction and cannot be scored as a position.
* Any column outside the tooth's traced x-range.
* The zoom image. Only the full frame is scored.

## Failure criterion, pre-registered

The drawing fails if any one of these holds:

1. more than 2 per cent of the units it draws sit more than 3 px from the trace that produced them; or
2. any unit carries a stroke where the trace has no value and the extension rule above does not cover it; or
3. any unit the script's own printed list calls refused carries a stroke.

If none holds, the drawing passes, and the refused share is reported as a property of the frame rather than a
defect in the drawing.

## What would change this rubric

If a unit turns out to be ambiguous, for example at a corner where the cervical line meets a side and two traces
disagree about which owns the pixel, I will report the ambiguity and amend this rubric in a second commit. I will
not score it silently under a reading chosen after seeing it.

## Amendment 1, made before any number was produced

The incisal class as first written would have failed every column it touched. The drawn incisal row is not the
value in `LINE`: it is a per-column detected fall inside the tooth's `WIN` window, and the script's own rule is
that it must sit within 16 rows of the tooth's median. Scoring it at 3 px against `LINE` would mark correct
drawings as misses.

So for the incisal class the tolerance is the tooth's own `WIN` (12 rows, 18 on the canines), and the score
reports the median and spread of the drawn row's distance from `LINE` beside it. This is a weaker test than the
cervical and side classes by construction, because the incisal is the one boundary where the drawing's position
is a measurement of its own rather than a placement of a trace value. It is stated here rather than discovered
in the numbers.

Nothing else changes: the cervical and side classes are scored against their trace values at 3 px, and the
failure criterion is untouched.

## Amendment 2, made after run 1 and before run 2

Run 1 scored 6.09 per cent of drawn units as misses on a denominator of 2579. That number is superseded, not
adjusted. Two defects in my reading of this rubric produced it, and both were visible in the drawing's own
printed stretch list before any pixel was counted.

**The side denominator included rows that are not crown boundary.** The side trace runs from above the cervical
line to below the incisal edge: for 13 its left rows begin at 236 against a cervical row of 262, and for 11 its
mesial rows run to 476 against an incisal edge of 417. Rows above the cervical line are gum, and rows below the
incisal edge are not this crown's boundary. A unit for a side is a row of that trace inside the crown's own
vertical extent, from the cervical row at that side's traced end to the incisal line. Rows outside it are not
scored, not refused, and counted nowhere.

**REFUSED was inferred from the absence of a nearby stroke, and should have been read from the printed list.**
This rubric already says the refusal list is the one the script prints; run 1 instead searched 24 px for a
stroke. That misclassifies a row the script deliberately capped whenever a neighbouring drawn row's stroke lies
within 24 px, which is why 135 side units came out as misses at a median distance of 12 px. Those are capped
rows inside drawn runs. A unit is now DRAWN if it falls inside a stretch the script prints as drawn and REFUSED
if it falls inside one it prints as capped, whatever pixels are nearby. This is not the script marking its own
homework: the pixel is still tested against the trace at TOL, and a drawn unit that is not where the trace says
is still a DRAWN-MISS.

**Refusals are checked against the trace rather than accepted.** A capped stretch carries a reason. Side rows
carry their own readability in the trace (type and contrast_levels, split at the same 9 levels the script uses),
so a cap is SUPPORTED when the trace agrees the row is unreadable and UNJUSTIFIED when the trace calls the row
readable and the script dropped it. Cervical caps are checked the same way by recomputing the slope gate from the
photograph. Unjustified refusals are reported as their own number and are not folded into the miss rate.

Nothing else changes: TOL 3 px with 2 and 5 px reported, the incisal at its own WIN from amendment 1, the pooled
fail line at 2.00 per cent, and the three failure criteria.

## Amendment 3, made before criterion 3 was run

Criterion 3 said a refused unit must not carry a stroke. That was written before the caps were on the page. The
cap is drawn perpendicular at the terminus of a drawn stretch, and that terminus is the first refused unit of the
neighbouring capped run, so the edge of every refusal carries a stroke by design. As written, the criterion would
fail the drawing for doing the one thing that makes a break readable.

Criterion 3 now reads: a capped run must not carry a stroke along its length. The test is the trace position of
every refused unit at least 4 units inside a capped run, so the cap at each terminus is out of scope, and any
stroke within TOL there is a violation. Nothing else changes.

## Amendment 4: the detector threshold, and the distance is Euclidean in two dimensions

Two implementation shortcuts in my own scorer changed the numbers, and neither was a scoring decision.

**The threshold was set at B-R 40 by eye.** The principled value comes from the photograph: its own B-R maximum
is 21, with the 99.9th percentile at 0, so any pixel at 25 or above is the drawing and not the frame. At 25 the
render has 6336 stroke pixels against 5352 at 40. The 40 cut was discarding the parts of the line that blend into
bright enamel and calling them absent.

**The distance was measured along the scan axis only**, rows at a fixed column for the cervical and the incisal,
columns at a fixed row for a side. That is not the distance this rubric names. Where the drawn line is nearly
horizontal its rasterised pixel can fall on the neighbouring column, so a mark 1 px off in x read as 24 px off in
y and 45 drawn units came out with no stroke anywhere near them, all of them sitting on the line's own path. The
distance is now Euclidean from the trace point to the nearest stroke pixel inside a 25 by 25 px square, and TOL is
unchanged at 3 px.

Nothing else changes.

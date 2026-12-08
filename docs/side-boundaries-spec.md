# Side boundaries: the spec, corrected against the file it describes

This is a corrected transcription of the side-boundaries spec that came as
`side-boundaries-8a6e997d.txt` (original kept at that path, not edited). The corrections were
found by scoring the walk against `side-boundaries-1a28acda.csv` in commit **ced0fbf**, and every
number below comes from `script/side-walk.py` or `script/side-refusal.py`. Where this document and
the original disagree, this one is what the file does; where neither is measured, it says so.

## Axis

Row-to-column, unchanged. A side boundary is near-vertical, so for each image row there is exactly
one boundary column, while a column can carry several rows or none. The gum margin is the same idea
on the other axis because the margin is near-horizontal.

## Space

Photo pixels, 1572 x 735, origin top-left. The contour dump declares SOURCE space and the emitter
has already applied `scaleWorkingToSource` 1.2281, so no conversion applies. The anchor below is the
tooth's bounding-box column `X0` on the left side and `X1` on the right, taken from the same contour
dump.

## The walk, as the file actually behaves

1. **Anchor.** The bounding-box column of the tooth's contour, not the per-row outline edge. The
   search window is `[anchor - 16, anchor + 16]`.

   *Why this is a correction:* the original says the search starts from the outline's own edge for
   that row. The file does not do that. Every reference column lies inside `[bbox - 16, bbox + 16]`
   and 9 of the 14 sides touch a window end exactly (14 left 195-227, 21 right 952-984, 23 left
   1033-1065, each `edge +- 16`). Anchoring on the row span instead reproduces **35.8 per cent** of
   columns within one pixel; anchoring on the bounding-box column reproduces **96.2 per cent**.

2. **Boundary.** The darkest pixel in the window, with `V = (R + G + B) / 3`. Ties take the lowest
   column. The reference is within one column of the window minimum on 96.2 per cent of readable
   rows; the exact figure is 54.3 per cent because dark runs are flat at eight-bit resolution and
   the file breaks them a column differently. Quote the +-1 figure.

   The original's **enamel-end clause** (fail the enamel test for more than three consecutive pixels,
   take the last enamel pixel) is at most a fallback. Scanning for it from the anchor reproduces
   84.5 per cent within one column, worse than the darkest pixel's 96.2, so it rarely fires and it
   does not determine the columns.

3. **Type**, from what lies 4 to 8 px beyond the boundary, tested **gum first, then enamel**:
   - gum (`R - G > 72` and `V >= 100`) present -> **papilla**
   - enamel (`R - G <= 72` and `V >= 120`) present -> **contact minimum**
   - neither -> **embrasure shadow**

   *Why this is a correction:* the original lists enamel first. Enamel-first agrees with the file on
   90.1 per cent of rows; gum-first agrees on 95.1. The original's order is not what ran.

## What the walk reproduces, and what it does not

Coverage, printed before any agreement figure: 1768 reference rows walked, 0 refused, 1768 scored.
The reference refuses 26 of those rows and this walk refuses none of them.

| | |
| --- | --- |
| columns within 1 px | 1675 / 1742 (96.2 per cent) |
| columns within 2 px | 1687 / 1742 (96.8 per cent) |
| exact | 946 / 1742 (54.3 per cent) |
| signed difference | median 0.0, p10 -1, p90 +1, min -23, max +13 |
| type, raw | 1660 / 1742 (95.3 per cent) |
| type, smoothed | 1640 / 1742 (94.1 per cent) |
| totals | contact 797 (ref 801), embrasure 469 (445), papilla 502 (496), unreadable 0 (26) |

The tail is real and is not hidden by the 96.2: 3.2 per cent of rows are more than 2 px out, and
ten rows are more than 10 px out, to -23 and +13. The sides are not uniformly good.

## Coverage of that score, which is narrower than "the sides"

The 96.2 per cent is over the rows the reference covers, and the reference stops at the contour's
bottom row: 236-355 on 13, 224-312 on 23, and the equivalent on the rest. The canines' lower sides,
from the mask bottom down to the incisal edge, are **outside the score entirely**: 39 rows on 13
left, 47 on 13 right, 36 on 23 left, 41 on 23 right. A reader who takes 96.2 per cent as a statement
about all sides of all teeth will believe more than was measured.

`script/side-walk-extension.py` runs the same walk past the mask bottom. Nothing there is scored,
because no row-by-row reference exists, so the output is a column per row labelled unverified:

| side | rows | contrast, median | min | max | what it is |
| --- | --- | --- | --- | --- | --- |
| 23 right | 41 | +79.0 | +2.0 | +96.7 | an unambiguous dark line, as the renderer's extension reports |
| 23 left | 36 | +10.7 | +0.3 | +44.0 | intermittent, as reported |
| 13 left | 39 | +34.0 | +5.0 | +43.0 | present then fading, as reported |
| 13 right | 47 | **-22.7** | -76.3 | -9.0 | **no line, and the walk reports one anyway** |

On 13 right below the mask bottom the contrast is negative on all 47 rows, which is what "there is
no boundary here" looks like, and the walk still returns a column on every one of them and calls 44
of them a **contact minimum**. That is a false positive of exactly the kind the drawing must not
receive, and it is the single most useful thing the side work found: the walk cannot tell a line
from the darkest shading in a window that has no line in it.

**The sign of the contrast does not fix it.** Over the 1742 rows that have a reference, 76 rows
(4.4 per cent) have contrast at or below zero and are 98.7 per cent correct (1 row wrong of 76),
against 3.2 per cent wrong among the positive ones. A sign test would refuse 76 rows that are
almost all right, and it would catch the one stretch where it happens to fire. That is a fit, not a
capability, so it is not in the code.

**The confidence column is not reproduced.** `contrast_levels` is off by a median of -10.6 to -29.4
levels under every definition tried (enamel 10 px inside the bbox column, enamel 10 px inside the
row span, 10 px inside the found boundary, max in window, with V as mean, luma, max and min). It is
therefore not scored and not used.

**There is no refusal arm.** Two measurements say so:

- *Separation.* The file's 26 refused rows against the 1742 it reads, on the dark-pixel measure:
  the highest refused row is 34.7 levels and the lowest read row is 0.0, an overlap of 34.7 levels.
  On the enamel-peak measure the overlap is 120.3 levels. No cut reproduces the 26, so no threshold
  can be justified from this file.
- *Error.* The rows the walk gets wrong (|difference| > 2) against the rows it gets right: the
  error share by quintile of the measure runs 3.3, 3.2, 4.3, 2.9, 2.0 per cent. It is flat, so low
  confidence and large error are not the same rows and the measure does not protect the drawing.

The sides therefore have **placement and no refusal**. A row is never guessed at and never moved,
but the walk cannot yet say that it cannot find one.

## Known limits, carried over and extended

- The walk stops at the contour's bottom row, so it does not cover the 4-7 px where the contour runs
  past the incisal line, nor the canines' 29 and 38 px where the mask stops short.
- The window is +-16 px. Where the embrasure is wider than that at the cervix (12's left at row 380,
  23's left at row 300) the boundary is taken at the window's edge and the type can be wrong.
- 22 has no incisal line, so its rows stop at the contour bottom and its types are not a reference
  for anything except the side walk itself.
- The 72 in the enamel and gum tests is inside `clinical-sample`'s own R-G distribution. Nothing in
  this document is a statement about a second photograph, and the walk's agreement with this file is
  transcription of a rule, not evidence about anatomy.

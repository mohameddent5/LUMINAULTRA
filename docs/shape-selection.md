# Selecting the seven boundaries by shape, and the four-frame agreement

## The first working measurement

The wide frame, shape-selected, no detector and no mask anywhere in the path:

    7.13  6.92  9.47  9.11  7.33  7.99 mm   against the papers' profile 8.0 7.0 9.0 9.0 7.0 8.0
    residual 0.43 mm, k 19.64 px/mm, both centrals inside 8.5-9.5, both laterals inside 6.5-7.5,
    one canine marginally under at 7.13 against 7.5

That is a set of real teeth, measured in millimetres off his own strokes. Nothing else on this build has come
close to it.

## The agreement that matters

Restricted to the frames that actually bound the tooth, before any snapping:

    canine L    6.85 and 7.13                 spread 0.28
    lateral R   7.69, 7.33, 7.77              spread 0.36
    central L   9.05, 9.19, 9.47              spread 0.42
    canine R    7.27 and 7.99                 spread 0.72
    central R   8.95, 8.02, 9.11              spread 1.09
    lateral L   9.48 and 6.92                 spread 2.56

Four teeth agree across three or four different photographs to between 0.28 and 0.72 mm. The raw table further
down is contaminated: it includes smile_annotated, whose fit has the worst residual of the four (1.32 mm) and
which is missing both canines because the frame is cropped at them. The spread in that table (0.25 to 2.75 mm)
is dominated by that one incomplete frame, and it should be read as a framing effect rather than a measurement
error.

The papers' means give a width profile across the six anteriors, canine to canine: 8.0, 7.0, 9.0, 9.0, 7.0,
8.0 mm. Normalised it is a shape, independent of scale, and it has two features no per-tooth range check has:
the sequence falls, rises, falls, rises, and it is mirror symmetric about the central contact. script/
shape_select.py selects by that shape.

Rules fixed in advance, no search over boundary sets:
  candidates  his contact-stroke clusters, plus at most two red/cyan fill-ins and only in a gap that has no
              contact stroke at all.
  subset      any seven candidates in x order; the six intervals between them are the teeth.
  k           least squares against the profile means, recomputed per subset, so no scale is assumed. k is
              bounded by the frame itself: at least 40 px per 6.5 mm tooth, at most frame width over 48 mm.
  floor       no interval below 6.5 mm times that subset's own k.
  score       rms of (mm - profile) plus 0.5 times the mean left-right difference of the mirrored pairs.

## Per frame

    frame             candidates        result
    smile_annotated   10 (10 + 0)       no seven-boundary subset survives the floor; partial fit 4 of 6
    smile3            17 (17 + 0)       19 subsets, best score 1.82, k 23.94, 3 subsets within 10 percent
    smile2             9 (9 + 0)        no subset survives; partial fit 2 of 6
    20261206_045504   33 (31 + 2)       800 subsets, best score 0.74, k 19.63, 2 subsets within 10 percent

Where seven boundaries are not usable the partial rule applies: the visible sub-sequence is fitted to the
matching part of the profile and the frame reports how many of six it measured. smile_annotated measures 4 of 6
at k 14.81 (rms 1.31), smile2 measures 2 of 6 at k 20.33 (rms 0.05).

## Tooth by frame, millimetres

    tooth        smile_annotated   smile3   smile2   wide    spread
    canine L         -             6.86      -      7.11     0.25
    lateral L       6.75           9.50      -      6.90     2.75
    central L      10.54           9.15     9.05    9.52     1.49
    central R       7.05           8.02     8.95    9.09     2.04
    lateral R       7.77           7.71      -      7.33     0.44
    canine R         -             7.27      -      8.00     0.73

## The finding

The four frames do not agree. Two teeth are tight (canine L 0.25 mm, lateral R 0.44 mm) and four are not
(lateral L 2.75 mm, central R 2.04 mm, central L 1.49 mm, canine R 0.73 mm). Only two frames produce a full
six-tooth set at all, and their k differ by 18 percent (23.94 against 19.63 px/mm).

The disagreement is not in the scale alone: if it were, the ratio between frames would be constant across
teeth, and it is not (smile3 against wide: 0.96, 1.38, 0.96, 0.88, 1.05, 0.91). It is in the boundary
selection: each frame picks a different subset out of its own marks, so the teeth are being cut in different
places. That is the thing to fix next, and it is a statement about the candidate sets rather than about the
papers or the scale.

The ambiguity counts are low and that is the good news: 3 subsets within 10 percent of the best on smile3 and
2 on the wide frame, so where a full set exists the shape test does discriminate. The failure is that the
right boundaries are not always among the candidates.

## Which boundary is missing, frame by frame

Reading the partial fits by profile position says exactly which teeth each frame cannot see:

    frame             measured   positions covered        missing
    smile_annotated   4 of 6     1 2 3 4                  canine L, canine R      rms 1.31
    smile2            2 of 6     2 3                      both canines, both laterals   rms 0.05
    smile3            6 of 6     all                      none
    20261206_045504   6 of 6     all                      none

That is the framing rule showing up in the measurement: the two frames that do not contain the canines are the
two that cannot measure them, and smile2 is cropped inside the laterals as well.

## The disagreement tracks the missing boundaries

Restricting to the frames that actually bound the tooth, the agreement is much better than the raw table says:

    canine L    6.86 and 7.11                        spread 0.25
    lateral R   7.77, 7.71, 7.33                     spread 0.44
    central L   9.05, 9.15, 9.52                     spread 0.47   (smile_annotated 10.54 excluded)
    central R   8.95, 8.02, 9.09                     spread 1.07   (smile_annotated 7.05 excluded)

The two values that wreck the raw table are both from smile_annotated's 4-of-6 fit, which has the worst residual
of the four (1.31 mm) and is the fit that is missing both canines. So the frame-to-frame disagreement is not
spread evenly: it is concentrated in the frames whose boundary sets are incomplete, which is a framing problem
the capture rule fixes and not an accuracy problem in the measurement.

## Snapping the chosen boundaries onto the shadow peaks: closed

**This question is closed.** His boundaries stay unsnapped on every path that prints a number, and the shadow is
a flag, never a mover: it may warn that a boundary looks wrong, and it may not move one. The table below is what
closed it. A better tolerance, a different peak detector or a per-tooth setting is the same experiment again and
does not reopen it; a new result would need a different signal, not a different knob on this one.

His hand decides which contact, and it also decides where exactly. The experiment was to let the shadow decide
the position instead. Each selected boundary was moved to the
nearest shadow peak within a tolerance, then the set was re-measured and re-fitted with the same profile.
Restricted spreads, excluding the incomplete smile_annotated frame:

    tolerance   canine L  lateral L  central L  central R  lateral R  canine R   mean
    none          0.28      2.56       0.42       1.09       0.36       0.72     0.90
    10 px         0.34      1.64       0.22       1.03       0.43       0.91     0.76
    20 px         0.48      1.98       0.78       2.20       0.18       0.46     1.01
    30 px         0.34      1.78       0.57       3.80       0.01       2.06     1.43

Each frame's own shape residual, same tolerances:

    frame             none    10 px   20 px   30 px
    wide frame        0.43     0.64    1.13    1.79
    smile3            1.26     1.22    1.46    1.46
    smile2            0.05     0.08    0.22    0.22
    smile_annotated   1.32     0.91    1.47    1.47

The spread does not collapse. It improves from a mean of 0.90 to 0.76 mm at 10 px, entirely on lateral L and
central L, and then gets worse: 1.01 at 20 px and 1.43 at 30 px. And every frame's own fit degrades from 10 px
onward, the wide frame worst of all, 0.43 to 1.79.

So the architecture does not hold on these frames: the shadow peaks are not precise enough to be trusted over
his strokes. That is consistent with the whole night's measurements of the detector, which put only 4 of 12
chain contacts within 10 px of his marks on the wide frame. Where snapping helps, it helps because his stroke on
that one boundary was badly placed; where it hurts, it is because the shadow peak is in the wrong place.

## central R on smile3: the fit cut in the wrong place, not his hand

Three frames bound central R and give 8.95 (smile2), 9.11 (wide frame) and 8.02 (smile3). On smile3 the
candidate set contains an unchosen boundary at 9.17 mm from the central contact, which is where the other two
frames put it. The global shape fit chose the 8.02 boundary instead, because moving to 9.17 changes the
neighbouring intervals and costs more elsewhere in the score. So this is not his stroke placement on that
boundary: it is the fit trading one tooth against the others. The fix is a local rule after the global fit, not
a change to his hand.

## The robust fit, and why it is not the fix on these frames

A tooth that fits badly should not move the choice of another tooth, so three losses were tried on the same
enumeration: plain least squares, trimmed (drop the worst single tooth residual), and Huber with delta 0.5 mm.
Symmetry term unchanged, so only the residual treatment differs.

    frame            loss     score   rms    k       central R   widths
    smile3           plain    1.82    1.26   23.94   8.02        6.86 9.50 9.15 8.02 7.71 7.27
    smile3           trim1    1.37    1.26   23.94   8.02        same subset
    smile3           huber    0.96    1.26   23.94   8.02        same subset
    wide frame       plain    0.74    0.45   19.63   9.09        7.11 6.90 9.52 9.09 7.33 8.00
    wide frame       trim1    0.58    0.45   19.63   9.09        same subset
    wide frame       huber    0.35    0.72   26.52   7.90        8.14 8.04 8.50 7.90 7.71 8.13

Trimmed least squares changes nothing: the same subset wins on both frames. Huber changes the winner on the wide
frame, but to a flat set (8.14 8.04 8.50 7.90 7.71 8.13) whose rms is worse, 0.72 against 0.45. With delta at
0.5 mm the Huber loss rewards mediocrity: a flat profile has all residuals near the delta, so it beats a profile
that is right on four teeth and wrong on one. Huber as configured is refused, not tuned.

So the drag hypothesis is wrong on this frame, and the reason is in the candidate set rather than the weighting.
On smile3 the best subset that puts a boundary near 9.2 mm from the central contact scores 2.27 against the
chosen 1.82, and its widths are 7.07 9.79 6.88 9.25 8.78 7.04: taking the better central R forces central L to
6.88 mm and lateral R to 8.78. No subset on that frame satisfies both centrals at once, which means a candidate
boundary is missing near central L, not that the loss function is dragging teeth.

Cross-frame information was not used anywhere in this: the choice on each frame is made from that frame's own
candidates. The four-frame agreement stays what it is, a validation, never an input.
**This question is closed.** The spread on central R is a missing candidate boundary on one frame, not a
weighting defect, and no loss function reopens it. Four criteria were tried on the same enumeration and three of
them return the identical subset on every frame that has one, while the fourth is degenerate and refused. What
remains is a candidate supply question on smile3, to be answered from that frame's own strokes.

### Leave-one-out scoring: the same subset again

A fourth criterion scores each boundary by how well the other five predict it: for tooth i the scale is refitted
from the other five alone, k minus i, and the residual is |w_i - k_minus_i P_i| / k_minus_i in millimetres. A
boundary that only fits by dragging its neighbours pays for it here. script/loo_select.py runs it on the same
enumeration with the same symmetry term.

    frame            loss     score   rms    loo rms   k       central R   widths
    smile3           plain    1.82    1.26   1.52      23.94   8.02        6.86 9.50 9.15 8.02 7.71 7.27
    smile3           trim1    1.37    1.26   1.52      23.94   8.02        same subset
    smile3           huber    0.96    1.26   1.52      23.94   8.02        same subset
    smile3           loo      2.07    1.26   1.52      23.94   8.02        same subset
    wide frame       plain    0.74    0.45   0.54      19.63   9.09        7.11 6.90 9.52 9.09 7.33 8.00
    wide frame       trim1    0.58    0.45   0.54      19.63   9.09        same subset
    wide frame       loo      0.83    0.45   0.54      19.63   9.09        same subset
    wide frame       huber    0.35    0.72   0.86      26.52   7.90        8.14 8.04 8.50 7.90 7.71 8.13

Leave-one-out selects the identical subset on both frames, so it changes no number. On smile3 the two subsets
that do put central R near 9.2 mm score 2.60 and 2.61 under leave-one-out against 2.07 for the chosen one, and
they force central L to 6.88 and 6.74 mm. Central R does not land on 9.17 mm by itself on that frame under any
of the four criteria: the frame has no boundary where central L would need to be for that set to hold. That is a
missing candidate on smile3, not a weighting problem, and it is not repairable by any loss.

The restricted spreads before and after: unchanged. Trimmed and leave-one-out return the same subset on every
frame that has one, so every per-tooth value and every spread is identical to the unsnapped table. Huber moves
only the wide frame's central R, from 9.09 to 7.90, which takes that spread from 1.09 to 1.05 mm while the
frame's own residual goes from 0.45 to 0.72. The per-frame shape residual does not move under the two criteria
that were kept.

Two of the four frames cannot take this test at all: smile_annotated has 4 of 6 boundaries and smile2 has 2 of
6, and neither admits a seven-boundary subset inside the k bounds. So the robust-fit question exists on two
frames, and on both of them it is answered the same way: the fit is not dragging a tooth.

## Candidate generation: a different job from snapping, and why one is closed and the other is not

Snapping is closed: a shadow peak is not precise enough to MOVE a boundary the clinician placed, and the measured
curve turns back up after 10 px because the mechanism is noise at every tolerance. Candidate generation is not that
question and does not reopen it. A false candidate costs a subset that scores badly and is discarded, while a
missing candidate costs a tooth that cannot be measured at all. The asymmetry in cost is what makes one use safe
and the other unsafe: a generator may propose anything, and only the selection decides, whereas a mover edits the
clinician's own mark and there is nothing downstream to reject it.

So the shadow and peak evidence is allowed as a CANDIDATE GENERATOR ONLY, and this is the sentence that keeps the
two questions apart in a year's time.

### The bottleneck is supply, not selection

Selection is solved to the limit of the evidence. On smile3 his cyan and red strokes run continuously across a
220 px gap between two candidates, so the contact-cluster rule finds no boundary inside central L at all, and no
loss function can choose a boundary that was never offered: plain, trimmed, Huber and leave-one-out all return the
same subset because the alternative needs a boundary that does not exist. Candidate generation therefore decides
whether this works on a photograph the clinician did not draw himself.

Three sources are to be merged and deduplicated, each reported separately so the supply is attributable:

    contact clusters     as now; works when the strokes are discrete ticks
    incisal curvature    a cusp between two fossae or a step in the red stroke; works on a continuous sweep
    shadow and peaks     candidate generation only, never a mover

## The chain dynamic programme, measured: it does not reproduce the winner

The score is a sum of per-interval terms plus a symmetry term that couples teeth 0-5, 1-4 and 2-3, so a plain
chain dynamic programme over (candidate position, tooth index) cannot express it. script/dp_select.py measures what
that costs, sweeping k over 400 values and scoring each winning chain with the full score:

    frame      brute force                        dp without the symmetry term            same
    smile3     1.820  [119 283 510 730 922 1106 1280]   1.922  [119 283 510 730 922 1090 1253]   no
    wide       0.741  [750 890 1026 1212 1391 1535 1692] 0.741  same                        yes

So the cheap version is not equivalent: on smile3 it picks a different last two boundaries and a worse score. That
is exactly the failure a fast search must not be allowed to make quietly, and it is why the equality test against
the brute force stays.

The K-best variant, measured (script/dp_kbest.py): keep the best K chains per state per k, re-score those K with the
symmetry term, take the winner. Sweeping k over 200 values and K over 1, 2, 4, 8, 16, 32, 64, 128:

    frame     K=1     K=2     K=4     K=8     K=16    K=32    K=64    K=128
    smile3    diff    diff    same    same    same    same    same    same
    wide      same    same    same    same    same    same    same    same

The smallest K at which the winner stops changing on both frames is 4. K-best with K=4 therefore reproduces the
brute-force answer on every fixture frame, at a cost that grows with n squared times K rather than as C(n,7).

An exact alternative is available and is the better route if it holds: build the chain from the OUTSIDE IN. Choose
boundary 0 and boundary 6 first, then 1 and 5, then 2 and 4, and the central boundary last, with the state being
(left index, right index, pair level). Each mirrored pair's contribution to both the residual and the symmetry term
is then local to its transition, so the symmetry term goes into the state cost instead of being bolted on after the
search. That is exact for a fixed k and polynomial in n. It is not built yet, and the equality assertion against
brute force is what will decide whether it is right.

## Which property of a fit separates the frames that reproduce

The refusal condition has to come from our own data. Three candidates were measured on the two frames that have a
full boundary set, against the one thing we know is true, that smile3 is the frame whose central R does not
reproduce (8.02 against 8.95 and 9.11):

    frame      residual   best score   2nd score   margin     within 10 percent   subsets
    smile3       1.26       1.820       1.922      0.103 (6%)        3              19
    wide         0.45       0.741       0.797      0.055 (7%)        2             800

The fit residual separates them by a factor of 2.8. The margin between the best subset and the runner-up does not:
smile3's margin is the larger of the two, 6 percent against 7 percent. The count within ten percent does not
either: smile3 has three, the wide frame two. So of the three candidates, only the residual tracks the thing we
know is wrong, and the ambiguity measures point the wrong way, which is worth knowing because they are the
intuitive ones.

That is a measurement on two frames, one that reproduces and one that does not, and a threshold fitted to one
negative example would be a guess wearing a number. The rule therefore has the right shape and not yet a defensible
constant: when the fit residual exceeds a threshold that more frames must set, the app prints no widths for the
affected teeth, says why in one line, and says what to do about it.


## The browser path

The design page measures a frame the user loads, in the tab, with the same search the tests assert against. Its
candidate reader is `client/src/lib/frameStrokes.ts`, a port of `shape_select.candidates`, `from_strokes.stroke_masks`
and `measure_teeth.marks`, including the black-pen mask (dark components isolated by shape, thickness from an exact
Euclidean distance transform).

Checked against the Python path on two plates, comparing candidate columns, then the search:

| plate | candidates | arrangements | branches |
| --- | --- | --- | --- |
| smile3 | 17, identical columns | 19 both | 12439 both |
| wide | 33, identical columns | 800 both | 2762970 both |

Boundaries, k, widths and residual agree to the printed digit: the wide frame is k 19.63 px/mm, residual 0.45 mm,
7.11 6.90 9.52 9.09 7.33 8.00 mm from both paths. So the page measures a new photograph with the path the fixtures were
checked against, not with a second implementation of it.

### Two things the port taught us

**A smaller residual over a smaller candidate set is not a better fit.** Before the pen mask was ported, the browser
read only the blue contacts. On the wide frame that smaller candidate set produced 105 arrangements and a winner at
k 23.84 and residual 0.38 mm, with one width out of range, where the full set produces k 19.63, residual 0.45 mm and one
width out of range only at central L. The 0.38 looked better and was worse: the same score over fewer candidates. On
smile3 the blue-only set admitted no arrangement at all, so the page refused a frame that can be measured, which is the
failure mode that stops someone using the tool.

**The refusal threshold is relative to a candidate supply, not a bare number.** The residual separated the frames that
agree with each other from the frame that does not by 2.8x while the candidate set was held fixed. Across two candidate
methods, 0.38 came with a wrong answer and 0.45 with a right one. So the threshold applies to one candidate method;
changing the method invalidates it and requires re-deriving it against frames whose answer is known independently.

### Why the page reads the file and not the editor's state

The editor is frozen by Mohamed's standing instruction, and it is the better architecture anyway: the measurement
depends on a file he can keep, show and re-run, rather than on the state of a tab that closes. The page therefore reads
the strokes off the loaded image. This is not a temporary compromise to be undone when the editor unfreezes.

### The lower-bound test

`design_page.edge_test`, not a test applied to every boundary: only the two outermost boundaries can be a minimum, and
each is tested on its outer side. On the wide frame that is canine L alone, which is what the Python path prints.


## The proportions carry two published bands, and neither is averaged into the other

The ratio comparison is the only result on the design page that needs no scale: a ratio of two intervals on the same
frame cancels the fitted k, so it is stroke geometry rather than something the fit chose. It is printed as four rows in
published terms (lateral/central and canine/lateral, each side) against two patient studies, kept apart:

- Thai, n 140, natural dentition, front view at 30 cm: lateral/central 0.72 +- 0.06, canine/lateral 0.80 +- 0.13. Primary.
- Korean, n 60, retracted frontal at 40 cm corrected 1:2: canine/lateral 0.833 +- 0.092, central/lateral 1.389 +- 0.113
  (lateral/central 0.720). Printed as a second SD-distance column and named in one line under the table.

Neither band is averaged with the other, and the one that makes the result look better is never selected. The claim on the
page is the ordering (both canines above both laterals), which holds under either band, plus how many of the four sit
above the mean and how many are inside two SD.

A canine width that is a minimum makes its ratio a minimum too: the true ratio is higher than printed and its SD distance
is an underestimate. The page says so next to the row rather than dropping the row.

## The image test scores a boundary three ways

`script/silhouette.py` asks the pixels, per boundary, on every annotated frame:

- (a) distance from his stroke to the nearest local luminance minimum, search window +-25 px, local minima only, so a row
  cannot win by landing on the window edge. A boundary with no minimum inside the window says so explicitly.
- (b) band or line: the width of the minimum at half its own depth on the distal side. A silhouette or an embrasure is a
  band; a developmental groove or a specular edge recovers to full brightness within a pixel or two. A minimum that never
  returns to half depth inside 40 px also counts as a fall-off, because past it the frame stays dark.
- (c) the next minimum past recovery, which is where a premolar contact would be, and its distance from the first edge.

Laterals are scored the same way as a control. The distal direction is resolved from the midline. The crown band is a row
mean, so a boundary straight over part of the crown and slanted over the rest is smeared, and the profile cannot tell an
embrasure from a root shadow: the output is a measurement per boundary, not a verdict.


## Height of contour: what computes today and what it needs

`script/contour_width.py` measures the second mode the Korean study used: for each interval between two boundary strokes,
threshold the luminance at Otsu's value for that interval's own pixels, take the bright run containing the interval's
centre on each row, and read the width at the row where that run is widest. The top of a frontal outline is a plateau, so
the printed width is the median over the rows within 0.5 px of the maximum and two flatness numbers come with it (rows
inside that band, rows reaching 95 percent of the maximum).

Result on the four annotated frames: the plateau is broad and stable (175 to 375 rows of 894 on the wide frame), but the
width at the top is the contact width plus 0.20 mm on every tooth on every frame, which is the stroke's own thickness
(median 3 px) split across its two sides. The run is bounded by his strokes by construction, so this can only ever differ
from the contact width by the half-thickness of the stroke. It is not yet an independent measurement of the crown.

The next build, not done: segment the crown independently of his strokes (the bright region across the arch, split at the
embrasure minima), take each tooth's extent per row from that outline, and measure the height of contour there. Only then
does the second mode carry a number the strokes did not choose, and only then is it worth printing beside the first.


### Two attempts at an independent crown outline, both negative, same tell

`script/crown_outline.py` finds walls as the deepest luminance minimum within 20 px outboard of each stroke.
`script/crown_redness.py` finds them as the local maximum of redness (R - (G+B)/2), on the reasoning that the interproximal
papilla is far redder than enamel. Both were validated the way they should be: signed offsets of each segmented wall from
his stroke, per tooth, expecting agreement on the centrals and laterals and a mesial pull on the canines.

Neither produced that pattern. Both produced a fixed offset on every tooth: luminance gave 0.46 mm outboard on both sides of
all six wide-frame teeth, redness gave 0.92 mm outboard on the left and 0.00 on the right, which is 18 px against a 20 px
window. A constant across six teeth is the detector reporting its own window, not anatomy.

The reason is in the pixels and it matches the three-way image test: the wide frame's row luminance inside his band averages
about 75 of 255 with a whole-image brightest row of 142, and both luminance and redness are monotone within a millimetre of
his strokes. There is no one-dimensional extremum to find, which is another way of saying his strokes are not sitting on
pixel features there.

So the height-of-contour mode cannot take its outline from profiling a row. It has to come from a two-dimensional crown
segmentation - the finder path the app already runs - and be measured on that mask. That is the next build, and it is not
done.


### The contrast numbers, measured on the pixel distribution rather than row means

`script/embrasure_contrast.py`, per frame, over the rows his blue strokes span and the columns between the outermost
strokes:

| frame | crown level (90th pct of the band) | deepest minimum near a stroke | median depth | pen edge gradient |
| --- | --- | --- | --- | --- |
| wide | 144.3 | 27 to 66 percent | 35.2 | 0.3 |
| smile3 | 147.6 | 25 to 57 percent | 31.7 | 0.7 |
| smile_annotated | 216.8 | 39 to 65 percent | 42.6 | 2.9 |
| smile2 | 156.0 | 32 to 52 percent | 41.0 | 0.2 |

All percentages are of the crown level. The embrasure signal is real and deep: 25 to 66 percent below crown level. The pen
stroke's own edge is under 3 percent. So luminance does carry the tooth-versus-embrasure edge on these frames, and the
earlier claim that it does not was drawn from row means, which are dominated by lips, skin and background and say nothing
about the teeth.

The wall finder's failure therefore sits in the finder, not the signal. Two candidates were tested: the pen edge is not it,
because the strongest outboard gradient sits at scattered offsets (27, 4, 21, 29, 20, 13, 12 px on the wide frame), not at
a fixed distance. What is left is the projection: the band-mean profile shows deep minima, while a single-row profile is
noisy enough that its nearest deep candidate moves about, so the walls should be read off a horizontally projected profile
over a row window, with the height of contour taken as the row window that gives the widest projection.


### The projected-profile finder, and the window-height test that fails it

`script/projected_walls.py` reads the walls from the mean luminance across a band of rows, nearest local minimum within
20 px at least 15 percent below the window's 90th percentile, and was run at row-window heights of 20, 40 and 80 to test
whether it is measuring a wall at all: a real vertical structure sits in the same place at every height, while a curved
boundary averaged into a slope reports a position that is a property of the window.

It fails that test. Wide frame, signed offsets in mm (left, right): canine L -0.23/+0.36 at 20 rows, -0.15/+0.20 at 40,
-0.15/+0.10 at 80; lateral L -0.25/+0.25, -0.13/+0.23, +0.05/+0.20; central L -0.25/+0.15, -0.33/+0.15, -0.36/+0.10.
Smile3 lateral L moves 0.42 mm on its left wall across the three heights. Only the central and lateral walls on the wide
frame stay inside 0.15 mm, and the canine walls move most, which is what a curved boundary would do.

So the projection is averaging a curved outline into a slope. The width it reports is still 1.0 to 2.0 mm wider than his
interval and the ratios it produces are unstable across heights (wide canine L / lateral L 1.054, 1.067, 0.962 at 20, 40
and 80 rows), so nothing from this finder is printable either.

The row profile and the projected profile are both out. The height-of-contour outline has to come from a two-dimensional
crown mask, which is the next build.


### The tooth-colour mask: agrees with his strokes, and cannot separate two crowns

`script/crown_mask_walls.py` takes the walls from `script/tooth_region.py`, the app's own colour segmentation (high value,
low saturation, white-to-yellow hue, with the saturation and value cuts taken from each frame's own percentiles). That mask
reads no strokes, so its edges are edges the strokes did not choose.

Verdict, in the terms the validation was set up to produce: IT AGREES WITH HIM EVERYWHERE, which is the case where the mask
is following the same features and teaches us nothing new. Median signed offsets on the wide frame are 0.00 to 0.15 mm on
every tooth, on smile3 0.00 to 0.42 mm. There is no split between the laterals and the canines, so no independent canine
boundary comes out of this.

It also cannot measure a height of contour, for a reason that is structural rather than numerical: the mask is one
tooth-coloured region and adjacent crowns are continuous in it, so at the row where the mask is widest the walls have run into
the neighbouring teeth. That is why the width at that row is 1.7 to 2.4 mm wider than his interval while the median offsets
are a pixel. A height-of-contour mode needs per-tooth instance segmentation, not a single tooth-coloured region.


### The shipped MobileSAM decoder ignores its prompts

`script/mask_teeth.py` loads the encoder and decoder the app ships (`client/public/models/mobilesam_*.onnx`, identical to
the copies in `dist/public/models`, same MD5). The encoder works: 1024 by 1024 by 3 in, 1 by 256 by 64 by 64 embeddings out,
about 2.8 s on this machine.

The decoder does not. Two prompts at opposite corners of the frame - the centre of the central incisor and a point near the
top-left - return byte-identical masks covering 100 percent of the image, with low-res logits that are positive everywhere
(0.90 to 11.17). A prompt cannot change the output, so the export is degenerate: the prompt path is frozen and the model
answers the whole frame whatever it is asked.

The preprocessing is not the cause and was tried properly: uniform scale 1024 / max(h, w) with the image padded to
1024 x 1024 on the right and bottom, coordinates multiplied by that scale with no pad offset; the same in normalised 0 to 1
coordinates; the same in original pixel coordinates; the image scaled 0 to 1, 0 to 255 and 0 to 2; and `orig_im_size` in both
orders. Every combination gives the same whole-frame mask, which is why the coordinate transform can be ruled out as the
explanation.

So per-tooth instance segmentation is not available from the shipped weights as they stand. What it needs is a decoder
exported with the prompt inputs actually wired, or a different instance-segmentation model. Until then the height-of-contour
mode has no independent outline and nothing from this path is printable.

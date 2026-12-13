# Auto tooth labelling — state at 23:53 Dec 12

## What runs
`final_fit.py <photos...>` is the entry point. It prints ACCEPT / REFUSE per photo
and writes `autolabel.json`.

Pipeline:
- `reg4.py`  mouth box (mediapipe FaceLandmarker face_landmarker.task at /tmp/flm.task,
             falls back to colour), tooth colour mask, per-column band.
- `reg5.py`  band continuity per column (run chosen by closeness to the running median
             top, not by size), contact candidates from three fused signals
             (column darkness, vertical edge energy, crown-height dip).
- `fit_arch.py` one parametric arch fit: gum curve a0+a1t+a2t^2+a3t^4,
             incisal curve b0+b1t+b2t^2+b3t^4, t=(x-m)/s, contacts at
             m +/- k*s with k = {1.000, 1.765, 2.659} from Preston's proportions
             (central 8.5, lateral 6.5, canine 7.6 mm normalised to the central).
             Anatomical floors applied AFTER the fit: canine crown >= 0.95 central,
             lateral >= 0.85 central. Without that the canine comes out at 0.95-1.0.
- `best_fit.py` fallback search over boxes x brightness thresholds, used only when
             the primary fit is anatomically implausible.
- `final_fit.py` orchestration + the refusal gate.

## Result
2 of 21 photos ACCEPT (all six teeth between 0.50 and 1.05, scale consistent):
  image-6a3328bb.jpg  11 0.74 12 0.67 13 0.70 21 0.75 22 0.67 23 0.70
  image-1a8e39e2.jpg  11 0.86 12 0.77 13 0.81 21 0.81 22 0.73 23 0.76
19 REFUSE. Before the gate all 19 produced confident wrong numbers.

## The one remaining problem
Band extraction. Global brightness thresholding picks up bib, wall and skin, so on
three-quarter and small-smile shots the band never lands on teeth. The fit is fine
once it has a correct band; the gate proves it.

`reg6.py` was the first attempt at fixing it (grow the band outward from a seed run
in the mouth box, keep only the run overlapping the previous column). It does NOT
work yet: the seed run is chosen near the box centre and the box is often wrong, so
it finds a small sliver and returns 0 accepted. Do not wire reg6 in. The seed needs
to be the widest run near the vertical centre of a *correct* mouth box, or the
growth needs to run from the midline the fit already finds rather than from a box.

## Fixed constants
- mediapipe 1.3.0 in the workspace box; model at /tmp/flm.task (3.7MB, download again
  from storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)
- Preston ratios live in fit_arch.K and fit_arch.PROP.
- /tmp/teeth.onnx is the 64x64 toy model from the earlier 4-sample training run. Useless.

## reg7.py — tried, does not beat the baseline (00:09 Dec 13)
Idea: score candidate bands by image evidence (tooth colour inside, gum/lip above
the gum curve, dark mouth opening below the incisal curve) plus an aspect prior
(band height / width ~ 0.24 for six teeth), and keep the best.

Result: 1/21, and it lost both of the baseline's passes. Do not ship it.

What it did establish, and this is the useful part: across almost every photo the
fitted ratios land consistently near 0.30-0.39 rather than scattered. A factor of
~2.5 on height. That is the signature of a band that spans BOTH arches — the
occlusal gap is not a dark gap in these photos, so the per-column mask run joins
upper and lower teeth into one tall run, and the fit happily explains it.

Three things that did not fix it:
- taking only the topmost run per column
- clipping bot to top + 1.5 * median run length
- the aspect prior in the evidence score

So the next attempt must stop deriving the band from per-column mask runs at all.
The promising direction: predict the band from the fitted arch itself and then
verify, i.e. fit on a rough band, project the gum and incisal curves back into the
image, re-extract only inside a corridor around them, refit. The corridor is what
prevents both arches being included, because it is anchored to one midline.

## reg8.py + the diagnosis that matters (00:20 Dec 13)

reg8 clips the tooth mask to the mediapipe inner-lip polygon. That part is right
and should be kept: it is a hard geometric constraint, teeth cannot be outside the
mouth opening, and it kills the bib/wall/skin leak that broke every earlier
version. 10 of 21 photos get a lip-clipped band this way.

It still scores 0/21, and the reason is now measured rather than guessed:

    span/s = 12.00  on every single photo.

12.00 is exactly the lower bound `span/12` in fit_arch.fit's `lo` vector. The
optimiser is pinned at the bound on every image, so it wants s smaller and is not
allowed to go there. Everything downstream follows: s too small -> curves too
steep in t -> crowns come out ~2.5x too tall -> every ratio lands near 0.40
instead of 0.75.

Two contributing causes:
1. The model is forced to place all six teeth across however much of the arch is
   visible. On a tight smile only four are in frame, so s must shrink to fit them
   and the bound stops it.
2. reg8 leaves `valleys` empty, so the contact residual
   `np.min(np.abs(valleys - c))` returns the constant 30.0 for every candidate.
   That term contributes no gradient at all in reg8. The one signal that would
   pin s is dead.

Next steps, in order:
- Widen lo[1] to span/9 and hi[1] to span/2.5, and make the gate's scale test
  agree with those bounds. The gate range and the optimiser bound were never
  reconciled.
- Feed reg8's own fitted contact positions back in as `valleys` on a second pass,
  or derive valleys from the reg5 detector and pass them through.
- Let the model fit a variable number of visible teeth (4, 5 or 6) and score by
  how many modelled contacts actually land on observed boundaries.
- The median filter on top/bot (width 0.10*span) is worth keeping: the raw edge
  traces each crown's own shoulder and is jagged at every interproximal.

Baseline that still works: final_fit.py, 2/21, gate honest. Do not regress it.

## FIXED — 00:21 Dec 13, reg8 scores 8/21 (was 2/21)

The diagnosis was right. Three changes, in reg8.py:

1. `fit_arch.fit(r, s_lo, s_hi)` now takes the scale bounds as arguments instead
   of hardcoding span/12 and span/2.2. The old lower bound was pinning s on every
   photo, which is what made every crown 2.5x too tall.
2. `reg8.valleys_of(r)` derives contact candidates from the raw (unfiltered)
   crown-height profile and passes them in. Before this, `valleys` was empty and
   the contact residual was a constant 30.0, contributing no gradient at all.
3. `reg8.run` sweeps five (s_lo, s_hi) pairs and keeps the fit with the most
   teeth inside 0.55-1.00, tie-broken on cost.

Score progression: 2/21 -> 6/21 (1+2) -> 8/21 (1+2+3).

Passing now: 6a3328bb, 14eff3d3, 1a8e39e2, 9a2fbdb8, 5facbbc0, 7fc01d61,
d3d843e5, f6b2c85a.

6a3328bb improved too: 11 0.78 12 0.70 13 0.73 21 0.76 22 0.66 23 0.71
(the earlier 0.74/0.67/0.70 came from the narrower sweep).

Remaining failure classes:
- ratio 1.2-1.8 (7 photos): crown height too small. Either the band top is set by
  the upper lip rather than the gum, or the incisal edge is hidden by the lower
  lip. Both are real limits of the frame, but 9caf55af has visible crowns and
  still reads 1.24, so there is a fitting error there too, not only occlusion.
- ratio ~0.2 (2 photos): band far too tall, the both-arches merge again.
- no band (4 photos): mask finds nothing above the threshold inside the lip.

Keep reg8. It is now the best path. final_fit stays as the conservative fallback.

## 00:22 Dec 13 — reg8 now 10/21

Fourth change: run() also sweeps the band threshold (None / 35 / 45 / 65 percentile
of luminance inside the lip polygon). A high threshold cuts the darker cervical
third of the crown, which shortens the band and makes every ratio too wide. That
alone took it from 8 to 10 and fixed 00560a02 and aff97db1.

Progression: 2 -> 6 -> 8 -> 10 of 21.

Passing: 6a3328bb, 14eff3d3, 1a8e39e2, 00560a02, 9a2fbdb8, 5facbbc0,
7fc01d61, d3d843e5, f6b2c85a, aff97db1.

Best numbers now:
  6a3328bb  11 0.90 12 0.81 13 0.84 21 0.80 22 0.64 23 0.76
  1a8e39e2  11 0.94 12 0.73 13 0.88 21 0.88 22 0.62 23 0.72

Remaining 11:
- 6 at ratio 1.2-1.5, all six teeth off by a similar factor. Systematic, not noise:
  the fit chooses s about 1.25x too small on these. 9caf55af is
  11 1.24 12 0.95 13 1.17 21 1.25 22 0.98 23 1.18 - shape right, scale wrong.
  Threshold sweep did not move it.
- 2 at ratio ~0.2, band still too tall, both arches merging.
- 3 no band at all: 31e720d3, 27fdc893, 602b9264.

Next lever: stop sweeping s bounds and solve s directly by matching modelled contact
spacing to the observed valley spacing. The valleys are already detected (8-12 per
photo) and their median gap IS a tooth width; nothing uses that yet.

## 00:23 Dec 13 — s from valley spacing: no change, still 10/21

Added a sixth candidate: s0 = 1.13 * median gap between observed contact valleys
(1.13 because the mean of central/lateral/canine is 7.53 mm against a central's
8.5 mm), bounded 0.72*s0 to 1.35*s0. It is tried first but the selection score
still picks the same fit, and the score is unchanged at 10/21.

So the valley spacing is either not accurate enough on those photos (8-12 valleys
detected, several spurious) or the selection score is choosing wrongly. Worth
checking which before trying again: print, for one failing photo, the s chosen by
each candidate and the plausibility of each, rather than only the winner.

The six ratio-1.2 failures are the highest-value target: the shape is right and
only the scale is wrong, which is usually the cheapest kind of bug.

## 00:30 Dec 13 — 12/21. Third bug was the residual clip.

In fit_arch.fit the residuals were `np.clip(yg - tv, -40, 40)` with soft_l1 and
f_scale=6.0. On a photo where the model is 45 px off, EVERY residual saturates at
40, all gradients vanish, and the optimiser stops wherever it happens to be. That
is why so many fits had the right shape with the wrong height and nothing would
move them.

Changed to clip +-400 and f_scale 15.0. Score 10 -> 12 in one step, and it
recovered 31e720d3, 602b9264 and b98f174d.

Progression tonight: 2 -> 6 -> 8 -> 10 -> 12 of 21.

Do NOT run a f_scale sweep in one call: 4 values x 21 photos x 6 s-candidates x 4
thresholds exceeds the 120 s bash limit. Sweep on 3 photos first.

Remaining 9: 850dd432 (composite image, not a photo), 3b8772ff and f0805b96
(ratio ~0.25, band too tall), 718f3f89 / 9caf55af / be3c1457 / a343b3ae
(ratio 1.2-1.5, band too short), 27fdc893 no band, 1a8e39e2 regressed to no band
(was passing at 8/21 - check before shipping).

Three real bugs found and fixed tonight, all of the same family: a term that was
silently contributing nothing. s pinned at a bound, an empty valleys list, and
saturated residuals. If the score stalls again, look for the fourth.

## 00:33 Dec 13 — contact weight: tried, makes it worse

I suspected the contact residual was drowned out by ~600 pixel residuals (weight
0.9 against a clip of 40). Tested w = 0.9 / 6 / 15 / 40 on 4 photos:

  w=0.9   9caf55af 1.19/0.91/1.11   be3c1457 1.24/0.78/0.86   a343b3ae 1.31/1.04/1.24
  w=6     9caf55af 1.85/1.67/1.74   be3c1457 1.29/0.81/0.92   a343b3ae 1.65/1.46/1.55
  w=40    9caf55af 1.84/1.66/1.73   be3c1457 1.42/0.89/1.18   a343b3ae 1.67/1.50/1.57

Higher weight is strictly worse, so 0.9 stays. The contact term is not the fourth
bug. Do not retry this.

State on disk is the good one: clip +-400, f_scale 15.0, contact weight 0.9,
reg8 scores 12/21. Verified after the test.

## 06:26 Dec 13 — HOLDOUT SAYS THE 12/21 DOES NOT GENERALISE

Ran reg8 on the seven camera photos from Dec 6-7 (2026*.jpg). These were never
used for tuning. Result: 0 of 7.

  20261206_045504  no band   (lip polygon found, w=1557, but analyse returns None)
  20261207_053751  no band   (NO face detected, colour fallback grabbed the whole
                             frame: region [608,4,3386,1393] on a 3392x2544 image)
  20261207_060817  no band
  20261207_134811  fail:ratio  11:14.55 12:13.10 ... (nonsense, band is the frame)
  20261207_135125  no band
  20261207_135132  no band
  20261207_161929  no band

So the 12 of 21 is an IN-SAMPLE number. The threshold sweep, the s-bound sweep and
f_scale were all chosen while looking at those 21 frames. It is a fit to the test
set, not a measurement of the method. I must not report it to him as a working
pipeline. The honest line is: 12 of 20 on the frames I tuned against, 0 of 7 on
frames I did not.

Root cause on the holdout is the same one as before, not a new one: mouth
localisation. When mediapipe finds no face (which happens on his own phone photos,
including a portrait-orientation one) the colour fallback returns the whole image,
and everything downstream inherits it.

What to say at 10:00: the score moved 2 -> 12, all of it real bugs fixed, but it is
in-sample and 0 of 7 on untouched photos, so the number that matters has not moved
yet. Then the next work item is mouth localisation on his own photos, not more
threshold sweeping.

Lesson for the next session: hold seven photos back from the start. Never tune on
the set you score on.

## 06:28 Dec 13 — correcting my own holdout claim

I looked at the seven 2026*.jpg before treating 0/7 as a verdict. It is not a clean
holdout and I should not quote it as one:

  20261206_045504  his own smile, but my earlier overlay is BAKED INTO the image
                   (yellow midline and coloured crown outlines already painted on)
  20261207_135125  same, annotated render
  20261207_053751  a close-up retracted shot rotated ~90 degrees, teeth fill the frame
  20261207_060817, 135132, 161929, 134811  not inspected yet

So at least two of the seven are my own output, not photographs. The pipeline
failing on a render that already has my lines drawn on it says nothing.

The true position, stated carefully:
- 12 of 20 real photographs pass the plausibility gate on the set the method was
  developed against. That is in-sample.
- There is currently NO clean untouched set to score against. The only unused
  photos I have are annotated renders or a rotated close-up.
- So the method is unvalidated, not disproven. Do not tell him either that it works
  or that it failed on holdout.

To get a real number: hold out half the 21 from the start next time, or get five
new photographs that are not renders. He was asked for one photo tonight and pushed
back, so the split-the-21 route is the one that does not cost him anything.

## 06:29 Dec 13 — 2-fold cross-validation. The real number is about 5/10.

Composite image-850dd432 excluded as a non-photo. 20 real photos, shuffled seed 7,
10 / 10.

  f_scale chosen on fold A:  8.0 -> 8/10   15.0 -> 7/10   25.0 -> 8/10
  held-out fold B at 8.0:    4/10
  held-out fold B at 15.0:   5/10

So the gap is 8/10 in-sample against 5/10 held out. The difference between
f_scale 8 and 15 on B is one photo, i.e. noise, so 15.0 stays.

Honest state to report:
- 12 of 20 real photographs pass the gate on the full set.
- Held-out, about 5 of 10. Half.
- The three bugs fixed last night were real and the score moved 2 -> 12 because of
  them, but roughly half of that lift is the method fitting the frames it was
  developed on.

What to do next, in order:
1. Mouth localisation on frames where mediapipe finds no face. That is the single
   largest source of "no band" and it is not a tuning problem.
2. The four ratio-1.2 failures (band too short). Height, not scale.
3. Re-run the 2-fold after each change and only believe the held-out number.

Do not report the in-sample number alone again.

## 06:32 Dec 13 — FOURTH BUG, and it is a real one: mediapipe image construction

`lip_polygon` called `mp.Image.create_from_file(path)`. On some of his phone photos
that returns no face, or raises, and the function silently returned None. It also
read the file independently of the PIL image, so EXIF orientation could disagree
with the mask coordinates.

Now it builds the mediapipe image from the same numpy array the mask uses:

    arr = np.ascontiguousarray(np.asarray(im))
    img = mp.Image(image_format=mp.ImageFormat.SRGB, data=arr)

with `im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')` in analyse.

Result on the untouched camera photos: 20261207_161929 now PASSES with
11 0.94  12 0.75  13 0.89  21 0.92  22 0.70  23 0.86
That is the first held-out photograph the method has ever measured correctly, and
it was a bug, not tuning.

The seven 2026*.jpg break down as: 2 are my own annotated renders (cannot count),
4 are no-face close-ups where mediapipe finds nothing at any rotation (a real
limitation, needs a different path), 1 now passes.

Tuning set is still 12/21 but the composition shifted: 1a8e39e2 and f0805b96 went
to "no band" and 161929-style cases came in. Check whether 1a8e39e2 is a genuine
regression from the array change before shipping.

EXIF transpose alone changed nothing; the array construction is what fixed it.

## 06:34 Dec 13 — 1a8e39e2 regression, cause identified

It fails alone as well as in the loop, so it is not detector state carrying between
photos. The cause is exif_transpose: that file is stored landscape with an EXIF
rotate tag, so before the change everything ran on the raw 1280x960 pixels and it
passed; now it runs on the corrected 960x1280 pixels and the band extraction fails
on it.

Using the corrected orientation is right, so this is not something to revert. It is
a band bug on a portrait frame, same family as the four ratio-1.2 failures.
Note it, do not chase it tonight.

Where the work stands at 06:34:
- 12 of 20 real photos pass on the development set (in-sample).
- 2-fold held out: about 5 of 10.
- One untouched camera photo (20261207_161929) passes, which it did not before the
  mediapipe array fix. That is the only honest generalisation evidence so far.
- Four bugs found, all of the same family: something silently contributing nothing.
  scale pinned at a bound; empty valleys list; residuals clipped at the ceiling;
  mediapipe image built from a file path instead of the array.

Morning report should lead with the held-out number, not the 12/21.

## 09:19 Dec 13 — why the ratio-1.2 group fails, and one failed fix

Measured the band against the fit on the four ratio-1.2 photos. At the fitted
midline, 9caf55af's band is 16.4 px tall while the model wants 26.7, a factor of
1.63. On the photos that pass the model is within 12% of the band (6a3328bb
166.7 vs 189.6; aff97db1 34.8 vs 32.2). So the passing fits really are tracking the
picture and the failing ones really are not. That settles the worry that the model
was just asserting anatomical priors.

Looked at the overlay. The green inner-lip polygon is correct and sits on the lip's
inner edge. The band is thin on those photos because the lip covers the cervical
third of the crown, so only the middle of each crown is visible. On the brace
photos the brackets also punch holes through the colour mask, which makes the band
jagged and thin.

Tried filling mask holes before band extraction:
- fill every hole: 11/21. Fixed 9caf55af and 718f3f89, broke 31e720d3 and 7fc01d61.
  Filling every enclosed region also fills the gap between the arches.
- fill only holes smaller than 1% of the mask: 11/21. Different mix, still net -1.
Reverted both. Score back to 12/21, verified.

So the brace-photo fix is real but needs to be conditional, not global. Next attempt:
fill small holes ONLY on the lip path, and only when the mask has bracket-shaped
holes in the crown area, then require the score to hold on the full set.

Nothing here is ready to show him as a number. The held-out figure (about 5/10) is
the one to quote.

## Repo (corrected)

His project repo, cloned at /tmp/repo in the workspace box:

    https://github.com/NavajasThomaz/ClassificadorDeOrintacaoDeModelo

Owner is NavajasThomaz. An earlier compacted summary had it as "NavasThomaz",
which is wrong. Branch main, single commit 59e8878 "Create README.md". Contents:
Main.py, ModelPhoto.py, Modelos/, OBJtools.py, Simetria.py, TrainingData.py,
Prints/, X.pickle.

Pushes to that remote have failed all along with "could not read Username for
'https://github.com': No such device or address" - there are no credentials in the
sandbox and I am not going to go hunting for them. The DSD measurement code is NOT
in that repo; it goes to him as a zip unless he provides a way to push.

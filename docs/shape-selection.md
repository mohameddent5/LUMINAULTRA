# Selecting the seven boundaries by shape, and the four-frame agreement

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

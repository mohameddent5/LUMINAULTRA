# Enclosure as the enamel definition: tested, and it does not work

The hypothesis: enamel is a bright low-chroma region BOUNDED by dark, so a valley test on luminance along a
vertical scan, connected across the row, gives a band whose two dark edges are the free gingival margin and the
incisal edge, with no mouth region and no colour model.

Implementation: script/enclosure.py, `enamel_enclosed`. Per column, bright runs (L at or above the frame
band's 60th percentile, chroma at or below the 55th) that have a dark minimum within 28 px above and within
28 px below, each at most 0.85 of the run's mean; then a 15 px horizontal bridge and a component width filter
of 80 px. Every threshold is a percentile of the frame's own band photometry.

## Result

    frame                       band rows      coverage  columns  enclosed columns
    smile_annotated             608 -  946      0.17      0.32     839 / 2212
    smile3_annotated            772 - 1133      0.23      0.59    1034 / 1659
    smile2_annotated           1027 - 1241      0.15      0.33     579 / 1659
    20261206_045504            1879 - 2240      0.13      0.44    1261 / 2544
    plate c4278a6f              192 -  490      none      none      13 / 1280

Scored the same way as everything else (enamel present within 40 px either side of the candidate), enclosure
does not separate his contacts from the chain's:

    smile_annotated   his median 0.00 (2 of 9 at 0.5)   chain median 0.00 (2 of 9)
    smile3            his median 0.39 (2 of 18)         chain median 0.31 (0 of 8)
    smile2            his median 0.00 (1 of 9)          chain median 0.00 (1 of 9)
    20261206_045504   his median 0.00 (0 of 21)         chain median 0.09 (0 of 12)

The plate produces no band at all: at 13 enclosed columns out of 1280 the width filter removes everything, and
loosening the drop to 0.92 and the bright cut to the 50th percentile still gives 114 columns and 0.015
coverage. At the plate's tooth centres the column is 90 percent bright (L p10 207, median 225), so within the
band searched there is no dark line above or below to close the run.

## Why it fails, stated plainly

Enclosure needs the dark lines to be inside the window being searched. A band that already contains only the
crowns has no dark inside it, and a band wide enough to contain the shadows is exactly the region problem
enclosure was meant to remove. That is circular, and it is why the plate - where the teeth fill the band -
closes nothing. On his crops it partly works (13 to 23 percent coverage) but leaves most of his own contacts
with no enamel either side, so it is no better than the colour mask it was meant to replace.

By the rule set for this test, the plate must not regress and it does. Enclosure, as defined, is refused. It is
not tuned to fit his four frames.

## What is left

The two-sided contact test is still the right shape and still blocked on the enamel mask. The fallback named
before this test began is two-shot: the wide frame carries scale and the arch from the lips aperture, the
close frame carries the contour inside a region transferred from the wide one. That is the next route and it is
a different build, not another threshold.

# Row fit: two measured negatives (dev table, 9 plates, 94 marks)

Baseline (finder contacts as they are): 57/94 at 12 px, 72/94 at 20 px, 27 false (7 beyond the annotation).

1. Width geometry alone (split over-wide teeth evenly, fill holes wider than 0.8 median):
   pooled 57/72, zero gain. It adds teeth (ex12 6 to 9, ex10 5 to 8, ex7 6 to 8, ex6 8 to 9) but even-split borders land more than 20 px from the marks.
2. Global DP over column-valley candidates (widths 0.5-1.5 median):
   raw: 49/68, 47/64, 42/59, 38/53 depending on width range; worse than baseline everywhere.
   Anchored (finder contacts kept, new contacts only inside a stretch wider than 1.4 median):
   57/72 identical, but 11 new contacts, all more than 20 px from any mark.

Cause (measured): the marked contacts sit on weak valleys (ex12 832: 0.08, 535: 0.08; ex6 238: 0.07, 384: 0.06 and 25 px from the nearest valley, 866: 0.10, 956: 0.10; ex12 912 has no valley within 40 px). ex12 has 73 candidate valleys, ex6 49, so any threshold that keeps the real ones keeps dozens of false ones.
Conclusion: on these photos the marked contacts are not visible as a valley or gradient at this scale. No classical fit finds them. A model, not a fit.
Scripts: /tmp/rowsim.py, /tmp/dpsim.py, /tmp/anch.py (copied to tools/eval/rowfit-offline/).

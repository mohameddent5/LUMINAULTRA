# Finder experiments, 2026-12-06 (local, not deployed)

App-path numbers on 4 plates, truth = 30 hand-marked borders (ex4, ex3 exact; ex5x, ex6x eye-verified).
Baseline reproduced in the local static build: 23/30 hits12, 25/30 hits20, 4 false.
Every row below was measured through the app path (outlines -> merge within 12 px -> hits), not offline.

| experiment | ex4 | ex3 | ex5x | ex6x | total hits12 / hits20 |
|---|---|---|---|---|---|
| baseline | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| narrow-mask floor exemption + containment dedupe | 5/7 | 6/6 | 6/9 | 5/8 | 22 / 25 |
| narrow edge-mask retention | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| candidate floor 0.80 -> 0.70 | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| 20x20 grid on ex5x | - | - | 6/9 | - | - (extra false sliver) |
| enhanced contrast pass forced on | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| row-band encode only (band 0.08-0.68) | 6/7 | 5/6 | 6/9 | 5/8 | 22 / 26 |
| additive row-band merge (box level) | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| box-level split (inert: contours come from labels) | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| band pad 0.18 -> 0.30 | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| relaxed cut gates | 7/7 | 6/6 | 6/9 | 5/8 | 24 / 26 |
| gamma 0.7 exposure lift, forced | 6/7 | 6/6 | 6/9 | 5/8 | 23 / 25 |
| width prior (darkest internal column) | - | - | 6/9 | - | no cut taken |
| contact-line split | - | - | 6/9 | - | no cut taken |
| **row-band label cut (KEPT, commit 77e1877)** | **7/7** | **6/6** | **6/9** | **5/8** | **24 / 26** |

## What actually changed the number

The row-band label cut: a second SAM pass on the row band, then, where a band tooth sits inside a full-frame mask at
least 1.6x wider, the label map is cut at the band tooth's own edge. It gains ex4's truth 148 (contour 36-140) and
changes no other plate. Cost: one extra encoder + grid decode, about 22 s per photo.

The lesson behind three of the negatives: the drawn contours come from the mask label map (studio.tsx builds the
instance map from sam.labels), so any change to the boxes/borders array alone is invisible.

## The exact remaining gap

6 of 30 truth borders are out of reach of gate, band, exposure or geometry changes:
- ex5x: 900 (a 22 px overrun past the tooth end, not a merge), 1145 and 1175 (a 30 px sliver tooth at the frame edge).
- ex6x: 58 (row start), 1105 and 1250 (a sliver at the right edge).

Closing those needs a proposal source the finder does not have. A model trained on his own marks would be it, but
there are 26 hand-marked teeth across 4 photos on this machine, and a leave-one-plate-out fine-tune on 3 of them
scored 0/9 hits12 on the held-out plate (sample size 1 photo, 9 borders).

Local-only assets, never in git: /tmp/teeth_local (26 masks + boxes + labels.json), /tmp/train_local3.py,
/tmp/box_score.py.

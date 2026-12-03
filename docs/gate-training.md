# Candidate-gate training, first experiment (2026-12-03)

Question: can a small model learned on candidates we generate ourselves beat the hand-tuned
candidate gate (the code that decides which finder masks are teeth)? Measured on the real dev
photos, never on the locked frames (ex20-27).

## Data

| Set | Source | Count | Labels |
|---|---|---|---|
| Synthetic training | synth.py mouths (seeds 0-49), run through the real finder | 50 mouths, 495 candidate masks, 299 teeth | exact: a candidate is a tooth when its centre falls inside a synthetic tooth box and its width is within 0.55-1.6 of that box |
| Real test | dev photos ex2-ex12 (10 frames) | 116 candidate masks, 37 teeth | a candidate is a tooth when its left and right edges each land within 16 px of a dev truth border |

Coordinates: the finder stores candidate masks in the mouth crop's frame. The diagnostic dump
carries toCanvas {rx, ry, k} so a candidate converts as x_canvas = rx + x * k. Verified on ex2:
6 of 8 candidates have both edges on a truth border, and the two that do not are whole-frame
masks. Without this conversion every label is wrong (an earlier run of this experiment used the
raw coordinates and produced meaningless numbers).

## Model

Logistic regression on ten features the finder already computes or that follow from its output:
area fraction of the region, solidity, aspect, brightness over the brightness floor, redness
under the redness floor, prompt IoU, width over the median candidate width, vertical offset from
the row anchor, height over the median height, horizontal offset from the row anchor. Fitted on
the synthetic candidates only, then applied to the real candidates.

## Result on the real dev photos

| Gate | Precision | Recall | Selected |
|---|---|---|---|
| Hand gate | 0.516 | 0.865 | 62 of 116 |
| Learned, threshold 0.3 | 0.432 | 0.946 | 81 |
| Learned, threshold 0.4 | 0.449 | 0.946 | 78 |
| Learned, threshold 0.5 | 0.473 | 0.946 | 74 |
| Learned, threshold 0.6 | 0.462 | 0.811 | 65 |
| Learned, threshold 0.7 | 0.500 | 0.811 | 60 |
| Learned, threshold 0.8 | 0.435 | 0.541 | 46 |

The model above includes the neighbour features (gap to the nearest candidate on each side, how
many candidates share the vertical band, width ratio to those neighbours). At the same recall as
the hand gate (0.865) it reaches precision 0.478 against 0.516; the only point above the hand
gate's precision (0.520 at threshold 0.8) gives up 16 points of recall. Data volume does not close the gap. Precision at matched recall was 0.467 at 21 mouths, 0.478 at
36 and 0.473 at 50: flat within noise. The hand gate stays ahead at 0.516.

Verdict after three sizes: the learned gate does not beat the hand gate on real photos, and more
synthetic mouths do not change that. The limit is the synthetic-to-real gap, not the amount of
training data. This item is closed; the effort is better spent where the measured gap is larger
(candidate generation and contour snapping), and the hand gate stays.

## Conclusion

The learned gate does not beat the hand gate. It buys recall (up to 1.00 against 0.865) and pays
for it in precision (0.42-0.47 against 0.516), and precision is the part the owner notices: a
false candidate becomes a stray outline on the face. At no threshold is it better on both.
So it does not ship, and nothing in the app changed.

## What would change the answer

1. More synthetic mouths. 21 mouths and 117 teeth is a pilot, not a training set; the renderer
   can produce hundreds, and each finder run costs about 20 s, so collection is bounded by
   machine time, not by data availability.
2. Features that describe a candidate's neighbours. The gate judges each mask alone, while the
   hand gate's real strength is the row: a mask one tooth-width from its neighbour that shares
   its vertical band is a tooth. Neighbour gap, neighbour count and row membership are not in
   this feature set yet.
3. The synthetic-to-real gap. A gate trained on rendered mouths inherits the renderer's blind
   spots (flat lighting, no lip shadow, no brackets). The dev photos are the only acceptance
   test, which is why this table is the one that counts.
4. The app's real recall is not the candidate-pool recall measured here: it also depends on how
   many candidates the prompt grid produces. A gate can only re-rank what it is given.

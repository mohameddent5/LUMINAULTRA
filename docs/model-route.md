# Detector route: measurements and licence notes (test only, nothing shipped)

## Zero-shot measurements (dev table, 94 marks, locked set never used)
Checkpoint: yolo26n-seg (and s) from the paper's public repo, no tuning. Score = per-tooth box left/right edges vs marks.
- Finder baseline: 57/94 at 12 px, 72/94 at 20 px.
- yolo26n 640 raw 70/82, edges over 20 px from a mark 64-80 of ~216-254. 1024 is worse (browser: 64/74).
- Dedup (IoU 0.5 / 0.7 of smaller) + row filter (centre y within k x median box height of the largest cluster): k=0.6: 66/79, false 33 of 154; k=0.4: 62/73, false 32; k=0.8: 67/81, false 56; k>=1.0: 70/82, false 60+.
- Row 0.6 plus finder edges not already matched within 12 px: 70/82, false 38.
- Row 0.6 AND finder agree within 12 px: 57/70, false 9 (essentially the finder).
- Pairing a contact into one border: 51/68. His marks are per-tooth edges (near pairs at one contact), so keep two edges.
- Browser path (onnxruntime-web WASM, 1 core): load 1.15 s, inference 320-460 ms at 640, 420-740 ms at 1024.

## Licence (not a legal opinion)
The candidate checkpoints are Ultralytics-format derivatives. Ultralytics code is AGPL-3.0 (or an enterprise licence). The Zenodo deposit is CC BY 4.0 for the data/code it states, but whether weights trained with Ultralytics inherit AGPL is a question to settle with the authors / Ultralytics before shipping. If shipped as AGPL-3.0: users who interact with the software over a network (a web app for dentists) must be offered the complete corresponding source of the covered work, including our modifications, under AGPL. Our own code linked into it would need the same terms. The alternative is an Ultralytics enterprise licence (paid) or a permissive stack.

## Permissive-stack training path (plan, not started)
- Model: YOLOX (Apache-2.0) or Mask R-CNN via torchvision (BSD-3). Both export to ONNX and run in onnxruntime-web.
- Data: Mohamed's own photos with his labels (private, never in git), plus the CC BY 4.0 Zenodo set (record 14827784; check its terms and attribution requirement before use, and that its images may be used for training).
- Using the AGPL model's predictions as a labelling aid (pre-labels that a person then corrects): open question. The licence on a model governs the model and arguably its distribution, not its outputs, but this is not settled for training-data derivation. Flag to Mohamed / counsel. Do not assume.
- Design plates (screenshots from design software) are style targets only, never training or eval.
- Eval stays the 94 dev marks; locked ex20-27 untouched until a final run.

## App-path results (browser, flag ?detector=1, dark; weights only local) and the exact gap
Finder baseline through the app path: 57/94 at 12 px, 72/94 at 20 px, 27 false (7 beyond).
- Detector only, mask extent (v1): 51/65/35. Box-extent superellipse + sliver drop (v2): 54/70/35.
- Hybrid (finder teeth kept; detector splits merges and fills holes): 54/64/25 (3 beyond). Offline edge score of the same hybrid: 64/80, false edges 21 vs 12.
- Per plate hybrid (12/20 px, finder in brackets): ex2 7/7 [7/7]; ex4 6/6 [6/6]; ex5 4/4 [4/4]; ex6 5/8 [6/10]; ex7 6/6 [6/7]; ex8 5/8 [5/9]; ex9 3/4 [3/4]; ex10 7/8 [9/10]; ex12 11/13 [11/15].
Gap: the offline edge score (64-70 / 80-82) does not survive the app path (54 / 64-70). Cause found in code: autoDesign keeps the 6 teeth nearest the midline as the designed teeth (slice(0, 6)), draws at most 2 extra premolar contours per side, and drops contours outside the detected row (autoDesign.ts around lines 180 and 556-561); the editor and the table read only those. So extra detector teeth (splits and holes beyond 6 + 2 per side) are discarded and a split can change which 6 are chosen. Offline scoring counted every box edge. To use a detector fully, the drawing/tracing stage has to accept an arbitrary ordered row (8 to 10 teeth), not 6 + 2 per side. That is a change in autoDesign/designDraw, not in the detector.

## Full-row drawing (flag on only), app path, 94 marks
autoDesign draws up to 5 extra contours per side (was 2) when ?detector=1, with a loose size/clip filter.
Finder (flag off, re-verified): 57/72/27 false (7 beyond), ex13 borders identical.
B hybrid + full row: 63/75/37 false (6 beyond). A detector-only (?detmode=A) + full row: 63/77/47 false (13 beyond).
Recall is up (+6 at 12 px, +3 to +5 at 20 px), but false is up (+10 / +20), so the gate (false not up) is not met.
Remaining gap: false marks come from extra drawn contours (ex6 12-14, ex7 5-7) and need a stricter row filter.

## Tightened extra-contour filter (flag on, hybrid B, app path, 94 marks)
Bar: above 63/75 with false <= 30. Not met.
- Filter 1 (full unit filter + chain): 44/52 on 73 marks, extras dropped, no gain (run stopped, 2 plates missing).
- Filter 2 (loose size + row band 0.6 + chain): 56/66/27. Worse than finder (57/72).
- Filter 3 (row band 1.0 + chain: gap <= 0.8 tooth, overlap <= 0.4, width 0.4-1.5 of the previous tooth): 59/70/27 false (5 beyond). Finder 57/72/27.
- Loose, no chain: 63/75/37.
Gap: the extras that add recall (ex2 +2, ex12 +2) and the extras that add false marks (ex6, ex7) pass the same size/band/chain rules. Rule-based geometry does not separate them.
Render look: ex12 draws ragged slivers at the row ends; ex6 draws narrow stacked slivers beside the decayed teeth; ex2 draws 6 plausible teeth.

## Area-based dedupe at row ends (flag on, hybrid B)
Overlapping contours (overlap > 0.3 of the narrower) keep the larger box area; any contour overlapping a row tooth is dropped. Result 59/70/27 (5 beyond), identical to filter 3 per plate. The slivers are not overlapping duplicates by x-extent, so the rule removes nothing. Bar (above 63/75, false <= 30) not met. Finder stays live. Flag stays dark.

## Learned keep/drop on detector edges (offline, leave-one-plate-out over 9 dev plates, 94 marks)
Candidates: finder edges plus all deduped yolo26n edges at 640. Label: edge within 12 px of a mark. Logistic on 2, 4 or 6 features (conf, width/median, mask area, neighbour overlap, distance to finder edge, row band). Threshold chosen on the training plates only. Edge-false counts edges more than 20 px from any mark (finder 12, hand hybrid 64/80/21).
Held-out (12 px / 20 px / edge-false), finder kept: allowed false = finder: 57/72/13. +5: 60/73/16. +9: 61/73/25 (4 features), 61/73/22 (2 features). +20: 63/74/31.
Gating the finder edges as well: 40-43 / 56-58 / 7-12 (worse).
Hand-written hybrid (no fitting) is 64/80/21, so the fitted version does not beat it.
Among detector edges more than ~12 px from any finder edge (76), 17 are within 12 px of a mark. AUC for "near a mark": conf 0.24, width 0.29, mask area 0.31, overlap 0.40, row band 0.52 (all-detector-edge AUC is 0.45-0.52, no signal). Higher confidence, wider and larger extras are less likely to be near a mark, so the features carry a weak signal, but in the wrong direction for a keep rule.
Ceiling: finder plus all detector edges put a candidate within 12 px of 75 of 94 marks (79.8%) and within 20 px of 84. 80/94 at 12 px is not reachable by selecting among these candidates.

## Few-shot fine-tune pilot and mark noise (offline, held-out plate only)
Fine-tune yolo26n-seg (backbone frozen 10 layers, AdamW 0.002, 80 epochs, flip/scale/rotate/colour/erasing, batch 2, 640) on 8 dev plates, test on the 9th. Labels are pseudo boxes: zero-shot detector boxes (row-filtered) with x edges snapped to his marks when within 0.3 tooth width. No hand boxes exist, only x marks.
Held-out, edges from dedup + row + width filter (12 px / 20 px / false), zero-shot -> fine-tuned: ex12 (18 marks) 15/16/2 -> 13/15/2 (conf 0.1: 13/15/3); ex6 (14 marks) 7/12/9 -> 7/10/9 (conf 0.1: 10/11/12). No gain. Two of 9 folds run, stopped.
Mark noise: marks sit a median 6 px from the nearest detector edge and 9 px from the nearest finder edge (1280 px scale, median tooth width 117 px). 17 pairs of marks at one contact are 8-25 px apart (mostly 10 px). Half-normal fit: sigma about 9 px for detector vs marks, so 12 px is about 1.3 sigma. That caps a hit rate near 83% for the detector as it stands; the marks cannot be shown to be more accurate than about 5-10 px. 80% at 12 px is a measurable target only if the model error is at or below the mark noise.

## Fine-tune pilot 2 (public data, Roboflow TeethFrontViewSegmentation, CC BY 4.0)

Data: 57 unique photos x9 augmented, one-class tooth polygons, 531 train / 8 val, stretched 640. Weights are ultralytics derivatives: test only, never in git.

Training: yolo26n-seg, freeze 10, imgsz 512, batch 2, AdamW lr0 0.002, fraction 0.35, 8 epochs, checkpoint every epoch, CPU.

Offline (box edges, 12px/20px/false of 94), held out on the 9 dev plates:
| epoch | conf 0.5 | conf 0.6 |
| 1 | 40/59/63 | 40/55/53 |
| 2 | 54/67/43 | 49/61/38 |
| 3 | 49/65/48 | 48/63/41 |
| 4 | 65/80/25 | 67/80/24 |
| 5 | 56/73/45 | 56/72/42 |
| 6 | 52/69/47 | 51/68/43 |
| 7-8 | 50/63/55 | 47/60/46 |

Peak at 4 epochs, then overfit on 57 photos. Peak beats finder 57/72/27 and zero-shot 63/77/47 offline.

App path with the 4-epoch checkpoint as ONNX: 57/94 at 12px, 72/94 at 20px, 27 false (7 beyond). Finder: 57/94, 70/94, 27 false. Ties the finder, does not clear the bar. The app runs detector conf 0.25; the offline peak needs 0.5-0.6, so the app-path conf is the next thing to test.

Tested and rejected on the same checkpoint (offline, 9 dev plates, 12/20/false of 94):
- TTA with horizontal flip, boxes mirrored back and merged: 63/80/37 at conf 0.5 vs 65/80/25 plain. More false, fewer at 12px.
- Ensembling checkpoints (union of boxes then dedupe/row filter): epochs 1-3 60/73/50, epochs 3+4 66/79/34. The weak early checkpoints only add false boxes.
- Confidence sweep on the peak checkpoint: 0.5 -> 65/80/25, 0.6 -> 67/80/24, 0.65 -> 59/75/27, 0.7 -> 54/72/28.

So the ceiling is a single 4-epoch checkpoint at conf 0.5-0.6, 67/80/24 offline.

### App-path caveat (corrected)

The app-path table only measures the detector when the harness URL carries the flag: dlive.mjs goes to BASE + "?t=", so BASE must be `http://127.0.0.1:5059/?detector=1` (and `&detmode=A` for detector-only). Without it the run measures the finder and the numbers are 57/72/27 whatever the detector does.

Flag-on app path with the fine-tuned 4-epoch checkpoint (9 dev plates, 12/20/false of 94):
- detector only (`?detector=1&detmode=A`): 46/63/52
- hybrid (`?detector=1`): 58/71/40
- finder: 57/70/27

Offline the same checkpoint scores 66/78/51 at conf 0.25 and 67/80/24 at conf 0.6, so the app path loses the gain after detection: fewer teeth survive to borders than the model finds (ex2: 8 boxes, 7 after the sliver filter, 6 teeth out). Next: find the drop between detection and borders in the A path (autoDesign caps the row at 6 front teeth plus 2 premolars per side; crop and row stages run before borders).

## IOP-Compass (checked, licence blocks a shipping model)

ditto.ing.unimore.it/iop-compass: 5,000 intraoral photographs, 1,000 patients, five standardized views each, expert-verified tooth-instance masks with FDI numbers (PNG plus a JSON of FDI boxes per view). Download needs a free account; release is IOP-Compass-v4.zip plus a samples zip.

Licence badge on the dataset page: CC BY-NC-SA 4.0. NC bars commercial use of the data and of models trained on it; SA would carry over to derivatives. Stricter than the Roboflow TeethFrontViewSegmentation set (CC BY 4.0, attribution only), which stays the usable public source for the fine-tune.

### Lower-lr rerun (tfv4)

Same data and setup, lr0 0.0008, 12 epochs, checkpoint every epoch. Held out on the 9 dev plates (12/20/false of 94):
- epoch 8: conf 0.5 63/82/31, conf 0.52 63/81/29, conf 0.55 55/75/34
- epoch 11: 62/76/39; epoch 6: 53/72/34
Noisier than tfv3, more 20px recall, no 12px gain. Best overall stays tfv3 epoch 3 at conf 0.6: 67/80/24 (re-measured). Weights kept outside the repo at ~/models/tfv3/epoch3.pt and ~/models/tfv4-epoch7.pt.

## IOP-Compass pilot (CC BY-NC-SA, research only, closed)

Data: 306 frontal images with per-tooth polygon masks (8,127 tooth instances, both arches) pulled from the DITTO release; YOLO-seg set at 297 train / 9 val. Weights under ~/models only, never in the repo.

Held out on the 9 dev plates (12/20/false of 94); finder baseline 57/70/27:
- frozen backbone (freeze=10), 6 epochs at 512: 0/0/0 at conf 0.3-0.5; 5 more epochs at 384 gave 29/47/19 at conf 0.05
- unfrozen, 3 epochs at 448 from that checkpoint: 51/67/27 at conf 0.055, 51/68/29 at conf 0.05 (51/68/29 when inferred at 512)
- unfrozen from the pretrained base, 3 epochs at 512: 46/59/22 at conf 0.05
- 5 unfrozen epochs degrade to 41/59/30, so it peaks early on this set

Conclusion: with the backbone unfrozen it reaches 51/67/27, which is 6 fewer 12 px hits and 3 fewer 20 px hits than the finder at the same false count, and below the licensed Roboflow tfv3 route (67/80/24 offline). The frozen-backbone stall was the blocker, not the data. Route closed as not better; nothing from it enters the app or the shippable path.

## App-path border source (flag-on, dark)

Detector borders now come from the detector's own box edges instead of the synthesised superellipse mask extents. Measured on the 9 dev plates through the app path (12/20/false of 94, finder 57/70/27, offline detector-only 67/80/24):

- before: hybrid 58/71/40
- after: hybrid 66/80/55, detector-only (detmode=A) 66/80/55

Hits now match the offline detector-only result; the false count is still 55 against the offline 24, so the app emits roughly twice the edges per tooth that the offline rule does. Next step is to emit exactly the two box edges of each surviving tooth.

Detector conf threshold 0.25 -> 0.6 (the offline peak). App path, 9 dev plates, flag-on dark, 12/20/false of 94:

- finder baseline: 57/70/27
- app path, borders from box edges, conf 0.25: 66/80/55
- app path, borders from box edges, conf 0.6: 61/76/12 (ex2 9/9/0, ex4 6/6/0, ex5 3/4/3, ex6 7/10/3, ex7 6/8/1, ex8 7/9/0, ex9 3/4/3, ex10 9/10/1, ex12 11/16/1)
- offline detector-only reference: 67/80/24

First app-path table above the finder on all three axes. Weak plates against the offline run: ex5, ex6, ex9.

Per-plate, offline detector-only at conf 0.6 (teeth/edges then 12/20/false) against the app path at conf 0.6:

| plate | offline | app |
| --- | --- | --- |
| ex2 | 6 teeth 8/8/0 | 9/9/0 |
| ex4 | 8 teeth 6/6/4 | 6/6/0 |
| ex5 | 6 teeth 3/4/5 | 3/4/3 |
| ex6 | 15 teeth 8/13/7 | 7/10/3 |
| ex7 | 8 teeth 6/7/4 | 6/8/1 |
| ex8 | 6 teeth 8/9/0 | 7/9/0 |
| ex9 | 5 teeth 5/6/2 | 3/4/3 |
| ex10 | 8 teeth 11/12/1 | 9/10/1 |
| ex12 | 7 teeth 12/15/1 | 11/16/1 |

The app trades 6 hits for 12 fewer false edges overall; the losses are ex9 (-2), ex10 (-2), ex6 (-1 at 12 px, -3 at 20 px), ex8 (-1). ex9 is not a missing-teeth problem: the app finds 8 teeth there against the offline 5 and still scores lower, so its boxes on that plate are badly placed.

### Leave-one-plate-out on conf (offline detector-only, 9 dev plates)

For each plate, pick the conf that maximises 12 px hits on the other eight, then score the held-out plate:

- LOPO conf: 61/76/34 of 94 (ex2@0.6 8/8/0, ex4@0.4 3/3/12, ex5@0.6 3/4/5, ex6@0.6 8/13/7, ex7@0.45 3/6/6, ex8@0.6 8/9/0, ex9@0.6 5/6/2, ex10@0.6 11/12/1, ex12@0.6 12/15/1)
- tuned on all nine at 0.6: 67/80/24

So the tuned number is optimistic by 6 hits and 10 false edges. The app path at a single fixed conf 0.6 gives 61/76/12, i.e. the same held-out hit level as LOPO and a much lower false count. Report the tuned number only beside the LOPO one.

### Where the app path still differs from offline (conf 0.6, 9 dev plates)

App teeth per plate against offline detector-only at the same conf: ex2 8 vs 6, ex4 5 vs 8, ex5 5 vs 6, ex6 8 vs 15, ex7 7 vs 8, ex8 6 vs 6, ex9 5 vs 5, ex10 5 vs 8, ex12 8 vs 7. The app keeps fewer teeth on most plates, so it produces fewer edges: 61/76/12 against the offline 67/80/24, trading 6 hits for 12 fewer false edges.

The app's conf parameter is not a lever in the current range: 0.35 and 0.6 give identical boxes on all nine plates (61/76/12 both). Lowering to 0.25 does change them (66/80/55), so the detections sit between 0.25 and 0.35 and everything above that is the same set.

Next: instrument the app's detector stage in detector-only mode (raw, dedup, row, sliverfree counts per plate) and compare with the offline counts on ex6, where the app keeps 8 teeth against the offline 15. The difference is in the app's NMS/dedup stage, not in conf or in the border source.

### Levers that are not levers in the app (measured)

The app path gives the same table (61/76/12) for detector conf 0.35 and 0.6, and for detector input size 512 and 640 (the call site passes the size explicitly, samTeeth.ts line 935). Only conf 0.25 changes it (66/80/55). So the remaining gap to the offline 67/80/24 is in the app's own decode/NMS stage, not in conf, input size or the border source. Note the eval page also runs the finder first and keeps the detector result only when it returns at least three teeth, so both stages are live on every plate.

### Correction: the staged ONNX is wiped by the eval build

`vite build --config vite.eval.config.ts` recreates dist-eval/models, so a tooth-detector.onnx staged before the build is gone and the app silently falls through to the finder. Tables measured that way are finder-only and flat across detector conf and input size, which is what happened to the first app-path runs in this session. Stage the ONNX after the build, and confirm the detector is live from the console line "detector pass: ... cand=N keep=M".

Same harness, 9 dev plates, 12/20/false of 94:
- detector live (conf 0.6, size 640): 64/79/47
- finder only: 61/76/12

So inside this harness the detector buys 3 hits at 12 px and 3 at 20 px and costs 35 false edges. The finder baseline 57/70/27 comes from the dlive/corr harness and is not comparable with these numbers; keep every comparison inside one harness.

### The app path now reproduces the offline pipeline (detector input size 512)

The lever was the detector input size at the call site: samTeeth.ts passed 640 explicitly, so the app ran the detector at 640 while the offline pipeline used 512. With 512, detector-only mode (__detMode = A), box-edge borders and conf 0.6, the app path reproduces the offline numbers plate for plate:

app path detector-only, 9 dev plates, 12/20/false of 94: 67/80/24
(ex2 8/8/0, ex4 6/6/4, ex5 3/4/5, ex6 8/13/7, ex7 6/7/4, ex8 8/9/0, ex9 5/6/2, ex10 11/12/1, ex12 12/15/1)
finder baseline: 57/70/27. Same-harness finder-only: 61/76/12. Hybrid (finder merged with detector) at 512: 64/79/47 measured at 640 before this change.

Caveats: conf 0.6 was chosen on these nine plates, so 67/80/24 is the tuned number; leave-one-plate-out on conf gives 61/76/34. The app-path 512 runs above were taken with __detMode set from the harness, because the URL parameter only reaches the worker config, not the global the branch reads.

Staging note: `vite build --config vite.eval.config.ts` wipes dist-eval/models, so the ONNX must be copied in after every build.

### Finder + detector edge vote (same harness, app eval page)

Both edge lists come from the app eval page: finder-only (no detector flag) and detector-only (detector=1&detmode=A, input 512, conf 0.6). 9 dev plates, 12/20/false of 94:

- finder only: 61/76/12
- detector only: 67/80/24
- union, detector-led, W=2: 73/85/33; W=4: 73/85/32; W=6: 72/84/31; W=8: 71/83/29; W=12: 71/83/28
- leave-one-plate-out over W: 73 hits (every held-out plate picked W=2), so the union hit gain is not tuning-fragile
- support rules (keep an edge only if the other list has one within S): S=8 62/72/13, S=12 63/73/16, S=16 66/76/19

The union at W=2-4 is the highest 12 px hit count measured on these plates: 73 of 94 (77.7 per cent), with 85 of 94 at 20 px (90.4 per cent), at the cost of 32-33 false edges against the finder's 12. Script: tools/eval/vote_edges.py.

### Pruning the union's false edges (same harness)

Union W=4 is 73/85/32. Tried, on the same lists:

- detector-confidence tie-breaker (keep an edge if both lists agree or the detector box conf is at least c): c=0.6 68/80/23, c=0.8 62/75/15, c=0.9 58/68/10. None beats the union on hits; the union's extra hits come from low-confidence boxes that happen to be right.
- pair-pruning (keep only edges whose partner edge at the same tooth also survived): 71/83/27, two hits for five false edges.
- naive re-pairing of the merged list (pair adjacent edges, drop widths outside a band): 35/47/15, destroys the hits. Rejected.

False edges at union W=4 are concentrated: ex5 8, ex6 9, ex7 5, ex4 4, with ex2 and ex8 at zero. Detector box confidence is now exported through the eval page, so the next lever is capping teeth per row at the span divided by the median width, tested on ex5 and ex6 first.

### Cap rule: 73/84/28 (same harness, best hit count so far)

Detector teeth are capped at row span divided by the median tooth width, lowest detector confidence dropped first, then finder edges fill only inside the kept span and only where no detector edge is within 4 px. 9 dev plates, 12/20/false of 94:

- cap rule: 73/84/28 (ex2 8/8/0, ex4 7/7/2, ex5 4/5/8, ex6 11/13/9, ex7 7/8/5, ex8 8/9/0, ex9 5/6/3, ex10 10/12/0, ex12 13/16/1)
- union W=4 without the cap: 73/85/32
- detector only 67/80/24, finder only 61/76/12

The hit count is flat at 73 for slack 1.0 to 1.5 (false 28-30), so the cap does not buy hits, it removes 4 false edges for one 20 px hit. Remaining false is concentrated on ex5 (8) and ex6 (9), both over-detected. Script: tools/eval/vote_cap.py.

### Vote wired into the app (hybrid path, detector at 512)

hybridTeeth now caps the detector row at span / median width (lowest confidence dropped first) and takes its borders from the capped box edges plus finder edges inside the kept span that are more than 4 px from any detector edge. The hybrid call site also moved to 512.

App end to end, 9 dev plates, 12/20/false of 94:
- hybrid + vote at 512: 69/83/28 (ex2 9/9/0, ex4 7/7/2, ex5 4/5/8, ex6 8/13/9, ex7 7/8/5, ex8 7/9/0, ex9 3/4/3, ex10 11/12/0, ex12 13/16/1)
- the same rule computed offline from two independent app runs: 73/84/28
- hybrid + vote with the detector at 640: 60/72/37

So the wiring is worth +8 hits and +7 at 20 px against the same-harness finder (61/76/12), at +16 false edges. The 4-hit gap to the offline computation is almost all ex6 (8 vs 11 at 12 px), where the hybrid's split/add steps change the boxes the rule sees.

### Leave-one-plate-out over the cap rule's parameters

Grid: slack 1.0-1.5 x fill gap 2-8 px. For each plate, the parameters chosen on the other eight:

- LOPO: 73/84/30 of 94 (every held-out plate picked slack 1.0, gap 2 px)
- tuned (slack 1.0, gap 4 px): 73/84/28

The hit count is identical, so the rule's gain is not tuning-dependent; only the false count moves by two edges.

### Where the app/offline difference on ex6 actually comes from

The wired hybrid scores 8 hits on ex6 at 12 px; the same rule computed offline from the detector boxes scores 11. Diffing the two edge lists mark by mark:

| truth | offline edge | app edge | offline err | app err |
| --- | --- | --- | --- | --- |
| 96 | 108 | 109 | 12 | 13 |
| 384 | 372 | 371 | 12 | 13 |
| 1044 | 1032 | 1031 | 12 | 13 |

All three sit exactly on the 12 px tolerance offline and one pixel outside it in the app. The app's finder edges land 1 px off the finder-only harness's, so the three marks flip. The remaining ex6 misses (706 at 16 px, 956 at 38 px, 1018 at 14 px) miss in both.

So the 4-hit app/offline gap is tolerance-boundary noise on 1 px of edge placement, not a structural difference in the cap or the fill order. The rule reproduces itself in the app; there is nothing to fix in the ordering.

### Post-filters on the wired edges: all negatives

Baseline on the wired hybrid borders (9 dev plates): 69/83/28 of 94. False edges sit on ex5 (8), ex6 (9), ex7 (5), ex9 (3), ex4 (2), ex12 (1); ex2, ex8 and ex10 are clean.

- Merge edges closer than 4 px: offline computation 69/83/27. Implemented in the app and re-measured: 69/83/28, no change. Reverted.
- Merge at 6-12 px: 68/82/26 down to 64/83/25, hits fall faster than false edges.
- Isolation filter (drop a filled edge with no neighbour within 40-120 px): 65/78/27 at 40 px rising to 69/83/28 at 100 px, so it only ever loses hits.
- Restrict the fill to intervals between box edges wide enough for exactly one tooth (1.2-1.8 x median width): 65-67/76-79/21-22. Six to seven false edges saved for six to seven hits lost.

Geometric post-filtering of the edge list is exhausted. The false edges are contact-line marks on gum and lip; telling them from a real interproximal edge needs image evidence at each candidate, which means a boundary classifier we do not have under a licence we can ship. That is the honest stop for this line.

### Where the 12 px misses sit: the row ends

At the offline rule (73/94) the misses are, per plate: ex12 [335, 535, 832, 912, 995], ex9 [225, 555, 950, 1165], ex6 [706, 956, 1018], ex5 [95, 545], ex10 [430, 985], ex7 [662, 1155], ex8 [305, 672], ex2 [354].

The first and last truth marks of each row are the outer canines and often sit 14-36 px outside the detector span (ex12 left 335 against span 349, ex2 354 against 380, ex7 1155 against 1119, ex8 305 against 288). Those are teeth the detector never boxed, so no rule can place an edge on them.

Widening the fill window past the detector span by 0.25-1.5 median widths: 73/84/28 at 0.25, then 74/85/29 from 0.5 up. One hit bought with one false edge, so it is a wash and it adds a parameter; not adopted.

The remaining recall is limited by the detector boxing the outermost teeth, not by the edge rules. That is a model problem.

### Boundary classifier from licensed masks (CC BY 4.0): trains, does not transfer

Dataset: TeethFrontViewSegmentation v3, exported to /tmp/rf/tfv, 539 images (57 base photos, 18 valid, 8 test, no base-image overlap between splits), per-tooth polygons with anatomical labels. Its own README states `License: CC BY 4.0`, so a model trained on it is shippable with attribution. The dataset itself stays out of git.

Labels built from the masks: positive x where two adjacent tooth masks meet plus the outer edge of each end tooth; negative x inside the row at least 0.45 median widths from every boundary (gum, mid-tooth, lip). Patch is a strip one median tooth wide and the full row height, 32x64 grayscale, per-patch mean/std normalised. Train 8,361 patches (4,889 positive), valid 510.

Small CNN (3 conv, 12/24/32 channels, global average pool), 32 epochs on CPU: valid accuracy 0.959, AUC 0.991.

On the nine dev plates, scoring the wired hybrid's 145 candidate edges: true edges (within 12 px of a mark) median score 0.928, false edges (beyond 20 px) median 0.670, **AUC 0.659**. Gating loses hits faster than false edges at every threshold:

| threshold | hits12/hits20/false |
| --- | --- |
| none | 69/83/28 |
| 0.1 | 66/80/25 |
| 0.3 | 63/76/19 |
| 0.5 | 58/72/18 |
| 0.7 | 51/65/13 |
| 0.9 | 37/48/7 |

Leave-one-plate-out over the threshold picks 0 on eight plates out of nine (LOPO 67/81/28, worse than no gate). Of the 28 false edges, 18 are inside the annotated span and 10 outside it (row ends past the last mark); the classifier scores both groups at the same median 0.67, so it is not separating "wrong boundary" from "unmarked real boundary" either.

Scripts: tools/boundary/{build_patches,train_bnd,eval_bnd}.py. Data and weights stay in /tmp/rf.

### Domain adaptation of the boundary classifier: still no gate

Fine-tune the licensed-data classifier on the other eight dev plates' own candidate edges (positive within 12 px of a mark, negative beyond 20 px, ambiguous dropped), then score the held-out plate. Fixed thresholds, no tuning on the held-out plate:

| threshold | hits12/hits20/false |
| --- | --- |
| none | 69/83/28 |
| 0.3 | 64/78/25 |
| 0.5 | 61/75/22 |
| 0.7 | 58/73/19 |
| 0.85 | 35/41/11 |

Linear probe only (frozen convolutions) was no better: 65/79/22 at 0.3, 61/74/19 at 0.5.

Leave-one-plate-out over the threshold, with the threshold chosen on the other eight plates' out-of-sample scores: it picks 0.05 on eight plates of nine and lands at 68/82/28, a hair below no gate at all.

So neither a licensed-data boundary model nor the same model adapted to our plates can gate these edges. The edges our scoring calls false look like real boundaries to the model. Two readings, and they matter for the target: either the classifier is still too weak, or the 18 inside-span false edges are boundaries the hand marks simply do not include. That second question is Mohamed's to answer, and it decides whether the false-edge count means what we have been assuming.

### One-edge-per-boundary selection: wash or loss

Close pairs on the wired edge list, the survivor picked by the boundary classifier score, no averaging, window as a fraction of the median tooth width:

| window | hits12/hits20/false |
| --- | --- |
| none | 69/83/28 |
| 0.05 | 68/83/25 |
| 0.10 | 65/80/25 |
| 0.20 | 58/76/20 |
| 0.30 | 57/75/17 |

Leave-one-plate-out over the window picks zero on eight plates of nine (ex7 takes 0.05), landing at 68/83/28. So selection does not beat doing nothing.

### Outer teeth: neither source boxes them, and 640 does not help

Row span in 1280 coordinates, 512 against 640, with the hand marks' outer ends:

| plate | truth ends | detector 512 | detector 640 | finder outer edges |
| --- | --- | --- | --- | --- |
| ex2 | 354-920 | 380-873 | 379-875 | 350, 913 |
| ex7 | 192-1155 | 198-1119 | 199-1046 | 210, 1103 |
| ex12 | 335-1055 | 349-1057 | 379-952 | 318, 1058 |

A larger input size moves the span the wrong way on ex12 and ex7. The finder does not cover the ends either. The outermost teeth are simply not boxed on these three plates, and no rule can put an edge on a tooth no source boxed. The lever there is more labelled full-arch photos, which we do not have.

### Slanted contact lines: the tolerant false count, and what the wrong edges actually are

Mohamed annotated ex5 himself (/downloads/image-0034e133.jpg, FDI 11-27 and 31-48): tooth outlines plus blue real boundaries. His marks are vertical samples of slanted contact lines, so a correct edge can sit 20-35 px from a mark at a different height. That is a metric artefact, not a detection error.

False edges per plate at the old 20 px tolerance and at 35 px for the false count only (hits stay 12/20):

| plate | false@20 | false@35 |
| --- | --- | --- |
| ex10 | 0 | 0 |
| ex12 | 1 | 0 |
| ex2 | 0 | 0 |
| ex4 | 2 | 0 |
| ex5 | 8 | 5 |
| ex6 | 9 | 8 |
| ex7 | 5 | 3 |
| ex8 | 0 | 0 |
| ex9 | 3 | 1 |
| total | 28 | 17 |

Precision against 83 hits at 20 px: 0.75 strict, 0.83 tolerant.

The 17 that survive, by kind:
- flat tooth surface with no boundary: ex5 386 (the edge Mohamed called B), ex7 231 and 267, ex6 1095. Four real errors.
- inside a dark interproximal gap with marks on both sides: ex6 508 and 918, ex7 1103, ex5 1064 and 1070. Wrong by placement, not invented.
- past the last mark at the row ends: ex6 -5, 1190, 1205, 1209, 1276; ex5 50, 58; ex9 1278. The unmarked-teeth question.

### Two more removals attempted, both negative

Score-and-isolation conjunction (drop only when the classifier score is low and the nearest neighbour is far), hits12/hits20/false20/false35:

| s, d | result |
| --- | --- |
| none | 69/83/28/17 |
| 0.2, 0.25 | 68/82/24/14 |
| 0.3, 0.1 | 65/78/20/11 |
| 0.5, 0.15 | 66/79/21/12 |

Leave-one-plate-out picks no rule on eight plates of nine, landing at 68/82/26/16.

Hand-measured intensity step across the row height at each edge, normalised by local contrast: AUC 0.525 between true edges and wrong ones, so no signal at all.

Six independent attempts to remove false edges from this edge list are now negative. The metric, not the detector, was the thing understating the result.

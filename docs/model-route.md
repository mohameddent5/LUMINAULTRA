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

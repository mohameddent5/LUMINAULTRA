# Licence chain for shipping

Checked 2026-12-05 against the artefacts on disk and the projects' own pages. This decides whether the app can be sold closed-source.

## What the current detector is

- Training script: `~/models/tfv3/ft3.py`, loads `/tmp/yw/yolo26n-seg.pt` through `ultralytics.YOLO`.
- Training log records `model=/tmp/yw/yolo26n-seg.pt`, `pretrained=True`, "Transferred 830/844 items from pretrained weights".
- So `~/models/tfv3/epoch3.onnx` is a fine-tune of an Ultralytics YOLO26n-seg checkpoint, made with the Ultralytics trainer.

## Licence of each piece

| piece | licence | evidence |
| --- | --- | --- |
| ultralytics package (trainer) | AGPL-3.0 | installed 8.4.227, `importlib.metadata` licence `AGPL-3.0`, classifier "GNU Affero General Public License v3 or later" |
| YOLO26n-seg pretrained checkpoint | AGPL-3.0, or paid Ultralytics Enterprise licence | distributed by that package; same terms as the code |
| tfv3 / tfv4 weights | AGPL-derived | fine-tune of the above with the above trainer |
| TeethFrontViewSegmentation v3 data | CC BY 4.0 | dataset's own `README.dataset.txt`: "License: CC BY 4.0" |
| MobileSAM (finder) | Apache-2.0, HF export card MIT | `dist-eval/models/MOBILESAM_LICENSE.txt` vendored in the repo |
| torchvision | BSD | `torchvision-0.29.2.dist-info/METADATA`: "License: BSD" |
| RT-DETR (lyuwenyu/RT-DETR) | Apache-2.0 | repo licence, checked at source |
| YOLOX (Megvii-BaseDetection/YOLOX) | Apache-2.0 | repo licence, checked at source |

## Data provenance: settled

All 539 images in `/tmp/rf/yds` are byte-identical (md5) to the 539 images in the TeethFrontViewSegmentation v3 export, 539 of 539 with no leftovers on either side. The `yds` labels are the YOLO conversion of that export's COCO polygons. So the detector was trained on the CC BY 4.0 set, with attribution, and the data is not a licence problem.

## What that means for selling

The detector weights cannot ship in a closed product as they stand: they are AGPL-derived twice over, through the checkpoint and through the trainer. Two routes:

1. Buy an Ultralytics Enterprise licence. Cost unknown here; do not quote a price without a quote from them.
2. Retrain on a permissive chain: a permissively licensed trainer with permissive pretrained weights, on the CC BY 4.0 data. Nothing else in the app changes; the detector call site already takes an ONNX.

## The permissive chain, priced

Closest to the recipe that worked, and the one I would try first:

- YOLOX (Apache-2.0) with its COCO-pretrained checkpoint (published by the same project under the same licence), fine-tuned on the TeethFrontView set.
- Same shape as tfv3: single-stage, 512 px input, small model, ONNX export, drop into `dist-eval/models/tooth-detector.onnx`.

Why not the others: torchvision Mask R-CNN (BSD) is clean but a two-stage model is far slower on this CPU; RT-DETR (Apache-2.0) is clean but heavier to train and to export. Both stay on the table if YOLOX disappoints.

Effort: a training script and export, then measurement in the same harness. Training on this one-core box is the cost: roughly seven minutes per epoch at 512 px for a model this size, so ten epochs is a little over an hour per attempt. Quality is unknown until measured against the 67/80 baseline; COCO-pretrained features are the reason to expect it can be close.

## Standing rules this does not change

- AGPL-derived weights stay test-only: never in git, `client/public`, or Pages.
- The CC BY 4.0 dataset itself stays out of git.
- Attribution for the CC BY 4.0 data goes in a NOTICE file when it ships.

## YOLOX fine-tune: running, and what the CPU needed

Setup: YOLOX 0.3.0 (Apache-2.0), COCO-pretrained `yolox_tiny.pth` from the project's own release, YOLOX-tiny geometry (depth 0.33, width 0.375), 512 px input, one class, mosaic and mixup off, scale 0.3-1.0, hsv 0.3, flip 0.5, translate 0.1, 12 epochs, batch 2, AdamW defaults from the exp.

Data: `/tmp/yoloxdata/teeth` built from the TeethFrontView v3 COCO annotations (513 train images, 11,109 boxes; 18 val, 414 boxes), category id 1 `tooth`. Box-only, which is what the app uses.

YOLOX 0.3.0 assumes a GPU throughout, so a CPU box needs these shims in the training script (`tools/train/yolox_train.py`): stub `torchvision` and `torch.utils.tensorboard` at import (both are broken or absent here), no-op `torch.cuda.set_device`, `torch.cuda.Stream`/`current_stream`/`stream`, `torch.cuda.synchronize`, identity `Tensor.cuda` and `Module.cuda`, no-op `Tensor.record_stream`, `Trainer.device = 'cpu'` after construction (the class hardcodes `cuda:<rank>`), and `args.logger = 'tensorboard'` pointing at the stub writer. COCO eval is skipped (`eval_interval` 1000) because it needs torchvision NMS; the app harness is the evaluator anyway.

Speed on this box: 1.33 s/iteration, 257 iterations per epoch, about 5.7 minutes per epoch, checkpoint every epoch.

### Pipeline validated, waiting on epochs

Export works: `torch.onnx.export(..., opset_version=11, dynamo=False)` on the fine-tuned model gives `(1, 5376, 6)` = 4 box + 1 objectness + 1 class. The new-style exporter needs `onnxscript`, which is not installed; the legacy path is fine.

Decode and score script (`tools/train/yolox_offline.py`) letterboxes to 512, decodes YOLOX's `cx, cy, w, h, obj, cls`, NMS at 0.5, maps back to image coordinates, then applies the app's border rule (narrow-box filter, span/median cap) and scores at 12 and 20 px. This is an offline run, labelled as such, not the app path.

After one epoch: objectness max 0.044 across all 5376 anchors, class max 0.63, so nothing survives any threshold and the plate score is 0/0/0. That is expected: the head is re-initialised for one class, so epoch one is warmup. Resume script `tools/train/yolox_resume.py` picks up `latest_ckpt.pth`.

Caution about harnesses: the same script run on the AGPL ONNX gives 57/68/34, not the app's 67/80/24, because the preprocessing differs (ultralytics letterbox versus the app's own). So the YOLOX number from this script is comparable to the 57/68/34 figure, not to the app table. The app-harness number needs a YOLOX decode in the app's ONNX path, which is the next step after training.

### App side: YOLOX decode landed, eval page crashes on the model

`client/src/lib/toothDetector.ts` now reads the export layout from the tensor shape (anchor-first `(1, anchors, 5+nc)` for YOLOX, channel-first `(1, 4+nc+32, anchors)` for Ultralytics) and treats the prototype-mask output as optional, so a detection-only model works and borders come from box edges. `tsc` and the eval build both pass; with no YOLOX model present the app behaves exactly as before. Commit d5cff0f.

Blocker: with the YOLOX ONNX in `dist-eval/models/tooth-detector.onnx` the eval page crashes. Puppeteer reports `Target closed` during `evaluate`, so the renderer died rather than the decode throwing. Candidates to check next: onnxruntime-web wasm with this graph or its 20 MB size, or an op the wasm backend does not implement. Debug by running the model in the page on one still image and reading the page console; if it is memory, try a smaller input or an optimised export.

### Two real bugs found in the YOLOX path

**Logits, not probabilities.** YOLOX's `decode_outputs` only un-warps the box columns; objectness and class stay raw logits. The app decode and the offline scorer both treated them as probabilities, so at conf 0.6 nothing ever passed. Both now apply sigmoid. Corrected in `client/src/lib/toothDetector.ts` and `tools/train/yolox_offline.py`.

**BatchNorm collapse at batch 2.** After three epochs the loss was falling (total 2.5 to 1.5, conf 0.7 to 0.3) but every prediction was flat: objectness logit 0.00 to 0.01 across all 5376 anchors, box width median 1.1 px, identical scores on different photos. The network was alive; its running statistics were not. Backbone output for two different plates differed by 0.0139 with running statistics and 0.2442 with batch statistics, a 17x gap, which is what a batch of two with momentum 0.03 does after a few hundred updates.

Fix in progress: BatchNorm momentum 0.1 in `tools/train/yolox_common.py` and batch 4 (batch 8 was killed for memory on this box), resumed from the epoch-3 checkpoint. An epoch is 129 iterations at 2.4 s, so the wall time per epoch is unchanged.

### The permissive route does not train on this box: measured

Three attempts, all with evidence:

1. Full fine-tune from the COCO checkpoint, batch 2, head re-initialised for one class. Loss fell normally (total 2.5 to 1.5) but every prediction was flat: objectness logit 0.00 to 0.01 across 5376 anchors, box width median 1.1 px, identical scores on different photos. Backbone output for two different plates differed by 0.0139 with running statistics against 0.2442 with batch statistics: BatchNorm running stats destroyed by batches of two.
2. Batch 4 with BatchNorm momentum 0.1, resumed: killed mid-epoch. Batch 8 was killed for memory outright (the box has 2 GB).
3. Head-only training with the backbone frozen, the recipe that worked for tfv3 (batch 2, 0.65 s/iteration), with the backbone's BatchNorm pinned to eval so its COCO statistics survive. After one epoch the box branch varies with the input (mean absolute difference 0.53 between an all-zero and an all-one image) but the objectness branch is constant to 6e-6, range 0 to 0.0138 across every anchor and every input. A detector with a constant objectness branch cannot detect anything.

So the failure is not a decode bug and not the data. YOLOX normally sees hundreds of epochs at batch 64; here an epoch is 257 iterations at 0.65 s and a run cannot outlive its shell call, so the job reaches roughly three epochs before it is killed. The permissive route needs a GPU box and a few hours, not this sandbox.

What that means for shipping: the only detector that works today is the AGPL-derived one (67/80/24 in the app harness). Selling with it means an Ultralytics Enterprise licence, or the cost of a GPU training run for the YOLOX route.

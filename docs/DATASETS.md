# Dataset licensing register

Rule: a dataset is used for training or shipped in the product only if its license is confirmed on the source page AND allows commercial use. Unconfirmed or non-commercial sets are not used. No external dataset is currently imported into this repo.

Checked 2026-11-26 from the source pages.

| Dataset | Source | License (as seen) | Status | Why |
|---|---|---|---|---|
| Panoramic Dental Xray Dataset (107 + 60 images, tooth instance masks) | https://data.mendeley.com/datasets/73n3kz2k4k | CC BY 4.0 (Mendeley API) | Approved, not imported | License fine (credit required). Panoramic X-rays do not fit the frontal smile pipeline. |
| Tooth masks, Merged-ICDAS labels (smartphone intraoral photos) | https://zenodo.org/records/24383686 | CC BY 4.0 (per sweep report) | Not imported | Children's occlusal/mandibular caries views, no frontal smiles. Photos come from Zenodo 14827784 (also CC BY 4.0). Zenodo blocked automated download. |
| Annotated intraoral image dataset for dental caries | https://zenodo.org/records/14827784 | CC BY 4.0 (per sweep report) | Not imported | Same fit problem. Download blocked from build environment. |
| SerdarHelli SegmentationOfTeethPanoramicXRayImages | https://huggingface.co/datasets/SerdarHelli/SegmentationOfTeethPanoramicXRayImages | No license stated on dataset card | NOT approved | License unconfirmed. |
| IOP-Compass (5,000 intraoral photos, FDI masks) | see sweep report | Not shown | NOT approved | Needs written permission from the authors. |
| MetaDent, other CC BY-NC sets | see sweep report | Non-commercial | NOT approved | Cannot be used in a product that is sold. |

Attribution: any CC BY dataset later used must be credited here and in the app's About page, with a link to the license and a note of changes.

Model note: `lumina_dental_net.onnx` and `visibility_gate.json` were fit on 1,920 synthetic images only. No real-world accuracy has been measured.

## Private clinic photos (consent stated by the dentist-owner, 2026-11-26)
Patient photos supplied by the owner are kept off GitHub and outside this repo. They are used only as a private annotation set via /annotate (images never leave the device; only exported point JSON does). They must not be committed, and consent records should be kept by the clinic.

Note on the engine: `lumina_dental_net.onnx`, `visibility_gate.json` and all numbers in the benchmark self-test come from synthetic renders (synth.py). The repo's own README states they are not validated on real photographs.

## Frontal tooth instance segmentation sweep (Nov 26)

| Dataset | Source | License (as seen) | Status | Why |
| --- | --- | --- | --- | --- |
| IOP-Compass (5,000 intraoral photos, FDI instance masks) | https://ditto.ing.unimore.it/iop-compass/ | Not stated on the dataset page (account needed to download). Images come from Bite2Text, which the ODIN 2026 challenge lists as CC BY-NC-SA (https://odin2026.grand-challenge.org/datasets/) | NOT approved | Best fit technically, but derived from non-commercial images. Commercial use would need written permission from the maintainers. |
| SegmentAnyTooth weights | https://github.com/thangngoc89/segmentanytooth/ | Code MIT, weights non-commercial | NOT approved | Weights are non-commercial. |
| Annotated intraoral image dataset for dental caries | https://zenodo.org/records/14827784 | CC BY 4.0 | Not usable | Caries detection boxes, not tooth masks. |
| Roboflow "AI in Dentistry ... Yang Dental" | https://universe.roboflow.com/ai-in-dentistry/ai-in-dentistry-images-using-intraoral-cam-at-yang-dental | Public Domain (as listed) | Not usable | 167 images, tooth-crack classes, not tooth instances. |

Result: no confirmed commercial-OK dataset for frontal tooth instance segmentation was found. Other Roboflow sets seen (1.2k, 267, 156, 52 images) show no confirmed licence in the fetched pages and are not approved.

## Re-check 2026-12-03 (owner asked for a training set from licence-clean open data)

Same rule as above: a set is used only if its licence is confirmed on the source page and allows commercial use.

| Dataset | Source | Licence (as seen today) | Status | Why |
|---|---|---|---|---|
| IOP-Compass (5,000 intraoral photos, FDI instance masks) | https://github.com/AImageLab-zip/IOP-Compass and https://iris.unimore.it/handle/11380/1416248 | No LICENSE file in the repo (LICENSE, LICENSE.md, LICENSE.txt all 404). Dataset is request-only by email to the author. Its source collection Bite2Text is listed CC BY-NC-SA on the ODIN 2026 challenge page. | NOT approved | Request-only, and the source images are non-commercial. The owner said skip the request. |
| Annotated intraoral caries (6,313 photos, caries boxes) | https://zenodo.org/records/14827784 | CC BY 4.0 (Zenodo API metadata, checked today) | Licence fine, not usable | Zenodo answers 403 from this environment (curl verified 2026-12-03), and the labels are caries boxes, not tooth masks. |
| MIO intraoral (765 photos, healthy/gingivitis/periodontitis) | https://zenodo.org/records/22047269 | Open access; no licence stated on the record | Not usable | Zenodo 403 here, and the labels are image-level only. |
| Hugging Face dental sets (searches: teeth, dental, intraoral) | https://huggingface.co/datasets | Licence unstated in the card data for every tooth/segmentation set found; MouthCare/intraoral-sample is "other" and gated for manual approval | NOT approved | No confirmed licence. |
| Roboflow intraoral tooth detection (1,213 images, 34 FDI classes) | https://universe.roboflow.com/dental-cdueb/intraoral-tooth-detection-rohlq | Licence not shown on the fetched page; download needs a Roboflow account | NOT approved | Unconfirmed licence. |

Result: no licence-clean, easily downloadable frontal tooth-mask dataset exists for this project today. The training set we can build honestly is therefore:

1. The owner's own annotated photos, kept off GitHub, training only, never the locked eval frames (ex20-27). Coarse supervision: his marks are +-10-30 px.
2. Our own synthetic renders (synth.py). No third-party licence, full mask truth, and the only source where we control variation of arch, crown length and lighting.
3. Real-photo robustness data: none accessible today, because the only open sets are behind a 403 or an unstated licence.

What can be trained in this environment: there is no torch and no onnx runtime, and one CPU, so a deep segmenter cannot be trained here. A small feature-based gate can be: the finder already computes per-candidate features (solidity, edge contrast, size, aspect, position in the row, vertical band overlap). Fit a logistic regression or a shallow tree on those features, using accept/reject labels derived from the dev border truth, and measure on the same dev gate as every other finder change. Keep it only if it beats the current hand thresholds on the dev set.

Where the gap is, measured: dev gate on ex10 with the current finder is 9 found / 7 hits, recall 0.583, precision 0.778. The gate is the part that decides which candidates are teeth, so that is where a trained model can help. The segmenter itself stays MobileSAM, pretrained and unchanged.

## Model inventory and the naming rule (Dec 15)

Every file in `client/public/models/` is described in `client/public/models/README.md`: what it is,
and explicitly what it is not. Read it before assuming a file does something.

The rule: a filename may not imply a capability the file does not have. `3d` is reserved for a file
that carries or reconstructs geometry. Two files were renamed to comply:

- `teeth3d.onnx` -> `tooth_outline_sweep_assumed_depth.onnx`. It is a procedural graph with no
  learned weights that sweeps a traced 2D outline back to a fixed **assumed** depth; its own doc
  string says the depth is assumed and not patient anatomy. The old name invited someone to wire it
  up and call the result reconstruction.
- `mouth3d.onnx` -> `face_landmark_with_lips.onnx`. It is a 2D face-landmark model with lip outputs
  and no teeth, not a 3D mouth.

There is no 3D reconstruction in the shipped app. The multi-view fusion prototype is in
`agent_work/typescript/dsd3D-59ef6abd.ts` and is not in `client/src`; the only depth signal that has
been measured is the face-mesh `z` channel (see `docs/open-items.md`), which is a shape cue, not a
measurement.

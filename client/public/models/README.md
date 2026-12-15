# Models in this folder: what each file is, and what it is not

Naming rule for this directory: **a filename may not imply a capability the file does not have.**
The token `3d` is reserved for a file that carries or reconstructs geometry. A 2D contour swept to a
fixed assumed depth is not 3D, and must not be named as if it were.

| File | Bytes | What it is | What it is **not** |
|---|---|---|---|
| `lumina_dental_net.onnx` / `.int8.onnx` | 1.77 MB / 474 KB | Tooth segmentation (6 classes), tooth identity (8 classes) and 40 landmark heatmaps at stride 4. Input 1x3x128x192. | Not a 3D model. Trained on 1,920 synthetic images only; no real-world accuracy measured (see `docs/DATASETS.md`). |
| `mobilesam_encoder.onnx` + `mobilesam_decoder.onnx` | 28.2 MB + 16.5 MB | MobileSAM promptable segmentation, used to trace tooth masks. | Not a 3D model. Segmentation only. |
| `tooth_outline_sweep_assumed_depth.onnx` | 49 KB | A procedural graph (Reduce/Gather/Reshape/Concat, no learned weights) that takes a traced 2D tooth outline and sweeps it back to a fixed **assumed** labial depth (`labial_depth`, `dome`, `rings`, `rimz`, `front`). Its own doc string: *"One tooth per run. Front outline = the traced contour. Depth is ASSUMED, not measured; not patient anatomy. No clinical measurements."* | **Not reconstruction. Not patient anatomy. Not a measurement.** It was previously named `teeth3d.onnx`; the old name claimed a capability the file does not have. |
| `face_landmark_with_lips.onnx` | 2.4 MB | MediaPipe `face_landmark` (Apache-2.0) converted from tflite, plus lip outputs. | **No teeth.** Its doc string says so. It was previously named `mouth3d.onnx`; the mesh is a 2D landmark model with a relative z channel, not a 3D reconstruction of the mouth. |
| `lumina_depth.onnx` | 17.3 MB | MiDaS v2.1 small, exported to ONNX and int8-quantised. Relative inverse depth, 1x3x256x256 in, 1x256x256 out. | Not metric. Not wired: `client/src/lib/depthModel.ts` loads it but nothing imports that module, and its only intended consumer takes the **mean** of the depth map as one relative scalar. |
| `dsd.onnx` | 6.7 KB | Rule-based 2D DSD measurements from traced teeth. Its doc string: *"2D DSD measurements from traced teeth. Rule-based. valid=false means do not show the value."* | Not 3D, not learned. Only a test reads its bytes; no app code loads it. |
| `oral_regions.onnx` | 2 KB | Region classifier. | No source file references it. |
| `SHA256SUMS` | - | Hashes of every file above, checked by `npm run test:models`. | - |

## If you are looking for 3D

There is no 3D reconstruction in this folder, and there never was. The multi-view fusion prototype
(pyramidal Lucas-Kanade tracking, `fuseViews` over >= 4 frames, hidden-point completion, ID-1 card
scaling) lives in `agent_work/typescript/dsd3D-59ef6abd.ts` and is not in `client/src`. The depth
question that has actually been measured is the face mesh's `z` channel, recorded in
`docs/open-items.md` ("Mesh-z depth cue, prototype measured"): usable as an arch-curvature cue,
never as a measurement.

Any future 3D file should be named for the geometry it carries, for example
`arch_reconstruction_multiview.onnx`, and should state in its doc string what its depth is
measured from.

# The per-tooth SAM path, measured headless

## What already ships

The app's per-tooth mask path is not new. `client/src/lib/samTeeth.ts` exports `samTeeth` and `samTeethRobust`, and
`studio.tsx`'s `refineWithSam` already calls `samTeethRobust` with a face ROI or `autoToothRoi`. Nothing in this branch
changes what ships: no product code is touched. What was missing was an instrument that says whether that path produces
the six crowns on a real photograph, and how well its masks sit on real edges.

## The models

Both are already in this repository. Nothing was downloaded for this work, and there is no account or licence click.

| file | bytes | sha256 (pinned in `client/src/lib/modelHash.ts`) |
| --- | --- | --- |
| `client/public/models/mobilesam_encoder.onnx` | 28,157,093 | `580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749` |
| `client/public/models/mobilesam_decoder.onnx` | 16,500,688 | `cd88152ed9004a6616035533e4e0f1185fbbe2fa624229608219fcafc7a28396` |

Licence: `client/public/models/MOBILESAM_LICENSE.txt` records MobileSAM under Apache-2.0. The ONNX exports are from
huggingface.co/Acly/MobileSAM, whose model card is MIT. The models are used zero-shot: no training, no fine-tuning on any
patient's photographs. `client/public/models/SHA256SUMS` sits beside them. The onnxruntime runtime is self-hosted too:
`client/public/ort/ort-wasm-simd-threaded.wasm` and `.mjs`. The same files are mirrored in `client/dist-static/models/`.

## The instrument

`node script/sam-teeth.mjs --photo P [--json out.json] [--dump-dir DIR] [--max-width 1280] [--sam-side N] [--threads N] [--timeout S]`

It serves the repository's own `client/public` over a loopback HTTP server (127.0.0.1, closed when the run ends), bundles
the app's modules with the esbuild that tsx carries, and runs the app's own functions in headless Chrome: `samTeethRobust`
on the photo canvas, then `segmentTeeth` with the SAM per-tooth labels as its instances, then `autoDesign`, then
`edgeField` + `support` - the same 3 px edge measure `script/edge-support.mjs` reports, so a SAM number is comparable to
the classical figures rather than a new number on a new scale. It writes the per-tooth labels and a design overlay per
frame. `onnxruntime-web` is not installed in this checkout; the harness borrows the exact version `package-lock.json` pins
(1.31.1) from a scratch install and uses the `onnxruntime-web-use-extern-wasm` condition, which is the build the app ships
(JS API from the package, `.wasm` binary from `client/public/ort`).

## The wall: this machine cannot time it

Measured on a 1 vCPU / 1 GB box, `crossOriginIsolated` true, `numThreads` 1, simd on:

| input | `--sam-side` | wall |
| --- | --- | --- |
| 960x1280 frame | 1024 (the app's setting) | did not finish in 100 s |
| same frame | 512 | did not finish in 50 s |
| same frame | 256 | did not finish in 50 s |
| 630x240 crop | 512 | did not finish in 95 s |
| 120x100 crop | 64 | did not finish in 60 s |

A 120x100 input at side 64 costs a fraction of the encoder work, so the wall is not inference and not resolution: it is
model initialisation, the wasm graph compile of the 28 MB encoder, on one core. No SAM number is measurable here. This is
a fact about this instrument's host, not yet about the product: a phone has several cores, and the app runs this path
with threads when the page is cross-origin isolated.

## What to do on a machine with more than one core

Run the nine clean frames through `script/sam-teeth.mjs --dump-dir DIR`, then score the masks with
`script/edge-support.mjs --masks DIR/<label>_sam_labels.json`. The comparison to beat is the classical contour on the same
clean pixels: 0.03 of the FDI 12 contour within 3 px on four clean frames, and 0.115 for FDI 13 on two clean frames. Five
of those nine frames place no design at all. Quote those with their frame counts every time.

Every number measured on a frame carrying the user's ink stays labelled as measured on his ink.

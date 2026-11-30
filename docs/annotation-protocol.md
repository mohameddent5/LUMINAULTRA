# Annotation protocol and dataset versioning (M14)

Version: labels-v1, 2026-11-30. Governing spec: docs/merged-spec.md (M14/M15).

## Dataset

- 32 unique labelled photos (26 manifest + 6 later arrivals), deduplicated by image hash (sha1 + 17x16 dhash, match <= 25).
- Subject-grouped split, recorded privately (not in git): dev 19 photos, locked 13 photos. The locked set is never used for tuning, threshold choices or gate decisions. Dev/locked membership changes only when Mohamed confirms a subject overlap; every change is recorded here with a date.
- 4 unlabeled eval photos are excluded until labeled.
- Known subject groups: ex3/ex9 (same), ex22-ex25 (same), braces patient (ex14, ex19, image-9287a1df, image-7c8be190, plus unlabeled image-7fc01d61, image-b98f174d).
- Unconfirmed subject identities: ex16, ex20, ex21, ex26, ex27, image-3ec67f9a, image-f287be54, image-5ac0b880, image-aa3fa16b (pending Mohamed's confirmation).

## Annotators and agreement

- Single annotator so far: Mohamed (dentist) draws marks on photos; an agent transcribes marks to coordinates by eye or by color parsing. Transcription tolerance: +/-10 to 30 px.
- Inter-annotator agreement: not yet measurable (needs a second annotator). Until then every label carries "single-annotator" status and evaluation results must say so.
- Never silently edit ground truth. Any correction is a new dataset version with the change and reason logged below.

## Mark legend (as drawn by Mohamed)

- Blue line: mesial border. Black line: distal border. (Blue/black pairs bound a tooth.)
- Yellow dot: gingival zenith.
- Cyan line: cervical margin / arch.
- Orange line: free gingival margin.
- Red line: incisal edge.
- Purple scribble: decay (confirmed by Mohamed 2026-11-30). One gum-edge purple mark is still unconfirmed and is excluded from the decay class until he answers.

## What is currently scored

- Only blue/black border x-positions are parsed into numbers (frozen dev set, ex9 excluded from the pass bar). Red incisal, yellow zenith, cyan cervical, orange gingival and purple decay marks are collected but not part of any gate until a per-layer scorer exists for them.

## Rules

- No generated, augmented, or model-predicted labels as ground truth. Synthetic variants of a labeled photo inherit the analytic transform of its labels for invariance testing only.
- Report evaluation results against reference annotations, never against the system's own predictions.
- Version every dataset change: labels-v1 = 2026-11-30, 32 photos, dev19/locked13, single annotator.

## Change log

- labels-v1 (2026-11-30): initial protocol. Purple = decay added as a confirmed class (Mohamed, Telegram, 2026-11-30 ~16:03).

# LuminaUltra merged spec (internal working copy, Nov 30 2026)

Sources: base master prompt (md), Recommended Additions PDF (M13-M17), Part III Supplement PDF, Phase 0 map. Precedence (per Part III): Supplement > Additions > Base. Mohamed's instruction: apply all three plus Phase 0; work continuously until every point is real; honest workarounds (abstain/limit/label, proxies labeled as proxies, synthetic variants for stability only) instead of dropping impossible items.

## Overarching goal
Reproducibility, not false invariance. Same mouth -> same numbers within stated uncertainty across phones/lighting/reasonable pose. Never clamp or smooth away real projection changes to fake stability. Evaluate repeatability, reproducibility, bias, clinical validity separately. No camera-independence or clinical-accuracy claims without reference validation. INSUFFICIENT_VISUAL_EVIDENCE is a good output.

## Final module order (Supplement binding)
M12 -> M14 -> M15 -> M13 -> M11 -> M7 -> M1 -> M16 -> M2 -> M10 -> M4 -> M3 -> M8 -> M9 -> M5. M17 continuous from Phase 0.

- M12 test/invariance harness: real captures (subjects x phones x lighting x pose), synthetic affine/homography augmentation allowed for invariance testing (ground truth transforms analytically); CV/ICC per metric, Bland-Altman, subgroup breakdown; targets: angles ±1.5 deg, ratios within 5%, outline ~2 px, zero unintended overlaps; photo-quality gate; CI before/after.
- M14 ground truth: independent annotation protocol (contours, FDI, incisal edges, zeniths, landmarks, midline, arc, appliance/restoration); multiple annotators where feasible + agreement; subject-level splits; no generated/predicted labels as truth; version everything; never silently edit ground truth. STATE: dev 19 / locked 13 split recorded at /downloads/eval-split.private.json; labels so far are Mohamed's hand marks transcribed by us (single annotator, ±10-30 px) - protocol + second annotator is his call.
- M15 leakage: locked set never tuned; track every threshold/weight/postprocess change; dev and locked reported separately; report failures; no exclusion of hard photos without documented criteria; visual improvement is not a performance gain.
- M13 observability: per-metric minimum evidence, dependency graph, directly-observable vs derived vs proxy, explicit abstain rule per metric, uncertainty propagates to dependents, no template-interpolated landmarks as truth, no 3D-from-2D without stated assumptions. Capture-type gating: retracted view withholds arc/gingival display/lower-third; posed smile abstains zenith when lip covers cervical margin. Composite score: never impute abstained metrics; if abstained weight >25%, withhold composite; else renormalize and show observed-weight %.
- M11 stability: landmark-based yaw/pitch/roll estimation, correct roll, reposition prompt beyond ±10 deg; ratios/angles primary; mm only via validated calibration (NO assumed iris diameter - Supplement overrides base); linear-light processing, exposure/WB normalization, clipped-highlight/shadow/noise warnings; wide-angle/close-distance warning; blur rejection; multi-frame confidence-weighted median for live; metric "stable" only if spread within target else demote/hide.
- M7 inventory: per-FDI-slot state present/missing/implant/pontic/restored/unknown; morphological class vs arch slot recorded separately (canine substitution); dependent metrics skip/demote; too few teeth -> INSUFFICIENT.
- M1 contour refinement: snap outlines to real edges (promptable segmentation from centroids + sanity checks, classical edge fallback); clamp teeth leaving incisal envelope; don't assume six.
- M16 constraints: never manufacture evidence; keep raw/refined/constrained contours separate; measure and report modification per stage; flag substantially modified contours; no closing real gaps / removing real overlaps / straightening rotated teeth; lower confidence or abstain on conflict.
- M2 overlap: no overlap by default (1-2 px contact gap), keep+flag real crowding, re-run after edits.
- M10 angulation: per-tooth long axis vs facial midline after roll correction, degrees + confidence.
- M4 arc: fit quadratic/spline to incisal points, compare to lower-lip curve, classify consonant/flat/reverse, report residual.
- M3 midline/horizontal: facial midline from landmarks (fallback dental, labeled); horizontal from interpupillary line (fallback horizon, labeled); show offset and cant in degrees.
- M8 brackets: detect+mask brackets/wires/attachments from segmentation; bracket centers as angulation landmarks; affected metrics drop tier.
- M9 surface findings: possible caries/white spots/fractures/restorations/staining as ROI; wording "possible finding, needs clinical examination"; lowest tier; excluded from other measurements; handle specular/plaque/shadow; report FP rate on healthy teeth before release. No diagnosis.
- M5 manual correction: draggable control points, live constraint re-checks, undo/redo, "clinician-adjusted" flag; immutable audit trail with maxShiftPx/meanShiftPx.

## Binding engineering rules (M17 + Supplement)
- Inspect before replacing; hypothesis + measurable expected result + regression test per change; smallest isolated change; no new dependency without justification; label implemented/simulated/mocked/untested; report runtime/memory/load; keep rollback; old path behind flag until harness shows better.
- Deterministic CPU geometry (Float64Array) for splines/clipping/angles/ratios; pin ONNX EP fallback webgpu -> wasm SIMD, version-locked weights.
- Canonical normalized coordinate space [0,1]x[0,1] across module boundaries.
- Explicit tensor/memory lifecycle; cap segmentation working resolution 1536 px long edge; release sessions/tensors/buffers after each pass.
- Zero telemetry; bundle/self-host all model/wasm/task files, verify SHA-256.
- MetricResult<T> schema locked in schema.ts before M12 downstream work: value|null, status OBSERVED/MEASURED/INFERRED/ASSUMED/UNKNOWN/INSUFFICIENT_VISUAL_EVIDENCE, confidenceTier A/B/C/NONE, uncertainty{margin,unit,method}, priorModificationDelta, abstainReasons, dependencies.

## Conflicts resolved
- Iris-diameter mm scaling (base M11) REJECTED per Supplement/Additions: ratios/angles/pixel-space only until validated calibration.
- Build order: base order superseded by M12->M14->M15->M13->M11->M7->M1->M16->M2->M10->M4->M3->M8->M9->M5.
- "Same numbers on any camera" reframed as reproducibility-with-uncertainty, not literal invariance.

## Not achievable with current data (honest workarounds)
- Multi-phone/multi-light real capture set: we have 32 labeled photos (mostly one clinic, one phone). Workaround: synthetic augmentation for stability metrics only; ask Mohamed for multi-phone captures per protocol.
- Multiple annotators / inter-annotator agreement: single annotator so far. Workaround: record protocol, mark as single-annotator; ask Mohamed for a second annotator.
- FDI inventory + appliance/restoration truth: only purple=decay marks on 7 photos. Workaround: label as proxy, abstain M7/M9 metrics until labeled.
- Clinical validity: no reference standard. Workaround: report repeatability/reproducibility only, never clinical accuracy.
- Locked set is small (13) and subject-overlap with dev is unconfirmed for 8 photos. Workaround: Mohamed confirms subject identities.

## Current measured baselines (v40)
- Frozen dev regression: 107/139 strict 14 px (16 photos; ex9 excluded from pass bar).
- Stability (diastema photo): blur IoU 0.98, dark 0.98, noise 0.91, rot8 0.59, small 0.13 (rotation+scale are the top gaps).
- Run-to-run nondeterminism observed on 2 purple photos (6 vs 8, 6+6 vs 9+0 teeth) - harness test case.
- Retry-only unsharp rescue shipped v39; capture tips v40; refusal path measured on decay photo (refuses all variants) and selfie (refuses w/o retry, 6 teeth with).
- 120-run box-level variant dataset for 12 dev photos: IN PROGRESS (/tmp/hc/manifest3.json + res3.jsonl).

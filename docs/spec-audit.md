# Spec audit: master prompt + Part III Supplement + Recommended Additions

Audit date Dec 1, 2026. Live build 5ff90ab-230004 (https://mohameddent5.github.io/LUMINAULTRA/); source on branch appjet. Sources: lumina_master_prompt (md), LuminaUltra_MasterPrompt_Additions (PDF), LuminaUltra Supplemental Prompt Additions (PDF). Informational parts of the master prompt (section 7 state-of-the-art notes) are listed only where they contain an instruction. Each row is one requirement with one status. 'Done and verified' means a test, measurement or live check exists; it does not mean clinically validated. Nothing here is a claim of clinical accuracy.

## Counts

- done and verified: 31
- done but limited: 82
- not done: 7
- impossible as written: 1
- total requirements: 121

(Counts updated Dec 1 3:16 AM after batch 1; see git log.)

## Top gaps (not done or impossible, by impact)

1. Same-numbers stability (B3.8, M12.5): targets not met; cant spread up to 7.13 deg and count spread up to 5 teeth across simple photo variants.
2. Real multi-phone, multi-light, multi-pose evidence (M12.1): does not exist; needs a clinic capture protocol.
3. Per-tooth contour editing (B3.6, M5.1, M2.3): not built; only reference lines are editable.
4. Capture-type classifier (S2.1, A6.2): absent, so retracted-view gating never fires.
5. Inter-annotator agreement and independent ground truth (A3.3): skipped; labels are single-annotator.
6. Appliance masking and bracket-centre angulation (M8.2, M8.3): not done; no labelled examples.
7. Linear-light, exposure and white-balance normalisation (M11.4): not built.
8. Canonical [0,1] coordinate space and SHA-256 asset verification (S3.2, S3.5): not built.
9. CI with automated before/after images, plus ICC and Bland-Altman (M12.4, M12.7): not built.
10. Float64Array geometry, session release after each pass, hash-pinned weights (S3.1, S3.3, S3.5): limited or not done. (Google Fonts and the iris scale branch were closed in the follow-up commit.)

## Requirements

### Master prompt

| ID | Requirement | Status | Evidence | Note |
|---|---|---|---|---|
| B2.1 | React + TypeScript + Vite, all processing in the browser | done but limited | 5ff90ab-230004 | Analysis runs in the browser. The server build (login + database) also stores patient captures and snapshot images in Postgres when a user signs in, so 'no photo is uploaded to a server' holds for the static build only. |
| B2.2 | Respect confidenceTiers.ts and tier badges | done and verified | confidenceTiers.ts, studio tier A/B/C | Tier registry and badges in use; braces and bad photos drop to tier C (tests: test:flags, test:metric). |
| B2.3 | Respect the perceptual scoring weights (arc 30, zenith 18, ...) | done but limited | metricStates.ts, test:metric | Weights are in the registry and drive coverage and abstain accounting. No composite number is ever shown (per-metric scoring bands are not defined), so the weights are not used to produce a score. |
| B2.4 | Keep OBSERVED/MEASURED/INFERRED/ASSUMED/UNKNOWN; INSUFFICIENT_VISUAL_EVIDENCE is valid output | done but limited | metricResult.ts | Taxonomy and abstain exist. Only the 8 core weighted metrics are wrapped; other report rows are plain findings with level labels. |
| B3.1 | Outlines traced to real tooth edges, not templates | done but limited | M1 gate, eval-log; dev gate 119/182 labelled borders within 14 px (65%) | Zero-shot MobileSAM contours plus our gates. Not validated to 2 px; labels are single-annotator marks (+/-10 to 30 px). |
| B3.2 | Central incisor outlines must not overlap at the contact | done but limited | 18e5ee6 (M2) | 2 px gap in the proposed design layer. Traced contours are shown as detected, not forced apart. |
| B3.3 | Midline tied to facial landmarks, not tooth geometry only | done but limited | screening.ts, dsd-plan.md | Facial midline comes from the face mesh (glabella to menton); dental midline is compared with it. One 2D photo, no scale. |
| B3.4 | Horizontal reference follows the interpupillary line; show the angle | done and verified | screening.ts rows eye-line, incisal-plane | Eye line vs image horizontal and incisal cant vs eye line in degrees. |
| B3.5 | Smile arc from a fitted curve and classified | done but limited | 16d298d (M4) | Quadratic fit with RMS residual, class consonant/flat/reverse. Class thresholds are our own, not validated. |
| B3.6 | Contours editable by the user | done but limited | ContourEditor.tsx (Tracing tab), contourEdit.ts, test:contour; headless mount test | Draggable control points on each traced outline (12 per tooth), dashed automatic outline kept, edit log. Verified by a standalone mount with synthetic pointer events and a screenshot; NOT click-tested inside the full studio page (headless browser hangs there). Edits are not yet used by the design layer, report or export; they are display and log only. |
| B3.7 | Handle decay, missing teeth, brackets, angulation instead of assuming six healthy teeth | done but limited | b8c87b1 (M7), 90bdcf6 (M9), 5ff90ab (M8 proxy), 56504bf (M10) | Inventory, caries colour prompt, braces call and per-tooth tilt exist; each is a screening proxy with stated limits. |
| B3.8 | Numbers must stop changing with camera, light and head angle | not done | m12-baseline-full.private.json | Measured on 18 photos x 5 photometric variants: upper-tooth count spread median 1, max 5; incisal cant spread median 0.97 deg, max 7.13 deg. Stability target not met. Real multi-phone, multi-pose data does not exist. |
| B4 | Same mouth gives the same numbers on any phone, light, pose, tooth type | impossible as written | docs/repeatability-workaround.md, docs/capture-guide.md | Workaround documented and in the app (gates, abstain, caliper scale, stability check, capture-type selector, clinic protocol), a per-metric repeatability budget (batch 10) and, from batch 12, a locked guided capture: the camera refuses to take a photo until pose, distance, framing, light, glare, shadow, sharpness and a parted smile all hold for a steady window, then fires by itself and stores the conditions with the frame. Session mode shoots the same mouth across phones, lights and head turns and reports the spread per metric. It narrows the conditions; it does not make two sessions identical. It bounds repeatability only and does not meet the requirement. |
| B5.1 | Phase 0: read the repo, write a plan with files to touch, show it before large changes | done but limited | docs/dsd-plan.md, docs/merged-spec.md | Plans exist and were reported; some early work predates the merged spec. |
| B5.2 | Build the harness (M12) first and run it after every module | done but limited | docs/eval-log.md | Harness and baselines exist; they were built after earlier modules, and not every later change has a before/after harness run recorded. |
| B5.3 | Phase 3 report: done / not done / unsure | done and verified | docs/open-items.md, docs/spec-audit.md | This file is that report. |
| M1.1 | Snap outlines via SAM-family point prompts, sanity-check polygons | done but limited | samTeeth.ts, M1 gates | MobileSAM in the browser (wasm) with centroid and grid prompts and area/shape/position checks. Three further M1 tweaks were tried and reverted on the dev gate (open-items). |
| M1.2 | Classical fallback (edge detection on lightness, contour extraction) | done but limited | classical read in gradeFrame | A classical tooth read exists and runs first; when SAM refuses, the classical read is kept. It is not tuned as a standalone fallback. |
| M1.3 | Validate each contour against the incisal curve; clamp or re-fit tips outside the envelope | done but limited | rowGuard / rowSuspect, test:rowguard | Implausible rows are flagged and abstain (tier C) instead of being clamped, because the Additions (M16) forbid manufacturing edges. |
| M1.4 | Do not assume six teeth; label with FDI numbers | done but limited | b8c87b1, fdiInventory.ts | Upper arch only; slot assignment from the midline pair. Lower teeth are not labelled. |
| M2.1 | No overlap by default; 1-2 px gap at the contact line | done but limited | 18e5ee6 | Applied to the design layer only. |
| M2.2 | Keep real overlap, flag as crowding | done but limited | 18e5ee6, test:spacing | Overlap-based crowding proxy flag; not validated against labelled crowding. |
| M2.3 | Re-run overlap handling after every manual edit | done but limited | ContourEditor.tsx, contourEdit.recheckOverlaps | Overlap is re-checked after each drag and reported (orange outline + text); real overlap is not removed. |
| M3.1 | Anchor facial midline to face landmarks; labelled dental fallback | done but limited | screening.ts | Philtrum/nasion are approximated by mesh glabella-to-menton line; fallback is labelled. |
| M3.2 | Horizontal from the interpupillary line; labelled horizon fallback | done and verified | screening.ts (no-face row) |  |
| M3.3 | Show dental-vs-facial midline offset and incisal cant in degrees | done and verified | report rows midline, incisal-plane | Offset is % of central width, or px; mm only with caliper calibration. |
| M4.1 | Fit quadratic or spline to incisal points; not hard-coded | done but limited | 16d298d | Quadratic only. A spline option was considered and deliberately not added: the arc is fitted through 4 to 7 incisal edge points whose positions carry 5 to 10% of a central width of error, and any curve richer than a quadratic would fit that noise (a quartic through 6 points nearly interpolates). The RMS residual of the quadratic is shown instead, as the check that the edges form a smooth arc. |
| M4.2 | Compare with lower-lip curve; classify consonant/flat/reverse | done but limited | screening.ts smile-arc | Classes use our own tolerances (4% of central width); not validated. |
| M4.3 | Report the fit residual | done and verified | 16d298d, 2 pinned tests |  |
| M5.1 | Draggable control points on every contour | done but limited | ContourEditor.tsx | Handles on every traced contour; not yet fed into measurements or export. Same test limits as B3.6. |
| M5.2 | Constraint checks (M2, M4) re-run live; undo/redo | done but limited | f8481ef | Undo/redo and live re-measurement exist for the reference lines. M2/M4 constraint checks do not re-run because contours are not editable. |
| M5.3 | Mark edited items 'clinician-adjusted' | done but limited | f8481ef | Badge reads 'Adjusted by hand' for moved reference lines only; not on the printed report or export. |
| M7.1 | Per-position state: present, missing, implant/pontic, restored, unknown | done but limited | fdiInventory.ts | States are present, indistinct, not-visible, unknown. 'Missing', implant, pontic, restored cannot be told from one photo and are not output. |
| M7.2 | Metrics that depend on an absent tooth are skipped or lowered | done but limited | metricStates.ts inventory arg | Wired for the weighted metrics. |
| M7.3 | Too few teeth: INSUFFICIENT_VISUAL_EVIDENCE | done and verified | autoLines enough>=4 |  |
| M8.1 | Detect brackets, wires, retainers, aligner attachments | done but limited | bracesCheck.ts, 5ff90ab-230004 | Braces/brackets call: 2/3 braces dev photos, 1 false positive on a clean photo. Wires, retainers and attachments are not detected separately. |
| M8.2 | Mask appliances out of tooth segmentation | done but limited | Dec 1 appliance caveat (screening.ts, test:screen) | Brackets are NOT masked out of the outlines (no labelled bracket photos). Workaround: when hardware is suspected, the incisal plane, central edge difference and smile arc rows are marked unreliable and an appliance note is shown; values unchanged. Hardware guess is a colour/edge heuristic (2 of 3 braces photos, 1 false alarm). |
| M8.3 | Bracket centres as angulation landmarks | not done | bracketProxy | A labelled proxy gives centres on 3 photos (smoke test only); it is not wired into angulation. |
| M8.4 | Appliance-affected metrics get a lower tier | done and verified | studio tierOf, test:flags | Braces suspected gives tier C. |
| M9.1 | Flag possible caries, white spots, fractures, restorations, staining as ROIs | done but limited | lesionFlags.ts | Dark/brown colour prompt only. Measured: 2/4 decay-class photos flagged, 4/14 non-decay photos flagged. White spots, fractures, restorations and staining are not separate classes. |
| M9.2 | Wording 'possible finding, needs clinical examination'; lowest tier | done and verified | 5ff90ab-230004 | Report-only since Dec 1; wording 'possible, needs clinical exam'. |
| M9.3 | Exclude lesion regions from other measurements | done but limited | checkTeeth/CHECK mode | Braces trigger CHECK teeth; caries no longer alter tier or measurements, so lesion regions are not excluded from ratios. |
| M9.4 | Handle specular highlights, plaque, shadows explicitly | done but limited | lesionFlags.ts | Interior-only margin and relative-luminance tests; no explicit specular or plaque model. |
| M9.5 | Report FP rate on healthy teeth with a target agreed before release | done but limited | docs/open-items.md M9 | FP rate measured (~29% of non-decay photos flagged, photo-level, upper bound). No target was agreed with Mohamed before release. |
| M10.1 | Per-tooth long axis vs facial midline | done and verified | 56504bf, axis-tilt column |  |
| M10.2 | Subtract head roll using the eye line first | done but limited | 56504bf | Roll-corrected when the face mesh is present; the report notes camera and head roll cannot be separated. |
| M10.3 | Report degrees plus a confidence value per tooth | done but limited | 56504bf | Per-tooth heuristic confidence 0-1 (mask solidity, boundary edge contrast, hardware cue, size, axis; weakest part scales the score). Teeth under 0.5 are listed as weak outlines on the screen and the printed report. Not a calibrated probability. Test: test:toothconf. Dev smoke on 4 photos: 1 of 23 teeth flagged. |
| M11.1 | Face model with transformation matrix; yaw/pitch/roll; correct roll | done but limited | 11d89af, poseWarning | Pose is estimated from mesh landmarks (labelled heuristic); the facial transformation matrix output is not used. |
| M11.2 | Beyond +/-10 deg yaw/pitch: 'please reposition' and withhold numbers | done but limited | dsdProtocol.poseWarning | Past 10 deg yaw or pitch (face-mesh estimate, reliability >= 0.5) the pose-sensitive rows (midline, midline angle, incisal plane and asymmetry, gum show, buccal, thirds, smile arc) are withheld with a reason ("re-shoot facing the camera square-on") and their raw number is dropped; roll rows are not withheld. Pose is a heuristic, not validated; the 10 deg limit is the spec value. Test: test:screen. |
| M11.3 | Ratios/angles primary; mm only via iris scale with uncertainty | done but limited | 4d01b1f | Supplement overrides: mm only from caliper calibration. The iris branch of scaleOf() was removed in the build after this audit; every mm output is gated on the 'calibrated' tag. Legacy modules clinicalScale.ts / dsd.ts / fusion.ts still contain an iris (11.7 mm) calibration but no page imports them (grep), so no UI path reaches it. |
| M11.4 | Linear light, exposure and white-balance normalisation, illumination-robust channels | not done | client/src/lib/photometric.ts, test:photo, docs/eval-log.md | Implemented (linear-light gray-world WB + median exposure) and tested in the dev gate: border hits 111 -> 113 total, but 6 of 16 dev photos got worse (ex4, ex5, ex13, ex14, ex17, ex18 vs baseline; ex2, ex8, ex12, ex15 better), so it fails the no-photo-worse rule and is NOT used by the app. |
| M11.5 | Reject/warn on clipped highlights, deep shadow, heavy noise | done but limited | captureQuality.ts | Clipping, shadow fraction and sharpness checked; a grain estimate (Immerkaer) is now a warn-only signal (limit 6 levels, not calibrated on labelled noisy photos; also rises on real texture). Test: test:capture. |
| M11.6 | Detect wide-angle selfie distortion and short distance; warn or withhold | done but limited | 78219c2 | Warn-only proximity signal from mouth width ratio. |
| M11.7 | Reject frames below a sharpness threshold | done and verified | captureQuality.ts sharpness |  |
| M11.8 | Multi-frame confidence-weighted median with value +/- uncertainty | done but limited | 279a018, consensus.ts | Median and MAD for video frames. No ± shown for single stills. |
| M11.9 | Label 'stable' only if spread is within its target; else demote or hide | done but limited | plausibility.ts, stability.ts | Per-metric stable flag exists for live frames; per-metric targets are not validated. |
| M12.1 | Real captures: same subjects, 3+ phones, 3 lighting conditions, +/-10 deg pose | not done | docs/clinic-capture-protocol.md, docs/capture-guide.md | Protocol and analysis command written; no real captures exist. Batch 12 makes the capture itself one cheap step: a guided session panel builds the shot list, each shot opens the locked camera with its target head turn, and the readings come out as a repeatability report and CSV. The evidence is still missing; one phone session produces it. |
| M12.2 | Synthetic augmentation: brightness, WB, rotation, blur, JPEG, perspective | done but limited | m12gate.mjs, stress_browser.mjs | Dark, bright, blur, noise (and earlier rotation and scale stress). No WB, JPEG or perspective variants. |
| M12.3 | Coverage: crowding, spacing, brackets, missing teeth, restorations, gingival display, lip thickness, skin tones, face shapes | done but limited | dev set (20 photos) | Several of these categories appear; no subgroup breakdown by skin tone, lip thickness or face shape. |
| M12.4 | CV or ICC per metric, Bland-Altman, subgroup breakdown | done but limited | script/agreement-stats.mjs, test:agree | ICC(2,1), CV and Bland-Altman tooling, self-tested on synthetic data only. No real multi-condition data yet. |
| M12.5 | Targets: angles +/-1.5 deg, ratios 5%, outline ~2 px, zero overlaps | not done | m12-baseline-full.private.json, docs/capture-guide.md | Measured and not met: cant max spread 7.13 deg; 65% of labelled borders within 14 px. Batch 12 attacks the capture side of it (the conditions are now held, not free), which is the part that can be controlled without new labels. No new real measurement yet; the guide's limits are unverified on a phone. |
| M12.6 | Photo-quality gate: poor photos get a warning, not a confident overlay | done and verified | captureQuality.ts, test:capture |  |
| M12.7 | Automate before/after images; run the harness in CI | done but limited | .github/workflows/ci.yml | CI runs tsc and npm test on every push (.github/workflows/ci.yml). The eval harness (headless Chrome, the model files and the private labelled photos) is deliberately NOT in CI: the photos and labels must stay out of git. Before/after images stay a manual step run locally with the dev gate (docs/eval-log.md). |
| B7.1 | Run inference in a Web Worker; cache model files; lighter fallback | done but limited | samWorker.ts, modelStore.ts | SAM runs in a worker and models are cached. Face landmarking is on the main thread. No separate lighter fallback model. |
| B7.2 | Check SAM licensing before shipping | done and verified | client/public/models/MOBILESAM_LICENSE.txt | MobileSAM licence file shipped; not a legal review. |
| B7.3 | Treat outputs as measurements with calibrated uncertainty (conformal/TTA); abstain when high | done but limited | stability.ts, metricResult.ts | Abstain exists. Uncertainty is stated as spreads and notes; no conformal calibration. The stability check is an agreement test, not calibrated uncertainty. |
| B7.4 | Deterministic, versioned pipeline with regression snapshots | done but limited | build.json, eval-log.md, private baselines | Build ids and eval log exist; run-to-run nondeterminism on some photos is documented, not eliminated. Snapshots are private files, not in CI. |
| B9.1 | Never output a clinical diagnosis | done and verified | INVESTIGATIONAL labels, wording | Screening wording and investigational labels (EN/AR). |
| B9.2 | Every metric shows its tier and, where possible, uncertainty | done but limited | report rows | Tiers shown for weighted metrics; many rows show levels, not tiers, and few show an uncertainty. |
| B9.3 | Keep everything in the browser; no uploads | done but limited | see B2.1 | Static build yes; server mode syncs captures. |
| B9.4 | Do not break features; keep old path behind a flag until the harness shows better | done but limited | git history, eval-log | Changes were gated on the dev set and reverted when worse; there is no runtime feature flag for old paths (rollback is by git). |
| B9.5 | State unmet requirements and the closest safe alternative | done and verified | open-items.md, this file |  |
| B10.1 | Phase 0 plan delivered | done and verified | docs/dsd-plan.md |  |
| B10.2 | Code module by module with tests | done but limited | npm test: 18 scripts | Tests are unit and harness checks; several modules are tested on synthetic inputs only. |
| B10.3 | For every test photo: before/after image and a metrics-across-conditions table | done but limited | /downloads/m12-baseline-full.private.json | Metrics tables for 18 photos x 5 variants exist (private). Before/after images were not produced for every photo. |
| B10.4 | Short report: targets met or missed, limits, open questions | done and verified | open-items.md, this file |  |

### Part III Supplement

| ID | Requirement | Status | Evidence | Note |
|---|---|---|---|---|
| S1.1 | Scale: no assumed iris diameter; ratios, angles, px unless validated calibration | done and verified | 4d01b1f + follow-up commit | Reports show px or % unless caliper calibrated; iris branch removed from scaleOf(); remaining legacy iris code is unreachable from the UI (see M11.3). |
| S1.2 | Execution order M12 -> M14 -> M15 -> M13 -> M11 -> M7 -> M1 -> M16 -> M2 -> M10 -> M4 -> M3 -> M8 -> M9 -> M5; M17 continuous | done but limited | git log, merged-spec.md | Followed from Nov 30; earlier work (M1, M3, M4 groundwork) predates the order. |
| S1.3 | Prioritise reproducibility and explicit uncertainty; never smooth away real projection changes | done and verified | merged-spec.md, no clamping rules |  |
| S2.1 | Couple the capture-type classifier to the M13 graph; retracted views withhold arc, gingival display, lower third | done but limited | captureType.ts, test:captype | Mesh heuristic suggests posed/relaxed/closeup; the user can set Retracted (cannot be detected automatically) and the registry then withholds arc, gum display and lower third. No accuracy figure. |
| S2.2 | Posed smile: abstain zenith when the lip covers the cervical margin; never extrapolate | done but limited | metricStates.ts zenith | Zenith is skipped when no gum line is found; there is no direct lip-over-cervix detector. |
| S2.3 | Composite: never impute; withhold if abstained weight > 25%; else re-normalise and show observed-weight % | done but limited | metricStates.ts, DsdFlow coverage row | Withhold rule and observed-weight % are shown. The composite number itself is never computed (per-metric scoring bands undefined), so there is nothing to re-normalise. |
| S2.4 | Record FDI slot with true morphological class (canine substitution) | done but limited | b8c87b1, fdiInventory.ts | Slot and a width-based morphology proxy are recorded; canine substitution is not specifically detected. |
| S3.1 | Deterministic CPU geometry in Float64Array; pin webgpu -> wasm SIMD with version-locked weights | done but limited | samTeeth.ts (wasm EP only) | Geometry is plain JS doubles on CPU (deterministic; no GPU), but not Float64Array. EP is wasm only. Weights are bundled but not hash-pinned. |
| S3.2 | Canonical normalised [0,1] coordinate space across module boundaries | done but limited | canonical.ts, test:captype | Conversion helpers exist and are tested (canonical.ts). Existing modules still pass pixel coordinates: migrating them in one go would touch every measurement path and break the dev-gated baselines, so it is deferred as a refactor that needs its own before/after gate. Not done as a shortcut. |
| S3.3 | Cap segmentation resolution (1536 px long edge) and release sessions, tensors, bitmaps after each pass | done but limited | studio.tsx 1280 cap | Working resolution is capped at 1280 px (stricter than 1536). The SAM session is kept for reuse rather than released after each pass: releasing it would make every later photo and every re-run pay the full model load again (several seconds on a phone), which is a worse tradeoff for repeated use. Left as a deliberate choice; a release-on-idle option is not built. |
| S3.4 | Zero third-party runtime requests; self-host model, wasm, task files | done but limited | client/public/models, mediapipe | Models and wasm are self-hosted. The Google Fonts links were removed in the follow-up commit (system sans-serif fallback). Not checked: a full network capture of the live page. |
| S3.5 | Verify SHA-256 of model files before execution | done but limited | client/public/models/SHA256SUMS, script/test-model-hashes.mjs | The SAM encoder and decoder are SHA-256 checked in the browser before the engine loads them (a mismatch stops loading with a clear error); pinned hashes are tested against SHA256SUMS at build time (test:modelhash, test:models). The wasm engine file and the other models are not checked in the browser; SubtleCrypto needs https or localhost, else the check is skipped as unchecked. |
| S4.1 | Geometric augmentation allowed; no pseudo-labels or generative edits as truth | done and verified | docs/annotation-protocol.md |  |
| S4.2 | Immutable edit audit trail: keep automated and adjusted polygons in state and export, with maxShiftPx/meanShiftPx | done but limited | f8481ef | Session log with max/mean shift for reference lines. Not stored in the export payload; contour polygons are not editable. |
| S4.3 | MetricResult<T> locked in schema.ts before M12 | done but limited | client/src/lib/metricResult.ts | Interface matches the spec fields exactly but lives in metricResult.ts, not shared/schema.ts, and was added after the harness started. |

### Recommended Additions

| ID | Requirement | Status | Evidence | Note |
|---|---|---|---|---|
| A1 | Separate repeatability, reproducibility, bias and clinical validity; no camera-independence or accuracy claims | done but limited | docs, UI wording | No such claims made. Only repeatability under synthetic variants is measured; reproducibility across phones, bias and validity are not evaluated. |
| A2.1 | Define minimum evidence per metric; explicit failure condition and abstention rule | done and verified | confidenceTiers.ts registry |  |
| A2.2 | Metric dependency graph; propagate upstream uncertainty | done but limited | metricResult.dependencies | Dependency lists per weighted metric; propagation is by abstain, not by numeric uncertainty. |
| A2.3 | Distinguish observed, derived and proxy; no 3D from 2D without stated assumptions | done but limited | statuses, proxy labels | Proxy labels added to braces and caries; an optional ONNX depth model path exists in the code and is labelled as an assumption. |
| A3.1 | Independent annotated evaluation set before tuning | done but limited | eval-split.private.json v3, labels-v1 | Labels are Mohamed's hand marks transcribed by us, single annotator; tuning had started earlier. |
| A3.2 | Annotation protocol for contours, FDI, edges, zeniths, landmarks, midline, arc, appliance/restoration | done but limited | docs/annotation-protocol.md | Protocol v1 written; only a subset of those items is actually labelled. |
| A3.3 | Multiple independent annotators, adjudication, inter-annotator agreement | done but limited | docs/clinic-capture-protocol.md, intraRater.ts, annotate page, test:intra | Independent annotators still do not exist. Substitute shipped Dec 1: blind intra-rater pass (same person re-labels after a delay, first marks never shown) with a built-in comparison (px shift median/p90, share within 14 px, refusal disagreements, outline IoU). It shows label consistency only; it is not inter-annotator agreement and cannot show bias. The second-annotator kit stays available. |
| A3.4 | Subject-level train/dev/test split with no leakage | done but limited | docs/eval-split-subjects.md | Split v3 is UNVERIFIED (visual grouping). Dev 20, locked 8, quarantine 4. |
| A3.5 | No generated or predicted labels as truth; report against reference annotations | done and verified | protocol, eval-log |  |
| A3.6 | Version dataset, protocol, preprocessing, model for every evaluation | done but limited | eval-log.md | Dataset and split versions recorded; model and preprocessing versions are in build ids and commits, not in each eval row. |
| A3.7 | Never silently modify ground truth | done and verified | split changelog, ex9 note |  |
| A4.1 | Locked evaluation set not used for development or tuning | done and verified | eval-log.md | Locked set has never been scored or tuned on. |
| A4.2 | Track every threshold, weight, post-processing and constraint change | done and verified | docs/eval-log.md |  |
| A4.3 | Report dev and locked performance separately; aggregates and failures | done but limited | open-items.md | Dev is reported with failures. The locked photos (ex20 to ex27) have no reference labels, so no locked-set score exists. |
| A4.4 | Visual improvement is not reported as performance | done and verified | open-items.md |  |
| A4.5 | Document exclusions of difficult photos | done and verified | ex9 note, quarantine list |  |
| A5.1 | Constraints must not manufacture edges, close real gaps, remove real overlaps, straighten teeth, normalise asymmetry | done but limited | c287c83, 653880b, a7499e8, Dec 1 low-visibility end labels | Design layer places a 2 px gap (a proposal, labelled). Traced contours are untouched by constraints. Low-visibility row ends are labelled "not enough visible detail at this side" and gaps touching them are never shown as confident gaps; no tooth is invented. |
| A5.2 | Separate raw, refined, constrained contours; measure and report modification per stage; flag substantial changes | done and verified | c287c83, 653880b, a7499e8, test:refineshift | Refinement shift and design modification are measured, reported and flagged. |
| A5.3 | Lower confidence or abstain when constraints conflict with the image | done but limited | rowGuard | Row guard abstains; constraint-conflict scoring beyond that is not implemented. |
| A6.1 | Capture guidance: distance, height, head position, smile position | done but limited | v40 capture tips | Tips exist in the capture flow; not a full protocol document. |
| A6.2 | Detect posed / relaxed / retracted / other capture type | done but limited | captureType.ts | Heuristic plus user override; "retracted" and "other" are never auto-detected. |
| A6.3 | Never combine measurements from different capture types | done but limited | Dec 1 consensus capture-type guard, test:screen | Multi-frame consensus pools only frames of the majority suggested capture type; the rest are counted as dropped. Capture type is a face-mesh heuristic (posed/relaxed/close-up; retracted only set by the user), so a retractor frame mixed in would not be caught. |
| A6.4 | Distinguish capture-quality rejection from anatomical detection failure | done but limited | captureQuality.ts vs refuse paths | Separate messages exist; not exhaustively tested. |
| A7 | Scale: no assumed iris; prefer calibration object; else ratios or px | done and verified | 4d01b1f + follow-up commit | See M11.3. |
| A8.1 | Inspect before replacing; instrument failures; hypothesis + expected result + regression test per change | done but limited | eval-log.md | Done for gated changes since Nov 30; earlier work was less formal. |
| A8.2 | No new model/library/dependency without justification | done and verified | open-items.md | Dependency added Dec 1: @electric-sql/pglite (dev only, DB tests). |
| A8.3 | Do not claim code was tested unless it was; label implemented / simulated / mocked / untested | done but limited | docs and reports | The stability button click-through and the live DB are labelled untested. |
| A8.4 | Report runtime, memory, model load time, latency | done but limited | studio timing line | The printed report now states the reading time on the device (wall clock, face step separately; includes model load on the first photo of a session). Peak memory is still not measured (no reliable browser API). Not click-tested in the full studio. |
| A8.5 | Preserve a rollback path | done and verified | git, gh-pages build ids |  |
| A9/10 | Order; stop optimising overlay looks until an independent benchmark exists | done but limited | merged-spec.md | Benchmark exists but is single-annotator and small. |

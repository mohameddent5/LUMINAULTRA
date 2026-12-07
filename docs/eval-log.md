# Evaluation and leakage log (M15)

Purpose: every change that could move measured performance is logged here
with the gate it passed or failed. The locked set (13 photos, private split
file) is never used to tune; dev and locked are always reported separately;
failures are reported, not hidden; visual improvement is not a performance
gain.

## Format

| Date | Change | Threshold/weight touched | Gate used | Dev result | Decision |
|---|---|---|---|---|---|

## Log

| Date | Change | Threshold/weight touched | Gate used | Dev result | Decision |
|---|---|---|---|---|---|
| Nov 30 | Edge-snap borders to strongest gradient +/-8 px | new 1.35x-median peak accept | border gate vs v47base | 119/182 hits, unchanged; medErr mixed (3 better, 6 worse) | REVERTED |
| Nov 30 | Centroid-prompt-first decode order | decode order only | border gate vs v47base | ex13 +1 hit, ex14 deterministic refusal (was 9 hits), net -8 | REVERTED |
| Nov 30 | Bottom-row dark-leak trim (0.72x median luma, <=20% height) | new trim rule | M12 variant spreads ON vs OFF | ex3 0.13 vs 0.10 deg, ex10 identical, ex13 count 4->4 / cant 6.53->6.53 | REVERTED |
| Nov 30 | v44 design-layer px labels | none (display only) | manual verify + suite | shipped | SHIPPED |
| Nov 30 | v45 proximity signal (>85% frame width) | new advisory threshold 0.85 | manual verify + suite | shipped, warn-only | SHIPPED |
| Nov 30 | v46 confidence-weighted medians | weights 1/(1+motion px), quality.score | synthetic validation only | shipped; real-data validation pending | SHIPPED |
| Nov 30 | v47 FDI inventory (solidity 0.85 indistinct cutoff) | new cutoff 0.85 (own) | 18 unit tests + selfie verify | shipped | SHIPPED |

## Standing rules

- Any candidate finder/metric change runs the dev border gate
  (119/182 @14 px baseline, current labels) and/or the M12 variant-spread
  harness BEFORE shipping; keep only on a real measured gain.
- The locked set runs at most for final reporting of a shipped change,
  never during selection.
- Hard photos are never excluded from reported numbers without documented,
  versioned criteria (current: only ex9, reason recorded in
  annotation-protocol.md).
| Nov 30 | M12 full baseline (no code change; measurement only) | none | 18 dev photos x 5 variants | count spread median 1 max 5; cant median 0.97 deg max 7.13; midline/gum only on 2 wide photos | BASELINE RECORDED |
| Nov 30 | M9 lesion/brace flag measurement (no code change) | none | per-photo flag counts vs single-annotator classes | caries flag 2/4 decay-class, 4/14 non-decay-class; braces 2/3 + 1 FP | MEASURED, reported |
| Dec 1 | Low-visibility row-end labelling: sliver test (end tooth < 0.7x row median width or height, or weak-confidence id), END_REACH 0.8 (row stops > 0.8 median tooth widths short of the mouth corner). Label only; geometry untouched | new thresholds 0.7 and 0.8 (own, set on Mohamed's 3 raw photos) | dev-set flag-rate measurement + his 3 photos | 16 dev photos: 7 flag left, 8 flag right, 13/16 flag a side (end slivers are common in these crops); dev photos have no mouth landmarks so the reach test cannot fire there. His 3 photos: reach L/R 1.08/2.02, 1.74/1.44, 1.27/2.32 tooth widths, all flag both sides as expected | SHIPPED (label only; no finder or geometry change, border gate not applicable) |
| Dec 1 | Repeatability budget per metric + live cant-range verdict (repeatBudget.ts, stability.ts, StabilityCheck) | targets: count range 0, cant range 3.0 deg | aggregates of the existing M12 v48full run; no finder change | count 8/18, cant 11/18 photos within target; midline n=1, gum n=2 no budget | SHIPPED (display and abstain wording only) |
| Dec 1 | M11.4 linear-light gray-world WB + median-exposure normalisation before the finder (photometric.ts) | applied to the canvas before __sam in the dev harness | border gate, 16 dev photos, vs reg_base | 111 -> 113 hits; worse: ex4 7->6, ex5 4->3, ex13 10->9, ex14 9->7, ex17 6->5, ex18 9->8; better: ex2, ex8 (0->5), ex12, ex15 | NOT SHIPPED (no-photo-worse rule). Locked set not used. |

| Dec 7 | Coordinates export + scorer against landmark v1 (contactExport.ts, contactScore.ts) | none (no measured value moved) | out1 before and after the studio line | 5 contacts, pitch 114.0 px, identical contact rows and pitch before and after; scorer self-check on a known-offset copy reads back 4.0 px worst (3.5% of pitch), the closed contact separate, the deleted pair unmatched | SHIPPED, plumbing only - no accuracy number |
| Dec 7 | face3b (image-c6c06891.jpg, 1280x636) rejected by the app's own photo check | none | one frame, app path | photo check acceptable false, reason "mouth is too small in frame - move closer", mouthVisibility 0 of frame width, teeth 0, so no design and no coordinates. Frame is PICTURE-ONLY, NOT SCORABLE; the dev set for coordinates is out1 plus the shoot | RECORDED as a capture criterion, added to the shot card |

## 7 Dec 2026 17:20 - the apex wired into the export, out1 re-run three times

What changed: `client/src/lib/contactExport.ts` now reads contacts from `rowApexes` (landmark v1, the incisal embrasure apex) instead
of the old min-gap landmark, and carries `refusals` for pairs where no apex exists. `script/eval-coords.mjs --repeat N` runs the export
N times and writes a document only when the contacts agree; a disagreement writes the runs and exits 5.

out1 (image-b073d815.jpg, 1280x824, frame-ce48e2da7f4c, commit d3613e7, trace gate true), three runs, all three identical:

| | old landmark (contact-min-gap) | apex (landmark v1) |
| contacts | 5 | 5 |
| pitch | 114.0 px | **109.5 px** |
| consecutive spacings | - | 96, 119, 144, 100 px (median 109.5) |
| gaps at the contacts | 6, 8, 6, 78, -2 px | 6, 8, 6, 78, 0 px (last one closed) |
| contact positions | 360,390 / 455,412 / 575,415 / 683,377 / 823,364 | 363.5,408 / 459.5,424 / 578.5,432 / 722.5,389 / 822.5,402 |

The number moved by 4.5 px, so every 114.0 px figure and every score computed against it is superseded. The five-gap count did not
change. The 21/22 pair carries a 78 px notch - wide enough that it is not an embrasure between adjacent crowns, so the pitch of
109.5 px is a median over four spacings, one of which is suspect; excluding that pair leaves three spacings and a median of 119 px.

Three runs were needed because the pipeline is not run-stable (see the run-instability entry); the three runs here agreed exactly, so
the document is the agreed draw and not one run's luck.

## 7 Dec 2026 17:29 - the 78 px reconciled: the export and the drawing agree, the trace is what is wrong

The first overlay run drew `d.teeth[].poly` (the design's proposal polygon). `buildContactExport` reads `d.teeth[].real`, the
traced contour. So the first run compared the exported point against a shape the export never reads, and the 30 px I measured at
the marker row was the proposal polygon's gap, not the trace's. The tool now draws `real` in white and `poly` in grey.

The arithmetic, from the traced contours on out1 at 1fca32f:

| tooth | traced contour x | at row 389 |
| 11 | 464-575 | 464.6 .. 569.5 |
| 21 | 582-683 | 582.6 .. 682.9 |
| 22 | 762-823 | 762.0 .. 823.0 |
| 23 | 822-873 | 823.1 .. 849.5 (row 402) |

21/22 gap at row 389 = 762.0 - 682.9 - 1 = 78.1 px -> 78. Midpoint = (682.9 + 762.0) / 2 = 722.45 -> 722.5. That is the exported
contact exactly, so the exported number describes the traced lines to the pixel: no stale design, no coordinate transform, no
different row, no different pair.

What is wrong is the trace. The lateral incisor's crown sits at about x 707-762 on the photograph, and the contour named 22 spans
x 762-823 - one crown to the right. The lateral is not traced at all, so the 78 px "contact" is the untraced lateral's own face,
and the 22/23 contact at 822.5 is the canine-premolar boundary rather than the lateral-canine one. The labels are positional
(toothIdentity.ts), so the right side reads one tooth out without any label looking wrong on its own.

Consequence: out1's 109.5 px is a correct statistic of a defective trace. It stays refused for reporting, and the fix is either a
rule that refuses a pair whose gap exceeds a stated fraction of the pitch (a rule change, needs a ruling) or a trace that finds
the lateral (the real fix).

## 7 Dec 2026 17:32 - the band-power proposal, first run

`script/incisal-band.py` computes the observed half of the proposal in open-items: residual after the chirp fit, power in 0.35
to 0.7 of a pitch as a fraction of total residual power. The synthetic half is `script/incisal-synthetic.py`, five noise
realisations per condition, unchanged from its pre-registration.

| frame | pitch used | cols | observed band | synthetic band (mean, range) | AC at half pitch |
| out1 | 106.0 px | 531 | 38.6% | 2.6% (0.5 to 4.0) | +0.138 |
| face3b | 133.8 px | 670 | 17.1% | 2.2% (1.0 to 3.1) | -0.134 |

Both observed values reproduce the predictions recorded in open-items (38.6 and 17.1) exactly. Under the proposal's rule - the
observed fraction exceeds the synthetic mean by at least three synthetic spreads - both frames clear the bar on either reading
of "spread": three times the observed range gives 13.1% for out1 and 8.5% for face3b, and three times an SD of about 1.2 gives
6.2% and 4.3%. Both frames are admissible under the proposal.

This is the proposal's first run. The rule has never been applied to a frame and is not accepted; nothing in the export or the
scorer reads it. Note the pitch basis differs from the export's: the band statistic uses the traced row extent divided by five
(106.0 px on out1) while the exported pitch is the median spacing of the contacts (109.5 px). The two are quoted with their own
basis and are not interchangeable.

## 7 Dec 2026 17:33 - where the trace loses the lateral: the measured shift, per tooth

The export reads the traced contour (`real`); the design's proposal polygon (`poly`) is where the app thinks the crown
is. On out1 the two agree at the midline and diverge to the right of it, by half a crown:

| tooth | poly x | real x | real left edge minus poly left edge | width poly / real |
|---|---|---|---|---|
| 13 | 307-369 | 292-360 | -15 px | 62 / 68 px |
| 12 | 374-458 | 367-455 | -7 px | 84 / 88 px |
| 11 | 464-576 | 464-575 | -0 px | 112 / 111 px |
| 21 | 577-689 | 582-683 | +5 px | 111 / 101 px |
| 22 | 705-788 | 762-823 | +57 px | 83 / 61 px |
| 23 | 784-849 | 822-873 | +38 px | 65 / 51 px |

The shift is not a constant offset and not a scale: it is small and leftwards on the right side of the arch's left
half (-15, -7, 0 px), small on the first tooth past the midline (+5 px), and then jumps to +57 px at the lateral, with
the lateral's traced contour narrower than its crown (61 px against 83 px). So the lateral is not traced where its crown
is, and everything distal to it inherits the error. That is a label-to-contour assignment defect, not a smoothing
difference: `refineWithSam` in client/src/pages/studio.tsx builds an instance map by sampling the label image at
(x + region.x0) * k into a region-sized array and `regrade` reads contours out of it, so an off-by-one in that mapping
or a label ordered differently from the crowns shows up exactly like this. Not fixed: the fix belongs in that mapping
and must be diagnosed against the label ids, not by moving contours to match the proposal shapes.

## 7 Dec 2026 17:31 - the label diff on out1: order is clean, overlap is not

Per tooth at 1fca32f: traced centroid x, traced area, the design polygon's area, their ratio, and the IoU between the traced
contour and the design polygon it was matched to.

| tooth | traced centroid x | traced area | design area | ratio | IoU |
| 13 | 325.9 | 5832 | 5318 | 1.10 | 0.56 |
| 12 | 408.4 | 7151 | 7853 | 0.91 | 0.64 |
| 11 | 518.8 | 10756 | 12943 | 0.83 | 0.76 |
| 21 | 633.6 | 11704 | 13155 | 0.89 | 0.81 |
| 22 | 795.1 | 6074 | 8216 | 0.74 | 0.08 |
| 23 | 845.6 | 2880 | 5692 | 0.51 | 0.13 |

Ordered by traced centroid x the sequence is 13, 12, 11, 21, 22, 23 - monotonic, so an order check would pass this frame.
The overlap separates cleanly: 0.56 to 0.81 for the four teeth traced where their crowns are, 0.08 and 0.13 for the two that
are not, and 23's traced area is half its design area. The identity check is therefore specified on IoU, with the threshold
pre-registered in open-items before it exists in code.

## Reference rule regression diff, 7 Dec 2026 17:52 (build 8c76f94 + this commit)

`npx tsx script/reference-diff.ts`, from the recorded per-tooth identity in `script/fixtures/`:

```
out1-identity.json (build 1fca32f) :: 13 0.56, 12 0.64, 11 0.76, 21 0.81, 22 0.08, 23 0.13
  ends 13/23 :: before widths printed, central average :: after central_average :: unchanged

1 stored frame(s): 0 changed, 0 without recorded identity
```

Read this as one frame, not a set: it is the only stored frame whose per-tooth identity is recorded. Nothing changed on it, which is
the expected result, because 11 and 21 both pass and the previous rule and the new one agree there. The frames this diff is meant to
catch are the ones where the band forced the fallback while the centrals verify, and none of them has a recorded identity yet, so
the diff cannot speak for them. That gap is the honest state of this check, not a pass on the set.

## The PDF reads the resolved object, 7 Dec 2026 18:02 (build ca4a0c0 + this commit)

`client/src/lib/dentistReport.ts` no longer computes its own central mean. Both of its tables (the main "Teeth as traced" table and
the full-details table) take their column title, their cells and their reference line from one `ResolvedValues` built by
`resolveFromDesign` at the `studio.tsx` call site:

- the width cell is `widthPctMeasured` (traced millimetres over the reference's denominator), rounded, or the reason it is blank:
  "not verified", "not found", or "no reference" when the column has no denominator at all;
- the column title names the reference ("Width vs central" or "Width vs smile width"), and millimetres are printed only when the case
  is caliper-calibrated;
- the reference line under the header and again in the footer names the reference, the denominator and how many teeth are in it,
  which is the `widthDenominatorMm` field.

Not verified this run: the printed layout. The change moves text in two tables, and a PDF has to be rendered and looked at. That is
part of the f687dfecca extraction, not a claim made here.

## Is the resolved object run-stable? 7 Dec 2026 18:52 (build d6dac96 + the probe below)

Probe: `script/resolved-repeat.mjs` drives `client/eval.html` in headless Chrome and calls `window.__resolvedExport` N times on
`/downloads/image-b073d815.jpg` (out1, 1280x824) in ONE browser session, then prints each run and whether they agree. The eval
build's bundle hash was identical before and after the rebuild (`eval-Diu_pXNi.js`), so a difference between sessions cannot be a
build artifact.

| session | runs | result |
|---|---|---|
| A, first build | 4 | DISAGREE at runs 2, 3, 4 |
| B, after a rebuild | 4 | all identical, and equal to A's run 1 |
| C, instrumented | 4 | all identical, no page errors |

Session A, run 1: `central_average`, span 586 px, denominator 8.5 mm, 11 0.758/105, 12 0.635/84, 13 0.546/66, 21 0.805/95, 22 and
23 not detected. Session A, runs 2-4: `widths_refused`, anchor `smile_width_fallback`, span 454 px, only 21 carries a contour
(0.466), 11, 12, 13, 22 and 23 carry none.

CONTROL: with the model and worker fetches blocked (`vision_bundle`, `samWorker`, `vision_wasm_internal.wasm`,
`mobilesam_encoder.onnx`), one run reproduces the degraded signature exactly - `widths_refused`, anchor `smile_width_fallback`,
span 454 px, failed `11, 13, 23`, 21 at 0.466. Same span, same failing teeth, same reason.

So the run-to-run difference is not the design logic and not the build: it is the segmenter failing to load or respond in that
session, after which the app falls back to a degraded detection path and says nothing. Before this week's change that degraded path
still printed widths; now the reference rule refuses them, which is why the same failure shows up as `widths_refused` rather than as
a different set of numbers.

Not settled: why the load failed in session A only. It did not reproduce in two later sessions. The app surfaces no error when it
happens, so the user cannot tell a degraded read from a good one; that is a defect in its own right and is not fixed here.

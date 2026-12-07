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

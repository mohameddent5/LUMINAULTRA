# Research pass (Nov 29): what could raise accuracy
Sources were read by the build agent (abstract or full text as noted). Nothing here is shipped yet. Not medical advice; Arabic not involved.

## 1. Segmentation from smile photos
- Chen et al., J Dent Sci 2026;21(4):2144-51, https://pmc.ncbi.nlm.nih.gov/articles/PMC13689640/ (full text read). 1471 clinical smile photos (Canon full-frame, studio flash, brackets excluded), YOLO12x detector mAP50-95 0.915, then HQ-SAM (TinyViT) box-prompted: mean Dice 0.970 +/- 0.055 on 709 matched teeth (75 images, one dentist's polygons), 0.941 over all 731 teeth counting misses as 0. Incisors and canines: Dice >= 0.97, no misses; all errors were premolars. Intra-rater Dice 0.994 (the ceiling). Zero-shot HQ-SAM, no dental fine-tuning. Limits stated by the authors: single clinic, flash lighting, brackets excluded, 73.8% female, smartphone photos not validated. Dataset and weights: no public release found in the paper text. Licence of the article: CC BY-NC-ND.
- Nguyen et al. SegmentAnyTooth, J Dent Sci 2025, https://github.com/thangngoc89/segmentanytooth/ (README read). Code MIT, weights NON-COMMERCIAL, by emailed request, trained on retracted intraoral views (Dice 0.920-0.983). Not usable here: wrong view, licence, YOLO needs a server or ONNX port.
- Lee and Kim, YOLACT++ on 5500 facial photos: AP50 0.604 ("difficult to apply clinically", as quoted in Chen 2026).
- Nedaei et al. TLNM (preprint, Mask R-CNN, smartphone photos): instance AP50 0.818 internal, 0.901 external; http://arxiv.org/abs/2608.06275 (abstract read). Open-source containerised API, not browser-ready; the numbers are not comparable with ours (different labels).
- Takeaway: the only paper-backed lever we can run in the browser is the same idea they use: a per-tooth BOX prompt into a SAM decoder. We prompt MobileSAM with a point grid. Their boxes came from a trained detector we do not have.

## 2. Design rules beyond RED (only what a source supports)
- Perceived (frontal photo) widths, South Indian n=240, https://pmc.ncbi.nlm.nih.gov/articles/PMC4589712/: lateral/central 0.67 (men) and 0.703 (women); canine/lateral 0.744 and 0.714; central W/H 79.5% and 79.2%. Golden proportion not found.
- Thai n=140 photos, https://pmc.ncbi.nlm.nih.gov/articles/PMC6797460/: lateral/central 0.72, canine/lateral 0.80, increasing in the mesio-distal direction; satisfaction did not differ between golden, 70% RED, 80% RED and the increasing proportion (P=0.054).
- Caliper widths, 384 subjects, https://www.nature.com/articles/s41598-018-36770-w: central 8.58 x 9.35 mm, lateral 6.69 x 7.75, canine 7.69 x 8.68; golden proportion, golden percentage and RED not met.
- Chu: mean widths apply to only 34% of the maxillary population (quoted in AJODO, https://www.ajodo.org/article/S0889-5406(16)30489-9/fulltext; the Chu 2007 paper itself was not read).
- Gingival zenith, meta-analysis, J Prosthet Dent 2024, https://www.thejpd.org/article/S0022-3913(24)00225-7/abstract (abstract read; numbers not retrieved): GZ is not consistently distal to the long axis, tends to be more distal in anterior teeth; lateral GZ is described as level with or slightly above the central-canine line, with controversy. Our fixed scallop (22% of central height) has no source; no GZ numbers were added.
- Incisor display falls with age, especially in men, n=265, https://pmc.ncbi.nlm.nih.gov/articles/PMC8601479/ (abstract level).
- Smile arc and buccal corridor perception: https://pubmed.ncbi.nlm.nih.gov/24075662/ , https://www.jwfo.org/article/S2212-4438(13)00041-6/abstract (titles only, not read).
- Finding: our design uses RED 75%, W/H 78% (teaching norms). The photo studies give lateral/central about 0.67-0.72 and canine/lateral about 0.71-0.80, populations differ, and nothing says which set "looks best". Changing the default has no ground truth to test against.

## 3. Scoring without ground truth
- Tracing (what we CAN measure): his hand-labelled borders (26 manifest entries, 18 photos at baseline), pooled recall/precision and median border error, any photo worse blocks the change. Ceiling: re-label a few existing photos a second time to get his own intra-rater agreement (Chen reached Dice 0.994).
- Repeatability: jitter consensus on one photo (done), reports spread, not accuracy.
- Design quality: no objective truth exists. The only valid test is a blinded rating by dentists of automatic designs against hand designs on the same cases. We have not run it.
- mm accuracy: caliper on a cast or on the patient (his central incisor plan).

## Ranked list
| # | Item | Gain | Effort | Risk |
|---|------|------|--------|------|
| 1 | Box-prompted second SAM pass from our own tooth boxes, scored on his labelled borders | Unknown until measured; paper-backed idea | Medium (decoder box input, harness) | Our boxes include gum and shadow, may worsen borders; adds about 0.3 s per tooth |
| 2 | Swap MobileSAM for Light HQ-SAM | Possibly cleaner masks | High (ONNX export of the HQ decoder, weights licence not verified here) | Medium |
| 3 | Make design ratio sets selectable and cited (RED 75, perceived 0.70 and 0.75, 80% RED) instead of changing the default | No accuracy claim; honest options | Low | Low |
| 4 | Intra-rater re-label for a ceiling and a blinded dentist rating of designs | Only real design validation | Needs his time | None |
| 5 | Train a smile detector | Large in the paper | Not possible here: no public data, no GPU, SegmentAnyTooth weights non-commercial | n/a |

## Result: box-prompted second SAM pass (tried, NOT shipped)
Each accepted tooth was re-decoded from its own mask box (SAM box prompt, corners labelled 2 and 3), and the new mask kept only if it overlapped the first at IoU >= 0.6 and passed the shape gate. Scored with the border harness on his labelled borders, same build, 14 dev photos that returned a result (ex8 and ex16 are refused in both; ex18 and ex19 timed out in the harness and are not in the table), 1280 px frame, 14 px tolerance.
Pooled hits 98 -> 99 of 160 labelled borders. Per photo: unchanged on 8, better on ex9 (recall 0.33 -> 0.44, precision 0.33 -> 0.50, median error 23 -> 18 px), ex3 (precision 0.67 -> 0.75), ex12 (error 10 -> 8), ex6 (13 -> 12), ex14 (precision 0.90 -> 1.00); WORSE on ex4 (precision 1.00 -> 0.88, 1 added border off), ex10 (median error 5 -> 8 px; precision 0.78 -> 0.88), ex7 (5 -> 6), ex13 (8 -> 9), ex14 (error 13 -> 14). Rule: any photo that gets worse blocks the change, so it is not shipped and the code was reverted. Cost was about +2 s per photo. Takeaway: our rough boxes (gum and shadow included) do not give the box-prompt gain Chen 2026 saw with a trained detector's boxes; recall is limited by teeth we never find, not by mask shape.

## Nov 30 experiments (17 held-out photos, 122 matched borders at 14 px is the baseline; none shipped)
| Idea | Matched borders | Photos worse | Verdict |
|------|-----------------|--------------|---------|
| Symmetry re-ask (re-run the segmenter at the mirror position of a tooth with no partner) | 122 vs 122 | 0 | No gain, reverted |
| Exposure normalisation before detection (linear stretch of dark or flat crops) | 121 vs 122 | 1 (ex15 11 to 10) | Blocked by the no-worse rule. At brightness 0.5 the baseline still matches 119, so exposure is not where recall is lost |
| Snap borders to gradient / interproximal minimum (several radii) | 111 to 121 | 1 to 8 | Worse. His labels are tooth edges, not the darkest gap |
| Split masks wider than 1.4 / 1.6 / 1.8 x the median tooth width | 123 / 123 / 122 | 0 | +1 of 122 is noise, and an edit to a tooth is risky |
Tolerance view (no code change): truth borders with any detected border within 14 / 20 / 30 px: 143 / 157 / 168 of 191. Detected boxes with both edges on a labelled border: 74 / 88 / 93 of 113. Labels are noisy (3 to 4 labels 10 to 15 px apart on one edge in ex12), so the strict score undercounts.
Public models: SegmentAnyTooth weights are non-commercial and given by email on a signed agreement; IOP-Compass dataset and weights by email; TLNM is a Docker Mask R-CNN API (too heavy for a phone). Nothing requested.
UI, Nov 30: the Design card shows only the Outline; the box, grid and mm toggles were removed (v38).

## Stability run, v38 finder (Nov 30; stability, not correctness)
6 regression-set sources (ex2, ex4, ex6, ex10, ex12, ex15), each original plus variants, run through the same finder. Mean best-box IoU of the original's upper-tooth boxes against the variant's boxes (non-geometric variants only), tooth count same as the original, count differing by 2 or more, refused (no result):
| Variant | n | Mean IoU | Count same | Diff >= 2 | Refused |
|---------|---|----------|-----------|-----------|---------|
| dark | 6 | 0.95 | 6 | 0 | 0 |
| blur | 6 | 0.84 | 3 | 2 | 2 (ex10, ex12) |
| noise | 6 | 0.83 | 3 | 1 | 0 |
| rotation +8 | 6 | n/a | 3 | 1 | 0 |
| perspective | 6 | n/a | 2 | 2 | 0 |
| small | 6 | n/a | 2 | 2 | 0 |
The regression set has been inspected repeatedly to choose fixes, so it is not independent validation. Worst cases: blur (two of six refused, both already the harder photos), noise and perspective. Not yet tried: unsharp or denoise before reading, gated.

## Blur rescue (Nov 30, shipped v39)
Always-on adaptive sharpen (sharp < 1.5) fixed both blur refusals but changed one original: ex14 9 to 8 matched (122 to 121), so blocked. A denoise leg (3x3 blur when noise > 4.5) made noise variants worse (ex10 IoU 0.97 to 0.01, ex15 0.73 to 0.41) and was dropped. Shipped instead: a retry-only unsharp pass that runs only when the first pass returns no usable tooth row, so any photo that already reads is byte-identical. Blur variants, previously refused: ex10 now reads (5 teeth, box IoU 0.90 vs its original); ex12 is still refused. Originals ex6/ex10/ex12 unchanged. 1 of 2 refusals rescued; 6 sources is a small sample.

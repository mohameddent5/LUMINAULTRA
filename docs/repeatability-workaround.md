# "Same numbers on any phone, light and pose" (B4): what we do instead

The requirement is impossible as written. A 2D photo projects a 3D mouth, and the tooth finder is not a fixed instrument. Measured here: on 18 dev photos x 5 simple photometric variants, the upper-tooth count spread has median 1 and max 5, and incisal cant spread has median 0.97 deg and max 7.13 deg (m12-baseline-full, private). So the app does NOT meet "same numbers". The workaround below limits the damage and says so on screen. It does not meet the original requirement.

## What is in the app (each one is a limit on error, not a guarantee)
1. Capture gates: sharpness, exposure, resolution, mouth visibility and proximity checks (captureQuality.ts). Poor photos get a warning, not a confident overlay.
2. Pose gate: head yaw/pitch beyond about 10 deg gives a reposition prompt, and width ratios abstain when the head is turned.
3. Scale: millimetres only from the caliper entry. Otherwise percent of central width or pixels. The in-image reference card route is in the clinic protocol (docs/clinic-capture-protocol.md) but the app does not detect a card yet.
4. Abstain rules and tiers: a metric with missing evidence is "not measurable", never imputed. The composite is withheld when more than 25% of the weight abstained.
5. Capture type (suggested, user-overridable): retracted views withhold arc, gum display, lower third.
6. Optional stability check: re-reads the photo under 4 brightness/blur/noise variants and reports agreement of the tooth count. It measures agreement, not accuracy.
7. Video: confidence-weighted median over frames, with spread.

## Repeatability budget (Dec 1)
client/src/lib/repeatBudget.ts stores, per metric, how much it moved when the same photo was re-read under dark, bright, blur and noise (18 dev photos, M12 v48full): tooth count unchanged on 8 of 18 (worst range 5); incisal cant range within 3.0 deg (+/-1.5) on 11 of 18 (median 0.97, worst 7.13 deg); midline and gum show have only 1 and 2 usable dev photos, so no budget is stated and they stay unverified. The studio's stability check now also re-measures the cant on each re-read and shows "repeatable" or "not repeatable on this photo, check by eye" against the 3.0 deg target. Limits: photometric changes only, no other phones or poses, dev photos only, targets are our reading of the spec.

## What would actually answer the question
Run docs/clinic-capture-protocol.md (3 phones x 3 lights x 3 poses) and `node script/agreement-stats.mjs captures.csv`. That gives ICC, CV and Bland-Altman per metric, so each metric can be labelled stable or not with data. Until then no metric is called stable across phones.

## Not done
- Linear-light and white-balance normalisation (needs a dev-gated experiment; a visual-only change would not count as an improvement).
- Reference-card detection for in-image scale.
- Per-metric stability targets agreed with Mohamed.

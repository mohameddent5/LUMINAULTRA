# Gates

What runs when you type `npm test`, and what does not and why. Written 8 December 2026 after five gates written in one day turned out to be outside the chain, one of them failing, while a report called them green.

## The rule

A check that nothing runs is not a gate, it is a comment. Every file under `script/` whose name starts with `test-` or `test_` is listed below with one of three statuses: **in the chain**, **outside with a reason**, or **known failing**. Nothing is deleted to make the list look clean, and a known-failing gate keeps its assertions so the defect cannot be forgotten.

A gate that needs a model file, a browser or patient photographs does not go in the default chain, because a chain that is slow or flaky stops being run. It gets its own script name and the reason is written here and at the top of the file.

## In the chain (76 files)

Run by `npm test`, transitively through the `test:*` scripts.

```
test-arabic.ts
test-calibration.ts
test-capture-margin.ts
test-capture-quality.ts
test-capture-type.ts
test-care.ts
test-central-anchor.ts
test-contact-adjacency.ts
test-contact-export.ts
test-contact-gate.ts
test-contacts.ts
test-contour-edit.ts
test-coverage.ts
test-crown-order.ts
test-crown.ts
test-crownheight.ts
test-db.ts
test-dentist-report.ts
test-design-page.ts
test-detect.ts
test-dsd.ts
test-edgesupport.ts
test-endteeth.ts
test-fdi.ts
test-flags.ts
test-frame-strokes.ts
test-framestats.ts
test-frontal-proportions.ts
test-fusion.ts
test-geometry.ts
test-guide.ts
test-gum-margin.ts
test-gumline.ts
test-incisal-clip.ts
test-incisal-flag.ts
test-integrity-audit.ts
test-intrarater.ts
test-labelset.ts
test-landmarkpriors.ts
test-mask-box.ts
test-metric.ts
test-metricrole.ts
test-model-hash-check.ts
test-model-hashes.mjs
test-modelhash.ts
test-neutral-patch.ts
test-panel.ts
test-patientbaseline.ts
test-photometric.ts
test-plausibility.ts
test-protocol.ts
test-provenance.ts
test-ratio-nulling.ts
test-refineshift.ts
test-refusal-guards.ts
test-repeatbudget.ts
test-report-withheld.ts
test-resolution.ts
test-resolved-values.ts
test-rowguard.ts
test-scale-mode.ts
test-scallop.ts
test-screening.ts
test-session.ts
test-shape-select.ts
test-share-count.ts
test-spacing.ts
test-stability.ts
test-synthetic-scale.ts
test-tooth-presence.ts
test-tooth-row-status.ts
test-tooth-width.ts
test-toothconf.ts
test-toothidentity.ts
test-variants.ts
test-wallgate.ts
```

## Outside the chain (3 files)

- **test-real-frames.ts** — Needs LUMINA_REAL_FRAMES pointing at raw dumps of published clinical photographs, which are not in the repository. With no directory it skips and says so, so it is safe to run but proves nothing here. `npm run test:realframes`.

- **test-tooth-slots.ts** — KNOWN FAILING, and it is a real gap rather than a stale assertion. nameSlots() names slots by counting inward-out, so two detections on the left return [21, 22, null] and can never return [21, 23, null]: on clinical-sample 22's label is empty and the detection beside it is the canine, so the rule as written fills an absent slot with the next tooth. Out of the chain until a position-aware naming rule lands (see the file header).

- **test_frame_scale.py** — Python, not Node: reads shared/fixtures/frame-scale.json and shared/design-page-wide-frame.json. `npm test` is a Node chain and would need python3 present to run it, so it stays a named script for the python side. Run: `python3 script/test_frame_scale.py`.

## Scripts in `script/` that are not gates

About 208 files are probes, one-off measurements, render harnesses and exploration scripts from the modelling work (`incisal-*.py`, `band*.py`, `probe-*.mjs`, `render-*.mjs` and so on). They are not gates and nothing is asserted about them: they produce a picture or a number that a person reads. The harnesses that do matter are named where they are used (`render-report.mjs`, `render-panel.mjs`).

## Harnesses and named scripts outside the chain, and why

- `test:visual` (`render-regression.mjs --compare`) needs a headless browser and a reference image set; run by hand after a renderer change.
- `test:realframes` needs patient frames, see above.
- `panel:render`, `render-report.mjs` produce images for a person to look at; they assert only the checks they print.
- `score:contacts`, `coords:export`, `check:labels`, `agree:run` read annotation sets that are not in the repository.


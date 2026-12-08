# Gates

What runs when you type `npm test`, and what does not and why. Written 8 December 2026 after five gates written in one day turned out to be outside the chain, one of them failing, while a report called them green.

## The rule

A check that nothing runs is not a gate, it is a comment. Every file under `script/` whose name starts with `test-` or `test_` is listed below with one of three statuses: **in the chain**, **outside with a reason**, or **known failing**. Nothing is deleted to make the list look clean, and a known-failing gate keeps its assertions so the defect cannot be forgotten.

A gate that needs a model file, a browser or patient photographs does not go in the default chain, because a chain that is slow or flaky stops being run. It gets its own script name and the reason is written here and at the top of the file.

## In the chain (80 files)

Run by `npm test`, transitively through the `test:*` scripts.

```
test-arabic.ts
test-export-geometry.ts
test-footer-one-name.ts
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
test-identity-name-gate.ts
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

The last file added to the chain is `test-identity-name-gate.ts` (8 December 2026). It gates the naming loop in `autoDesign.ts`: a contour may carry an FDI only when it shares no more than the contact tolerance of the narrower crown's span with a neighbour and its own width is plausible for the slot against the reference ratios, and a refused slot is named by its position in the report instead of leaving a hole in the list. The thresholds, the frame's numbers that bracket them, and why they are chosen rather than derived are in `client/src/lib/toothNameGate.ts`; the mask defect the gate declines to fix is recorded in `docs/open-items.md`.

- **test-tooth-slots.ts** — was the one known-failing gate; the naming rule is fixed (position-based, with a refusal when a gap could hide two teeth) and it is in the chain. Nothing outside the chain fails now.
- **test-real-frames.ts** — Needs LUMINA_REAL_FRAMES pointing at raw dumps of published clinical photographs, which are not in the repository. With no directory it skips and says so, so it is safe to run but proves nothing here. `npm run test:realframes`.

- **test_frame_scale.py** — Python, not Node: reads shared/fixtures/frame-scale.json and shared/design-page-wide-frame.json. `npm test` is a Node chain and would need python3 present to run it, so it stays a named script for the python side. Run: `python3 script/test_frame_scale.py`.


### `test-single-result.mjs` - outside, needs a browser and a dev server

Run by hand as `npm run test:singleresult`. It drives the real app in Chrome and asserts on the surfaces a dentist reads: on a
frame whose photo checks failed, the design step draws no crown and offers no export, the Tracing step shows no per-tooth table,
and the printed report carries the same refusal and no crown height. It cannot go in the default chain because it starts a dev
server and needs `/usr/bin/google-chrome`, and a chain that needs both stops being run.

What it cannot tell you, and the reason it is written down here: the repository has no frame that both passes the capture
checks and draws a design, so this test only exercises the refusing side. A green run says the refusal is consistent across the
three surfaces. It says nothing about a frame that draws.

It loads the same frame twice in one run, the second time after a reload with the flow walked again, and requires the same
sentence both times: a verdict that depended on which build of the design ran first would read the same once and differently
the second time. 19 checks.

## What each gate supports on a drawing frame

Written 8 December 2026, because four gates read as if they covered the drawing path and none of them does. Read this before
quoting a green run as evidence about a photograph.

No gate in this repository observes a crown being drawn from a real photograph. The reason is a property of the frames, not of
the gates: there is no frame in the repository that both passes the capture checks and draws a design. clinical-sample is
withheld by the photo checks, img0 yields "No tooth outline could be read", img1 fails the sharpness and size checks, img2 is
soft, and the panel fixture carries no width verdict. Each gate below says which side of that line it sits on.

- **`test-export-geometry.ts`** (`test:exportgeom`, in the chain). Runs on `script/fixtures/panel-clinical-sample.json`, a
  contour fixture and not a capture, so it says nothing about whether a photo passes the capture checks. It supports: a
  withheld design produces no document at all, checked inside `designSvg` rather than at the button; the export and the
  component filter ask the same predicate (`crownIsDrawn`); an empty drawable list creates no anchor. It does not support:
  that any crown is drawn on a real photograph, or that an exported SVG of a real frame matches the panel by eye.
- **`test-single-result.mjs`** (`test:singleresult`, outside the chain). Drives the real app in Chrome on the clinical sample.
  It supports the refusing side: one refusal sentence across the design step, the Tracing step and the printed report, no
  export offered, no per-tooth table, and the same sentence on a second load of the same frame in the same run. It does not
  support anything about a frame that draws.
- **`test-panel.ts`** (`test:panel`, in the chain). Calls `buildPanel` on synthetic widths and heights: a five-tooth row with a
  canine on one side, a four-tooth row without one. It supports the panel's classification, its row statuses and its n/a
  rules given spans. It never builds a design and never renders, so it says nothing about drawing.
- **`test-screening.ts`** (`test:screen`, in the chain). Runs on synthetic landmarks built by its own `tooth()` and `row()`
  helpers, plus one calibrated-export assertion through `designSvg`. It supports behaviour pins on screening, consensus and
  the export given those synthetic teeth. It says nothing about what a photograph produces.
- **`test-visual`** (`render-regression.mjs --compare`) is the only gate that compares rendered output against a reference
  image set, and it needs a headless browser and the reference set, so it runs by hand after a renderer change.

## The edge tier, and what "verified" means

`widthVerification` is one measurement, not a verdict about the contour in general (ProposedDesign.tsx:59-61): the traced
outline must sit within 3 px of a strong image edge at the median, along at least 60% of its length. Two things about it
belong on this page.

It is not scale-invariant, so "verified" on a small frame means nothing. The threshold is in pixels. img1 and img2 are 128 px
on the short edge, and img1 returned tier "verified" for four of its five teeth with medians of 1.0 to 1.4 px - one pixel of
quantisation at that size. Both frames fail the capture checks hard (sharpness 1.5 and 2.9 against a minimum of 25), so
nothing is drawn from either, but a "verified" tier on a small frame must not be quoted as evidence that a contour is good.

The capture limits the tier sits beside are not all calibrated, and that is recorded here rather than changed. In
captureQuality.ts, `minLaplacianVariance` 25 is documented there as "not validated as a blur detector (no labeled blurry
photos yet)" and `maxNoiseSigma` 6 as "Conservative engineering limit, not calibrated against labelled noisy photos".
`maxClippedHigh` 0.02, the one term that decides the clinical sample, carries no stated basis at all: a bare 2% with a
one-line comment saying what it measures and nothing about where the value came from.

## Scripts in `script/` that are not gates

About 208 files are probes, one-off measurements, render harnesses and exploration scripts from the modelling work (`incisal-*.py`, `band*.py`, `probe-*.mjs`, `render-*.mjs` and so on). They are not gates and nothing is asserted about them: they produce a picture or a number that a person reads. The harnesses that do matter are named where they are used (`render-report.mjs`, `render-panel.mjs`).

## Harnesses and named scripts outside the chain, and why

- `test:visual` (`render-regression.mjs --compare`) needs a headless browser and a reference image set; run by hand after a renderer change.
- `test:realframes` needs patient frames, see above.
- `panel:render`, `render-report.mjs` produce images for a person to look at; they assert only the checks they print.
- `score:contacts`, `coords:export`, `check:labels`, `agree:run` read annotation sets that are not in the repository.


`test:refusalnote` (8 December 2026) gates what the no-design note may say. `client/src/lib/refusalNote.ts` holds an
allowlist of the phrases the refusal path emits, and `studio.tsx` builds the note's Reason line from it. The test feeds it
the box-fate line and both row-provenance lines copied from the live dump of the clinical frame, and requires that none of
them passes; a real refusal line must. It replaced a keyword regex over the same log, which would have admitted any later
line that happened to contain one of its words. Proven by injection: adding "box fate" to the allowlist turns 3 of its 9
assertions red.

`test:nooutline` (8 December 2026) gates the sentence a tooth gets when it has a box and no traced outline. The state is
reachable - `realPoly` comes from `maskContour`, which returns null when the mask is small or traces too few points, while
the traced row is pushed from the box regardless - and three surfaces used to describe it three ways, one of them falsely:
the report's width cell said "not found" for a tooth that was found. `client/src/lib/noOutlineReason.ts` holds the one
sentence, `resolvedValues` and `toothRowStatus` build it from there, and the report prints the reason the resolved object
gave rather than a second sentence of its own. The test asserts on the returned strings: not "not found", the outline named,
the fix carried, and the report and the row agreeing. Proven by injection: restoring `refusalText("not_found")` in
`widthCell` turns 3 of its 8 assertions red.

`test:ratiotooth` (8 December 2026) gates the boundary between a design entry and a crown. `autoDesign` pushes a tooth
for every ladder slot it visits, box or no box; a slot with no box carries no `real` contour, and nothing may draw it.
The test asserts on returned objects: `crownOf` returns null for a missing contour and for one too short to be a ring,
adding such a tooth to the fixture's contour set does not raise the crown count, the export emits one path per crown and
no path for the tooth, and a design built with boxes and no photograph is all ratio entries with nothing drawn. Proven by
injection: relaxing `crownOf`'s `contour.length < 5` guard turns the short-contour assertion red, and relaxing
`designSvg`'s `ring.length >= 3` filter turns the export assertion red, each one assertion and nothing else.

`test:namegatebehaviour` (8 December 2026) gates what the identity gate does with a refusal, which the source-text assertion in
`test-identity-name-gate.ts` section D could only stand in for. It drives `autoDesign` with four synthetic boxes, one adjacent
pair sharing 30% of the narrower span, and asserts on the returned design: two slots refused with code `overlap`, each naming
the contour it collides with, the measured share 0.30, neither refused fdi in the traced rows, and the far side still named so
the refusal is local. Proven by injection: disabling the overlap comparison turns three assertions red (nothing refused, no
names, both fdis still traced); removing the `continue` that skips the traced row turns the traced-rows assertion red. Note for
the record: this test is not red against db0906c, because that commit already carries the consequence - the wiring landed at
a4e1ffb - so the assertion it replaces was red on text, not on behaviour.

`test:nooutline` grew to 12 assertions on 8 December 2026, when the single sentence became two states. A slot with a box whose
contour failed to trace ("the outline did not trace on this photo") and a slot with nothing detected in it ("nothing was
detected in this slot ... If a tooth is there") are now different sentences, chosen from the design tooth's own `boxed` fact,
which arrives on `ToothInput` beside `real`. The re-mark half is gone from both: the contour editor's insert gesture fills
`setManualAdds` / `setManualContours`, which only `designDraw` reads, so re-marking produces a shape and not a width. Proven by
injection: ignoring `boxed` in the sentence turns "the states differ" and "the empty state says nothing was detected" red;
dropping the fact in the resolver turns four assertions red, including the re-mark assertion, which then reads the old sentence.

## Quarantined, outside the chain: `test:shapeselect`

`npm run test:shapeselect` has never passed. `shapeSelect.ts`, `shared/fixtures/shape-select-fixture.json`, `script/test-shape-select.ts` and the `package.json` entry all arrive in 249e182, and the suite fails there with the same two lines it fails with at the tip: "shape selection FAILED against the fixture", "smile3: 0 subsets, fixture says 19", "wide: 25 subsets, fixture says 800".

The failure is a divergence between two implementations of the same selection, not a stale expectation: the TypeScript search is internally consistent (brute force and the pruned walk return identical sets, 0 and 0 on smile3, 25 and 25 on wide) and does not reproduce the recorded Python output.

Correction to the previous entry in this file: it said the suite fails at 0fd3bb2 (12-06 06:31). It passes there, because the suite does not exist yet at that commit. The first commit that contains it is 249e182, and it is red there.

It sat at step 47 of 86 in the `npm test` chain, so a full pass stopped 24 steps before the first guard and ran nothing after it. It is quarantined as of a8810a8 so the chain can reach the guards behind it, and stays runnable by hand. The fixture is not refreshed: 19 and 800 stand as the recorded Python output, and refreshing them would bake the TypeScript answer in and delete the only record of the disagreement. See docs/open-items.md.

## The chain aggregates: `npm test` runs every gate and reports all of them

`npm test` is `node script/run-gates.mjs`, and the list it runs is `scripts.gates` in `package.json`, in order, one place. The runner executes every suite, records each exit code, keeps going past a failure, writes each suite's full output to `/tmp/gates/NN-<suite>.log`, and prints a summary naming every failed suite with the last lines of its own output. It exits non-zero if anything failed.

Why it changed: the chain was a `&&` list, so it stopped at the first red suite. On 12-08 it stopped at step 47 of 86 (test:shapeselect) and the four suites wired that night never ran in a full pass, and the same thing had been happening behind test:synthetic, which has been red since a6fb0a2 (12-07 06:17). A chain that stops at the first failure hides every gate behind it.

Two categories, both not green: FAIL (non-zero exit) and SILENT (exit 0 having printed nothing - a pass nobody can read is a skip).

Red and visible in the list, not quarantined: `test:synthetic`, "detector found 12 contacts, expected 7", "detector found 11 crowns, expected 6". It is a detection regression, not a stale expectation, and its first question is what the synthetic fixture's ground truth is - the fixture is an oracle from a commit, like shapeselect's. Open item in docs/open-items.md.

Left out of the list, with the reason here rather than in an exit code:

- `test:visual` does exit 1 when images differ (measured: 4 images differ, "SIZE CHANGED img0..img3.png", exit 1). It is a guard that can fail. It is out because its reference set currently disagrees with the render, so wiring it adds a red that says nothing about tonight's work until someone decides whether the reference or the render is right.
- `test:realframes` now prints "0 assertions - SKIPPED" and exits 1 when no frame directory is present, so it cannot pass by skipping. It stays out until LUMINA_REAL_FRAMES points at a directory of dumps, because in this environment it would be a red with no information in it.
- `test:singleresult` was started once and did not finish inside two minutes, so there is no result for it and it is not in the list. A suite nobody has seen finish is not a guard.

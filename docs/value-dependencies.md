# Every reported value, and the inputs it depends on

Pre-registered 7 Dec 2026 17:33, before the code. One rule: a value is withheld if any input it depends on is unverified. The
contact rule, the width-column rule and the cant rule are instances of it, not separate rules. The dialog, the PDF and Share
must all render from this table, so they cannot disagree.

An input is unverified when the tooth fails the identity check (best overlap under 0.35, or no traced contour, or a traced
count that differs from the expected count). Two kinds of blank are distinguished in the export and on every surface:
`unverified` (an outline exists but does not match the proposal, code `unverified`) and `not detected` (no outline at all,
code `not_detected`). They are never shown as the same blank.

| value | inputs | withheld when | code |
|---|---|---|---|
| contact (pair a/b) | the two adjacent traced contours | either tooth unverified or not detected | `unverified` / `not_detected` |
| per-tooth width % | that tooth's contour, and the central reference (see below) | that tooth unverified, or the central reference withheld | `unverified` |
| per-tooth W/H | that tooth's contour only | that tooth unverified | `unverified` |
| axis tilt per tooth | that tooth's contour only | that tooth unverified | `unverified` |
| symmetry warning | the two contours of each mirrored pair | either tooth of the pair unverified | `unverified` |
| pitch | the surviving contacts | fewer than 3 contacts survive | `unverified` |
| incisal plane cant | the incisal edge curve over every contributing crown | any contributing tooth unverified | `unverified` |
| central edge height % | the two central contours only | either central unverified | `unverified` |

## The central reference for width %, answered from the code (7 Dec 2026 17:35)

`client/src/lib/autoDesign.ts`, lines 184 to 190:

```
  const cenDet = [...sel].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 2);
  const cMeas = cenDet.length === 2 ? (cenDet[0].bw + cenDet[1].bw) / 2 : 0;
  const cAnch = cMeas >= 0.85 * u && cMeas <= 1.2 * u ? cMeas : u;
  const W = [GOLD[0] * cAnch, GOLD[1] * cAnch, GOLD[2] * cAnch]; // canine, lateral, central
  const cW = W[2];
```

and every width ratio is `widthRel: w / cW` (same file, lines 403, 569 and 621).

So the denominator is the mean of the two most central detected boxes, `(bw_left + bw_right) / 2`, and only while that mean
sits between 0.85 and 1.2 of `u`, where `u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]))` and `S` is the span of the six detected
front teeth. Outside that band the reference switches to `u`, the smile-width estimate, which moves every ratio on the page at
once. Two consequences that are worse than the one he expected:

- his reading is confirmed for this frame: a reference set to the mean of the two centrals puts one central above 100 per cent
  and the other below it, which is what 105 and 95 are;
- and the reference can silently change kind between frames - mean of two boxes on one frame, smile-width estimate on the next -
  so the percentages are not comparable across frames even when no tooth is withheld. The footer must state which basis was
  used, from `widthBasis` (autoDesign.ts line 191: "central width from the two detected centrals" or "central width from the
  smile width").

Therefore: the width column is withheld when either central is unverified, as he asked, and the footer names the basis.

## Consequences, from the rule rather than as separate decisions

- The pitch is stated with its basis - "from 3 of 5 contacts" - whenever any contact has been withheld, so the number never
  changes meaning from frame to frame without saying so.
- The symmetry warning is replaced, not supplemented, by the named message ("22 and 23 unverified: the traced outline does not
  match the proposal") whenever it would be computed from an unverified tooth. Otherwise the withheld figures leak back onto
  the page through the warning's own text.
- The central edge height is releasable on its own: it depends only on the two centrals, so it is released once both pass
  identity even while the cant stays provisional. The cant draws on every contributing crown, so it stays held until they all pass.
- The output-level test on f687dfecca: the PDF text and the export contain no 59 and no 50, name 22 and 23 as unverified, and
  carry no contact value for the pairs adjacent to them. It fails today, and it is the acceptance test for this work.

## Where the three renderers live (mapped 7 Dec 2026 17:35, for the wiring)

The report surface is not in `client/src/pages/studio.tsx`: grepping that file for `widthRel` and `wh` returns nothing, and the
PDF path is `client/src/lib/dsdBridge.ts` with the flow in `client/src/components/DsdFlow.tsx`. Share is a step in that flow
(`steps: ["Patient", "Photo", "Design", "Share"]`, labels at studio.tsx lines 143 and 193). So the wiring lands in dsdBridge and
DsdFlow, and the check that a renderer has no rule of its own is that neither file computes a width ratio, a height ratio, an
angle or a pitch after the resolver exists - they read `ResolvedValues` and print either the value or its code's wording.

## The width reference as an input (7 Dec 2026 17:36)

### What condition the app uses today to distrust the central average

Not a threshold on the 11 against 21 difference. `autoDesign.ts` lines 184-187:

```
  const cenDet = [...sel].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 2);
  const cMeas = cenDet.length === 2 ? (cenDet[0].bw + cenDet[1].bw) / 2 : 0;
  const cAnch = cMeas >= 0.85 * u && cMeas <= 1.2 * u ? cMeas : u;
```

The fallback fires in exactly two cases: fewer than two central detections (`cenDet.length !== 2`, so `cMeas` is 0 and fails the
band), or the mean of the two central box widths outside 0.85u to 1.2u, where `u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]))` and
`S` is the span of the six detected front teeth.

So an asymmetric pair of centrals does not trigger it. 11 at 105 per cent and 21 at 95 per cent average to 100 and sit inside the
band; the fallback never fires, and nothing on the screen says the two disagree. That is the hole: the band compares the central
mean with the smile width, so a central that is wrong in a way that keeps the mean plausible passes unnoticed, and every ratio on
the page moves with it.

### What the 0.85 to 1.2 band is worth, and what replaces it

It is inherited from the existing code. Nothing in this repository derives it, no frame set was used to choose it, and its cost is
asymmetric in a way that was never written down:

- too narrow: the fallback fires on good frames, every width then depends on the outermost teeth - on this frame the mis-traced
  canine among them - and the output stops being comparable with other photos;
- too wide: a grossly wrong central is accepted as the reference and every ratio on the page is silently shifted.

Its only job is to catch a mis-detected central, and identity now does that job with a measured separation (0.08 and 0.13 against
0.56 to 0.81) instead of an inherited band. So, pre-registered here before the code: the reference is chosen by identity, not by
the band. Use the central average when 11 and 21 both verify; otherwise use the smile-width fallback and label it; and refuse the
whole width column when the reference's own inputs fail - the two centrals for the central average, the two end teeth for the
fallback. The 0.85 to 1.2 band is not removed from the geometry (it still decides the anchor used to lay out the proposal), but it
no longer decides whether a width is printed.

### The width reference rule and its three outcomes (written 7 Dec 2026 17:50, before the code)

The reference is one decision with three outcomes, and the third is a refusal rather than a quiet default.

| outcome | code | when | what prints | footer |
|---|---|---|---|---|
| central average | `central_average` | 11 and 21 both pass identity | every verified tooth's width, with the two centrals as the denominator | "Widths relative to the average of 11 and 21" |
| smile width | `smile_width_fallback` | at least one central fails identity and both outermost teeth (13 and 23 on an upper anterior row) pass | every verified tooth's width, with the two end teeth as the denominator | "Widths relative to total smile width (fallback) - not comparable with other photos" |
| no widths | `widths_refused` | at least one central fails identity and at least one outermost tooth fails | no width anywhere, and the reason names every tooth that failed | "No widths: the width reference could not be established" |

The reference is chosen by identity, not by the 0.85u to 1.2u band. A tooth that fails outside the reference's own inputs holds its
own cell only: on f687dfecca 22 (0.08) and 23 (0.13) fail while 11 (0.76) and 21 (0.81) pass, so the central average holds, the four
verified widths print and 22 and 23 print nothing.

The code goes into the export, the PDF footer and the dialog from this one table. Two documents on different codes are not
comparable and the scorer refuses the pair rather than scoring it.

The three-state version above is the rule. A two-state version (central average, otherwise the fallback) was written into the code
at 8c76f94 before this message arrived; the code was then changed to the three states in the same commit as this section, and the
fallback stopped being the answer whenever a central fails.

### Identity is not accuracy

The 0.35 floor answers "is this the right tooth", not "is this outline the right width". On out1 the teeth that pass sit at 0.56,
0.64, 0.76 and 0.81, so a verified central can still be the wrong width and the central average carries that error into every ratio.
No stricter bar is invented here. What the resolver does instead is report the measured spread of the teeth that passed
(`identitySpread`), so the export carries the numbers the decision was made on, and the question of a tighter central bar is settled
by the fixtures rather than by a round number.

### The 11 against 21 disagreement is a warning, never a gate

Nothing compares the two centrals with each other: the band compares their mean against the smile width. Both can pass identity and
still differ, and real centrals do differ a little, so the resolver measures the split as a percentage of their mean
(`centralDisagreement`) and it never withholds anything. Its warning level is deliberately not set: one frame has been measured
(out1, 11 at 105 and 21 at 95 against a mean of 100, a 10% split) and a level chosen from one frame is a round number wearing a
measurement's clothes. The field reports `levelPct: null` and `warned: null` ("not evaluated", not "clear") until the fixture set
carries enough frames to derive a level.

### Circularity: the fixture is the only reference not derived from the proposal

The band still anchors the proposal outline, and the identity check scores a trace against that proposal. If the anchor and the trace
inherit the same smile-width estimate they can agree while both are wrong, so identity cannot settle this by itself. The hand-labelled
fixture is the only thing in the system whose teeth were placed by hand on the photo rather than derived from the proposal, which
makes it the reference for this question and not merely a regression case. What has to hold is its independence: a fixture recorded
from a pipeline run is not independent. Its note already says the expectations are the known-bad state at a named commit. Whether
every label in it was placed by hand has not been re-verified this run, and that is an open item rather than an established fact.

### Regression diff for the reference change

Frames where the band previously forced the fallback, or where verification now rejects a central the band accepted, change their
widths. The rule: run the stored cases under both rules and list each changed frame with its reason, and a change may only come from
the new rule, never from drift. `script/reference-diff.ts` does this from the recorded per-tooth identity in `script/fixtures/`. Only one
stored frame carries that identity (out1, recorded at build 1fca32f); the other photos in the set carry none and are not in the
fixture directory, so they cannot be diffed until a run records their per-tooth identity, and the script prints a line for any
fixture that has none rather than skipping it silently.

### What the 0.85 to 1.2 band costs now that identity governs the reference (7 Dec 2026 17:45)

First, the thing the band is not: it is not only the proposal anchor. `cAnch` (autoDesign.ts line 188) feeds line 189
`W = [GOLD[0] * cAnch, GOLD[1] * cAnch, GOLD[2] * cAnch]`, line 190 `cW = W[2]`, and from there the scale (line 200,
`scaleOf({ ...lines, cw: cW })`), the central height (line 203, `Hc = cW / 0.78`) and every width ratio (lines 403, 569 and 621,
`widthRel: w / cW`). So today one number is both the denominator and the anchor of the drawn geometry, and a page cannot disagree
with itself.

After this change the reference is chosen by identity while the geometry keeps the band, so the two can disagree on one page: a
frame whose central mean falls outside 0.85u to 1.2u while 11 and 21 both verify draws on the smile width and reports against the
central average. That case now carries `reference_mismatch` rather than passing silently. It is coded, not refused, because the
numbers on it are each correct and only their denominators differ; if it should be refused instead, that is his call.

The band's two costs, written down as asked:

- **too narrow (fires on a good frame).** The proposal stops following the detected centrals and is laid out from the smile width,
  so the drawing and the printed percentages come from different denominators (`reference_mismatch`), and every width is labelled
  not comparable with other photos even though nothing was withheld. Identity does not repair the geometry; it only governs what
  prints. A frame like this is worse than it was before the change, because it used to draw and report from the same number.
- **too wide (accepts a wrong central mean).** A wrong central anchors the proposal and every ratio on the page. Identity is not
  blind to it, because the polygon it compares a trace against is drawn from that same anchor, so an anchor wrong by enough moves
  the IoU of the teeth it moves, 11 and 21 first and the ladder teeth by ratio. How much a given anchor error moves a given IoU
  has not been measured, so this is an open item and not a pass.

So the band keeps its vote on the geometry and loses its vote on whether a width prints. No threshold was changed to reach this,
and the geometry is not governed by identity. If it should be, that is a code change and a re-measure of the frames.

### The renderer surface, corrected again (7 Dec 2026 17:45)

The map written at 5fb15a3 named `client/src/lib/dsdBridge.ts` and `client/src/components/DsdFlow.tsx`. Both are wrong. Grepping
either file for `widthRel`, `.wh`, `widthBasis` or `pitch` returns nothing: dsdBridge is 83 lines and DsdFlow 258, and neither
prints a measurement.

What actually prints a width ratio:

| surface | file | what it does |
|---|---|---|
| PDF (leaves the building) | `client/src/lib/dentistReport.ts` 83, 92, 182, 189 | picks the centrals itself with `d.traced.filter((t) => t.fdi % 10 === 1)` and prints `Math.round((t.wMm / cw) * 100) + " %"` |
| dialog table | `client/src/components/RefLinesEditor.tsx` 226 | prints mm, W/H and the "check by eye" flag |
| canvas chip | `client/src/lib/designDraw.ts` 130 | prints `W/H` |
| aggregate | `client/src/lib/metricStates.ts` 65 | collects W/H for the state flags |

dentistReport is imported by `client/src/pages/studio.tsx`. It computes the reference on `wMm` (traced millimetres) rather than
`widthRel`, so wiring it to the resolver needs the reference, not just a swap of one expression. The editor component is not
touched, per his standing instruction.

### Two width quantities, and which one the PDF prints (7 Dec 2026 17:58)

Reading `client/src/lib/dentistReport.ts` to wire it turned up a distinction that the resolver did not carry, and it is load
bearing: the PDF's "Width vs central" column is a MEASUREMENT, the traced tooth's width in millimetres over the traced central mean
(`t.wMm / cw`, lines 92 and 189). `widthRel` on the design tooth is a different quantity: the PROPOSAL's ratio against the app's
ideal anchor `cW`. They share a per cent sign and nothing else. Wiring the PDF to `widthRel` would have replaced a measurement with
the proposal's own ratio and made the column agree with itself for the wrong reason.

So the resolver now carries both, named for what they are:

| field | quantity | denominator |
|---|---|---|
| `widthPct` | the proposal's ratio (`widthRel`) | the app's anchor `cW` |
| `widthPctMeasured` | the traced tooth's width in millimetres | the reference's own denominator: the centrals' mean under `central_average`, the traced smile width under `smile_width_fallback` |

`widthDenominatorMm` states which denominator was used, how many teeth it came from, and its value, so the PDF footer can print the
reference and the sample it came from. Under the fallback the smile width in millimetres has to be supplied by the caller
(`smileWidthMm`); when it is missing the measured column prints nothing and says, in words a dentist reads, which width in millimetres is missing,
rather than falling back to the central mean. The same holds for the central average: the sentence names 11 and 21, not the
resolver's state code.

---

## What "verified" certifies, and what it does not (added 2026-12-07, his ruling)

`toothIdentity` (`client/src/lib/contactExport.ts:157`) compares, inside one tooth record, the outline the app traced
(`real`) against the outline the app proposed for that same FDI (`poly`), and passes the tooth when their overlap is at or
above 0.35 (`IDENTITY_IOU_FLOOR`, `contactExport.ts:150`). Nothing pairs a traced contour with a box, so nothing can be
paired wrongly here.

What that certifies: **the traced outline sits on the crown it has been named for.** It does not certify that the name is the
right tooth. Names are assigned by position (`toothIdentity.ts`), so a proposal placed on the wrong tooth would carry its own
trace with it, the overlap would still be high, and the tooth would still read verified.

Read "verified" as a check on the outline, never as "this is tooth 22".

## Chosen thresholds, and what they gate

A threshold that was picked rather than derived is recorded here with what it gates, so it is not mistaken for a finding
later. Two are recorded.

| constant | value | derived or chosen | what it gates | can it change a measured value? |
|---|---|---|---|---|
| `IDENTITY_IOU_FLOOR` (`contactExport.ts:150`) | 0.35 | chosen: it sits in an observed empty band between a matched contour (0.56 and up) and a mismatched one (0.13 and down) on the fixtures read so far, so the band is data and the position inside it is a choice | whether a tooth's outline counts as matching its proposal at all | yes, by design: it decides whether anything is measured |
| chip label pairing distance, 0.6 of the box width (formerly in `RefLinesEditor.tsx`, now unreachable) | 0.6 | chosen: a label further than 0.6 of its own box width from the contour it would sit under was treated as too far to name | whether a width label printed on the photo at all | no: it only decided whether a label printed, never a number |

The 0.6 pairing distance no longer gates anything: the chip is drawn once per traced contour, so there is no box-to-contour
pairing left to refuse. It is kept on record because it was a chosen number in the product, and because the honest way to
retire it is to say so rather than to delete it. If the chip's own geometry ever grounds a distance rule, the number gets
replaced, not defended.

## Ruling 6, built: one analysis resolution per case, with the grade under its own name (2026-12-08)

His ruling of 2026-12-08T00:34, built in three parts. Nothing here changes a threshold, an outline or a contact rule.

**The record.** `client/src/lib/analysisResolution.ts` holds the case's `AnalysisResolution`: `px` (the resolution the finder
actually ran at, set once when the finder finishes), `stages` (finder, fit, refine, each stage's actual resolution, so a
disagreement is data rather than an inference) and `stepDown` (why the ladder stepped down, one line per failed plan with its
side, stage and elapsed time). The reading client records the stages: `samStages` in `samClient.ts` is set by the plan that
succeeded and by every failed plan, and by the fit call.

**The rule is refuse, not force.** `resolutionVerdict` refuses a case whose stages disagree, with a named cause and each stage's
resolution, and refuses a case with no recorded resolution (pre-guard). The per-tooth table renders that sentence instead of
rows (`data-testid="traced-resolution-refused"`), so a mixed case prints no width, ratio or millimetre. A stage that has not run
yet is not a disagreement.

**The two names are apart.** The case object carries `analysis_resolution_px` and `confidence_grade`, and the reading-data export
is version 2 with `analysis_stages`, `resolution_step_down` and `resolution_verdict` beside them. The old `tier` field in the
saved case is untouched: it is the confidence letter and renaming it silently would break saved cases and the grade line. The
report surface prints the two as separate strings, "Analysis at 1024 px" beside the grade chip.

**Tested.** `npm run test:resolution` (11 checks): equal stages pass, a 512 finder with 1024 fits refuses and the message names
each stage and its resolution, no recorded resolution refuses, a missing object refuses, an unrun stage does not, the line prints
the case's own resolution rather than a stage's, and the verdict is deterministic.

**Driven on a real frame.** clinical-sample.png, build of this commit, 8.5 mm: the line reads "Analysis at 1024 px", no
resolution refusal, and the six rows print exactly as Amendment 6 of `acceptance-withholding-test.md` records them.

**Owed, and stated as owed.** The mixed-resolution refusal is unit-tested and wired on the table surface but has not been driven
end to end, because no frame in hand mixes resolutions and the app has no switch that forces one: the finder can be pushed to
512 through the existing `dbgSamAttemptFail` hook, but the per-tooth fit only runs when a tooth is edited by hand, so producing
the mixed case needs a scripted edit, not just a forced ladder. Also owed: the saved-case migration itself (a case with no
resolution field is pre-guard), and the same line on the Share card and the PDF, which still carry only the grade.

### The forced-512 attempt, 2026-12-08, build 249e182

The finder was pushed to the third plan with the existing `dbgSamAttemptFail` hook (two simulated attempt failures), clinical-sample
at 8.5 mm. Result: the case reports **"Analysis at 512 px"**, so the case-level value follows the ladder and the step-down lines are
recorded on it. The trace step then shows no per-tooth table and no sentence at all, because the 512 reading produced no traced
contours and the panel returns nothing when there are none. So the mixed-resolution refusal is still undriven: the gate did not fire
on this run, and it could not, because no fit ran. Two things follow, both recorded rather than fixed here: the mixed case needs a
scripted tooth edit after a forced ladder, and a case with no traced contours shows an empty panel instead of a sentence, which is a
separate silence on the same step.

### The empty panel is gone, 2026-12-08, build 2a87f13

A case whose design had no traced contour made the tracing panel return nothing at all: no table, no row, no sentence. That is the
one shape of failure his rule forbids, because an empty panel reads to a dentist as a broken app rather than an unusable frame.
`noOutlinesLine()` in `withholdText.ts` now prints in both locales, naming the cause and the two things to do about it, and it is
used in three places: the tracing panel where the table would be (`data-testid="traced-none"`), the grade line when the case has
nothing traced, and the Share footer through a new `nothingTraced` argument. A card that has a refused tooth is unchanged.

Driven on the case that produced the silence: clinical-sample with the finder forced to the 512 plan (the existing
`dbgSamAttemptFail` hook), build 2a87f13, served stamp asserted. The panel now reads "The finder drew no tooth outline on this
photo, so there is no row and no number. Retake the photo with the gum line and the teeth clearer, or add the teeth by hand in the
Tooth outlines panel." beside "Analysis at 512 px". Artefact: `/downloads/no-outlines-2a87f13.png`, the panel as rendered.

**Owed, kept current.** (1) The mixed-resolution refusal driven end to end, which needs a scripted tooth edit after a forced
ladder so a fit actually runs. (2) The Share card and the PDF carrying the resolution line; today they carry the grade and, with
this change, the nothing-traced reason. (3) The saved-case migration, where a case with no resolution field is pre-guard.

### The count gate driven on a clean frame, 2026-12-08, build ddd38a4

The gate had only ever been seen on an annotated frame, because no clean frame in hand makes a case's own lists disagree about
which teeth it has. `localStorage dbgCountDisagree = "1"` forces that state, and the switch can only add a refusal: it never
removes one and never prints a number. Driven on clinical-sample at 8.5 mm, build ddd38a4 with the served stamp asserted, the
whole surface reads:

- the per-tooth table prints the reason instead of rows ("This case's own lists disagree about which teeth it has, so no row and
  no design is printed"), zero rows;
- the design panel refuses with the same sentence;
- the grade line carries it and caps the grade below "usable with care" because the check could not be completed;
- the resolution line still prints ("Analysis at 1024 px"), so the two case-level facts do not collide.

One defect found and fixed while driving it: the forced reason carried its own full stop and the grade line appends one, which
printed a doubled stop, the same cosmetic class he called out before. The reason now has no trailing stop (commit ddd38a4).

The first version of that sentence carried "(test drive)", which a dentist would read as the app showing them a developer
artefact. It is gone: the shipped sentence reads as a refusal and nothing the debug hooks add announces itself as a test. The same
audit cleaned the two strings the reading hooks threw ("test: engine failed" and "test: simulated failure" with a stage marked
"(test)"); they now say what the surface would say for a real failure of that stage.

Artefact: `/downloads/count-gate-dec8250.png`. It is the sentence as rendered, cropped to the line, not the whole panel; the panel
crop failed twice and the record says so rather than showing a picture that claims more than it shows.

**The drive is synthetic and the record says so.** Nothing about a real frame is claimed: this proves the gate's surface prints a
reason and no row when the case disagrees with itself, not that any clean frame in hand disagrees.

### Confirmed after the marker removal, 2026-12-08, build c709fb8

Two runs, served stamp asserted both times.
- Normal clinical-sample, 8.5 mm, no switch: the six rows, the grade line and the reference line are identical to the run recorded
  in Amendment 6 (compared field by field, not by eye), no count refusal, no resolution refusal, and the only new line on the
  surface is "Analysis at 1024 px".
- Driven count gate, `dbgCountDisagree = "1"`: the table prints "This case's own lists disagree about which teeth it has, so no row
  and no design is printed", zero rows, the grade line carries the same sentence with one stop, and a search of the whole rendered
  page finds no "(test" and no "test drive".

## The second pass, measured (2026-12-08)

The question: whether the first pass's masks are released before a second pass, and whether a second pass should be skipped when
the first pass is large. Instrumented with `perfLog` only, no behaviour changed (`samTeeth.ts`, commits a07c245, d188276, 68e7c50).
The second pass is the band pass in `samTeethRobustInner`: it runs when the first pass found at least 3 teeth, the run is under the
40 s budget, and the row band plus padding is more than 15% of the canvas height. The enhanced pass is separate and stays behind
`__enhMerge`, off by default.

**Measured, build 68e7c50, the frame's own pipeline:**

| Frame | Size | First pass | Band | Threshold 15% | Second pass |
| --- | --- | --- | --- | --- | --- |
| f0805b96 | 960x1280 | 5 teeth, 20,675 ms | y650+153 | 192 px | skipped, band too thin |
| 27fdc893 | 960x1280 | 5 teeth, 39,763 ms | y635+153 | 192 px | skipped, band too thin |
| clinical-sample | 1280x598 | 8 teeth, 27,261 ms | y116+258 | 90 px | ran: band found 7, merged to 8, no tooth added |

Two facts follow, and they answer the question rather than the shape of it.

1. **There is no count-based skip, and none is needed on the frames in hand.** The pass is skipped by a geometric rule: on a
   portrait frame the tooth row is 113 px of 1280, so the band (153 px with padding) never reaches 15% of the height. The rule that
   does the skipping is about how tall the row looks in the photo, not how many teeth the first pass found.
2. **Where the pass does run it added nothing.** On the only frame in hand where the band cleared the threshold it cost a second
   full decode and returned the same 8 teeth. It is not a free retry: the first pass's result, with its per-tooth masks, is held
   alive across the second pass so the merge can read both, which is the peak memory of a reading.

**The margins are thin and now recorded.** 27fdc893's first pass used 39,763 ms of the 40,000 ms budget, so on that frame the pass
was one second away from being skipped for a different reason. Any frame near the budget will silently lose the second pass.

**3b8772ff is not measured here and is not claimed.** It crashes before the perf array can be read. Its frame is 960x1280 like the
two portraits above, so the same band rule should skip the second pass there, which would put its crash inside a single pass. That
is inference from the sizes, not a measurement, and the crash row stays as it is.

**No pipeline change shipped.** Skipping the band pass when the first pass already found 6 or more teeth would save a full decode
(~14 s) on the one plate where it runs and would have changed nothing on that plate, but it changes which teeth the finder can
return, so it needs its own before-and-after on all five frames and a ruling that losing a possible extra tooth is acceptable. The
recommendation is to skip it when the first pass found 6 or more, and to make the band rule dimension-correct before anyone reads
its silence as "the second pass does not help".

### Attempt to drive the mixed-resolution refusal end to end, 2026-12-08, build a8a73f5

Three routes tried on the frames in hand, all with the served stamp asserted, and none of them produced a case that can carry a fit:
- clinical-sample with the finder forced to the 512 plan: no traced contours, so no tooth to edit and no fit can run.
- clinical-sample with the finder forced to the 768 plan: no traced contours, and the resolution line reads "Analysis at 768 px".
- 27fdc893 with the finder forced to the 768 plan: no traced contours within the wait, and no resolution line at all, because that
  frame's first pass alone uses most of the 40 s budget.

So the mixed case is not reachable by forcing the ladder on these frames: a lower-tier reading that finds teeth is what the drive
needs, and none of the five does. The refusal stays unit-tested and wired, and the drive is now blocked behind the saved-case
import path, which can carry a case object with a 512 finder and a 1024 fit without needing a real frame to behave that way. That
reorders the owed list: the saved-case migration comes before the mixed-resolution drive, not after it.

### The saved-case migration, built 2026-12-08

A saved case now carries its own resolution, at record version 2: `analysis_resolution_px`, `analysis_stages`,
`resolution_step_down`, `resolution_verdict` and `confidence_grade`, written beside the existing `tier`, which stays untouched
because it is the confidence letter. `resolutionFromRecord` reads a case back: a record written before the field has no resolution
and is pre-guard, so it refuses rather than inheriting the resolution of whatever device opens it. Unit-tested in
`test:resolution`: the version is 2, an old record refuses, a new record reads back and passes, a missing record has none.

**Owed on this item.** No surface reads a saved case back into a table yet, so the migration is the write side plus the read
contract, not a driven path. The drive that closes it is the next item: an imported case carrying a 512 finder and a 1024 fit.

## Owed: the Arabic surfaces still carry English fragments (found 2026-12-08)

Reading the Arabic Share footer on build 64c3a59 showed two English fragments inside an Arabic sentence, both older than the
resolution line and both in the cap reason: **"no width reference"** and **"Detected, not measured"**. They come from the cap reason
being assembled in English and dropped into the Arabic sentence, which is the same hole as an English refusal in Arabic mode, only
older. The resolution line was fixed the narrow way, one string at a time; this entry is the sweep.

**The sweep, as it should be done.** One check, not a hunt: every string that can reach a rendered surface comes from
`withholdText.ts` in both locales, and a test walks each Arabic surface's text and fails on any Latin word outside an allowlist. The
allowlist, and why each entry is on it:
- FDI tooth numbers and the digits in any measurement: they stay Western in both locales by the app's own convention, and the
  Arabic comma separates lists so a right-to-left sentence does not carry a left-to-right separator.
- `W/H`, `mm`, `px`, `SVG`, `PDF`: unit and format labels, not prose.
- The confidence letters `A`, `B`, `C` and the grade chip's own label, which the toggle already localizes around them.
- The product name `LUMINA ULTRA`, the case id, and the citation strings that name a journal, a URL or a study: a translated
  citation would be a false citation.
- Anything a dentist typed, such as a patient name.

Everything else is a failure. The check should run over the surfaces the pass condition already lists: the per-tooth table, the
grade line, the cap reason, the refusal lines, the corrections list, the Share card and the PDF text, in Arabic mode, on one clean
frame and one refusing case.

**Done: `npm run test:arabic`, wired into `npm test`.** Two passes over one allowlist. The first calls every Arabic string
`withholdText.ts` returns with representative inputs, including a share card that carries a refused list, a detected tooth with
no row, a nothing-traced case, a cap reason, a case id and the resolution line at once. The second reads every `.ts`/`.tsx`
under `client/src`, drops `${...}` interpolation holes with a brace walker (what a hole holds is data the surface interpolates,
not a word it prints), and scans the 182 Arabic string literals that remain. It sweeps a planted English word first and exits
non-zero if that is not flagged, so a green run is a check and not an empty loop.

The allowlist is written down in the test with a reason per entry: PNG, SVG, PDF, FDI, mm, px, PD, and the grade letters A, B, C
(notation, printed in both locales, explained on the grade line). Case ids are dropped as data before the scan.

What it does not cover, and cannot: a value interpolated from the resolver, such as the machine reason string inside the cant
row, is still English in Arabic mode. That is recorded at `cantRefusedRowAr()` and is the remaining gap, not a passing check.

## The PDF resolution line is placed by inheritance, not inspected

**Owed visual check.** The report resolution line sits at `client/src/lib/dentistReport.ts:171`, immediately after the capture
line, drawn by the same `wrap()` with the same margins (`M`, `W - 2*M`) and its own 26 px leading (the capture line above it wraps
at 30 px). The capture line is known to sit clear of the metric table because the table block closes and advances `y` before the
"Capture and consistency" heading is drawn. The line's placement is therefore inherited from a known-good line rather than seen:
no rendered page has been inspected with the resolution line on it.

Four capture routes were tried on the built app and all failed: wrong selector; a correct selector that timed out on
clinical-sample; a run where the click on "Dentist report" succeeded but `img[data-testid="report-img"]` never appeared in 45 s;
and a fourth run with a popup listener plus a click on the Report tab, where the button click itself timed out (40 s), no popup
opened and no image was produced. The report control does not resolve at that point in the flow from a scripted click.

**A headless route is the cheap fix and is not available yet.** `dentistReport.ts` draws to a `CanvasRenderingContext2D` from a
plain input object, so a node script with the same input would render the page without the browser. `require('canvas')` fails in
this environment (no node-canvas) and installing is not permitted, so that route needs either a canvas implementation or a
browser-side call into the drawing function exposed for test. Until then the PDF line stays an owed visual check, and the
placement claim above is a code-level claim, not an inspected one.

Judged on no frame. If someone later re-checks this, the frame to use is a normal case with a resolution line:
`/downloads/image-f0805b96.jpg` (1280x824, clean, 5 teeth) was the intended frame, not clinical-sample.

## The mixed-resolution drive is blocked behind a path that does not exist

**Blocked, not shipped.** The refusal itself is built and unit-tested: `npm run test:resolution` covers the verdict, the sentence,
the export record and the share card, and it is wired into `npm test`. What has never been driven end to end is a real frame whose
analysis reads at a lower tier and still finds teeth, so the refusal can be seen on screen on a genuine case.

The reason it stays blocked: no frame in hand produces a lower-tier reading that still finds teeth. The three routes tried
(512 finder with 1024 fit, forced 512, imported case) all failed to reach that state on a real image, and the only remaining way to
fabricate one is a reading-data import, which is a new surface. His ruling of Dec 7 is that nothing new is added before the
end-to-end test passes, so the import is not built and the drive stays blocked behind it. No feature was added for this.

What this means for anyone reading the suite: the refusal is covered by test, not by a drive. A drive that would need an invented
case to pass is not a drive.

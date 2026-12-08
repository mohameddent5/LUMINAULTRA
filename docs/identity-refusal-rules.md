# Identity refusal rules, written before they are coded

## What is implemented now, and what is not (8 December 2026)

The naming loop in `autoDesign.ts` now refuses a name instead of assigning one by position. The rule it implements is narrower than
the four above and is written in `client/src/lib/toothNameGate.ts`: a contour may carry an FDI only when it shares no more than
0.15 of the narrower crown's span with an adjacent contour and its measured width is between 0.70 and 1.40 of the width the
reference ratios give that slot. Both numbers are chosen and bracketed by clinical-sample's own contours, and the file says so.

What that means against the rules above:

- **Rule 1 (a crown claimed twice refuses both)** is what the overlap test applies, on span rather than on the 0.30 IoU above. On
  clinical-sample 22 and 23 share 69 px, an IoU of about 0.39 by the same arithmetic, so both are refused, not the weaker one.
- **Rule 2 (a contour past the end of the row)** is not implemented. The width test is a different test and does not stand in for
  it: out1's 23 sits over the retromolar gap with a plausible width.
- **Rule 3 (named by the crown it overlaps)** is not implemented. The gate can stop a wrong name reaching a surface; it cannot
  produce the right one, and a contour that fails it is refused rather than renamed.
- **Rule 4 (the refusal reason may not lie)** is implemented for the new refusal only: the record carries which test failed and
  the numbers behind it (`AutoDesign.unresolved`), and the dentist-facing sentence names the position and the two measurements
  without claiming a cause. The condition codes above are not used yet.

A refused slot is not a slot with no tooth: whether 22 is absent on clinical-sample or present with a broken mask is undetermined
(`docs/open-items.md`), and the sentence says the identity is not established rather than that the tooth is missing.

2026-12-07. Four rules for the finder-refusal change. Every number here is marked **chosen, not derived** unless a frame
supports it, and the one frame that does is named. Nothing in this file is implemented yet; it is the specification the
Thursday change is written against, so the numbers cannot drift while the code is written.

## Rule 1: a crown claimed twice refuses both

Two contours that claim one crown both refuse. Not the weaker one: if the app cannot tell which contour is right, keeping
either is a guess, and a guess that prints is the defect this work exists to stop.

A pair double-claims when **either** holds:

- both anchors fall inside the same detected crown box, or
- the two contour polygons overlap with an intersection-over-union of **0.30 or more** (**chosen, not derived**).

Why 0.30: adjacent crowns in a frontal photo touch at the contact but do not cover each other, so a genuine pair of neighbours
sits far below it, while two contours drawn on one crown sit far above it. The one measured data point is clinical-sample,
where the two anchors sit **44 px apart on one pointed crown** and the overlap is therefore near total. 0.30 is set well below
that and well above neighbours; no frame in the set brackets it from below yet, which is why it is marked chosen.

## Rule 2: a contour past the end of the row refuses

A contour whose anchor has no crown under it refuses. out1's 23 sits at x 849 over the dark retromolar gap.

The test has two parts, and refusing needs **both** to fail:

- the anchor lies inside a detected crown box, or
- the window around the anchor (half a central width across) is at least **25% tooth-coloured pixels** (**chosen, not
  derived**), where tooth-coloured means enamel luminance above the frame's own gum-and-lip baseline, measured on that frame
  rather than against a fixed number.

Why 25%: an anchor on a crown lands on enamel for most of that window; an anchor in the retromolar gap lands on dark mucosa
for nearly all of it. 25% leaves room for a shadowed or specular crown without letting a gap through. Chosen, not derived.

## Rule 3: a contour is named by the crown it overlaps, not by its slot

Each contour takes its FDI name from the crown it overlaps. Overlap with the wrong crown changes the name or refuses; it never
keeps the positional name. On out1 this is the concrete case: the contour named 22 is centred on the canine (anchor 797, the
canine's centre to the pixel, 65 px or 0.59 of a central width right of the lateral it is named for), so under this rule it is
either the canine's contour or it refuses, and it cannot stay "22".

This is the rule that makes the naming independent of position. It cannot place a contour that is in the wrong place; it can
only stop the wrong name reaching a surface, which is what the frame shows it must do.

## The midline is a verified input, and its tolerance can be unverified

Naming outward from the midline is only as good as the midline. The midline result carries an **enumerated state**, not a note:

- `verified`: the drawn midline crosses the incisal contact of the two centrals within +/-15% of the narrower central's width,
  and that central width is itself verified.
- `pass_tolerance_unverified`: the midline is inside the band, but the central width the band scales from is not verified, so
  the band may be far wider than it should be. clinical-sample is this case: its central boxes are 181 and 186 px against a
  109 px lateral.
- `refused`: either central not found, no visible contact (diastema, missing or peg central, heavy restoration), or the line
  outside the band. All three read "can't confirm identity" on the page.

**Nothing downstream may see a bare pass.** Any consumer that treats the midline as a verified input must read the state and
treat `pass_tolerance_unverified` as unconfirmed; a test asserts that a consumer cannot observe "pass" without the state
alongside it, because a silent pass at this level is the same defect one level up. The offset is reported as a number in both
px and % of central width, so a failure shows how far off it was. The 15% is **chosen, not derived**, and it only justifies
itself for the assignment rule actually used: with centroid assignment the flip point is half a central width, with overlap
assignment it is a different number.

## Rule 4: the refusal reason may not lie

out1's 22 and 23 were refused as "unverified" when the cause was misplacement, and nothing on the page or in the export could
say so. The cause is recorded separately from the wording, so the fixtures and the export carry the truth while the
dentist-facing sentence stays "can't confirm identity" (an unusual mouth is not a broken app).

Condition codes, **descriptive of what is observed, never causal**:

- `anchor_on_other_crown`: the anchor lies on a crown, but not the one the name implies
- `no_crown_under_anchor`: nothing crown-like under the anchor (Rule 2)
- `double_claimed`: another contour claims the same crown (Rule 1)
- `not_detected`: no contour at all for the position
- `outline_mismatch`: the contour is on the right crown but does not match the proposal, which is today's "unverified"

### No cause is recorded until the numbers say something

The per-contour offsets against the hand ink on out1 are measured: **+65 px** for the contour named 22 and **+52 px** for 23,
against a **-6 to -2 px** bias (mean -3.8 px) on the four contours that are correct. Different offsets, so it is neither one
shift nor one scale. The numbers are recorded and **the cause field stays unset**. These codes must not turn into a causal
claim in code, docs or comments until a comparison justifies one: "the finder reads the arch one crown wide" is a hypothesis,
not a finding, and it is written here only to say it is not being claimed.

## What each permanent fixture expects

**out1**, `image-b073d815.jpg`, 1280x824: refused teeth 22 and 23, **and the assertion is on the condition codes as well as the
refusals** - a test that only checks "22 and 23 are refused" would pass on a frame refused for the wrong reason, which is
exactly what happened tonight. Expected: 22 `anchor_on_other_crown`, 23 `no_crown_under_anchor`. Recorded as refused
correctly, placement still wrong.

**clinical-sample.png**: 22 and 23 both refused with `double_claimed`, and **no "48%" anywhere**: a text and OCR sweep over
every surface, the share card, the per-tooth table, the photo chips and the archive export, finds no 48%. The frame also pins
the count gate: resolver and grade line say 7, the per-tooth table says 6, and the two must agree or the case refuses.

## The claim this work supports, kept narrow

Two frames, two failure routes on the right side. That says the right side is fragile. It does not say how often, and it is not
a rate. The double-claim rule stops one route to a wrong number; it does not fix identification. Repairing the finder so the
lateral gets a contour of its own is the next piece of work, after the two must-haves pass.

## Baselines and statements of fact, recorded so they cannot be re-read as improvements

**The four correct contours on out1 sit 6 to 2 px left of the hand ink, mean -3.8 px.** That is the baseline. It is most
likely a stroke or boundary convention rather than error, and it is written down so that a later shift of the same size is not
read as an improvement.

**The placement mechanism is likely, not proven.** "The finder names detections by slot rather than by crown" fits the numbers,
but nothing yet shows why the lateral got no box of its own on out1. It is on the record as a likely mechanism with that gap
named, and nothing is tuned to it.

**The click path is a normal-session path by code, and it is not driven end to end.** `setDesignFit` has two callers, both
buttons in `ProposedDesign.tsx:111-112`, rendered when the layer is not "clean"; the default layer is "clean". So a dentist on
the Design tab can store a fit in two clicks. My harness never reached the button, so the app's own write is unproven. The
fixes do not depend on the answer: identity cannot read the fit, the three-fit property test, and the fit keyed to the photo
hash all stand either way.

**The SVG export is not dead code, and it is not in the report menu.** It is a button on the design step,
`ProposedDesign.tsx:147`, `data-testid="export-svg"`, "Save outline (SVG)", and it already withholds refused teeth
(`refusedFdi`). The report menu offers four items and none of them is a vector export. So an artefact-level SVG diff between a
clean-profile run and a stored-fit run is possible after all, from the design step; my earlier statement that no SVG exists on
this build was wrong and is corrected here.

**Two surfaces nobody has swept, and one of them can print a number for a refused tooth.** The report menu's "Optional: mm from
a ruler" takes two tapped marks and a distance in millimetres, which can turn a width into millimetres at the ruler's depth;
"Save reading data (mouth only)" writes the reading. Both go into the output-level test alongside the 48% sweep, with the ruler
one checked for a millimetre value on a tooth whose width is refused.

**The midline number, with its basis.** On clinical-sample the midline offset is 4 px, about 3% of a 136 px width and about 2%
of 183.5 px, so the verdict passes under either denominator and does not flip. The band is about **35% wider than it should
be**, and that figure rests on an **assumed 0.80 lateral-to-central ratio**; it replaces the earlier 60% because the
denominator changed, not because the frame changed. The state stays `pass_tolerance_unverified`: it is the honest label even
though the verdict would not flip.

## Ruler rules, written before any code

The ruler turns a pixel width into millimetres at the ruler's own depth. A refusal that stops at the table and does not follow
the value into the screening rows lets the page claim more trust exactly where it is least entitled to it, which is the reason
these three rules exist:

1. **Any millimetre value must read from the verified-or-withheld table.** A withheld value stays withheld in millimetres. There
   is no path where a refused width acquires a millimetre form because a scale became available.
2. **A screening row that depends on a refused tooth blanks out and names that tooth.** The row does not keep its number and
   add a caveat; it withholds and says which tooth it is waiting on.
3. **"Calibrated" applies only to the verified teeth the tag covers.** If the tag covers none of the teeth in a row, the row
   stays withheld and is not relabelled. The tag describes the ruler's depth, not the trustworthiness of the tooth it is
   applied to.

**Where the exposure is, driven at 202c0a3: one row, not two.** The live control is not a ruler modal. On the report step the
"Calibrate mm (optional)" details block holds `cal-mm` and `cal-state`, and a caliper width entered there is what puts a scale
into every later row. `ruler-open` and `save-reading-data` are on the last studio step under More (`more-actions`), not on the
design step, so they are reachable but were not the surface this run drove; the audit has driven both. The caliper block on the
report step is a second, independent route to the same scale. The test ran on four frames. `out1` (1280x824) and `clinical-sample.png` (1572x735) have no
whole face, so they mount no millimetre row at all: the facial rows read "n/a, no whole face in the frame" and the millimetre
rows do not exist. Neither frame can exercise these rules, and out1 cannot carry an mm result of any kind.
`20261207_161929` (a face frame, and since 2026-12-08 known to be **annotated**: six coloured outlines drawn on the teeth, see docs/fixtures.md) mounts eleven rows and prints millimetres on two of them, but nothing on that frame is refused,
so those numbers are legitimate there. `20261207_134811` (2544x3392) is the frame that shows the leak: after a 9.5 mm caliper
the per-tooth table reads 12, 21, 22 and 23 "not verified" and the grade line reads "4 of 6 teeth not verified: 12, 21, 22,
23", while **"Gum show at this smile" prints 1.8 mm with the tag (ok) and the line "calibrated on the entered central
width"**, built from the top of two central boxes one of which, 21, is not verified. Rules 2 and 3 are both broken on that row.
The other predicted row does not leak: "Dental midline vs facial midline" is replaced on that frame by `midline-unreliable`,
"n/a, the row found is not symmetric enough, so no dental midline was placed", so it withholds because it needs a symmetric
find rather than because it consults the refusal set. On the same frame the cant row and the incisal-edge fit both withhold and
name the refused teeth, so the refusal travels everywhere except that one row.

## The driven ruler test, as it was run

Set a caliper width on a frame that has a whole face, then read every row that prints millimetres. **A millimetre value on a row
the refusal should have stopped fails the test.** It is output-level, and it runs before the fix so the leak is seen on the
artefact rather than argued from the code.

The sequence, from the run at 202c0a3 with the served build asserted against the commit before anything was measured: page load
0.2 s; frame processed 25.7 s on `20261207_134811` (49.0 s on `clinical-sample.png`); trace step 1.4 s; report step 1.2 s;
caliper entered 1.4 s; back to the trace step 1.8 s; whole run 38.9 s. Every step fits in one command, so the earlier 120 s
timeout was the harness, not the app.

Two mechanics, because the first attempt at this test produced a false pass: the sweep found no millimetre rows because no rows
were mounted at all, which reads as "no leak" and is worth nothing.

1. **Assert the screening rows are in the DOM before any scale is entered**, and record their text as it stands with the tag
   `assumed`. A sweep that finds no rows fails the test loudly rather than reading as a clean pass.
2. **Then enter the scale and record, per row: the row name, the value, the unit and the tag text.** The artefact has to show
   the rows that were present, so that an absence means something.

The same discipline applies to the saved-data replay: assert the file that was loaded is the file that was saved, by its build
stamp, before reading anything out of it.

## Saved reading data, fix written before any code

The file today stores each tooth's box, area and mask bits, with no width, no grade and **no refusal flag**, so a refused tooth
is stored indistinguishably from a verified one.

1. **Store the verification status and the condition code per tooth**, keyed by the verified tooth identity and not by the
   finder's numeric id, so a replay cannot inherit a name that the run itself did not earn.
2. **Add the build stamp and the schema version** to the file.
3. **On load, a file without the status fields is treated as pre-guard**: its measurements are not re-derived, or are re-derived
   with every tooth treated as unverified until the identity check runs again. A file from before the guard cannot silently
   become a measurement after it.
4. **Test:** save a case with 22 and 23 refused, reload it under a changed build, and the refusal set must come back identical.
5. **Migration test:** load a pre-guard file, the kind the app writes today, and assert that every tooth comes back unverified,
   with no millimetre, width or W/H re-derived until identity has run on that load. That is the case that catches a replay
   quietly producing a number.

## Order of work

1. The count gate, because every later fix assumes a single-sourced count.
2. The driven ruler test, because it is the sharpest unproven leak.
3. The fit-independence property test (three fits: none, its own, one stored from a different photo; the refusal set identical
   in all three).
4. The saved-reading-data status work.

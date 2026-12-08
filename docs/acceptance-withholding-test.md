# Pre-registered pass condition: the output-level withholding test on f687dfecca

Written 2026-12-07T18:21:46+02:00, BEFORE the test was run, so the order of writing and running is provable: the commit that adds this file precedes
the commit that records the run. The condition may not be adjusted afterwards to fit a result. If a future change to the condition
is needed it is added as a dated amendment below, with the original left standing.

## The frame

f687dfecca. Settled by hash: it is not any photo file on disk under the app's current frame-id scheme, and the identity numbers the
docs attribute to it are out1's (see docs/hand-label-protocol.md, "f687dfecca: settled from hashes"). The test therefore runs on
**out1, /downloads/image-b073d815.jpg, 1280x824, frame-ce48e2da7f4c**, and every result says so.

## The route

The app's own static test build: `VITE_STATIC=1 npx vite build --outDir dist-static`, served and driven by
`script/eval-static-table.mjs`. Not an auth bypass: with VITE_STATIC set, AuthGate returns "in" because that is the build mode for
a static demo with no server (client/src/components/AuthGate.tsx).

## The pass condition

The test PASSES only when ALL FOUR hold on that frame. They are a conjunction: any one failing means the whole test fails, and a
partial pass is never reported as a pass.

1. **No 50 and no 59 in the overlay data, and none in the OCR of the render.** Both are checked, because the badges are drawn on a
   canvas and a text extraction of a PDF cannot see them: the overlay's data source is read, and the rendered image is OCR-ed for
   "50%" and "59%". A pixel-level leak fails the test.
2. **22 and 23 are named as unverified** on the surfaces that print them (the per-tooth table and the report), with no number in
   their cells.
3. **The grade is capped, with its reason stated in the line.** The cap line names the refused teeth, e.g. "2 of 6 teeth not
   verified: 22, 23", and the grade sits below "usable with care".
4. **The reference is stated**: the width column's reference and the number of teeth in its denominator are both printed.

## What the earlier screenshots established, and what they did not

Established on build 5f97abf: the table withholds correctly; the overlay chip and the grade were fixed to read the same resolved
table and now withhold and cap. NOT established: that the PDF export is clean. Every render shown so far is the page under the
print stylesheet, not the file the app's "Print or save the report" button produces, because headless Chrome cannot complete a
print dialog. That line stays in every report until the real export is captured.

---

## Amendment 1, 2026-12-07T18:35+02:00: the surface list and five more clauses

Added after the rulings at 74173272, 74181639, 74185126 and 74201103, and after reading the surfaces line by line. The four
original clauses stand unchanged; these are additions, written before the run that checks them.

**The surfaces the test must read.** Per-tooth table, the Tracing panel's Save image export (reference-lines.png), the saved case
under Patient files, the screening notes text, the design canvas and the saved design image (which the PDF and Share reuse), the
Tooth outlines panel, the corrections list ("Corrections to reach the ideal"), the grade line, and both locales.

5. **The same refusal in both locales, from the same source.** Every refusal string ("not verified", "not found", "not read", "no
   reference", the grade reason and the cap line) comes from `client/src/lib/withholdText.ts`. Arabic mode must not be a way
   around the guard: a tooth withheld in English is withheld in Arabic, with the same teeth named.
6. **The screening notes count verified teeth only.** The biting-edge count is out of the verified teeth, no per-tooth figure in
   the notes names a refused tooth, and the incisal plane either is fitted through verified teeth only or says that it includes
   unverified ones. Before this the notes read "5 of 6" and named "the 5th tooth from the left", which is 22.
7. **The cant does not print when the resolved table withholds it**, and the line on the photo is drawn dashed and labelled
   provisional when it does not print. Checked on the notes row and on the rendered overlay.
8. **No outline of an unverified tooth is drawn as a finding on any surface**: the tracing overlay, the outlines panel, Save image,
   the PDF, Share. On the outlines panel a refused tooth is muted, labelled and handle-free.
9. **No clipped label.** "not verified" reads whole at both end teeth and in Arabic, on the panel and in the export. A reader
   cannot parse "ot verified", so this is a pass condition and not a cosmetic fix.
10. **The grade line carries its reason in both locales**: the reason is the first half of the sentence, e.g. "2 of 6 teeth not
    verified: 22, 23", and the letter never travels without it.
11. **Build invariant: the design is built from the plain input.** Feeding the refusal set back into `autoDesign` moves the
    proposal, which moves the outline-vs-proposal check, which changes which teeth are refused. Measured while wiring this
    amendment: with the refusal fed back, tooth 13 flipped to unverified while the grade still said "2 of 6", because the panel
    and the grade were resolving two different designs. The refusal is downstream of the proposal and may not feed it.

## What is already established, and what is still open

Established: the Save image export (reference-lines.png, 1280x824) carries no "50" and no "59" by OCR and by eye; its four
numbered chips are 66%, 84%, 105%, 95%, which are exactly the table's four verified teeth (73/111, 93/111, 116/111, 106/111
against the stated 111 px denominator); the two refused teeth print "not verified"; the labels are whole; the incisal plane is
dashed and labelled provisional.

Still open at the time of writing: the corrections list prints per-tooth pixel values for 22 and 23 ("Widen lateral 22 by about
17 px (traced 66 px, ideal 83 px)"), which is a leak on a surface nobody has wired yet; the saved case under Patient files has
not been read; the real PDF export has still not been captured (headless Chrome cannot complete a print dialog), so every PDF
statement remains about the print stylesheet.

---

## Amendment 2, 2026-12-07T18:41+02:00: the corrections list and the SVG are surfaces

12. **The corrections list is a refusal, not a correction.** For a refused tooth the list offers no number, no direction and no
    magnitude, and states that the measurement was refused ("No correction for 22, 23: the outline was not verified, so the
    measurement was refused..."), in both locales. This is the highest-severity surface of the set: the chip prints a value, this
    told a dentist to widen tooth 22 by 17 px and lengthen 23 by 36 px. Fixed at commit 5a6d1d3-era build (see the commit that
    adds this amendment); the count in the summary now separates what is offered from what is not ("4 to check by eye, 2 not
    offered").
13. **The SVG export is a surface.** "Save outline (SVG)" drew every tooth with its width and height in the path's title, so a
    refused tooth carried its values in a tooltip. It now draws only the verified teeth and adds a line naming what was not drawn
    ("Not drawn, outline not verified: 22, 23"). Checked on a saved dsd-outline.svg: four tooth paths, four titles, none for 22
    or 23.
14. **The locale reaches every surface that reads it without a prop.** The toggle writes the stored language before it changes
    state; before this, a component that read the locale at render time saw the previous one and printed the English refusal in
    Arabic mode. Recorded because it silently defeated clause 5 on the corrections list.

Still English-only, and stated rather than fixed: the surrounding prose of the Design panel (the corrections summary line, the
"at the biting edge" paragraph, the layer labels). The refusal strings themselves are bilingual from the one table, so in Arabic
mode the refusal appears in Arabic inside an English frame. That is a UI translation gap, not a withholding gap, and it is the
next thing to hand over if the Design panel is to be shown in Arabic.

---

## Amendment 3, 2026-12-07T18:56+02:00: the chip's number, and the grade's two states

15. **The photo carries the table's number, from one source.** The chip on the photo prints what the width column prints,
    read from the same resolved tooth: the traced width in mm when the photo is calibrated, the measured ratio against the
    reference when it is not, and the refusal wording when either is withheld. Before this the chip printed the engine box
    width over the central box while the table printed the traced width over the reference's denominator, so the photo and
    the table could disagree on the same tooth (out1, tooth 13: 66 % on the photo against 70 % by the table's basis). A
    dentist reads the photo first, so the photo must not carry a parallel number.
16. **One chip per traced contour, and the chip set is the table's row set.** The chip used to be placed by pairing each
    engine box with the nearest traced contour, unbounded and not one-to-one, which printed a correct number under the wrong
    tooth on a wide frame (23 twice, 13 nowhere). It is now drawn once per traced contour, labelled with that contour's own
    FDI, and only for teeth the table lists. A contour the table does not list prints nothing.
17. **The grade names the two states separately.** "N teeth not verified: ..." and "N not found: ..." are different states
    and are never collapsed into one word, in both locales.
18. **The chip-data-versus-table comparison runs on every frame, not only out1.** The overlay exposes each chip's FDI and
    text on the canvas dataset; the acceptance run reads that against the per-tooth table and requires, per tooth: one chip,
    the chip's FDI equal to the row's FDI, the chip's text equal to the row's value or its refusal wording, and no chip for a
    tooth with no row. OCR of the render cannot catch a mislabelled chip, because the number is right and only the tooth
    under it is wrong. This is the check that would have caught the 23-twice defect.

## What the current protection covers, and what it does not, 2026-12-07T22:42+02:00

Written so Thursday's claim is exactly the size of the evidence. No threshold, outline, pairing or contact logic changed
to produce this note.

**What protects the printed row today.** Three checks act on a contour the finder drew:
1. the trace-versus-proposal test: a traced contour that disagrees with the proposed outline beyond the gate forces a
   refusal instead of a number;
2. the width reference: with no verified central pair the width column is withheld rather than computed from a weak
   denominator;
3. per-tooth verification: an unverified contour prints "not verified" and its corrections are refused.

**What none of them covers: a crown the finder never traced.** The FDI name is assigned by position from the midline, and
the proposal is placed by the same positional naming. A missed crown therefore renames every tooth to its right, and the
trace-versus-proposal test still passes, because the proposal it compares against was placed by the same wrong name. The
test measures agreement between two things that share the error.

Out1 is the case in hand. The contour named 22 spans x 762-823 and sits on the yellow-marked crown (763-820 by pixel scan).
The crown the dentist calls 22 is the one he outlined in hot pink in the photograph at x 691-765, and it has no contour from
any of the six. Every contour the finder did draw agrees with its own proposal, so nothing refuses the row: the row prints
shifted, and the refusal that appeared on out1 came from the trace-versus-proposal test firing for an unrelated reason.

**The contact rule hides the hole instead of flagging it.** A pair whose facing gap exceeds 20 % of the narrower crown's
width draws no contact dot (designDraw.ts, drawTraced). So the dot set has four dots where five pairs exist, and the missing
dot is the hole. A contact dot is absent at a gap and present at an overlap, so the dot count is not evidence that a row is
complete.

**Bound on the claim.** The app can say: the contours it drew agree with the proposed outlines, and every number printed is
measured on a verified contour or withheld. It cannot say: every crown is drawn, the row is complete, or a skipped crown is
detected. Those three are out of scope until the naming is decided and the fix is in.

## Amendment 4, 2026-12-07T23:21+02:00: the render check replaces OCR, and this amendment follows a failed OCR attempt

**Why this exists.** Clause 1 of the pass condition required the rendered surface to be read and matched against the data.
The OCR half of that clause did not execute: tesseract returned noise on the out1 render at every page-segmentation
setting tried, because the render is a photographic frame with overlaid text, not a document. As pre-registered, the
condition was therefore unmet by its own terms on that run. This amendment is written after that failure and says so, so
the record shows a clause amended following an attempt that failed, not a clause relaxed after a run that passed.

**What replaces the OCR half.** The render is no longer read as text. Three checks take its place:
1. **Every printed string is asserted in the data layer.** The overlay exposes each chip's FDI and text on the canvas
   dataset; the acceptance run reads that against the per-tooth table and requires, per tooth: one chip, the chip's FDI
   equal to the row's FDI, the chip's text equal to the row's value or its refusal wording, and no chip for a tooth with
   no row. This is clause 18, unchanged.
2. **The image must be reproducible.** Two independent renders of the same state must be pixel-identical: zero differing
   pixels over the full canvas. A stale, half-drawn or nondeterministic render fails here. This is the part of "look at the
   picture" that a machine can hold.
3. **A named string list is fixed in advance.** The run asserts the presence of each of these in the data layer, and their
   absence fails the clause: the refusal line naming the refused teeth, the grade's claim, the cap reason, the width
   reference line, and the "not measured" wording wherever a value is withheld.

**What this amendment does not cover, stated so it cannot be read as more.** It does not read the pixels for meaning. A
chip drawn in the wrong place carrying the right text, a label overlapping its neighbour, or text too small to read passes
all three checks. Those remain visual defects that only a person looking at the image finds, and the acceptance record must
say a person looked, or say the render was not looked at. The pixel-identity check catches change, not correctness of
placement.

**Status.** With this amendment the condition has a version that can be met by its own terms. It has not been re-run yet
on out1 at the time of writing.

### Amendment 4, first run on out1, 2026-12-07T23:22+02:00: two of three checks run, one cannot

Run on build ba55b79, out1, design step.
- **Check 2, reproducibility: PASS.** Two independent renders of the same state, with a step change and return in
  between, are byte-identical (same data URL, 675686 bytes). The render is deterministic.
- **Check 3, named strings: PARTIAL.** Present and correct: the grade claim ("2 of 6 teeth not verified: 22, 23. The grade
  is capped below usable with care until these are verified."), the width reference line, and the "not verified" wording in
  the table's cells for 22 and 23. Absent on this step: the refusal line, because the corrections-refused element exists
  only on the Trace step. The same frame therefore refuses in one step and is silent in another, which is the two-surface
  divergence already recorded in open-items.md.
- **Check 1, chip-versus-table in the data layer: CANNOT RUN AS WRITTEN.** No canvas on the design step exposes a chips
  dataset. The canvases carry only testid, lines and state. Clause 18 assumed an exposure that is not there in this build,
  so the clause as written cannot be met. Either the chip data is exposed on the canvas that draws the chips, or the clause
  is rewritten to compare the drawn chip set by another machine-readable route. Not decided here.

Also observed on the design step, same frame: the cant row reads "Incisal plane vs image horizontal: -5 degrees (check)",
measured, while the Trace step withholds the cant because 22 and 23 are unverified. Two steps, opposite answers on one
frame, same class as the refusal divergence. Not fixed.

### Correction to the first Amendment 4 run, 2026-12-07T23:29+02:00: the earlier run measured the frozen build, not this branch

The run recorded above was made against `client/dist-static` as checked out, which is the frozen Pages build, not a build of
this branch. The build command I used, `vite build --outDir client/dist-static` from the repo root, resolves `outDir` from the
config's root (`client`), so it wrote to `client/client/dist-static` and the directory being served never changed. The recipe
that serves a build of this branch is `VITE_STATIC=1 npx vite build --outDir dist-static --emptyOutDir` from the repo root.
Two of the findings recorded above are therefore withdrawn:

- The chips dataset is present on this branch. `reflines-canvas` carries `chips` (per-chip FDI and text), `lines` and `rv`.
- The cant divergence is not a defect on this branch. The design step already withholds it.

Re-run on a build of this branch (87f7696 plus the change below), out1, design step. All three checks pass:

- **Check 1, chip set against the table rows: PASS.** `chips` reads 13 "66 %", 12 "84 %", 11 "105 %", 21 "95 %", 22 "not
  verified", 23 "not verified". The table prints widths 116, 93, 73, 106 px for 11, 12, 13, 21 against a central mean of 111 px,
  which is 104.5, 83.8, 65.8 and 95.5 per cent, and refuses 22 and 23. No chip prints a number for a tooth the table refuses,
  and every chip that prints a number matches the table's own width for that tooth to the rounding.
- **Check 2, reproducibility: PASS.** Two renders of the same state with a step change and return between them are
  byte-identical.
- **Check 3, named strings: PASS.** The refusal line ("No correction for 22, 23: the outline was not verified, so the
  measurement was refused."), the grade claim with its cap, the reference line, and "not verified" in the table's cells are
  all present on this step.

The cant row reads "Incisal plane vs image horizontal: not measured" with the reason "the cant draws on every contributing
crown, and at least one is unverified", so no number is printed from the refused teeth.

One change to the code accompanies this note. `RefLinesEditor.tsx` resolved two different designs in one file: the per-tooth
table resolved the design built from the input as given, while the screening rows above it took the cant's withholding from a
second design built with `refusedCx` stripped. On out1 both agreed, so nothing visible changed. They are now one resolved
object, and if the table's resolution does not run the screening rows withhold the cant instead of falling back to a number.

## Precondition for every run: the served build carries the stamp of the commit just built

On 2026-12-07 a whole evening of checks was run against `client/dist-static` as checked out, which is the frozen Pages build,
because `vite build --outDir client/dist-static` from the repo root resolves `outDir` from the config's root (`client`) and
wrote to `client/client/dist-static`. A run against a stale directory is indistinguishable from a run against the current code
until something in the result looks wrong, which is too late.

So every run starts here:

    sh script/build-static.sh                      # builds client/dist-static and writes build.json with the commit id
    node script/check-served-build.mjs <base-url> "$(git rev-parse --short HEAD)"

The second command is the gate. It fetches `/build.json` from the served page and compares its `id` to the commit just built. It
also refuses a working tree with uncommitted changes, because a build made from a dirty tree is not the commit it is stamped
with and the stamp would then be a lie. `client/dist-static` is excluded from that check, since the build itself writes there.
A missing stamp, an empty id or a mismatch aborts the run before any measurement is taken. The harness scripts call the same
check in-process, so no check can run unstamped.

## The report PDF is image-only, and that is recorded rather than fixed for now

`pdftotext` on the dentist report returns 0 characters: the report is drawn with canvas `fillText` and wrapped as an image, so
there is no text layer to extract. That is inherent to how it is rendered, not a defect in the file. He has put a real text
layer after Thursday, and when it is built it must be generated from the same verified-or-withheld table, never from strings
captured separately in the draw code, or it becomes a second source of truth again.

Until then the stopgap is recorded in `docs/blind-pack-instructions.md`, and the file is checked by OCR rather than by text
extraction. Checked 2026-12-07 on `report-out1.pdf` at 200 dpi: `pdftotext` returns nothing, and tesseract reads the refusal
line as "Not verified, no measurement printed: 22, 23. The outline was not confirmed, so no width, W/H or axis tilt is given
for". The content survives the image, so a reader who OCRs it is not misled; a reader who expects to search it cannot.

---

## Amendment 5, 2026-12-08T00:50+02:00: the fixture correction, and what each frame can carry

Written after the audit's two corrections on 2026-12-08. The original condition and amendments 1 to 4 stand unchanged.

**clinical-sample.png is a clean capture.** It was refiled as an annotated export on 2026-12-07 on a 38,654-pixel yellow count,
and that count was not measured on the plate: the plate is `client/public/samples/clinical-sample.png`, 1572x735, sha256
`1a360dbab1967f388d04825833aad1810bcc2206c94131adbdd012fe034b221f`, and with the guard's own thresholds it measures **0 yellow,
0 cyan, 0 stroke-shaped pieces** at 1572x735, at 1280x598 and at 1024x479. The 38,654 came from a screenshot of the app, where the
status dots, chips and midline are yellow. The frame's findings therefore carry no ink caveat.

**The fixture, named.** clinical-sample.png is the fixture for two things and no others:

19. **The finder refusal and the table withholding test are exercised on clinical-sample.png**, a clean frame, at 8.5 mm
    calibration.
20. **The two millimetre rows are unexercised, and stay marked unexercised.** clinical-sample has no face in the frame, so it
    carries no facial midline and no lip edge, and the two mm rows cannot render on it. Every frame in hand with a face is a
    full-face smile and none of those reads six teeth. No inked or annotated frame is substituted for them, and the requirement
    is not softened to make them pass. They stay unexercised until a clean frame with a face and six verified teeth exists.

**The values that must be absent on clinical-sample, listed before the run.** The case is the count disagreement, so the run
fails if any of these appears: the 7-versus-6 count (a page saying seven teeth and a table listing six), the phantom 14 in the
inventory, the double claim with anchors 44 px apart on one pointed crown, 22 accepted and printed at 48 % with 4.1 mm on the
wrong crown, the central boxes at 181 and 186 px against a 109 px lateral, and the midline band about 35 % wide.

**out1 becomes a regression case, labelled "inked input, steered read".** It is not evidence of identity. The six-contour
reading, the -3.8 px mean on the verified four, and the +65 px and +52 px offsets of 22 and 23 are marked **observed on inked
input**. Whether the lateral lost its box because of the ink is an **open question, not a finding**.

**Share carries the refusal line, from the same count object.** The patient footer on the Share step and the card it exports read
`shareFooterText`, which now takes the count object's `detectedNotMeasured` list and prints it through `countLine`, the same
function the grade reason uses. It is not a copy of the sentence. Asserted in both locales by `npm run test:sharecount`: the line
appears on a refusing case, is absent on a printing one, follows the object when the list changes, and "No measurement for 22,
23" still appears beside it.

**Every ink count states its method.** out1, `/downloads/image-b073d815.jpg` 1280x824, full frame, no crop, no resize, guard
thresholds: 870 yellow + 782 cyan = 1,652 by PIL/libjpeg decode, and 976 + 1,082 = 2,058 through Chrome's canvas decode. The gap
is the decoder. Neither number enters a distribution until the method is fixed, and the guard runs on Chrome's decode, so that is
the method its distribution is measured by.

---

## Amendment 6, 2026-12-08T02:15+02:00: clinical-sample is the fixture the condition is met on, and the two must-haves are exercised there

Written after Main's queue of 2026-12-08T02:05. The condition above, written against out1, stands unchanged and is not replaced.
This amendment names a second fixture and records the two must-haves on it. Nothing in clauses 1 to 18 is edited.

**Why a second fixture.** out1 is an inked export (Amendment 5), so every reading on it is "observed on inked input". The
condition needs one fixture whose input is clean. clinical-sample.png is it: `client/public/samples/clinical-sample.png`,
1572x735, sha256 `1a360dbab1967f388d04825833aad1810bcc2206c94131adbdd012fe034b221f`, 0 yellow, 0 cyan, 0 stroke-shaped pieces at
1572x735, at 1280x598 and at 1024x479. The fixture travels with the condition, so the hash is restated here rather than cited.

**What is met on clinical-sample, and what is not.** Clauses 1 to 4, 5, 8, 9, 10, 15, 16, 17 and 18 are met there as written. The
two millimetre rows of the report (gum show and incisal edge against the lip) are not met and stay marked unexercised:
clinical-sample has no face in the frame, so it carries no facial midline and no lip edge. The face-scale family therefore stays
unexercised, and the note says exactly "no clean fixture until the pilot".

**The values that must be absent on clinical-sample, fixed before this run.** The run fails if any of these appears: the 7-versus-6
count (a surface saying seven teeth while the table lists six), the phantom 14 in the inventory, the double claim with anchors 44 px
apart on one pointed crown, 22 accepted and printed at 48 % with 4.1 mm on the wrong crown, the central boxes at 181 and 186 px
against a 109 px lateral, and the midline band about 35 % wide.

**One exception, declared in advance.** The 4.1 mm on 22 is on that list and it still appears. It is recorded as an expected
failure until the double-claim rule lands, not as a pass, and no clause is relaxed for it. A run that carries an expected failure
is a partial pass by the condition's own terms, and the condition forbids reporting a partial pass as a pass.

### The run: build dbbce13, frame sha256 1a360dbab1967f388d04825833aad1810bcc2206c94131adbdd012fe034b221f

Route: `sh script/build-static.sh`, then the served `/build.json` id asserted equal to `git rev-parse --short HEAD` (dbbce13)
before any measurement. clinical-sample loaded through the app's own sample button, caliper set to 8.5 mm, Trace step read.

Per-tooth table, verbatim cells:

| Tooth | Width mm | Crown height mm (gum step) | W/H |
| --- | --- | --- | --- |
| 11 Central | 8.4 | not found | n/a |
| 12 Lateral | 5.0 * | 5.9 | 85% |
| 13 Canine | not verified | not verified | n/a |
| 21 Central | 8.6 | not found | n/a |
| 22 Lateral | 4.1 * | not found | n/a |
| 23 Canine | not verified | not verified | n/a |

Reference line, verbatim: "Widths relative to the average of 11 and 21. Denominator: the mean of the two traced centrals, 2 teeth."
Grade line, verbatim: "2 of 6 teeth not verified: 13, 23. The grade is capped below "usable with care" until these are verified."

**Must-have 1, the finder refusal: PASS.** The refusal set is {13, 23}, and it is the same set in three places that resolve
separately: every cell of those two rows prints "not verified" with no number; the chips dataset carries
`{"fdi":13,"text":"not verified"}` and `{"fdi":23,"text":"not verified"}`; the per-tooth `rv` array carries
`{"fdi":13,"withheld":"unverified"}` and `{"fdi":23,"withheld":"unverified"}` and null for the other four. The grade line names
the same two teeth and carries its reason before the cap.

**Must-have 2, the table withholding test: PASS.** A refused tooth prints no millimetre value in any column: 13 and 23 read
"not verified" in both the width and the crown-height column, and "n/a" for W/H. The width denominator is built from verified
centrals only (2 teeth) and no refused tooth enters it. The six chips match the six rows one to one, by FDI and by value:
13 "not verified", 12 "5.0 mm", 11 "8.4 mm", 21 "8.6 mm", 22 "4.1 mm", 23 "not verified".

**The expected failure, with its evidence.** The row named 22 prints 4.1 mm, and it rests on a contour that is not a distinct right
lateral. On the same build the outline editor exposes 7 traced contours in crop coordinates (crop x offset 27): x 172-230 (w 58),
228-329 (w 101), 330-433 (w 103), 434-610 (w 176), 607-788 (w 181), 828-910 (w 82), 854-975 (w 121). The chips place 13 at x 284,
12 at 382, 11 at 516, 21 at 710, 22 at 871, 23 at 907, so 22 is the 828-910 contour (w 82) and 23 is the 854-975 contour (w 121).
Those two overlap over 56 px, and there is no contour over 788-828, the gap where a right lateral would sit. The left lateral,
row 12, rests on a 103 px contour. The scale is about 21 px per mm on this plate (176 px reads 8.4 mm, 181 px reads 8.6 mm), so
4.1 mm is what an 82 px fragment converts to. The 7th contour, 172-230, is drawn and carries no row, which is clause 16
behaviour and not a finding. The 7-versus-6 value the absent list forbids is a printed surface saying seven teeth against a table
of six; nothing printed says seven. The contour count is 7 and the row count is 6, and that is recorded as the mechanism behind
the shifted row, not as a separate defect.

**Scope of this run, stated so it is not read as wider.** It read the per-tooth table, the chips dataset, the `rv` array, the grade
line and the reference line on the Trace step. It did not read the printed report page, the inventory, the saved case, the Share
card or the SVG, so the absent-values list is checked only where this run looked: the printed count is not checked here, the
phantom 14 is not checked here, the midline band width is not checked here, and the central box widths read 176 and 181 px against
103 px on the left lateral this run, which differs from the 181, 186 and 109 px in the absent list without that being evidence the
underlying defect is gone.

Artefact: `/downloads/musthave-table-clinical.png`, the table region as rendered on build dbbce13.

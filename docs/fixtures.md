# The permanent fixture cases

Two frames carry permanent cases in the test set. Everything else is either a later frame with a stated bias, or not a frame at
all. Each case names the behaviour it pins, so a change that breaks it fails rather than being noticed by eye months later.

## out1: refuses 22 and 23

**out1 is the identity fixture only.** It has no whole face in the frame, so it produces no millimetre value at all, withheld or
otherwise, and it cannot exercise the millimetre rules: on this frame the facial rows read "n/a, no whole face in the frame"
and the two rows that print millimetres never render. Nobody may later read out1 as having passed an mm check. The mm sweep runs
on a face frame, and the one that shows the leak is `20261207_134811` (2544x3392).

`image-b073d815.jpg`, 1280x824. The case pins the refusal: 22 and 23 must come back "not verified" in the per-tooth table, on
the photo chips, and in the grade cap, on a clean profile and with any stored design fit. It is recorded as **refused
correctly, placement still wrong**, and not as an identification pass: the contour named 22 sits on the canine (its anchor 797
is the canine's centre to the pixel, 65 px or 0.59 of a central width right of the lateral it is named for) and 23 sits about
52 px past that crown over the retromolar gap. Both are refused, so no wrong name reaches the page, but they are refused
because of where they are, not because the tooth cannot be measured. Overlap matching catches a misplaced contour; it cannot
place one.

**out1 is a regression case, labelled "inked input, steered read", and it is not evidence of identity.** It carries eight drawn
outlines in the full palette, so every placement result off it is marked **observed on inked input**: the six-contour reading,
the -3.8 px mean on the verified four, 22 at +65 px and 23 at +52 px. Whether the lateral lost its box because of the ink is an
**open question, not a finding**. The ink measurement itself, stated with its method: `/downloads/image-b073d815.jpg`,
1280x824, full frame, no crop, no resize, guard thresholds, PIL/libjpeg decode 870 yellow + 782 cyan = 1,652; the same frame
through Chrome's canvas decode 976 + 1,082 = 2,058. The two differ by decoder, not by colour definition, and both are stated
wherever the number is used.

## clinical-sample.png: the count disagreement, and it is a CLEAN frame

**clinical-sample.png is a clean capture and it is the count-disagreement fixture.** It was refiled as an annotated export on
2026-12-07 on the strength of a 38,654-pixel yellow count, and that number did not come from this file. Measured on the plate
itself, `client/public/samples/clinical-sample.png` 1572x735, sha256
`1a360dbab1967f388d04825833aad1810bcc2206c94131adbdd012fe034b221f`, with the guard's own thresholds (alpha >= 200, max >= 180,
max-min >= 110, yellow r>180 g>180 b<110, cyan g>170 b>170 r<120): **0 yellow, 0 cyan, 0 stroke-shaped pieces**, at native
1572x735, at 1280x598 and at 1024x479. It carries no drawn outlines. The 38,654 came from a screenshot of the app, where the
status dots, chips and midline are yellow, and it is struck from the guard's distribution.

The findings on this frame are therefore **not** ink-caveated, and they stand as first recorded:

- the count disagreement: the resolver and the grade line counted 7 teeth while the per-tooth table listed 6. This is the case
  `client/src/lib/toothCount.ts` exists for;
- the double claim: two contours on one pointed crown with anchors 44 px apart, where 22 was accepted and printed 48 %;
- the phantom 14 in the inventory;
- the central boxes at 181 and 186 px against a 109 px lateral;
- the midline band about 35 % wide.

**What clinical-sample can carry, and what it cannot.** There is no face in the frame, so it carries the finder refusal and the
table withholding test at 8.5 mm, and it cannot carry the two millimetre rows: no facial midline and no lip edge to measure them
against. Every frame in hand with a face is a full-face smile and none of those reads six teeth, so the two mm rows have no clean
fixture at all until one exists. They are marked unexercised, and no inked or annotated frame is substituted for them.

**Which file each clinical-sample run actually read** (his hash check, 2026-12-08). The plate is the file the app serves as the
sample (`studio.tsx:2346` fetches `samples/clinical-sample.png`), so any run that used the in-app sample button read the plate.

| run | build | file the run read | against the plate's sha256 | verdict |
| --- | --- | --- | --- | --- |
| mm row sweep (`/tmp/lab/mm3.mjs`) | 202c0a3 | `/home/sandbox/lum/client/public/samples/clinical-sample.png`, uploaded from the repo | equal | clean |
| slots row drive (`/tmp/lab/slots.mjs`) | build of that commit | same repo path | equal | clean |
| the guard control that read 38,654 | not recorded | not the plate: a screenshot of the app | not equal | struck, inked |
| the older 7-versus-6, 44 px double claim, 181 px centrals, 35 % band drives | before the harness logged its input path | **not recorded** | unknown | input file not recorded; the plate is clean, so these are not ink-caveated, and no run in the record shows a screenshot behind them |

The lesson is recorded as a rule below rather than as an apology: a pixel measure that does not name its file and its dimensions
cannot be reconciled, and one such number already cost a clean fixture its status.

## Every pixel measure names its file and its dimensions

From 2026-12-08, every count, share or offset printed in these docs carries the file it measured, the file's dimensions, and the
decoder and thresholds if it is a colour measure. A screenshot of the app is a different file from the plate it shows, and the
app's own chrome is coloured: status dots, chips and the midline are yellow, which is exactly the colour the annotated-input guard
counts. A number without its file cannot be told apart from one taken off a screenshot, so it is not evidence.

## The glove photo: the permanent negative control for any future ink detector

`/downloads/cand-cyan-3c33ab62.png`, 3880x3132: a clean retracted intraoral view with gloved hands in frame. It reads **0.273 %
cyan** against the 0.2 % cut-off of the first annotated-input measure, so that measure flags a clean clinical photograph as an
export. The cyan is blue nitrile gloves. Measured by the audit; the file is not in this workspace, so this record carries the
audit's numbers and I have not re-measured it.

It is a permanent negative control for any future detector, and it is one photograph: it shows the measure can fail, not how
often. Together with the inked frame that reads 0.159 %, under the same cut-off, it is why no cut-off exists on that measure that
sits below a clean frame and above an inked one.

## Which frames are clean, corrected 2026-12-08: 161929 is annotated

`20261207_161929-41448861.jpg` (2544x3392) was carried as a face frame that mounts eleven rows with nothing refused, and it was
one of the frames offered for a design example. It is **not a clean frame**: the photograph itself carries six coloured outlines
drawn on the teeth - yellow, red, white, purple, cyan, purple. The retired colour guard counted only saturated yellow and cyan in
stroke shapes and never looked at red, white or purple, so the ink was invisible to it. Its clean-looking reading (six rows, no
refusals, uncapped grade) is the ink steering the finder, and every result driven on it is **observed on inked input**.

**The clean set is now three frames and one plate**: `image-f0805b96.jpg`, `image-3b8772ff.jpg` and `image-27fdc893.jpg` (all
960x1280, Telegram-resized), and `client/public/samples/clinical-sample.png` (1572x735, sha256
`1a360dbab1967f388d04825833aad1810bcc2206c94131adbdd012fe034b221f`).

## The app's own automatic placement on every frame in hand, 2026-12-08, build defb2f6

Driven through the page, nothing touched, one frame per run:

| frame | design | per-tooth table | verdict |
| --- | --- | --- | --- |
| clinical-sample.png (clean) | yes | 6 rows; 13 and 23 not verified; centrals 181 and 186 px against a plate whose centrals measure about 120 | capped: "2 of 6 teeth not verified: 13, 23" |
| image-f0805b96.jpg (clean) | yes | 5 rows; 21, 22, 23 not verified; no width reference | capped: "Detected, not measured: 13; 3 of 5 teeth not verified: 21, 22, 23" |
| image-27fdc893.jpg (clean) | yes | 5 rows; 11, 12, 21 not verified | capped: "Detected, not measured: 23; 3 of 5 teeth not verified: 11, 12, 21" |
| image-3b8772ff.jpg (clean) | **no** | none | **the page crashes during the read**, reproducibly on two separate runs ("Target page, context or browser is closed" on the design step): not a refusal, a crash |
| 20261207_161929 (annotated) | yes | 6 rows, nothing refused, grade uncapped | the ink steering the finder; not evidence of anything |

No clean frame in hand places the crowns well. That is the finding, and it is why there is no design example built on an
automatic placement: two frames cap the grade with three of five teeth refused, one crashes, and the plate that does produce a
six-tooth design has its front teeth about 100 to 150 px left of where the crowns are.

## Frames that are not independent

`face3b` and `face2` have both been through the app, so a hand label on either is anchored on outlines we have already seen.
They stay as later frames with "had seen traced outlines: yes" in their provenance. They are not the noise bar.

## f687dfecca and out1 are one frame

f687dfecca is the app's case id: `studio.tsx:1333-1334` sets it to the first ten hex digits of sha256 over the PNG encoding of
the app's working canvas, so it can never match any file's pixel hash. Reproducing the case from out1 returns the same id, and
the app stores no upload: what the patient archive holds is a 480x169 thumbnail of the cropped working canvas. That thumbnail
correlates with out1's crop at 0.9951 (aHash distance 7 of 64) and carries the same six ink outlines on the same teeth. So
**out1 and f687dfecca are recorded as one frame**, with the caveat that the comparison is a thumbnail against the original
because no full-resolution upload exists. The fixture set is two frames, not three.

## The ink on out1, and its provenance

The hand-drawn marks on out1 are the nearest thing to independent ground truth we have on that frame, so their provenance is
recorded rather than assumed:

- **Who drew them:** the clinician (the user), by hand, on the frame.
- **On which frame:** out1, `image-b073d815.jpg`, 1280x824, the same file the cases above use.
- **When it reached us:** during the 2026-12-07 evening session, as a marked-up JPEG the user sent in the conversation.
- **In what form:** a raster photograph with coloured ink drawn over it, not vector coordinates. The colours are his own
  convention: hot-pink ink on the right side of the arch, which we initially misread as a magenta polygon drawn by the app.
- **What we had already seen when it was drawn:** the app's traced contours on that frame. The ink is therefore independent of
  our code path but not blind to our output, and it is treated as a check on placement, not as a blind label.

## The noise-bar frame: the pool is exhausted

No permissively licensed, unannotated, retracted frontal frame of an ordinary adult maxillary anterior segment at 1200 px or
more exists in the sources searched (Wikimedia Commons and its Creative Commons filters, Openverse, Zenodo, Figshare, Europe
PMC figure captions across about 120 CC BY papers, Cureus, Open-i, and the MDPI, Frontiers and PLOS full-resolution sweep). The
constraint is structural: open clinical photography shows conditions being treated, and the archives holding normal mouths are
personal collections whose anterior frames are two-tooth close-ups. **The fixture therefore becomes a frame he shoots.**

Two pipeline facts travel with that finding: MDPI serves the publisher's original figure (a 3456 px PNG was verified) while the
PMC CDN serves downscaled copies, so PMC must not be used to judge resolution; and it is the roughly 100 px-per-central floor
that kills the small-figure pool, not the licence.

## 20261207_134811 is an annotated export, not a clean capture

The file in hand (`20261207_134811-14764469.jpg`, 2544x3392) carries the contour overlay burned into its pixels: thousands of
saturated yellow and cyan pixels confined to the tooth region, bounding box roughly 828,1736 to 1678,1990. The millimetre
finding on it was therefore produced from an annotated export, and the overlay is an input the finder saw. The clean original of
the same shot is not in my files; it is asked for. Any repeat of that run wants the clean capture, and the fixture note must not
present the annotated file as the capture.

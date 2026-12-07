# Blind pack: instruction sheet

You are marking one thing per contact: the incisal embrasure apex - the lowest point of the V-shaped gap in the edge profile
between two adjacent crowns. Landmark v1, 7 Dec 2026.

- Fixed zoom. Put one point per contact, on the edge line.
- V rounded or flat-bottomed: the horizontal midpoint of the flat.
- Teeth overlapping or the V closed: where the two edge lines meet, and tick "closed" for that contact.
- Cannot see the edge (lip, blur, worn edge with no dip): tick "not visible". Do not guess. This is a real answer, not a failure.
- Do not trace or copy any crown outline you can see in the image. The outlines in the file are not part of this task, and the
  point you place is judged against the edge in the photograph, not against them.

What is hidden from you: your earlier pass on these frames and every score so far. What is not hidden: the app's coloured
outlines, because they are in the pixels of these files. Blind in time, not in content, for this batch.

Before marking starts, the scoring rule is already fixed (pixels and per cent of pitch, per contact, median and worst per frame,
closed V's separate, not-visible excluded and counted). It will not change to fit the result.

## Frames in this pack

- out1 (image-b073d815.jpg, 1280x824): scorable. It exports coordinates, so the mark can be scored against the pipeline's own.
- face3b (image-c6c06891.jpg, 1280x636): PICTURE-ONLY, NOT SCORABLE. Mark it if you want to, but the app's photo check rejects
  this frame ("mouth is too small in frame - move closer") and the tooth finder returns nothing, so there is no design, no
  coordinates and nothing to score it against. Its mark cannot enter any error number.

The dev set that can be scored against exported coordinates is out1 plus whatever the shoot adds.

## The generated pack (7 Dec 2026)

The pack is generated, not hand-assembled: `node script/build-blind-pack.mjs --out <dir> --commit <hash> --frame id:photo:pipelineDoc:scorable ...`
writes the marking page per frame, this sheet, the Thursday steps and the pipeline coordinates into one folder outside the
repository. The marking page writes a `lumina.contacts/1` document directly, so a mark is never typed in by hand. The sheet in
the pack carries the landmark definition; this file stays as the source text for it.

## The report PDF is image-only

The dentist report in the pack carries no text layer: it is rendered as an image, so it cannot be searched or copied, and a
text extraction returns nothing. Read it as an image, or OCR it; OCR at 200 dpi reads the refusal lines correctly (checked
2026-12-07 on the out1 report). A real text layer is planned after Thursday and will be generated from the same
verified-or-withheld table the report draws from, not from strings captured separately.

## Open items, with the blocker named for each

Nothing here is closed by omission. Each line names what would close it.

| Item | State | What closes it |
| --- | --- | --- |
| The design fit is stored from the app's own button | Normal-session path by code, not driven end to end | A run that clicks Design tab, Proposed, "Fitted to each tooth" and reads the key back |
| Placement cause on out1 (slot-based naming) | Likely, not proven. The per-tooth offsets rule out a single shift and a single scale, which is not the same as explaining the frame | Someone showing why the lateral got no box of its own. Nothing is tuned to the guess meanwhile |
| Calibrate mm control | **Driven, and the row is fixed at the mechanism.** The row now withholds and names the tooth when a central is refused, proven by an injected refusal set in `npm run test:refusal` with the finder out of the loop. The 1.8 mm observation is retired (below) | A driven millimetre run on a frame with a whole face and a verified central pair, which no frame in hand provides yet; the protocol frames are where that lands |
| Annotated-input guard | **Code plus unit tests; not driven, and it cannot fire on any frame in hand.** Measured at the app's own measurement point (`studio.tsx:1435` measures on a canvas capped to 1280 on the long side, Chrome decode, guard thresholds, stroke rule 4-neighbour 40-8000 px): out1 2,058 ink in 2 stroke-shaped pieces; 134811 1,904 in 2; clinical-sample plate 0 in 0; image-f0805b96 / 3b8772ff / 27fdc893 0 in 0; the photograph 20261207_161929 2,702 in 2. Native, no cap, same decoder: 134811 13,598 in 4, out1 2,058 in 2, 161929 19,064 in 0. The stroke half reads 2 or 4 and never 25, so `flagged` is false everywhere, including on the annotated export it was written for; and the count alone cannot separate, because the clean photograph 161929 reads higher than both inked frames. The 1,500 px / 25 strokes cut-off is struck as a working rule. Method note: out1 is 1,652 by PIL/libjpeg decode (870 + 782) and 2,058 through Chrome's canvas decode, same frame and thresholds; the guard runs on Chrome's decode, so its distribution must be measured there | v3 per his plan (dentition region, measure before the resize and log both, overlay palette with JPEG tolerance, thin closed constant-width strokes, cut-off from the separation across several inked and clean frames), the shape test carrying the discrimination rather than the count, and the drive that reads the flag at the step that renders the notice |
| Saved-data export: reachable at the last step under More | Reachable, and the control driven by the audit (`save-reading-data`, under More on the last studio step). The replay itself is not driven by me: no save, reload and refusal-set comparison has been run | The replay run: save with 22 and 23 refused, reload under a changed build, the loaded file asserted by its build stamp before anything is read out of it, refusal set identical |
| Count gate refuses a detected tooth with no traced row | **Open question, my own change, blocking.** At 1e00e70 a frame whose design lists a detected front tooth with no traced row is refused outright ("one tooth has no outline (13)"), which happens on `20261207_134811` and on the clean frame `image-f0805b96`. Detected-but-untraced is a normal finder state, so the gate may be refusing frames that used to be measurable | A ruling: is detected-but-untraced a disagreement (refuse, as now) or is the count the teeth the case can measure, with the untraced detected ones listed beside it as detected and not measured? Nothing is changed either way until that is settled |
| Count gate, driven evidence | **Driven on 134811, which is an inked export, and on clinical-sample, which is clean.** The four-surface comparison (Design, Tracing, Report, Share) was driven on 134811 and the three surfaces that print the statement print the same one. clinical-sample is the clean frame the gate exists for (7 versus 6), but the gate itself has not been driven on it yet. Unit-tested only: agree, extra, duplicate, orphan, and an untraced tooth never reaching the resolver, the denominator, the ratio, the midline or a name | Drive the gate on clinical-sample, a clean frame, across the four surfaces; and a synthetic detected-but-untraced tooth injected into a clean case and labelled synthetic. Do not reconstruct a clean frame from an export |
| A fresh frame for the noise bar | Pending, with the sourcing agent | A frame of a different case, never through the app, six anteriors, with its licence and source |
| Placement mechanism on out1 | Likely, not proven | An explanation of why the lateral got no box of its own; nothing is tuned to the guess meanwhile |

Closed, with the reason recorded rather than dropped:

- **"1.8 mm on a refused central": retired as a number.** It was an observation made off an annotated input and it did not
  reproduce on a second drive. File `20261207_134811` (annotated export, sha256 `65cd4928721b65a0`, 2544x3392, 3,434,091
  bytes). Two reads of the same bytes: mine, six teeth with four refused and the gum row tagged ok at 1.8 mm; the audit's, five
  teeth with none refused and no millimetre printed anywhere. The row fix stands on the mechanism - that row never consulted a
  refusal set, and it does now - and it does not stand on that number. Nobody may read the missing 1.8 mm as the fix.
- **Resolution floor: there is none in the app.** The only size rule is the capture-quality `resolution` signal at
  `CAPTURE_LIMITS.minEdgePx = 480` px per edge (`captureQuality.ts:71-72`), which is not a tooth-size rule. The roughly 100
  px-per-central figure exists only in the noise-bar plan, so a sub-floor frame is not refused for resolution by any rule the
  app has, and any number it prints on one is a finding about low-resolution input rather than a rule working.

- **"Is f687dfecca the same photo as out1"**: closed as **one frame**. The app stores no upload, only a 480x169 thumbnail of
  the cropped working canvas; that thumbnail correlates with out1's crop at 0.9951 (aHash 7 of 64) with the same six ink
  outlines on the same teeth, and reproducing the case from out1 returns the same id. The caveat travels with it: thumbnail
  against original, because no full-resolution upload exists.

- **"The SVG export is dead code"**: closed as a false alarm. The export is a button on the design step
  (`ProposedDesign.tsx:147`, "Save outline (SVG)") and it withholds refused teeth; the wrong surface was scanned, the report
  menu, which carries no vector export.
- **What f687dfecca is**: closed. It is the app's case id, the first ten hex of sha256 over the working canvas, so no
  photograph can match it. Whether the photo behind that case is out1 is a separate question and stays open above; only the
  comparison against the stored upload can answer it.

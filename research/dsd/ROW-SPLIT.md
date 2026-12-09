# The tooth row without a face, and the contact that is not in the pixels

Scope: the 21 annotated clinical frames, one annotator. Every number here is a diagnostic of the finder on those frames,
not inter-examiner agreement and not validation. Coordinates are the photograph's own pixels at the canvas the app
builds (long side 1280, which for every frame in this set is native).

Instruments, both on branch `dsd/row-split`:

- `client/src/lib/rowSplit.ts` — the tooth row from the enamel the frame shows (`rowPolygon`), and a seam split for a
  band the eroder cannot separate (`rowLabels`). Measurement only; nothing in the app calls it.
- `script/segment-diag.mjs` — runs the app's own region builder, `segmentTeeth`, `autoDesign` and `detectBoundaries` in
  headless Chrome, with `__lumDepthFloor` on or off, and dumps the per-tooth label map in full canvas coordinates so a
  mask can be fed back through `script/edge-support.mjs --masks`.

## What is wrong, in two sentences

Twelve of the 21 frames contain no face the mesh model can fit, so the app has no mouth opening and falls back to an
ellipse around a bright point; and on the frames that do have a polygon the enamel is one continuous band, so the
segmenter's erode-and-label step returns a single component of 10,571 to 21,544 px and the design is refused for tooth
count.

## Seven dead ends, with the number that killed each

1. **The face landmarker at other scales.** FaceLandmarker (IMAGE mode, `num_faces 1`, the same model file the app
   loads) at native, and at long side 640, 960 and 1920: 0 faces on all 12 faceless frames at every scale.
2. **The face landmarker on padded frames.** The frame padded with its own edge pixels to 1.5x, 2x and 3x each
   dimension, which changes nothing about the content and only shrinks its share of the frame: 0 faces on all 12 at
   every padding. The short-range BlazeFace detector the app already loads does fire on the same frames, 0.15 to 0.65
   (23d3965c 0.30, f287be54 0.29, aa3fa16b 0.33, f5b24eb7 0.15, a3a4fe01 0.51, 3433615a 0.62, 96b3ff91 0.63,
   d092ae7a 0.64, d62e4737 0.65), so the detector sees something and the 478-point mesh cannot fit it.
3. **A crop pass.** Not run, because it cannot work in principle: the frames that fail are smile crops with the eyes
   outside the frame (3433615a, aa3fa16b, d092ae7a, d62e4737, f5b24eb7, a3a4fe01) or intraoral (23d3965c, 5ac0b880,
   2ee6cbe3, 96b3ff91, f287be54). Cropping removes more of the face, and the mesh needs the whole face, not the mouth.
4. **The app's own fixed enamel cut as a row finder** (`samTeeth.ts:963`, `(r-g)/(l+1) < 0.3`). Applied to the whole
   frame it calls 44 to 87 per cent of the frame enamel: pale gum and skin pass it. It is a rule about one white
   balance, and the low-redness population's own mean runs from -0.20 on one frame to +0.22 on another.
5. **An adaptive redness split as the mask** (two-means over the bright pixels' redness, cut between the two means).
   This does isolate teeth on some frames (f5b24eb7, d19d9f67) and it is kept in `rowSplit.ts` for the row polygon, but
   as the mask it is worse than the app's own: 5a6a0b05 goes from 7 teeth to 3, 7c8be190 from 12 to 11 with 2 upper.
6. **A darker contact column.** The separator that would not invent a boundary: a contact is a column darker than the
   enamel on both sides of it. Measured both ways it can be measured — over the enamel pixels of each column, and over
   the component's own vertical extent at that column — the largest local dip is 1.1 to 2.3 grey levels against the
   row's own p10-p90 contrast of 40 to 75, which is 0.01 to 0.03 of that contrast. There is no dip to cut at.
7. **The app's own crown partition.** `detectBoundaries` finds 7 to 14 candidate contacts per frame; `chooseCrownPartition`
   on those accepts 2 to 5 crowns, never six.

## The trap: six teeth that are not six teeth

Cutting the enamel band at `detectBoundaries`' candidate contacts (label = which interval the column falls in) produces
a design with the six FDI 13,12,11,21,22,23 on **19 of the 21 frames**, including every frame the segmenter refused.

It is worthless, and the overlays show why. On f5b24eb7 the cuts fall through the middle of the left central. On
e1add5a0 the detector's own mouth box lands on the eyes and the cuts run across the face. The count gate cannot tell
the difference between six crowns and six slabs of one band, so a design exists and looks like an answer.

**Nothing that produces that output is kept.** The variant that made it is ten lines (enamel mask from
`enamelSplit`, label = interval index at the pixel's column, feed as `instanceLabels`), and it is deliberately not in
`segment-diag.mjs`, so no run of the committed instruments can print a six that was not found. The evidence is the two
overlays, `trap_cuts_f5b24eb7.png` and the frame itself.

## The caveat that changes the earlier numbers

On these annotated frames the traced contour is bounded by the annotator's own ink: the black lines are dark and stop
the enamel mask, the cyan and blue lines are bright and pass it. So the edge support measured on these frames, 12 and
13 at medians 0.65 and 0.76 within 3 px, is partly support from the annotation's own edges. It is an **upper bound** on
what the finder would score on clean pixels, not a measurement of the detector against the teeth.

## What stands

Depth floor on or off, the per-tooth label maps are byte-identical on all nine polygon frames, so the depth work cannot
move edge support through the segmentation path on any of them. The only place the floor moves anything is
`detectBoundaries`' boxes: 12 at 0.10 to 0.12, 13 at 0.05 to 0.06, paired per-tooth deltas 0.00 to 0.01 (box-mask run).

Edge support on the four frames that produce a design, within 3 px / median px:

| frame | 12 | 13 | teeth found | design |
| --- | --- | --- | --- | --- |
| 5a6a0b05 | 0.50 / 3.4 | 0.70 / 1.4 | 7 | 13-24 |
| 7c8be190 | 0.79 / 1.0 | 0.82 / 1.4 | 12 | 13-14 |
| 9287a1df | 0.88 / 1.0 | 0.83 / 1.0 | 10 | exactly the six |
| fae9e336 | 0.46 / 3.8 | 0.68 / 1.0 | 6 | exactly the six |

## What would move it

The unannotated originals of these frames: the ink is what blocks both the separation (dead end 6) and an honest
edge-support read (the caveat). Second best is the app's own SAM path, one mask per tooth, which separates touching
crowns without needing a colour gap; it needs the onnx models, and no download happens without an explicit yes.

## Rerun

```
node script/segment-diag.mjs --jobs jobs.json --out out.json --labels-out lab --dump-dir dump --depth-floor on
node script/edge-support.mjs --photo P --max-width 1280 --polygon poly.json --masks lab/NAME.json --json out.json
```

`jobs.json` entries: `{name, photo, region: "poly"|"row"|"seeded", polygon: [[x,y],...]|null, labels: "seam"|undefined,
mode: "detect"}`. `region: "row"` takes the row from the enamel; `labels: "seam"` hands the engine `rowLabels`
instances; `mode: "detect"` reports what `detectBoundaries` and `chooseCrownPartition` make of the frame and draws
their boxes and contacts.

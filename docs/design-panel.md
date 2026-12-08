# The design panel

The renderer that turns per-tooth contours plus a clinical photograph into the drawing a dentist reads. One module,
`client/src/lib/panelRender.ts`, and one headless harness, `script/render-panel.mjs`.

The standard is the two reference plates (`image-a1d5f3d9.jpg`, `image-d4acdf68.jpg`, kept out of git like every
reference). This panel is the line work only: the measurement plates' numbers, rulers and offsets are deferred and are
deliberately absent.

## What it draws, in draw order

1. **The photograph**, dimmed and desaturated, so white line work reads over enamel without competing with it.
2. **The crown's surface anatomy**, inside each outline: the two labial lobes with their apex in the cervical third, the
   inner lobe edges, the incisal mamelons as a band with strokes across it, and the mesial marginal ridge. A lateral
   carries its single long labial line with the short fork; a canine carries the labial ridge to its cusp. Every piece is
   placed in the tooth's own frame (its long axis and its width at each height) and clipped to its outline.
3. **One smooth closed outline per crown**, at one constant weight. The contour arrives as a polyline through sampled
   points; it is resampled by arc length, smoothed with a Gaussian whose sigma is in pixels of the frame, and stroked as
   one closed cubic. Nothing is drawn from the raw sampled points.
4. **Each tooth's long axis**, inside the crown, dashed. The axis is the line through the crown's own width midpoints
   height by height, not a principal component: an anterior crown is wider than it is tall, so the major axis of the
   shape is horizontal and a PCA "long axis" would be drawn across the tooth.
5. **A vertical contact line** in each interproximal, between the two outlines.
6. **One smooth incisal arc** through the crowns' actual incisal edges, in its own colour.
7. **The midline**, one vertical line at the contact between the two centrals.

No numbers. No millimetres, no rulers, no percentages, no offsets.

## Rendering one

```
node script/render-panel.mjs \
  --photo /downloads/clinical-sample-source-082d25af.png \
  --contours /downloads/contours-handset-f6706aaf.json --frame clinical-sample \
  --out /downloads/panel.png
```

No bundler and no npm install on that path: Node strips the module's type annotations, the photo goes in as a data URL,
and headless Chrome draws the canvas and screenshots it at exactly the panel's pixel size. The output is the same code
the app runs.

`--contours` takes either a plain `{teeth:[{fdi, points:[[x,y],...]}]}` fixture or the tracer's handset dump
(`{frames:[{frame, sourceWidth, sourceHeight, teeth:[...]}]}`). Contours in the dump are already in source pixels, so
nothing is rescaled: the renderer draws in the frame's own coordinate system, and the panel's width follows the frame
unless `--width` says otherwise. Frames differ in aspect and orientation (the landscape clinical frame and the portrait
portrait frames), so no canvas shape is assumed anywhere.

A tooth with no contour is listed by the dump with a reason and is skipped, never invented.

## What the renderer does not do

It does not decide whether a contour is right, and it does not move one. A contour on the gum is drawn on the gum, at
the same weight as any other, and the panel makes no claim about it: that verdict belongs to the detection side, which
states it per tooth. The drawing's shape is therefore exactly as good as the contour it is given, and the report for each
increment says which crowns are limited by their contour rather than by the drawing.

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

## What the panel refuses to invent

The panel is a drawing over a measurement, and it says which is which:

- **A proposed form, not a trace.** Each crown is a parametric form of that tooth's type (central, lateral, canine) placed
  on the measured crown: the contour supplies position, width and height, the tooth type supplies the shape. The raw trace
  is not drawn where a form exists, because a traced box is not a tooth.
- **A refused crown is drawn as its own trace, dashed and lighter**, and takes no part in the incisal arc, the contact
  lines, the midline or the surface anatomy. A refused placement is not a design.
- **An end of a crown the frame does not show is drawn broken.** Where the lip covers the cervical margin, or the crown
  runs off the edge of the picture, that end of the outline is dashed instead of solid. The panel never closes a cervical
  margin the photograph did not show.

Two inputs the panel cannot read off a contour, and so takes from the caller who looked at the frame:

    --refused 13,23                 crowns the detection side refused
    --cervical-truncated 12,11,21   crowns whose cervical margin the frame does not show

Both are per frame. The contours dump carries a verdict for at most the first refused tooth in its prose, so the rest of
the refused set arrives as a list.

## Height: anatomy, not the box

On these frames the tracer reports no crown height. What it traces is the part of the crown the picture shows, and the top
of that trace is the lip, not the gingival margin. So the panel takes the width as measured, takes the height from the
tooth type's own width-over-height ratio, and anchors the form on the incisal edge. Everything above the visible crown is
drawn broken, and the panel says in words that the height is anatomical rather than measured. Where too little of a crown is
in the frame for that to be anything but a tall tooth drawn into the lip, the panel refuses the form and leaves the trace.

The anatomy, the red incisal mark and the incisal arc are all positioned off the form's own ring, so they move with it and
never sit outside their crown.

## Lean: drawn at the limit, and marked

The fitted tilt is clamped, because a mask with a torn edge can tilt a fit arbitrarily. A crown whose fitted tilt reaches
the clamp is therefore not reported as resolved in lean. It is still drawn, at the clamped angle rather than upright,
and the crown carries a short navy tick across each side wall in the incisal third: this is the most lean the fit will
believe, and it is at its limit. The mark sits on the tooth, not on the panel, so a case with one leaning crown does not
refuse the other three, and it is placed where the embrasure opens so it touches neither the contacts nor the zenith dash
and the red incisal mark at the two ends. The caption says it in words.

`script/fixtures/lean-20deg.json` is a contour rotated twenty degrees about its own centroid, kept as the regression case:
the fit must clamp it, the crown must still be drawn, and the mark must fire.

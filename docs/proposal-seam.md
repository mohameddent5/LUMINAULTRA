# The proposal seam: what is proven, what is not

Proposals are imported outlines: shapes the finder put on a tooth, shown in the editor as something the dentist may
drag and take. They are never measurements. A take either replaces his line for that tooth (when he moved it) or is
recorded as accepted unchanged and stays a proposal.

## Proven, by an emitted artefact

- Parsing, refusals and naming: script/test-proposal-import.ts (`npm run test:proposals`). Unnamed where the page has no
  face-mesh midline, never named from a guessed one.
- Drawn on the page and draggable: script/mount-contour-editor.mjs (a screenshot of the real component) and
  script/verify-proposal-accept.mjs, which reads the canvas' own data-state: n never rises on a take that replaces a line,
  it rises by one on a moved shape with no line to land on, and an unchanged take leaves n and the edit count alone.
- The enamel-band flag: lipShare and bandNote in client/src/lib/proposalImport.ts, eight checks in test:proposals, and the
  sentence on the shape in the mounted frame. script/band-share.mjs reproduces the distribution over a finder dump:
  116 shapes, 16 above 15 percent (14 percent).

## Not proven, written down rather than claimed

- **The band note on a line he took.** The drawing is committed for both take branches; no harness run reaches it. The
  instrumented run showed the click handler entering and computing a point inside a proposal that had already been taken,
  so the loop skipped it: a driver bug (shape indices drift because the crop moves as outlines are added), not a defect in
  the editor. Next attempt: click the flagged shape by the index the component itself flags, and read takenNote from
  data-state; if the handler still finds no polygon, log the computed point and the crop it was computed against.

## Found while looking at the report, not built

The report cannot tell the three provenances apart today, and this is the boundary that decides the honesty of the seam:

- `setManualContours(c: Pt0[][])` (client/src/lib/designDraw.ts:285) stores bare polygons. Once a contour is in there,
  nothing records whether he drew it, moved a proposal into it, or took a proposal unchanged (the last never enters at all,
  which is correct).
- Worse, the design matches a stored contour to a tooth by nearest centroid (designDraw.ts:334-338), so a taken line can be
  attached to a different tooth than the one he took it on.

So the report needs a provenance channel beside the polygons, not derived from them: per contour, which of the three it is,
the proposal's slot name where there is one, and the band note. Until that exists the report must say it cannot tell
rather than pick one.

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

## The next block, in order

1. **The attachment, first because it can be wrong on a patient today.** The attachment is `swapManual` in
   `drawClean` (designDraw.ts:332-340): for each traced contour it takes the `manualContours` entry with the nearest
   centroid and swaps it in when that distance is under 0.5 times the traced tooth's width. Two faults, one rule:

   - **Misplacement.** Half a tooth width is wider than the gap between two neighbouring anteriors, so a line can land on
     the wrong tooth.
   - **Silent drop.** A line with no traced contour near it is never swapped and does not appear in the clean layer at all.
     A line that vanishes is worse than one that lands wrong: he has no way to know it went.

   The editor already holds the identity and loses it: `addEnd("L"/"R")` appends to `addL`/`addR`, `insertAt` computes
   `off = nL` and writes row positions, and `insSet` marks the lines he placed. Carry that identity with the contour, attach
   on identity first, use geometry only where identity is absent, and there attach nothing rather than the nearest.

   **The row is teeth, not a sequence, so nothing renumbers.** The design's row is a list of teeth that each already carry
their own FDI: `tracedContours` (designDraw.ts:165) returns `{fdi, pts, axis, wPx}` per tooth and each `d.teeth` entry
carries `t.fdi` and a name like "Central". A tooth's number comes from its anatomy, not from its place in a list. So if the
app misses 12 and he adds it, the new line is 12 and 11 and 13 keep their names; splitting an outline that spans 11 and 21
gives two lines labelled 11 and 21 and nothing else moves. A renumbering rule was written, tested and deleted for this
reason: it was a tested-looking invitation to relabel a design.

**A line's name is what it was drawn as, not where it ended up.** If he drags a line across the midline, the name stays with
the line and is never re-derived from its position, and no code may re-name a line because it moved. A line named at
creation when the page has no midline comes back unnamed with a null FDI, so it lands in the `none` case and is said on the
page rather than dropped.

**The token, and why a row index is not one.** A row index is a position, not an identity: `insertAt` changes `nL` and
   shifts every row after it, so an index stored with a line stops meaning the tooth it was drawn on the moment he inserts or
   splits. Attaching on a stale index is the same wrong-tooth bug wearing a different hat. The only identity that survives an
   insert, a split and a delete is the one the design already holds: the FDI of the traced contour the line was drawn on. So
   the editor takes the FDI of each row contour with its `contours` prop, keeps it with the line as the line moves, and hands
   it across beside `setManualContours`. Nothing recomputes it from geometry, and a line that arrives with no FDI is not
   attached and is said out loud.

   Confirmed by reading ContourEditor.tsx:82-83: only the row goes to `setManualContours`. End teeth and anything placed
   fresh go to `setManualAdds`, and `drawClean` draws those with fdi 0 without ever running them through `attachManual`, so
   the wrong-tooth exposure is the row contours alone.

   Stage 1 is done when the page shows both outcomes out loud: attached to the right tooth, or not attached and said so.
   Regression test: run existing designs through the old and the new attachment and name every line whose tooth moved or
   which stopped being placed. That list is shown before stage 2 starts.
2. **The provenance record beside the polygons**, one per contour, carrying the slot name and the band note.
   `setManualContours` keeps its signature; nothing infers provenance from geometry.
   **Stage 3, noted while it is fresh.** An added line reaches the design through `manualAdds` with fdi 0 and no tooth
   identity, and a taken proposal that had nowhere to land ends up in exactly that state. So it is not an edge case: the
   report has to have a sentence for a line with no tooth identity, saying plainly that it has none, rather than picking a
   tooth for it or leaving it unaccounted.
3. **The report reads the record**: his line is his; a proposal he moved and took is his edit with its origin; a proposal he
   took untouched is a suggestion and never a measurement; the band note is a note on that line, never a finding about the
   patient; a missing record makes the report say it cannot tell.

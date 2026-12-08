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
4. **Each crown's long axis**, inside its outline and clipped to it: short, thin, a cool grey under the white, and ungraduated.
   It is the reference a lean is read against and the line the lean ticks are drawn parallel to, and it earns its place that
   way. It stops at the enamel line like every other mark: the form is open at the top because the margin is unknown, so the
   axis has no visible end there either. The reference plates graduate this line with a ruler because they have a scale in the frame; this panel has none, and a
   bare axis left behind by a refused ruler would be decoration.
5. **A vertical contact line** in each interproximal the detection placed a boundary on, where both crowns at that boundary
   are drawn: solid, in the guide's own colour, at the boundary's own column and only as far as the band the detector scored.
   A contact against a crown the frame does not draw is stated in the expansion and not drawn, because a boundary with
   nothing on its other side reads as a mark on the gum. The column comes from the detector and never
   from where two outlines happen to come closest, and the band is a search parameter rather than a measured length of
   contact, so the line says where a boundary is and never how far it runs. A side where the detection found no contact - a
   bright ridge, a step that more than one edge could explain, nothing above the noise floor - gets no line at all, and the
   expansion names the side and the reason. The embrasure notch waits for a vertical localisation of the valley: the only
   height the detection gives is the middle of the band it searched, and that moves with the band, so it cannot place one.
6. **A dashed incisal line** fitted by least squares to every incisal edge point of the crowns that are drawn, in its
   own colour and labelled provisional: it is a guide drawn from traced edges, and the dash and the word both say so. A
   guide is not a tooth, so the rule against drawing what the frame did not verify does not reach it. The fit is over the
   edge points themselves, not two corners: a line through two corners moves when you choose different ones, and the
   corner-to-corner chord sat 10 to 14 px below one crown's left edge and 2 to 4 px above the other's right edge. The
   dashes span the points the fit was taken over, so the line stops where the traced edges stop. The expansion names the
   method and the count - "fitted to all N incisal edge points of the two drawn crowns" - and states the line's angle to
   this image's horizontal in degrees, because an angle needs no scale in the frame and is the one number here that is not
   an assumption. A two-midpoint method, one midpoint per crown, is computed as a check on that number; when the two
   disagree materially the expansion gives both angles and says they differ, rather than quoting the friendlier one.

   It is the drawn line's angle, and the words have to keep saying so. To a dentist an incisal plane cant is a clinical
   finding, measured against the interpupillary line or the facial midline. This view has no verified eye line, so the
   panel cannot state a cant and must not gesture at one: it states the angle of a line it drew, against the horizontal of
   the image it drew it on. The number depends on the fitted contour, on the camera's roll and on the reference it is
   stated against - roll the camera and the angle moves with it while the patient does not - which is why the reference is
   named every time the number appears, in the expansion and in the caption, and why the expansion adds in words that it is
   not a cant measured against the face.
7. **The midline**, dotted and confined to the band between the crowns' enamel tops and their incisal edges, never over
   the lips: a solid pale line down a photograph of a face reads as a crease. Where the midline falls on a detected contact
   it is not drawn at all: a nominal reference and a measured boundary in the same column are one line, and the contact line
   is the one that stays. The expansion says the midline falls on the contact to within about a pixel, so the drop is a
   stated fact and not a gap a reader has to explain.

No numbers. No millimetres, no rulers, no percentages, no offsets.

## What the panel says: one sentence, marks on the crowns, an expansion

The panel is the traced frame with a band below it, and the band carries one sentence. It says what kind of number this is,
what the marks mean, and the one thing that would turn the drawing into a measurement:

> A proposal at the traced width, not a measurement. The incisal angle is in degrees off this frame's own pixels, which
> need no scale. Millimetres are absent because the frame has none. Crowns it did not resolve are not drawn.

The band costs page length, not drawing. The panel is width-driven: its element takes the column's width, there is no
max-height, and nothing in its ancestors clips, so a taller band makes the page longer instead of taking pixels off the
photograph. `BAND_REFERENCE_SHARE` reports the band against a quarter of the frame's height and the harness prints that share
on every render; it is information, and nothing fails on it. What must not give is the type: the caption is set at the card's
body size, and the sentence is not shortened to buy rows. The full four claims at length live in `CANVAS_SENTENCE_LONG`, for
the page's "How this was made" disclosure, so shortening the band sentence loses nothing a reader cannot find one click away.

The band exists because this sentence was once drawn over the photograph. It ran across the crowns and the marks, and on a
crop it collided with the tag, two strings in the same pixels, in grey on gum: the least legible thing on the card was the
sentence that makes the drawing honest. The incisal edges are the drawing, so nothing is scrimmed or written over them. The
band is the card's own surface below the frame, the caption is set in the card's body ink on it, left aligned and wrapped to
its width, and the tag sits on a row of its own at the right, where it cannot share a baseline with the sentence. Nothing
about the photograph carries type any more.

The tag is amber, never green: "provisional" in green reads as approved, on the one panel whose job is to say it is not, and
it was the first thing the eye landed on. It is held to 7:1 against the band rather than the 4.5:1 body floor, because it is
a label and it must not be the thing that fails in a theme nobody tested.

The caption is sized where it is read, not where it is drawn. The card shows a 1572-wide canvas at whatever width its column
gives it, so a size chosen as a fraction of the canvas is body size only if that fraction happens to match that width: at 848
CSS px the card scales the drawing by 0.5396, and a caption drawn at 24px lands at 12.9 CSS px, which is small print on the
one sentence that must never be small print. So `style.body` carries the card's body font size in CSS px and the CSS width the
canvas is given, both measured by the card and passed the way `colours.band` is, and the caption is drawn at the CSS size
divided by that ratio. `panelLayout` returns `cssCaptionPx`, the size the caption actually reads at, and the check asserts it
against the body size the caller asked for. Without `style.body` the size falls back to a fraction of the drawn width, which is
the same arithmetic with the ratio guessed: the harness's own frames use that, and the app does not.

`renderPanel` returns the layout it drew - the output width and height, the frame height, the band height, the caption rows -
and the panel is taller than the frame by that band. A caller sizes its canvas from `panelLayout(ctx, style, sentence, tag)`
before it draws, or from the return, and never from the photograph: a canvas cut to the frame clips the sentence. Build does
that on its side, and nothing about the band is the app's to compute. The exports use the same height: the panel leaves as an
image and as an outline, and an export that drops the honesty sentence is the same defect as a caption over the crowns, one
file later.

The sentence splits three kinds of thing that are not the same kind. The form is a proposal at the traced width, not a
measurement of the tooth. The angle is a measurement: the drawn line's angle to this image's horizontal, in degrees off
the frame's own pixels, needing no scale anywhere, which is why it is allowed a number when nothing else is. Its reference
is the image, not the face: nothing here is measured against the eyes or the facial midline, because this frame gives no
verified eye line to measure against. The millimetres are absent because the frame carries no
scale, and a detected gingival margin with a scale marker is what would bring them. A caption that stopped at "not a
measurement of this patient" would tell a reader to distrust the one number on the panel that is sound, which is the same
defect as overclaiming: it overclaims modesty.

So measured is not reserved for millimetres alone. It covers an angle in degrees, because a degree needs no scale in the
frame to be true. It never covers a length in pixels dressed up as a length on the tooth.

Everything per-tooth is a mark on that crown, and every reason behind a mark is in the expansion. Seven caveats in a row
at the foot of the drawing was a paragraph nobody reads past the third line, and each of them was there because it was
true. The same facts, one per crown as a mark and one per line in the expansion, are read.

The marks, one colour each, because one colour cannot carry two meanings:

| mark | what it says |
| --- | --- |
| a short dark navy dash above the cervical margin | the margin is where the frame shows it, not the lip |
| two short navy ticks along the axis, at each wall, in the incisal third | the lean did not repeat; the angle drawn is the most the fit will believe |

**A mark qualifies a crown that is drawn, and a crown that is not drawn carries no mark at all.** There is nothing on a bare
photograph for a mark to qualify, so the state it would have carried is a row in the expansion, by FDI. That is why there is
no width bar any more: a crown whose width the detection did not verify is not drawn, and a bar across a crown nobody drew is
a mark on the photograph.

The width verdict still decides the panel, and it is not about the tooth type. A contour can follow the enamel edge closely
enough to be evidence for a width, follow it in places, or not be evidence of it at all, and the panel does not decide which:
the verdict arrives with the contour, as `widthVerification` on each `ToothContour`. What changed is what the panel does with
it. It used to draw the crown and put an amber bar across it; now a crown that is not `verified` is not drawn, so the verdict
decides whether there is a crown on the frame at all. On the clinical sample that is two drawn and five bare - 11 and 21
verified, 12 partial, 13, 22 and 23 unverified, 14 outside the design set - and the expansion names every one that is bare and
why. A panel that shows nothing because the frame supports nothing is the honest output.

One rule for both marks: a mark on every crown is not a distinction, so when a condition holds on every crown its mark
comes off and the canvas sentence carries the line instead. On the clinical sample neither rule bites.

The expansion is produced by the renderer rather than kept beside it, and its shape is a contract:

    type CaveatTier = "measured" | "traced" | "anatomical" | "proposal" | "unresolved" | "method"
    interface PanelCaveat { id: string; tier: CaveatTier; text: string; fdi: number[] }

`panelCaveats(crowns)` returns every line for the crowns it was given. `id` is stable per line, `fdi` is the crowns the
line is about in ascending order (empty means the whole panel), and `text` is written to be shown as it stands. A line is
added for a new caveat and removed when it stops being true, never renumbered.

The tiers:

- `measured` - a length in millimetres against a scale in the frame, or an angle in degrees read off the frame's own pixels,
  which needs no scale. No length in millimetres appears yet: there is no scale, so that half of the tier is what the panel
  earns the day one arrives, never a synonym for a trace.
- `traced` - read off this frame's own trace, in the frame's pixels.
- `anatomical` - supplied by the tooth type, because the frame cannot show it.
- `proposal` - the design itself, which is not a measurement of this patient.
- `unresolved` - the frame or the detection could not resolve it, so the drawing substitutes or refuses.
- `method` - how a value was arrived at, where the obvious reading of it would be wrong.

### Two questions, not one: provenance and anchoring

The tier list answers a question that is really two, and the two came apart the day a degree was allowed on a panel that
forbids millimetres. Every number here has a **provenance** - where the shape came from - and an **anchoring** - what the
number is pinned to. They are independent, and a number can be traced in provenance and measured in anchoring at once.

**Provenance** is where the drawing came from:

- *traced*: the contour the detection traced, in this frame's own pixels. The width is this: two walls the trace put where
  the photograph shows them.
- *fitted*: the tooth type's form, fitted to that trace's width and height. The outline is the type's shape, not the trace's.
- *proposed*: the design itself, which no frame contains.

**Anchoring** is what the number is pinned to:

- *this frame's own pixels*: a ratio, an angle, a pixel length. The number is true without anything else, and it stays in
  the frame's own units.
- *a scale the frame does not carry*: a millimetre. Absent for exactly that reason; a detected gingival margin and a scale
  marker are what would bring it.

Two examples, one for each way the axes cross:

- **Traced and measured at once.** The drawn line's angle. Its provenance is traced: the incisal edge points are traced,
  and a fit over traced points does not turn them into a different kind of point. Its anchoring is degrees, which need no
  scale, so the number itself is a measurement and the panel prints it, with its reference named - this image's horizontal.
  The tracing and the measuring are both true, and they are not in tension with each other.
- **Sound, and still not millimetres.** The width. It is a true length in this frame's own pixels, and it stays there. What
  stops it being millimetres is the anchoring, not the tracing: the frame carries no scale, so a length in pixels cannot
  become a length on the tooth. Nothing about the drawing is less trustworthy for that, and the panel says pixels rather
  than inventing a millimetre.

Two ways in, for a screen that holds the panel rather than the renderer:

    renderPanel(ctx, { image, teeth, style })   -> PanelCaveat[]   // draws, and returns its own expansion
    crownsFromPanel(facts: PanelCrownInput[])   -> Crown[]         // no canvas; feed the result to panelCaveats
    panelCaveats(crowns: Crown[])               -> PanelCaveat[]
    caveatsFromPanel(facts, contacts?, gaps?)   -> PanelCaveat[]   // crownsFromPanel + panelCaveats in one call
    panelMarks(crowns: Crown[])                 -> { width, lean, form }   // which crowns carry which mark

`PanelCrownInput` is the per-tooth facts a panel already holds: `fdi`, `contour`, `proposed`, `refused`,
`widthVerification`, `leanUnresolved`, `unresolvedHeight`, `tooTruncated`, `shapeImplausible`, `shapeFromTrace`,
`maskUnusable`, `widestAtUsed`, `widestAtTable`, `widestSpread`, `enamelTopProvisional` and `truncated`. The crowns
`crownsFromPanel` returns carry those facts and no geometry: they are for the caveat list, never for drawing. A fact the
caller does not state takes the conservative default, so a forgotten fact adds a line rather than losing one.

The two paths are compared on every render that asks for it (`--compare-paths`), and the comparison is a check rather
than a claim: it prints both lists, the rows that differ, and the count of them, and it fails if a row outside the fitted
angle stops matching. This paragraph quotes none of those totals. A number written here goes stale the first time a row
moves, and it goes stale in silence, still reading as confidently as the day it was true; the check prints the current ones
and prints them where they can only be read as its own output.

The fitted line's angle is the one thing the facts path does not report, and it does not report it two ways: it drops both angle
rows and puts one sentence in their place, that the drawn line's angle is fitted to the outline the panel draws and this
view has no drawing. The reason it must drop them rather than restate them is that the two paths fit different points. The
line is fitted to the incisal edge of the ring the panel DREW; a caller holding only the traced contour has a different point
set and a different long axis, and so fits a different line, with a different count behind it and a different angle out of
it. Two angles for one frame is worse than either one alone: a reader does not
check which of them came from the drawing, he notices the app says two things about one mouth and stops believing the
rest. So a screen that draws must take its list from `renderPanel`, which is the same call that drew the line it is
describing; a screen with no canvas says the angle belongs to the drawing and quotes no angle at all. The check fails if
any of the lines outside it stops matching, if the facts path ever emits an angle row of its own, or if its one sentence
carries a number.

(An earlier version of this paragraph claimed the two paths came out identical, line for line, and gave a count to prove
it. That was true of the list as it stood and stopped being true when the fitted line's angle was added. The version after
that let the facts path report its own angle beside the drawing's, which was worse than the stale sentence, because it put
two degrees for one frame in front of a dentist. The facts path now quotes none.)

Every render also checks itself against its own pixels, because a claim about where a mark lands is not something a
person should be confirming by eye. `checkMarks` decodes the PNG, finds each mark as a blob of its own colour, assigns it
to the crown whose box holds it and whose centre is nearest - so a tilted tick and two touching crowns both land on the
right tooth - and compares the result with `panelMarks`. A mark on a crown that should not carry one, a missing mark, a
crown with an incisal mark that is not drawn, or the wrong number of lean ticks fails the run with the FDI and the
coordinates. `--marks-debug` prints the crowns and the blobs it found, which is how the guard defect below was settled: on
the guard frame the canine is not drawn and carries nothing, so no form was drawn for it.

`checkAboveEnamel` renders the panel a second time with every colour in the palette set to one sentinel, so every mark on the
panel is ink to it - outline, anatomy, axis, lean ticks, contact line, incisal line, and anything added later - and fails on
any sentinel pixel above a crown's enamel line, with the FDI and the coordinates. It was written against two sentinel colours,
outline and anatomy; the axis arrived afterwards in a third and ran twenty pixels above the enamel line on 21 with the check
passing. A check that has to be taught each new mark's colour is a check that misses the next mark. The cap it measures
against comes from the renderer's own `enamelCapY`, so the line the check enforces and the line the drawing stops at cannot
drift apart.

A third check is the one that took a measurement from the reader to catch: the incisal edge of every drawn crown has to be
white. The contour is one closed white shape, and a guide drawn along the edge in another colour replaces it rather than
sitting beside it, which is exactly what a thin green edge curve did - the white bottom edge went green and the shape
stopped being closed and white. Every column across the crown's own ring in the band around its incisal edge must carry a
white pixel, and the run fails naming the FDI and the first bare columns.

A second check renders the panel again with the outline and the anatomy in sentinel colours and fails if any of it lands
above the highest visible enamel on any crown, because that is where a form built to the tooth type's height will go if the
clipping ever comes out.

`--caveats` prints that list from the same render the PNG came from, as `tier | FDI | id | text`.

The caption is checked on the pixels, at the canvases it will actually be drawn on. `--caption-check` draws the longest
caption the panel can carry - the standing sentence with the angle clause in it - at six aspects, from the full frame to a
phone-shaped crop, and asserts four things on each: no text pixel lands on the frame region, every text pixel is inside the
band, the caption's contrast against the band's surface is at or above the 4.5:1 body floor, and the caption's ink box and the
tag's ink box do not intersect.

The band's surface is the card's surface in every theme, and the check runs three times - light, dark and high contrast -
each with that theme's real surface and ink, because a check that measures whatever it was handed, run once, is how a
dark-mode band ends up white with dark ink on it.

The first version of this check measured width alone, and it passed while the caption sat across the crowns and through the
tag. A check that passes with the defect on screen certifies nothing. The injection that proves this one: `--caption-too-high`
draws the same rows forty pixels too high, inside the harness and nowhere the app can reach, and the run must fail - it
reports the text pixels over the frame and exits non-zero.

A failure has to describe what it found. `checkAboveEnamel` used to print a crown's cap row as "visible enamel at y=..."
even when the detection had supplied no enamel top: `enamelCapY` then clamps every mark to the crown's floor, the crown is
not drawn, and that floor is not a boundary - it is the floor. The sentence now says so, that no enamel top was supplied, that
the crown was not drawn and that this frame has no enamel boundary on it, and it names no y. `--selfcheck-enamel-message`
prints both sentences side by side, so the wording is checked rather than assumed.

A line appears only when it is true of a crown on the panel. `--caveats` prints the list for the frame it just rendered, and
that printout is the only place a count of it belongs: a total written here would go stale the first time a row moved and
would go stale in silence. What the list is for is the ids. A crown whose verdict changes gains or loses its own line, and
the presence of that line is the fact; the total is arithmetic about it.

## Rendering one

```
node script/render-panel.mjs \
  --photo /downloads/clinical-sample-source-082d25af.png \
  --contours /downloads/contours-handset-f6706aaf.json --frame clinical-sample \
  --out /downloads/panel.png
```

No bundler and no npm install on that path: Node strips the module's type annotations, the photo goes in as a data URL,
and headless Chrome draws the canvas and screenshots it at exactly the panel's pixel size. The output is the same code the app
runs, and it is taller than the photograph: the frame at the top, then the band carrying the caption and the tag. The page is
run twice for that reason - once to report the layout, once to be photographed at the size the layout asks for.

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
- **A crown the frame did not resolve is not drawn at all.** Refused, an unusable axis, a shape outside the envelope,
  outside the design set, or a width the detection did not verify: no outline, no dashed trace, no faint version, nothing
  on the tooth. The photograph shows where the tooth is, and the expansion names every crown left bare and why.
- **An end of a crown the frame does not show is left open.** Where the lip covers the cervical margin the walls stop at
  the highest enamel the frame shows, clean and rounded, with nothing across the top. The panel never closes a cervical
  margin the photograph did not show, and never draws a line that could be read as one.

Two inputs the panel cannot read off a contour, and so takes from the caller who looked at the frame:

    --refused 13,23                 crowns the detection side refused
    --cervical-truncated 12,11,21   crowns whose cervical margin the frame does not show

Both are per frame. The contours dump carries a verdict for at most the first refused tooth in its prose, so the rest of
the refused set arrives as a list.

## Height: anatomy, not the box

On these frames the tracer reports no crown height. What it traces is the part of the crown the picture shows, and the top
of that trace is the lip, not the gingival margin. So the panel takes the width as measured, takes the height from the
tooth type's own width-over-height ratio, and anchors the form on the incisal edge. The part of the form above the visible
enamel is the type's, not this tooth's, and the expansion says it in those words: on a frame whose lip covers the margin
that part can be most of a crown's height, so it is a proportion and not an observation. The walls stop where the enamel
stops and nothing is drawn above that line: a broken line across the top of a crown reads as a gingival margin, and the
margin being unknown is the one thing this panel must not imply. An open top cannot be misread - it says the drawing stops
where the photograph stops - and the expansion carries the height. Where too little of a crown is in the frame for the form
to be anything but a tall tooth drawn into the lip, the panel refuses the form and leaves the crown bare.

The anatomy and the incisal line are both positioned off the form's own ring, so they move with it and
never sit outside their crown.

The incisal line is the one drawn guide whose position is a statistic rather than a geometric construction, so it says how
much of the edge it was built from. The count is the number of traced incisal edge points across the crowns that are drawn,
which is why it changes when a crown leaves the drawn set, and why the panel states it rather than assuming it.

## Lean: estimated, then checked, and marked when it is not repeatable

The form is stood on the crown's own long axis, so the tilt has to be a real estimate. It comes from the two side walls:
for each height, the midpoint between the left and right wall, and the slope of those midpoints against height is the lean.
The walls are the best-detected part of a contour and the top boundary is the lip, which is the worst, so the fit uses only
the lower share of the visible crown and the lip never enters it.

The second-moment principal axis of the filled contour is kept as a cross-check, not as the number. It takes the whole shape
in, lip included, and a mask that runs from the incisal edge up to the lip is close to square, which is exactly the case
where a principal axis is ill-conditioned. On the clinical capture the two disagree by eight to nine degrees on both
centrals with a spread of one to four, so the wall estimate wins, and the moments value is reported as the cross-check it
is. The previous code took the major axis itself as the long axis, which measured a horizontal line and called it vertical,
and returned the clamp on every crown.

There is no clamp. A bound that caps a number we can repeat to under two degrees is worse than the runaway it was
guarding against, because it draws a tooth upright when we know which way it leans. What decides is the estimate's own
repeatability: the contour is redrawn twelve times with a pixel or two of jitter on every boundary point and the whole
boundary a pixel or two further in or out, and the spread of the resulting estimates is the number that matters. The seed
is fixed, so the same contour gives the same spread on every render.

The thresholds below are written here and enforced in the code. Where the two disagree the code is right and this sentence
is a bug: the build decides, and a reader should trust it over this page.

- **Spread of three degrees or less**, and an estimate inside the sanity bound: the lean is resolved, the crown is drawn
  at its estimate and carries no mark.
- **Spread over three degrees**: the lean is not repeatable. The crown is still drawn, at the estimate, and marked: a short
  navy tick across each side wall in the incisal third, where the embrasure opens, so the mark touches neither the
  contacts nor the zenith dash nor the red incisal mark at the two ends. It is never reported as a number.
- **Estimate outside twenty degrees of the dental midline**: the mask is wrong rather than the tooth leaning, so the tooth
  leaves the form tier and is drawn as its own trace, broken, like a refused crown. That is the trace tier's problem.

Tilt is measured from the dental midline, taken as the mean of the two centrals' own long axes, and the expansion records
it. A rolled head rotates every crown by the same amount, and a lean measured against the image edge would report that roll
as lean on every tooth at once.

A mark on every crown is not a distinction, so when the lean is not repeatable on every drawn crown the ticks come off and
the expansion carries the line once for all of them; they go back on the moment it is not repeatable on some and not
others. A panel carrying a single drawn crown keeps its ticks, because that is a fixture and its job is to show the mark.

`script/fixtures/lean-20deg.json` is a contour rotated twenty degrees about its own centroid, kept as the regression case:
the estimate must catch it, the crown must still be drawn, and the mark must fire.

## Solid means drawn, and nothing unverified is drawn

One rule, no legend needed, and it survives being shrunk to fifty pixels:

- **The incisal edge is solid.** It is the one thing this panel measures.
- **A wall is solid where its contour is verified against the enamel boundary.**
- **The top is open above the highest point on that tooth where enamel is visible**, at the height that line crosses the
  two walls, with nothing drawn across the crown above it.
- **A crown the frame did not resolve has no line at all**, so there is nothing on the panel to misread as a finding.

There are no dashes on the panel. Dashed outlines were the last thing removed, because a dashed outline is still an
outline: it says the finder found something and the panel is being careful about it, when what the panel means is that
there is nothing here it can defend.
## Where the crown is widest

The widest point of a visible crown is a turning point in its width profile, well below the lip, so it needs neither the
gingival margin nor a scale: it can be read off the trace. It is traced from the contour in the crown's own frame,
together with its repeatability under the same redrawn contours, and used in the form whenever it repeats and is not cut
off by the lip. Where it does not repeat, the anatomy table's value is used, and the expansion says which of the two won.
On the clinical capture it does not repeat on any crown: the width profiles of these traces are
nearly flat over a wide band, so the turning point moves a fifth of the crown height between redraws, and the table keeps
the shape.

## Where the enamel ends

That height cannot be read off a contour - a lip over the margin looks like a margin in the trace - so it arrives per
tooth from the same detection that refuses the crown height:

    --enamel-top 11:238,21:226      highest visible enamel on each tooth, in source pixels

A tooth with no such value gets a wholly broken outline above its incisal edge, because then nothing is known about
where its gum is. A solid line up there would assert a gum line the frame never resolved, which is the same defect as
printing a height. `--enamel-top-from-trace` uses each tooth's own traced top as a stand-in while detection has not sent
the real value, and the expansion says so: the trace's box top is not the enamel boundary, and on a mask that runs up into
the lip it is the lip.

## The design set

Forms are built for the six front crowns, FDI 11 to 23. A tooth outside that set is drawn as its own trace: the form is a
proposal about a front crown, and drawing one on a premolar would put a design on a tooth nobody asked to design.

## The form's shape comes from his drawings

The silhouette began as a textbook shape with two free proportions. It is now fitted to his own hand. Two of his plates
carry outlines: six white ones on one arch (`image-d4acdf68`) and nine coloured ones on another (`image-b073d815`). For
each tooth type, the form's own rendered width profile is compared with the profile he draws at six heights from the
cervical end down to the incisal edge, and the table's numbers are chosen to minimise that difference. The comparison runs
through the same code path that draws the panel, so the ring smoothing is inside the fit rather than outside it.

The sample is small and the count belongs next to the numbers. Four centrals: both centrals of the white plate, and the
two on the coloured plate that straddle the middle of the photograph. One lateral: the crown immediately mesial to a
central on the coloured plate. Two canines: the two narrowest crowns, at the ends of that arch. The lateral rests on a
single drawing and is the weakest row in the table; if the other five plates arrive, it is the first thing to refit.

Worst residual against his line, in points of the crown width: six to eleven on the centrals and the lateral, seven to ten
on the canines. Before the fit the central was twenty points too narrow at nine tenths of its height, which is the error
that made the forms read as rounded tiles, and eleven points too wide at six tenths.

His contours are widest at the contacts, slightly narrower below them, and broad again at the incisal edge, which a single
skewed bell cannot draw: a bell is monotonic either side of its peak. So the width profile carries a waist term as well.
Its depth is small, 0.04 of the widest width, because his drawings disagree about it: the two white-plate centrals narrow
to 0.90 and 0.86 at six tenths of their height, and the two coloured-plate centrals read 0.99 and 0.97 there with no waist
at all. Four drawings support a slight waist and no more, and the form still reads 0.96 where the white plate draws 0.86.

Not fitted, because these plates cannot carry it: the width-to-height ratio, the corner shear and the mesial asymmetry.

Two things keep a fitted shape honest. The incisal edge curve's exponent used to stop at 1.2 and the canine's fit landed on
that stop, which means the bound was shaping the drawing rather than guarding it; it now runs down to 0.9, and the canine
fit settles at 1.1 either way, so the range is a capability and not a change to the shape. The guard is a per-type
plausibility envelope instead: each tooth type carries the range of widest point, edge width, taper, dome and exponent it
could plausibly have, and a shape outside that envelope is not drawn at all: the crown stays as the photograph, and the
expansion says the shape the fit asked for is not one that tooth can be. A wrong shape drawn with the panel's full
confidence is worse than a shape the panel admits it could not resolve.

Where the numbers come from has a resolution, and it is a few percent of the crown width rather than a pixel. His white
line work runs from about 195 to 250 in brightness along its length, so at every threshold it breaks into dozens to
hundreds of fragments, and the incisal arc and the gum arc he draws across the plate connect what is left into one
component spanning all six crowns; no component there is a closed ring. Those outlines are therefore taken as a per-row
envelope inside a window set per crown, and the top third of that envelope steps in and out by up to ten pixels where a
neighbouring line runs close. His coloured outlines have no interior lines and do separate into closed rings by hue, but
they touch at the contacts, so they are split by hue before they are labelled.

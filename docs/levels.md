# The three levels, and what each one has to pass

Written down so the bar is readable without anyone's interpretation of it. Level 1 is built and is what the live overlay
shows today. Levels 2 and 3 are not built, and nothing in the product may be described as level 2 until level 2's own
test passes.

The product's own ceiling, in the user's words: decision support for a dentist, not a replacement for one and not an
autonomous diagnosis. Drawing the lines for a dentist is not diagnosing.

## Level 1 - live and adaptive

Reference lines hold on a moving face in real time, and a proportional design sits on them.

What it may claim: these outlines are where the design puts the teeth, from a declared anchor and declared proportions.
What it may not claim: that any number on the drawing was measured on the patient in front of the camera.

The millimetre figure. DSD prints a width under each tooth, and that number only means something if the scale is
declared. So the central is declared at 8.5 mm, every other width is a proportion of it, and the drawing carries that
sentence wherever it carries a number: `DECLARED_SCALE_LINE` in `client/src/lib/anchorOutline.ts`, printed on the live
overlay as `DECLARED_SCALE_SHORT`.

**The anchor and the width search do not agree, and the gap is up to ten per cent.** Level 1 declares the central at
8.5 mm and takes every other width as a proportion of it. The width search fits its own scale instead, one k per frame
against the papers' means. Measured on the frames that render today (`detectBoundaries` then `bestSubset(subs, "plain")`
at each frame's own size, the page's own path):

| frame | k, width search | k, 8.5 mm central | ratio |
| --- | --- | --- | --- |
| sample 1572x735 | 24.69 | 26.35 | 0.937 |
| smile3 1659x2212 | 23.12 | 22.12 | 1.045 |
| new1 2544x3392 | 35.78 | 32.94 | 1.086 |
| hisbig 2544x3392 | 40.46 | 45.18 | 0.896 |

So a width printed from the search and the same width printed from the declared anchor can differ by ten per cent in
either direction, on frames that render. Neither is validated against anything inside the frame: there is no scale
reference on a real photograph, the app's millimetres need a user-entered caliper, and none of the reference frames has
one. That is why the millimetre figure is a declared proportion and not a measurement, and it is the reason not to treat
the two k values as interchangeable anywhere a number is printed. The measurement and the band it rules out are in
`docs/open-items.md`, under "The k band on the fit". Nothing here is fixed.

**Test, level 1.** Two halves, and both are pass or fail:
1. It holds up live: the outlines track the reference lines on a moving face at frame rate, with no jitter of its own and
   no millimetre figure that reads as a measurement of that patient.
2. Nothing it prints claims to be a measurement of that mouth: the declared sentence is on the drawing, and the widths are
   exactly the declared ratios of the declared anchor. The automated half of this is `npm run test:anchors`, which is in
   the gates chain: it checks that a placed outline fills the width and height it was given, that the widths are the
   declared ratios, that the axes fan out on a curved arch and stay vertical on a flat one, that the smile curve passes
   through the incisal edges it was fitted to, and that a trace is never drawn from proportions and called a trace.

## Level 2 - real anatomy

The two anchors - the gingival zenith and the incisal edge - found on a real photograph, inside the band where several
dentists agree.

What it needs from other work: the detector, which is not part of this layer. Until it lands, every anchor here comes from
the facial references plus declared proportions, and the overlay says PROPOSE because that is what it is doing.

**Test, level 2.** Several dentists mark the same frames independently, and the system's anchors land inside their spread.
One dentist's drawing is not a validation: the one annotator available marks to plus or minus 10 to 30 px, and the
project's own annotation protocol says that is not a validated band.

## Level 3 - clinically accepted

A dentist accepts the design without redrawing it.

**Test, level 3.** It cuts their design time on a real case, measured, against the same case done by hand.

## What the live overlay is today

Level 1, propose mode. One closed outline per upper anterior tooth from the form library, each on its own arch axis, the
incisal edges brought onto the fitted smile curve, the width under each tooth in declared millimetres, and the declared
sentence along the bottom. No anchor is found on the frame: the incisal anchors come from the inner lip and the widths from
the declared proportions, so this is a proposal and it is labelled as one.

The inner lip is a stand-in for the incisal edges and is not them. The inner lip line sits below the incisal edges when the
lip is up, and when the lip is down over the teeth the edges sit behind it and the line is wherever the lip is, which on that
frame is above them. So the anchors are the lip's position, and they are wrong in both directions depending on the face. That
is why this is level 1 and not level 2: real incisal edges are the detector's to find, and when they arrive they replace this
one input while the rest of the layer stays where it is.

**The zenith is the patient's.** `FrameRefs.margin` takes the gingival margin found on the frame, one per slot, optional
per tooth. Where a margin is supplied the crown is drawn up to it and no further, so the tooth is as tall as the patient's
own crown allows instead of as tall as the proportion asks; its width is untouched, because a width is a proportion and a
margin is not. The design lengthens a short crown by moving its incisal edge and never by raising the gum: a zenith drawn
inside the gum cannot be waxed up, mocked up or stented. Nothing supplies a margin yet, so level 1 behaves as it did, and
the note the layer emits when a margin cuts a crown short says which of the two numbers it drew.

**Nothing is drawn outside the mouth aperture.** The overlay clips to the aperture when one is supplied and otherwise to the
lip opening it derives from the landmarks. `apertureSplit` reports which crowns the aperture cuts and which fall outside it,
and the overlay says both in words rather than letting a clipped crown read as a whole one.

**Caller obligation: the six anchors are the six anteriors.** The layer takes six anchors and spends them on six teeth; it
does not know how many teeth the visible span holds. On a frame where the premolars are in shot, the caller has to choose
the span the six anteriors occupy. Choosing the whole visible span puts six teeth across eight, and that is a caller
decision, not a property of the layer.

Trace mode exists in the design layer and cannot be honest at level 1: an outline on a real crown needs that crown's two
anchors found on the frame. Asking for it returns the proportion design plus a note saying so, rather than a trace-shaped
drawing that would read as level 2.

## The interface contract: what the detector must hand the design layer

This is what a caller has to supply before anything here can be called level 2, and what breaks without each item. It is
written as a contract because the design layer and the detection workstream meet here: the layer owns the drawing and the
geometry between the anchors, the detector owns the anchors. Each item is one field on `FrameRefs` or on `DrawOpts`; the
layer already takes every one of them as an optional input, so supplying it changes the drawing and nothing else.

**1. Six incisal edges found on the frame, one per tooth, in the frame's own pixel coordinates.** The edge's own plane, not
the deepest point of the edge: the design places the crown's incisal plane on that point and lets the dome or cusp hang
below it, which is what makes the smile curve run through the corners. Without this the incisal anchor is the inner lip's
line, which is the level-1 stand-in and the reason level 1 is level 1.

**2. Six gingival margins found on the frame, one per tooth, as a short line rather than a single point.** The margin's
centre is the zenith the crown is clamped to; its two ends would let the cervical scallop be the patient's as well instead
of the form library's. Without this every cervical margin is placed by proportion, which on a frame where the gum is visible
puts it 68 to 83 px inside the gum.

**3. Which tooth each anchor belongs to.** The layer indexes its form library by tooth type and today infers the type from
the position in the six, which is the same assumption as the six-across-eight obligation above: one fault wearing two
clothes. Without this a canine's anchor can be drawn with a central's form and nothing in the drawing says so.

**4. A per-tooth found or not-found flag, not one verdict for the frame.** A design where five crowns are measured and one
is proportioned is more useful than one where the whole frame is downgraded to the weakest tooth, and it is the only version
where the drawing can be honest on the tooth itself rather than about the frame.

**5. A real millimetre scale for the frame, with its source named.** The design declares an 8.5 mm central. Any known
dimension in the picture would turn every width from a proportion into a measurement, and the sentence printed on the
drawing would change with it. Until one exists the drawing keeps saying "not a measurement of this patient", and that is a
statement about the input, not a limitation of the layer.

**6. The mouth aperture.** Already taken by the overlay, which clips to it. On a still it has to come from segmentation: a
face landmarker returns no face at all on an intraoral frame, so the landmark lip ring exists only on the live path, where
there is a face in the picture. The layer does not care which route the aperture came from, and the caller should not make
it care.

Nothing about the design itself needs to be supplied: the drawing is a closed-form function of the inputs above, and the
tracking proof (`script/prove-anchor-tracking.ts`) is the evidence that it does not wobble when they move. What makes level 2
real is the test in the section above, the anchors landing inside several dentists' band on the annotated frames. Until that
passes, the layer keeps printing LEVEL 1 PROPOSE, and no output of it is described as level 2.

### The field types

The shapes below are the contract. They are written as TypeScript because that is what the layer is, and every one of them
is either a field that exists on `FrameRefs` or `DrawOpts` today or a field named here so the detector can fill it without
guessing which of two readings is meant.

```ts
/** A point in the SOURCE PIXELS of the frame: x to the right, y downward, origin at the frame's top-left corner. */
type Pt = { x: number; y: number };

/** The cervical margin of one tooth, as three named points. The ends are named, not ordered, so nothing has to be inferred. */
type Margin = {
  centre: Pt;  // the highest point of the margin: the zenith the crown is clamped to
  mesial: Pt;  // the end of the margin toward the dental midline
  distal: Pt;  // the other end
};

/** What a detector hands the layer, one entry per slot. */
type DetectorOutput = {
  /** exactly six entries, in KIND_ORDER: right canine, right lateral, right central, left central, left lateral, left canine */
  incisal: (Pt | null)[];
  /** six entries; the centre is consumed today, mesial and distal are reserved for the patient's own scallop */
  margin: (Margin | Pt | null)[];
  /** six entries: which tooth each anchor is, so the form library is indexed by type and not by position */
  tooth: ("canine" | "lateral" | "central")[];
  /** six entries: whether the anchors for that tooth were found on this frame */
  found: boolean[];
  /** six entries in 0 to 1: how much the detector trusts that tooth's anchors */
  confidence: number[];
  /** millimetres to the pixel of THIS frame, or null when the frame carries no known dimension */
  pxPerMm: number | null;
  /** the mouth aperture as a closed polygon in source pixels, first point not repeated at the end */
  aperture: Pt[];
};
```

**Coordinate space, and scaled frames.** Everything above is in the source pixels of the frame as delivered: no crop, no
letterbox, no normalisation to 0 to 1, no resampling. The layer derives the mouth's own local frame internally (that is what
`mouthRefs` does) and callers never supply local coordinates. If a frame is resampled by a factor k before it reaches the
layer, every coordinate and `pxPerMm` are multiplied by k, and the frame the layer is told about is the resampled one. The
layer never rescales a frame or an anchor, so a mismatch between the pixels the detector measured and the pixels the drawing
lands on is a contract violation, not something it can repair.

**Null, empty, and zero.** Every array is exactly six entries, in `KIND_ORDER`, always. `null` means "this tooth was not
found or not supplied". A point of `{x: 0, y: 0}` is a real coordinate in the corner of the frame and is never a stand-in for
null, and a width or a height of 0 is never read as "unknown". An empty array, or a shorter one, is a contract violation:
the layer fills the missing slots from the last anchor at the midline and emits a note naming each slot it filled, so a
missing tooth becomes a stated default rather than a silent one. `pxPerMm: null` is the ordinary level-1 case and means every
width on the drawing is a proportion; it is not an error.

**The margin: a point or a short line.** The type `FrameRefs.margin` accepts today is a single `Pt` per slot, and that is
the shape to hand over now: `{x, y}` of the margin's centre. The three-point `Margin` above is the shape the field widens to
when the scallop becomes the patient's, and it is written down so the ends are named from the start rather than ordered later.
The layer consumes the centre: it is the zenith the crown is clamped to. The mesial and distal ends are reserved, and supplying
them now costs nothing and changes nothing in the drawing; they are what will let the cervical scallop be the patient's
instead of the form library's. The ends are named rather than ordered because the scallop's asymmetry depends on which end is
mesial, and a detector filling an ordered pair would have to guess.

**Found and confidence, and what changes in the drawing.** `found[i]` is a boolean; `confidence[i]` is 0 to 1. Neither is
consumed yet, and this paragraph says exactly what that means: today the layer uses every anchor it is handed, so filling
`found` or `confidence` with any value changes nothing at all. What they will do when the fields are added is fixed here so
that the drawing and the flag cannot disagree later:

- `confidence >= 0.5` and `found: true`: the anchor is used as measured, and the tooth is drawn from it.
- `0.2 <= confidence < 0.5`: the anchor is used, and the tooth is marked on the drawing as a low-confidence placement so a
  dentist can see which crown to check first.
- `confidence < 0.2`, or `found: false`, or a null anchor: the tooth is placed on the fitted smile curve rather than on a
  measured edge, marked as such on the tooth, and counted in one sentence on the drawing ("N of the 6 crowns are placed on
  the fitted curve, not on a measured edge"). A tooth placed that way never prints a measured-looking figure.

The thresholds are stated here rather than left to the drawing so that a detector can be scored against them, and so that a
later change to them is a change to this document first.

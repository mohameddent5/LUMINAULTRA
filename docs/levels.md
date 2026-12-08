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

# Crown height: two estimates that share no input

Status: measured on 7 teeth over 4 plates, 2026-12-06, branch `luminultra/diag-relay`, commits
3e4afc4 through 25fbb9c. This document records what is measured, what is derived, what failed, and
where each earlier number was demoted. It is not a claim of clinical equivalence and it is not a
claim that any of it has been checked by a dentist.

## The claim, in one paragraph

Crown height is the hardest quantity in a frontal photograph and every attempt to find its upper
boundary directly (red-excess threshold, red-excess derivative, gloss, texture, mask extent) either
drowned in gum and lip or located the wrong boundary. So height is measured twice by operators that
share no input. The first is the contiguous enamel run: from our own incisal row, walk up the column
while enamel is contiguous, and stop where it stops. The second is the width between two embrasure
contacts multiplied by a published height-to-width ratio for the tooth's class. The two agree to a
median of 0.41 mm on 6 of 7 teeth, with two of those six flagged because more than a third of
their margin columns are carried by the anatomy curve rather than measured. A tooth where they disagree by more than the paper's own spread
is flagged, never corrected.

## Inputs, and why they are independent

| Estimate | Inputs | Ink |
|---|---|---|
| Primary: contiguous enamel run | enamel mask on the inpainted photograph, incisal row from that mask, per-tooth scallop margin | none |
| Cross-check: width x paper ratio | embrasure contact positions on the inpainted photograph, published height/width ratio, contact-position error | none |

The two share no measurement: the primary never looks at a contact, the cross-check never looks at
a margin. Both run on the photograph with the ink removed (his strokes are inpainted out before
either runs), and the upper/lower arch label is taken photometrically (the mouth opening beyond the
incisal edge is dark), which agrees with his ink on 7 of the 8 plates that carry a verdict.

## Results

Apparent millimetres, each plate's own central-based scale. Primary minus cross-check.

| Plate | Span | Width | Class | Primary | Cross-check | Diff |
|---|---|---|---|---|---|---|
| c4278a6f | x260-594 | 8.66 mm | 1 | 8.96 | 9.76 +-1.78 | -0.80 FLAG |
| c4278a6f | x594-922 | 8.50 mm | 1 | 9.75 | 9.58 +-1.77 | +0.17 |
| ex5x | x267-593 | 8.52 mm | 1 | 9.01 | 9.60 +-1.59 | -0.59 |
| ex5x | x593-924 | 8.65 mm | 1 | 9.52 | 9.74 +-1.60 | -0.22 |
| ex6x | x260-594 | 8.66 mm | 1 | 8.97 | 9.76 +-1.78 | -0.79 FLAG |
| ex6x | x594-922 | 8.50 mm | 1 | 9.72 | 9.58 +-1.77 | +0.14 |
| 3ec67f9a | x146-319 | 7.34 mm | 4 | 3.44 | 7.68 +-2.18 | -4.24 FLAGGED |

Six of seven inside the paper spread; median -0.41 mm; range -0.80 to +0.17. The two FLAG teeth are
flagged on the carried-columns rule in the margin section below, not on the spread: their primary
heights are inside the paper spread but more than a third of their margin columns are carried by
the curve. With a free zenith the same six teeth gave a median of -0.23 mm and neither flag; the
constrained zenith is the honest number and it costs 0.37 and 0.31 mm on those two teeth. Per class: class 1 n=6, class 4 n=1. There is no lateral and no canine in the
measured set, because every plate whose contacts survive is a midline view, so six centrals agreeing
is not six teeth across three classes.

3ec67f9a is flagged and stays flagged. Its contiguous height is 81 px on a 173 px width, a ratio of
0.468 that no crown has, and its incisal row is condemned independently by the arch-curve residual
(101 px median). Two independent reasons, neither corrected with a third operator.

## How a span becomes a class

Class is the paper class whose apparent width is nearest (Kokich 1999/2006 apparent-width bands;
widths and ratios from Perez 2019). The resulting width ladder is then checked against the paper's
apparent-width ratios, lateral 0.62 of the central and canine 0.51, before the class is used. A span
that does not fit the ladder is flagged rather than assigned, because one missing contact shifts
every class to its right and every derived height with it, while the primary height stays correct,
and that failure would be misread as a measurement error.

On c4278a6f the two spans are 8.66 and 8.50 mm, ladder positions 1.00 and 0.98, both centrals. No
tooth in the measured set was shifted by a missing contact.

## The papers disagree, and the disagreement is bigger than our agreement

| Class | Height/width, Nature 2018 (n=2304 teeth) | Height/width, Perez 2019 | Bound used |
|---|---|---|---|
| Central | 1.082 (W/H 92.4%) | 1.127 (9.67/8.58) | 1.08 to 1.13 |
| Lateral | 1.147 (W/H 87.2%) | 1.214 (8.12/6.69) | 1.15 to 1.21 |
| Canine | 1.114 (W/H 89.8%) | 1.187 (9.13/7.69) | 1.11 to 1.19 |

Sources: https://www.nature.com/articles/s41598-018-36770-w (cross-sectional, 384 subjects) and the
values already carried in `priors-and-methods.md`. The two differ by about 4 percent on the central,
which is larger than the primary-versus-cross-check difference on four of the six central teeth.

The ratio measured on these plates, leave-one-plate-out, is 1.072, 1.078 and 1.087: it sits at the
Nature end of the bound, not at Perez. Held-out prediction errors are 7, 24 and 21 px against paper
spreads of 61 to 69 px. On 3ec67f9a the learned ratio fails exactly as the paper ratio does (107 px
against 100), which locates that failure in the plate rather than in the ratio.

## What is unmeasured, and left unmeasured

- Gloss (specular) as a per-tooth height: unmeasured on 7 of 7 teeth. Specular covers 2 to 14
  percent of a tooth's columns on every one, so a per-tooth height from it would be noise. Left
  unmeasured rather than filled from another operator.
- Texture as a per-tooth height: measured, and wrong. It reads 101 to 121 px against a derived 358
  to 376 px, short by 6.5 mm median on 7 of 7, because it fires near the incisal edge. This
  supersedes the earlier pooled texture figure of 5.35 to 8.62 mm, which came from a scallop fit
  over all columns rather than per tooth.
- Six plates give no width at all, named: 36e79a73 and ec39b78c yield one contact each; e1618ec4 and
  aff43226 are below the resolution floor and yield fewer than two; ex4 and ex3 carry no annotation.
- Laterals and canines: none measured anywhere.

## Measured negatives, kept as negatives

1. **Global red-excess threshold** for the cervical end: 0 usable columns at 18, 25, 32 and 45 on
   c4278a6f, because plate-wide red excess has median 26 and 90th percentile 55.
2. **Steepest fall of red excess inside a paper window**: 13.34 mm median over 8 plates; with an
   anatomy check 31.07 mm, because the check also passes at lip and skin; inside the mask's own
   extent 13.61 mm.
3. **Red-excess stop on the contiguous run**: red excess has two maxima in every column, one at the
   translucent incisal third and one at the gum, so a per-column threshold fires 8 to 12 px above
   the incisal edge on five of six teeth. The signal was asked a question it can answer in two
   places. Contiguity has to carry the run.
4. **Texture alone**: 8 of 8 plates, 41 to 48 invented contacts of about 60 reported, 5.35 to
   8.62 mm, worst at 3ec67f9a 28.95 mm and aff43226 30.79 mm.
5. **Sliding-window specular density**: fires 8 of 8 and locates the wrong boundary at 9.19 mm
   median with 27 to 29 invented of 35 to 37 reported. Recorded and not tuned further.
6. **Grown mask**: shrinks enamel; contact recall 6 of 13 with 10 invented.
7. **Darkness at his own strokes**: a dark run of 0.00 to 1.00 of crown height at 11 contacts, so
   darkness locates about half of them. Kept as a 0.3 weight, never a requirement.
8. **Arch-curve gate on the incisal**: a plate-level alarm, not a tooth check. A reweighted cubic
   plus three times the plate's residual MAD leaves 2 to 10 percent of columns off the curve on the
   six good teeth with median residual 0.15 to 0.35 mm but p95 of 38 to 78 px, because three or
   four teeth do not lie on one cubic at this framing. It does condemn 3ec67f9a at 101 px.

## Demotions, stated where the number appears

- **The 0.24 mm cervical number is not ink-free.** Its transition is photometric but every search
  window's x span comes from one of his cyan arc components, and the arch comes from where his cyan
  sits. It is a photometric measurement inside an ink-chosen window that has never been shown to
  work without his ink, and it was previously presented as validated ink-free. Demoted.
- **Normalising the specular level barely moved anything.** The absolute 135 was already a 1 to 2
  grey-level margin on these plates, so taking thresholds from each plate's own enamel core
  percentile changed little: 1.1 to 3.8 grey levels per plate. The blindness was contiguity
  rejecting patchy gloss, not the level. Anyone reading this later will assume the opposite, which
  is why it is written here.
- **His gingival line is not a height reference.** On ex5x he drew his own gingival line, so the
  mask top was measured against it per column: the mask top sits a median 0.81 mm above it on the
  left central (n=327, p10 +0.37, p90 +1.43) and 1.20 mm above it on the right central (n=311, p10
  +0.50, p90 +1.98). His line is the free gingival margin; the crown's cervical margin lies about a
  millimetre under it, the same anatomy recorded when the pink scallop measured +2.40 mm above the
  cervical line. A height measured to his line would be short by 0.8 to 1.2 mm.
- **The reference and the truth are not the same object.** His blue and black strokes bracket an
  embrasure, 1.3 to 1.8 mm apart, so a span between two of his strokes is an embrasure and not a
  tooth. An earlier width of 5.39 mm came from that misreading. It also means the contact precision
  figure of 9 of 14 undercounts real contacts wherever our stroke filter missed a stroke he drew.

## The margin edge in a picture

The top edge of a drawn contour is the mask's contiguous end, which is the cervical margin and sits
under the gum by the amount above. It is drawn as a per-tooth scallop, y = yz + a|x-xz|^p with a>0
so both ends dip, fitted to confident columns only with the outer 8 percent of each tooth excluded.
The zenith is not free: it is fixed at 0.375 of the width from the distal contact (Chu 2009 puts the
central zenith 1 mm distal of the axis, 0.384 of width from the distal contact) and only the
exponent and the amplitude are fitted.

The constraint identifies which way distal runs in these frames rather than us assuming it. With
distal leftward all six good teeth accept the fit; with distal rightward the fit is impossible on
all three teeth that would need it, because no positive amplitude exists when the measured minimum
is on the other side. So the three teeth that looked like a zenith at 0.10 to 0.14 of width were
the mirrored case.

Residual on confident columns before then after the constraint: 3.7 then 2.4 px (c4278a6f
x260-594), 8.6 then 8.5, 8.3 then 9.5 (the one tooth where it worsens), 10.3 then 9.3, 4.3 then
1.9, 8.7 then 8.6; 72.6 px unchanged on 3ec67f9a where the constraint is rejected outright.

Columns carried by the curve rather than measured: 8, 8, 9 and 12 percent on four teeth, 44 percent
on ex6x x260-594 and 53 percent on c4278a6f x260-594. Those two cross the third-of-the-columns
line and are flagged: on them the measured margin does not descend to the papilla as fast as the
paper's zenith requires, so the curve is carrying the measurement and the photograph is decoration.
They are flagged, not corrected, and the threshold was not tuned to hide them. Nothing in any
render is drawn as a measured gingival margin.

## The cervical check, and why it is not the validation

The cervical work is kept as an independent check on the plates where the gloss operator fires, but
its weight has to be stated with its column counts. The normalised per-plate specular run gives:

| Plate | Specular columns | Kept after the scallop curve | Columns carrying his cyan | Median cervical offset | Worst |
|---|---|---|---|---|---|
| c4278a6f | 60 | 0 | 5 | 0.89 mm | 2.34 mm |
| ex5x | 122 | 66 | 6 | 2.93 mm | 5.35 mm |
| ex6x | 61 | 0 | 9 | 1.29 mm | 2.37 mm |
| 3ec67f9a | 109 | 60 | 190 | 43.90 mm | 47.22 mm |
| 36e79a73, ec39b78c, e1618ec4, aff43226 | 0 | 0 | - | unmeasured | - |

So the cervical check rests on 5, 6 and 9 columns on the three usable plates, and 190 on a plate
where the operator is gross by 43.90 mm. It is not evidence of millimetre accuracy on the cervical
end and it is not what validates the height. What validates the height is the two independent
estimates above, and the cervical numbers are reported because leaving them out would imply the
cervical end had been solved.

## The margin when the mask cannot see it: the contralateral tooth

On every usable central the enamel run fails at both ends, 52 to 53 columns of 329 to 335 (15 to
16 per cent), where the mask merges enamel with the papilla. The earlier version carried those
columns with the paper scallop, which is a shape and not a measurement. The substitution instead
takes the partner across the midline: for a tooth T with a partner P sharing the midline contact,
T's margin at fraction f of its width from that contact is P's measured margin at the same
fraction, scaled by w_T/w_P. Per column the order is T measured, then P mirrored, then the paper
scallop, and every column carries its label, so the render can say measured, mirrored or paper and
never draws a stroke that came from nothing. This is what a dentist does when one side of a central
is unreadable, and it rests on the maxillary centrals being a near mirror pair.

| Plate | Span | Width | Class | H drawn | H, same estimator as before | Paper cross-check | Diff | Columns measured / mirrored / paper | Fit residual | p |
|---|---|---|---|---|---|---|---|---|---|---|
| c4278a6f | 260-594 | 8.66 mm | 1 | 9.20 mm | 9.46 mm | 9.76 +-1.78 | -0.56 | 262 / 20 / 53 | 4.5 px | 1.0 |
| c4278a6f | 594-922 | 8.50 mm | 1 | 9.96 mm | 9.80 mm | 9.58 +-1.77 | +0.38 | 275 / 2 / 52 | 8.5 px | 3.0 |
| ex5x | 267-593 | 8.52 mm | 1 | 9.03 mm | 9.17 mm | 9.60 +-1.59 | -0.57 | 242 / 33 / 52 | 9.0 px | 1.3 |
| ex5x | 593-924 | 8.65 mm | 1 | 9.79 mm | 9.61 mm | 9.74 +-1.60 | +0.05 | 266 / 14 / 52 | 10.1 px | 3.0 |
| ex6x | 260-594 | 8.66 mm | 1 | 9.22 mm | 9.44 mm | 9.76 +-1.78 | -0.54 | 258 / 24 / 53 | 3.4 px | 1.4 |
| ex6x | 594-922 | 8.50 mm | 1 | 9.97 mm | 9.80 mm | 9.58 +-1.77 | +0.39 | 277 / 0 / 52 | 8.6 px | 3.0 |
| 3ec67f9a | 146-319 | 7.30 mm | 4 | 3.44 mm | 3.44 mm | 7.7 +-2.18 | -4.2 FLAGGED | constrained fit failed, own curve kept | - | - |

The height change from the substitution, read with the estimator unchanged (median of the
per-column margin height over the supported columns), is 0.00 mm on six teeth and -0.06 mm on
3ec67f9a. The substitution changed what the contour is anchored on, not the height: the mirrored
columns are 0 to 33 of 335, and the median does not move for that. What it removes is the paper
scallop over 15 to 16 per cent of each tooth.

The drawn contour is the scallop fitted to that substituted support, zenith fixed at 0.375 of the
width from the distal contact inside Chu 2009's 0.30 to 0.45 band, exponent fitted. Its median
residual against the measured and mirrored columns is 3.4 to 10.1 px (0.09 to 0.26 mm). The height
in the "H drawn" column is read off that same curve, which is why it differs from the estimator
above by up to 0.26 mm: the bar on the render is drawn at the column whose margin height is the
reported median, so the bar's top lands on the drawn margin. Six of the seven teeth sit inside the
paper spread; the diff median is -21 px, -0.54 mm, against the -11 px of the pre-substitution run.

3ec67f9a is the exception and stays flagged. Its substituted support is 141 measured plus 7 mirrored
columns on a 7.30 mm span, the constrained fit returns nothing on it, and it keeps its own margin at
3.44 mm against a paper cross-check of 7.7 +-2.18 mm. It is not corrected and it is not in the pooled
statement.

The substitution gives the pair a check it did not have before. A near mirror pair should read a near
mirror height, and the pairs read 9.20 against 9.96, 9.03 against 9.79, and 9.22 against 9.97, so
the left tooth of each pair reads 0.76 to 0.78 mm shorter.

That repetition is a repeatability result, not three cases. c4278a6f, ex5x and ex6x are one mouth
processed three ways, so the sample here is n = 1 mouth and 3 processing paths, not n = 3 patients
and not three independent observations of an asymmetry. What it says is that the estimator returns
the same pair gap to within 0.02 mm through three different plates of the same mouth, which is the
stronger claim of the two, and it says nothing about how common that gap is. The paper cross-check
for the same pairs reads 9.76 against 9.58, a 0.18 mm asymmetry, and the plate does show the left
central's gingiva sitting more coronally, so the gap is in the photograph rather than introduced by
the mirror. It is flagged and not corrected, it is not evidence about any other mouth, and it is the
strongest reason not to take either member of a pair as the reference for the other's height.

Checked against the photograph rather than against another model: on four columns of c4278a6f the
drawn margin row sits within 3 to 5 px (0.08 to 0.13 mm) of the saturation midpoint between the gum
median and the enamel median for that column. `script/cervical_probe.py` holds the two probes tried,
one differential and one fixed-threshold; the fixed-threshold probe disagreed by 0.5 to 3 mm and is
demoted for the reason the absolute-threshold cervical figure was demoted, so the probe is a check on
four columns, not a calibration.

What the substitution does not do: it cannot recover a margin neither partner shows, it assumes a
mirror pair (true for the centrals, not for laterals or canines, which is why it is only built when
two spans share the midline contact), and it fills a mask failure with a labelled neighbour instead
of fixing the mask.

## Hold-out: five phone photographs of one smile

Five photographs of the same person's smile, phone camera, 960 x 1280, no ink, no known-size object,
different angles and distances. Nothing was tuned on them; the chain ran as it stands.

| Photo | What the photograph shows | Chain result |
|---|---|---|
| 1 | near frontal, close, lips partly covering the crowns, a band of lower incisors visible | refused: no embrasure pair found |
| 2 | frontal, mouth open, upper anteriors visible, shot slightly from below | two candidates 21 px apart, excluded under the 40 px resolution floor |
| 3 | three-quarter, face turned, teeth seen at an angle | refused: no embrasure pair found |
| 4 | oblique from the side, a narrow band of teeth | refused: no embrasure pair found |
| 5 | frontal, upper lip covering most of the crowns | refused: no embrasure pair found |

Five of five refused, and the refusals are correct. A crown height needs the cervical margin and the
incisal edge on the same tooth; in all five the upper lip covers the cervical margin, so what is
photographed is a smile and not a crown. The one span the locator did return, 21 px, is under the
40 px resolution floor and is not a tooth; the floor used to be applied only when a millimetre scale
existed, so on an uncalibrated photograph a 21 px span was reported as a tooth. It now applies
always, which changes nothing on the reference plates, whose narrowest span is 173 px.

Three things break before the height does, and each is worth naming:

1. The arch label. It is read from the ink on the reference plates, and these photographs have no
   ink, so the arch came back unknown on all five. On an unknown arch the margin is walked as an
   upper arch, and for a photograph taken from below that is the wrong direction: the incisal edge
   is the near surface and the cervical margin the far one, so the walk starts at the far boundary
   and runs away from the tooth. This is the inversion to expect first, and it is structural rather
   than a threshold.
2. The enamel mask on skin. Enamel covers 25 to 40 per cent of the frame on these portraits, which
   is not enamel; under phone light on skin and lips the operator is over-inclusive to the point
   where its coverage says nothing. The reference plates are close-ups with the mouth filling the
   frame, and that is the regime the thresholds were set in.
3. Scale. An individual crown is roughly 40 to 50 px wide at this framing, and the embrasure the
   locator resolves is a few px. The locator returned two candidates on one frame and none on the
   other four, which is the operator saying the teeth are too small to place contacts on.

Foreshortening cannot be assessed on any of the five, because no tooth was measured: the ratio test
(height over width against the paper 1.127) needs a width and a height on the same tooth. What can be
said is the rule for the next set: a photograph is frontal enough to measure only if the incisal edge
and the cervical margin are both visible on the same tooth and the crown fills enough of the frame to
clear the 40 px floor, and the ratio is then the test of whether the view was square on. Nothing here
is evidence against the chain on close-up plates; it is evidence that a phone selfie is a different
problem, and that the first thing to build for it is arch and orientation, not a better margin.

## What a refusal says, and what the regime is

The honest headline of the hold-out: the chain works in the regime its thresholds were set in, which is
a close-up where the mouth fills the frame and the gum is visible, and it refuses outside that regime.
That is a limitation, and it is better stated as one than discovered by a patient.

A refusal is part of the product, so it is written the way it would be said across a chair. Not "no
pair of embrasures found" but what is missing and what to do about it:

- teeth too small in the frame: "This is a photograph of a face, not of a mouth: at this distance the
  teeth are too small for me to place the embrasures between them, and I would rather say that than
  guess." What to do: move in until the front teeth fill the frame, keep the camera square on, lift the
  lip clear of the gum.
- the arch cannot be read: "usable for design, not for measurement: I cannot tell whether this is the
  upper or the lower arch, and a margin drawn the wrong way round is worse than no margin." What to do:
  shoot the smile square on with the upper teeth and the lip line both in frame.
- the cervical margin is not in the frame: "usable for design, not for measurement: the cervical margin
  is not in the frame, so what is photographed is a smile and not a crown." What to do: shoot again with
  the lip lifted clear of the gum.

So a photograph has a role, and the API says which one it can serve and why: `measure`, `design` or
`none`. A design-only photograph is not a failure, it is half the input, which is how a smile design
actually works: a retracted or lip-lifted frontal for measurement, a smile photograph for design. The
page says that plainly instead of showing an error.

Unknown arch now refuses rather than defaulting. The arch used to be read from the ink on the reference
plates and to default to upper when there was no ink, which on a view from below walks the margin away
from the tooth and draws a confident line in the gum. Until the arch can be read reliably from the
incisal curve and the lip line, unknown means no margin is drawn and the tooth keeps its width and its
span only.

## Resolution floor

A tooth span under about 40 px cannot represent 0.3 mm. e1618ec4 and aff43226 fail it and stay in
the set only as labelled below-floor cases.

## Reproduce

`script/final_inv.py` produces the table (writes `/tmp/final_inv.json`), `script/margin_scallop.py`
is the per-tooth margin, `script/lopo_inv.py` the leave-one-plate-out ratio, `script/arch_gate.py`
the plate-level incisal alarm, `script/render_tooth.py` the ink-free render, which reads its numbers
from the same JSON rather than recomputing them. One row set, one number.

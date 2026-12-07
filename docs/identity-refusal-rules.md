# Identity refusal rules, written before they are coded

2026-12-07. Four rules for the finder-refusal change. Every number here is marked **chosen, not derived** unless a frame
supports it, and the one frame that does is named. Nothing in this file is implemented yet; it is the specification the
Thursday change is written against, so the numbers cannot drift while the code is written.

## Rule 1: a crown claimed twice refuses both

Two contours that claim one crown both refuse. Not the weaker one: if the app cannot tell which contour is right, keeping
either is a guess, and a guess that prints is the defect this work exists to stop.

A pair double-claims when **either** holds:

- both anchors fall inside the same detected crown box, or
- the two contour polygons overlap with an intersection-over-union of **0.30 or more** (**chosen, not derived**).

Why 0.30: adjacent crowns in a frontal photo touch at the contact but do not cover each other, so a genuine pair of neighbours
sits far below it, while two contours drawn on one crown sit far above it. The one measured data point is clinical-sample,
where the two anchors sit **44 px apart on one pointed crown** and the overlap is therefore near total. 0.30 is set well below
that and well above neighbours; no frame in the set brackets it from below yet, which is why it is marked chosen.

## Rule 2: a contour past the end of the row refuses

A contour whose anchor has no crown under it refuses. out1's 23 sits at x 849 over the dark retromolar gap.

The test has two parts, and refusing needs **both** to fail:

- the anchor lies inside a detected crown box, or
- the window around the anchor (half a central width across) is at least **25% tooth-coloured pixels** (**chosen, not
  derived**), where tooth-coloured means enamel luminance above the frame's own gum-and-lip baseline, measured on that frame
  rather than against a fixed number.

Why 25%: an anchor on a crown lands on enamel for most of that window; an anchor in the retromolar gap lands on dark mucosa
for nearly all of it. 25% leaves room for a shadowed or specular crown without letting a gap through. Chosen, not derived.

## Rule 3: a contour is named by the crown it overlaps, not by its slot

Each contour takes its FDI name from the crown it overlaps. Overlap with the wrong crown changes the name or refuses; it never
keeps the positional name. On out1 this is the concrete case: the contour named 22 is centred on the canine (anchor 797, the
canine's centre to the pixel, 65 px or 0.59 of a central width right of the lateral it is named for), so under this rule it is
either the canine's contour or it refuses, and it cannot stay "22".

This is the rule that makes the naming independent of position. It cannot place a contour that is in the wrong place; it can
only stop the wrong name reaching a surface, which is what the frame shows it must do.

## Rule 4: the refusal reason may not lie

out1's 22 and 23 were refused as "unverified" when the cause was misplacement, and nothing on the page or in the export could
say so. The cause is recorded separately from the wording, so the fixtures and the export carry the truth while the
dentist-facing sentence stays "can't confirm identity" (an unusual mouth is not a broken app).

Cause codes:

- `misplaced_on_other_crown`: the anchor lies on a crown, but not the one the name implies
- `no_crown_under_anchor`: nothing crown-like under the anchor (Rule 2)
- `double_claimed`: another contour claims the same crown (Rule 1)
- `not_detected`: no contour at all for the position
- `outline_mismatch`: the contour is on the right crown but does not match the proposal, which is today's "unverified"

## What each permanent fixture expects

**out1**, `image-b073d815.jpg`, 1280x824: refused teeth 22 and 23, with cause codes `misplaced_on_other_crown` for 22 (on the
canine) and `no_crown_under_anchor` for 23 (over the retromolar gap). Recorded as refused correctly, placement still wrong.

**clinical-sample.png**: 22 and 23 both refused with `double_claimed`, and **no "48%" on any surface**; that check is
output-level and OCRs the rendered report for the number. The frame also pins the count gate: resolver and grade line say 7,
the per-tooth table says 6, and the two must agree or the case refuses.

## The claim this work supports, kept narrow

Two frames, two failure routes on the right side. That says the right side is fragile. It does not say how often, and it is not
a rate. The double-claim rule stops one route to a wrong number; it does not fix identification. Repairing the finder so the
lateral gets a contour of its own is the next piece of work, after the two must-haves pass.

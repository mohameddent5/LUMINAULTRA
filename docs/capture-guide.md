# Guided, locked capture (batch 12, Dec 1)

The camera screen no longer takes a photo whenever the button is pressed. It shows one instruction at a time until
every capture condition holds together for a steady window, and then it takes the photo by itself. Detection and the
design only run on photos that came through this screen. A photo chosen from the phone is still accepted through the
old path, and every surface that uses it says it was not captured under the guide.

What this buys: the conditions a photo is taken under are narrower and known. What it does not buy: identical numbers.
Two sessions will still differ. The screen, the report and this document say so.

## The gates

All limits are our own engineering choices. They are not clinical thresholds and they were not tuned on the locked set.
`GUIDE_VERSION` (currently `guide-1`) is stored with every capture, so a later change to a limit is visible in the stored
record instead of silently rewriting old captures.

| Gate | Limit | Where it comes from |
| --- | --- | --- |
| Face found | pose reliability >= 0.50 | face mesh, same as the measurement grade |
| Whole face in frame | no tracked face point within 2% of any frame edge | landmarks 10, 152, 234, 454, 61, 291, 33, 263 |
| Distance | mouth outer width 12% to 50% of the frame width | landmarks 61 and 291 |
| Centred | mouth centre within 12% of the middle horizontally, between 25% and 75% vertically | landmarks 61, 291, 13, 14 |
| Head straight | yaw <= 5 deg, pitch <= 10 deg, roll <= 6 deg, and the two pose readings within 8 deg of each other (allowance grows with the turn) | the landmarker's own facial transformation matrix, cross-checked against the mesh geometry (cheek asymmetry, eye line with the frame aspect ratio). Pitch is looser than yaw: the measurement grade allows 10 and holding a phone forces some pitch |
| Brightness | mean luma of the mouth area 70 to 195 of 255 | pixels of the frozen frame |
| Glare and crushed shadow | pixels at 250+ <= 1%, pixels at 5 or below <= 2% | same |
| Even light | left/right mean difference <= 25% of the mean | same |
| Holding still | mouth centre moved <= 0.6% of the face width over the last half second, and mouth width swung <= 3% | face landmarks (61, 291, 234, 454), scale-invariant |
| Sharp | focus >= 6 **or** edge energy >= 8 (both x1000, normalised by mean luma squared) | same |
| Teeth showing | inner lip opening >= 10% of the inner mouth width | landmarks 13, 14, 78, 308 |

The shutter fires when all ten hold for 1200 ms, at least 6 passing frames, with the mouth moving less than 2% of the
face width between passing frames. A failing gate, a moving mouth or a single soft frame restarts the window. After a
capture there is a 1.5 s cooldown.

The head-turn sign convention for a session shot (which way is "10 degrees to the patient's left") is not verified on a
phone. The cues are written so they never depend on it: they say "turn a little more" or "back toward the camera".

## The sharp and head-straight fix (batch 13, Dec 1)

Mohamed reported on his phone that "head straight" and "sharp" never passed. Both were real bugs, found by measuring
real frames through the same code path (a real photo and a real video fed to the browser as a fake camera):

| Frame | yaw / pitch / roll (deg) | focus | edge energy |
| --- | --- | --- | --- |
| sharp photo, 480x640 | -2.7 / -6.1 / -0.2 | 24.2 | 28.9 |
| low-resolution video, 540x960 | -1.5 / -3.2 / -0.1 | 2.9 | 10.6 |
| still frame, 720x768 | -10.8 / 15.0 / 1.5 | 8.2 | 9.8 |
| blurred copy of the sharp photo | -2.5 / -2.5 / 0.0 | 0.3 | 4.3 |

- **Head straight** used a pitch anchor that assumed every face puts the nose tip at 45% of the eye-to-chin span. Real
  faces are not that, so pitch carried a per-person offset of several degrees and the 6 deg limit refused a straight
  head. It now uses the landmarker's own transformation matrix, which is zero-centred, and cross-checks it against the
  mesh geometry: when the two disagree the frame is refused rather than averaged. The mesh roll also ignored the frame
  aspect ratio, which is why a level head could read several degrees off; the cross-check now applies it.
- **Sharp** measured Laplacian variance with a fixed threshold of 60 on a crop whose size depends on the phone's video
  resolution. The same mouth reads a different number on a 720p and a 1080p front camera, so the gate failed on
  resolution rather than focus. It now measures two focus numbers, both normalised by mean luma squared, on a crop
  capped at 480 px wide: Laplacian focus and Tenengrad edge energy. One of the two passing is enough, so a device where
  one measure behaves oddly is not locked out, and the blurred frame above fails both by a wide margin.
- A "holding still" gate was added: a moving frame is refused even when it looks sharp.

Every gate now carries its measured value against its limit, shown in the details panel under "Measured values" and in
the debug line, so a phone that still refuses can be diagnosed from a screenshot.

## Holding still, redesigned (batch 15, Dec 1)

On his phone, with the phone on a stand and nothing moving, the hold gate still failed. The measure was the cause, not
the user: it compared whole mouth-crop pixels between frames, so it saw sensor noise, video-compression noise,
auto-exposure drift and blinking, and it compared crops whose pixel size changes as the mouth moves closer or further.
Nothing about that measures whether the mouth moved relative to the face.

It now measures the face landmarks instead: over a window of seven samples (about half a second) it takes the mouth
centre's mean deviation from its own median, divided by the face width, and the swing in mouth width as a share of
itself. Both are relative and scale-invariant, so the distance from the camera, the video resolution and the crop size
drop out, and background movement and exposure changes are not in the measurement at all. The pixel frame-difference is
still computed, but only as a diagnostic in the stored record; it no longer gates anything.

Measured in a real browser with real video as the camera:
- phone on a stand (two different still videos): mouth moved **0.00%** of face width, width swing 0.0%, gate passes.
- a real video with natural movement of the face: **0.54%**, gate passes (limit 0.6%).
- a mouth wobbling beyond the limit: refused (unit test on the tracker and the gate).

## Flicker (batch 14, Dec 1)

On his phone Mohamed saw the "holding still" gate flicker and glitch. The cause is the one every live gate has: a single
frame is noisy (sensor noise, video compression, a landmark that jumps), and a hard threshold on a raw per-frame number
crosses back and forth many times a second. Three layers now stop that, none of them by loosening a limit:

1. **Smoothing.** Every number the gates see (pose angles, mouth width and centre, teeth opening, luma statistics,
   focus, edge energy) goes through an exponential moving average with alpha 0.4, which settles in about a third of a
   second. The frame-to-frame change uses the **median of the last five frames** instead, because a single spike is
   exactly what it must ignore.
2. **Hysteresis in time.** A gate that is passing only starts failing after 4 consecutive failing readings; a failing
   gate only starts passing after 2 consecutive passing ones (about 0.35 s and 0.2 s at the live rate).
3. **Dropout tolerance in the shutter.** A gate that blips pauses the hold instead of throwing it away: the hold only
   restarts when the failure lasts longer than 400 ms. The cue text is held for at least 450 ms so it cannot flicker.

Measured in a real browser, sampling the dots and the status every 250 ms for 8 s: **0 state changes and 1 distinct
state** on a real moving video (the shutter stayed locked on "Hold still"), and **0 changes / 1 state** on a still video.
A deliberately moving frame is still refused, and the sharp photo still captures by itself.

One consequence, stated because it is visible in the stored record: because a brief crossing is tolerated, a capture can
land while the instantaneous frame change is just above the limit. The stored line reports it as the median of the last
five frames, which is what the gate actually judged.

## What is stored with a capture

`guide` version, time, yaw/pitch/roll and pose reliability, mouth width as a share of the frame, mouth centre, mean luma,
clipped high and low shares, side asymmetry, sharpness, teeth-show ratio, the session shot name. It goes into the patient
archive record (`capture.guide`) and into the dentist report line, and it is what a later repeatability report needs to
say whether two captures were taken under comparable conditions.

## Session mode

Step 2 has a Guided session panel. Enter a subject code, the phones and the lights; the plan is every phone x every
light x three head turns (straight on, about 10 degrees each way), named per the clinic protocol
(`S01_phone-a_L1_yaw0`). Each shot opens the guided camera with that shot's target head turn and its name on screen;
the reading is recorded against the shot it was taken for. The end of the session gives the repeatability report for
that one mouth and a CSV for `script/agreement-stats.mjs`.

The report gives, per metric (upper tooth count, incisal cant, dental midline, gum show): median, range, SD, CV, a
verdict against the repeatability budget targets (count must not move, cant range within 3.0 deg, ratios within 5% CV),
and the mean range when only the phone, only the light or only the head turn changed. One mouth gives within-subject
repeatability only; it says nothing about accuracy, and ICC or Bland-Altman need three or more subjects.

## Manual tracing and the caliper

A guided capture needs no tracing: the design and the measurements are automatic and the Tracing tab says so. The tab
stays reachable, with its adjust and undo log, for a photo that needs a hand correction. The caliper width stays an
optional step in the Report tab; without it the values are pixels and percent of a central width, never mm.

## What is tested and what is not

Tested (`npm run test:guide`, `npm run test:session`): every gate passes and fails on the inputs it should, the cue
order, the target head turn, the shutter lock (hold window, restart on a failed gate, restart on movement, single fire,
cooldown), the luma statistics, the stored conditions, the matrix pose decomposition (level face reads zero, a 12 deg
yaw reads 12), the pose cross-check (a disagreement is refused, not averaged), and synthetic condition sweeps on a drawn
mouth area: blur is refused as soft, a dark frame as too dark, a blown frame as too bright, a specular patch as glare,
one shaded side as uneven light.

Measured end to end in a real browser with a real photo and a real video as the camera feed: the sharp photo now
passes all eleven gates and captures by itself (stored: yaw -2.7, pitch -6.1, roll -0.3, focus 24.5, edge energy 29.2),
and a blurred copy of the same frame passes ten gates and is refused on sharpness only (focus 0.2, edge energy below 8).

Not tested: a real phone camera (front camera, real room light, sensor noise). The gate has not been run against real captures, so the limits are
unverified in practice, and no repeat spread from real guided captures exists yet. That needs Mohamed (or a colleague)
to shoot one session on a phone; the panel produces the report from that session directly.

## What a photograph must carry, stated as a requirement (2026-12-06)

Measurement needs a mouth region. The mouth region needs either a face or a closed ring of lips.
Colour alone cannot supply it: enamel on a plate is neutral white at lightness 220 and chroma 3.6, and
lit skin on his photographs is equally neutral and brighter, so a colour test taken from the plate
takes his forehead on four frames of five. What separates enamel from lit skin is not colour, it is
being inside a mouth.

Measured on his eight photographs and one plate:

    face landmarks (Face Mesh)   3 of 8: image-de2975e7, image-5a6a0b05, image-d3384b8b
    lips as the aperture         1 of 8: image-de2975e7
    either route                 3 of 8
    neither                      image-0affac0a, image-b78b9292, image-e8bf96e4,
                                 image-c8ec4373, image-9afee1fd

So the frames he has been sending carry neither a full face nor a closed lip ring, and the refusals are
a capture requirement rather than an algorithm defect. A usable frame carries the whole face and the
lips, and the tooth row inside an open mouth: the wide frame is shot from far enough that the jaw and
both commissures are in the frame, the close frame is shot with the lips retracted and the crowns and
cervical margins visible. A mouth-only crop with the lips out of frame cannot be measured, because
there is nothing in it that says where the mouth is.

The lips route's own numbers, for judging it against the landmark route where both are available:
image-de2975e7 aperture 224-540 x 724-841, aspect 2.70, 1.2 percent of the frame, against the landmark
inner-lip box 207-742 x 707-871, so the two agree on the aperture's left edge and the landmark box runs
120 px wider at the right commissure. The other seven frames are refused with named reasons: the ring
is not closed and the enclosed hole is 0.02 to 0.06 percent of the frame (five frames), the hole is
taller than wide (two frames), or the hole runs to the frame edge and is a shadow under the jaw (one).

## The transport check, and why it is not the cause (2026-12-06)

Every photograph he has sent is 1280 px on its long side and 117 to 223 KB, and the plate we trust is
1280 on its long side at 65 KB, so a messenger's limit and re-encode are real. Tested by taking the
plate, resampling it to a 165 px central (the matched magnification the contrast numbers were taken
at) and re-encoding it:

    lossless PNG        local contrast 7.51   gradient over contrast 0.745
    JPEG q95, 49 KB     7.59   0.766   (2.12 bits per pixel)
    JPEG q80, 23 KB     7.62   0.764   (0.99 bits per pixel, his rate)
    JPEG q63, 16 KB     7.62   0.765   (0.69 bits per pixel)

Contrast does not fall and the locator is unchanged at every level: 131, 296, 461, 567 against the
scaled truth 128, 293, 455. His files carry 0.78 to 1.44 bits per pixel against the plate's 0.70, so
his are less compressed per pixel than the plate we trust. The transport is flagged as provenance, not
as a cause, and `coach.transport()` flags a frame at 1280 on the long side and under 250 KB with the
words to ask for the original.

And a correction the same test forced: measured on the whole frame's brightest 40 percent, which is what
`coach.quality` does with no tooth region, his frames read 4.49, 5.09, 5.75, 5.77, 6.05, 6.79, 10.39 and
11.16 against the plate's 7.51 at matched magnification. Two of his frames are sharper than the plate.
The 5.90 against 2.83 to 4.75 gap was a region mismatch, the plate inside its tooth region against his
frames on their brightest 40 percent, which on his photographs is forehead, cheek and lip. The contrast
cut at 5.0 has no validated separation and does not ship as a threshold.

The app's own camera never passes through a messenger, so this class of failure cannot occur inside the
product, which means the phone is very likely sufficient and what has been diagnosed here is how he
shows me the pictures rather than what his camera can do.

## A mouth region is accepted by what it contains (2026-12-06)

`script/mouth_region.py` validates a candidate region instead of trusting the model that proposed it: it
must hold tooth-coloured pixels covering at least 6 percent of itself, spanning at least 40 percent of
its width, and those pixels must not lie mostly above or below it. A model's confidence is provenance,
not evidence.

    image-de2975e7  landmark box 207-742 x 707-871   refused: 60 percent of the tooth-coloured rows lie above it
                    lips box 224-540 x 724-841       refused: 61 percent lie above it
    image-5a6a0b05  landmark box 379-735 x 683-750   refused: 63 percent lie above it
    image-d3384b8b  landmark box 223-601 x 710-742   refused: 66 percent lie above it

Every candidate region on every frame that has one is refused, which is the honest state: no frame he has
sent yet carries a mouth region this system can validate, and the refusal names the region and the reason.

## Framing requirement: all six anteriors, both canine boundaries

The measurement path reads the tooth boundaries from his strokes. It can only measure the teeth whose
boundaries are in the frame, so a frame has to contain all six upper anteriors with both canine boundaries
inside it, not cropped at the canines. On smile_annotated the seventh boundary sits past the last tooth, which
is exactly the case this rule prevents. Check it the way the transport check is checked: if the outer edge of
either canine is not visible with its contact, the frame is a display crop and not a measurement frame.

Coverage matters and distance does not. The wide frame at 2544 by 3392 measured well and the tightest fit in the
whole set came from a frame with only two boundaries bounded, so the rule is canine to canine inside the frame,
not closeness. This corrects earlier advice that the tight close framing was the right size.

## A known dimension in the frame is what turns pixels into millimetres

An object of known size in the frame is what makes a millimetre a measurement; it fixes scale and nothing else. It says
nothing about what any tooth should measure, and this guide asks the clinician to adopt no standard and no proportion. A
frame that contains such an object can be converted to millimetres by measuring that object. A frame without one can only be
converted by fitting a scale to an assumed profile, which is what the app does now, and that is why the design page calls its
millimetres model estimates rather than measurements.

Every source in this literature that reports millimetres has a known dimension somewhere in the capture, and every source
that reports ratios does not:

- The northeastern Thai study (n 140, natural dentition, front view at 30 cm) placed a metal sphere of known diameter in the
  frame and used it as the reference object. That is how its millimetre figures and its ratios both come with a scale.
- The Korean study (n 60 patients, retracted frontal at 40 cm) standardised to a 1:2 retracted view following the American
  Academy of Cosmetic Dentistry accreditation photography guide, so its scale comes from the standardised magnification
  rather than from an object in the frame.
- The repeatability work on calibrated intraoral photographs (Open Dent J 2017; J Prosthodont Res 2021) used calibrated
  captures, which is what lets it report a marking tolerance in millimetres at all.

Two further capture facts, stated as fact rather than inference because both are published:

- Pose alone moves the papilla. Up to 10 degrees off frontal shifts papilla height by up to 0.5 mm in at least 80 percent of
  cases, and beyond 15 degrees by over 0.5 mm in at least 30 percent. A frame taken at an angle therefore cannot support a
  papilla height claim however good the scale is.
- The published marking tolerance is about 0.5 mm on calibrated photographs, so a difference the app reports inside that band
  should not be presented as a finding. It is within the error of marking the boundary at all.

A photograph with a reference object in it is therefore the single change that would move this system from a fitted scale to
a measured one. That is a statement about the capture, not about the code.

## Which view defines a canine width, and what the literature does and does not say (2026-12-06)

This section exists because four routes failed to put a stable upper canine distal boundary on four frontal smile
photographs. It records what the papers establish, and separately what they do not, so neither statement is made stronger
than the source.

### What the papers do not say

- No paper we found states in words that the upper canine's distal boundary is not reliably visible in a frontal smile
  photograph.
- No paper we found measures a canine's apparent width on a smile photograph against a retracted view of the same patient.
  There is therefore no published error band for that difference, and this guide does not invent one.
- The absence of a stated reason is not evidence of absence. It is an absence.

### What the literature does say: a standard and a convention

The standard is a documentation requirement, not a measurement claim.

- The AACD 2013 Accreditation Photography Guide requires 24 views per clinical case, 12 non-retracted and 12 retracted. The
  retracted set includes "Maxillary anterior in view only - frontal view - 1:1 (1:1.5) magnification". The non-retracted set
  includes the full natural smile, frontal and both laterals. Both sets are required; neither replaces the other.
- The ACE baseline guide calls the retracted frontal view "Useful for smile design".
- The DSD literature requires a three-view set: full face with a wide smile, full face at rest, and a retracted view of the
  full maxillary arch with the teeth apart.

The convention is where widths are measured.

- Coachman and Calamita, QDT 2012, on calibration, verbatim: "The digital ruler can be calibrated over the intraoral
  photograph by measuring the length of one of the central incisors on the cast." The known dimension is taken from outside
  the photograph, from a cast, and the measurement is then made on the retracted intraoral image.
- In the same paper the smile photograph's job is facial reference lines and simulation: teeth images are cropped and placed
  over the smile photograph to correct gingival levels, length and canting. The smile photograph is not where widths are
  measured.

One quantitative fact about display, and it is about display rather than width: Kapagiannidis 2005 (n 203) found premolars
partially visible in more than 80 percent of smiles, displaying more than 65 percent of their clinical crown length. That
supports the point that the canine-to-premolar region is often not fully exposed. It says nothing about mesiodistal width and
must not be read as a width result.

### The sentence this guide will use

Canine mesiodistal width is defined on a retracted view; on a frontal smile photograph it is an estimate, and no published
error band exists for that estimate.

### How this relates to our four failed routes

The standard puts this measurement on a different view. Our attempts on the smile photograph failed for reasons about the
photograph: no stable extremum in a single row, a curved boundary smeared into a slope by horizontal projection, and a colour
region that merges adjacent crowns before the widest row is reached. The two statements agree with each other. Neither proves
the other: the papers do not say the canine is invisible in a smile photograph, and our failures do not establish that no
method could measure it there. What can be said is that we are asking a smile photograph to carry a measurement that the
standard carries on a retracted view.

### The same principle twice

Coachman calibrates from a cast measurement. The Thai study (n 140) placed a metal sphere of known diameter in the frame. Both
are the same move: a known dimension is brought in from outside the photograph. That is why the reference-object section above
describes standard practice rather than a workaround of ours, and why a frame with a reference object in it is the change that
would move this system from a fitted scale to a measured one.

# Capture protocol for the incisal-edge measurement

Written after four attempts at a second signal failed in the noise term rather than the amplitude term. The signal is there:
the embrasure moves grey level by 7 to 9 units, colour by 11 units on the sharpest frame. What swamps it is the enamel's own
appearance, 5 to 6 grey levels and 9.6 colour units, and that is specular highlight and translucency, not sampling. Four
attempts failed the same way, so the next step is the photograph, not a fifth signal.

This protocol exists to be shot, not to be argued with. It is deliberately cheap: the minimal version is a phone, two
diffuse lights and one polarising filter.

## What the protocol has to deliver

1. Specular highlight on enamel suppressed enough that the enamel's own variation falls below the embrasure's signature.
   That is the whole point. Everything else is bookkeeping.
2. A pitch of at least 50 px, which is the pre-registered minimum: the localisation target is 6 per cent of pitch and a
   target below about 3 px is below annotation precision.
3. A labelled scale reference in the frame, so a millimetre value can be printed without assuming a tooth size. Nothing in
   the software invents millimetres; today the central incisor width is an assumption (8.5 mm) and that is a defect.
4. Repeatable geometry, so the same mouth shot twice gives the same numbers.

## Minimum viable version

- Phone or camera on a fixed mount at a fixed distance from the incisal plane. Mark the distance on the bench or use a
  chin rest. Same distance for every frame in the set.
- Two diffuse light sources at roughly 45 degrees left and right, no on-camera flash. Window light plus one diffused LED panel
  is enough if the second is a white wall.
- Linear polarising film over each light, and a linear polarising filter on the lens, rotated until the enamel highlight goes
  dark. This is the single change that matters most. If only one thing is done, do this.
- Lip retractors, cheeks retracted, tongue kept back, enamel air-dried for a few seconds before the shot.
- A scale marker taped to the retractor or held against the teeth: any object of known, labelled size, 5 to 10 mm. Its true
  size must be printed on it; a marker whose size is assumed is not a calibration source.
- A grey card or shade tab in one frame of the set for white balance, then removed.

## Clinic version

Same as above plus: fixed head position in the chair, camera on a bracket at a recorded distance, cross-polarisation built
into the light, and a recorded exposure that keeps enamel out of clipping (check that no enamel pixel is at 255 in any
channel). Record camera, lens, distance, light type and polariser setting with every frame; the set is only comparable if
those are constant.

## Capture acceptance, checked at the time of shooting

- Pitch at least 50 px. Check by measuring one central incisor's width in pixels on the camera.
- No clipped enamel: no pixel on a crown at 255 in any channel.
- No motion blur: the incisal edge is sharp at 100 per cent zoom.
- Trace validity holds when the frame is processed. A frame that fails it is re-shot, not kept and excused.
- The full six anterior teeth are in frame with at least half a crown of margin on each side, so the outer contacts are
  inside the field of view rather than at its edge. The current set fails this on three frames.

## The set

- 20 to 30 frames under the protocol, consented and de-identified, from the practice's own cases.
- Split before looking: a development half and a held-out half. The held-out half is not looked at, not measured and not
  used to choose anything until the final count. Five frames cannot support tuning and neither can a set that has been
  inspected while it was being built.
- Same pipeline, same thresholds, no tuning between the two halves.

## What is compared

- Signal-to-noise of the height signal and of the colour signal under the pre-registered rule, protocol set against the
  current set. If SNR does not rise, the conclusion is that the signal itself is weak and localisation stays assisted-only.
- Contact error in pixels and in per cent of pitch, with the pitch printed for every frame.
- Trace validity per frame, so a frame can be refused as unrunnable rather than scored on the wrong edge.

## Kill criterion

If fewer than half of the protocol frames certify under the unchanged rule, autonomous localisation stays a research track
and the shipped product is "dentist draws, system checks": the gate becomes a quality flag on the dentist's own placement.
This is written before the set is shot, so it cannot be moved afterwards. Adopted by the owner before the set is shot and fixed: it does not move after the set is shot.

## What is not in this protocol

No new signal. No new threshold. No change to the gate. The point of the set is to test whether the measurement conditions
were the limit, and that question is only answerable if nothing else moves at the same time.

## Landmark, v1 (7 Dec 2026)

Every frame captured under this protocol is marked to landmark v1: the incisal embrasure apex - the lowest point of the V in the
incisal edge profile between two adjacent crowns. Full definition, tie-breaks and the not-visible flag are in
docs/open-items.md; the shot card carries only the reminder. The version ID and date go on every frame's output and on every
score. This does not change after marking starts.

## Acceptance line at the time of shooting (added 7 Dec 2026)

The app's own photo check is a capture criterion, not a scoring artefact. A frame is accepted only if the mouth fills enough of
the frame to pass that check: the `mouthVisibility` signal must pass. On face3b it read 0 of frame width, the app answered
"mouth is too small in frame - move closer" and the tooth finder returned nothing, so that frame is not exportable and cannot be
scored against coordinates. Screen for it while shooting, on the device, instead of rejecting the frame afterwards.

## One person, their own mouth

The shooting card the owner follows on the day is `docs/shot-card.md`: one page, five steps, written for a dentist photographing
his own mouth with no assistant. It covers holding the phone still, what to do about light when there is no polarising filter,
retraction single-handed, the acceptance check on the device before moving on, and what to do with a frame that fails. A copy of
that page is placed in the blind pack so nothing has to be assembled on the morning.

The detail behind each step, for whoever runs the set rather than shoots it: fixed distance is the one thing a hand-held phone
cannot give, so the phone is fixed and the person's position is marked; cross-polarisation needs a filter on the lens turned to
minimum sheen and a polarising sheet over the light, and without either the frames are shot anyway and labelled unpolarised,
never pooled with polarised ones; a front camera or a mirror mirrors the frame, which swaps left and right, so such a frame is
named `-mirror` and kept out of the pooled set.

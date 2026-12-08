# Kill criterion for autonomous localisation

Written 8 December 2026, before any frame exists under the capture protocol. This document is frozen at the commit that added it. Nothing in it may be changed after the protocol frames have been seen; a change voids the test and requires a new set, shot independently.

## The question

Can the system place the crown landmarks itself, on a photograph taken under the capture protocol, and stand behind the report it produces without a dentist correcting it?

## The set

The 20 to 30 frames shot under the protocol. Frames used for development are excluded and must be named as such before the run. A held-out subset stays untouched until the final count.

## What certifies, per frame

A frame certifies when all three hold for every design tooth fully inside the frame:

1. The width tier is verified under the existing rule: at least 60 per cent of the contour within 3 px of edge support, and a median distance of 3 px or less. Partial is a lean, not a form, and does not certify.
2. The enamel top is measured rather than null, so a crown height is available in principle.
3. Slot naming is contiguous with no guessed slot: no tooth named past a gap that could not be measured.

A tooth only partly inside the frame is excluded from that frame's score and named in the result.

## The decision

Fewer than half the protocol frames certifying means autonomous localisation stays a research track. It never prints for a patient. The product ships as "dentist draws, system checks", and this is not revisited on this pipeline generation; a future attempt needs a new set and a criterion written before it.

Half or more certifying means localisation may be reported as a research result on this set. It does not follow that it prints for a patient: each patient frame certifies or does not on its own, and the first patient frame is a separate decision made by the project owner.

## The protocol's own test, which is separate

The protocol frames must beat the current image set on the same measure, the fraction of design teeth reaching verified. On clinical-sample that fraction is 2 of 6: 11 and 21 verified, 12 partial, 13, 22 and 23 none. If the protocol frames do not beat it, capture was not the lever and the next step is elsewhere. That is a finding, not a failure of the protocol.

## What is not a criterion

How the pictures look. Any measure computed after the frames have been seen. The number of frames that certify on a subset chosen afterwards.

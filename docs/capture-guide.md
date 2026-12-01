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
| Head straight | yaw <= 5 deg, pitch <= 6 deg, roll <= 6 deg | `estimatePose` from the face mesh (the measurement grade limit is 10 deg; the guide is tighter on purpose) |
| Brightness | mean luma of the mouth area 70 to 195 of 255 | pixels of the frozen frame |
| Glare and crushed shadow | pixels at 250+ <= 1%, pixels at 5 or below <= 2% | same |
| Even light | left/right mean difference <= 18% of the mean | same |
| Sharp | Laplacian variance of the mouth crop >= 60 (crop measured at 320 px wide) | same |
| Teeth showing | inner lip opening >= 10% of the inner mouth width | landmarks 13, 14, 78, 308 |

The shutter fires when all ten hold for 1200 ms, at least 6 passing frames, with the mouth moving less than 2% of the
face width between passing frames. A failing gate, a moving mouth or a single soft frame restarts the window. After a
capture there is a 1.5 s cooldown.

The head-turn sign convention for a session shot (which way is "10 degrees to the patient's left") is not verified on a
phone. The cues are written so they never depend on it: they say "turn a little more" or "back toward the camera".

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
cooldown), the luma statistics, the stored conditions, and synthetic condition sweeps on a drawn mouth area: blur is
refused as soft, a dark frame as too dark, a blown frame as too bright, a specular patch as glare, one shaded side as
uneven light.

Not tested: the whole loop on a real phone camera. The gate has not been run against real captures, so the limits are
unverified in practice, and no repeat spread from real guided captures exists yet. That needs Mohamed (or a colleague)
to shoot one session on a phone; the panel produces the report from that session directly.

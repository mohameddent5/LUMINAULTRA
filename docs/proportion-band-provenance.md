# Where the 0.75 to 0.85 width/height band comes from, and where it does not

Asked on Dec 8: is the band the app presents as ideal a population range with a source, or a tolerance the
app invented? An app that flags a natural crown as abnormal is worse than one that prints nothing, because
a dentist either stops trusting it or acts on it.

## What the code says

The band appears exactly once in the repository, as a bare literal, in the row that paints a central's
width/height green or amber:

- `client/src/components/EstheticPanel.tsx:126` prints `ideal 0.75-0.85; natural 0.86-0.92 (population
  band, printed and flagged when outside)`.
- `client/src/components/EstheticPanel.tsx:127` sets the status: `cw >= 0.75 && cw <= 0.85 ? "green" :
  "amber"`.

`git log -S '0.75-0.85' -- client/src` returns one commit, `5c2d7899` ("panel: the findings panel inside the
app, with a refused row stated in words", 2026-12-06). Its message describes the panel's structure, the
calibration block and the refused row. It says nothing about where 0.75 or 0.85 came from. There is no
citation, no URL and no note beside either number, and neither number appears anywhere else in the
repository.

## What the repository's own sourced numbers say

`client/src/lib/detectionPriors.ts:250` carries two bands, both with a source attached:

- `naturalCentral: [0.86, 0.92]`, `source: CITATIONS.gallucci2003`, described in `crownHeight.ts:22` as the
  measured natural central range.
- `idealCentral: [0.78, 0.82]`, `idealSource: CITATIONS.bukhary2012`, described as the pleasing-smile
  target and explicitly "never a detection prior".

So the panel's green band is not either of the repository's sourced bands. It is 0.03 below the natural
band's floor and 0.03 above the ideal band's ceiling, which is what a rounded compromise between the two
would look like if someone had picked one by eye.

## This is the spiky reading he asked to have fixed

The original request on this repository was to fix the spiky readings. This is one. A check that flags every
normal tooth is not a strict check, it is a broken one: the flag carries no information, so a dentist
learns in a minute to ignore it, and the one time it matters he is ignoring it too. Worse, the row states a
number and a colour together, and a colour beside a number reads as a verdict whether or not one was
intended.

## The consequence, stated plainly

The natural band starts at 0.86 and the green band ends at 0.85. **Every natural central is therefore
amber.** A central measured at the middle of its published natural range, 0.89, is painted amber by the
row that also paints a central at 0.60 amber, with no way for a dentist to tell the two apart. The row is
not distinguishing a healthy tooth from an unhealthy one; it is distinguishing a wide tooth from a
narrower one inside the range where natural teeth actually sit.

## Status

Treated as invented until a sourced range replaces it. The panel is not changed here: it is a product
surface and the instruction was to record the finding, not to edit the page. The fix, when it is taken, is
to state the band's provenance in the row and to stop painting a ratio green or amber on the strength of a
number with nothing behind it, which is the same rule the rest of this repository applies to a measurement.

## Related: a width needs two contacts before it is a width

Also from Dec 8, recorded here because it governs what may be divided by what. `client/src/lib/toothWidth.ts`
returns a crown's width only where both of its boundaries are typed a contact minimum and the contact
detector finds a contact with the neighbour on that side; otherwise it refuses and names the side and the
boundary type it found instead. On `clinical-sample` that leaves three teeth with a width, 11 at 215 px,
12 at 123 px and 13 at 127 px, and refuses 14 (distal embrasure), 21 (distal embrasure), 23 (mesial
embrasure) and 22 (no contact with either neighbour). The two ratios that survive are 12/11 = 123/215 =
0.572 and 13/11 = 127/215 = 0.591. Neither reaches 0.76, and neither is evidence of a defect: every
boundary behind them agrees with the app's own contact rows to within a pixel.

# Label map run: what to print before anything is fixed (working note, uncommitted)

Asked for by Main, 8 Dec, in this order. Nothing gets fixed until all of it is printed.

## 1. Which path labels the design's polygons
identifyRow (client/src/lib/toothIdentity.ts) assigns slot purely by position along the row and derives FDI from
slot + side, with no arch test. It is called from exactly one place, EstheticPanel.tsx, not from the design path.
Find what actually labels the design's teeth. If it is a second implementation of the same slot arithmetic, that is a
finding on its own: two copies of a naming rule is the drift Main refuses elsewhere.

## 2. Per detection, which rule named it and what the rule read
For each of the eight detections on clinical-sample: the rule that gave it its tooth, what that rule read to decide,
and what it ends up as (detection, label, design polygon or none, and why).

## 3. Position as a number, not a judgement
For each detection print top and bottom against the row's own band (median top and median bottom of the other
detections), as a fraction of the row's height. 22 sits at rows 255-332 while its neighbours start at 185; that has to
be a fraction before anyone writes a threshold.

## 4. Does rejecting the blob leave a hole for 22
If the blob is rejected as an upper lateral, is there any detection left in that column range for 22? If not, the fix
is a refusal for that tooth ("22 was not detected"), not a better outline.

## 5. Why img0 draws nothing (page defect)
The emitter waited the full 200 s for the panel's drawn flag, so the page loaded and the flow completed; the panel
never reached drawn. Establish which: detector returns nothing, a throw inside the design path, or the panel receives
a list and draws none of it. Per-detection logging answers the first and third; a console listener during the same
run answers the second. A page that draws nothing and says nothing is a blank screen to a dentist.

## Order after this
label map -> canine second-point experiment -> port with parity harness. The port spec (constants and refusals to
carry) is in the conversation; the bridge in incisalFlag.ts is scaffolding and goes the day the port lands.

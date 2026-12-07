# Every reported value, and the inputs it depends on

Pre-registered 7 Dec 2026 17:33, before the code. One rule: a value is withheld if any input it depends on is unverified. The
contact rule, the width-column rule and the cant rule are instances of it, not separate rules. The dialog, the PDF and Share
must all render from this table, so they cannot disagree.

An input is unverified when the tooth fails the identity check (best overlap under 0.35, or no traced contour, or a traced
count that differs from the expected count). Two kinds of blank are distinguished in the export and on every surface:
`unverified` (an outline exists but does not match the proposal, code `unverified`) and `not detected` (no outline at all,
code `not_detected`). They are never shown as the same blank.

| value | inputs | withheld when | code |
|---|---|---|---|
| contact (pair a/b) | the two adjacent traced contours | either tooth unverified or not detected | `unverified` / `not_detected` |
| per-tooth width % | that tooth's contour, and the central reference (see below) | that tooth unverified, or the central reference withheld | `unverified` |
| per-tooth W/H | that tooth's contour only | that tooth unverified | `unverified` |
| axis tilt per tooth | that tooth's contour only | that tooth unverified | `unverified` |
| symmetry warning | the two contours of each mirrored pair | either tooth of the pair unverified | `unverified` |
| pitch | the surviving contacts | fewer than 3 contacts survive | `unverified` |
| incisal plane cant | the incisal edge curve over every contributing crown | any contributing tooth unverified | `unverified` |
| central edge height % | the two central contours only | either central unverified | `unverified` |

## The central reference for width %, answered from the code (7 Dec 2026 17:35)

`client/src/lib/autoDesign.ts`, lines 184 to 190:

```
  const cenDet = [...sel].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 2);
  const cMeas = cenDet.length === 2 ? (cenDet[0].bw + cenDet[1].bw) / 2 : 0;
  const cAnch = cMeas >= 0.85 * u && cMeas <= 1.2 * u ? cMeas : u;
  const W = [GOLD[0] * cAnch, GOLD[1] * cAnch, GOLD[2] * cAnch]; // canine, lateral, central
  const cW = W[2];
```

and every width ratio is `widthRel: w / cW` (same file, lines 403, 569 and 621).

So the denominator is the mean of the two most central detected boxes, `(bw_left + bw_right) / 2`, and only while that mean
sits between 0.85 and 1.2 of `u`, where `u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]))` and `S` is the span of the six detected
front teeth. Outside that band the reference switches to `u`, the smile-width estimate, which moves every ratio on the page at
once. Two consequences that are worse than the one he expected:

- his reading is confirmed for this frame: a reference set to the mean of the two centrals puts one central above 100 per cent
  and the other below it, which is what 105 and 95 are;
- and the reference can silently change kind between frames - mean of two boxes on one frame, smile-width estimate on the next -
  so the percentages are not comparable across frames even when no tooth is withheld. The footer must state which basis was
  used, from `widthBasis` (autoDesign.ts line 191: "central width from the two detected centrals" or "central width from the
  smile width").

Therefore: the width column is withheld when either central is unverified, as he asked, and the footer names the basis.

## Consequences, from the rule rather than as separate decisions

- The pitch is stated with its basis - "from 3 of 5 contacts" - whenever any contact has been withheld, so the number never
  changes meaning from frame to frame without saying so.
- The symmetry warning is replaced, not supplemented, by the named message ("22 and 23 unverified: the traced outline does not
  match the proposal") whenever it would be computed from an unverified tooth. Otherwise the withheld figures leak back onto
  the page through the warning's own text.
- The central edge height is releasable on its own: it depends only on the two centrals, so it is released once both pass
  identity even while the cant stays provisional. The cant draws on every contributing crown, so it stays held until they all pass.
- The output-level test on f687dfecca: the PDF text and the export contain no 59 and no 50, name 22 and 23 as unverified, and
  carry no contact value for the pairs adjacent to them. It fails today, and it is the acceptance test for this work.

## Where the three renderers live (mapped 7 Dec 2026 17:35, for the wiring)

The report surface is not in `client/src/pages/studio.tsx`: grepping that file for `widthRel` and `wh` returns nothing, and the
PDF path is `client/src/lib/dsdBridge.ts` with the flow in `client/src/components/DsdFlow.tsx`. Share is a step in that flow
(`steps: ["Patient", "Photo", "Design", "Share"]`, labels at studio.tsx lines 143 and 193). So the wiring lands in dsdBridge and
DsdFlow, and the check that a renderer has no rule of its own is that neither file computes a width ratio, a height ratio, an
angle or a pitch after the resolver exists - they read `ResolvedValues` and print either the value or its code's wording.

## The width reference as an input (7 Dec 2026 17:36)

### What condition the app uses today to distrust the central average

Not a threshold on the 11 against 21 difference. `autoDesign.ts` lines 184-187:

```
  const cenDet = [...sel].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 2);
  const cMeas = cenDet.length === 2 ? (cenDet[0].bw + cenDet[1].bw) / 2 : 0;
  const cAnch = cMeas >= 0.85 * u && cMeas <= 1.2 * u ? cMeas : u;
```

The fallback fires in exactly two cases: fewer than two central detections (`cenDet.length !== 2`, so `cMeas` is 0 and fails the
band), or the mean of the two central box widths outside 0.85u to 1.2u, where `u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]))` and
`S` is the span of the six detected front teeth.

So an asymmetric pair of centrals does not trigger it. 11 at 105 per cent and 21 at 95 per cent average to 100 and sit inside the
band; the fallback never fires, and nothing on the screen says the two disagree. That is the hole: the band compares the central
mean with the smile width, so a central that is wrong in a way that keeps the mean plausible passes unnoticed, and every ratio on
the page moves with it.

### What the 0.85 to 1.2 band is worth, and what replaces it

It is inherited from the existing code. Nothing in this repository derives it, no frame set was used to choose it, and its cost is
asymmetric in a way that was never written down:

- too narrow: the fallback fires on good frames, every width then depends on the outermost teeth - on this frame the mis-traced
  canine among them - and the output stops being comparable with other photos;
- too wide: a grossly wrong central is accepted as the reference and every ratio on the page is silently shifted.

Its only job is to catch a mis-detected central, and identity now does that job with a measured separation (0.08 and 0.13 against
0.56 to 0.81) instead of an inherited band. So, pre-registered here before the code: the reference is chosen by identity, not by
the band. Use the central average when 11 and 21 both verify; otherwise use the smile-width fallback and label it; and refuse the
whole width column when the reference's own inputs fail - the two centrals for the central average, the two end teeth for the
fallback. The 0.85 to 1.2 band is not removed from the geometry (it still decides the anchor used to lay out the proposal), but it
no longer decides whether a width is printed.

### Reference as a table input

| reference | code | depends on | withheld when | footer |
|---|---|---|---|---|
| central average | `central_average` | 11 and 21 | either fails identity | "Widths relative to the average of 11 and 21" |
| smile width | `smile_width_fallback` | the two outermost detected teeth | either fails identity | "Widths relative to total smile width (fallback) - not comparable with other photos" |

The reference code goes into the export, the PDF footer and the dialog from this one table. The scorer refuses a pair of documents
whose reference codes differ, because a ratio against the central average and a ratio against the smile width are different
quantities wearing the same per cent sign.

Test case required: the fallback firing with one end tooth unverified must print no widths at all and name the reason.

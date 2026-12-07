# Pre-registered pass condition: the output-level withholding test on f687dfecca

Written 2026-12-07T18:21:46+02:00, BEFORE the test was run, so the order of writing and running is provable: the commit that adds this file precedes
the commit that records the run. The condition may not be adjusted afterwards to fit a result. If a future change to the condition
is needed it is added as a dated amendment below, with the original left standing.

## The frame

f687dfecca. Settled by hash: it is not any photo file on disk under the app's current frame-id scheme, and the identity numbers the
docs attribute to it are out1's (see docs/hand-label-protocol.md, "f687dfecca: settled from hashes"). The test therefore runs on
**out1, /downloads/image-b073d815.jpg, 1280x824, frame-ce48e2da7f4c**, and every result says so.

## The route

The app's own static test build: `VITE_STATIC=1 npx vite build --outDir dist-static`, served and driven by
`script/eval-static-table.mjs`. Not an auth bypass: with VITE_STATIC set, AuthGate returns "in" because that is the build mode for
a static demo with no server (client/src/components/AuthGate.tsx).

## The pass condition

The test PASSES only when ALL FOUR hold on that frame. They are a conjunction: any one failing means the whole test fails, and a
partial pass is never reported as a pass.

1. **No 50 and no 59 in the overlay data, and none in the OCR of the render.** Both are checked, because the badges are drawn on a
   canvas and a text extraction of a PDF cannot see them: the overlay's data source is read, and the rendered image is OCR-ed for
   "50%" and "59%". A pixel-level leak fails the test.
2. **22 and 23 are named as unverified** on the surfaces that print them (the per-tooth table and the report), with no number in
   their cells.
3. **The grade is capped, with its reason stated in the line.** The cap line names the refused teeth, e.g. "2 of 6 teeth not
   verified: 22, 23", and the grade sits below "usable with care".
4. **The reference is stated**: the width column's reference and the number of teeth in its denominator are both printed.

## What the earlier screenshots established, and what they did not

Established on build 5f97abf: the table withholds correctly; the overlay chip and the grade were fixed to read the same resolved
table and now withhold and cap. NOT established: that the PDF export is clean. Every render shown so far is the page under the
print stylesheet, not the file the app's "Print or save the report" button produces, because headless Chrome cannot complete a
print dialog. That line stays in every report until the real export is captured.

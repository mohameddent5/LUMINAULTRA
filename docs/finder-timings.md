# Finder timings, one place

Measured on the frame's own pipeline (the app's served build, stamp asserted against the commit below), desktop Chrome, one fresh
page per frame, so each row includes the model load a dentist's first photo pays. "First pass" is the elapsed time the finder's own
gate reports for the whole first read, not the decode alone. Times are milliseconds unless stated.

| Frame | Size | Status | Build | First pass | Decodes, candidates | Second pass |
| --- | --- | --- | --- | --- | --- | --- |
| clinical-sample.png | 1572x735 | clean fixture | 68e7c50 | 8 teeth, 27,261 | 35 then 15 (earlier run, bf59ad2) | ran: band 258 px vs 90 px threshold, found 7, merged to 8, no tooth added |
| image-f0805b96.jpg | 960x1280 | clean | 68e7c50 | 5 teeth, 20,675 (re-run 21,013) | 27 | skipped: band 153 px vs 192 px threshold |
| image-27fdc893.jpg | 960x1280 | clean | 68e7c50 | 5 teeth, 39,763 | 95 | skipped: band 153 px vs 192 px threshold; first pass used 99.4% of the 40,000 ms budget |
| image-3b8772ff.jpg | 960x1280 | clean, crashes | - | not measured | 82 then 80 (crash capture) | not measured: the page dies before the perf array can be read |
| image-b073d815.jpg (out1) | 1280x824 | inked regression case | 5a4590a | found nothing, 19,880 | 22 then 26 | not reached: the first pass found no tooth row, so a retry ran instead |

**What this is for.** A dentist waiting forty seconds on a phone photo will assume the app has hung. 27fdc893 is that case today,
and the table is here so a later decision about the 40,000 ms budget and the ladder has numbers to stand on rather than an
impression. It is also the record of why the second pass is silent on portrait frames: the band is 153 px against a 192 px
threshold, which is a property of how tall the tooth row looks in a 960x1280 photo, not of how many teeth were found.

**The skip-at-6-plus recommendation is a recommendation and nothing else.** Skipping the band pass when the first pass already
found 6 or more teeth would save a full decode (about 14 s) on the one plate in hand where it runs, and would have changed nothing
on that plate. It changes which teeth the finder can return, so it needs his ruling and a before-and-after on all five frames
before anyone acts on it. It is not in the code, and it must not drift in as an optimisation: `samTeeth.ts` still runs the band
pass on the geometric rule alone.

# FINDINGS

Notes that stop the next person re-deriving something the hard way. Each entry says what changed, why, and where the evidence lives.

## The word "verified" named two different tests. It now names one.

**Old word, new word, and which test each belongs to.**

| test | what it decides | old word | new word |
| --- | --- | --- | --- |
| identity (the row state) | whether this contour is the tooth it is labelled as | "not verified" | **"outline not confirmed"** |
| edge support | whether the contour sits on the visible enamel boundary | "verified" / "partial" / "none" | **unchanged** |

Why: on one screen the grade line read "3 of 6 teeth not verified: 13, 22, 23" while the design card read "tooth 12 (partial edge support)". The first "verified" meant the identity check, the second meant the edge tier, and a reader could not tell which test any given "verified" belonged to. A reader who stopped at the cap line could conclude the fourth tooth was fine. That is the same disease as the deleted word "traced": one word, two claims.

What changed: only the name. The identity state's English word is now "outline not confirmed" and its Arabic is "لم يُؤكَّد المحيط", in `client/src/lib/withholdText.ts` (`TEXT.not_verified`), which every surface reads: the per-tooth table, the report, the photo chips, the SVG title, the card, the grade line and the archive. `gradeCapReason` reads "N of M outlines not confirmed: ...". No tooth changed category, and no threshold moved.

Where the mapping is proved: `npm run test:gradeline` (the cap line names the identity refusals and never the partial tooth, and the partial sentence names it beside them), `npm run test:report` (the width cell prints "outline not confirmed" for a refused outline), `npm run test:refusal` and `npm run test:sharecount` (the page and the share footer print the new word), `npm run test:cardnames` (the card names a tooth with no form and its reason), `npm run test:units` (no unit word disagrees with the state the surface was rendered in).

The word "verified" still appears in the codebase where it belongs to edge support, to a contact wall check, and in historical comments that quote the old wording. If you are grepping for "not verified" and find nothing, this is why it is gone.

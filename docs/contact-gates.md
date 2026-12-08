# The three gates a contact row must pass (added 2026-12-08, after the notch measurement)

The notch measurement found the defect upstream of the locator: the contact list contains non-contacts, and the pipeline was
never asked "is this a contact", only "where is the dip on this wall". So a contact row is gated, in this order, and all three
gates must pass before any row prints. Implemented as one pure function, `contactGate` in `client/src/lib/contactGate.ts`, with
its own test (`script/test-contact-gate.ts`) and a probe that puts every boundary's two walls side by side
(`npx tsx script/probe-contact-gate.mjs /tmp/vs.json /tmp/vf2.json`).

**Nothing calls the gate from the page yet.** A gate wired in before gate 1 has a measured rule would refuse everything or,
worse, pass on the two gates that happen to be measurable. It is written down and tested; it is not in the pipeline.

## The gates

| # | question | refusal code | why it exists |
|---|---|---|---|
| 1 | is this a boundary between two teeth at all? | `not_a_contact`, `boundary_unknown` | 2 of 5 contact-class walls on the sample are not tooth-to-tooth edges: a crown against mucosa (21:right), a step to a darker neighbour (22:left). A locator asked "where is the dip" answers confidently for both. |
| 2 | do the boundary's two walls agree on the row? | `walls_disagree` | Both walls read the same column and are measured twice for free. On the sample the 11\|21 walls read 298 and 241 - 57 rows apart - and neither was flagged. |
| 3 | is there exactly one unambiguous dark region (one embrasure)? | `no_single_embrasure` | 13:left on the sample has two embrasures, a gingival one above and an incisal one below, so "the end of the dark region" is ambiguous by construction. |

A refusal prints no row. Each reason is written for a clinician to read, and names the teeth: "the two sides of the contact
between 11 and 21 disagree by 57 px, so the contact row is not placed".

## What the two frames measure (build 438156c)

Boundaries are paired by FDI adjacency, not by an x tolerance. Rows are working pixels on the frame named.

| frame | boundary | wall rows | difference | gate 1 assumed pass |
|---|---|---|---|---|
| clinical-sample 1280x598 | 11\|21 | 298 / 241 | 57 | `walls_disagree` |
| clinical-sample 1280x598 | 21\|22 | 237 (ambiguous) / 278 | 41 | `walls_disagree` |
| clinical-sample 1280x598 | 13\|12 | 211 / no partner wall (12:right rejected) | - | `wall_without_row` |
| 20261207_161929-41448861 1280x1707 | 13\|12 | 1055 / 1068 (ambiguous) | 13 | `walls_disagree` |
| 20261207_161929-41448861 1280x1707 | 12\|11 | 1070 / 1090 | 20 | `walls_disagree` |
| 20261207_161929-41448861 1280x1707 | 11\|21 | 1078 / 1078 | 0 | prints row 1078 |
| 20261207_161929-41448861 1280x1707 | 21\|22 | 1091 / no partner wall (22:left rejected) | - | `wall_without_row` |

With gate 1 unmeasured, as the code stands today, every one of these refuses with `boundary_unknown`. With gate 1 assumed to
pass, one boundary of four prints (frame 2's 11\|21, which agrees exactly) and three refuse on disagreement. That is the honest
size of the feature on this evidence: a demonstration on one boundary, not a line drawn on a smile.

## The row tolerance, and why this number

`WALL_ROW_TOLERANCE_PX = 8`. The measured values are 0 rows for the agreeing pair and 13, 20, 41, 57 for the disagreeing ones,
so every value in 1..12 gives the same verdicts on these frames; 8 sits in the middle of that empty gap. It is not tuned to let
a frame through. It is also only two frames of evidence: 8 px is about 1-2 mm at the scale these frames calibrate to, which is
larger than a contact's own width, so it needs re-measuring on more frames before anyone treats it as clinical.

## Gate 1: what has to be established, and what is not measured

The crops show four different things being classed as contacts:

- a tooth-to-tooth contact with a single embrasure (frame 2's 11\|21);
- two embrasures on one column, gingival and incisal (sample 13:left);
- a crown edge against mucosa (sample 21:right);
- a step down to a darker neighbour with no valley (sample 22:left);
- a faint seam with no embrasure at all (sample 11:left).

What would separate them is a property of the pixels either side of the column, not of the dip: whether there are two separate
enamel bodies meeting (a contact), or one body against gum or shadow. That rule is not measured, so it is not written. Until it
is, gate 1 answers `unknown` and the gate refuses.

## What this means for the Full report

The report already prints contact counts and contact gaps in px. The audit found those numbers refer to closest traced outline
pairs with a 2 px acceptance and never consult the refusal set. That count is the same defect seen from the other side: it says
contact for things that are not contacts, then counts them. The count must come from this gate once gate 1 is measured. Not
changed in this commit.

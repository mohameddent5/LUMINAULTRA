# The drawing instrument that was lost on 8 December 2026

The rubric, its amendments, `score-panel.py`, the drawing script, the scorer and the continuity proposal lived on a
branch called `luminultra/report-copy`. That branch was never pushed: `git fetch origin luminultra/report-copy`
returns "couldn't find remote ref", and its head `27e306e` is not an object in any clone that reached origin. The
agent that held it was retired on the evening of 8 December on the understanding that the branch was on origin. Its
clone went with it.

What survives is `origin/luminultra/drawing-tools` at `50eaba7`, one commit off `9bd5383`, which carries the
instrument as it stood earlier that day:

- `docs/drawing-score-rubric.md`, pre-registered before any column was scored;
- `script/draw-crown-outline.py`, the drawing;
- `script/score-drawing.py`, the scorer;
- `script/side-walk-continuity.py`, the continuity proposal.

What the later state had established, as far as it was reported and can be relied on:

- The rubric's unit is one column of a cervical or incisal trace, or one row of each side trace, scored against
  `side-boundaries.csv`, with tolerance 3 source pixels, the stroke half-width at scale 2 plus 1.
- Criterion 1's 2.00 line was retired as a gate, for a structural reason: a per-cell miss rate on a jagged boundary
  counts roughness as infidelity.
- The side-trace test itself was retired in favour of the mask during the day, and the rubric had not yet been
  rewritten against the mask when it was lost. Its criteria are therefore a mixture: the retired side-trace test
  alongside the cervix and incisal-edge criteria that are still live.
- Eight amendments were made to the rubric over the day; none of them survive in text.

Do not reconstruct the lost state from memory of it. Rebuild from the findings, and write the criteria against the
mask once, in one file, before scoring anything.

The process lesson, recorded because it cost a day of work: a branch is not on origin because an agent says it is.
Fetch it and read the commit before the agent holding it is retired.

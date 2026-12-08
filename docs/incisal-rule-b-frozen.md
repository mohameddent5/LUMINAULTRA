# Rule B, frozen before the 21 and 14 trace

Written 8 Dec 2026, before any column of tooth 21 or tooth 14 was traced by hand. The point of freezing is
that the trace on those two teeth is then a test of B rather than a second fitting set. B's parameters were
chosen while looking at tooth 11's 16 hand-traced columns, so its score there is a fit. Teeth 21 and 14 have
not been looked at.

## The rule, exactly as implemented

`script/incisal-candidate-rules.py`, function `rule_b(x, top, bot, floor, noise=2.0)`. `top` and `bot` are
the tooth's mask rows from `script/data/gum-margin-trace.json`.

| step | parameter | value |
| --- | --- | --- |
| search window | `y0 = top + 0.30 * (bot - top)`, `y1 = min(H - 6, bot + 60)` | 0.30 of the crown height, 60 rows below the mask bottom |
| step size | `f(y) = V(x, y) - V(x, y + 3)` | 3 rows, V = mean of R, G, B |
| dominant step | `argmax f(y)` over `y` in `[y0 + 4, y1 - 3)` | one candidate per column, no second best |
| brightness floor | `floor` | 39.3 levels |
| plateau | `median(V(x, k) for k in [besty - 4, besty))` | 4 rows above the step |
| noise | `noise` | 2.0 levels |
| the row | first `k` in `[besty - 4, besty]` with `V(x, k) <= plateau - noise` | the top of the transition, which is the hand trace's stated definition |
| refusal | `step < floor`, or no row leaves the plateau | reported as refused, never given a row |

The floor, 39.3 levels, is the weakest dominant step among the 16 hand-traced columns of tooth 11 (the
strongest is 74.1, the median 52.0, printed by the same script). It is a property of tooth 11 on
`clinical-sample.png` and it travels with the caveat that it was measured there.

## What a frozen B is allowed to do on 21 and 14

1. Report a row per column, or refuse per column, with the refusal reason. Nothing gets a row invented for it.
2. Score against the hand trace on both halves in one run: the columns where the edge exists, and the
   stretch of 23 where the photograph has no boundary (1051 to 1123), where a row would be an invention.

## What it is not allowed to do

Change a parameter, a floor or a window after seeing the 21 or 14 trace. If the trace shows a parameter is
wrong, that is a finding to report, with the parameter named and the evidence for it, not a value to move
quietly. A rule that is retuned on the set it is scored on has not been scored.

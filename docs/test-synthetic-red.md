# test:synthetic has been red since 2026-12-07

`npm run test:synthetic` fails on this branch, and it is not the design layer's. This note exists so the next person gets the
history in ten seconds instead of an hour of bisecting.

**Last green: `0fd77d2`, 2026-12-07, "Say when a crown is not found in its own arch".**
**First red: `a6fb0a2`, 2026-12-07, "a contact is a column with enamel on both sides; structure constrains the search, not its
output".** That commit changed how a contact is decided, and the fix belongs with it.

The suite first appears on the branch at `c0aaed0`. Bisected over the branch's 1337 commits, the suite run in a clean
worktree at each probe: `d22101b` red, `de346b6` red, `38747fc` red, `751f206` red, `d2084aa` red, `1d5613a` red, `0fd77d2`
green, `a6fb0a2` red.

The failure SHAPE has drifted since it went red, so the numbers at the two ends are two different faults rather than one:

- at `a6fb0a2`: "detector found 6 contacts, expected 7 (140, 354, 538, 746, 946, 1260)" and "detector found 5 crowns, expected
  6", so it was MISSING contacts;
- at `687e2f7`: "detector found 12 contacts, expected 7 (140, 314, 354, 538, 598, 746, 786, 938, 946, 1090, 1178, 1260)" and
  "detector found 11 crowns, expected 6", so it OVER-COUNTS now.

The drawn truth in the suite is contacts at 250, 406, 542, 712, 882, 1018, 1174.

**It is left red on purpose.** A known-red entry in the runner would turn a live defect into an expectation, and the next
person to touch a contact would read the red as a fact about the past instead of about their change. A red gate is a true
statement about the branch.

**Measure the gate in a clean worktree, and say which tree the number came from.** This suite is the reason that rule exists:
an uncommitted `client/src/lib/detectEdges.ts` in a working tree changes what it prints (with that file present the same commit
printed 248, 406, 410, 542, 546, 710, 714, 882, 886, 1018, 1022, 1176 instead), so a gate measured in a dirty tree is a
statement about that tree and not about the tip.

To reproduce the bisect:

    git worktree add -f /tmp/bis --detach <sha>
    ln -sfn "$PWD/node_modules" /tmp/bis/node_modules
    (cd /tmp/bis && npx tsx script/test-synthetic-scale.ts)
    git worktree remove --force /tmp/bis

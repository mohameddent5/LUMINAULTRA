/**
 * Tests for the frontal proportion gate.
 *
 * What this proves: the gate is the paper's own published spread, the construction is two standard deviations on
 * proportions the paper states, a plausible frontal six passes, and the page's current mesiodistal six does not pass it -
 * which is the measurement this gate exists to make visible, not a defect in the gate.
 * What it does not prove: that these bands describe this patient. They are a population spread from 140 northeastern
 * Thai adults, and a photograph inside them is ordinary, not correct.
 */
import { FRONTAL_PROPORTIONS, frontalProportions, sixToothStructure, structureMode } from "../client/src/lib/shapeSelect";

let failures = 0;
const check = (name: string, cond: boolean, detail = ""): void => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
};

check("lateral/central is 0.72 +/- 0.06 at two SD", FRONTAL_PROPORTIONS.lateralToCentral.join("-") === "0.6-0.84", FRONTAL_PROPORTIONS.lateralToCentral.join("-"));
check("canine/lateral is 0.80 +/- 0.13 at two SD", FRONTAL_PROPORTIONS.canineToLateral.join("-") === "0.54-1.06", FRONTAL_PROPORTIONS.canineToLateral.join("-"));

// The papers' frontal means, which sit inside their own published bands by construction.
const frontalMeans = [4.91, 5.91, 8.13, 8.13, 5.91, 4.91];
const meansOut = frontalProportions(frontalMeans);
check("the frontal means pass their own gate", meansOut.ok, meansOut.reasons.join("; "));

// The phone frame's six as the PAGE currently prints them, mesiodistal: 8.207, 7.034, 7.481, 9.156, 7.481, 8.877 mm.
const pageNow = [8.207, 7.034, 7.481, 9.156, 7.481, 8.877];
const pageOut = frontalProportions(pageNow);
check("the page's current six does NOT pass the frontal gate", pageOut.ok === false, pageOut.ok ? "passed" : "");
check(
  "and it fails on canine/lateral, about 1.2 against the published 0.54-1.06",
  pageOut.reasons.some((r) => /canine\/lateral/.test(r)),
  pageOut.reasons.join("; "),
);
check(
  "the same six still passes the mesiodistal gate, so nothing on the shipped path changed",
  sixToothStructure(pageNow, "mesiodistal").ok,
  sixToothStructure(pageNow, "mesiodistal").reasons.join("; "),
);

// The flag the page is run with switches the gate; the default stays mesiodistal.
check("the default gate is mesiodistal", structureMode() === "mesiodistal", structureMode());
(globalThis as { __lumFrontalProportions?: number }).__lumFrontalProportions = 1;
check("the flag switches it to frontal", structureMode() === "frontal", structureMode());
check("and the search's own call now uses the frontal gate", sixToothStructure(pageNow).ok === false);
delete (globalThis as { __lumFrontalProportions?: number }).__lumFrontalProportions;
check("and it goes back", structureMode() === "mesiodistal");

console.log(failures ? `\n${failures} failure(s)` : "\nall frontal-proportion tests pass");
process.exit(failures ? 1 : 0);

/**
 * Guards the design page spec. Three things are asserted, all of them rules rather than formatting:
 *   1. no delta is printed against a lower bound (docs/output-spec.md)
 *   2. a tooth outside the papers' ranges must be a lower bound, never a plain number
 *   3. the spec's widths are the ones the page and the doc print, so the three cannot drift apart
 * It reads shared/design-page-wide-frame.json, the same file the app view imports.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Tooth = {
  name: string;
  width_mm: number;
  papers_mm: number;
  delta_mm: number | null;
  lower_bound: boolean;
  in_papers_range: boolean;
  increment_mm: number | null;
  increment_flagged: boolean;
  proposed_mm: number | null;
};

const spec = JSON.parse(readFileSync(resolve("shared/design-page-wide-frame.json"), "utf8")) as {
  teeth: Tooth[];
  profile_mm: number[];
  photo_stored: boolean;
  limits: { title: string; body: string }[];
};

const fail: string[] = [];

if (spec.teeth.length !== 6) fail.push(`expected 6 teeth, got ${spec.teeth.length}`);
if (spec.photo_stored) fail.push("the spec must not carry a photograph: patient frames never enter the repository");
if (spec.limits.length < 2) fail.push("both method limits must be stated on the page");
if (spec.provisional.threshold_set) {
  fail.push("the refusal threshold is marked as set: it is not, and saying so is the honest interim");
}
if (!(spec.provisional.fit_residual_mm > 0)) fail.push("the provisional block must print the fit residual");

for (const t of spec.teeth) {
  if (t.lower_bound && t.delta_mm !== null) {
    fail.push(`${t.name} is a lower bound but carries a delta of ${t.delta_mm}: no delta against a minimum`);
  }
  if (!t.lower_bound && t.delta_mm === null) {
    fail.push(`${t.name} is measurable but carries no delta`);
  }
  if (!t.in_papers_range && !t.lower_bound) {
    fail.push(`${t.name} is outside the papers' ranges and is not marked as a lower bound`);
  }
  if (t.increment_flagged && t.increment_mm === null) {
    fail.push(`${t.name} is flagged but prints no increment`);
  }
  // the mean is a reference, not a target: nothing inside its range is proposed for change
  if (t.in_papers_range && t.proposed_mm !== null) {
    fail.push(`${t.name} is inside its published range but carries a proposal of ${t.proposed_mm}`);
  }
  if (t.lower_bound && t.proposed_mm !== null) {
    fail.push(`${t.name} is a lower bound but carries a proposal: a minimum cannot be proposed against`);
  }
}

// The numbers the doc and the render print for the wide frame.
const expected = [7.13, 6.92, 9.47, 9.11, 7.33, 7.99];
spec.teeth.forEach((t, i) => {
  if (Math.abs(t.width_mm - expected[i]) > 0.005) {
    fail.push(`${t.name}: spec width ${t.width_mm} does not match the measured ${expected[i]}`);
  }
  if (Math.abs(t.papers_mm - spec.profile_mm[i]) > 1e-9) {
    fail.push(`${t.name}: papers value ${t.papers_mm} does not match the profile ${spec.profile_mm[i]}`);
  }
});

const measurable = spec.teeth.filter((t) => !t.lower_bound);
const inRange = measurable.filter((t) => t.in_papers_range);
if (inRange.length !== 5 || measurable.length !== 5) {
  fail.push(`expected 5 of 5 measurable widths in range, got ${inRange.length} of ${measurable.length}`);
}
if (!spec.teeth[0].lower_bound) fail.push("canine L must be the lower bound on this frame");
const proposed = spec.teeth.filter((t) => t.proposed_mm !== null).length;
if (proposed !== spec.proposal.n_proposed) {
  fail.push(`proposal count ${spec.proposal.n_proposed} does not match ${proposed} proposed teeth`);
}


// the frame-loading path, guarded so it cannot be dropped or quietly replaced by a second selection path
import { readFileSync } from "node:fs";
const page = readFileSync("client/src/pages/design-page.tsx", "utf8");
if (!page.includes("function FramePanel")) fail.push("the design page has no frame-loading panel");
if (!page.includes("candidateBoundaries(masks)")) fail.push("the frame panel does not read candidates from the loaded frame");
if (!page.includes("new Worker(new URL(\"../lib/shapeWorker.ts\"")) fail.push("the search is not run in a worker");
if (!page.includes("`${t.width_mm.toFixed(1)} or more`")) fail.push("a lower bound must print as a value plus 'or more', not 'at least'");
if (!page.includes("Coverage and precision are separate failures")) fail.push("the not-visible card must teach coverage against precision");
const workerSrc = readFileSync("client/src/lib/shapeWorker.ts", "utf8");
if (!workerSrc.includes("enumerateSubsetsPruned")) fail.push("the worker must call the same pruned walk the test asserts against");
if (workerSrc.includes("enumerateSubsets(") && !workerSrc.includes("enumerateSubsetsPruned")) fail.push("the worker grew a second enumeration");

if (fail.length) {
  console.error("design page spec FAILED");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
console.log(`design page spec ok: ${inRange.length} of ${measurable.length} measurable widths in range, ` +
  `${spec.teeth.filter((t) => t.lower_bound).length} lower bound, ` +
  `${spec.teeth.filter((t) => t.increment_mm !== null).length} increments printed, ` +
  `${spec.teeth.filter((t) => t.increment_flagged).length} flagged, ${proposed} proposed`);

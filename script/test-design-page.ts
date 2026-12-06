/**
 * Guards the design page spec. Three things are asserted, all of them rules rather than formatting:
 *   1. no delta is printed against a lower bound (docs/output-spec.md)
 *   2. a tooth outside the papers' ranges must be a lower bound, never a plain number
 *   3. the spec's widths are the ones the page and the doc print, so the three cannot drift apart
 * It reads shared/design-page-wide-frame.json, the same file the app view imports.
 */
import { readFileSync } from "node:fs";
import { proportionsToCentral } from "../client/src/lib/shapeSelect";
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
  if (t.increment_flagged && t.increment_mm === null) {
    fail.push(`${t.name} is flagged but prints no increment`);
  }
  // a minimum is not a width, so it carries no margin; every measurable tooth carries one
  if (t.lower_bound && t.margin_mm !== null) {
    fail.push(`${t.name} is a lower bound but carries a margin of ${t.margin_mm}`);
  }
  if (!t.lower_bound && t.margin_mm === null) {
    fail.push(`${t.name} is measurable but carries no margin`);
  }
  // the mean is a reference, not a target: a margin inside the method's own agreement is not proposed against
  if ((t.margin_mm ?? 0) >= -0.25 && t.proposed_mm !== null) {
    fail.push(`${t.name} has a margin of ${t.margin_mm} mm but carries a proposal of ${t.proposed_mm}`);
  }
  if (t.lower_bound && t.proposed_mm !== null) {
    fail.push(`${t.name} is a lower bound but carries a proposal: a minimum cannot be proposed against`);
  }
  const stray = t as unknown as { delta_mm?: number; in_papers_range?: boolean };
  if (stray.delta_mm !== undefined) fail.push(`${t.name} still carries a delta against the papers' mean`);
  if (stray.in_papers_range !== undefined) fail.push(`${t.name} still carries an inside/outside verdict`);
}

// The numbers the doc and the render print for the wide frame.
const expected = [7.11, 6.9, 9.52, 9.09, 7.33, 8.0];
spec.teeth.forEach((t, i) => {
  if (Math.abs(t.width_mm - expected[i]) > 0.005) {
    fail.push(`${t.name}: spec width ${t.width_mm} does not match the measured ${expected[i]}`);
  }
  if (Math.abs(t.papers_mm - spec.profile_mm[i]) > 1e-9) {
    fail.push(`${t.name}: papers value ${t.papers_mm} does not match the profile ${spec.profile_mm[i]}`);
  }
});

const measurable = spec.teeth.filter((t) => !t.lower_bound);
if (measurable.length !== 5) fail.push(`expected 5 measurable widths, got ${measurable.length}`);
// the margin replaced the verdict: every measurable tooth carries one, a minimum carries none, and the counts follow
const margins = measurable.map((t) => t.margin_mm);
if (margins.some((m) => m === null)) fail.push("a measurable tooth carries no margin");
const good = margins.filter((m) => (m ?? 0) >= 0).length;
const over = margins.filter((m) => (m ?? 0) < 0).length;
if (good !== 4 || over !== 1) fail.push(`expected 4 with a margin of zero or better and 1 over, got ${good} and ${over}`);
if (Math.abs((margins.find((m) => (m ?? 0) < 0) ?? 0) + 0.02) > 0.005) {
  fail.push(`the tooth over its bound should be 0.02 mm over, got ${margins.find((m) => (m ?? 0) < 0)}`);
}
if (spec.teeth.some((t) => (t as unknown as { in_papers_range?: boolean }).in_papers_range !== undefined)) {
  fail.push("the fixture still carries an inside/outside verdict");
}
if (!spec.teeth[0].lower_bound) fail.push("canine L must be the lower bound on this frame");
const proposed = spec.teeth.filter((t) => t.proposed_mm !== null).length;
if (proposed !== spec.proposal.n_proposed) {
  fail.push(`proposal count ${spec.proposal.n_proposed} does not match ${proposed} proposed teeth`);
}


// the frame-loading path, guarded so it cannot be dropped or quietly replaced by a second selection path
import { readFileSync } from "node:fs";
import { proportionsToCentral } from "../client/src/lib/shapeSelect";
const page = readFileSync("client/src/pages/design-page.tsx", "utf8");
if (!page.includes("function FramePanel")) fail.push("the design page has no frame-loading panel");
if (!page.includes("candidateBoundaries(masks)")) fail.push("the frame panel does not read candidates from the loaded frame");
if (!page.includes("new Worker(new URL(\"../lib/shapeWorker.ts\"")) fail.push("the search is not run in a worker");
if (!page.includes("`${t.width_mm.toFixed(2)} or more`")) fail.push("a lower bound must print as a value plus 'or more', not 'at least'");
// the three numbers on a row have to reconcile at the printed precision, so the width prints to the same two decimals
// as the margin it is compared against
if (!page.includes("marginMm")) fail.push("the page does not print a margin to the nearest published bound");
if (page.includes("proposesChange")) fail.push("the page still computes a change against the papers' mean");
if (!page.includes("tabular-nums")) fail.push("the numeric columns are not set in tabular figures");
if (!page.includes("Coverage and precision are separate failures")) fail.push("the not-visible card must teach coverage against precision");
const workerSrc = readFileSync("client/src/lib/shapeWorker.ts", "utf8");
if (!workerSrc.includes("enumerateSubsetsPruned")) fail.push("the worker must call the same pruned walk the test asserts against");
if (workerSrc.includes("enumerateSubsets(") && !workerSrc.includes("enumerateSubsetsPruned")) fail.push("the worker grew a second enumeration");


// The proportions are the primary result and they carry no scale: a ratio of two intervals on the same frame cancels k,
// so these numbers are stroke geometry and not something the fit chose. Asserted from the fixture widths.
const props = proportionsToCentral(spec.teeth);
if (props.length !== 4) fail.push(`expected 4 proportions (lateral and canine, both sides), got ${props.length}`);
const wantRatio = [0.72, 0.75, 0.81, 0.88];
props.forEach((p, i) => {
  if (Math.abs(p.ratio - wantRatio[i]) > 0.006) fail.push(`${p.name}: ratio ${p.ratio.toFixed(3)} does not match ${wantRatio[i]}`);
  if (Math.abs(p.photo - (p.name.startsWith("canine") ? 0.616 * 0.832 : 0.616)) > 1e-6) fail.push(`${p.name}: photo ratio ${p.photo} is not the published one`);
  if (Math.abs(p.mesiodistal - (p.name.startsWith("canine") ? 0.9 : 0.78)) > 1e-9) fail.push(`${p.name}: mesiodistal ratio ${p.mesiodistal} is not the published one`);
});
// and the finding this frame produces, recorded so a later change to it is deliberate: every ratio sits nearer the
// mesiodistal relation than the photo-based one, which is the opposite of what a frontal photograph is expected to show
const nearerMesio = props.filter((p) => Math.abs(p.ratio - p.mesiodistal) < Math.abs(p.ratio - p.photo)).length;
if (nearerMesio !== 4) fail.push(`expected all four ratios nearer the mesiodistal relation, got ${nearerMesio}`);
if (!page.includes("Proportions, which need no scale")) fail.push("the page does not lead with the proportions");
if (!page.includes("the only numbers here the fit did not choose")) fail.push("the page does not say what a ratio buys");
if (page.includes("The mean is a reference, not a target")) fail.push("the page still describes the mean, which the code no longer uses");

if (fail.length) {
  console.error("design page spec FAILED");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
console.log(`design page spec ok: ${measurable.length} widths measured, ${good} with a margin of zero or better, ${over} over, ` +
  `${spec.teeth.filter((t) => t.lower_bound).length} lower bound, ` +
  `${spec.teeth.filter((t) => t.increment_mm !== null).length} increments printed, ` +
  `${spec.teeth.filter((t) => t.increment_flagged).length} flagged, ${proposed} proposed`);

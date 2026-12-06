/**
 * Guards the design page spec. Three things are asserted, all of them rules rather than formatting:
 *   1. no delta is printed against a lower bound (docs/output-spec.md)
 *   2. a tooth outside the papers' ranges must be a lower bound, never a plain number
 *   3. the spec's widths are the ones the page and the doc print, so the three cannot drift apart
 * It reads shared/design-page-wide-frame.json, the same file the app view imports.
 */
import { readFileSync } from "node:fs";
import {
  AGREEMENT_MAX_MM,
  proposalText,
  proportionsToCentral,
  SD_CLINICAL_CUT,
  spreadOf,
  withholdReason,
} from "../client/src/lib/shapeSelect";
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
if (good !== 4 || over !== 1) fail.push(`expected 4 with a margin at or above zero (model estimate, not validation) and 1 over, got ${good} and ${over}`);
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
import { AGREEMENT_MAX_MM, proposalText, proportionsToCentral } from "../client/src/lib/shapeSelect";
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
// in tooth order: lateral L / central L, canine L / lateral L, lateral R / central R, canine R / lateral R
const wantRatio = [0.725, 1.03, 0.806, 1.091];
props.forEach((p, i) => {
  if (Math.abs(p.ratio - wantRatio[i]) > 0.006) fail.push(`${p.name}: ratio ${p.ratio.toFixed(3)} does not match ${wantRatio[i]}`);
  // the published band is the Thai natural-dentition one: lateral/central 0.72 +- 0.06, canine/lateral 0.80 +- 0.13
  const wantMean = p.name.startsWith("canine") ? 0.8 : 0.72;
  const wantSd = p.name.startsWith("canine") ? 0.13 : 0.06;
  if (Math.abs(p.mean - wantMean) > 1e-9) fail.push(`${p.name}: band mean ${p.mean} is not the published one`);
  if (Math.abs(p.sd - wantSd) > 1e-9) fail.push(`${p.name}: band SD ${p.sd} is not the published one`);
  const wantDist = (p.ratio - p.mean) / p.sd;
  if (Math.abs(p.sdDistance - wantDist) > 1e-6) fail.push(`${p.name}: SD distance ${p.sdDistance} is not (ratio - mean) / sd`);
  // the second band is the Korean study: lateral/central 0.720 (1/1.389), canine/lateral 0.833 +- 0.092
  const wantKMean = p.name.startsWith("canine") ? 0.833 : 1 / 1.389;
  // the paper prints central/lateral 1.389 +- 0.113; inverted by the delta method that is 0.0586, and the page stores
  // 0.058. Checked to 0.002 so a typo still fails while the third decimal is not claimed to be the paper's.
  const wantKSd = p.name.startsWith("canine") ? 0.092 : 0.113 / 1.389 ** 2;
  if (Math.abs(p.koreanMean - wantKMean) > 1e-3) fail.push(`${p.name}: Korean band mean ${p.koreanMean} is not the published one`);
  if (Math.abs(p.koreanSd - wantKSd) > 2e-3) fail.push(`${p.name}: Korean band SD ${p.koreanSd} is not the published one`);
  if (Math.abs(p.koreanSdDistance - (p.ratio - p.koreanMean) / p.koreanSd) > 1e-6) fail.push(`${p.name}: Korean SD distance is wrong`);
  if (p.lowerBound !== p.name.startsWith("canine L")) fail.push(`${p.name}: lower-bound flag is wrong`);
});
console.log(`design page spec ok: ${measurable.length} widths measured, ${good} with a margin at or above zero (model estimate, not validation), ${over} over, ` +
  `${spec.teeth.filter((t) => t.lower_bound).length} lower bound, ` +
  `${spec.teeth.filter((t) => t.increment_mm !== null).length} increments printed, ` +
  `${spec.teeth.filter((t) => t.increment_flagged).length} flagged, ${proposed} proposed`);

// the proposal's rules, as rules: a mean is not a target, a lower bound is not a width, and a difference this method
// cannot call does not become a proposal
const cases: { w: number; band: readonly [number, number]; lower: boolean; want: string; why: string }[] = [
  { w: 9.0, band: [8.5, 9.5], lower: false, want: "no change proposed", why: "inside the band" },
  { w: 9.5, band: [8.5, 9.5], lower: false, want: "no change proposed", why: "on the upper bound" },
  { w: 9.6, band: [8.5, 9.5], lower: false, want: "no change proposed: 0.10 mm outside", why: "outside by less than the frames agree to" },
  { w: 11.0, band: [8.5, 9.5], lower: false, want: "narrow by 1.50 to 2.50 mm", why: "outside by more than the frames agree to" },
  { w: 5.0, band: [6.5, 7.5], lower: false, want: "widen by 1.50 to 2.50 mm", why: "below the band, outside by more than the frames agree to" },
  { w: 7.11, band: [7.5, 8.5], lower: true, want: "no proposal", why: "a minimum is not a width" },
];
for (const c of cases) {
  const got = proposalText(c.w, c.band, c.lower);
  if (!got.startsWith(c.want)) fail.push(`proposal ${c.w} mm in [${c.band.join(", ")}]${c.lower ? " as a minimum" : ""}: got "${got}", expected "${c.want}" (${c.why})`);
  if (got.includes("0.618") || /ideal|perfect|flawless/i.test(got)) fail.push(`proposal ${c.w} mm: carries a word or a golden-proportion number it must not ("${got}")`);
  if (c.lower && /\d\.\d\d mm/.test(got)) fail.push(`proposal ${c.w} mm as a minimum: prints a millimetre ("${got}")`);
}
if (AGREEMENT_MAX_MM !== 1.07) fail.push("the agreement band is not the 1.07 mm the frames support");


// the spread across scored arrangements: read across the same set, never a second search
const mk = (mm: number[]) => ({ boundaries: [0, 1, 2, 3, 4, 5, 6], k: 20, mm, plain: 0, trim1: 0, loo: 0, rms: 0, looRms: 0, sym: 0 });
const sp = spreadOf([mk([7.1, 6.9, 9.5, 9.1, 7.3, 8.0]), mk([7.4, 7.0, 9.3, 9.4, 7.5, 8.2])]);
if (sp.n !== 2) fail.push(`spread: n ${sp.n} is not the 2 arrangements given`);
if (sp.min.join() !== "7.1,6.9,9.3,9.1,7.3,8") fail.push(`spread: min ${sp.min.join()} is wrong`);
if (sp.max.join() !== "7.4,7,9.5,9.4,7.5,8.2") fail.push(`spread: max ${sp.max.join()} is wrong`);
if (Math.abs(sp.span[2] - 0.2) > 1e-9) fail.push(`spread: central L span ${sp.span[2]} is not 0.2`);
if (spreadOf([]).n !== 0) fail.push("spread of no arrangements must be n 0, not a fabricated range");
if (spreadOf([mk([7, 7, 7, 7, 7, 7])]).span.some((v) => v !== 0)) fail.push("one arrangement must give a zero span");


// the two withholding gates: a width proposal may not sit on a tooth whose own ratio says the boundary is suspect
const prop = (name: string, sdThai: number, sdKorean: number) => ({
  name,
  ratio: 1,
  mean: 1,
  sd: 0.06,
  sdDistance: sdThai,
  koreanMean: 1,
  koreanSd: 0.06,
  koreanSdDistance: sdKorean,
  lowerBound: false,
});
const propsQuiet = [prop("lateral L / central L", 0.5, -0.4), prop("canine L / lateral L", 1.0, 1.0)];
if (withholdReason(1, propsQuiet, 5) !== null) fail.push("a quiet ratio on both bands must not withhold a proposal");
if (withholdReason(0, propsQuiet, 5) !== null) fail.push("the canine row must read the canine to lateral ratio, not the lateral one");
const propsLoud = [prop("lateral L / central L", 7.9, 8.2), prop("canine L / lateral L", 2.4, 3.0)];
if (withholdReason(1, propsLoud, 5) !== "ratio") fail.push("a ratio outside both bands by the clinical cut must withhold");
if (withholdReason(2, propsLoud, 5) !== "ratio") fail.push("the central must inherit the ratio on its own side");
if (withholdReason(4, propsLoud, 5) !== null) fail.push("the loud ratio on the left must not withhold a right-side tooth");
const propsHalf = [prop("lateral L / central L", 2.4, 0.5), prop("canine L / lateral L", 0.5, 2.4)];
if (withholdReason(1, propsHalf, 5) !== null) fail.push("outside ONE band is not outside both: that must not withhold");
if (withholdReason(1, propsQuiet, 1) !== "single") fail.push("a single arrangement must withhold every proposal");
if (SD_CLINICAL_CUT !== 1.8) fail.push(`the clinical cut ${SD_CLINICAL_CUT} is not the 1.8 SD the curated rows carry`);
if (!(1.79 < SD_CLINICAL_CUT && SD_CLINICAL_CUT <= 1.81)) fail.push("the clinical cut is not at the curated rows' distance");

// this file pushed failures and then printed ok without ever reading them: a green run proved nothing
if (fail.length) {
  console.error("design page spec FAILED");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}

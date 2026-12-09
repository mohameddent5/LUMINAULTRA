/**
 * The finding vocabulary: does a wide finder read as "cannot tell" rather than as a deviation, does a window have to
 * name its source, and can a categorical observation grow a probability it has no model for.
 *
 * The first check is the defect this module exists to prevent, reproduced from the reference file: a value sitting at
 * the centre of its window with an error wider than the window, which their `finding()` printed as "outside".
 */
import assert from "node:assert/strict";
import {
  assess,
  classFinding,
  formatFinding,
  windowOf,
  type WindowSource,
} from "../client/src/lib/assessment";
import { censoredLower, estimated, estimatedNoSd, format, measured, notObservable } from "../client/src/lib/measurement";
import { levelOf, projectFinding, rangeText } from "../client/src/lib/findingView";
import { AXIS_AGREE_DEG, axisReading } from "../client/src/lib/assessmentFamilies";
import { CASES as PIN_CASES } from "./pin-projection";
import { readFileSync } from "node:fs";
import {
  PLACEHOLDER_BOUNDARY_SD_MM,
  boundaryBound,
  withBoundaryBound,
  type ContourResidual,
} from "../client/src/lib/boundarySd";

let f = 0;
const check = (n: string, ok: boolean) => {
  console.log(ok ? "  ok  " : "  FAIL", n);
  if (!ok) f++;
};
const throws = (n: string, fn: () => unknown) => {
  try {
    fn();
    check(n, false);
  } catch {
    check(n, true);
  }
};

const UNCAL: WindowSource = { kind: "uncalibrated", label: "ours, no calibration" };
const CITED: WindowSource = { kind: "cited", label: "a paper", url: "https://example.invalid/x" };
const w = (low: number | null, high: number | null, src: WindowSource = UNCAL) =>
  windowOf("w", "mm", low, high, src);

// --- the defect: a value at the centre of its window with an error wider than the window -----------------
{
  const win = w(0.3, 1.2); // width 0.9, centre 0.75
  const a = assess("zenith_offset_11", "zenith offset", measured(0.70, 2.12, "mm", "probe"), win);
  check("centre of window, sd 2.12 > half-width 0.45 -> indeterminate", a.status === "indeterminate");
  check("...and it names the finder as the limit, not the assessment", a.limiting === "measurement");
  check("...and no probability is reported for it", a.pInWindow === null);
  check("...and the sentence says the error is wider than the window", a.why.includes("wider than the window"));
  check("...and it never reads as a deviation", a.status !== "deviation");

  // the same window with an error just inside the guard: the probability band alone still refuses
  const b = assess("x", "x", measured(0.75, 0.44, "mm", "probe"), win);
  check("centre of window, sd 0.44 -> indeterminate by the band, not by the guard", b.status === "indeterminate");
  check("...and a probability was computed", b.pInWindow !== null && b.pInWindow > 0.6 && b.pInWindow < 0.8);
}

// --- the three states on a clean reading ---------------------------------------------------------------
{
  const win = w(0.3, 1.2);
  const within = assess("a", "a", measured(0.8, 0.05, "mm", "probe"), win);
  check("value well inside -> within", within.status === "within");
  check("within carries p close to 1", (within.pInWindow ?? 0) > 0.99);
  const dev = assess("b", "b", measured(2.0, 0.1, "mm", "probe"), win);
  check("value well outside -> deviation", dev.status === "deviation");
  const mid = assess("c", "c", measured(1.15, 0.1, "mm", "probe"), win);
  check("value at the edge -> indeterminate, not a coin toss", mid.status === "indeterminate");
  // pin the cut-off itself: P(deviation) 0.894 is indeterminate at 0.9 and a deviation at 0.8, so a loosened
  // cut-off cannot pass this suite silently.
  const pin = assess("d", "d", measured(1.45, 0.2, "mm", "probe"), win);
  check("P(deviation) 0.89 -> still indeterminate (pins the cut-off at 0.9)", pin.status === "indeterminate");
  const pin2 = assess("e", "e", measured(1.5, 0.2, "mm", "probe"), win);
  check("P(deviation) 0.93 -> deviation (pins the cut-off from the other side)", pin2.status === "deviation");
}

// --- inputs that cannot carry a probability -------------------------------------------------------------
{
  const win = w(0.3, 1.2);
  const nosd = assess("a", "a", estimatedNoSd(0.9, "mm", "iris", "prior", "iris size not measured on this frame"), win);
  check("estimated with no sd -> indeterminate", nosd.status === "indeterminate");
  check("...limited by the input", nosd.limiting === "input");
  check("...and the reason names the missing error bar", nosd.why.includes("no error bar"));
  const none = assess("b", "b", notObservable("mm", "margin not visible"), win);
  check("not observable -> indeterminate", none.status === "indeterminate" && none.limiting === "input");
  const rej = assess("c", "c", notObservable("mm", "frame rejected"), win);
  check("rejected input -> indeterminate", rej.status === "indeterminate");
  const cens = assess("d", "d", censoredLower(1.4, 0.2, "mm", "lip"), win);
  check("censored lower bound -> indeterminate, not a pass", cens.status === "indeterminate");
  const est = assess("e", "e", estimated(0.8, 0.1, "mm", "box", "estimated from the box"), win);
  check("an estimate with an sd is judged like any other number", est.status === "within");
}

// --- one-sided windows: no sentinel anywhere ------------------------------------------------------------
{
  const win = w(null, 0.5);
  const dev = assess("asym", "asymmetry", measured(0.9, 0.1, "mm", "mirror"), win);
  check("one-sided window, clear excess -> deviation", dev.status === "deviation");
  const wide = assess("asym2", "asymmetry", measured(0.9, 2.0, "mm", "mirror"), win);
  check("one-sided window, wide finder -> indeterminate (no 1e3 escape)", wide.status === "indeterminate");
  check("...and it names the finder", wide.limiting === "measurement");
  const above = w(0.3, null);
  const low = assess("z", "z", measured(0.0, 0.05, "mm", "probe"), above);
  check("one-sided window on the other side -> deviation", low.status === "deviation");
}

// --- the window has to name its source ------------------------------------------------------------------
{
  throws("a window with no bounds throws", () => w(null, null));
  throws("low >= high throws", () => windowOf("w", "mm", 1.0, 1.0, UNCAL));
  throws("a cited window with no url throws", () => windowOf("w", "mm", 0, 1, { kind: "cited", label: "x", url: "" }));
  throws("an uncalibrated window with no label throws", () => windowOf("w", "mm", 0, 1, { kind: "uncalibrated", label: " " }));
  throws("a non-finite bound throws", () => windowOf("w", "mm", 0, Number.POSITIVE_INFINITY, UNCAL));
  throws("a unit mismatch throws", () => assess("u", "u", measured(1, 0.1, "deg", "s"), windowOf("w", "mm", 0, 1, UNCAL)));
}

// --- provisional: an uncalibrated window is visibly ours and unmeasured ---------------------------------
{
  const u = assess("a", "a", measured(0.8, 0.05, "mm", "probe"), w(0.3, 1.2, UNCAL));
  const c = assess("b", "b", measured(0.8, 0.05, "mm", "probe"), w(0.3, 1.2, CITED));
  check("uncalibrated window -> provisional", u.provisional === true);
  check("cited window -> not provisional", c.provisional === false);
  check("...and the text says the window is uncalibrated", formatFinding(u).includes("window uncalibrated"));
  check("...and a cited window's text does not", !formatFinding(c).includes("uncalibrated"));
}

// --- exact zero error -----------------------------------------------------------------------------------
{
  const win = w(0.3, 1.2);
  check("sd 0 inside -> within", assess("a", "a", measured(0.8, 0, "mm", "s"), win).status === "within");
  check("sd 0 outside -> deviation", assess("b", "b", measured(1.5, 0, "mm", "s"), win).status === "deviation");
}

// --- a class has no probability field at all ------------------------------------------------------------
{
  const c = classFinding("smile_arc", "smile arc", "consonant", UNCAL);
  check("a class carries its value", c.value === "consonant");
  check("a class has no probability field", !("pInWindow" in (c as unknown as Record<string, unknown>)));
  check("a class says where its boundaries came from", c.why.includes("no cut-offs are published"));
  throws("a class with no source label throws", () => classFinding("s", "s", "consonant", { kind: "uncalibrated", label: "" }));
}

// --- the text -------------------------------------------------------------------------------------------
{
  const win = w(0.3, 1.2);
  const t = formatFinding(assess("a", "zenith offset", measured(0.8, 0.05, "mm", "probe"), win));
  check("text for within names the window", t.includes("within") && t.includes("0.3 to 1.2 mm"));
  const d = formatFinding(assess("b", "zenith offset", measured(2.0, 0.1, "mm", "probe"), win));
  check("text for a deviation says outside", d.includes("outside"));
  const i = formatFinding(assess("c", "zenith offset", measured(0.70, 2.12, "mm", "probe"), win));
  check("text for indeterminate says cannot tell", i.includes("cannot tell"));
}


// --- the boundary bound: worst contour, weakest coverage, coverage gates the number ---------------------
{
  const SCALE = 1 / 21.3; // mm per px on the ruler frame
  const r = (tooth: string, medianPx: number, fracWithin: number, n = 120): ContourResidual => ({ tooth, medianPx, fracWithin, n });

  const two = [r("11", 4, 0.95), r("13", 30, 0.9)];
  const b = boundaryBound(two, SCALE);
  check("boundary bound is measured, not the placeholder", b.kind === "lower_bound");
  const mm = b.kind === "lower_bound" ? b.mm : -1;
  check("the WORST contour sets the bound, not the mean", Math.abs(mm - 30 * SCALE) < 1e-9);
  check("...and it is not the mean of the two", Math.abs(mm - ((4 + 30) / 2) * SCALE) > 1e-3);
  check("...and the bound names the contour that set it", b.kind === "lower_bound" && b.tooth === "13");
  check("...and the note says the true error is at least this", b.kind === "lower_bound" && b.note.includes("at least"));

  const weak = boundaryBound([r("11", 4, 0.95), r("13", 2, 0.72)], SCALE);
  check("coverage is the WEAKEST contour's, not the worst's", weak.kind === "lower_bound" && weak.coverage === 0.72);

  const lowCov = boundaryBound([r("11", 4, 0.95), r("13", 2, 0.35)], SCALE);
  check("a low-coverage contour produces no number at all", lowCov.kind === "no_measure");
  check("...and the refusal states the coverage", lowCov.kind === "no_measure" && lowCov.coverage === 0.35);
  check("...and names the contour", lowCov.kind === "no_measure" && lowCov.why.includes("13"));

  const few = boundaryBound([r("11", 4, 0.95, 6)], SCALE);
  check("too few points produces no number", few.kind === "no_measure");

  const none = boundaryBound([], SCALE);
  check("no residual at all -> the placeholder", none.kind === "placeholder" && none.mm === PLACEHOLDER_BOUNDARY_SD_MM);
  check("...and the note labels it a PLACEHOLDER in the output", none.kind === "placeholder" && none.note.includes("PLACEHOLDER"));

  check("no scale -> no measure", boundaryBound(two, 0).kind === "no_measure");
}

// --- a lower-bound sd can never support a "within" -------------------------------------------------------
{
  const win = w(0.3, 1.2);
  const tight = boundaryBound([{ tooth: "11", medianPx: 2, fracWithin: 0.95, n: 120 }], 1 / 21.3);
  const v = withBoundaryBound(0.8, "mm", "contour agreement", tight);
  check("a bound becomes an estimated value whose basis says so", v.status === "estimated" && v.basis.includes("lower bound"));
  const a = assess("a", "a", v, win, { sdIsLowerBound: true });
  check("a value that would read within instead reads indeterminate", a.status === "indeterminate");
  check("...and the sentence says the error is a lower bound", a.why.includes("lower bound"));
  const far = assess("b", "b", withBoundaryBound(3.0, "mm", "contour agreement", tight), win, { sdIsLowerBound: true });
  check("a deviation still stands on a lower-bound error", far.status === "deviation");
  // an error wider than the window blocks a "within" but must not block a supported deviation
  const wideBound = boundaryBound([{ tooth: "11", medianPx: 30, fracWithin: 0.95, n: 120 }], 1 / 21.3);
  const wideFar = assess("w", "w", withBoundaryBound(3.0, "mm", "contour agreement", wideBound), win, { sdIsLowerBound: true });
  check("an error wider than the window still permits a deviation", wideFar.status === "deviation");
  const wideMid = assess("wm", "wm", withBoundaryBound(0.8, "mm", "contour agreement", wideBound), win, { sdIsLowerBound: true });
  check("...but not a within, and it says the error is wider than the window", wideMid.status === "indeterminate" && wideMid.why.includes("wider than the window"));
  const none = withBoundaryBound(0.8, "mm", "contour agreement", boundaryBound([{ tooth: "11", medianPx: 3, fracWithin: 0.2, n: 120 }], 1 / 21.3));
  check("a coverage refusal becomes a number with no sd", none.status === "estimated_no_sd");
  const ai = assess("c", "c", none, win);
  check("...so the finding is indeterminate on the INPUT side", ai.status === "indeterminate" && ai.limiting === "input");
}


// --- the display projection: three states map one to one, and an indeterminate row stops printing a number -----
{
  const win = w(0.3, 1.2);
  const within = projectFinding(assess("a", "zenith offset", measured(0.8, 0.05, "mm", "probe"), win));
  const dev = projectFinding(assess("b", "zenith offset", measured(2.0, 0.1, "mm", "probe"), win));
  const indet = projectFinding(assess("c", "zenith offset", measured(0.70, 2.12, "mm", "probe"), win));
  check("within projects to level ok", within.level === "ok");
  check("deviation projects to level check", dev.level === "check");
  check("indeterminate projects to level note", indet.level === "note");
  check("an indeterminate row carries its reason in unreliable", !!indet.unreliable && indet.unreliable.includes("wider than the window"));
  check("a settled row carries no unreliable", !within.unreliable && !dev.unreliable);
  check("the range string is the window", rangeText(assess("d", "d", measured(0.8, 0.05, "mm", "p"), win)) === "range 0.3 to 1.2 mm");
  check("a one-sided window reads as a range too", rangeText(assess("e", "e", measured(0.2, 0.05, "mm", "p"), w(null, 0.5))) === "range <= 0.5 mm");
  check("the numeric rides along for consensus", within.num === 0.8);
  check("levelOf maps the three states", levelOf(assess("f", "f", measured(0.8, 0.05, "mm", "p"), win)) === "ok");
}


// --- the pinned projection: exact output across the three states, so a wording change shows up as a diff ----------
{
  const pins = JSON.parse(readFileSync("script/fixtures/screen-projection-pins.json", "utf8")) as {
    id: string;
    status: string;
    limiting: string;
    projected: Record<string, unknown>;
  }[];
  check("the pin fixture covers every state", new Set(pins.map((p) => p.status)).size === 3);
  let same = 0;
  for (const p of pins) {
    const f = PIN_CASES.find((c) => c.id === p.id)!;
    const got = projectFinding(f) as unknown as Record<string, unknown>;
    if (JSON.stringify(got) === JSON.stringify(p.projected)) same++;
    else console.log(`    pin ${p.id} differs: ${JSON.stringify(got)} vs ${JSON.stringify(p.projected)}`);
  }
  check(`all ${pins.length} pinned projections reproduce exactly`, same === pins.length);
  const indet = pins.filter((p) => p.status === "indeterminate");
  check(
    "no indeterminate pin prints a number in value",
    indet.every((p) => p.projected.value === "not reliable, check by eye"),
  );
  check("...and every indeterminate pin carries its reason", indet.every((p) => typeof p.projected.unreliable === "string"));
  check("a settled pin still prints its value", pins.filter((p) => p.status !== "indeterminate").every((p) => String(p.projected.value).includes("mm")));
}

// --- the axis family on a live surface: the 34-degree row that used to print a sentence into a column of degrees ------
{
  const unsettled = axisReading({ fdi: 11, axisDeg: null, axisSpreadDeg: 34 });
  check("readings 34 degrees apart -> no tilt printed", unsettled.tilt === null);
  check("...the spread is judged against the rule and fails it", unsettled.spread.status === "deviation");
  check("...and the refusal keeps the degrees", (unsettled.refusal ?? "").includes("34 degrees"));

  const soft = axisReading({ fdi: 12, axisDeg: null });
  check("a soft outline is a different reason, not the same word", (soft.refusal ?? "").includes("too soft"));
  check("...and an unreported spread is not observable", soft.spread.status === "indeterminate");

  const settled = axisReading({ fdi: 13, axisDeg: -13, axisSpreadDeg: 2 });
  check("three readings inside the rule -> a tilt is printed", settled.tilt !== null);
  check("...with the spread as its error, not a zero", settled.tilt?.status === "measured" && (settled.tilt?.sd ?? 0) > 1);
  check("...and no refusal", settled.refusal === null);
  check("...and the cell carries the number", settled.tilt ? format(settled.tilt).includes("13") : false);

  const noSpread = axisReading({ fdi: 22, axisDeg: 4 });
  check("no spread reported -> the rule's bound stands in and says PLACEHOLDER", (noSpread.tilt?.source ?? "").includes("PLACEHOLDER"));

  const wide = axisReading({ fdi: 21, axisDeg: 4, axisSpreadDeg: 11 });
  check("a spread inside the rule still prints a tilt", wide.tilt !== null);
  check("the readability band is the documented 12 degrees", AXIS_AGREE_DEG === 12 && (settled.spread.window.high as number) === 12);
}

console.log(f === 0 ? "\nassessment: all checks passed" : `\nassessment: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

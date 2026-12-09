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
import { censoredLower, estimated, estimatedNoSd, measured, notObservable } from "../client/src/lib/measurement";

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

console.log(f === 0 ? "\nassessment: all checks passed" : `\nassessment: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);

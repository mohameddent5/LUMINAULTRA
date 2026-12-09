/**
 * Assessment: the vocabulary a clinical observation speaks before anyone reads a number.
 *
 * The reference file `dsd_clinician.py` shaped this, and the four defects we found in its `finding()` are fixed here.
 * Item 1 of the user's build order (Dec 9).
 *
 * A finding is a Measurement plus the window it is judged against, and it carries its own verdict word, so no surface
 * has to interpret a number to decide what it means. The rules:
 *
 *   1. Three states. `within`, `deviation`, `indeterminate`. Indeterminate covers the middle probability band and the
 *      case where the finder's own error is wider than the window, because both mean the same thing to a clinician:
 *      we cannot tell. Their `finding()` printed "outside" for a value sitting at the centre of its window whenever
 *      the sd was wide (zenith offset +0.70 in a 0.3-1.2 window, sd 2.12 mm, P 0.17): a deviation statement about a
 *      measurement that carries no information.
 *   2. No sentinels. A one-sided window has `low: null` or `high: null`, and no code path ever sees a stand-in for
 *      infinity. Their one-sided windows used +/-1e3 and switched the precision flag off there, so no asymmetry
 *      finding could be called too noisy and a 1e3 lived inside a structure that prints millimetres.
 *   3. Every window carries its source. A window with no calibration says so in the same field (`uncalibrated`), and
 *      a finding judged against one is marked `provisional`, so the surface can print that the window is ours and
 *      unmeasured. Their windows were bare pairs of numbers with no source at all.
 *   4. No probability without an error model. `classFinding()` is the shape for a categorical observation: it has no
 *      probability field at all, so it cannot grow an invented sd. Their smile-arc finding passed P straight in with
 *      sd hard-coded at 0.1.
 *
 * The verdict reuses stats.ts's cut-offs and `phi`, so the app has one decision vocabulary and not two. `limiting`
 * says which side stopped the answer, so a report can say it is the finder that cannot settle it rather than the
 * assessment.
 */
import { type Measurement, type Unit, format, hasNumber } from "./measurement";
import { PLACEHOLDER_DECISION_P_HIGH, PLACEHOLDER_DECISION_P_LOW, phi } from "./stats";

/** Where a window comes from. `uncalibrated` is not a gap in the type, it is the honest answer for our own numbers. */
export type WindowSource =
  | { readonly kind: "cited"; readonly label: string; readonly url: string }
  | { readonly kind: "uncalibrated"; readonly label: string };

export interface IdealWindow {
  readonly id: string;
  readonly unit: Unit;
  /** null means no lower bound. Never a sentinel. */
  readonly low: number | null;
  /** null means no upper bound. Never a sentinel. */
  readonly high: number | null;
  readonly source: WindowSource;
}

export function windowOf(
  id: string,
  unit: Unit,
  low: number | null,
  high: number | null,
  source: WindowSource,
): IdealWindow {
  if (!id || !id.trim()) throw new RangeError("a window needs an id");
  if (low === null && high === null) throw new RangeError(`${id}: a window needs at least one bound`);
  if (low !== null && !Number.isFinite(low)) throw new RangeError(`${id}: low must be finite or null`);
  if (high !== null && !Number.isFinite(high)) throw new RangeError(`${id}: high must be finite or null`);
  if (low !== null && high !== null && !(low < high)) throw new RangeError(`${id}: low must be below high`);
  if (!source.label || !source.label.trim()) throw new RangeError(`${id}: a window must name its source`);
  if (source.kind === "cited" && (!source.url || !source.url.trim())) {
    throw new RangeError(`${id}: a cited window must carry its url`);
  }
  return Object.freeze({ id, unit, low, high, source });
}

export type FindingStatus = "within" | "deviation" | "indeterminate";
/** Which side stopped the answer: the finder's own error, a missing input, or nothing. */
export type Limiting = "none" | "measurement" | "input";

export interface Finding {
  readonly kind: "finding";
  readonly id: string;
  readonly label: string;
  readonly value: Measurement;
  readonly window: IdealWindow;
  readonly status: FindingStatus;
  readonly limiting: Limiting;
  /** P(true value inside the window). null when no probability exists for this input. */
  readonly pInWindow: number | null;
  /** True when the window is ours and uncalibrated, so the verdict is provisional by construction. */
  readonly provisional: boolean;
  /** The sentence a clinician reads. Always present, always names the reason. */
  readonly why: string;
}

function winText(w: IdealWindow): string {
  if (w.low === null) return `<= ${w.high} ${w.unit}`;
  if (w.high === null) return `>= ${w.low} ${w.unit}`;
  return `${w.low} to ${w.high} ${w.unit}`;
}

/**
 * Judge one measurement against one window.
 *
 * Order matters: an input that cannot carry a probability is settled first, then the finder's own width, then the
 * probability bands. A value at the centre of a window with an error wider than the window is `indeterminate` and
 * `limiting: "measurement"`, which is the defect this function exists to prevent.
 */
export function assess(
  id: string,
  label: string,
  value: Measurement,
  window: IdealWindow,
  opts: { sdIsLowerBound?: boolean } = {},
): Finding {
  const provisional = window.source.kind === "uncalibrated";
  const base = { kind: "finding" as const, id, label, value, window, provisional };
  const indet = (limiting: Limiting, why: string): Finding =>
    Object.freeze({ ...base, status: "indeterminate" as const, limiting, pInWindow: null, why });

  if (value.unit !== window.unit) {
    throw new RangeError(`${id}: value is in ${value.unit} but the window is in ${window.unit}`);
  }
  if (!hasNumber(value)) {
    const reason = value.status === "not_observable" || value.status === "rejected" ? value.reason : "no number";
    return indet("input", `no measurement to judge (${value.status}: ${reason})`);
  }
  if (value.status === "estimated_no_sd") {
    return indet("input", `the number has no error bar (${value.sdUnknown}), so it cannot be placed in a window`);
  }
  if (value.status === "censored_lower") {
    return indet("input", "a lower bound cannot be judged against a window, only against one side of it");
  }

  const { low, high } = window;
  const width = low !== null && high !== null ? high - low : null;
  // An error wider than the window cannot support a "within" or an indeterminate-with-a-probability, but it can
  // still support a deviation: a larger error only raises the probability of one, so that verdict is left standing.
  const wideError = width !== null && value.sd > width / 2;

  const pInWindow =
    value.sd === 0
      ? Number((low === null || value.value >= low) && (high === null || value.value <= high))
      : phi(((high === null ? 8 : (high - value.value) / value.sd))) -
        phi((low === null ? -8 : (low - value.value) / value.sd));
  const pDeviation = 1 - pInWindow;
  const status: FindingStatus =
    pDeviation >= PLACEHOLDER_DECISION_P_HIGH ? "deviation" : pDeviation <= PLACEHOLDER_DECISION_P_LOW ? "within" : "indeterminate";

  if (wideError && status !== "deviation") {
    return Object.freeze({
      ...base,
      status: "indeterminate" as const,
      limiting: "measurement" as const,
      pInWindow: null,
      why:
        `the finder's own error (±${value.sd.toFixed(2)} ${value.unit}) is wider than the window (${winText(window)}), ` +
        `so this reading cannot settle it whatever the value is`,
    });
  }

  if (status === "indeterminate") {
    return Object.freeze({
      ...base,
      status,
      limiting: "measurement" as const,
      pInWindow,
      why: `the reading sits too close to the edge of ${winText(window)} for its own error (±${value.sd.toFixed(2)} ${value.unit})`,
    });
  }
  // A lower-bound sd understates the error, so it can never support a "within": the true error is at least this, and
  // a larger one could put the value outside. A deviation only strengthens as the error grows, so it stands.
  if (status === "within" && opts.sdIsLowerBound) {
    return Object.freeze({
      ...base,
      status: "indeterminate" as const,
      limiting: "measurement" as const,
      pInWindow,
      why: `the error is a lower bound (±${value.sd.toFixed(2)} ${value.unit} at least), so the true error could put this outside ${winText(window)}`,
    });
  }
  return Object.freeze({
    ...base,
    status,
    limiting: "none" as const,
    pInWindow,
    why:
      status === "within"
        ? `inside ${winText(window)}`
        : opts.sdIsLowerBound
          ? `outside ${winText(window)} even on the smallest error it could have`
          : `outside ${winText(window)}`,
  });
}

export interface ClassFinding {
  readonly kind: "class";
  readonly id: string;
  readonly label: string;
  /** The class word. No probability exists for it, and the type has nowhere to put one. */
  readonly value: string;
  readonly source: WindowSource;
  readonly why: string;
}

/** A categorical observation: a class and where the class boundaries came from. It cannot carry a probability. */
export function classFinding(id: string, label: string, value: string, source: WindowSource): ClassFinding {
  if (!value || !value.trim()) throw new RangeError(`${id}: a class needs a value`);
  if (!source.label || !source.label.trim()) throw new RangeError(`${id}: a class must name where its boundaries came from`);
  if (source.kind === "cited" && (!source.url || !source.url.trim())) {
    throw new RangeError(`${id}: a cited class must carry its url`);
  }
  const why =
    source.kind === "uncalibrated"
      ? `${source.label}; no cut-offs are published for it, so it is a label and not a verdict`
      : source.label;
  return Object.freeze({ kind: "class" as const, id, label, value, source, why });
}

/** The one place a finding becomes text. No surface formats its own. */
export function formatFinding(f: Finding): string {
  const prov = f.provisional ? ` (window uncalibrated: ${f.window.source.label})` : "";
  switch (f.status) {
    case "within":
      return `${f.label}: ${format(f.value)} — within ${winText(f.window)}${prov}`;
    case "deviation":
      return `${f.label}: ${format(f.value)} — outside ${winText(f.window)}${prov}`;
    case "indeterminate":
      return `${f.label}: ${format(f.value)} — cannot tell: ${f.why}${prov}`;
  }
}

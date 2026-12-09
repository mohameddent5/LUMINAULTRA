/**
 * A number that carries how it was obtained, so no display or export path can print one that was never measured.
 *
 * The guarantee is in the type, not in a code review. `Measurement` is branded with a module-private symbol, so only the
 * factories below can build one, and a plain `number` cannot be passed where a `Measurement` is wanted: it fails to
 * compile. `script/test-measurement.ts` holds that failure as a test (it type-checks a fixture that tries it and requires
 * tsc to refuse), so deleting the brand turns the suite red instead of quietly widening the signature.
 *
 * Statuses follow the dental_kb reference package (`src/dentalkb/measurement.py`), which the user asked us to follow:
 *
 *   measured        held with an error bar we can state
 *   estimated       held without a defensible error bar (iris-based millimetres). Every surface that prints one says
 *                   approximate; it never gates a clinical decision
 *   censored_lower  the true value is at least this (a crown whose gingival margin sits under the lip)
 *   not_observable  this view cannot show it. Carries no number
 *   rejected        observed but failed a gate. Carries no number
 *
 * Two guards live in the constructors and cannot be bypassed: not_observable and rejected cannot hold a number, and a
 * measured value cannot exist without an sd. Where we hold a number but cannot state its error we say so by name
 * (estimated with `sdUnknown`), because an sd of 0 would claim a certainty nobody measured.
 */

const BRAND: unique symbol = Symbol("measurement");

export type MeasurementStatus = "measured" | "estimated" | "censored_lower" | "not_observable" | "rejected";

export interface Measurement {
  readonly [BRAND]: true;
  readonly status: MeasurementStatus;
  /** null only where the status says there is no number to hold. */
  readonly value: number | null;
  /** null where no error bar can be stated; the reason then lives in sdUnknown. */
  readonly sd: number | null;
  /** "px", "mm", "%", "deg", or "" for a bare ratio. */
  readonly unit: string;
  /** Where the number came from, or why there is none. Printed beside it, never dropped. */
  readonly basis: string;
  /** Named reason an sd is absent. Required whenever a numbered status has sd === null. */
  readonly sdUnknown?: string;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function build(m: Omit<Measurement, typeof BRAND>): Measurement {
  const numbered = m.status === "measured" || m.status === "estimated" || m.status === "censored_lower";
  if (!numbered) {
    if (m.value !== null || m.sd !== null) throw new Error(`${m.status} cannot hold a number: ${m.basis}`);
    return { ...m, [BRAND]: true } as Measurement;
  }
  if (!finite(m.value)) throw new Error(`${m.status} needs a finite value`);
  if (m.sd === null) {
    if (!m.sdUnknown || !m.sdUnknown.trim()) throw new Error(`${m.status} without an sd must name why in sdUnknown`);
  } else if (!finite(m.sd) || m.sd < 0) throw new Error("sd must be a finite number >= 0");
  if (m.status === "measured" && m.sd === null) throw new Error("measured needs an sd; use estimated with sdUnknown when there is none");
  return { ...m, [BRAND]: true } as Measurement;
}

export const measured = (value: number, sd: number, unit: string, basis: string): Measurement =>
  build({ status: "measured", value, sd, unit, basis });

/** A number we hold but whose error we cannot state. `sdUnknown` names why; it is not optional. */
export const estimated = (value: number, unit: string, basis: string, sdUnknown: string, sd: number | null = null): Measurement =>
  build({ status: "estimated", value, sd, unit, basis, sdUnknown });

export const censoredLower = (value: number, sd: number | null, unit: string, basis: string, sdUnknown?: string): Measurement =>
  build({ status: "censored_lower", value, sd, unit, basis, ...(sd === null ? { sdUnknown: sdUnknown ?? "no error bar recorded" } : {}) });

export const notObservable = (unit: string, why: string): Measurement =>
  build({ status: "not_observable", value: null, sd: null, unit, basis: why });

export const rejected = (unit: string, why: string): Measurement =>
  build({ status: "rejected", value: null, sd: null, unit, basis: why });

/** Whether a number may be printed at all. */
export const holdsNumber = (m: Measurement): boolean => m.value !== null;

/** 95 per cent interval, or null where there is no error bar to draw. Never invents one. */
export const interval = (m: Measurement, k = 1.96): [number, number] | null =>
  m.value === null || m.sd === null ? null : [m.value - k * m.sd, m.value + k * m.sd];

/** Abramowitz and Stegun 7.1.26, |error| < 1.5e-7, which is far below any sd we can state. */
function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

const phi = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

/** P(|true - target| > tol) under a Gaussian error model, or null when there is no sd to say it with. */
export function probExceeds(m: Measurement, target: number, tol: number): number | null {
  if (m.value === null) return null;
  if (m.sd === null) return null;
  const d = m.value - target;
  if (m.sd === 0) return Math.abs(d) > tol ? 1 : 0;
  return phi((-tol - d) / m.sd) + 1 - phi((tol - d) / m.sd);
}

export type Decision = "deviation" | "within" | "indeterminate";

/** PLACEHOLDER cut-offs (0.9 / 0.1), the reference package's own defaults, not clinical risk tolerances we measured. */
export const DECISION_P_HIGH = 0.9;
export const DECISION_P_LOW = 0.1;
export const DECISION_CUTOFF_NOTE = "cut-offs 0.9 and 0.1 are placeholders from the reference package, not calibrated";

/**
 * Three-way decision: deviation, within, or indeterminate. Anything we cannot say with an sd is indeterminate, which is
 * the whole point: a value with no error bar must not read as a pass.
 */
export function decide(m: Measurement, target: number, tol: number, pHigh = DECISION_P_HIGH, pLow = DECISION_P_LOW): Decision {
  const p = probExceeds(m, target, tol);
  if (p === null) return "indeterminate";
  return p >= pHigh ? "deviation" : p <= pLow ? "within" : "indeterminate";
}

export interface FormatOptions {
  decimals?: number;
  /** appended to an estimated value; "approximate" unless a surface needs its own word. */
  approximateWord?: string;
}

/**
 * The one way a Measurement becomes text. A number always arrives with its status mark and its unit: an estimated value
 * prints with a leading approx sign and the word approximate, a censored one with a leading >= sign, and a status with no
 * number prints its reason and nothing else.
 */
export function formatMeasurement(m: Measurement, opts: FormatOptions = {}): string {
  const d = opts.decimals ?? 1;
  const unit = m.unit && m.unit !== "%" ? ` ${m.unit}` : m.unit;
  if (m.status === "not_observable" || m.status === "rejected") return m.basis;
  if (m.value === null) return m.basis; // unreachable through the factories; a guard, not a path
  const n = `${m.value.toFixed(d)}${unit}`;
  if (m.status === "censored_lower") return `>= ${n}`;
  if (m.status === "estimated") return `~ ${n} (${opts.approximateWord ?? "approximate"})`;
  return n;
}

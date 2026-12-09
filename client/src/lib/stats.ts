/**
 * ADOPTED from the dental_kb reference package, `ts/src/stats.ts`. Their code; one divergence, marked WHERE WE DIFFER:
 * the two decision cut-offs are named PLACEHOLDER_* here, because they are the reference package's defaults and not
 * calibrated on our data, and a surface that depends on them must be able to say so.
 */
import { type Measurement, hasNumber } from './measurement';

/** Abramowitz & Stegun 7.1.26, |error| < 1.5e-7. */
export function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
export const phi = (x: number): number => 0.5 * (1 + erf(x / Math.SQRT2));

export type Verdict = 'deviation' | 'within' | 'indeterminate';
export interface Decision { verdict: Verdict; p: number | null; basis: Measurement['status'] }

/** WHERE WE DIFFER: named, because they are not calibrated on our data. */
export const PLACEHOLDER_DECISION_P_HIGH = 0.9;
export const PLACEHOLDER_DECISION_P_LOW = 0.1;
export const PLACEHOLDER_NOTE = 'decision cut-offs are the reference package defaults, not calibrated on our data';

/**
 * P(|true - target| > tol) under a Gaussian error model.
 * deviation if p >= pHi, within if p <= pLo, else indeterminate. pHi/pLo are ASM defaults.
 * Censored, missing and rejected inputs are always indeterminate.
 * WHERE WE DIFFER: so is an estimate with no sd, which cannot say p at all.
 */
export function decide(
  m: Measurement,
  target: number,
  tol: number,
  pHi = PLACEHOLDER_DECISION_P_HIGH,
  pLo = PLACEHOLDER_DECISION_P_LOW,
): Decision {
  if (!hasNumber(m) || m.status === 'censored_lower' || m.status === 'estimated_no_sd') {
    return { verdict: 'indeterminate', p: null, basis: m.status };
  }
  const d = m.value - target;
  const p = m.sd === 0 ? Number(Math.abs(d) > tol) : phi((-tol - d) / m.sd) + 1 - phi((tol - d) / m.sd);
  const verdict: Verdict = p >= pHi ? 'deviation' : p <= pLo ? 'within' : 'indeterminate';
  return { verdict, p, basis: m.status };
}

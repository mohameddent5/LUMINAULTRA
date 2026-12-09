/**
 * Measurement: the only type allowed to carry a number to the UI, export or any decision.
 *
 * ADOPTED from the dental_kb reference package, `ts/src/measurement.ts` (the user's decision: their modules are the base,
 * ours were duplicates). Their comments and their four guards are kept as they wrote them. Two things are ours, and both
 * are marked WHERE WE DIFFER below:
 *
 *   1. an `estimated_no_sd` status. Their type requires every estimate to carry sd > 0, so it has no state for a number
 *      we hold whose error we cannot state. The user's ruling on iris-based millimetres is that they are estimated,
 *      labelled approximate and never gate anything; under their type those millimetres would become not_observable,
 *      which would silently change what the app says about a measurement he has already decided on. So the state is
 *      added here, it carries the reason its sd is unknown in `sdUnknown`, and it cannot gate.
 *   2. the display text for that state.
 *
 * Why the rest prevents invented numbers:
 *  - Values exist ONLY on 'measured' | 'estimated' | 'estimated_no_sd' | 'censored_lower'.
 *  - 'not_observable' and 'rejected' have no `value` field at all, so `m.value` does not compile.
 *  - Objects are branded: a plain `{status:'measured', value:5}` literal is not assignable.
 *    The only constructors are the functions below, and they validate.
 *  - Display goes through format(); gating goes through canGate(), which accepts 'measured' only.
 */
declare const brand: unique symbol;
type Brand = { readonly [brand]: true };

export type Unit = 'mm' | 'px' | 'deg' | 'ratio' | 'mm_per_px';

interface Numeric {
  readonly value: number;
  readonly sd: number;
  readonly unit: Unit;
  readonly source: string;
}

export type Measured = Numeric & Brand & { readonly status: 'measured' };
/** Derived from a population prior (e.g. iris size). Never usable for clinical gating. */
export type Estimated = Numeric & Brand & { readonly status: 'estimated'; readonly basis: string };
/** WHERE WE DIFFER: a number we hold whose error we cannot state. Never usable for clinical gating. */
export type EstimatedNoSd = Brand & {
  readonly status: 'estimated_no_sd';
  readonly value: number;
  readonly unit: Unit;
  readonly source: string;
  readonly basis: string;
  /** Named reason there is no error bar. Required: an estimate without one has to say why. */
  readonly sdUnknown: string;
};
/** True value is >= value (e.g. crown partly hidden by the lip). */
export type CensoredLower = Numeric & Brand & { readonly status: 'censored_lower' };
export type NotObservable = Brand & { readonly status: 'not_observable'; readonly unit: Unit; readonly reason: string };
export type Rejected = Brand & { readonly status: 'rejected'; readonly unit: Unit; readonly reason: string };

export type Measurement = Measured | Estimated | EstimatedNoSd | CensoredLower | NotObservable | Rejected;
export type WithNumber = Measured | Estimated | EstimatedNoSd | CensoredLower;

function check(value: number, sd: number): void {
  if (!Number.isFinite(value)) throw new RangeError('measurement value must be finite');
  if (!Number.isFinite(sd) || sd < 0) throw new RangeError('measurement sd must be finite and >= 0');
}

function seal<T>(o: object): T {
  return Object.freeze(o) as unknown as T;
}

export function measured(value: number, sd: number, unit: Unit, source: string): Measured {
  check(value, sd);
  return seal<Measured>({ status: 'measured', value, sd, unit, source });
}
export function estimated(value: number, sd: number, unit: Unit, source: string, basis: string): Estimated {
  check(value, sd);
  if (!(sd > 0)) throw new RangeError('an estimate must carry sd > 0');
  return seal<Estimated>({ status: 'estimated', value, sd, unit, source, basis });
}
/** WHERE WE DIFFER: the state their type does not have. sd is absent, and `sdUnknown` names why. */
export function estimatedNoSd(value: number, unit: Unit, source: string, basis: string, sdUnknown: string): EstimatedNoSd {
  if (!Number.isFinite(value)) throw new RangeError('measurement value must be finite');
  if (!sdUnknown || !sdUnknown.trim()) throw new RangeError('an estimated value with no sd must name why in sdUnknown');
  return seal<EstimatedNoSd>({ status: 'estimated_no_sd', value, unit, source, basis, sdUnknown });
}
export function censoredLower(value: number, sd: number, unit: Unit, source: string): CensoredLower {
  check(value, sd);
  return seal<CensoredLower>({ status: 'censored_lower', value, sd, unit, source });
}
export function notObservable(unit: Unit, reason: string): NotObservable {
  return seal<NotObservable>({ status: 'not_observable', unit, reason });
}
export function rejected(unit: Unit, reason: string): Rejected {
  return seal<Rejected>({ status: 'rejected', unit, reason });
}

export function hasNumber(m: Measurement): m is WithNumber {
  return m.status === 'measured' || m.status === 'estimated' || m.status === 'estimated_no_sd' || m.status === 'censored_lower';
}
/** Only directly measured values may drive a clinical gate or a hard constraint. */
export function canGate(m: Measurement): m is Measured {
  return m.status === 'measured';
}

/** The ONLY function that turns a measurement into display text. */
/** The unit as a column header already names it. A table cell is 108 px wide, so the cell form carries the symbol and no
 * word: "−26.7°", not "−26.7 deg", and the error bar belongs in the note under the table where it has room to be read. */
const UNIT_SYMBOL: Record<Unit, string> = { mm: 'mm', px: 'px', deg: '\u00b0', ratio: '', mm_per_px: 'mm/px' };

/**
 * WHERE WE DIFFER: the compact display for a table cell. Same rules as format() and the same type check, so a cell cannot
 * print a number that skipped the type; the difference is only that it drops the error bar and writes the unit as a symbol.
 * A surface that uses it owes the error bar in the row's note, which is why it is not the default.
 */
export function formatCell(m: Measurement, digits = 1): string {
  switch (m.status) {
    case 'measured':
      return `${m.value.toFixed(digits)}${UNIT_SYMBOL[m.unit]}`;
    case 'estimated':
    case 'estimated_no_sd':
      return `\u2248${m.value.toFixed(digits)}${UNIT_SYMBOL[m.unit]}`;
    case 'censored_lower':
      return `\u2265${m.value.toFixed(digits)}${UNIT_SYMBOL[m.unit]}`;
    case 'not_observable':
    case 'rejected':
      // The word the surfaces print when no number may be printed at all; the reason goes in the note, never in the cell.
      return '\u2014';
  }
}

export function format(m: Measurement, digits = 1): string {
  switch (m.status) {
    case 'measured':
      return `${m.value.toFixed(digits)} ± ${(1.96 * m.sd).toFixed(digits)} ${m.unit}`;
    case 'estimated':
      return `≈ ${m.value.toFixed(digits)} ± ${(1.96 * m.sd).toFixed(digits)} ${m.unit} (estimated)`;
    case 'estimated_no_sd':
      // WHERE WE DIFFER: the approximate mark and the word, and the reason there is no error bar.
      return `≈ ${m.value.toFixed(digits)} ${m.unit} (approximate, no error bar: ${m.sdUnknown})`;
    case 'censored_lower':
      return `≥ ${m.value.toFixed(digits)} ${m.unit}`;
    case 'not_observable':
      return `— (not observable: ${m.reason})`;
    case 'rejected':
      return `— (rejected: ${m.reason})`;
  }
}

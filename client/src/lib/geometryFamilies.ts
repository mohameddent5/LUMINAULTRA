/**
 * The geometry bands: the numbers a screening row is judged against, in one named place with their source.
 *
 * Item 3 of the Dec 9 build order, the geometry rows. Every row in `screening.measureLines` used to carry its cut-off as a
 * ternary written inside the row (`a > 5 ? "check" : a > 2 ? "note" : "ok"`), so the threshold existed only where it was
 * compared and no surface could say what a row was judged against. The bands live here now: one entry per row, the note band
 * and the check band, each an `IdealWindow` with its source, and `geometryLevel` is the only thing that turns a number into a
 * level.
 *
 * What this does NOT do, on purpose. It does not put an sd on any of these rows, and it does not ask `assess` for a
 * probability: the app has no measured error model for a landmark it read off a face mesh, and inventing one here would print
 * a confidence interval over a number that has never been validated against a caliper. The windows are still the app's own
 * screening choices, which is what `uncalibrated` says in the type. Giving a row a real error and letting the probability
 * decide its level is a separate change, and it moves printed levels, so it gets its own commit and its own diff.
 *
 * The band bounds are inclusive at the edge and the level is the outer band first, exactly as the rows did before:
 * a value sitting exactly on the note bound is `ok`, and exactly on the check bound is `note`. The tests pin both edges.
 */
import { type IdealWindow, windowOf } from "./assessment";
import type { Unit } from "./measurement";

/** The screen's three levels. Declared here rather than imported from `screening` so this module stays below it. */
export type GeometryLevel = "ok" | "note" | "check";

export interface GeometryBand {
  /** the row id in `measureLines` */
  readonly id: string;
  /** the quantity the row judges, in the row's own terms */
  readonly quantity: string;
  /**
   * True where the row judges a MAGNITUDE: the row hands over a number whose sign carries no meaning (a roll, a turn, a
   * shift, a distance from a curve), and the band is on its size. `geometryLevel` takes the absolute value for these, so a
   * caller that passes a signed number gets the same verdict as the row did when it took the absolute value itself.
   */
  readonly magnitude?: boolean;
  /** outside this band the row reads `note`; null where the row has no note tier */
  readonly note: IdealWindow | null;
  /** outside this band the row reads `check`; null where the row has no check tier */
  readonly check: IdealWindow | null;
}

const w = (id: string, unit: Unit, low: number | null, high: number | null, label: string) =>
  windowOf(id, unit, low, high, { kind: "uncalibrated", label });

/** Both sides of zero, for the rows that judge a magnitude: the same window, mirrored. */
const both = (id: string, unit: Unit, bound: number, label: string) => w(id, unit, -bound, bound, label);

/**
 * The rows, in the order `measureLines` builds them. Every label names where the bound came from and, where the bound is the
 * app's own screening choice, says so: a reader of a row can now find out what it was judged against without reading code.
 */
export const GEOMETRY_BANDS: readonly GeometryBand[] = [
  {
    id: "head-pose",
    magnitude: true,
    quantity: "the larger of the head's sideways and up-or-down turn, degrees",
    note: w("head_pose_note", "deg", 0, 5, "our own screening choice: under about 10 degrees the foreshortening is small"),
    check: w("head_pose_check", "deg", 0, 10, "our own screening choice: past 10 degrees widths and width ratios shrink on the turned side"),
  },
  {
    id: "eye-line",
    magnitude: true,
    quantity: "eye line against the image horizontal, degrees",
    note: w("eye_line_note", "deg", 0, 2, "our own screening choice: above about 2 degrees the angles below it are less reliable"),
    check: w("eye_line_check", "deg", 0, 5, "our own screening choice: past 5 degrees the roll is visible and the row asks for a level retake"),
  },
  {
    id: "commissure",
    magnitude: true,
    quantity: "mouth-corner line against the eye line, degrees",
    note: w("commissure_note", "deg", 0, 2, "the DSD expectation that the two lines are roughly parallel, as a screening choice"),
    check: w("commissure_check", "deg", 0, 4, "our own screening choice, twice the note band; the row states a 1 to 2 degree face-mesh error"),
  },
  {
    id: "thirds",
    quantity: "lower third as a share of the middle third",
    note: w("thirds_note", "ratio", 0.88, 1.12, "the teaching norm of about 100 percent (the row cites PMC3010027); the 12 percent band is our own"),
    check: w("thirds_check", "ratio", 0.75, 1.25, "our own screening choice, twice the note band"),
  },
  {
    id: "lower-third",
    quantity: "subnasale-to-lips over lips-to-menton",
    note: w("lower_third_note", "ratio", 1.3, 2.7, "the teaching norm of about 1 : 2, plus or minus 0.7, which is our own band"),
    check: null,
  },
  {
    id: "midline",
    magnitude: true,
    quantity: "dental midline shift, as a share of the central width",
    note: w("midline_note", "ratio", 0, 0.2, "our own screening choice at a fifth of a central width"),
    check: w("midline_check", "ratio", 0, 0.35, "about 2 mm on an 8.5 mm central, the tolerance the row cites (PMC3010027, PMC6112329)"),
  },
  {
    id: "midline-angle",
    quantity: "dental midline against the facial midline, degrees",
    note: w("midline_angle_note", "deg", -2, 2, "our own screening choice, not a published norm"),
    check: w("midline_angle_check", "deg", -4, 4, "the row's cited evidence: cant is noticed by over 90 percent of raters at about 4 degrees (PMC3668882)"),
  },
  {
    id: "incisal-edge-fit",
    magnitude: true,
    quantity: "the furthest biting edge from the fitted curve, as a share of a central width",
    note: w("incisal_edge_note", "ratio", 0, 0.12, "our own screening choice: 12 percent of a central width, near the read's own error"),
    check: null,
  },
  {
    id: "incisal-plane",
    quantity: "incisal plane cant against the eye line, degrees",
    note: w("incisal_plane_note", "deg", -2, 2, "our own screening choice, not a published norm"),
    check: w("incisal_plane_check", "deg", -4, 4, "the row's cited evidence: cant is noticed by over 90 percent of raters at about 4 degrees (PMC3668882)"),
  },
  {
    id: "gum-show",
    quantity: "gum show at the smile, millimetres above the central tooth boxes",
    note: w("gum_show_note", "mm", null, 2, "up to about 3 mm is accepted (doi 10.1038/s41598-023-45641-y); 0 to 2 mm ideal is a teaching norm"),
    check: w("gum_show_check", "mm", null, 3, "the same source: above about 3 mm reads gummy"),
  },
];

const BY_ID = new Map(GEOMETRY_BANDS.map((b) => [b.id, b]));

export function bandOf(id: string): GeometryBand {
  const b = BY_ID.get(id);
  if (!b) throw new RangeError(`${id}: no geometry band is defined for this row, so nothing may judge it`);
  return b;
}

const inside = (win: IdealWindow, value: number) =>
  (win.low === null || value >= win.low) && (win.high === null || value <= win.high);

/**
 * The row's level, from the row's own windows. The outer band is asked first, so a value past the check bound reads `check`
 * and never `note`, which is the order the rows used.
 */
export function geometryLevel(id: string, value: number): GeometryLevel {
  if (!Number.isFinite(value)) throw new RangeError(`${id}: a level needs a finite number, got ${value}`);
  const b = bandOf(id);
  const v = b.magnitude ? Math.abs(value) : value;
  if (b.check && !inside(b.check, v)) return "check";
  if (b.note && !inside(b.note, v)) return "note";
  return "ok";
}

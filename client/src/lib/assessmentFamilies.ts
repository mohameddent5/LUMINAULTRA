/**
 * The assessment families: the app's own measurements, judged against windows, in the vocabulary from `assessment.ts`.
 *
 * Item 3 of the Dec 9 build order. Each family here is one row that a surface used to print as a bare string, moved onto
 * the assessment shape so it carries a verdict, a reason and an error instead of a number with a caveat beside it.
 *
 * The windows are ours and uncalibrated until they have a source of their own, and every one of them says so in its
 * `source`, so a surface can print that the band is uncalibrated rather than presenting it as a standard.
 */
import { type Finding, assess, windowOf } from "./assessment";
import { type Measurement, estimatedNoSd, measured, notObservable } from "./measurement";

/**
 * For three readings of one quantity, the mean range is 1.693 sd (the d2 factor for n = 3), so range / 1.693 estimates
 * the sd of a single reading. Used to turn the spread between the three axis readings into an error on the tilt.
 */
export const PLACEHOLDER_RANGE_TO_SD_N3 = 1.693;

/** The report's own documented rule: the three readings must agree within 12 degrees, or the axis is not read. */
export const AXIS_AGREE_DEG = 12;

/** The rule is a READABILITY band on the spread between the three readings, not a clinical band on the tilt. */
export const AXIS_SPREAD_WINDOW = windowOf("axis_spread", "deg", 0, AXIS_AGREE_DEG, {
  kind: "uncalibrated",
  label: "the report's own rule: three readings of one outline must agree within 12 degrees",
});

export interface AxisInput {
  readonly fdi: number;
  /** the long axis against the facial-midline direction, or null when the three readings did not agree */
  readonly axisDeg?: number | null;
  /** the spread between the three readings, when the tracer reported it */
  readonly axisSpreadDeg?: number;
}

export interface AxisReading {
  /** the tilt, with its error, when it was read at all. Null when it was not. */
  readonly tilt: Measurement | null;
  /** whether the three readings agreed inside the rule, as a finding on the spread itself */
  readonly spread: Finding;
  /** why no tilt is printed, with the degrees kept. Null when the tilt was read. */
  readonly refusal: string | null;
  /** the error bar and the spread, for the note under the table: the cell has room for the number and nothing else */
  readonly errorNote: string | null;
}

/**
 * The axis row.
 *
 * Two quantities, kept apart because they answer different questions. The spread between the three readings is judged
 * against the 12 degree rule, which is a readability band: it decides whether a tilt may be printed at all. The tilt
 * itself is reported with no norm, because the report has none and inventing one would put a clinical band on a number
 * nobody has calibrated. So the row's verdict is about readability, and the tilt is a measurement that is either
 * printed with its error or not printed at all.
 */
export function axisReading(t: AxisInput): AxisReading {
  const id = `axis_${t.fdi}`;
  const spreadDeg = t.axisSpreadDeg;
  const spread = assess(
    `${id}_spread`,
    `axis ${t.fdi} readings`,
    spreadDeg === undefined
      ? notObservable("deg", "the tracer reported no spread between its three readings")
      : measured(spreadDeg, 0, "deg", "spread between three readings of one outline"),
    AXIS_SPREAD_WINDOW,
  );
  // Only a tilt that was not read, or a spread that broke the rule, refuses. A spread that was never reported leaves the
  // tilt printable, with the rule's own bound as its error and the placeholder named in the source.
  if (t.axisDeg === null || t.axisDeg === undefined || spread.status === "deviation") {
    const refusal =
      spreadDeg === undefined
        ? "the outline is too soft to read an axis"
        : spread.status === "deviation"
          ? `the three readings of this outline disagree by ${Math.round(Math.abs(spreadDeg))} degrees, so the axis cannot be settled`
          : "the axis was not read on this outline";
    return { tilt: null, spread, refusal, errorNote: null };
  }
  const sd = spreadDeg !== undefined ? Math.abs(spreadDeg) / PLACEHOLDER_RANGE_TO_SD_N3 : AXIS_AGREE_DEG / PLACEHOLDER_RANGE_TO_SD_N3;
  const source =
    spreadDeg !== undefined
      ? `spread between three readings of one outline (${Math.abs(spreadDeg).toFixed(1)} deg)`
      : `PLACEHOLDER: no spread reported, so the rule's ${AXIS_AGREE_DEG} degree bound stands in for it`;
  const halfWidth = (1.96 * sd).toFixed(1);
  const errorNote =
    spreadDeg !== undefined
      ? `\u00b1${halfWidth} deg (95%), from readings ${Math.abs(spreadDeg).toFixed(1)} deg apart`
      : `\u00b1${halfWidth} deg (95%), the ${AXIS_AGREE_DEG} degree rule standing in for a spread that was not reported`;
  return { tilt: measured(t.axisDeg, sd, "deg", source), spread, refusal: null, errorNote };
}

/**
 * The width-over-height row.
 *
 * The ratio is printed only where a crown height was measured, and the reason it is missing has three different shapes in the
 * app: no margin was placed at that neck at all (never found), a margin was placed but the gum line as a whole was found on too
 * few teeth (found, not usable), and a margin was found whose height is out of proportion to the same crown's width (measured,
 * then withheld). The table printed one word, "withheld", for all three, and "no gum margin" for the first two, which asserted a
 * cause the second does not have. The cell now carries the distinction and the sentences under the table carry the reason, so
 * the same fact is not worded twice on one page.
 *
 * No window is judged here on purpose. autoDesign withholds every height outside 0.5 to 1.15 before this row is built, so a
 * ratio that reaches the cell is inside the band by construction: a verdict on it would read "within" on every row the page can
 * ever print, which is a check that cannot fail. The band's own provenance is on the footer sentence that names it.
 */
export interface RatioInput {
  readonly fdi: number;
  /** the traced width over the traced height, or null when no height was measured */
  readonly wh?: number | null;
  /** set when a crown height was measured and then withheld, with the reason in a dentist's terms */
  readonly heightWithheld?: string | null;
  /** true when no gum margin was placed at this tooth's neck, so no crown height exists for it */
  readonly heightNotPlaced?: boolean;
  /** true when a margin was placed but the case's gum line was found on too few teeth to be used */
  readonly heightNoGumLine?: boolean;
}

export interface RatioReading {
  /** the ratio with its status, or null where none is printed. It carries no sd, so it can never gate. */
  readonly ratio: Measurement | null;
  /** the number or the word that goes in the column's slot */
  readonly cell: string;
}

export function ratioReading(t: RatioInput, caseHeightWithheld = false): RatioReading {
  // The case-level decision outranks the row's own: where the photo has no usable gum line the case does not stand behind any
  // crown height, so no row prints a ratio whatever it computed for itself.
  if (caseHeightWithheld) return { ratio: null, cell: "withheld" };
  // Never found: nothing was placed at this neck, which is a different fact from a margin that was placed and not used.
  if (t.heightNotPlaced) return { ratio: null, cell: "no margin" };
  if (t.heightWithheld || t.heightNoGumLine) return { ratio: null, cell: "withheld" };
  if (t.wh === null || t.wh === undefined) return { ratio: null, cell: "not measured" };
  return {
    ratio: estimatedNoSd(
      t.wh,
      "ratio",
      "width over height of the same segmented crown",
      "two traced spans of one outline, not two placed landmarks",
      "neither edge of this crown carries its own placement error on this photo, so the ratio's error is not stated",
    ),
    cell: t.wh.toFixed(2),
  };
}

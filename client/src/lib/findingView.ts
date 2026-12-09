/**
 * The display projection: an assessment Finding becomes the ScreenFinding a surface prints.
 *
 * The direction of derivation decides the names. The assessment finding is what is true; the screen finding is a
 * projection of it for display, so the derived type carries the qualified name and `Finding` means the assessment one.
 *
 * This module is the seam for the migration: the assessment finding is computed once and every string a surface shows
 * comes from here, so there is one place that decides how a number is worded and one place that decides when a number
 * stops being printed at all. Byte identity with the strings the screens print today is the target of the pin fixture
 * (`script/fixtures/screen-strings.json`) and is NOT yet proven; until it is, this projection is not on the live path.
 */
import { format } from "./measurement";
import type { Finding } from "./assessment";
import type { Level, ScreenFinding } from "./screening";

/** The window as the short string a row carries, e.g. "range 0.3 to 1.2 mm". */
export function rangeText(f: Finding): string | undefined {
  const { low, high, unit } = f.window;
  if (low === null && high === null) return undefined;
  if (low === null) return `range <= ${high} ${unit}`;
  if (high === null) return `range >= ${low} ${unit}`;
  return `range ${low} to ${high} ${unit}`;
}

/** within -> ok, indeterminate -> note, deviation -> check. The three states map one to one, which is the point. */
export function levelOf(f: Finding): Level {
  switch (f.status) {
    case "within":
      return "ok";
    case "deviation":
      return "check";
    case "indeterminate":
      return "note";
  }
}

/**
 * Project one finding for display.
 *
 * An indeterminate finding carries its reason in `unreliable`, which is the field the surfaces already use to say
 * "check by eye" instead of printing the number. That is deliberate: it is how a value with an error wider than its
 * window stops printing a number, without any surface needing to know why.
 */
export function projectFinding(f: Finding): ScreenFinding {
  // An indeterminate finding prints no number at all. Today the surfaces substitute a phrase when `unreliable` is
  // set, but that leaves the number in `value` for any surface that forgets the field, so the projection removes it
  // here instead: one place decides, and no row can print a value the error does not support.
  const indet = f.status === "indeterminate";
  const out: ScreenFinding = {
    id: f.id,
    label: f.label,
    value: indet ? "not reliable, check by eye" : format(f.value),
    level: levelOf(f),
    note: f.why,
  };
  const range = rangeText(f);
  if (range) out.range = range;
  if (indet) out.unreliable = f.why;
  if (f.value.status === "measured" || f.value.status === "estimated" || f.value.status === "estimated_no_sd" || f.value.status === "censored_lower") {
    out.num = f.value.value;
  }
  return out;
}

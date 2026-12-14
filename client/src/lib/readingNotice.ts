/**
 * What the dentist reads when the tooth reading fails or comes back degraded.
 *
 * The reading's own trace - passes, candidate counts, decoder calls, providers, model sizes, resolutions - is
 * engineer's output and belongs behind the "Technical details" expander, not in the sentence above it. A dentist
 * who reads "97 candidates, 123 decoder calls" concludes the product is broken. The trace still exists, unchanged,
 * because it is what tells us why a photo failed.
 *
 * Keep every string here free of internal vocabulary; script/test-reading-notice.ts fails the build if one creeps in.
 */
export const TECHNICAL_LABEL = "Technical details";

/** The finder could not separate the teeth in this photo. */
export const READING_NOT_SEPARATED =
  "The teeth could not be separated clearly enough in this photo, so no design is drawn. Retake it with the lips apart, the teeth filling the frame and even light, or choose a different photo.";

/** Fast mode is the cheaper reading; say so when it is the likely cause. */
export const FAST_MODE_HINT = " You are in Fast mode: scroll down, tap Accurate and re-run.";

/** The detailed reading ran out of time, so only the quick estimate is shown. */
export const READING_TOO_LONG =
  "The detailed tooth reading took too long, so only a quick estimate is shown and no design is drawn. Retake the photo closer and in better light, or try again.";

/** The reading engine could not run at all on this device. */
export const READING_ENGINE_FAILED =
  "The tooth reading could not run on this device. This is not a problem with your photo, and no design is drawn. Reload the page and try again.";

/** The image itself could not be opened or read. */
export const PHOTO_UNREADABLE = "This photo could not be read. Retake it, or choose a different photo. If it keeps happening, reload the page.";

/** The report image could not be built. */
export const REPORT_BUILD_FAILED = "The report could not be built. Tap Report to try again.";

/** The sentence above the expander, for a reading that found nothing usable. */
export function readingNotSeparated(fast: boolean): string {
  return READING_NOT_SEPARATED + (fast ? FAST_MODE_HINT : "");
}

/**
 * The trace that goes behind the expander. `lines` are the reading's own perf lines or attempt summaries, in the
 * order they were produced. Returns "" when there is nothing to show, so the expander does not appear empty.
 */
export function technicalTrace(lines: readonly (string | undefined | null)[]): string {
  return lines.filter((l): l is string => !!l && l.trim().length > 0).join("\n");
}

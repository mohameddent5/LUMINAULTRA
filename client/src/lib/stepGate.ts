/**
 * WHICH STEP THE FLOW MAY ADVANCE TO, AND WHEN THE SHARE STEP IS CLOSED.
 *
 * The capture step refuses a photo in its own sentence, and the flow used to hand that same photo to the share step anyway, where
 * it printed outline counts and offered to save a report - with a different reason. One decision, made once here, so the design
 * step's refusal and the share step's closure cannot disagree about one photo.
 */
export type StepGateInput = {
  step: number;
  consent: boolean;
  /** the design step's progress line, present only while it is still refining */
  refining: { text: string; pct?: number } | null;
  /** the design step's own placement check passed */
  samOk: boolean;
  /** the capture step's refusal sentence, or null when the photo passed */
  captureRefusal: string | null;
};

/** true when the flow may move on from this step. A refused capture never leaves the design step. */
export function canAdvance(input: StepGateInput): boolean {
  if (input.step === 0) return input.consent;
  if (input.step === 2) return !input.refining && input.samOk && !input.captureRefusal;
  return false;
}

/**
 * true when every action that leaves the app with a document is closed: saving to the patient file, the dentist report, the
 * report's print window, the download, the share, the reading data, the design image and the design outline.
 *
 * This started as the share step's own predicate and stopped there, which is how the Report tab's "Print or save the report
 * (one page)" stayed enabled on a refused photo and opened a window full of numbers with the title "Pre-clinical DSD
 * screening summary". The report is the thing a dentist would actually hand over, so the set is named for what it produces,
 * not for the step it sits on, and every control that produces one asks this.
 */
export function documentActionsClosed(captureRefusal: string | null | undefined): boolean {
  return !!captureRefusal;
}

/** what the share step prints where the actions would be, so the reason a reader sees is the reason the refusal gave */
export function shareClosedLine(captureRefusal: string): string {
  return `${captureRefusal} Nothing is saved, reported or shared from this photo.`;
}

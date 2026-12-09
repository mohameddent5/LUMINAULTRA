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
 * true when every action on the share step is closed: saving to the patient file, the report, the download, the share and the
 * reading data. A refused capture must not produce a shareable report, so this is the same sentence that refused it.
 */
export function shareActionsClosed(captureRefusal: string | null): boolean {
  return !!captureRefusal;
}

/** what the share step prints where the actions would be, so the reason a reader sees is the reason the refusal gave */
export function shareClosedLine(captureRefusal: string): string {
  return `${captureRefusal} Nothing is saved, reported or shared from this photo.`;
}

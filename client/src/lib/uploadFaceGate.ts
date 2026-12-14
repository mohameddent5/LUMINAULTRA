/**
 * The face gate for an IMPORTED photo.
 *
 * The camera path is already gated: `captureGuide.evaluateGuide` will not let the
 * shutter fire without a face at reliability >= 0.5, and `liveFace` will not
 * auto-capture without a raw detection. An imported photo had no such check.
 * `findSmile` falls back to a whole-image tooth-colour ROI when the mesh finds no
 * face, and that fallback seeds the reading from a locator measured about 10% of
 * the frame width off on four real close-ups. So an imported photo with no face is
 * refused here, before any tooth reading runs, with a reason a dentist can check by
 * looking at the photo.
 *
 * Three outcomes, not two: a face, no face, and the detector could not run. They are
 * different facts and get different sentences. "The check did not run" is never
 * reported as "there is no face".
 */
import type { FrameGrade } from "./fusion";

/**
 * A face counts when the mesh returns more than this many points. It is the same cut
 * `findSmile` uses, shared rather than repeated so the gate and the reading cannot
 * disagree about what a face is: a photo this gate accepts must not then fall into
 * the colour fallback.
 */
export const MIN_FACE_POINTS = 400;

export interface UploadFaceInput {
  /** Landmark count from the first face the detector returned, or null when it ran and found none. */
  facePoints: number | null;
  /** Set when the detector itself could not run. Never read as "no face". */
  engineError?: string | null;
}

export interface UploadFaceVerdict {
  accepted: boolean;
  /**
   * Which of the four things happened. The sentence a dentist reads is chosen from this, so "the check could not
   * run" can never be shown as "there is no face": they call for different next actions.
   */
  state: "face" | "partial" | "none" | "engine";
  /** Reuses the frame refusal grade from `fusion.ts`; null when the photo is accepted. */
  grade: Extract<FrameGrade, "refused"> | null;
  /** What is wrong with the photo. Empty when accepted. */
  reasons: string[];
  /** One sentence the dentist can act on. Empty when accepted. */
  retakeCue: string;
}

/** The photo has no face in it, or not enough of one. */
const RETAKE_CUE =
  "Retake it with the whole face in the picture: forehead, eyes, nose and mouth all inside the frame. A close-up of the teeth, or a retracted view with no face, is not read by this app.";

function refuse(reason: string, state: Extract<UploadFaceVerdict["state"], "partial" | "none">): UploadFaceVerdict {
  return { accepted: false, state, grade: "refused", reasons: [reason], retakeCue: RETAKE_CUE };
}

export function judgeUploadedFace(input: UploadFaceInput): UploadFaceVerdict {
  const err = input.engineError ?? null;
  if (err) {
    return {
      accepted: false,
      state: "engine",
      grade: "refused",
      reasons: [`The face check could not run on this device (${String(err).slice(0, 120)}), so this photo was not read and no design is drawn.`],
      retakeCue: "Reload the page and choose the photo again. If it keeps happening, use the camera.",
    };
  }
  const pts = input.facePoints;
  const known = pts !== null && Number.isFinite(pts);
  if (known && pts > MIN_FACE_POINTS) return { accepted: true, state: "face", grade: null, reasons: [], retakeCue: "" };
  if (known && pts > 0) {
    return refuse("Only part of a face is in this photo, so the app cannot tell where the mouth is. This photo was not read and no design is drawn.", "partial");
  }
  return refuse("No face was found in this photo, so the app cannot tell where the mouth is. This photo was not read and no design is drawn.", "none");
}

/**
 * Run the detector and judge its answer. The detector is passed in so the decision can
 * be tested without a browser; a detector that throws is a check that could not run.
 */
export async function checkUploadedPhoto(
  detect: () => Promise<{ facePoints: number | null }> | { facePoints: number | null },
): Promise<UploadFaceVerdict> {
  try {
    const r = await detect();
    return judgeUploadedFace({ facePoints: r?.facePoints ?? null });
  } catch (e) {
    return judgeUploadedFace({ facePoints: null, engineError: String((e as Error)?.message ?? e ?? "unknown error") });
  }
}

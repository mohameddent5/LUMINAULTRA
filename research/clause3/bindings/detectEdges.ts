/**
 * The seam for the application's real detector, now bound.
 *
 * `client/src/lib/detectEdges.ts` lives on `luminultra/panel-wiring` (and on
 * `luminultra/diag-relay`); it is absent from `appjet`, which is the older app tree. This
 * harness sits on `luminultra/panel-wiring` at 9dba6f7, so the real detector is imported
 * here and its boxes are the only thing either column receives.
 *
 * `detectBoundaries` is pure: pixels in, a row of crowns out. It places boundaries and
 * nothing else, which is exactly the input both columns need.
 */
import { detectBoundaries } from "../../../client/src/lib/detectEdges";
import type { Box, Frame } from "../types";

export type BoxDetector = (frame: Frame) => Box[];

/** the frame's RGB triplets as the RGBA buffer the detector reads */
function rgba(frame: Frame): Uint8ClampedArray {
  const n = frame.w * frame.h;
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = frame.rgb[i * 3];
    out[i * 4 + 1] = frame.rgb[i * 3 + 1];
    out[i * 4 + 2] = frame.rgb[i * 3 + 2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/**
 * The box the detector stands behind.
 *
 * `DetectTooth` carries two vertical reads and they are not the same claim. `y0`/`y1` are the
 * contact-profile edges; `y0r`/`y1r` are the longest unbroken run of enamel in the tooth's own
 * columns, which the module documents as the incisal edge to the free gingival margin. A NaN in
 * either is the detector declining to place that edge, not a malformed row, so it is passed on
 * as NaN and the harness prints it rather than inventing a height.
 */
export const detectEdgesBoxes: BoxDetector | null = (frame) => {
  const det = detectBoundaries(rgba(frame), frame.w, frame.h);
  return det.teeth.map((t) => {
    const useRun = Number.isFinite(t.y0r) && Number.isFinite(t.y1r) && t.y1r > t.y0r;
    return {
      x: t.x0,
      y: useRun ? t.y0r : t.y0,
      w: Math.max(1, t.x1 - t.x0),
      h: (useRun ? t.y1r : t.y1) - (useRun ? t.y0r : t.y0),
      score: 1,
    };
  });
};

export const DETECT_EDGES_NOT_BOUND = "";

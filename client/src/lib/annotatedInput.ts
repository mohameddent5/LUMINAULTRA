/**
 * ANNOTATED-INPUT GUARD, first version: a heuristic, labelled as one.
 *
 * Why: the app can be fed its own exports. A frame with outlines already drawn on it is somebody's annotation, not a photo, and
 * if the ink steers the finder the app quietly reads a different mouth. On 20261207_134811 an export carried thousands of
 * saturated yellow and cyan pixels confined to the tooth region, and nothing on the import path noticed.
 *
 * What it does: counts pixels that are bright and strongly saturated in the two colours this app draws with (yellow and cyan)
 * and flags the frame when they cover more than the cut-off. Natural enamel, lips and skin do not produce saturated yellow or
 * cyan at that brightness; ink does. This is a heuristic and it is stated as one: a very unusual photo could trip it, and a
 * faint or desaturated annotation could slip past it. It flags, it never silently passes.
 */
export type InkEvidence = {
  /** share of sampled pixels that are saturated yellow */
  yellowShare: number;
  /** share of sampled pixels that are saturated cyan */
  cyanShare: number;
  /** sampled pixel count, so the share carries its sample size */
  sampled: number;
  flagged: boolean;
};

/** Chosen, not derived: 0.2% of the frame in saturated outline colour. The annotated export that prompted this measured far
 *  above it; a clean photo of a mouth measured at zero in the same code. */
export const ANNOTATION_INK_SHARE = 0.002;

export function detectAnnotationInk(src: { data: Uint8ClampedArray | number[]; width: number; height: number }): InkEvidence {
  const { data, width, height } = src;
  const step = Math.max(1, Math.floor((width * height) / 400000)); // sample at most ~400k pixels
  let sampled = 0, yellow = 0, cyan = 0;
  for (let p = 0; p + 2 < data.length; p += 4 * step) {
    const r = data[p], g = data[p + 1], b = data[p + 2], a = data[p + 3];
    sampled++;
    if (a < 200) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 180 || mx - mn < 110) continue; // bright and strongly saturated, or it is enamel, lip or skin
    if (r > 180 && g > 180 && b < 110) yellow++;
    else if (g > 170 && b > 170 && r < 120) cyan++;
  }
  const yellowShare = sampled ? yellow / sampled : 0;
  const cyanShare = sampled ? cyan / sampled : 0;
  return { yellowShare, cyanShare, sampled, flagged: yellowShare + cyanShare > ANNOTATION_INK_SHARE };
}

/** The sentence a dentist reads when the guard fires. It names what was found and what to do, and it does not claim certainty. */
export function annotatedInputText(ev: InkEvidence): string {
  const pct = (ev.yellowShare + ev.cyanShare) * 100;
  return `This photo looks like an annotated export, not a fresh capture: ${pct.toFixed(2)}% of the frame (${ev.sampled} pixels sampled) is saturated outline colour on the teeth, which is what this app draws with. Import the original photo. A reading taken from a frame with outlines already on it may follow the ink rather than the tooth.`;
}

/**
 * ANNOTATED-INPUT GUARD, second version: a heuristic, labelled as one.
 *
 * Why: the app can be fed its own exports. A frame with outlines already drawn on it is somebody's annotation, not a photo, and
 * if the ink steers the finder the app quietly reads a different mouth. Nothing on the import path noticed before this.
 *
 * The first version counted a SHARE of the whole frame and could not fire: a thin outline on a small tooth region is about
 * 0.16% of a full-face frame, under its own 0.2% cut-off, so it flagged nothing on the very export it was written for. A share
 * of the frame is the wrong measure because it depends on how much background the photo has. This version counts ABSOLUTE
 * pixels of the two colours the app's own outlines use most, and requires them to be laid out as many small strokes rather than
 * one large block, so a yellow glove or a cyan background does not read as ink.
 *
 * Measured on the frames in hand, at full resolution (chosen, not derived):
 *   134811, annotated export   15,248 yellow+cyan pixels, 0.177% of frame
 *   out1, annotated export      2,140 yellow+cyan pixels, 0.203% of frame
 *   the four clean frames           0 yellow+cyan pixels
 *   clinical-sample.png        38,654 yellow pixels - it is an export too, not a clean capture
 * The cut-off below sits far under the annotated frames and far over the clean ones.
 *
 * LIMIT, stated: it detects saturated yellow and cyan only, the two colours this app draws outlines with most. A frame carrying
 * only red, blue, purple or pink outlines contributes nothing to this measure, and a real mouth with a yellow background could
 * reach the count - which is why the stroke test is part of the rule rather than the count alone.
 */
export type InkEvidence = {
  /** saturated yellow pixels at full resolution */
  yellow: number;
  /** saturated cyan pixels at full resolution */
  cyan: number;
  /** the two added: the quantity the cut-off is applied to */
  inkPixels: number;
  /** how many separate strokes those pixels form, the shape half of the rule */
  strokes: number;
  /** pixels examined, so every count above carries its sample size */
  sampled: number;
  flagged: boolean;
};

/** Chosen, not derived: 1,500 saturated outline pixels in the two colours. The annotated frames in hand measure 2,140 and
 *  15,248; the clean frames measure 0. */
export const ANNOTATION_INK_PIXELS = 1500;
/** Chosen, not derived: at least 25 separate strokes of 40 to 8,000 px. Outlines on six to eight teeth make dozens of small
 *  pieces; a glove or a painted wall makes one big block. */
export const ANNOTATION_INK_STROKES = 25;
const MIN_STROKE = 40, MAX_STROKE = 8000;

export function detectAnnotationInk(src: { data: Uint8ClampedArray | number[]; width: number; height: number }): InkEvidence {
  const { data, width, height } = src;
  const n = width * height;
  const isInk = new Uint8Array(n);
  let yellow = 0, cyan = 0, sampled = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (p + 2 >= data.length) break;
    const r = data[p], g = data[p + 1], b = data[p + 2], a = data[p + 3];
    sampled++;
    if (a < 200) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx < 180 || mx - mn < 110) continue; // bright and strongly saturated, or it is enamel, lip or skin
    if (r > 180 && g > 180 && b < 110) { isInk[i] = 1; yellow++; }
    else if (g > 170 && b > 170 && r < 120) { isInk[i] = 1; cyan++; }
  }
  // shape half: count connected ink pieces (4-neighbour) and how many are stroke-sized
  const seen = new Uint8Array(n);
  let strokes = 0;
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!isInk[i] || seen[i]) continue;
    let area = 0;
    stack.length = 0; stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      area++;
      const x = j % width, y = (j - x) / width;
      if (x > 0 && isInk[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack.push(j - 1); }
      if (x + 1 < width && isInk[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack.push(j + 1); }
      if (y > 0 && isInk[j - width] && !seen[j - width]) { seen[j - width] = 1; stack.push(j - width); }
      if (y + 1 < height && isInk[j + width] && !seen[j + width]) { seen[j + width] = 1; stack.push(j + width); }
    }
    if (area >= MIN_STROKE && area <= MAX_STROKE) strokes++;
  }
  const inkPixels = yellow + cyan;
  return { yellow, cyan, inkPixels, strokes, sampled, flagged: inkPixels >= ANNOTATION_INK_PIXELS && strokes >= ANNOTATION_INK_STROKES };
}

/** The sentence a dentist reads when the guard fires. It names what was found and what to do, and it does not claim certainty. */
export function annotatedInputText(ev: InkEvidence): string {
  return `This photo looks like an annotated export, not a fresh capture: ${ev.inkPixels} pixels of saturated outline colour in ${ev.strokes} separate strokes, which is what this app draws with. Import the original photo. A reading taken from a frame with outlines already on it may follow the ink rather than the tooth.`;
}

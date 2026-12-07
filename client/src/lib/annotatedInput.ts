/**
 * ANNOTATED-INPUT GUARD, second version: a heuristic, labelled as one.
 *
 * RETIRED 2026-12-08 ON HIS RULING. This module ships no output on any surface: no flag, no notice, no log line a user or a
 * clinician could read. It is kept dark, with its readings, so nobody retries the same measure. The measure cannot work on the
 * frames in hand, in both directions:
 *   - it misses thin outlines: the inked frame reads 0.159 % of the frame in outline colour, under the 0.2 % cut-off of the
 *     first version, and this version's stroke half reads 2 to 4 pieces against a cut-off of 25;
 *   - it fires on gloves: a clean retracted intraoral view with blue nitrile gloves reads 0.273 % cyan, over that 0.2 % cut-off.
 *     Measured by the audit on /downloads/cand-cyan-3c33ab62.png, 3880x3132; that file is not in this workspace, so it is the
 *     audit's measurement and is not re-measured here. It is one glove photo: it shows the measure can fail, not how often.
 * No cut-off on this measure sits below a clean frame and above an inked one, so there is nothing to tune. A third colour
 * version is not to be shipped on this set.
 *
 * What replaced it: export provenance (client/src/lib/exportProvenance.ts) - the app hashes every export it writes on this
 * device and flags an import that matches one, with its limit stated to the reader - plus a one-line import prompt as a second
 * layer, which is cheap, honest, and cannot misfire on a glove.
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
 * Measured at the point this guard actually runs - `studio.tsx:1435` measures on a canvas capped to 1280 on the long side, Chrome
 * decode - with the thresholds below:
 *   134811, annotated export, 2544x3392 -> canvas 960x1280    1,904 ink in 2 stroke-shaped pieces
 *   out1, annotated export, 1280x824                          2,058 ink in 2 pieces
 *   clinical-sample.png, clean plate, 1572x735 -> 1280x598         0 ink, 0 pieces
 *   image-f0805b96 / 3b8772ff / 27fdc893, clean, 960x1280           0 ink, 0 pieces
 *   20261207_161929, AN ANNOTATED frame (six coloured outlines)  2,702 ink in 2 pieces
 * Native, no cap, same decoder: 134811 13,598 in 4 pieces, out1 2,058 in 2, 161929 19,064 in 0.
 *
 * THE RULE AS WRITTEN CANNOT FIRE ON ANY FRAME IN HAND, and that is recorded rather than papered over. The stroke half reads 2 or
 * 4 and never 25, so `flagged` is false everywhere, including on the annotated export the guard was written for. The count alone
 * cannot carry it either, and the point once made here was wrong: 161929 is not a clean photograph, it carries six coloured
 * outlines drawn on the teeth in colours this guard never counted, so every frame in hand above zero ink is inked or annotated
 * and NO clean frame carries a non-trivial ink load. There is no separation on this measure to find. The 1,500 px / 25
 * strokes cut-off is struck as a working rule. v3 (his plan) measures the dentition region, logs the count before and after the
 * resize, and tests thin closed constant-width strokes, so the shape carries the discrimination instead of the count.
 *
 * METHOD, because two numbers for one file cost a clean fixture its status on 2026-12-07: out1 is 1,652 by PIL/libjpeg decode
 * (870 yellow + 782 cyan) and 2,058 through Chrome's canvas decode, same frame, same thresholds. The difference is the decoder.
 * The guard runs on Chrome's decode, so its distribution has to be measured there, and every count names its file, its
 * dimensions and its decoder. The 38,654 once attributed to clinical-sample.png was measured on a screenshot of the app, where
 * the status dots, chips and midline are yellow; the plate itself measures 0 at 1572x735, 1280x598 and 1024x479.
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

/** STRUCK as a working rule 2026-12-08: 1,500 saturated outline pixels in the two colours never fires, because the stroke half of
 *  the rule caps out at 2 to 4 pieces on every frame in hand and a clean photograph reads higher than either inked frame. Kept
 *  as the constant v3 starts from, not as a rule that works. */
export const ANNOTATION_INK_PIXELS = 1500;
/** STRUCK with the pixel count above, for the same reason: no frame in hand reaches 25 stroke-shaped pieces at any resolution. */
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

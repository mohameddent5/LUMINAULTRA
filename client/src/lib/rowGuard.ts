/**
 * Lower-row guard: did the tooth finder lock onto the lower arch? True when a tooth-sized, bright mask that is not one of
 * the found teeth sits above the found row, centred over it and clear of the image border.
 * Thresholds NEITHER-sourced: fitted on one positive photo (severe caries, broken upper teeth), 0 false triggers on 20 others.
 */
export type GuardMask = { x0: number; x1: number; y0: number; y1: number; cy: number; area: number; lum: number };

export function upperRowSuspect(
  teeth: GuardMask[],
  others: GuardMask[],
  big: { x0: number; x1: number },
  bigH: number,
  lumThreshold: number,
  imgW: number,
  imgH: number,
): boolean {
  if (teeth.length < 1) return false;
  const medArea = [...teeth].map((t) => t.area).sort((x, y) => x - y)[Math.floor(teeth.length / 2)];
  const rowTop = Math.min(...teeth.map((t) => t.y0));
  const rowX0 = Math.min(...teeth.map((t) => t.x0));
  const rowX1 = Math.max(...teeth.map((t) => t.x1));
  return others.some((k) => {
    const mx = (k.x0 + k.x1) / 2;
    return k.x0 > 0 && k.y0 > 0 && k.x1 < imgW - 1 && k.y1 < imgH - 1 && mx > rowX0 && mx < rowX1 &&
      k.area > 0.5 * medArea && k.area < 4 * medArea && k.lum > lumThreshold &&
      k.cy < rowTop - 0.3 * bigH && k.y1 < rowTop + 0.2 * bigH && (k.x1 - k.x0) < 2.5 * (big.x1 - big.x0);
  });
}

/**
 * Tell the two arches apart by what sits on each side of the biting edge. An upper row hangs into the dark mouth opening,
 * so the band just above the crowns is bright (gum, lip, cheek) and the band just below them is dark; a lower row is the
 * mirror image. Measured on two of his photographs: the retracted view where the finder took the lower arch reads 1.68
 * (bright above, dark below), the upper-arch close-up reads 0.94. The 1.3 threshold is NEITHER-sourced, like the rest of
 * this guard: fitted on one positive and one negative, and it only ever raises a doubt, never picks a tooth.
 */
export function lowerArchEdges(
  teeth: { x0: number; x1: number; y0: number; y1: number }[],
  lum: Float32Array,
  w: number,
  h: number,
): { above: number; below: number; ratio: number; lower: boolean } {
  if (!teeth.length) return { above: 0, below: 0, ratio: 0, lower: false };
  const rowTop = Math.min(...teeth.map((t) => t.y0));
  const rowBot = Math.max(...teeth.map((t) => t.y1));
  const band = Math.max(4, Math.round(0.08 * (rowBot - rowTop + 1)));
  const meanIn = (y0: number, y1: number): number => {
    let s = 0, c = 0;
    for (const t of teeth) {
      for (let y = Math.max(0, Math.round(y0)); y <= Math.min(h - 1, Math.round(y1)); y++) {
        for (let x = Math.max(0, Math.round(t.x0)); x <= Math.min(w - 1, Math.round(t.x1)); x++) {
          const i = y * w + x;
          if (i >= 0 && i < lum.length) { s += lum[i]!; c++; }
        }
      }
    }
    return c ? s / c : 0;
  };
  const above = meanIn(rowTop - band, rowTop - 2);
  const below = meanIn(rowBot + 2, rowBot + band);
  const ratio = below > 1 ? above / below : 0;
  return { above, below, ratio, lower: below > 1 && above > 1 && ratio >= 1.3 };
}

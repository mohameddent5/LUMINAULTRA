/**
 * Interproximal contact points from the tooth masks we already have.
 *
 * A contact is where two neighbouring outlines come closest. For each row of the two masks, the horizontal gap between
 * the left tooth's right edge and the right tooth's left edge is measured; the row with the smallest gap is the contact.
 * The contact's height above the biting edge, as a share of the crown height, is the embrasure parameter a design uses.
 *
 * Nothing here draws or measures a tooth: it reports where two outlines meet, in pixels of the photo, and how sure the
 * number is (the gap at the contact row, and how many rows are within a pixel of the closest).
 */

export interface MaskLike {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface RowSpan {
  /** first and last set column per row; null when the row is empty */
  left: (number | null)[];
  right: (number | null)[];
}

export interface Contact {
  /** x of the contact, in the same space as the tooth boxes */
  x: number;
  /** y of the contact */
  y: number;
  /** smallest horizontal gap found at that row, px (negative when the masks overlap) */
  gapPx: number;
  /** rows whose gap is within 1 px of the smallest: a narrow band is a sharper contact */
  bandRows: number;
  /** contact height above the biting edge as a share of the tooth's mask height */
  heightShare: number;
  /** true when the two masks do not meet at that row */
  separated: boolean;
}

/** Per-row leftmost and rightmost set column of a mask. Alpha (or the only channel present) counts as set. */
export function rowSpans(m: MaskLike): RowSpan {
  const { data, width, height } = m;
  const left: (number | null)[] = new Array(height).fill(null);
  const right: (number | null)[] = new Array(height).fill(null);
  const stride = Math.max(1, Math.round(data.length / (width * height)));
  const ch = stride >= 4 ? 3 : 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * stride + ch] > 0) {
        if (left[y] === null) left[y] = x;
        right[y] = x;
      }
    }
  }
  return { left, right };
}

/** The contact between a left tooth and a right tooth, given with box offsets, so the result is in box space. */
export function contactBetween(
  left: MaskLike & { bx: number; by: number },
  right: MaskLike & { bx: number; by: number },
): Contact | null {
  const a = rowSpans(left), b = rowSpans(right);
  let best: { gap: number; y: number; count: number } | null = null;
  for (let ya = 0; ya < left.height; ya++) {
    if (a.right[ya] === null) continue;
    const yGlobal = left.by + ya;
    const yb = yGlobal - right.by;
    if (yb < 0 || yb >= right.height || b.left[yb] === null) continue;
    // empty columns between the two masks: 0 means they touch
    const gap = right.bx + (b.left[yb] as number) - (left.bx + (a.right[ya] as number)) - 1;
    if (!best || gap < best.gap) best = { gap, y: yGlobal, count: 1 };
    else if (gap <= best.gap + 1) best.count++;
  }
  if (!best) return null;
  const crownH = left.height || 1;
  return {
    x: left.bx + (a.right[best.y - left.by] ?? 0),
    y: best.y,
    gapPx: best.gap,
    bandRows: best.count,
    heightShare: (left.by + crownH - best.y) / crownH,
    separated: best.gap > 0,
  };
}

export interface ContactRow {
  pairs: number;
  /** how many pairs have a gap of 2 px or less: masks that actually meet */
  meeting: number;
  /** median band width: a sharp contact spans few rows */
  medianBand: number | null;
  label: string;
}

export function contactSummary(cs: (Contact | null)[]): ContactRow | null {
  const got = cs.filter((c): c is Contact => c !== null);
  if (got.length < 2) return null;
  const meeting = got.filter((c) => c.gapPx <= 2).length;
  const bands = got.map((c) => c.bandRows).sort((x, y) => x - y);
  const medianBand = bands[Math.floor(bands.length / 2)];
  const label = `${meeting} of ${got.length} neighbouring outlines meet within 2 px (contact points usable); the rest are apart, so the contact between them is not read.`;
  return { pairs: got.length, meeting, medianBand, label };
}

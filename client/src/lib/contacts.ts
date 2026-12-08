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

/* ---- the same measurement from outlines instead of masks ---- */

export interface Pt { x: number; y: number }

/**
 * Per-row leftmost and rightmost filled column of a closed polygon, by even-odd scanline fill at whole-pixel rows.
 * The studio keeps each traced tooth as an outline (`real`), not as a mask, so this is how a contact is read there.
 */
export function polySpans(poly: Pt[]): { y0: number; left: (number | null)[]; right: (number | null)[] } {
  if (poly.length < 3) return { y0: 0, left: [], right: [] };
  let minY = Infinity, maxY = -Infinity;
  for (const p of poly) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  const y0 = Math.ceil(minY), y1 = Math.floor(maxY);
  const n = Math.max(0, y1 - y0 + 1);
  const left: (number | null)[] = new Array(n).fill(null);
  const right: (number | null)[] = new Array(n).fill(null);
  const xs: number[] = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + i;
    xs.length = 0;
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k], q = poly[(k + 1) % poly.length];
      if ((p.y <= y && q.y > y) || (q.y <= y && p.y > y)) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    left[i] = Math.round(xs[0]);
    right[i] = Math.round(xs[xs.length - 1]);
  }
  return { y0, left, right };
}

/** The contact between two traced outlines. Same rule as contactBetween: the row with the smallest horizontal gap. */
export function contactBetweenPolys(a: Pt[], b: Pt[]): Contact | null {
  const sa = polySpans(a), sb = polySpans(b);
  if (!sa.left.length || !sb.left.length) return null;
  let best: { gap: number; i: number; count: number } | null = null;
  for (let i = 0; i < sa.left.length; i++) {
    if (sa.right[i] === null) continue;
    const j = sa.y0 + i - sb.y0;
    if (j < 0 || j >= sb.left.length || sb.left[j] === null) continue;
    const gap = (sb.left[j] as number) - (sa.right[i] as number) - 1;
    if (!best || gap < best.gap) best = { gap, i, count: 1 };
    else if (gap <= best.gap + 1) best.count++;
  }
  if (!best) return null;
  const h = sa.left.length || 1;
  return {
    x: sa.right[best.i] as number,
    y: sa.y0 + best.i,
    gapPx: best.gap,
    bandRows: best.count,
    heightShare: (h - best.i) / h,
    separated: best.gap > 0,
  };
}

/**
 * The rows where two crowns are actually touching, which is the only thing that makes a boundary a contact.
 *
 * A CONTACT IS WHERE TWO CROWNS TOUCH, AND DARKNESS IS NOT EVIDENCE OF IT. Away from the contact the darkest
 * column in the interproximal gap is the shadow between the crowns, and that shadow follows the embrasure out
 * into the space where the crowns have parted. So a boundary typed from darkness alone walks away from the
 * crown exactly where the crowns part: on 11's left side, against the outline's own edge at the same row, the
 * darkest column sits 1 px outside at row 280, 5 px at 310, 11 at 330, 19 at 360, 27 at 390 and 34 at 400,
 * which is how a span measured between dark columns came out wider than the crown's own bounding box. The
 * row's adjacency is therefore tested first, and darkness is only read inside a row that passed it.
 *
 * `touchPx` is a test that worked on clinical-sample, not a threshold to build in: two outlines whose edges
 * are within this many columns of each other on a row are touching there. It is a parameter so that every
 * caller states the test it used.
 */
export interface RowContact {
  row: number;
  /** gap between the two outlines' edges on that row, negative when they overlap */
  gapPx: number;
  /** the left outline's right edge on that row: the boundary column the contact is measured from */
  x: number;
}

/** The rows on which two neighbouring outlines touch, within `touchPx` columns. Rows they do not touch on are not contact rows. */
export function contactRowsBetween(a: Pt[], b: Pt[], touchPx = 2): RowContact[] {
  const sa = polySpans(a);
  const sb = polySpans(b);
  const out: RowContact[] = [];
  for (let i = 0; i < sa.left.length; i++) {
    if (sa.right[i] === null) continue;
    const j = sa.y0 + i - sb.y0;
    if (j < 0 || j >= sb.left.length || sb.left[j] === null) continue;
    const gap = (sb.left[j] as number) - (sa.right[i] as number) - 1;
    if (gap <= touchPx) out.push({ row: sa.y0 + i, gapPx: gap, x: sa.right[i] as number });
  }
  return out;
}

export interface OutlineTooth { fdi: number; poly: Pt[] }

/**
 * Contacts between neighbours in the row. Neighbours are taken in the order the outlines sit across the photo
 * (centroid x), and only when their vertical ranges overlap: two outlines at different heights are not neighbours.
 * Nothing is inferred for a missing tooth, so a gap in the row shows up as a wide gap, not as a contact.
 */
export function rowContacts(items: OutlineTooth[]): { a: number; b: number; contact: Contact }[] {
  const withC = items
    .map((t) => {
      const xs = t.poly.map((p) => p.x), ys = t.poly.map((p) => p.y);
      return { fdi: t.fdi, poly: t.poly, cx: xs.reduce((s, v) => s + v, 0) / (xs.length || 1), y0: Math.min(...ys), y1: Math.max(...ys) };
    })
    .filter((t) => t.poly.length >= 3 && Number.isFinite(t.cx))
    .sort((p, q) => p.cx - q.cx);
  const out: { a: number; b: number; contact: Contact }[] = [];
  for (let i = 0; i + 1 < withC.length; i++) {
    const l = withC[i], r = withC[i + 1];
    const overlap = Math.min(l.y1, r.y1) - Math.max(l.y0, r.y0);
    if (overlap <= 0.25 * Math.min(l.y1 - l.y0, r.y1 - r.y0)) continue;
    const c = contactBetweenPolys(l.poly, r.poly);
    if (c) out.push({ a: l.fdi, b: r.fdi, contact: c });
  }
  return out;
}


/* ---- the landmark the product is asked to emit: the incisal embrasure apex (landmark v1, 7 Dec 2026) ---- */

export interface Apex {
  /** the point where the two incisal edges meet, in photo pixels */
  x: number;
  y: number;
  /** horizontal gap at that row; negative when the two outlines overlap there */
  gapPx: number;
  /** rows within 1 px of the closing gap: a narrow band is a sharper embrasure */
  bandRows: number;
  /** true when the outlines are already touching at the incisal edge, so there is no open V at all */
  closed: boolean;
  /** height of the apex above the incisal edge, as a share of the crown height */
  heightShare: number;
}

/**
 * The incisal embrasure apex, found on the outlines we already trace.
 *
 * The V between two crowns opens toward the incisal edge, so the apex is the point where the two outlines first meet walking up
 * from the edge: the deepest point of the V. That is a different landmark from the row of closest approach over the whole crown,
 * which can sit at the contact point higher up the tooth, and from the midpoint between two crown boxes.
 *
 * A pair whose outlines never meet inside the crown (a diastema, or a tooth that was not traced) has no apex. This returns null
 * for it: nothing is emitted rather than a point invented at the closest approach.
 */
export function incisalEmbrasureApex(a: Pt[], b: Pt[], opts: { closedGapPx?: number; incisalDown?: boolean } = {}): Apex | null {
  const closedGapPx = opts.closedGapPx ?? 0;
  const incisalDown = opts.incisalDown ?? true; // upper teeth: the incisal edge is the lower edge, larger y
  const sa = polySpans(a), sb = polySpans(b);
  if (!sa.left.length || !sb.left.length) return null;
  const rows: { y: number; gap: number; mid: number }[] = [];
  for (let i = 0; i < sa.left.length; i++) {
    if (sa.right[i] === null || sa.left[i] === null) continue;
    const y = sa.y0 + i;
    const j = y - sb.y0;
    if (j < 0 || j >= sb.left.length || sb.left[j] === null || sb.right[j] === null) continue;
    const gap = (sb.left[j] as number) - (sa.right[i] as number) - 1;
    rows.push({ y, gap, mid: ((sa.right[i] as number) + (sb.left[j] as number)) / 2 });
  }
  if (rows.length < 3) return null;
  const ys = rows.map((r) => r.y);
  const yEdge = incisalDown ? Math.max(...ys) : Math.min(...ys);
  const span = Math.abs(yEdge - (incisalDown ? Math.min(...ys) : Math.max(...ys))) || 1;
  const ordered = incisalDown ? [...rows].sort((p, q) => q.y - p.y) : [...rows].sort((p, q) => p.y - q.y);
  const minGap = Math.min(...rows.map((r) => r.gap));

  // Teeth that overlap or touch: the V is closed, so the landmark is where the two edge lines meet, walked in from the
  // incisal side. Flagged closed so it is scored as its own class.
  if (minGap <= closedGapPx) {
    const meet = ordered.find((r) => r.gap <= closedGapPx) as { y: number; gap: number; mid: number };
    const bandRows = rows.filter((r) => Math.abs(r.gap - meet.gap) <= 1).length;
    return { x: meet.mid, y: meet.y, gapPx: meet.gap, bandRows, closed: true, heightShare: Math.abs(yEdge - meet.y) / span };
  }

  // Open V: the apex is the lowest point of the notch, i.e. the row where the gap is narrowest. When that bottom is flat or
  // rounded over several rows the landmark is the midpoint of the flat part, not its incisal-most row.
  const flat = rows.filter((r) => r.gap === minGap);
  // Outlines that run parallel down the whole crown have no notch bottom: the "apex" would be a line, not a point, so nothing
  // is marked rather than a point being invented at one end of it.
  if (flat.length >= 0.6 * rows.length) return null;
  const midY = flat.reduce((s, r) => s + r.y, 0) / flat.length;
  const midX = flat.reduce((s, r) => s + r.mid, 0) / flat.length;
  return { x: midX, y: midY, gapPx: minGap, bandRows: flat.length, closed: false, heightShare: Math.abs(yEdge - midY) / span };
}

export function rowApexes(
  items: OutlineTooth[],
  opts: { closedGapPx?: number; incisalDown?: boolean } = {},
): { apexes: { a: number; b: number; apex: Apex }[]; refused: { a: number; b: number; reason: string }[] } {
  const withC = items
    .map((t) => {
      const xs = t.poly.map((p) => p.x), ys = t.poly.map((p) => p.y);
      return { fdi: t.fdi, poly: t.poly, cx: xs.reduce((s, v) => s + v, 0) / (xs.length || 1), y0: Math.min(...ys), y1: Math.max(...ys) };
    })
    .filter((t) => t.poly.length >= 3 && Number.isFinite(t.cx))
    .sort((p, q) => p.cx - q.cx);
  const apexes: { a: number; b: number; apex: Apex }[] = [];
  const refused: { a: number; b: number; reason: string }[] = [];
  for (let i = 0; i + 1 < withC.length; i++) {
    const l = withC[i], r = withC[i + 1];
    const overlap = Math.min(l.y1, r.y1) - Math.max(l.y0, r.y0);
    if (overlap <= 0.25 * Math.min(l.y1 - l.y0, r.y1 - r.y0)) continue; // not neighbours at all
    const apex = incisalEmbrasureApex(l.poly, r.poly, opts);
    if (apex) apexes.push({ a: l.fdi, b: r.fdi, apex });
    else refused.push({ a: l.fdi, b: r.fdi, reason: "the two outlines share no notch bottom - too few rows, or running parallel down the crown - so no incisal embrasure apex exists to mark" });
  }
  return { apexes, refused };
}

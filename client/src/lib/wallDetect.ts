/**
 * The walls, found in the frame rather than in the contour.
 *
 * The embrasure boundaries are the strongest near-vertical edges in a smile photograph: the shadow line between two crowns. So
 * instead of asking a contour to improve by tuning, this asks the image directly. For each crown it takes the vertical gradient
 * response inside the crown's own window, uses the existing contour's walls as the prior for where to look, and fits one ridge
 * line per side. Adjacent crowns must agree about the boundary they share, which is a constraint the arch has to satisfy.
 *
 * Agreement alone is not evidence of a boundary. Two crowns that both lock onto the same specular highlight agree perfectly about
 * something that is not an embrasure. Polarity is what separates the two, and it is the class - not the strength and not the
 * agreement - that the gate is built on.
 *
 * The outcome per wall is deliberately four-valued, because "no edge in this window" is a real answer: it says the frame does not
 * carry that boundary and the fix is a capture, not more code.
 */
export type WallPt = { x: number; y: number };

/**
 * contact  - a dark valley with enamel brighter on both sides. This is the embrasure shadow, and it is the only class that can
 *            carry a width.
 * step     - a sustained monotone luma change across the column rather than a dip: one crown genuinely brighter than its
 *            neighbour. Weaker evidence. It is accepted only when it is the only candidate in the window, so it cannot be a
 *            highlight sitting beside a real boundary.
 * rejected - a bright ridge (a specular streak on enamel), or a feature too weak to clear the noise floor. Not a boundary.
 * none     - no edge in the window at all.
 */
export type WallClass = "contact" | "step" | "rejected" | "none";

export type ValleyRow = {
  /** absolute row in working pixels */
  y: number;
  /** how far below both sides the column is at that row, in luma */
  depth: number;
  /** the rows over which the dip stays at or above half its peak, so a reader sees how sharp the localisation is */
  halfRows: [number, number];
  /** a second peak of at least 0.9 of the first, more than 4 rows away: the row is not unique and must not be drawn from */
  ambiguous: boolean;
  /** rows down from the topmost point of this crown's own traced contour */
  fromCrownTop: number;
  /** rows up from the lowest point of this crown's traced contour (the incisal edge) */
  fromIncisal: number;
  crownHeight: number;
  origin: "working pixels; fromCrownTop from this crown's own traced top, fromIncisal from its own traced lowest point";
};

export type Wall = {
  x: number;
  strength: number;
  /** true when a feature cleared the noise floor; the class says whether that feature is a boundary */
  found: boolean;
  /** "valley" when the column is darker than the enamel on both sides (a contact), "ridge" when it is brighter (a streak). */
  polarity: "valley" | "ridge" | "none";
  /** the amplitude of the feature in luma units: the dip for a valley, the rise for a ridge, half the step for a step */
  contrast: number;
  /** how far the fit sits from the trace's own wall, and from the midpoint between the two crown centres */
  offsetPrior: number;
  offsetMid: number;
  /** the row the wall was measured on: the middle of the band it was averaged over, in working pixels. A contact needs a y as
   * well as an x, or a notch cut into an outline lands at the right horizontal place and the wrong height. */
  y: number;
  /** the rows the column score was averaged over, so the y travels with the extent it was measured on */
  band: { y0: number; y1: number };
  /**
   * Where along the wall the contact's dark valley is deepest, measured row by row on the found column. Present only for a
   * contact. It is a MEASUREMENT of this frame, added beside `y` (the band's middle), which it does not replace or change.
   * Every number carries its origin: rows are working pixels, `fromCrownTop` counts down from the topmost point of this
   * crown's own traced contour, `fromIncisal` counts up from the lowest point of it (the incisal edge). A row with no origin
   * is not printed.
   */
  valley?: ValleyRow;
  wallClass: WallClass;
  /** one short clause a person can read: why this wall took the class it took */
  why: string;
};

export type WallResult = {
  fdi: number;
  left: Wall;
  right: Wall;
  /** the strongest row band the search covered, so a reader knows what part of the crown was asked */
  band: { y0: number; y1: number; clipped: boolean; fullH: number; bodyH: number };
};

export type SharedVerdict = { a: number; b: number; deltaPx: number; status: "agreed" | "disputed" };

/**
 * The noise floor, in luma units. This is only a noise gate - it exists to reject a flat column that a gradient maximum will still
 * land on (one wall came back with an amplitude of 0.1). It is not a contact test and must not become one: on the measured frames
 * the real contacts came in at 6.3 to 13.7 and the highlights at 7.2 to 12.5, so the two overlap and no threshold on strength can
 * separate them. Polarity separates them. Do not raise this number to make a frame pass.
 */
export const CONTRAST_FLOOR = 3;
/** A feature has to be this much darker or brighter than both sides before it counts as a dip or a rise rather than a step. */
const POLARITY_MARGIN = 2;
/** Share of the searched rows that must agree on the sign of a luma change before it is called a step. */
const STEP_CONSISTENCY = 0.85;

const median = (a: number[]) => (a.length ? [...a].sort((m, n) => m - n)[Math.floor(a.length / 2)] : 0);

/** The horizontal span of a closed polygon at one row, by the even-odd rule. Used to find the rows where a crown is actually
 * at its own width, which is where a wall can be. */
function spanAt(pts: WallPt[], y: number): { lo: number; hi: number } | null {
  const xs: number[] = [];
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
  }
  if (xs.length < 2) return null;
  xs.sort((m, n) => m - n);
  return { lo: xs[0], hi: xs[xs.length - 1] };
}

/**
 * One crown's two walls. `gy` is the vertical-gradient magnitude (|d/dx| of luma, i.e. how strongly brightness changes left to
 * right), so a near-vertical boundary is a column with a high mean response. The search is confined to the middle band of the
 * crown's height: the top is the lip and the bottom is the incisal edge, and neither is a wall.
 *
 * The band is taken from the rows where the crown is at its own width, not from the mask's bounding box. A segmentation can leak
 * a narrow tongue of enamel up into the lip, and a box drawn round that tongue is nearly twice the crown's height: the column
 * score would then be averaged over lip as well as enamel, and a threshold set against the mean of that range is measuring the
 * window, not the tooth. A wall can only exist where the crown is at its own width, so the band is clipped to those rows and the
 * result says whether clipping shortened it.
 */
export function findWalls(fdi: number, pts: WallPt[], gy: Float32Array, w: number, h: number, lum: Float32Array, midLeft: number, midRight: number, search = 0.22): WallResult {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const bh = y1 - y0, bw = Math.max(1, x1 - x0);
  // The crown's body: the rows where the outline is at least half its own widest row. The widest run is the crown; a narrow run
  // above or below it is a leak or a tip, and neither carries a wall.
  const spans: { y: number; span: number }[] = [];
  for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) { const s = spanAt(pts, y); if (s) spans.push({ y, span: s.hi - s.lo }); }
  const widest = spans.reduce((a, b) => (b.span > a.span ? b : a), { y: Math.round((y0 + y1) / 2), span: 0 });
  const wide = spans.filter((s) => s.span >= widest.span * 0.5);
  // The contiguous run of wide rows that contains the widest row: the crown, not the leak above it.
  let bi = wide.findIndex((s) => s.y === widest.y);
  if (bi < 0) bi = wide.length - 1;
  let lo = bi, hi = bi;
  while (lo > 0 && wide[lo - 1].y === wide[lo].y - 1) lo--;
  while (hi < wide.length - 1 && wide[hi + 1].y === wide[hi].y + 1) hi++;
  const bodyY0 = wide.length ? wide[lo].y : Math.round(y0), bodyY1 = wide.length ? wide[hi].y : Math.round(y1);
  const bodyH = Math.max(1, bodyY1 - bodyY0);
  const clipped = bodyH < bh - 2;
  const band = { y0: Math.round(bodyY0 + bodyH * 0.2), y1: Math.round(bodyY1 - bodyH * 0.25), clipped, fullH: Math.round(bh), bodyH: Math.round(bodyH) };
  const rows = Math.max(1, band.y1 - band.y0);
  const colScore = (x: number) => {
    if (x < 1 || x >= w - 1) return 0;
    let s = 0;
    for (let y = band.y0; y < band.y1; y++) s += gy[y * w + x];
    return s / rows;
  };
  // The prior is the contour's own wall: the median x of the samples in the outer fifth on that side.
  const leftPrior = median(pts.filter((p) => p.x <= x0 + bw * 0.2).map((p) => p.x));
  const rightPrior = median(pts.filter((p) => p.x >= x1 - bw * 0.2).map((p) => p.x));
  // The window is centred on the midpoint between two crown centres, not on the trace's wall: a prior we have already rejected
  // must not decide where we look, or the real boundary can fall outside the window and the detector reports, honestly, that
  // there is no edge where it never searched. The prior only breaks ties between two similar candidates.
  const colLuma = (x: number) => {
    const xi = Math.max(0, Math.min(w - 1, x));
    let t = 0, n = 0;
    for (let y = band.y0; y < band.y1; y++) { t += lum[y * w + xi] ?? 0; n++; }
    return n ? t / n : 0;
  };
  // A step is a change between the two sides that holds on row after row. A dip or a rise is the column itself differing from
  // both sides. The two are different measurements and only the first survives when one crown is brighter than its neighbour.
  const bandDelta = (x: number, dx = 6) => {
    const l = Math.max(0, x - dx), r = Math.min(w - 1, x + dx);
    const mags: number[] = [];
    let sign = 0;
    for (let y = band.y0; y < band.y1; y++) {
      const d = (lum[y * w + r] ?? 0) - (lum[y * w + l] ?? 0);
      mags.push(d);
      if (d > 0) sign++; else if (d < 0) sign--;
    }
    const n = Math.max(1, mags.length);
    return { med: median(mags), consistency: Math.abs(sign) / n };
  };
  // The valley row: per-row dip on the found column, the same side-versus-column contrast the polarity test uses, taken one row at a
  // time and smoothed over three rows. It adds a measurement; it changes no class, no threshold and no x.
  const valleyRow = (darkX: number): ValleyRow | undefined => {
    const rowsY: number[] = [], dips: number[] = [];
    for (let y = band.y0; y < band.y1; y++) {
      const L = lum[y * w + Math.max(0, darkX - 6)] ?? 0, R = lum[y * w + Math.min(w - 1, darkX + 6)] ?? 0, C = lum[y * w + darkX] ?? 0;
      rowsY.push(y); dips.push(Math.min(L, R) - C);
    }
    if (dips.length < 5) return undefined;
    const sm = dips.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(dips.length - 1, i + 1); let t = 0; for (let k = a; k <= b; k++) t += dips[k]; return t / (b - a + 1); });
    let pk = 0; for (let i = 1; i < sm.length; i++) if (sm[i] > sm[pk]) pk = i;
    let a = pk, b = pk;
    while (a > 0 && sm[a - 1] >= sm[pk] / 2) a--;
    while (b < sm.length - 1 && sm[b + 1] >= sm[pk] / 2) b++;
    const ambiguous = sm.some((v, i) => Math.abs(i - pk) > 4 && v >= 0.9 * sm[pk] && (i === 0 || v >= sm[i - 1]) && (i === sm.length - 1 || v >= sm[i + 1]));
    const y = rowsY[pk];
    return { y, depth: sm[pk], halfRows: [rowsY[a], rowsY[b]], ambiguous, fromCrownTop: y - y0, fromIncisal: y1 - y, crownHeight: y1 - y0, origin: "working pixels; fromCrownTop from this crown's own traced top, fromIncisal from its own traced lowest point" };
  };
  const searchSide = (prior: number, mid: number): Wall => {
    const lo = Math.round(mid - bw * search), hi = Math.round(mid + bw * search);
    const cols: { x: number; s: number }[] = [];
    for (let x = Math.max(1, lo); x <= Math.min(w - 2, hi); x++) cols.push({ x, s: colScore(x) });
    if (cols.length < 5) return { x: prior, y: Math.round((band.y0 + band.y1) / 2), band: { y0: band.y0, y1: band.y1 }, strength: 0, found: false, polarity: "none", contrast: 0, offsetPrior: 0, offsetMid: prior - mid, wallClass: "none", why: "the window was too narrow to search" };
    const vals = cols.map((c) => c.s);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length) || 1e-6;
    // Ties and near-ties go to the candidate nearest the prior, so the prior is a tie-break and nothing more.
    const top = Math.max(...cols.map((c) => c.s));
    const near = cols.filter((c) => c.s >= top * 0.92).reduce((a, b) => (Math.abs(b.x - prior) < Math.abs(a.x - prior) ? b : a));
    const best = near;
    // An edge is only an edge if it stands clear of its own search range: one standard deviation above the mean, and at least a
    // quarter above the median column. Otherwise the window is flat and there is nothing to fit.
    const med = median(vals);
    const gradFound = best.s >= mean + sd && best.s >= med * 1.25;
    // How many separate candidates the window holds. A step is only accepted when it is the only one: a sustained luma change
    // sitting next to a stronger edge is more likely the flank of that edge than a boundary of its own.
    const peaks = cols.filter((c, i) => c.s >= mean + sd && c.s >= med * 1.25 && (i === 0 || c.s >= cols[i - 1].s) && (i === cols.length - 1 || c.s >= cols[i + 1].s));
    const distinct = peaks.reduce<number[]>((acc, c) => (acc.length && Math.abs(acc[acc.length - 1] - c.x) <= 3 ? acc : [...acc, c.x]), []);
    const here = colLuma(best.x);
    // A feature is one to three columns wide, and the gradient maximum lands on its flank, not on its darkest or brightest
    // column. So the polarity is read at the extremum within three columns of the fit, and the sides are read six columns out
    // from that extremum. Reading it at the fit itself would call every real contact a step.
    let darkX = best.x, brightX = best.x;
    for (let x = best.x - 3; x <= best.x + 3; x++) {
      if (x < 1 || x >= w - 1) continue;
      if (colLuma(x) < colLuma(darkX)) darkX = x;
      if (colLuma(x) > colLuma(brightX)) brightX = x;
    }
    const dip = Math.min(colLuma(darkX - 6), colLuma(darkX + 6)) - colLuma(darkX);
    const rise = colLuma(brightX) - Math.max(colLuma(brightX - 6), colLuma(brightX + 6));
    const st = bandDelta(best.x);
    const stepAmp = Math.abs(st.med) / 2;
    const isValley = dip > POLARITY_MARGIN && dip >= rise;
    const isRidge = !isValley && rise > POLARITY_MARGIN;
    const amp = isValley ? dip : isRidge ? rise : Math.max(Math.abs(here - (colLuma(best.x - 6) + colLuma(best.x + 6)) / 2), stepAmp);
    const polarity: Wall["polarity"] = !gradFound ? "none" : isValley ? "valley" : isRidge ? "ridge" : "none";
    const found = gradFound && amp >= CONTRAST_FLOOR;
    const pct = Math.round(st.consistency * 100);
    let wallClass: WallClass;
    let why: string;
    if (!gradFound) { wallClass = "none"; why = "no edge in the window"; }
    else if (amp < CONTRAST_FLOOR) { wallClass = "rejected"; why = `below the noise floor (${amp.toFixed(1)} luma)`; }
    else if (isValley) { wallClass = "contact"; why = `dark valley, ${dip.toFixed(1)} luma below both sides`; }
    else if (isRidge) { wallClass = "rejected"; why = `bright ridge, ${rise.toFixed(1)} luma above both sides (a highlight, not a contact)`; }
    else if (stepAmp >= CONTRAST_FLOOR && st.consistency >= STEP_CONSISTENCY && distinct.length <= 1) {
      wallClass = "step";
      why = `luma step of ${(st.med).toFixed(1)} luma on ${pct}% of the rows searched, the only edge in the window`;
    }
    else if (stepAmp >= CONTRAST_FLOOR && st.consistency >= STEP_CONSISTENCY) {
      wallClass = "rejected";
      why = `a ${(st.med).toFixed(1)} luma step on ${pct}% of the rows, but ${distinct.length} edges share the window`;
    }
    else { wallClass = "rejected"; why = `neither a dip nor a sustained step (${amp.toFixed(1)} luma, ${pct}% of rows)`; }
    return { x: best.x, y: Math.round((band.y0 + band.y1) / 2), band: { y0: band.y0, y1: band.y1 }, strength: best.s, found, polarity, contrast: amp, offsetPrior: best.x - prior, offsetMid: best.x - mid, wallClass, why, ...(wallClass === "contact" ? { valley: valleyRow(darkX) } : {}) };
  };
  return { fdi, left: searchSide(leftPrior, midLeft), right: searchSide(rightPrior, midRight), band };
}

/**
 * The per-crown gate. A crown's width is verified only when BOTH of its walls are contact-class - not one valley and one step,
 * not one valley and one ridge. Anything else is unverified, and the reason is carried per side so a reader can see which wall
 * failed and why. One wall class alone can never verify a width; it can only refuse one.
 */
export type CrownGate = { fdi: number; verified: boolean; leftClass: WallClass; rightClass: WallClass; reason: string };

export function crownGate(walls: WallResult[]): CrownGate[] {
  return walls.map((w) => {
    const verified = w.left.wallClass === "contact" && w.right.wallClass === "contact";
    const reason = verified ? "both walls are dark valleys" : `left ${w.left.wallClass}: ${w.left.why}; right ${w.right.wallClass}: ${w.right.why}`;
    return { fdi: w.fdi, verified, leftClass: w.left.wallClass, rightClass: w.right.wallClass, reason };
  });
}

/** One line per frame: how many crowns the frame verifies, and the class each failure took. */
export function gateSummary(gates: CrownGate[]): { verified: number[]; total: number; byClass: Record<WallClass, number>; line: string } {
  const verified = gates.filter((g) => g.verified).map((g) => g.fdi).sort((a, b) => a - b);
  const byClass: Record<WallClass, number> = { contact: 0, step: 0, rejected: 0, none: 0 };
  for (const g of gates) for (const c of [g.leftClass, g.rightClass]) byClass[c]++;
  const walls = gates.length * 2;
  const line = `${verified.length} of ${gates.length} crowns verified` +
    (verified.length ? ` (${verified.join(", ")})` : "") +
    `; walls: ${byClass.contact} contact, ${byClass.step} step, ${byClass.rejected} rejected, ${byClass.none} none, of ${walls}`;
  return { verified, total: gates.length, byClass, line };
}

/** Adjacent crowns have to agree about the boundary they share: the right wall of one and the left wall of the next are the same line. */
/** Agreement is only claimed where both sides found a feature: two priors meeting at 0 px is not agreement. */
export function sharedVerdicts(walls: WallResult[], tol = 4): SharedVerdict[] {
  const ordered = [...walls].sort((a, b) => a.left.x - b.left.x);
  const out: SharedVerdict[] = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i], b = ordered[i + 1];
    if (!a.right.found || !b.left.found) continue;
    const deltaPx = Math.abs(a.right.x - b.left.x);
    out.push({ a: a.fdi, b: b.fdi, deltaPx, status: deltaPx <= tol ? "agreed" : "disputed" });
  }
  return out;
}

/** Vertical-gradient magnitude: |d/dx| of luma, normalised by 4 like the Sobel in edgeSupport so the thresholds are comparable. */
export function verticalGradient(g: { data: Uint8Array; width: number; height: number }): Float32Array {
  const { data: p, width: w, height: h } = g;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    out[i] = Math.abs((p[i - 1] + 2 * p[i - 1] + p[i - 1]) - (p[i + 1] + 2 * p[i + 1] + p[i + 1])) / 8;
  }
  return out;
}

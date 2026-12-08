/**
 * The walls, found in the frame rather than in the contour.
 *
 * The embrasure boundaries are the strongest near-vertical edges in a smile photograph: the shadow line between two crowns. So
 * instead of asking a contour to improve by tuning, this asks the image directly. For each crown it takes the vertical gradient
 * response inside the crown's own window, uses the existing contour's walls as the prior for where to look, and fits one ridge
 * line per side. Adjacent crowns must agree about the boundary they share, which is a constraint the arch has to satisfy.
 *
 * The outcome per wall is deliberately three-valued, because "no ridge pair in this window" is a real answer: it says the frame
 * does not carry that boundary and the fix is a capture, not more code.
 */
export type WallPt = { x: number; y: number };

export type Wall = {
  x: number;
  strength: number;
  found: boolean;
  /** "valley" when the column is darker than the enamel on both sides (a contact), "ridge" when it is brighter (a streak). */
  polarity: "valley" | "ridge" | "none";
  /** |column luma - the luma 6 px either side|, in luma units */
  contrast: number;
  /** how far the fit sits from the trace's own wall, and from the midpoint between the two crown centres */
  offsetPrior: number;
  offsetMid: number;
};

export type WallResult = {
  fdi: number;
  left: Wall;
  right: Wall;
  /** the strongest row band the search covered, so a reader knows what part of the crown was asked */
  band: { y0: number; y1: number };
};

export type SharedVerdict = { a: number; b: number; deltaPx: number; status: "agreed" | "disputed" };

const median = (a: number[]) => (a.length ? [...a].sort((m, n) => m - n)[Math.floor(a.length / 2)] : 0);

/**
 * One crown's two walls. `gy` is the vertical-gradient magnitude (|d/dx| of luma, i.e. how strongly brightness changes left to
 * right), so a near-vertical boundary is a column with a high mean response. The search is confined to the middle band of the
 * crown's height: the top is the lip and the bottom is the incisal edge, and neither is a wall.
 */
export function findWalls(fdi: number, pts: WallPt[], gy: Float32Array, w: number, h: number, lum: Float32Array, midLeft: number, midRight: number, search = 0.22): WallResult {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const bh = y1 - y0, bw = Math.max(1, x1 - x0);
  const band = { y0: Math.round(y0 + bh * 0.2), y1: Math.round(y1 - bh * 0.25) };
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
  // there is no ridge where it never searched. The prior only breaks ties between two similar candidates.
  const centreOf = (p: WallPt[]) => p.reduce((a, q) => a + q.x, 0) / p.length;
  void centreOf;
  const searchSide = (prior: number, mid: number) => {
    const lo = Math.round(mid - bw * search), hi = Math.round(mid + bw * search);
    const cols: { x: number; s: number }[] = [];
    for (let x = Math.max(1, lo); x <= Math.min(w - 2, hi); x++) cols.push({ x, s: colScore(x) });
    if (cols.length < 5) return { x: prior, strength: 0, found: false };
    const vals = cols.map((c) => c.s);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length) || 1e-6;
    // Ties and near-ties go to the candidate nearest the prior, so the prior is a tie-break and nothing more.
    const top = Math.max(...cols.map((c) => c.s));
    const near = cols.filter((c) => c.s >= top * 0.92).reduce((a, b) => (Math.abs(b.x - prior) < Math.abs(a.x - prior) ? b : a));
    const best = near;
    // A ridge pair is only a pair if each side stands clear of its own search range: one standard deviation above the mean, and
    // at least a quarter above the median column. Otherwise the window is flat and there is nothing to fit.
    const med = median(vals);
    const found = best.s >= mean + sd && best.s >= med * 1.25;
    // Polarity: a contact is a dark valley between two bright crowns; a specular streak is a bright ridge on the enamel. Without
    // this, a gradient-maximum finder locks onto the streaks and reports them as walls.
    const colLuma = (x: number) => { let t = 0, n = 0; for (let y = band.y0; y < band.y1; y++) { t += lum[y * w + x] ?? 0; n++; } return n ? t / n : 0; };
    const here = colLuma(best.x), off = (colLuma(Math.max(1, best.x - 6)) + colLuma(Math.min(w - 2, best.x + 6))) / 2;
    const polarity = !found ? "none" : here < off - 2 ? "valley" : here > off + 2 ? "ridge" : "none";
    return { x: best.x, strength: best.s, found, polarity, contrast: Math.abs(here - off), offsetPrior: best.x - prior, offsetMid: best.x - mid };
  };
  return { fdi, left: searchSide(leftPrior, midLeft), right: searchSide(rightPrior, midRight), band };
}

/** Adjacent crowns have to agree about the boundary they share: the right wall of one and the left wall of the next are the same line. */
/** Agreement is only claimed where both sides actually found a feature: two priors meeting at 0 px is not agreement. */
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

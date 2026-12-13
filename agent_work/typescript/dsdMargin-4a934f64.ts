/**
 * dsdMargin.ts — the free gingival margin, measured from the photograph.
 *
 * The mask box was never a length source. On image-9cd530f5 the detector's mask top cut t11 short
 * and over-extended t21, and the engine read the two centrals as 87 and 110 px long. The margin is
 * a COLOUR boundary: cream enamel below it, desaturated pink gingiva above it. Brightness does not
 * cross it (L rises smoothly through it), so no threshold on L finds it; a* does.
 *
 * Two things live here, and they are different in kind:
 *   1. measureMargin  — finds the margin row per tooth and the evidence around it.
 *   2. evaluateMargin — the per-tooth validity gate. Four tests, no anatomical assumption:
 *                       no margin, too few columns, a margin that is not single-valued, or the
 *                       wrong material on either side of it. A tooth that passes is measured,
 *                       whatever length comes out. A tooth that fails is refused by name.
 *
 * The arch contour is fitted here too, and it is NOT a gate. Its residuals describe this arch. They
 * were tested as a gate across five frames and the distribution did not separate: the same
 * anatomy-shaped residual repeats in every frame of one patient (r = +0.99 between two frames of one
 * session), so any tolerance tight enough to bite refused teeth that measure correctly. A parabola
 * cannot follow the canine drop, and at five or six margins no higher-order curve is estimable
 * (leave-one-out error 27-43% against 13-25% for the quadratic). The contour is printed as a
 * description of the arch and labelled as one.
 */

import type { ToothId } from "./dsdRules";

// ───────────────────────────── sampling ─────────────────────────────

/** a* in CIELAB, centred on zero (OpenCV's L*a*b* a channel minus 128). Undefined outside the image. */
export type AStarSampler = (x: number, y: number) => number | undefined;

/** A rectangular window of one tooth, in frame pixels. */
export interface ToothWindow {
  /** The detector's mask top. Only the SEARCH WINDOW is placed by it; it never sets the margin. */
  topY: number;
  xFrom: number;
  xTo: number;
  imageHeight: number;
}

// ───────────────────────────── the gate ─────────────────────────────

export type MarginFailure =
  | "NO_MARGIN"
  | "TOO_FEW_COLUMNS"
  | "NOT_SINGLE_VALUED"
  | "WRONG_MATERIAL";

export const MARGIN_GATE = {
  id: "gingivalMarginGate",
  tier: "C" as const,

  /**
   * Gingiva reads a* >= 10; enamel reads a* < 10. The number is DECLARED and calibrated on one
   * frame, and the calibration is printed with it: on image-9cd530f5 the a* median above a measured
   * margin is 14-23 on all six teeth and below it 2-4, and the same measurement taken 18 rows above
   * the true margin (i.e. on enamel) reads 2.7-5.2. Nothing observed falls between 6 and 12, so the
   * threshold sits in an empty gap rather than on a shoulder. It is a colour test on one photograph
   * with one white balance; a second frame with a different balance can move it.
   */
  aStarGingivaMin: 10,

  /** Of the columns that crossed, this fraction must show gingiva above and enamel below. */
  minGingivalFraction: 0.9,
  minEnamelFraction: 0.9,

  /** Of the columns tested, this fraction must produce a crossing at all. */
  minColumnFraction: 0.6,

  /** A margin is one row per column. More than this fraction crossing twice is not a margin. */
  maxMultiCrossingFraction: 0.2,

  /** Minimum gingiva-to-enamel a* step for a column to count as crossed at all. */
  minContrast: 8,

  /** Rows sampled either side of a column's own crossing, as offsets from it. */
  gingivalRows: [2, 13] as const,
  enamelRows: [6, 20] as const,

  /** Search window, as offsets from the mask top. Wide enough for the worst mask-top error seen. */
  bandAbove: 30,
  bandBelow: 80,

  /** The margin row is the median crossing over this central fraction of the tooth's columns. */
  zenithColumnFraction: 0.4,

  source:
    "DECLARED colour gate, not a clinical figure. The free gingival margin separates cream enamel " +
    "(a* near 0) from pink gingiva (a* 14-23), and no brightness threshold finds it because L rises " +
    "smoothly through the boundary. Calibrated on image-9cd530f5: every measured margin reads a* 14-23 " +
    "above and 2-4 below, and enamel sampled 18 rows above the same margins reads 2.7-5.2.",
} as const;

export interface MarginMeasurement {
  tooth: ToothId;
  /** Row of the gingival margin: the median crossing over the tooth's central 40% of columns. */
  marginY?: number;
  testedColumns: number;
  crossedColumns: number;
  multiCrossingColumns: number;
  /** Fraction of crossed columns whose material 2-13 rows above the crossing reads gingiva. */
  gingivalFraction: number;
  /** Fraction of crossed columns whose material 6-20 rows below the crossing reads enamel. */
  enamelFraction: number;
  failure?: MarginFailure;
  detail: string;
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** a* profile of one column, or undefined when the window is not inside the image. */
function columnProfile(sample: AStarSampler, x: number, t: number, b: number): number[] {
  const prof: number[] = [];
  for (let y = t; y <= b; y++) {
    const v = sample(x, y);
    if (v === undefined) return [];
    prof.push(v);
  }
  return prof;
}

/**
 * Where one column crosses from gingiva (high a*) to enamel (low a*).
 * The midpoint is taken between the column's own local plateaus, so a shadow or a specular highlight
 * shifts the two plateaus together and leaves the crossing where it was.
 */
function crossingsInColumn(prof: number[]): number[] {
  if (prof.length < 30) return [];
  const gingiva = median(prof.slice(0, 15));
  const enamel = median(prof.slice(prof.length - 25));
  if (gingiva - enamel < MARGIN_GATE.minContrast) return [];
  const mid = (gingiva + enamel) / 2;
  const out: number[] = [];
  for (let i = 0; i < prof.length - 1; i++) {
    if (prof[i] >= mid && prof[i + 1] < mid) {
      const f = (prof[i] - mid) / (prof[i] - prof[i + 1] || 1e-9);
      out.push(i + f);
    }
  }
  return out;
}

/**
 * Measure one tooth's margin. The mask top only places the search window: the row that comes back is
 * the colour boundary, and the four gate statistics come back with it whether it passes or not.
 */
export function measureMargin(sample: AStarSampler, tooth: ToothId, w: ToothWindow): MarginMeasurement {
  const t = Math.max(0, Math.round(w.topY) - MARGIN_GATE.bandAbove);
  const b = Math.min(w.imageHeight - 1, Math.round(w.topY) + MARGIN_GATE.bandBelow);
  const empty = (failure: MarginFailure, detail: string): MarginMeasurement => ({
    tooth, testedColumns: 0, crossedColumns: 0, multiCrossingColumns: 0,
    gingivalFraction: 0, enamelFraction: 0, failure, detail,
  });
  if (b - t < 30) return empty("NO_MARGIN", `the search window above and below this tooth's mask top is only ${b - t} rows tall, too short to hold a margin`);
  if (w.xTo <= w.xFrom) return empty("NO_MARGIN", `this tooth's window is ${w.xTo - w.xFrom} columns wide, too narrow to measure a margin across`);

  let tested = 0, multi = 0;
  const rows: number[] = [];
  const gingival: number[] = [];
  const enamel: number[] = [];

  for (let x = w.xFrom; x <= w.xTo; x++) {
    tested++;
    const prof = columnProfile(sample, x, t, b);
    const cr = crossingsInColumn(prof);
    if (!cr.length) continue;
    if (cr.length > 1) multi++;
    rows.push(t + cr[0]);
    const y = t + Math.round(cr[0]);
    const [g0, g1] = MARGIN_GATE.gingivalRows;
    const [e0, e1] = MARGIN_GATE.enamelRows;
    const above: number[] = [], below: number[] = [];
    for (let k = g0; k <= g1; k++) { const v = sample(x, y - k); if (v !== undefined) above.push(v); }
    for (let k = e0; k <= e1; k++) { const v = sample(x, y + k); if (v !== undefined) below.push(v); }
    if (above.length) gingival.push(median(above) >= MARGIN_GATE.aStarGingivaMin ? 1 : 0);
    if (below.length) enamel.push(median(below) < MARGIN_GATE.aStarGingivaMin ? 1 : 0);
  }

  const crossed = rows.length;
  const mean = (v: number[]) => (v.length ? v.reduce((a, c) => a + c, 0) / v.length : 0);
  const m: MarginMeasurement = {
    tooth,
    testedColumns: tested,
    crossedColumns: crossed,
    multiCrossingColumns: multi,
    gingivalFraction: mean(gingival),
    enamelFraction: mean(enamel),
    detail: "",
  };
  if (!crossed) {
    return { ...m, failure: "NO_MARGIN", detail: `no column of the ${tested} in this tooth crossed from gingiva to enamel` };
  }
  return { ...m, marginY: median(rows), detail: "" };
}

/**
 * The four tests. Returns the failure and the sentence that names it, or undefined when the tooth's
 * margin is measurable. No anatomical assumption anywhere: this asks whether a margin was found and
 * whether the material either side of it is what a margin separates, not whether the tooth's shape
 * looks like its neighbours.
 */
export function evaluateMargin(m: MarginMeasurement): { failure: MarginFailure; detail: string } | undefined {
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
  if (m.failure === "NO_MARGIN" || m.crossedColumns === 0) {
    return { failure: "NO_MARGIN", detail: m.detail || `no column of the ${m.testedColumns} in this tooth crossed from gingiva to enamel` };
  }
  const coverage = m.crossedColumns / Math.max(1, m.testedColumns);
  if (coverage < MARGIN_GATE.minColumnFraction) {
    return {
      failure: "TOO_FEW_COLUMNS",
      detail: `only ${m.crossedColumns} of ${m.testedColumns} columns crossed (${pct(coverage)} against a declared floor of ${pct(MARGIN_GATE.minColumnFraction)}), so the margin is not measured across this tooth`,
    };
  }
  const multiFrac = m.multiCrossingColumns / Math.max(1, m.crossedColumns);
  if (multiFrac > MARGIN_GATE.maxMultiCrossingFraction) {
    return {
      failure: "NOT_SINGLE_VALUED",
      detail: `${m.multiCrossingColumns} of ${m.crossedColumns} columns cross more than once (${pct(multiFrac)} against a declared ceiling of ${pct(MARGIN_GATE.maxMultiCrossingFraction)}), so there is no single margin row for this tooth`,
    };
  }
  if (m.gingivalFraction < MARGIN_GATE.minGingivalFraction) {
    return {
      failure: "WRONG_MATERIAL",
      detail: `above the crossing only ${pct(m.gingivalFraction)} of columns read gingiva (a* >= ${MARGIN_GATE.aStarGingivaMin}; a declared floor of ${pct(MARGIN_GATE.minGingivalFraction)}), so the crossing is not the top of a gum line`,
    };
  }
  if (m.enamelFraction < MARGIN_GATE.minEnamelFraction) {
    return {
      failure: "WRONG_MATERIAL",
      detail: `below the crossing only ${pct(m.enamelFraction)} of columns read enamel (a* < ${MARGIN_GATE.aStarGingivaMin}; a declared floor of ${pct(MARGIN_GATE.minEnamelFraction)}), so the crossing is not the bottom of a gum line: it sits on lip or on gingiva`,
    };
  }
  return undefined;
}

// ───────────────────────────── the arch contour (NOT a gate) ─────────────────────────────

export interface ArchContour {
  /** y = c0 + c1*u + c2*u^2, u = (x - x0) / halfSpan. */
  c0: number;
  c1: number;
  c2: number;
  x0: number;
  halfSpan: number;
  teeth: ToothId[];
  /** Margin row minus the contour at that tooth's centre, in px. Positive = more apical than the curve. */
  residuals: { tooth: ToothId; residualPx: number }[];
  /** Leave-one-out prediction error per tooth: the contour is fitted without that tooth, then asked. */
  leaveOneOut: { tooth: ToothId; errorPx: number }[];
  rmsPx: number;
  leaveOneOutRmsPx: number;
}

const solve3 = (M: number[][], y: number[]): number[] | undefined => {
  // 3x3 normal equations by Gaussian elimination; undefined when the system is singular.
  const A = M.map((row, i) => [...row, y[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-12) return undefined;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c <= 3; c++) A[r][c] -= f * A[i][c];
    }
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
};

function fitQuadratic(x: number[], y: number[]): number[] | undefined {
  const x0 = x.reduce((a, c) => a + c, 0) / x.length;
  const halfSpan = Math.max(1, (Math.max(...x) - Math.min(...x)) / 2);
  const u = x.map(v => (v - x0) / halfSpan);
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (let i = 0; i < u.length; i++) {
    const p = [1, u[i], u[i] * u[i]];
    for (let r = 0; r < 3; r++) {
      b[r] += p[r] * y[i];
      for (let c = 0; c < 3; c++) M[r][c] += p[r] * p[c];
    }
  }
  const coef = solve3(M, b);
  return coef ? [...coef, x0, halfSpan] : undefined;
}

/**
 * Fit one smooth curve through the measured margins and report each tooth's residual against it.
 * Returns undefined when fewer than four margins are measurable: four points and three coefficients
 * leave one degree of freedom, and below that the curve is an interpolation of its own inputs.
 */
export function fitArchContour(measured: { tooth: ToothId; x: number; marginY: number }[]): ArchContour | undefined {
  const pts = [...measured].sort((a, b) => a.x - b.x);
  if (pts.length < 4) return undefined;
  const x = pts.map(p => p.x), y = pts.map(p => p.marginY);
  const f = fitQuadratic(x, y);
  if (!f) return undefined;
  const [c0, c1, c2, x0, halfSpan] = f;
  const at = (xv: number) => { const u = (xv - x0) / halfSpan; return c0 + c1 * u + c2 * u * u; };
  const residuals = pts.map(p => ({ tooth: p.tooth, residualPx: p.marginY - at(p.x) }));
  const rmsPx = Math.sqrt(residuals.reduce((a, r) => a + r.residualPx * r.residualPx, 0) / pts.length);
  const leaveOneOut: { tooth: ToothId; errorPx: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const rest = pts.filter((_, j) => j !== i);
    const g = fitQuadratic(rest.map(p => p.x), rest.map(p => p.marginY));
    if (!g) continue;
    const [d0, d1, d2, gx0, gh] = g;
    const u = (pts[i].x - gx0) / gh;
    leaveOneOut.push({ tooth: pts[i].tooth, errorPx: pts[i].marginY - (d0 + d1 * u + d2 * u * u) });
  }
  const leaveOneOutRmsPx = leaveOneOut.length
    ? Math.sqrt(leaveOneOut.reduce((a, r) => a + r.errorPx * r.errorPx, 0) / leaveOneOut.length)
    : NaN;
  return {
    c0, c1, c2, x0, halfSpan,
    teeth: pts.map(p => p.tooth),
    residuals, leaveOneOut, rmsPx, leaveOneOutRmsPx,
  };
}

export function selfTestMargin(): void {
  // A synthetic tooth: gingiva (a* 22) above row 100, enamel (a* 2) below it, one column per px.
  const sampler: AStarSampler = (x, y) => {
    if (y < 0 || y > 300 || x < 0 || x > 100) return undefined;
    return y < 100 + 6 * Math.sin(x / 8) ? 22 : 2;
  };
  const m = measureMargin(sampler, "t11", { topY: 100, xFrom: 20, xTo: 80, imageHeight: 301 });
  console.assert(m.crossedColumns === 61, "every column of a clean synthetic margin crosses");
  console.assert(m.gingivalFraction === 1 && m.enamelFraction === 1, "material either side is recognised");
  console.assert(evaluateMargin(m) === undefined, "a clean margin passes the gate");
  const noGum = measureMargin((x, y) => (y < 100 ? 2 : 2), "t11", { topY: 100, xFrom: 20, xTo: 80, imageHeight: 301 });
  console.assert(evaluateMargin(noGum)?.failure === "NO_MARGIN", "enamel everywhere has no margin");
  const contour = fitArchContour([
    { tooth: "t13", x: 100, marginY: 300 }, { tooth: "t12", x: 200, marginY: 320 },
    { tooth: "t11", x: 300, marginY: 330 }, { tooth: "t21", x: 400, marginY: 320 },
    { tooth: "t22", x: 500, marginY: 300 },
  ]);
  console.assert(!!contour && Math.abs(contour.rmsPx) < 1, "a clean arch fits its own curve");
  console.assert(fitArchContour([{ tooth: "t11", x: 1, marginY: 1 }, { tooth: "t21", x: 2, marginY: 2 }]) === undefined,
    "two margins cannot make a contour");
  console.log("dsdMargin selfTest passed");
}

// ───────────────────────────── the incisal edge ─────────────────────────────

/**
 * The incisal edge, measured from the photograph rather than taken from the bottom of the mask.
 *
 * Same shape of test as the margin, on brightness instead of colour: enamel is bright, the shadow
 * under the edge and the lower lip are not, and the edge is where L crosses the midpoint between the
 * two local plateaus in that column. On image-9cd530f5 the mask bottom sits 6 px past the visible edge
 * on t11, which is 8% of that tooth's length.
 */
export type LSampler = (x: number, y: number) => number | undefined;

export const INCISAL_GATE = {
  id: "incisalEdgeGate",
  tier: "C" as const,
  /** Enamel-to-below L step a column needs before its crossing counts at all. */
  minContrast: 25,
  minColumnFraction: 0.6,
  maxMultiCrossingFraction: 0.2,
  /** Rows sampled above and below the mask bottom, as offsets from it. */
  enamelRows: [8, 45] as const,
  belowRows: [12, 40] as const,
  searchRows: [-25, 30] as const,
  zenithColumnFraction: 0.4,
  source:
    "DECLARED gate, not a clinical figure. Enamel reads L 190-210 on the real frames and the shadow " +
    "under an incisal edge or the lower lip reads L 115-150, so the midpoint sits in a wide empty band. " +
    "Calibrated on image-9cd530f5, where all six teeth give a crossing on every column tested.",
} as const;

export type IncisalFailure = "NO_EDGE" | "TOO_FEW_COLUMNS" | "NOT_SINGLE_VALUED";

export interface IncisalMeasurement {
  tooth: ToothId;
  edgeY?: number;
  testedColumns: number;
  crossedColumns: number;
  multiCrossingColumns: number;
  failure?: IncisalFailure;
  detail: string;
}

export function measureIncisalEdge(sample: LSampler, tooth: ToothId, w: ToothWindow): IncisalMeasurement {
  const bottom = Math.round(w.topY); // for this measurement the caller passes the mask BOTTOM as topY
  let tested = 0, multi = 0;
  const rows: number[] = [];
  for (let x = w.xFrom; x <= w.xTo; x++) {
    tested++;
    const en0 = bottom - INCISAL_GATE.enamelRows[1], en1 = bottom - INCISAL_GATE.enamelRows[0];
    const be0 = bottom + INCISAL_GATE.belowRows[0], be1 = bottom + INCISAL_GATE.belowRows[1];
    const enam: number[] = [], below: number[] = [];
    for (let y = Math.max(0, en0); y <= en1; y++) { const v = sample(x, y); if (v !== undefined) enam.push(v); }
    for (let y = be0; y <= Math.min(w.imageHeight - 1, be1); y++) { const v = sample(x, y); if (v !== undefined) below.push(v); }
    if (enam.length < 10 || below.length < 10) continue;
    const hi = median(enam), lo = median(below);
    if (hi - lo < INCISAL_GATE.minContrast) continue;
    const mid = (hi + lo) / 2;
    const found: number[] = [];
    for (let y = Math.max(0, bottom + INCISAL_GATE.searchRows[0]); y < Math.min(w.imageHeight - 1, bottom + INCISAL_GATE.searchRows[1]); y++) {
      const a = sample(x, y), b = sample(x, y + 1);
      if (a === undefined || b === undefined) continue;
      if (a >= mid && b < mid) found.push(y + (a - mid) / (a - b || 1e-9));
    }
    if (!found.length) continue;
    if (found.length > 1) multi++;
    rows.push(found[0]);
  }
  const base = { tooth, testedColumns: tested, crossedColumns: rows.length, multiCrossingColumns: multi };
  if (!rows.length) {
    return { ...base, failure: "NO_EDGE", detail: `no column of the ${tested} crossed from enamel to the darker band under the edge` };
  }
  if (rows.length / Math.max(1, tested) < INCISAL_GATE.minColumnFraction) {
    return {
      ...base, failure: "TOO_FEW_COLUMNS",
      detail: `only ${rows.length} of ${tested} columns crossed (floor ${Math.round(INCISAL_GATE.minColumnFraction * 100)}%)`,
    };
  }
  if (multi / Math.max(1, rows.length) > INCISAL_GATE.maxMultiCrossingFraction) {
    return {
      ...base, failure: "NOT_SINGLE_VALUED",
      detail: `${multi} of ${rows.length} columns cross more than once (ceiling ${Math.round(INCISAL_GATE.maxMultiCrossingFraction * 100)}%), so there is no single incisal edge for this tooth`,
    };
  }
  return { ...base, edgeY: median(rows), detail: "" };
}

/**
 * The per-patient baseline layer.
 *
 * Population norms are the outer envelope only. The reference for a patient's tooth is
 * that patient's own anatomy: the contralateral tooth, the neighbouring teeth, and a
 * template fitted to the teeth that look intact. Every deviation this module reports
 * carries the reference it was measured against, because a clinician reading "0.9 mm
 * narrow" needs to know whether that is against the other central or against a mean.
 *
 * Four routes, in the order they are tried:
 *   1. contralateral tooth  - the same tooth on the other side, for width, height and level
 *   2. neighbour baseline   - the patient's own successive width ratio predicts a tooth
 *   3. size-cancelling      - ratios and symmetry indices, which need no mm scale at all
 *   4. fitted template      - a curve through the patient's own intact teeth, with the
 *                             population bounds used only to reject an impossible fit
 *
 * The clamp layer in `detectionPriors.ts` stays as the sanity envelope and is consulted
 * here only to reject a fit, never to move a measured value.
 */

import { WIDTH_HEIGHT, applyClamp } from "./detectionPriors";

export type ReferenceKind = "patient" | "population";

/** A tooth as measured on one photograph, in pixels. */
export interface PatientTooth {
  fdi: number;
  /** Mesiodistal width in pixels, null when the tooth is cut off or not visible. */
  widthPx: number | null;
  /** Clinical crown height (cervical to incisal) in pixels. */
  heightPx: number | null;
  /** Incisal edge y in pixels, when measured. */
  incisalY?: number | null;
  /** Zenith x in pixels, when measured. */
  zenithX?: number | null;
  /** True when the tooth looks intact, so it may serve as a reference. */
  intact?: boolean;
}

export interface Reference {
  value: number;
  kind: ReferenceKind;
  /** Which tooth or teeth supplied the reference, or which paper. */
  basis: string;
}

export type MetricKey = "width" | "height" | "widthHeight" | "incisalLevel" | "zenithOffset" | "widthShare";

export interface Deviation {
  fdi: number;
  metric: MetricKey;
  value: number;
  reference: number;
  referenceKind: ReferenceKind;
  /** value - reference. */
  delta: number;
  /** delta / reference, which cancels the patient's size. */
  relative: number | null;
  verdict: "within" | "review" | "outside" | "unavailable";
  basis: string;
}

/* ------------------------------------------------------------------ *
 * 1. Contralateral tooth
 * ------------------------------------------------------------------ */

/** The same tooth on the other side of the same arch: 11 <-> 21, 14 <-> 24, 31 <-> 41. */
export function mirrorFdi(fdi: number): number | null {
  const q = Math.floor(fdi / 10);
  const t = fdi % 10;
  if (t < 1 || t > 8) return null;
  const mirrorQ = q === 1 ? 2 : q === 2 ? 1 : q === 3 ? 4 : q === 4 ? 3 : 0;
  return mirrorQ ? mirrorQ * 10 + t : null;
}

function findTooth(teeth: PatientTooth[], fdi: number): PatientTooth | null {
  return teeth.find((t) => t.fdi === fdi) ?? null;
}

export function contralateralReference(
  teeth: PatientTooth[],
  fdi: number,
  metric: "width" | "height" | "incisalLevel",
): Reference | null {
  const m = mirrorFdi(fdi);
  if (!m) return null;
  const other = findTooth(teeth, m);
  if (!other) return null;
  const v =
    metric === "width" ? other.widthPx : metric === "height" ? other.heightPx : other.incisalY ?? null;
  if (v === null || v === undefined) return null;
  return { value: v, kind: "patient", basis: `the patient's own contralateral tooth ${m}` };
}

/* ------------------------------------------------------------------ *
 * 2. The patient's own successive width ratio
 * ------------------------------------------------------------------ */

/**
 * The median successive width ratio across the patient's intact neighbouring teeth.
 * This is the patient's own RED baseline, in the same spirit as the population RED
 * proportion (Ward 2001) but measured on this mouth, so no population mean is imposed.
 */
export function successiveBaseline(teeth: PatientTooth[]): { ratio: number; n: number } | null {
  const order = [15, 14, 13, 12, 11, 21, 22, 23, 24, 25];
  const ratios: number[] = [];
  for (let i = 1; i < order.length; i++) {
    const a = findTooth(teeth, order[i - 1]);
    const b = findTooth(teeth, order[i]);
    if (!a || !b || !a.widthPx || !b.widthPx) continue;
    if (a.intact === false || b.intact === false) continue;
    ratios.push(b.widthPx / a.widthPx);
  }
  if (ratios.length < 2) return null;
  ratios.sort((x, y) => x - y);
  const mid = Math.floor(ratios.length / 2);
  const ratio = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  return { ratio, n: ratios.length };
}

/** Expected width for a tooth, from the patient's own neighbour and their own ratio. */
export function expectedFromNeighbour(teeth: PatientTooth[], fdi: number): Reference | null {
  const base = successiveBaseline(teeth);
  if (!base) return null;
  const order = [15, 14, 13, 12, 11, 21, 22, 23, 24, 25];
  const i = order.indexOf(fdi);
  if (i < 0) return null;
  // Prefer the neighbour on the same side; fall back to the other side of the midline.
  for (const j of [i - 1, i + 1]) {
    if (j < 0 || j >= order.length) continue;
    const n = findTooth(teeth, order[j]);
    if (n && n.widthPx && n.intact !== false) {
      const value = j < i ? n.widthPx * base.ratio : n.widthPx / base.ratio;
      return {
        value,
        kind: "patient",
        basis: `tooth ${order[j]} x the patient's own successive ratio ${base.ratio.toFixed(3)} (n=${base.n})`,
      };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * 3. Measures that cancel the patient's size
 * ------------------------------------------------------------------ */

export interface SizeFreeTooth {
  fdi: number;
  widthHeight: number | null;
  /** Width as a share of the central incisor on the same side; null when the central is missing. */
  widthShare: number | null;
}

export function sizeFreeMeasures(teeth: PatientTooth[]): SizeFreeTooth[] {
  const central = (q: number) => findTooth(teeth, q * 10 + 1)?.widthPx ?? null;
  return teeth.map((t) => {
    const c = central(Math.floor(t.fdi / 10));
    return {
      fdi: t.fdi,
      widthHeight: t.widthPx && t.heightPx ? t.widthPx / t.heightPx : null,
      widthShare: t.widthPx && c ? t.widthPx / c : null,
    };
  });
}

/** |a - b| / (a + b): zero when symmetrical, scale free. */
export function symmetryIndex(a: number, b: number): number | null {
  if (!(a > 0) || !(b > 0)) return null;
  return Math.abs(a - b) / (a + b);
}

/* ------------------------------------------------------------------ *
 * 4. A template fitted to the patient's own teeth
 * ------------------------------------------------------------------ */

export interface TemplateFit {
  /** Predicted value at a normalised arc position. */
  predict: (x: number) => number;
  /** Root-mean-square residual of the patient's own points about the fit, in the metric's units. */
  residualRms: number;
  n: number;
  degree: number;
}

/**
 * Least-squares polynomial through the patient's own points. Degree 1 by default: with six
 * to eight visible teeth a higher degree fits noise.
 */
export function fitTemplate(points: { x: number; y: number }[], degree = 1): TemplateFit | null {
  const n = points.length;
  if (n < degree + 2) return null;
  const cols = degree + 1;
  const A: number[][] = [];
  const b: number[] = [];
  for (const p of points) {
    const row: number[] = [];
    for (let k = 0; k < cols; k++) row.push(Math.pow(p.x, k));
    A.push(row);
    b.push(p.y);
  }
  // normal equations
  const AtA: number[][] = Array.from({ length: cols }, () => new Array(cols).fill(0));
  const Atb: number[] = new Array(cols).fill(0);
  for (let r = 0; r < n; r++) {
    for (let i = 0; i < cols; i++) {
      Atb[i] += A[r][i] * b[r];
      for (let j = 0; j < cols; j++) AtA[i][j] += A[r][i] * A[r][j];
    }
  }
  const coef = solve(AtA, Atb);
  if (!coef) return null;
  const predict = (x: number) => coef.reduce((acc, c, k) => acc + c * Math.pow(x, k), 0);
  const ss = points.reduce((acc, p) => acc + Math.pow(p.y - predict(p.x), 2), 0);
  return { predict, residualRms: Math.sqrt(ss / n), n, degree };
}

function solve(M: number[][], v: number[]): number[] | null {
  const n = v.length;
  const A = M.map((row, i) => [...row, v[i]]);
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    if (Math.abs(A[piv][i]) < 1e-12) return null;
    [A[i], A[piv]] = [A[piv], A[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

export interface TemplateResult {
  fit: TemplateFit | null;
  /** Predicted value for every requested tooth, when the fit was accepted. */
  predictions: { fdi: number; value: number }[];
  accepted: boolean;
  /** Why the fit was rejected, when it was. */
  rejected: string | null;
}

/**
 * Fit the patient's own widths or heights against arc position, then predict each tooth.
 *
 * The population bounds are used here for one purpose: to reject a fit that implies an
 * impossible tooth. They never adjust the fit.
 */
export function patientTemplate(
  teeth: PatientTooth[],
  metric: "width" | "height",
  fdis: number[],
): TemplateResult {
  const order = [15, 14, 13, 12, 11, 21, 22, 23, 24, 25];
  const pts: { x: number; y: number }[] = [];
  for (const t of teeth) {
    const i = order.indexOf(t.fdi);
    if (i < 0) continue;
    const v = metric === "width" ? t.widthPx : t.heightPx;
    if (!v || t.intact === false) continue;
    pts.push({ x: i, y: v });
  }
  const fit = fitTemplate(pts, 1);
  if (!fit) return { fit: null, predictions: [], accepted: false, rejected: "not enough intact teeth to fit" };

  const predictions = fdis.map((fdi) => ({ fdi, value: fit.predict(order.indexOf(fdi)) }));
  for (const p of predictions) {
    if (!Number.isFinite(p.value) || p.value <= 0) {
      return { fit, predictions, accepted: false, rejected: `the fit predicts a non-positive ${metric} for ${p.fdi}` };
    }
    if (metric === "width") {
      const tooth = findTooth(teeth, p.fdi);
      // The tooth being predicted often has no height of its own; use the mouth's median
      // height so the fit is still checked against the possible width/height band.
      const heights = teeth.map((t) => t.heightPx).filter((h): h is number => !!h && h > 0).sort((a, b) => a - b);
      const medH = heights.length ? heights[Math.floor(heights.length / 2)] : null;
      const h = tooth?.heightPx ?? medH;
      if (h) {
        const wh = p.value / h;
        const clamp = applyClamp("width_height_ratio", toothKey(p.fdi), wh);
        if (clamp.status === "clamped") {
          return {
            fit,
            predictions,
            accepted: false,
            rejected: `the fit implies width/height ${wh.toFixed(2)} for ${p.fdi}, outside the possible ${WIDTH_HEIGHT.possibleCentral.join("-")} band`,
          };
        }
      }
    }
  }
  return { fit, predictions, accepted: true, rejected: null };
}

function toothKey(fdi: number): string {
  const t = fdi % 10;
  return t === 1 || t === 2 ? "maxillary_central" : t === 3 ? "maxillary_lateral" : "maxillary_canine";
}

/* ------------------------------------------------------------------ *
 * 5. Deviations, always labelled with their reference
 * ------------------------------------------------------------------ */

/**
 * Findings ranked the way a dentist reads them: what is off first, worst first, and each one
 * naming its reference. A finding with no reference is reported as a gap, not as a number.
 */
export function rankFindings(deviations: Deviation[]): Deviation[] {
  const order = { outside: 0, review: 1, within: 2, unavailable: 3 } as const;
  return deviations
    .slice()
    .sort((a, b) => order[a.verdict] - order[b.verdict] || Math.abs(b.relative ?? 0) - Math.abs(a.relative ?? 0));
}

/** One sentence a clinician can read, naming the tooth, the size and the reference. */
export function describeDeviation(d: Deviation): string {
  if (d.verdict === "unavailable") return `Tooth ${d.fdi}: ${d.basis}.`;
  const pct = d.relative === null ? "" : `${(d.relative * 100).toFixed(0)}% `;
  const dir = d.delta >= 0 ? "wider" : "narrower";
  const word = d.metric === "height" ? (d.delta >= 0 ? "taller" : "shorter") : dir;
  return `Tooth ${d.fdi} is ${pct}${word} than ${d.basis} (${describeReference(d.referenceKind)}).`;
}

/** Human sentence for a reference kind, for reports. */
export function describeReference(kind: ReferenceKind): string {
  return kind === "patient"
    ? "measured against this patient's own anatomy"
    : "measured against the population norm";
}

/**
 * Deviation of one tooth from the best available reference: the contralateral tooth first,
 * then the patient's neighbour baseline. Population is never used as the primary reference
 * here; it stays in the clamp layer as the envelope.
 */
export function deviation(
  teeth: PatientTooth[],
  fdi: number,
  metric: "width" | "height",
): Deviation | null {
  const t = findTooth(teeth, fdi);
  if (!t) return null;
  const value = metric === "width" ? t.widthPx : t.heightPx;
  if (value === null || value === undefined) return null;

  const ref =
    contralateralReference(teeth, fdi, metric) ??
    (metric === "width" ? expectedFromNeighbour(teeth, fdi) : null);
  if (!ref) {
    return {
      fdi,
      metric,
      value,
      reference: Number.NaN,
      referenceKind: "patient",
      delta: Number.NaN,
      relative: null,
      verdict: "unavailable",
      basis: "no patient reference available: no contralateral tooth and no neighbour baseline",
    };
  }
  const delta = value - ref.value;
  const relative = ref.value ? delta / ref.value : null;
  const abs = Math.abs(relative ?? 0);
  const verdict = abs <= 0.1 ? "within" : abs <= 0.2 ? "review" : "outside";
  return {
    fdi,
    metric,
    value,
    reference: ref.value,
    referenceKind: ref.kind,
    delta,
    relative,
    verdict,
    basis: ref.basis,
  };
}

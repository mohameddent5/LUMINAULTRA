/**
 * Column B: per-tooth contour from image evidence, with the right to fail.
 *
 * Every boundary is found independently, carries its own support / residual / contrast,
 * and can come back `not_found`. A contour exists only when all four are found and every
 * validation gate passes. Priors are used only as vetoes: no code path here draws a
 * boundary the image did not supply. The box is a search window and a row axis; no
 * number in this file is read off a box.
 */
import { BOUNDARY_NAMES, CLAUSE5_SENTENCE } from "./types";
import type { BoundaryEvidence, BoundaryName, ContourClaim, ContourStatus, Frame, FrameTooth, Gate, Pt } from "./types";

// ----------------------------------------------------------------------------- helpers

const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function madOf(a: number[]): number {
  const m = median(a);
  return 1.4826 * median(a.map((v) => Math.abs(v - m)));
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function polyFit(xs: number[], ys: number[], deg: number): number[] | null {
  const n = deg + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let k = 0; k < xs.length; k++) {
    const powers = Array.from({ length: n }, (_, i) => Math.pow(xs[k], i));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += powers[i] * powers[j];
      b[i] += powers[i] * ys[k];
    }
  }
  return solve(A, b);
}

const evalPoly = (coef: number[], x: number): number => coef.reduce((s, c, i) => s + c * Math.pow(x, i), 0);

interface Fit {
  coef: number[];
  support: number;
  mad: number;
  n: number;
}

/** A perfectly flat edge is the best case, not a failure: degrade the degree before giving up. */
function polyFitSafe(xs: number[], ys: number[], deg: number): number[] | null {
  for (let d = deg; d >= 0; d--) {
    const c = polyFit(xs, ys, d);
    if (c) return [...c, ...new Array(deg - d).fill(0)];
  }
  return null;
}

function robustFit(xs: number[], ys: number[], deg: number, tolPx: number): Fit | null {
  let idx = xs.map((_, i) => i);
  for (let it = 0; it < 4; it++) {
    if (idx.length < deg + 2) return null;
    const coef = polyFitSafe(idx.map((i) => xs[i]), idx.map((i) => ys[i]), deg);
    if (!coef) return null;
    const res = idx.map((i) => Math.abs(evalPoly(coef, xs[i]) - ys[i]));
    const scale = Math.max(tolPx, 2.5 * median(res));
    const keep = idx.filter((_, k) => res[k] <= scale);
    if (keep.length === idx.length || keep.length < deg + 2) {
      return { coef, support: keep.length / xs.length, mad: median(res), n: xs.length };
    }
    idx = keep;
  }
  return null;
}

// ----------------------------------------------------------------------------- row frame

export interface RowFrame {
  cos: number;
  sin: number;
  thetaDeg: number;
  /** boxes with a finite centre and a real size, the only ones the axis is fitted on */
  used: number;
  /** boxes left out of the fit because their centre is not a number or their size is not positive */
  dropped: number;
}

export function rowFrame(teeth: FrameTooth[]): RowFrame {
  // A box whose centre is NaN would make the whole frame's axis NaN and every tooth on it
  // refuse for the wrong reason. The axis is a search axis fitted on usable boxes only, and
  // the count of boxes it could not use is reported rather than swallowed.
  const usable = teeth.filter(
    (t) =>
      Number.isFinite(t.box.x + t.box.w / 2) &&
      Number.isFinite(t.box.y + t.box.h / 2) &&
      Number.isFinite(t.box.w) &&
      Number.isFinite(t.box.h) &&
      t.box.w > 0 &&
      t.box.h > 0,
  );
  const dropped = teeth.length - usable.length;
  if (usable.length < 2) return { cos: 1, sin: 0, thetaDeg: 0, used: usable.length, dropped };
  const xs = usable.map((t) => t.box.x + t.box.w / 2);
  const ys = usable.map((t) => t.box.y + t.box.h / 2);
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < usable.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const slope = sxx > 1e-6 ? Math.max(-0.47, Math.min(0.47, sxy / sxx)) : 0;
  const theta = Math.atan(slope);
  return { cos: Math.cos(theta), sin: Math.sin(theta), thetaDeg: (theta * 180) / Math.PI, used: usable.length, dropped };
}

// ----------------------------------------------------------------------------- patch

/** enamel score: bright and not chromatically red. Gingiva and lip go to zero, cavity is dark. */
function enamelScore(L: number, RG: number): number {
  const chroma = Math.min(1, Math.max(0, (RG - 6) / 34));
  return Math.min(1, Math.max(0, (L / 255) * (1 - chroma) / 0.92));
}

interface Patch {
  w: number;
  h: number;
  E: Float32Array;
  L: Float32Array;
  RG: Float32Array;
  valid: Uint8Array;
  ic: number;
  jc: number;
  bw: number;
  bh: number;
  toImage: (u: number, v: number) => Pt;
}

function sampleCh(a: Float32Array, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return NaN;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const a00 = a[y0 * w + x0];
  const a10 = a[y0 * w + x1];
  const a01 = a[y1 * w + x0];
  const a11 = a[y1 * w + x1];
  return a00 * (1 - fx) * (1 - fy) + a10 * fx * (1 - fy) + a01 * (1 - fx) * fy + a11 * fx * fy;
}

function patchOf(frame: Frame, tooth: FrameTooth, row: RowFrame): Patch {
  const { box } = tooth;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const pw = Math.max(8, Math.round(box.w * 2.0) + 2);
  const ph = Math.max(8, Math.round(box.h * 1.8) + 2);
  const ic = (pw - 1) / 2;
  const jc = (ph - 1) / 2;
  const E = new Float32Array(pw * ph);
  const L = new Float32Array(pw * ph);
  const RG = new Float32Array(pw * ph);
  const valid = new Uint8Array(pw * ph);
  for (let j = 0; j < ph; j++) {
    for (let i = 0; i < pw; i++) {
      const u = i - ic;
      const v = j - jc;
      const x = cx + u * row.cos - v * row.sin;
      const y = cy + u * row.sin + v * row.cos;
      const l = sampleCh(frame.luma, frame.w, frame.h, x, y);
      const rg = sampleCh(frame.rg, frame.w, frame.h, x, y);
      const k = j * pw + i;
      if (Number.isNaN(l) || Number.isNaN(rg)) continue;
      L[k] = l;
      RG[k] = rg;
      E[k] = enamelScore(l, rg);
      valid[k] = 1;
    }
  }
  return {
    w: pw,
    h: ph,
    E,
    L,
    RG,
    valid,
    ic,
    jc,
    bw: box.w,
    bh: box.h,
    toImage: (u, v) => ({ x: cx + u * row.cos - v * row.sin, y: cy + u * row.sin + v * row.cos }),
  };
}

const at = (p: Patch, i: number, j: number): number => {
  if (i < 0 || j < 0 || i >= p.w || j >= p.h) return 0;
  return p.E[j * p.w + i];
};
const rgAt = (p: Patch, i: number, j: number): number => {
  if (i < 0 || j < 0 || i >= p.w || j >= p.h) return 0;
  return p.RG[j * p.w + i];
};
const okAt = (p: Patch, i: number, j: number): boolean => i >= 0 && j >= 0 && i < p.w && j < p.h && p.valid[j * p.w + i] === 1;
const lAt = (p: Patch, i: number, j: number): number => {
  if (i < 0 || j < 0 || i >= p.w || j >= p.h) return 0;
  return p.L[j * p.w + i];
};

// ----------------------------------------------------------------------------- boundaries

export interface Thresholds {
  contactSnr: number;
  contactSupport: number;
  contactContrast: number;
  incisalSupport: number;
  incisalContrast: number;
  cervicalSupport: number;
  cervicalContrast: number;
  cornerPx: number;
  fillMin: number;
  fillMax: number;
  ratioMin: number;
  ratioMax: number;
  solidityMin: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  contactSnr: 4,
  contactSupport: 0.6,
  contactContrast: 0.08,
  incisalSupport: 0.7,
  incisalContrast: 0.1,
  cervicalSupport: 0.6,
  cervicalContrast: 0.08,
  cornerPx: 2,
  fillMin: 0.4,
  fillMax: 0.95,
  ratioMin: 0.45,
  ratioMax: 1.15,
  solidityMin: 0.9,
};

interface Found {
  ev: BoundaryEvidence;
  /** interproximal: u as a function of v */
  u?: (v: number) => number;
  /** incisal / cervical: v as a function of u */
  v?: (u: number) => number;
}

function emptyEvidence(name: BoundaryName, method: string, cause: string): BoundaryEvidence {
  return { name, status: "not_found", method, support: 0, residualPx: null, contrast: 0, points: [], cause };
}

/**
 * Mesial or distal boundary: the interproximal contact.
 * Evidence: a gradient ridge plus a luminance trough, enamel-bright on the tooth side.
 * A diastema or an outer end has no neighbour, so the same search must then find a
 * tooth-to-background step; if there is no step, the boundary is not found.
 */
function findInterproximal(p: Patch, side: 1 | -1, isOuter: boolean, th: Thresholds): Found {
  const method = isOuter ? "tooth-background step" : "interproximal gradient ridge";
  // Two bands: a wider one for "is there a ridge here at all" (needs signal), and a narrow
  // mid-crown one for "is it continuous" (needs a clean line, away from the embrasure and the
  // papilla, where a real contact is interrupted by shadow either way).
  const jTop = Math.round(p.jc - 0.25 * p.bh);
  const jBot = Math.round(p.jc + 0.25 * p.bh);
  const jFitTop = Math.round(p.jc - 0.13 * p.bh);
  const jFitBot = Math.round(p.jc + 0.13 * p.bh);
  const uFrom = 0.08 * p.bw;
  const uTo = 0.95 * p.bw;
  const iFrom = Math.round(p.ic + side * uFrom);
  const iTo = Math.round(p.ic + side * uTo);
  const iLo = Math.min(iFrom, iTo);
  const iHi = Math.max(iFrom, iTo);
  const cols: number[] = [];
  const S: number[] = [];
  for (let i = iLo; i <= iHi; i++) {
    let g = 0;
    let trough = 0;
    let n = 0;
    for (let j = jTop; j <= jBot; j++) {
      if (!okAt(p, i, j)) continue;
      g += Math.abs(at(p, i + 1, j) - at(p, i - 1, j)) / 2;
      const sides = (at(p, i - 5, j) + at(p, i + 5, j)) / 2;
      trough += Math.max(0, sides - at(p, i, j));
      n++;
    }
    if (n < 4) continue;
    cols.push(i);
    S.push(g / n + 0.6 * (trough / n));
  }
  if (p.bh < 8 || p.bw < 8) {
    return {
      ev: emptyEvidence(
        side > 0 ? "distal" : "mesial",
        method,
        `the visible crown is too small to search (box ${Math.round(p.bw)}x${Math.round(p.bh)} px, mostly hidden)`,
      ),
    };
  }
  if (S.length < 5) return { ev: emptyEvidence(side > 0 ? "distal" : "mesial", method, "too few pixels in the search window") };
  const peakIdx = S.indexOf(Math.max(...S));
  const noise = madOf(S);
  const snr = (S[peakIdx] - median(S)) / (noise + 1e-3);
  const peakCol = cols[peakIdx];

  // per-row peak near the column peak, then a straight fit through them
  const us: number[] = [];
  const vs: number[] = [];
  for (let j = jFitTop; j <= jFitBot; j++) {
    let bestJ = -1;
    let bestV = -1;
    for (let i = Math.max(iLo, peakCol - 4); i <= Math.min(iHi, peakCol + 4); i++) {
      if (!okAt(p, i, j)) continue;
      const v = Math.abs(at(p, i + 1, j) - at(p, i - 1, j)) / 2 + 0.6 * Math.max(0, (at(p, i - 5, j) + at(p, i + 5, j)) / 2 - at(p, i, j));
      if (v > bestV) {
        bestV = v;
        bestJ = i;
      }
    }
    if (bestJ >= 0 && bestV > 0) {
      us.push(bestJ - p.ic);
      vs.push(j - p.jc);
    }
  }
  const fit = robustFit(vs, us, 1, 1.8);
  const support = fit ? fit.support : 0;
  const slope = fit ? fit.coef[1] : 0;
  const residual = fit ? fit.mad : null;
  // A contact has enamel on both sides, so a step ACROSS it is near zero by construction.
  // The evidence is the trough: how much darker the boundary is than the crowns either side.
  // At an outer end there is no neighbour, and the step across is the evidence.
  let trough = 0;
  let step = 0;
  let cnt = 0;
  for (let j = jTop; j <= jBot; j++) {
    if (!okAt(p, peakCol, j)) continue;
    const sides = (at(p, peakCol - 5, j) + at(p, peakCol + 5, j)) / 2;
    trough += Math.max(0, sides - at(p, peakCol, j));
    step += Math.abs(at(p, peakCol - 6, j) - at(p, peakCol + 6, j));
    cnt++;
  }
  const troughDepth = cnt ? trough / cnt : 0;
  const stepAcross = cnt ? step / cnt : 0;
  const useStep = stepAcross >= 0.12 && stepAcross >= troughDepth;
  const contrast = useStep ? stepAcross : troughDepth;
  const usedMethod = useStep ? "tooth-background step" : "interproximal trough";
  const name: BoundaryName = side > 0 ? "distal" : "mesial";
  const cause =
    snr < th.contactSnr
      ? `no interproximal edge above threshold on the ${name} side (SNR ${snr.toFixed(1)})`
      : support < th.contactSupport
        ? `interproximal edge not continuous on the ${name} side (support ${(support * 100).toFixed(0)}%)`
        : Math.abs(slope) > 0.5
          ? `interproximal edge too oblique on the ${name} side (slope ${slope.toFixed(2)})`
          : `no boundary evidence on the ${name} side (trough ${troughDepth.toFixed(2)}, step ${stepAcross.toFixed(2)})`;
  const found =
    !!fit &&
    snr >= th.contactSnr &&
    support >= th.contactSupport &&
    Math.abs(slope) <= 0.5 &&
    (troughDepth >= th.contactContrast || stepAcross >= 0.12);
  const vFrom = vs.length ? Math.min(...vs) : -0.3 * p.bh;
  const vTo = vs.length ? Math.max(...vs) : 0.3 * p.bh;
  const points: Pt[] = [];
  if (found && fit) {
    for (let k = 0; k <= 10; k++) {
      const v = vFrom + ((vTo - vFrom) * k) / 10;
      points.push(p.toImage(fit.coef[0] + fit.coef[1] * v, v));
    }
  }
  return {
    ev: { name, status: found ? "found" : "not_found", method: found ? usedMethod : method, support, residualPx: residual, contrast, points, cause: found ? undefined : cause },
    u: fit ? (v) => fit.coef[0] + fit.coef[1] * v : undefined,
  };
}

/** Incisal edge: enamel ends and something darker or differently coloured begins. */
function findIncisal(p: Patch, uLeft: number, uRight: number, th: Thresholds): Found {
  const method = "incisal falling edge";
  const span = Math.abs(uRight - uLeft);
  const trim = Math.max(2, 0.04 * span);
  const iFrom = Math.round(p.ic + Math.min(uLeft, uRight) + trim);
  const iTo = Math.round(p.ic + Math.max(uLeft, uRight) - trim);
  const jFrom = Math.round(p.jc + 0.08 * p.bh);
  const jTo = Math.min(p.h - 7, Math.round(p.jc + 0.8 * p.bh));

  const sAt = (i: number, j: number): number =>
    Math.max(0, (at(p, i, j - 3) - at(p, i, j + 3)) / 6) + 0.4 * Math.max(0, at(p, i, j - 5) - at(p, i, j + 5));

  const scan = (i: number, centreV: number | null, window: number): number | null => {
    const jLo = centreV === null ? jFrom : Math.max(jFrom, Math.round(p.jc + centreV - window));
    const jHi = centreV === null ? jTo : Math.min(jTo, Math.round(p.jc + centreV + window));
    let bestJ = -1;
    let best = 0;
    for (let j = jLo; j <= jHi; j++) {
      if (!okAt(p, i, j)) continue;
      if (at(p, i, j - 5) < 0.35) continue;
      const sc = sAt(i, j);
      if (sc > best) {
        best = sc;
        bestJ = j;
      }
    }
    if (bestJ < 0 || best <= 0.005) return null;
    const a = sAt(i, bestJ - 1);
    const c = sAt(i, bestJ + 1);
    const denom = a - 2 * best + c;
    const off = Math.abs(denom) > 1e-6 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * denom))) : 0;
    return bestJ + off - p.jc;
  };

  const collect = (centreOf: ((u: number) => number) | null, window: number): { us: number[]; vs: number[] } => {
    const us: number[] = [];
    const vs: number[] = [];
    for (let i = iFrom; i <= iTo; i++) {
      const u = i - p.ic;
      const v = scan(i, centreOf ? centreOf(u) : null, window);
      if (v !== null) {
        us.push(u);
        vs.push(v);
      }
    }
    return { us, vs };
  };

  const first = collect(null, 0);
  if (first.us.length < 5) return { ev: emptyEvidence("incisal", method, "no incisal edge found in the lower third of the crown") };
  let fit = robustFit(first.us, first.vs, 2, 2.0);
  if (!fit) return { ev: emptyEvidence("incisal", method, "no incisal edge found in the lower third of the crown") };
  const second = collect((u) => evalPoly(fit!.coef, u), 2.5);
  if (second.us.length >= 5) {
    const f2 = robustFit(second.us, second.vs, 2, 2.0);
    if (f2 && f2.support >= fit.support) fit = f2;
  }
  const support = fit.support;
  let above = 0;
  let below = 0;
  for (let k = 0; k < second.us.length; k++) {
    const i = Math.round(p.ic + second.us[k]);
    const j = Math.round(p.jc + second.vs[k]);
    above += at(p, i, j - 5);
    below += at(p, i, j + 5);
  }
  const contrast = second.us.length ? (above - below) / second.us.length : 0;
  const found = support >= th.incisalSupport && contrast >= th.incisalContrast;
  const cause =
    support < th.incisalSupport
      ? `incisal edge not continuous (support ${(support * 100).toFixed(0)}%)`
      : `no contrast across the incisal edge (${contrast.toFixed(2)})`;
  const uLo = second.us.length ? Math.min(...second.us) : uLeft;
  const uHi = second.us.length ? Math.max(...second.us) : uRight;
  const points: Pt[] = [];
  if (found) {
    for (let k = 0; k <= 10; k++) {
      const u = uLo + ((uHi - uLo) * k) / 10;
      points.push(p.toImage(u, evalPoly(fit.coef, u)));
    }
  }
  return {
    ev: { name: "incisal", status: found ? "found" : "not_found", method, support, residualPx: fit.mad, contrast, points, cause: found ? undefined : cause },
    v: found ? (u) => evalPoly(fit!.coef, u) : undefined,
  };
}

/** Cervical margin: enamel ends and gingiva begins, and gingiva is chromatically red. */
function findCervical(p: Patch, uLeft: number, uRight: number, th: Thresholds): Found {
  const method = "gingival margin chroma step";
  const span = Math.abs(uRight - uLeft);
  const trim = Math.max(2, 0.04 * span);
  const iFrom = Math.round(p.ic + Math.min(uLeft, uRight) + trim);
  const iTo = Math.round(p.ic + Math.max(uLeft, uRight) - trim);
  const jFrom = Math.max(6, Math.round(p.jc - 0.75 * p.bh));
  const jTo = Math.round(p.jc + 0.08 * p.bh);

  const enamelL: number[] = [];
  for (let i = iFrom; i <= iTo; i++) for (let j = Math.round(p.jc - 0.3 * p.bh); j <= Math.round(p.jc + 0.3 * p.bh); j++) if (okAt(p, i, j) && at(p, i, j) > 0.6) enamelL.push(lAt(p, i, j));
  const enamelLevel = enamelL.length ? median(enamelL) : 200;
  // Gingiva is red AND about as bright as enamel; lip is red and much darker. Both are "red tissue",
  // so brightness is the discriminator that stops a lip edge being read as the gingival margin.
  const gingivaLike = (i: number, j: number): boolean => okAt(p, i, j) && rgAt(p, i, j) > 18 && lAt(p, i, j) > 0.62 * enamelLevel;
  let redAbove = 0;
  let bandPixels = 0;
  for (let i = iFrom; i <= iTo; i++) {
    for (let j = jFrom; j <= jTo; j++) {
      if (!okAt(p, i, j)) continue;
      bandPixels++;
      if (gingivaLike(i, j)) redAbove++;
    }
  }
  // a share, not a count: a handful of bright lip pixels near the edge must not open the search
  if (bandPixels === 0 || redAbove / bandPixels < 0.25) {
    return { ev: emptyEvidence("cervical", method, "gingival margin is not in the frame (the tissue above this crown is lip, not gingiva)") };
  }

  const sAt = (i: number, j: number): number =>
    Math.max(0, (at(p, i, j + 3) - at(p, i, j - 3)) / 6) + 0.4 * Math.max(0, at(p, i, j + 5) - at(p, i, j - 5));

  const scan = (i: number, centreV: number | null, window: number): number | null => {
    const jLo = centreV === null ? jFrom : Math.max(jFrom, Math.round(p.jc + centreV - window));
    const jHi = centreV === null ? jTo : Math.min(jTo, Math.round(p.jc + centreV + window));
    let bestJ = -1;
    let best = 0;
    for (let j = jLo; j <= jHi; j++) {
      if (!okAt(p, i, j)) continue;
      if (!gingivaLike(i, j - 4)) continue;
      const sc = sAt(i, j);
      if (sc > best) {
        best = sc;
        bestJ = j;
      }
    }
    if (bestJ < 0 || best <= 0.004) return null;
    const a = sAt(i, bestJ - 1);
    const c = sAt(i, bestJ + 1);
    const denom = a - 2 * best + c;
    const off = Math.abs(denom) > 1e-6 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * denom))) : 0;
    return bestJ + off - p.jc;
  };

  const collect = (centreOf: ((u: number) => number) | null, window: number): { us: number[]; vs: number[] } => {
    const us: number[] = [];
    const vs: number[] = [];
    for (let i = iFrom; i <= iTo; i++) {
      const u = i - p.ic;
      const v = scan(i, centreOf ? centreOf(u) : null, window);
      if (v !== null) {
        us.push(u);
        vs.push(v);
      }
    }
    return { us, vs };
  };

  const first = collect(null, 0);
  if (first.us.length < 5) return { ev: emptyEvidence("cervical", method, "gingival margin indistinct (no chroma step found)") };
  let fit = robustFit(first.us, first.vs, 2, 2.2);
  if (!fit) return { ev: emptyEvidence("cervical", method, "gingival margin indistinct (no chroma step found)") };
  const second = collect((u) => evalPoly(fit!.coef, u), 2.5);
  if (second.us.length >= 5) {
    const f2 = robustFit(second.us, second.vs, 2, 2.2);
    if (f2 && f2.support >= fit.support) fit = f2;
  }
  const support = fit.support;
  let contrast = 0;
  for (let k = 0; k < second.us.length; k++) {
    const i = Math.round(p.ic + second.us[k]);
    const j = Math.round(p.jc + second.vs[k]);
    contrast += Math.max(0, at(p, i, j + 5) - at(p, i, j - 5));
  }
  contrast = second.us.length ? contrast / second.us.length : 0;
  const concaveUp = fit.coef[2] >= -2e-3;
  const found = support >= th.cervicalSupport && contrast >= th.cervicalContrast && concaveUp;
  const cause =
    support < th.cervicalSupport
      ? `gingival margin indistinct (support ${(support * 100).toFixed(0)}%)`
      : contrast < th.cervicalContrast
        ? `gingival margin indistinct (contrast ${contrast.toFixed(2)})`
        : "gingival margin shape implausible (not concave toward the papillae)";
  const uLo = second.us.length ? Math.min(...second.us) : uLeft;
  const uHi = second.us.length ? Math.max(...second.us) : uRight;
  const points: Pt[] = [];
  if (found) {
    for (let k = 0; k <= 10; k++) {
      const u = uLo + ((uHi - uLo) * k) / 10;
      points.push(p.toImage(u, evalPoly(fit.coef, u)));
    }
  }
  return {
    ev: { name: "cervical", status: found ? "found" : "not_found", method, support, residualPx: fit.mad, contrast, points, cause: found ? undefined : cause },
    v: found ? (u) => evalPoly(fit!.coef, u) : undefined,
  };
}

// ----------------------------------------------------------------------------- geometry

function shoelace(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

function convexHull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Proper crossing only: a shared endpoint or a collinear touch is not a fold in the contour. */
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const s = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = s(a, b, c);
  const d2 = s(a, b, d);
  const d3 = s(c, d, a);
  const d4 = s(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function isSimple(poly: Pt[]): boolean {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return false;
    }
  }
  return true;
}

// ----------------------------------------------------------------------------- per tooth

export function contourTooth(frame: Frame, tooth: FrameTooth, row: RowFrame, th: Thresholds = DEFAULT_THRESHOLDS): ContourClaim {
  const p = patchOf(frame, tooth, row);
  const quadrantOne = Math.floor(tooth.fdi / 10) === 1;
  const mesialSide: 1 | -1 = quadrantOne ? 1 : -1;
  const distalSide: 1 | -1 = quadrantOne ? -1 : 1;

  // The outer end is the distal side of the last tooth in the row. The mesial side always
  // faces the midline, so it always has a neighbour (or a diastema).
  const isEnd = (t: FrameTooth): boolean => t.fdi === frame.teeth[0].fdi || t.fdi === frame.teeth[frame.teeth.length - 1].fdi;
  const mesial = findInterproximal(p, mesialSide, false, th);
  const distal = findInterproximal(p, distalSide, isEnd(tooth), th);

  // columns for the horizontal searches: between the two vertical boundaries when they exist
  const uMes = mesial.u ? mesial.u(0) : mesialSide * 0.42 * p.bw;
  const uDis = distal.u ? distal.u(0) : distalSide * 0.42 * p.bw;
  const incisal = findIncisal(p, uMes, uDis, th);
  const cervical = findCervical(p, uMes, uDis, th);

  const boundaries = {
    mesial: mesial.ev,
    distal: distal.ev,
    incisal: incisal.ev,
    cervical: cervical.ev,
  } as Record<BoundaryName, BoundaryEvidence>;

  const allFound = BOUNDARY_NAMES.every((n) => boundaries[n].status === "found");

  const gates: Gate[] = BOUNDARY_NAMES.map((n) => ({
    name: `${n} boundary found`,
    pass: boundaries[n].status === "found",
    detail: boundaries[n].status === "found" ? `support ${(boundaries[n].support * 100).toFixed(0)}%, contrast ${boundaries[n].contrast.toFixed(2)}` : (boundaries[n].cause ?? "not found"),
  }));

  if (!allFound) {
    const first = BOUNDARY_NAMES.find((n) => boundaries[n].status !== "found")!;
    return {
      fdi: tooth.fdi,
      status: "detected_not_contoured",
      boundaries,
      polygon: null,
      widthPx: null,
      widthSigmaPx: null,
      heightPx: null,
      heightSigmaPx: null,
      gates,
      refusal: CLAUSE5_SENTENCE,
      cause: boundaries[first].cause ?? `${first} boundary not found`,
    };
  }

  const uM = mesial.u!;
  const uD = distal.u!;
  const vI = incisal.v!;
  const vC = cervical.v!;

  // ---- corners: each is the intersection of two independently fitted curves, so the contour is
  // closed by geometry rather than by a drawn guess. A fixed point converges in a few steps
  // because both curves are shallow.
  const intersect = (uOf: (v: number) => number, vOf: (u: number) => number, startV: number): { u: number; v: number } => {
    let v = startV;
    let u = uOf(v);
    for (let k = 0; k < 12; k++) {
      const v2 = vOf(u);
      const u2 = uOf(v2);
      if (Math.abs(v2 - v) < 1e-3 && Math.abs(u2 - u) < 1e-3) {
        v = v2;
        u = u2;
        break;
      }
      v = v2;
      u = u2;
    }
    return { u, v };
  };
  const tl = intersect(uM, vC, -0.25 * p.bh);
  const tr = intersect(uD, vC, -0.25 * p.bh);
  const bl = intersect(uM, vI, 0.25 * p.bh);
  const br = intersect(uD, vI, 0.25 * p.bh);

  // A corner far outside the crown's own window means one of the fits is wrong. That is a veto.
  const lim = 0.3;
  const over = (q: { u: number; v: number }): number =>
    Math.max(0, Math.abs(q.u) - (0.5 + lim) * p.bw, Math.abs(q.v) - (0.5 + lim) * p.bh);
  const worstOver = Math.max(over(tl), over(tr), over(bl), over(br));
  gates.push({
    name: "corners inside the crown window",
    pass: worstOver <= 0,
    detail: worstOver > 0 ? `${worstOver.toFixed(1)} px beyond the box plus 30%` : "all four inside",
  });
  const ordered = (mesialSide === 1 ? tl.u > tr.u : tl.u < tr.u) && tl.v < bl.v && tr.v < br.v;
  gates.push({ name: "corners in order", pass: ordered, detail: ordered ? "mesial, distal, cervical, incisal in place" : "corners swapped" });

  const imagePoly: Pt[] = [];
  for (let k = 0; k <= 12; k++) {
    const u = tl.u + ((tr.u - tl.u) * k) / 12;
    imagePoly.push(p.toImage(u, vC(u)));
  }
  for (let k = 1; k <= 12; k++) {
    const v = tr.v + ((br.v - tr.v) * k) / 12;
    imagePoly.push(p.toImage(uD(v), v));
  }
  for (let k = 1; k <= 12; k++) {
    const u = br.u + ((bl.u - br.u) * k) / 12;
    imagePoly.push(p.toImage(u, vI(u)));
  }
  // stop one step short of tl: that point is poly[0] already, and a duplicated vertex makes the
  // closing segment zero-length, which reads as a self-intersection
  for (let k = 1; k < 12; k++) {
    const v = bl.v + ((tl.v - bl.v) * k) / 12;
    imagePoly.push(p.toImage(uM(v), v));
  }

  const area = shoelace(imagePoly);
  const fill = area / Math.max(1e-6, tooth.box.w * tooth.box.h);
  const simple = isSimple(imagePoly);
  gates.push({ name: "simple polygon", pass: simple, detail: simple ? "no self-intersection" : "self-intersecting" });
  gates.push({
    name: "fill fraction",
    pass: fill >= th.fillMin && fill <= th.fillMax,
    detail: `${fill.toFixed(2)} of the box (band ${th.fillMin}-${th.fillMax})`,
  });

  // ---- width and height, measured on the curves, never on the box
  // Width: the widest mesiodistal chord, between the two side fits.
  let widthPx = 0;
  // within the band the two side fits are actually supported, so slope noise cannot inflate it
  const vLo = -0.13 * p.bh;
  const vHi = 0.13 * p.bh;
  for (let k = 0; k <= 20; k++) {
    const v = vLo + ((vHi - vLo) * k) / 20;
    widthPx = Math.max(widthPx, Math.abs(uD(v) - uM(v)));
  }
  // Height: clinical crown height on the tooth's own axis (mid-facial, zenith to incisal edge),
  // which is where it is conventionally measured and where both curves are best supported.
  const uAxis = (uM(0) + uD(0)) / 2;
  const heightPx = Math.abs(vI(uAxis) - vC(uAxis));
  const sigma = (b: BoundaryEvidence): number => 1.4826 * (b.residualPx ?? 1) + 0.35;
  const widthSigmaPx = Math.sqrt(sigma(boundaries.mesial) ** 2 + sigma(boundaries.distal) ** 2);
  const heightSigmaPx = Math.sqrt(sigma(boundaries.incisal) ** 2 + sigma(boundaries.cervical) ** 2);

  const ratio = widthPx / Math.max(1e-6, heightPx);
  gates.push({
    name: "width/height plausible",
    pass: ratio >= th.ratioMin && ratio <= th.ratioMax,
    detail: `${ratio.toFixed(2)} (band ${th.ratioMin}-${th.ratioMax})`,
  });
  const hull = shoelace(convexHull(imagePoly));
  const solidity = area / Math.max(1e-6, hull);
  gates.push({
    name: "solidity",
    pass: solidity >= th.solidityMin,
    detail: `${solidity.toFixed(2)} (>= ${th.solidityMin})`,
  });

  const failed = gates.find((g) => !g.pass);
  const status: ContourStatus = failed ? "contour_rejected" : "contoured";
  const claim: ContourClaim = {
    fdi: tooth.fdi,
    status,
    boundaries,
    corners: { tl, tr, bl, br },
    polygon: imagePoly,
    widthPx,
    widthSigmaPx,
    heightPx,
    heightSigmaPx,
    gates,
  };
  if (failed) {
    claim.refusal = CLAUSE5_SENTENCE;
    claim.cause = `contour rejected: ${failed.name} (${failed.detail})`;
    claim.widthPx = null;
    claim.widthSigmaPx = null;
    claim.heightPx = null;
    claim.heightSigmaPx = null;
    // the polygon is kept so the overlay can show what was rejected and where; it carries no
    // measurement and the status says contour_rejected.
  }
  return claim;
}

export interface FrameContour {
  row: RowFrame;
  claims: ContourClaim[];
  /** disagreement between a tooth's distal curve and its neighbour's mesial curve, px at v = 0 */
  contactGaps: Array<{ a: number; b: number; gapPx: number }>;
}

export function contourFrame(frame: Frame, th: Thresholds = DEFAULT_THRESHOLDS): FrameContour {
  const row = rowFrame(frame.teeth);
  const claims = frame.teeth.map((t) => contourTooth(frame, t, row, th));
  const contactGaps: FrameContour["contactGaps"] = [];
  // Which boundary of each tooth faces the neighbour: the +u side of a tooth is its mesial in
  // quadrant 1 and its distal in quadrant 2. Two adjacent teeth share that one curve.
  const facing = (t: FrameTooth, plusU: boolean): BoundaryName => {
    const quadrantOne = Math.floor(t.fdi / 10) === 1;
    const mesial = quadrantOne === plusU;
    return mesial ? "mesial" : "distal";
  };
  for (let i = 0; i + 1 < frame.teeth.length; i++) {
    const a = claims[i];
    const b = claims[i + 1];
    const pa = a.boundaries[facing(frame.teeth[i], true)];
    const pb = b.boundaries[facing(frame.teeth[i + 1], false)];
    if (pa.status !== "found" || pb.status !== "found") continue;
    // compare the two curves at the same height: mid-crown, where the contact actually is
    const mid = Math.floor(pa.points.length / 2);
    const qa = pa.points[mid];
    const qb = pb.points[mid];
    contactGaps.push({ a: frame.teeth[i].fdi, b: frame.teeth[i + 1].fdi, gapPx: Math.hypot(qa.x - qb.x, qa.y - qb.y) });
  }
  return { row, claims, contactGaps };
}

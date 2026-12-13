/**
 * dsdPhoto.ts — reads a frontal intraoral photograph and returns the landmarks the rest of the
 * system consumes: for each upper anterior tooth, its two contacts (M, D), its gingival zenith (Z)
 * and its incisal edge (I). No model weights, no network: colour, edges and geometry.
 *
 * WHAT IT DOES NOT DO
 *  It never guesses a landmark it cannot see. Every landmark carries `sigmaPx` (how far it moves under
 *  plausible changes to the method) and `evidence`. The incisal edge returns `null` when the photograph
 *  does not establish it, which is exactly the case the rest of the pipeline (dsd3D completeHidden,
 *  dsdSummary capture requests) is built to resolve. A refusal here is a result, not a failure.
 *
 * HOW
 *  1. sRGB -> CIE Lab. Overlay pixels (annotations from earlier drawings) are masked out and filled.
 *  2. Teeth vs gingiva/lip: Otsu threshold on a* (red-green axis), gated by lightness. Cleaned morphologically.
 *  3. Contacts: thin dark vertical lines between teeth (L and a* dip against a wide local mean). The six-tooth
 *     partition is chosen by exhaustive search over candidate lines, scoring line evidence and plausible
 *     width ratios together, so one strong false line cannot pull the whole partition.
 *  4. Zenith: the top boundary of each tooth's mask, taken at several thresholds. The spread across thresholds
 *     IS the zenith's uncertainty (measured, not assumed).
 *  5. Incisal edge: the strongest horizontal lightness/chroma step in the lower part of each tooth, accepted only
 *     if it stands clear of the background gradient and is consistent across columns.
 */
import type { ToothId, ToothObs, Observation, FaceObs, Scale } from "./dsdRules";
import type { Pt } from "./dsdEyes";
import type { Frame } from "./dsd3D";
import { TOOTH_ORDER } from "./dsd3D";

export interface Rgba { w: number; h: number; data: ArrayLike<number>; channels?: 3 | 4 }

export interface Landmark { x: number; y: number; sigmaPx: number; evidence: string }
export interface PhotoTooth {
  id: ToothId;
  M: Landmark; D: Landmark; Z: Landmark;
  /** null = the photograph does not establish the incisal edge. */
  I: Landmark | null;
  /** Every horizontal step that could be an incisal edge, strongest first. The edge is only claimed when one clearly dominates. */
  edgeCandidates: { y: number; strength: number; share: number }[];
  /** Why the edge was or was not claimed. */
  edgeNotes: string[];
  widthPx: number;
  /** Lowest tooth-coloured pixel in this tooth's columns (often a LOWER tooth or the lip line, not the upper edge). */
  lowestToothY: number;
}
export interface PhotoReading {
  teeth: Partial<Record<ToothId, PhotoTooth>>;
  midlineX: number | null;
  noisePx: number;
  threshold: { a: number; spread: number };
  warnings: string[];
  diag: { cuts: number[]; cutScores: number[]; partitionScore: number; band: [number, number] };
}
export interface PhotoOpts {
  /** 1 = pixel is annotation/overlay and must be ignored. */
  invalid?: Uint8Array;
  teethOrder?: ToothId[];
  minL?: number;
}

// ───────────── colour ─────────────

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

export function toLab(img: Rgba) {
  const n = img.w * img.h, ch = img.channels ?? 4;
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = lin(img.data[i * ch]), g = lin(img.data[i * ch + 1]), b = lin(img.data[i * ch + 2]);
    const X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
    const Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    const Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
    const fx = f(X), fy = f(Y), fz = f(Z);
    L[i] = 116 * fy - 16; A[i] = 500 * (fx - fy); B[i] = 200 * (fy - fz);
  }
  return { L, A, B };
}

// ───────────── image primitives ─────────────

function boxBlur(src: Float32Array, w: number, h: number, rx: number, ry: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, c = 0;
    const row = y * w;
    for (let x = 0; x <= Math.min(rx, w - 1); x++) { s += src[row + x]; c++; }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / c;
      const add = x + rx + 1, rem = x - rx;
      if (add < w) { s += src[row + add]; c++; }
      if (rem >= 0) { s -= src[row + rem]; c--; }
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let y = 0; y <= Math.min(ry, h - 1); y++) { s += tmp[y * w + x]; c++; }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / c;
      const add = y + ry + 1, rem = y - ry;
      if (add < h) { s += tmp[add * w + x]; c++; }
      if (rem >= 0) { s -= tmp[rem * w + x]; c--; }
    }
  }
  return out;
}

/** Fill masked pixels from their valid neighbours (normalised convolution). */
function fillInvalid(v: Float32Array, invalid: Uint8Array | undefined, w: number, h: number): Float32Array {
  if (!invalid) return v;
  const out = Float32Array.from(v);
  const wt = new Float32Array(w * h), val = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { wt[i] = invalid[i] ? 0 : 1; val[i] = invalid[i] ? 0 : v[i]; }
  for (const r of [6, 16, 40]) {
    const bw = boxBlur(wt, w, h, r, r), bv = boxBlur(val, w, h, r, r);
    for (let i = 0; i < w * h; i++) if (invalid[i] && bw[i] > 0.04 && out[i] === v[i]) out[i] = bv[i] / bw[i];
  }
  return out;
}

function otsu(values: Float32Array | number[], lo: number, hi: number, bins = 128): number {
  const hist = new Float64Array(bins);
  let n = 0;
  for (const v of values) { const k = Math.min(bins - 1, Math.max(0, Math.floor(((v - lo) / (hi - lo)) * bins))); hist[k]++; n++; }
  let sum = 0; for (let i = 0; i < bins; i++) sum += i * hist[i];
  let wB = 0, sB = 0, best = 0, thr = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += i * hist[i];
    const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = i; }
  }
  return lo + ((thr + 0.5) / bins) * (hi - lo);
}

const pctl = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };
const median = (a: number[]) => pctl(a, 0.5);

function cleanMask(m: Uint8Array, w: number, h: number): Uint8Array {
  const toF = (u: Uint8Array) => Float32Array.from(u as any);
  let cur = m;
  const dil = (u: Uint8Array, r: number) => { const b = boxBlur(toF(u), w, h, r, r); return Uint8Array.from(b as any, v => (v > 1e-4 ? 1 : 0)); };
  const ero = (u: Uint8Array, r: number) => { const b = boxBlur(toF(u), w, h, r, r); return Uint8Array.from(b as any, v => (v > 0.9999 ? 1 : 0)); };
  cur = ero(cur, 2); cur = dil(cur, 2);          // open: remove specks
  cur = dil(cur, 4); cur = ero(cur, 4);          // close: heal highlights and hairline gaps in the mask
  // drop small components
  const lab = new Int32Array(w * h), areas: number[] = [0];
  let id = 0;
  for (let i = 0; i < w * h; i++) {
    if (!cur[i] || lab[i]) continue;
    id++; let area = 0; const st = [i]; lab[i] = id;
    while (st.length) {
      const p = st.pop()!; area++;
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && cur[q] && !lab[q]) { lab[q] = id; st.push(q); }
    }
    areas.push(area);
  }
  const keep = new Set<number>();
  areas.forEach((a, k) => { if (k && a >= 0.004 * w * h) keep.add(k); });
  return Uint8Array.from(lab as any, (k: number) => (keep.has(k) ? 1 : 0));
}

// ───────────── reading ─────────────

export function readPhoto(img: Rgba, o: PhotoOpts = {}): PhotoReading {
  const { w, h } = img;
  const order = o.teethOrder ?? TOOTH_ORDER;
  const warnings: string[] = [];
  const lab = toLab(img);
  const L0 = fillInvalid(lab.L, o.invalid, w, h), A0 = fillInvalid(lab.A, o.invalid, w, h), B0 = fillInvalid(lab.B, o.invalid, w, h);
  const L = boxBlur(L0, w, h, 1, 1), A = boxBlur(A0, w, h, 1, 1), B = boxBlur(B0, w, h, 1, 1);

  // 1. tooth mask from a* (gingiva and lips are redder than enamel)
  const minL = o.minL ?? 30;
  const sample: number[] = [];
  for (let i = 0; i < w * h; i += 3) if (L[i] > minL) sample.push(A[i]);
  const aLo = pctl(sample, 0.01), aHi = pctl(sample, 0.99);
  const tA = otsu(sample, aLo, aHi);
  const maskAt = (t: number) => cleanMask(Uint8Array.from(L as any, (l: number, i: number) => (l > minL && A[i] < t ? 1 : 0)), w, h);
  const spread = 0.12 * (aHi - aLo);
  const mask = maskAt(tA);

  // 2. vertical extent of the teeth band
  const rowCov = new Float32Array(h);
  for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) c += mask[y * w + x]; rowCov[y] = c / w; }
  const maxCov = Math.max(...rowCov);
  const rows = [...Array(h).keys()].filter(y => rowCov[y] > 0.45 * maxCov);
  if (!rows.length) return { teeth: {}, midlineX: null, noisePx: NaN, threshold: { a: tA, spread }, warnings: ["no tooth-coloured region found"], diag: { cuts: [], cutScores: [], partitionScore: 0, band: [0, 0] } };
  const y0 = rows[0], y1 = rows[rows.length - 1];
  const bandTop = Math.round(y0 + 0.2 * (y1 - y0)), bandBot = Math.round(y0 + 0.65 * (y1 - y0));

  // 3. contact lines: thin vertical dips in lightness (and rises in redness) against the local horizontal mean
  const Lg = boxBlur(L0, w, h, 1, 1), Lm = boxBlur(L0, w, h, 16, 1);
  const Ag = boxBlur(A0, w, h, 1, 1), Am = boxBlur(A0, w, h, 16, 1);
  const V = new Float32Array(w), Vy = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let y = bandTop; y <= bandBot; y++) {
      const i = y * w + x;
      if (o.invalid?.[i]) continue;
      s += Math.max(0, Lm[i] - Lg[i]) + 1.5 * Math.max(0, Ag[i] - Am[i]); c++;
    }
    V[x] = c ? s / c : 0;
  }
  const Vs = boxBlur(V, w, 1, 2, 0);
  const xs = [...Array(w).keys()].filter(x => rows.some(() => true));
  const xLo = Math.min(...xs.filter(x => { let c = 0; for (let y = bandTop; y <= bandBot; y++) c += mask[y * w + x]; return c > 0.3 * (bandBot - bandTop); }));
  const xHi = Math.max(...xs.filter(x => { let c = 0; for (let y = bandTop; y <= bandBot; y++) c += mask[y * w + x]; return c > 0.3 * (bandBot - bandTop); }));
  // local maxima with non-maximum suppression
  const peaks: { x: number; s: number }[] = [];
  for (let x = 6; x < w - 6; x++) {
    if (x < xLo - 20 || x > xHi + 20) continue;
    if (Vs[x] >= Vs[x - 1] && Vs[x] > Vs[x + 1]) {
      let isMax = true;
      for (let k = -25; k <= 25; k++) if (x + k >= 0 && x + k < w && Vs[x + k] > Vs[x]) { isMax = false; break; }
      if (isMax) peaks.push({ x, s: Vs[x] });
    }
  }
  peaks.sort((a, b) => b.s - a.s);
  const cand = peaks.slice(0, 16);
  const sMax = cand[0]?.s ?? 1;
  const K = order.length;
  const expect = [0.6, 0.74, 1, 1, 0.74, 0.6].slice(0, K);
  const edgeStrength = 0.35;
  const pool = [...cand.map(c => ({ x: c.x, s: c.s / sMax })),
                { x: xLo, s: edgeStrength }, { x: xHi, s: edgeStrength }].sort((a, b) => a.x - b.x);
  // exhaustive search for K+1 boundaries
  let best = { score: -Infinity, idx: [] as number[] };
  const choose = (start: number, left: number, acc: number[]) => {
    if (left === 0) {
      const xsb = acc.map(i => pool[i].x);
      // only the interior contacts are evidence of teeth; the two outer boundaries just have to exist
      // evidence saturates at 0.5 so one very strong line (often a premolar or shadow) cannot outvote the width prior
      const ev = acc.slice(1, -1).reduce((s, i) => s + Math.min(pool[i].s, 0.5), 0) + 0.6;
      const ws = xsb.slice(1).map((x, i) => x - xsb[i]);
      if (ws.some(v => v < 25)) return;
      const sc = ws.reduce((s, v) => s + v, 0) / expect.reduce((s, v) => s + v, 0);
      const pen = ws.reduce((s, v, i) => s + Math.log(v / (sc * expect[i])) ** 2, 0);
      const score = ev - 1.5 * pen;
      if (score > best.score) best = { score, idx: [...acc] };
      return;
    }
    for (let i = start; i <= pool.length - left; i++) { acc.push(i); choose(i + 1, left - 1, acc); acc.pop(); }
  };
  if (pool.length >= K + 1) choose(0, K + 1, []); else warnings.push(`only ${pool.length} candidate boundaries for ${K} teeth`);
  if (!best.idx.length) return { teeth: {}, midlineX: null, noisePx: NaN, threshold: { a: tA, spread }, warnings: [...warnings, "could not partition the teeth"], diag: { cuts: [], cutScores: [], partitionScore: 0, band: [bandTop, bandBot] } };

  // sub-pixel boundary positions (parabola on the line score)
  const cutX = best.idx.map(i => {
    const x = pool[i].x; if (x <= 1 || x >= w - 2) return x;
    const a = Vs[x - 1], b = Vs[x], c = Vs[x + 1], d = a - 2 * b + c;
    return Math.abs(d) < 1e-9 ? x : x + 0.5 * (a - c) / d;
  });
  const cutS = best.idx.map(i => pool[i].s);
  // vertical position of each contact: centroid of the line's darkness along the boundary
  const cutY = cutX.map(cx => {
    let s = 0, sy = 0;
    for (let y = bandTop; y <= bandBot; y++) for (let x = Math.round(cx) - 3; x <= Math.round(cx) + 3; x++) {
      if (x < 0 || x >= w) continue;
      const i = y * w + x, dv = Math.max(0, Lm[i] - Lg[i]) + 1.5 * Math.max(0, Ag[i] - Am[i]);
      s += dv; sy += dv * y;
    }
    return s ? sy / s : (bandTop + bandBot) / 2;
  });

  // 4. per tooth landmarks
  const thresholds = [-2, -1, 0, 1, 2].map(k => tA + k * 0.35 * spread);
  const masks = thresholds.map(t => maskAt(t));
  const topProfile = (m: Uint8Array, xl: number, xr: number): number[] => {
    const out: number[] = [];
    for (let x = Math.ceil(xl); x <= Math.floor(xr); x++) {
      let run = 0, top = NaN;
      for (let y = 0; y < h; y++) { if (m[y * w + x]) { run++; if (run >= 8) { top = y - 7; break; } } else run = 0; }
      out.push(top);
    }
    return out;
  };
  const noiseList: number[] = [];
  const Ls = boxBlur(L0, w, h, 2, 2), Bs = boxBlur(B0, w, h, 2, 2);
  const teeth: PhotoReading["teeth"] = {};
  for (let k = 0; k < K; k++) {
    const id = order[k], xl = cutX[k], xr = cutX[k + 1];
    const mid0 = xl + 0.15 * (xr - xl), mid1 = xr - 0.15 * (xr - xl);

    // zenith across thresholds
    const zs = masks.map(m => {
      const tp = topProfile(m, mid0, mid1).filter(Number.isFinite);
      if (tp.length < 10) return null;
      const sm = tp.map((_, i) => median(tp.slice(Math.max(0, i - 4), i + 5)));
      const lowest = pctl(sm, 0.06);
      const idx = sm.map((v, i) => (v <= lowest ? i : -1)).filter(i => i >= 0);
      return { y: lowest, x: Math.ceil(mid0) + median(idx) };
    });
    const zok = zs.filter((z): z is { x: number; y: number } => !!z);
    if (zok.length < 3) { warnings.push(`${id}: gingival zenith not found`); continue; }
    const zy = median(zok.map(z => z.y)), zx = median(zok.map(z => z.x));
    const zSigma = Math.max(0.8, (Math.max(...zok.map(z => z.y)) - Math.min(...zok.map(z => z.y))) / 2);

    // incisal edge: horizontal steps below the zenith, aggregated over the middle half of the tooth's columns
    const gx0 = Math.round(xl + 0.25 * (xr - xl)), gx1 = Math.round(xr - 0.25 * (xr - xl));
    const lowestTooth = (() => { let m = zy; for (let x = gx0; x <= gx1; x++) for (let y = h - 1; y > m; y--) if (mask[y * w + x]) { m = Math.max(m, y); break; } return m; })();
    const Lh = lowestTooth - zy;
    const sTop = Math.round(zy + 0.35 * Lh), sBot = Math.round(lowestTooth - 0.1 * Lh);   // skip the lip/lower-tooth boundary at the bottom
    const step = (x: number, y: number) => { const i = y * w + x; return Math.abs(Ls[i + 2 * w] - Ls[i - 2 * w]) + 0.5 * Math.abs(Bs[i + 2 * w] - Bs[i - 2 * w]); };
    const prof: number[] = [];
    for (let y = sTop; y <= sBot; y++) { const es: number[] = []; for (let x = gx0; x <= gx1; x++) es.push(step(x, Math.min(h - 3, Math.max(2, y)))); prof.push(median(es)); }
    const bg = Math.max(median(prof), 1e-6);
    const ps = prof.map((_, i) => median(prof.slice(Math.max(0, i - 1), i + 2)));
    const cands: { y: number; strength: number; share: number }[] = [];
    for (let i = 2; i < ps.length - 2; i++) {
      if (ps[i] < ps[i - 1] || ps[i] <= ps[i + 1] || ps[i] < 2.5 * bg) continue;
      let isMax = true;
      for (let k = -12; k <= 12; k++) if (ps[i + k] !== undefined && ps[i + k] > ps[i]) { isMax = false; break; }
      if (!isMax) continue;
      const y = sTop + i;
      let agree = 0;
      for (let x = gx0; x <= gx1; x++) { let m = 0; for (let yy = y - 4; yy <= y + 4; yy++) m = Math.max(m, step(x, Math.min(h - 3, Math.max(2, yy)))); if (m >= 0.5 * ps[i]) agree++; }
      cands.push({ y, strength: ps[i] / bg, share: agree / Math.max(1, gx1 - gx0 + 1) });
    }
    cands.sort((u, v) => v.strength - u.strength);
    const notes: string[] = [];
    let I: Landmark | null = null;
    const top = cands[0], second = cands[1];
    if (!top) notes.push("no horizontal step stands out from the background: edge not established");
    else if (top.strength < 3 || top.share < 0.5) notes.push(`best step (y=${top.y}) is weak: ${top.strength.toFixed(1)}x background, ${(top.share * 100).toFixed(0)}% of columns agree`);
    else if (second && top.strength < 1.5 * second.strength) notes.push(`ambiguous: steps at y=${top.y} and y=${second.y} are comparable (${top.strength.toFixed(1)}x vs ${second.strength.toFixed(1)}x); cannot tell which is the free edge`);
    else {
      I = { x: (gx0 + gx1) / 2, y: top.y, sigmaPx: Math.max(1, 3 / Math.sqrt(top.strength)), evidence: `dominant horizontal step, ${top.strength.toFixed(1)}x background, ${(top.share * 100).toFixed(0)}% of columns agree` };
      if (lowestTooth - top.y > 0.25 * Lh) notes.push(`tooth-coloured pixels continue ${Math.round(lowestTooth - top.y)} px below this step: it may be an upper/lower tooth interface rather than a free edge`);
    }

    const cs = (j: number) => Math.max(0.6, 2.2 * (1 - cutS[j]) + 0.6);     // contact sigma: weaker line = less certain
    const lmL: Landmark = { x: cutX[k], y: cutY[k], sigmaPx: cs(k), evidence: `contact line strength ${(cutS[k] * 100).toFixed(0)}% of the strongest` };
    const lmR: Landmark = { x: cutX[k + 1], y: cutY[k + 1], sigmaPx: cs(k + 1), evidence: `contact line strength ${(cutS[k + 1] * 100).toFixed(0)}% of the strongest` };
    const leftSide = k < K / 2;                       // image-left teeth: mesial is the right-hand contact
    teeth[id] = {
      id, M: leftSide ? lmR : lmL, D: leftSide ? lmL : lmR,
      Z: { x: zx, y: zy, sigmaPx: zSigma, evidence: `top of tooth mask over ${zok.length} thresholds, spread ±${zSigma.toFixed(1)} px` },
      I, edgeCandidates: cands.slice(0, 3), edgeNotes: notes, widthPx: xr - xl, lowestToothY: lowestTooth,
    };
    noiseList.push(zSigma, lmL.sigmaPx, lmR.sigmaPx, ...(I ? [I.sigmaPx] : []));
  }
  const mid = K % 2 === 0 ? cutX[K / 2] : null;
  const weak = cutS.filter(s => s < 0.4).length;
  if (weak) warnings.push(`${weak} contact boundaries are weak (<40% of the strongest line); widths there are less certain`);
  return {
    teeth, midlineX: mid, noisePx: noiseList.length ? median(noiseList) : NaN,
    threshold: { a: tA, spread }, warnings,
    diag: { cuts: cutX, cutScores: cutS, partitionScore: best.score, band: [bandTop, bandBot] },
  };
}

// ───────────── bridges ─────────────

/** For dsd3D: one tracked-style frame (M, D, I, Z per tooth). Edge = null when not established. */
export function frameFromPhoto(r: PhotoReading, layout: ToothId[] = TOOTH_ORDER): Frame {
  const out: Frame = [];
  for (const id of layout) {
    const t = r.teeth[id];
    out.push(t ? { x: t.M.x, y: t.M.y } : null, t ? { x: t.D.x, y: t.D.y } : null,
             t?.I ? { x: t.I.x, y: t.I.y } : null, t ? { x: t.Z.x, y: t.Z.y } : null);
  }
  return out;
}

/** For the rule engine, single photograph. incisalY is NaN where the photograph does not establish the edge. */
export function observationFromPhoto(r: PhotoReading, face: FaceObs, scale: Scale): Observation {
  const teeth: Observation["teeth"] = {};
  for (const [id, t] of Object.entries(r.teeth) as [ToothId, PhotoTooth][]) {
    teeth[id] = {
      id, visible: true,
      widthPx: Math.abs(t.D.x - t.M.x),
      lengthPx: t.I ? t.I.y - t.Z.y : NaN,
      incisalY: t.I ? t.I.y : NaN,
      zenithY: t.Z.y,
      centerX: (t.M.x + t.D.x) / 2,
    } satisfies ToothObs;
  }
  return { teeth, face, scale, landmarkNoisePx: Math.max(1, r.noisePx) };
}

/** Annotation overlays from earlier drawings must not be read as anatomy: mark cyan/orange pixels and given rectangles. */
export function overlayMask(img: Rgba, rects: [number, number, number, number][] = []): Uint8Array {
  const ch = img.channels ?? 4, m = new Uint8Array(img.w * img.h);
  for (let i = 0; i < img.w * img.h; i++) {
    const r = img.data[i * ch], g = img.data[i * ch + 1], b = img.data[i * ch + 2];
    if ((r < 90 && g > 180 && b > 200) || (r > 215 && g > 120 && g < 200 && b < 90)) m[i] = 1;
  }
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && x < img.w && y >= 0 && y < img.h) m[y * img.w + x] = 1;
  return m;
}

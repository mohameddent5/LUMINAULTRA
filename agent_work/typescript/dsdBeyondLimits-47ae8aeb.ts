/**
 * dsdBeyondLimits.ts — attacks the four known limits of the first version.
 *
 *  1. Tilted teeth inflate mask width        -> principal-axis (oriented) measurement.
 *  2. Scale was only an assumed 8.5 mm       -> iris-diameter scale + implied central width cross-check.
 *  3. Foreshortening forced a hard refusal   -> corrected width as an INTERVAL; refuse only when unbounded.
 *  4. Fixed yaw gates and point estimates    -> Monte Carlo over landmark/scale/yaw error; a change is
 *                                               acted on only if its 90% interval says it is real.
 *
 * What this cannot do, and does not pretend to: recover true millimetres from one 2D photo with no
 * reference object. The iris gives a population-grade scale (about ±6%), better than a guessed tooth width,
 * still not a measurement. It is labelled INFERRED and tiered accordingly.
 */
import type { Observation, Scale, ToothId, ToothObs, DsdProposal, Gates } from "./dsdRules";
import { proposeDsd } from "./dsdRules";
import type { ToothMask, Pt } from "./dsdEyes";

// ───────────── 1. oriented tooth geometry ─────────────

export interface OrientedTooth extends ToothObs { tiltDeg: number; areaPx: number }

const pct = (a: number[], p: number) => {
  const s = [...a].sort((u, v) => u - v);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
};

/**
 * Width is measured perpendicular to the tooth's own long axis, so a tilted or rotated tooth
 * is not credited with extra width. Incisal edge and zenith are the two ends of that axis.
 */
export function teethFromMaskOriented(mask: ToothMask, minAreaPx = 400): Partial<Record<ToothId, OrientedTooth>> {
  const pts: Record<number, Pt[]> = {};
  for (let y = 0; y < mask.height; y++)
    for (let x = 0; x < mask.width; x++) {
      const k = mask.data[y * mask.width + x];
      if (k) (pts[k] ??= []).push({ x, y });
    }
  const out: Partial<Record<ToothId, OrientedTooth>> = {};
  for (const [k, id] of Object.entries(mask.labels)) {
    const P = pts[Number(k)];
    if (!id || !P || P.length < minAreaPx) continue;
    const n = P.length;
    const mx = P.reduce((s, p) => s + p.x, 0) / n;
    const my = P.reduce((s, p) => s + p.y, 0) / n;
    let sxx = 0, sxy = 0, syy = 0;
    for (const p of P) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);      // major axis angle from +x
    let ux = Math.cos(theta), uy = Math.sin(theta);
    if (uy < 0) { ux = -ux; uy = -uy; }                       // axis points down the image (toward the edge)
    const vx = -uy, vy = ux;                                  // perpendicular
    const us: number[] = [], vs: number[] = [];
    for (const p of P) { us.push((p.x - mx) * ux + (p.y - my) * uy); vs.push((p.x - mx) * vx + (p.y - my) * vy); }
    const u98 = pct(us, 0.99), u02 = pct(us, 0.01);
    const endMeanY = (lo: number, hi: number) => {
      let s = 0, c = 0;
      for (let i = 0; i < n; i++) if (us[i] >= lo && us[i] <= hi) { s += P[i].y; c++; }
      return c ? s / c : my;
    };
    const incisalY = endMeanY(pct(us, 0.93), u98);
    const zenithY = endMeanY(u02, pct(us, 0.07));
    out[id] = {
      id, visible: true,
      widthPx: pct(vs, 0.99) - pct(vs, 0.01),
      lengthPx: u98 - u02,
      incisalY, zenithY, centerX: mx,
      tiltDeg: (Math.atan2(ux, uy) * 180) / Math.PI,
      areaPx: n,
    };
  }
  return out;
}

// ───────────── 2. scale from the iris ─────────────

export interface ScaleU extends Scale { relSigma: number }

export const IRIS = {
  meanMm: 11.7,
  sdMm: 0.5,
  source: "Population mean horizontal visible iris diameter ~11.7 mm [VERIFY]",
} as const;

/** MediaPipe iris ring: right iris 469-472, left 474-477; opposite horizontal pairs are (469,471) and (474,476). [VERIFY order] */
export function irisDiameterPx(lm: ArrayLike<Pt>): number {
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  return (d(lm[469], lm[471]) + d(lm[474], lm[476])) / 2;
}

export function scaleFromIris(diameterPx: number): ScaleU {
  const relSigma = Math.hypot(IRIS.sdMm / IRIS.meanMm, 0.03); // population spread + 3% edge-finding error
  return {
    mmPerPx: IRIS.meanMm / diameterPx,
    provenance: "INFERRED",
    anchorNote: `scale from iris diameter (${IRIS.source}), ±${(relSigma * 100).toFixed(0)}%`,
    relSigma,
  };
}

export function scaleFromAssumedCentralU(widthPx: number, widthMm = 8.5): ScaleU {
  return {
    mmPerPx: widthMm / widthPx,
    provenance: "ASSUMED",
    anchorNote: `central width ASSUMED ${widthMm} mm; sets units only`,
    relSigma: 0.10,
  };
}

/** What the iris scale says the central width really is. Replaces a guessed 8.5 with a bounded estimate. */
export function impliedCentralWidthMm(centralWidthPx: number, s: ScaleU) {
  const mid = centralWidthPx * s.mmPerPx;
  return { mid, lo: mid * (1 - 1.645 * s.relSigma), hi: mid * (1 + 1.645 * s.relSigma) };
}

// ───────────── 3. foreshortening as an interval ─────────────

export interface WidthInterval { lo: number; mid: number; hi: number; recoverable: boolean; relSpan: number }

/**
 * Upper anterior arch modelled as a half-ellipse (half-width a, depth b = ratio*a).
 * A tooth at lateral offset x faces the camera at angle theta = atan((b/a) * tan(asin(x/a))).
 * True width ≈ apparent width / cos(theta). The arch depth ratio and head yaw are uncertain, so
 * the answer is an interval over both. If the interval is too wide, the tooth is not recoverable.
 */
export function trueWidthInterval(
  widthPx: number, centerX: number, midlineX: number, archHalfWidthPx: number, yawDeg: number,
  depthRatio: [number, number] = [0.4, 0.7], yawSigmaDeg = 3, maxRelSpan = 0.15
): WidthInterval {
  const x = Math.min(0.98, Math.abs(centerX - midlineX) / archHalfWidthPx);
  const phi = Math.asin(x);
  let lo = Infinity, hi = -Infinity;
  for (const r of [depthRatio[0], (depthRatio[0] + depthRatio[1]) / 2, depthRatio[1]]) {
    const th0 = (Math.atan(r * Math.tan(phi)) * 180) / Math.PI;
    const yawAbs = Math.abs(yawDeg);
    // yaw sign is unknown from |yaw|; it either adds to or subtracts from the arch angle
    for (const th of [Math.max(0, th0 - yawAbs - yawSigmaDeg), th0 + yawAbs + yawSigmaDeg]) {
      if (th >= 70) { lo = Math.min(lo, Infinity); hi = Math.max(hi, Infinity); continue; }
      const w = widthPx / Math.cos((th * Math.PI) / 180);
      lo = Math.min(lo, w); hi = Math.max(hi, w);
    }
  }
  const mid = Number.isFinite(hi) ? (lo + hi) / 2 : NaN;
  const relSpan = Number.isFinite(hi) ? (hi - lo) / mid : Infinity;
  return { lo, mid, hi, recoverable: Number.isFinite(hi) && relSpan <= maxRelSpan, relSpan };
}

export function archHalfWidthPx(teeth: Observation["teeth"], midlineX: number): number {
  let m = 0;
  for (const t of Object.values(teeth)) if (t?.visible) m = Math.max(m, Math.abs(t.centerX - midlineX) + t.widthPx / 2);
  return m;
}

/** Corrected widths for every tooth whose interval is tight enough; others keep their apparent width and are flagged. */
export function correctWidths(obs: Observation) {
  const mid = obs.face.facialMidlineX;
  const a = archHalfWidthPx(obs.teeth, mid);
  const intervals: Partial<Record<ToothId, WidthInterval>> = {};
  const teeth: Observation["teeth"] = {};
  for (const [id, t] of Object.entries(obs.teeth) as [ToothId, ToothObs][]) {
    if (!t?.visible) { teeth[id] = t; continue; }
    const iv = trueWidthInterval(t.widthPx, t.centerX, mid, a, obs.face.headYawDeg);
    intervals[id] = iv;
    teeth[id] = iv.recoverable ? { ...t, widthPx: iv.mid } : t;
  }
  return { obs: { ...obs, teeth }, intervals };
}

// ───────────── 4. Monte Carlo: act only on changes that survive the noise ─────────────

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export type Verdict = "ACT" | "NO_CHANGE_SUPPORTED" | "UNCERTAIN" | "NOT_PROPOSED";

export interface ToothUncertainty {
  tooth: ToothId;
  verdict: Verdict;
  proposedShare: number;
  deltaMm?: { median: number; p05: number; p95: number };
  note: string;
}

export const WIDE_GATES: Gates = { maxYawCentralsDeg: 20, maxYawLateralsDeg: 12 };

export function proposeWithUncertainty(
  obs: Observation, scaleRelSigma = 0.1, n = 300, seed = 1, minChangeMm = 0.3, gates: Gates = WIDE_GATES
) {
  const r = rng(seed);
  const ids = Object.keys(obs.teeth) as ToothId[];
  const draws: Record<string, number[]> = {};
  const proposed: Record<string, number> = {};
  const noise = obs.landmarkNoisePx;
  let sample: DsdProposal | undefined;

  for (let i = 0; i < n; i++) {
    const k = 1 + gauss(r) * scaleRelSigma;
    const teeth: Observation["teeth"] = {};
    for (const id of ids) {
      const t = obs.teeth[id]!;
      teeth[id] = {
        ...t,
        incisalY: t.incisalY + gauss(r) * noise,
        zenithY: t.zenithY + gauss(r) * noise,
        widthPx: t.widthPx + gauss(r) * noise * 1.4,
        centerX: t.centerX + gauss(r) * noise,
      };
    }
    const sim = proposeDsd(
      { ...obs, teeth, scale: { ...obs.scale, mmPerPx: obs.scale.mmPerPx * k },
        face: { ...obs.face, headYawDeg: obs.face.headYawDeg + gauss(r) * 2 } },
      gates
    );
    sample ??= sim;
    for (const t of sim.teeth) {
      if (t.status === "PROPOSED" && t.deltaLengthMm) {
        (draws[t.tooth] ??= []).push(t.deltaLengthMm.value);
        proposed[t.tooth] = (proposed[t.tooth] ?? 0) + 1;
      }
    }
  }

  const results: ToothUncertainty[] = ids.map(id => {
    const d = draws[id] ?? [];
    const share = (proposed[id] ?? 0) / n;
    if (share < 0.9)
      return { tooth: id, verdict: "NOT_PROPOSED", proposedShare: share, note: `proposable in only ${(share * 100).toFixed(0)}% of simulations` };
    const med = pct(d, 0.5), lo = pct(d, 0.05), hi = pct(d, 0.95);
    const verdict: Verdict =
      lo > minChangeMm || hi < -minChangeMm ? "ACT"
      : lo > -minChangeMm && hi < minChangeMm ? "NO_CHANGE_SUPPORTED"
      : "UNCERTAIN";
    const note =
      verdict === "ACT" ? "change survives landmark, scale and yaw error"
      : verdict === "NO_CHANGE_SUPPORTED" ? "any change is smaller than the noise; leave as is"
      : "sign of the change is not established; do not draw";
    return { tooth: id, verdict, proposedShare: share, deltaMm: { median: med, p05: lo, p95: hi }, note };
  });
  return { results, sample: sample! };
}

// ───────────── orchestrator ─────────────

export function analyze(obs: Observation, opts: { irisDiameterPx?: number; n?: number; seed?: number } = {}) {
  const anchor = obs.teeth.t11 ?? obs.teeth.t21;
  const scale: ScaleU = opts.irisDiameterPx
    ? scaleFromIris(opts.irisDiameterPx)
    : scaleFromAssumedCentralU(anchor!.widthPx);

  const withScale: Observation = { ...obs, scale };
  const corrected = correctWidths(withScale);
  const mc = proposeWithUncertainty(corrected.obs, scale.relSigma, opts.n ?? 300, opts.seed ?? 1);

  const central = anchor ? impliedCentralWidthMm(anchor.widthPx, scale) : undefined;
  const flags: string[] = [];
  if (central && opts.irisDiameterPx && (central.mid < 7 || central.mid > 10))
    flags.push(`iris scale implies a ${central.mid.toFixed(1)} mm central; outside the usual 7-10 mm, so check the scale before trusting any mm value`);
  for (const [id, iv] of Object.entries(corrected.intervals))
    if (iv && !iv.recoverable) flags.push(`${id}: true width not recoverable from this view (interval ±${(iv.relSpan * 50).toFixed(0)}%)`);

  return { scale, central, intervals: corrected.intervals, uncertainty: mc.results, proposal: mc.sample, flags };
}

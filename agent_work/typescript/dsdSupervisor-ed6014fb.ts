/**
 * dsdSupervisor.ts — his supervisor.js, in this tree, with its consensus written down for what it is.
 *
 * WHAT IT DOES: runs a detector on lighting variants (gamma and saturation), keeps only the points a quorum
 * of variants agrees on within a tolerance of the tooth's own size, learns which variants agree best for this
 * camera, and drops teeth that fail anatomy bounds, that are wider than their central, or that make the two
 * centrals differ by more than 10%.
 *
 * WHAT IT CANNOT DO, beside every number it produces: consensus is not truth. Three lighting variants of the
 * same bad threshold agree on the same wrong region. The value here is that it DROPS what the variants
 * disagree about, which is a good filter, not a validation. Agreement across variants of one method is not
 * agreement across methods. Our two independent edges (our L-step and the photo reader) remain the only real
 * cross-check this tree has, and a supervised point is still one method's answer.
 *
 * Every warning now carries words for the person: "centrals unequal, hidden" was the one refusal in the live
 * path that gave no instruction.
 */

import type { Detect, DetectResult, ToothPoints } from "./dsdLive";

export type SupervisedResult =
  | { ok: true; teeth: Record<string, ToothPoints>; warnings: string[]; guidance: string[] }
  | { ok: false; reason: string; teeth: Record<string, ToothPoints>; warnings: string[]; guidance: string[] };

export interface SupervisorOpts { tolerance?: number; runs?: number }

/** His declared numbers, as a table so nothing loosens them by accident. */
export const SUPERVISION = {
  tolerance: { value: 0.08, note: "a variant agrees when every point is within 8% of the tooth's length" },
  runs: { value: 3, note: "variants used per call; every 10th call tries all of them" },
  variants: [[1, 1], [0.75, 1], [1.3, 1], [1, 0.8], [1, 1.25]] as [number, number][],
  anatomy: { lo: 0.55, hi: 1.15, note: "W/L outside this is not a front tooth" },
  centrals: { maxRelativeGap: 0.1, note: "his 10%; the gap is head yaw, an off-axis mouth or a mask fault, not the lens" },
  lateralVsCentral: { note: "a lateral at least as wide as its central is a mask running onto the neighbour" },
} as const;

/**
 * What the person is told for each supervision refusal. Same voice as the capture gates: an instruction, not
 * a report that something was not found.
 */
export const SUPERVISION_WORDS = {
  disagree: "Hold still and keep the light even: the reading is not settling",
  shape: "Smile with your teeth slightly apart and keep the camera square to your face",
  centrals: "Face the camera straight on with both front teeth in view",
  lateral: "Lift your upper lip clear of the side teeth and smile wide",
  none: "Move closer and smile wide with your teeth slightly apart",
} as const;

export function createSupervisor(detect: Detect, opts: SupervisorOpts = {}) {
  const tolerance = opts.tolerance ?? SUPERVISION.tolerance.value;
  const runs = opts.runs ?? SUPERVISION.runs.value;
  const variants = SUPERVISION.variants.map(([gamma, sat]) => ({ gamma, sat, score: 1 }));
  let calls = 0;

  const apply = (im: { data: Uint8ClampedArray; width: number; height: number }, v: { gamma: number; sat: number }) => {
    if (v.gamma === 1 && v.sat === 1) return im;
    const lut = Float32Array.from({ length: 256 }, (_, i) => 255 * (i / 255) ** v.gamma);
    const d = new Uint8ClampedArray(im.data.length);
    for (let i = 0; i < d.length; i += 4) {
      const r = lut[im.data[i]], g = lut[im.data[i + 1]], b = lut[im.data[i + 2]];
      const y = 0.3 * r + 0.59 * g + 0.11 * b;
      d[i] = y + v.sat * (r - y); d[i + 1] = y + v.sat * (g - y); d[i + 2] = y + v.sat * (b - y); d[i + 3] = 255;
    }
    return { data: d, width: im.width, height: im.height };
  };
  const median = (v: number[]): number => {
    const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  return function supervised(im: { data: Uint8ClampedArray; width: number; height: number }): SupervisedResult {
    const order = [...variants].sort((a, b) => b.score - a.score);
    const used = calls++ % 10 === 0 ? variants : order.slice(0, runs);
    const results: { v: { gamma: number; sat: number; score: number }; r: DetectResult }[] =
      used.map(v => ({ v, r: detect(apply(im, v)) }));
    const quorum = Math.floor(used.length / 2) + 1;
    const teeth: Record<string, ToothPoints> = {};
    const warnings: string[] = [];
    for (const fdi of ["11", "12", "13", "21", "22", "23"]) {
      const found: { v: { gamma: number; sat: number; score: number }; r: DetectResult; p: ToothPoints }[] = [];
      for (const x of results) {
        const pts = x.r.ok ? x.r.teeth?.[fdi] : undefined;
        if (pts) found.push({ v: x.v, r: x.r, p: pts });
      }
      if (found.length < quorum) continue;
      const consensus = [0, 1, 2, 3].map(i => ({
        x: median(found.map(f => f.p[i].x)),
        y: median(found.map(f => f.p[i].y)),
      })) as ToothPoints;
      const [margin, edge, mesial, distal] = consensus;
      const size = Math.abs(edge.y - margin.y);
      const off = (p: ToothPoints) => Math.max(...[0, 1, 2, 3].map(i => Math.hypot(p[i].x - consensus[i].x, p[i].y - consensus[i].y)));
      const agree = found.filter(f => off(f.p) <= tolerance * size);
      found.forEach(f => { f.v.score = 0.9 * f.v.score + 0.1 * (agree.includes(f) ? 1 : 0); });
      if (agree.length < quorum) { warnings.push(`${fdi}: variants disagree, hidden`); continue; }
      const ratio = Math.abs(distal.x - mesial.x) / (edge.y - margin.y);
      if (!(ratio > SUPERVISION.anatomy.lo && ratio < SUPERVISION.anatomy.hi)) {
        warnings.push(`${fdi}: implausible shape, hidden`);
        continue;
      }
      teeth[fdi] = consensus;
    }
    const width = (k: string): number | undefined => (teeth[k] ? Math.abs(teeth[k][3].x - teeth[k][2].x) : undefined);
    const drop = (keys: string[], why: string) => { keys.forEach(k => delete teeth[k]); warnings.push(why); };
    const w11 = width("11"), w21 = width("21");
    if (w11 && w21 && Math.abs(w11 - w21) > SUPERVISION.centrals.maxRelativeGap * w11)
      drop(["11", "21"], "centrals unequal, hidden");
    for (const [c, l] of [["11", "12"], ["21", "22"]]) {
      const wc = width(c), wl = width(l);
      if (wc && wl && wl >= wc) drop([l], `${l}: wider than central, hidden`);
    }
    const guidance = supervisionGuidance(warnings);
    return Object.keys(teeth).length
      ? { ok: true, teeth, warnings, guidance }
      : { ok: false, reason: "no tooth passed supervision", teeth, warnings, guidance: guidance.length ? guidance : [SUPERVISION_WORDS.none] };
  };
}

/** The words for a set of supervision warnings: one instruction per distinct fault, in a stable order. */
export function supervisionGuidance(warnings: string[]): string[] {
  const out: string[] = [];
  const add = (w: string) => { if (!out.includes(w)) out.push(w); };
  for (const w of warnings) {
    if (/variants disagree/.test(w)) add(SUPERVISION_WORDS.disagree);
    else if (/implausible shape/.test(w)) add(SUPERVISION_WORDS.shape);
    else if (/centrals unequal/.test(w)) add(SUPERVISION_WORDS.centrals);
    else if (/wider than central/.test(w)) add(SUPERVISION_WORDS.lateral);
    else if (/no tooth passed/.test(w)) add(SUPERVISION_WORDS.none);
  }
  return out;
}

/**
 * dsdWidths.ts — lateral and canine WIDTH proposals, made possible by dsd3D.
 *
 * Before 3D, widths of the side teeth were foreshortened and the engine refused them. Now each tooth
 * has a recovered width (true 3D, or projected-frontal, per the profile's basis).
 *
 * How the verdict is made
 *  - The test is a RATIO: tooth width / mean central width. A ratio cancels the scale, so the
 *    "central ASSUMED 8.5 mm" guess does not touch the verdict. It only touches the millimetres.
 *  - The target is a BAND from the profile, never a single fitted number. Nothing is nudged to a point.
 *  - Monte Carlo over the measurement noise gives a 90% interval for the ratio. A tooth is acted on only if
 *    that whole interval lies outside the band by more than the minimum change.
 *  - The proposed change is "to the nearest edge of the band", the smallest move that makes it acceptable.
 *  - If the profile declares no band, nothing is proposed. The engine does not invent one.
 *
 * It never says HOW to make the change (additive vs reductive technique). Reduction is limited by enamel and
 * is a clinical judgement; the output says only which direction the width would have to move.
 */
import type { Scale, ToothId } from "./dsdRules";
import type { ToothGeom } from "./dsd3D";
import { makeSyntheticArch, fuseViews, toothGeometry } from "./dsd3D";
import type { Profile } from "./dsdProfiles";
import { PROFILES } from "./dsdProfiles";

export type WidthVerdict =
  | "WITHIN_BAND"
  | "ADD_WIDTH"
  | "REDUCE_WIDTH"
  | "UNCERTAIN"
  | "NO_CHANGE_SUPPORTED"
  | "NO_BAND_DECLARED"
  | "NOT_RECOVERABLE";

export interface WidthResult {
  tooth: ToothId;
  verdict: WidthVerdict;
  ratio?: { median: number; p05: number; p95: number };
  band?: { lo: number; hi: number };
  /** Millimetres to the nearest band edge. Depends on the scale source, so it carries its provenance. */
  changeMm?: { median: number; p05: number; p95: number; provenance: Scale["provenance"] };
  note: string;
}

const SIDE_TEETH: ToothId[] = ["t12", "t22", "t13", "t23"];
const isLateral = (id: ToothId) => id === "t12" || id === "t22";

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
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };

export interface WidthOptions {
  profile: Profile;
  scale: Scale;                 // mm per unit; geometry units are pixels at the mean view scale
  noiseSigmaPx: number;         // from the fusion's own residual
  nFrames: number;              // frames behind the fused geometry; averaging shrinks the width error
  minChangeMm?: number;         // changes smaller than this are not worth proposing
  draws?: number;
  seed?: number;
}

export function proposeWidths(geom: ToothGeom[], o: WidthOptions): WidthResult[] {
  const minChange = o.minChangeMm ?? 0.3, draws = o.draws ?? 400, r = rng(o.seed ?? 3);
  const basis = (g: ToothGeom) => (o.profile.basis === "ANATOMICAL" ? g.trueWidth : g.frontalWidth);
  const byId = new Map(geom.map(g => [g.id, g]));
  const c1 = byId.get("t11"), c2 = byId.get("t21");

  if (!c1 || !c2)
    return SIDE_TEETH.map(t => ({ tooth: t, verdict: "NOT_RECOVERABLE" as const, note: "a central incisor's width could not be recovered, so there is no reference width" }));

  // width of one 3D distance from two landmarks: sqrt(2) * landmark noise, averaged over frames, with a 1.5x safety factor
  const sigmaW = (o.noiseSigmaPx * Math.SQRT2 * 1.5) / Math.sqrt(Math.max(1, o.nFrames));

  return SIDE_TEETH.map<WidthResult>(id => {
    const g = byId.get(id);
    if (!g) return { tooth: id, verdict: "NOT_RECOVERABLE", note: "this tooth's landmarks were not recoverable from the clip" };
    const band = isLateral(id) ? o.profile.lateralToCentral : o.profile.canineToCentral;
    if (!band) return { tooth: id, verdict: "NO_BAND_DECLARED", note: `profile ${o.profile.id} declares no ${isLateral(id) ? "lateral" : "canine"} width band; none is invented` };

    const w = basis(g), wc = (basis(c1) + basis(c2)) / 2;
    const ratios: number[] = [], changes: number[] = [];
    for (let i = 0; i < draws; i++) {
      const wi = w + gauss(r) * sigmaW;
      const wci = (basis(c1) + gauss(r) * sigmaW + basis(c2) + gauss(r) * sigmaW) / 2;
      ratios.push(wi / wci);
      const edge = wi / wci < band.lo ? band.lo : wi / wci > band.hi ? band.hi : wi / wci;
      changes.push((edge * wci - wi) * o.scale.mmPerPx);      // + = wider, - = narrower, to the nearest band edge
    }
    const rr = { median: pct(ratios, 0.5), p05: pct(ratios, 0.05), p95: pct(ratios, 0.95) };
    const ch = { median: pct(changes, 0.5), p05: pct(changes, 0.05), p95: pct(changes, 0.95), provenance: o.scale.provenance };
    const base = { tooth: id, ratio: rr, band: { ...band } };

    if (rr.p05 >= band.lo && rr.p95 <= band.hi) return { ...base, verdict: "WITHIN_BAND", note: "ratio sits inside the declared band with the whole interval" };
    if (rr.p95 < band.lo) {
      if (ch.p95 < minChange) return { ...base, verdict: "NO_CHANGE_SUPPORTED", changeMm: ch, note: "below the band, but the required change is smaller than the minimum worth proposing" };
      return { ...base, verdict: "ADD_WIDTH", changeMm: ch, note: "whole interval is below the band; smallest change to the band edge shown" };
    }
    if (rr.p05 > band.hi) {
      if (-ch.p05 < minChange) return { ...base, verdict: "NO_CHANGE_SUPPORTED", changeMm: ch, note: "above the band, but the required change is smaller than the minimum worth proposing" };
      return { ...base, verdict: "REDUCE_WIDTH", changeMm: ch, note: "whole interval is above the band; direction only, technique and enamel limits are a clinical judgement" };
    }
    return { ...base, verdict: "UNCERTAIN", note: "the interval overlaps a band edge; the sign of any change is not established" };
  });
}

// ───────────── self-test: synthetic arches with known side-tooth widths ─────────────

export function selfTestWidths(): void {
  const views = (A: ReturnType<typeof makeSyntheticArch>) =>
    [[-14, -4], [-9, 3], [-4, -2], [0, 4], [4, -3], [9, 2], [14, -4], [0, 0]].map(([y, p]) => A.project(y, p, null));
  const scale = { mmPerPx: 1 / 20, provenance: "ASSUMED" as const, anchorNote: "central width ASSUMED 8.5 mm" };

  const run = (label: string, over: Record<string, number>) => {
    const A = makeSyntheticArch(21, 20, 0.8, over);
    const fu = fuseViews(views(A));
    const res = proposeWidths(toothGeometry(fu), { profile: PROFILES["illustrative-textbook-widths"], scale, noiseSigmaPx: fu.noiseSigmaPx, nFrames: fu.usedFrames.length });
    console.log(`WIDTHS ${label}`);
    res.forEach(r => console.log(`  ${r.tooth} ${r.verdict}${r.ratio ? ` ratio ${r.ratio.median.toFixed(2)} [${r.ratio.p05.toFixed(2)},${r.ratio.p95.toFixed(2)}]` : ""}${r.changeMm && r.verdict !== "WITHIN_BAND" ? `  change ${r.changeMm.median.toFixed(2)} mm (${r.changeMm.provenance})` : ""}`));
  };
  run("typical widths (expect WITHIN_BAND)", {});
  run("narrow laterals 5.0 mm, wide canines 8.6 mm (expect ADD / REDUCE)", { t22: 5.0, t23: 8.6 });
  const none = proposeWidths([], { profile: PROFILES["declared-080"], scale, noiseSigmaPx: 1, nFrames: 4 });
  console.log(`  no central recovered -> ${none[0].verdict}`);
  const A = makeSyntheticArch(21, 20, 0.8); const fu = fuseViews(views(A));
  const nb = proposeWidths(toothGeometry(fu), { profile: PROFILES["declared-080"], scale, noiseSigmaPx: fu.noiseSigmaPx, nFrames: fu.usedFrames.length });
  console.log(`  profile without bands -> ${nb[0].verdict}`);
}

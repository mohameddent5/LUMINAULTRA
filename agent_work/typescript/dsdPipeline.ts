// dsdPipeline.ts  -- runs with NOTHING from you. Output is tiered by what inputs exist.
//  Tier 0 (no calibration, no own target): only same-photo findings. No absolute claim, no pixel moves.
//  Tier 1 (+ calibration v):               true ratios shown, still not actionable on a textbook band.
//  Tier 2 (+ calibration + your target):   moves may be proposed.
import { centralLengthRatio, levelFromTwoEdges, decideProportion, DEFAULT_BOUNDS } from "./dsdRobust";
import { diagnoseSpread, pairCheck, breakeven, trueRatio, trueRatioRange, ToothRec } from "./dsdConsistency";

export interface Tooth { id: string; widthPx: number; lenPx: number; lenSdPx: number; edgeY: number; edgeSdPx: number;
                         diag: Record<string, number>; }
// A tooth is quarantined ONLY when one of these independent checks names it. A ratio that merely looks
// odd, or a left/right pair that disagrees, is reported as a finding and never discards a measurement.
export interface Gates { minMarginCoverage: number; maxProbeSpreadPx: number; maxMarginDisagree: number; }
export const DEFAULT_GATES: Gates = { minMarginCoverage: 0.6, maxProbeSpreadPx: 6, maxMarginDisagree: 0.10 };
export interface FrameIn { teeth: Tooth[]; v?: number; vSd?: number;        // v from one calipered tooth or two rulers, WITH its sd
                           band: [number, number]; bandIsFromYourCases: boolean; gates?: Gates; pxSdPx?: number; }
export function gateFailures(t: Tooth, g: Gates): string[] {
  const f: string[] = [];
  if (t.diag.marginCoverage !== undefined && t.diag.marginCoverage < g.minMarginCoverage) f.push(`margin coverage ${(t.diag.marginCoverage * 100).toFixed(0)}% < ${(g.minMarginCoverage * 100).toFixed(0)}%`);
  if (t.diag.probeSpread !== undefined && t.diag.probeSpread > g.maxProbeSpreadPx) f.push(`edge probes spread ${t.diag.probeSpread}px > ${g.maxProbeSpreadPx}px`);
  if (t.diag.marginDisagree !== undefined && t.diag.marginDisagree > g.maxMarginDisagree) f.push(`crown length differs ${(t.diag.marginDisagree * 100).toFixed(0)}% between mid-column and highest margin point > ${(g.maxMarginDisagree * 100).toFixed(0)}%`);
  return f;
}

// Two rulers in frame (e.g. a marked periodontal probe held along the tooth, another across the edges)
export const vFromTwoRulers = (vertPx: number, vertMm: number, horizPx: number, horizMm: number) =>
  (vertPx / vertMm) / (horizPx / horizMm);

export function analyzeFrame(f: FrameIn) {
  const notes: string[] = [], by = Object.fromEntries(f.teeth.map(t => [t.id, t]));
  const ratios = Object.fromEntries(f.teeth.map(t => [t.id, t.widthPx / t.lenPx]));
  const pairs = pairCheck(ratios);
  // quarantine only on independent evidence (a failed gate). Everything else is reported, not discarded.
  const g = f.gates ?? DEFAULT_GATES, why: Record<string, string[]> = {};
  f.teeth.forEach(t => { const x = gateFailures(t, g); if (x.length) why[t.id] = x; });
  const bad = new Set<string>(Object.keys(why));
  const usable = f.teeth.filter(t => !bad.has(t.id));
  // Spread is diagnosed on the teeth that SURVIVED the gates. A quarantined tooth must not set the baseline
  // that decides whether a clean tooth is an outlier: that is the tooth being juror and defendant.
  const spread: any = usable.length
    ? diagnoseSpread(usable.map(t => ({ id: t.id, ratio: ratios[t.id], diag: t.diag } as ToothRec)))
    : { status: "NOTHING_SURVIVED", outliers: [] as string[] };
  const unexplained = new Set<string>(spread.status === "OK" ? (((spread.outliers ?? []) as string[]).filter(id => !bad.has(id))) : []);
  const unresolvedPairs = new Set<string>();
  pairs.filter(p => p.status !== "CONSISTENT").forEach(p => {
    const [a, b] = p.pair.split("/");
    if (bad.has(a) !== bad.has(b)) notes.push(`${p.pair} differ; ${bad.has(a) ? a : b} failed its own gate, so ${bad.has(a) ? b : a} stands alone`);
    else if (!bad.has(a) && !bad.has(b)) { unresolvedPairs.add(a); unresolvedPairs.add(b);
      notes.push(`${p.pair} differ and neither tooth failed a gate: real asymmetry or an unseen measurement fault. Both kept, difference reported, not resolved.`); }
  });
  if (bad.size) notes.push(`excluded from all claims: ${[...bad].map(id => `${id} (${why[id].join("; ")})`).join(", ")}`);
  if (!usable.length) notes.push("every tooth was quarantined: nothing in this frame can carry a claim");
  const calibrated = f.v !== undefined && f.vSd !== undefined;
  if (f.v !== undefined && f.vSd === undefined)
    notes.push("v was given without an uncertainty: ratios are shown, band verdicts are not established");

  const out: any = { tier: 0, survived: usable.length, calibrated, quarantined: [...bad], quarantineReasons: why,
                     unexplainedOutliers: [...unexplained], spread, pairs, relative: {}, absolute: [], notes };
  const L = by["t11"], R = by["t21"];
  if (L && R && !bad.has("t11") && !bad.has("t21")) {
    out.relative.lengthRatio = centralLengthRatio(L.lenPx, R.lenPx, L.lenSdPx, R.lenSdPx);
    out.relative.level = levelFromTwoEdges(L.edgeY, R.edgeY, L.edgeSdPx, R.edgeSdPx, Math.abs(L.widthPx + R.widthPx) / 2);
  }
  const pxSd = f.pxSdPx ?? 1;
  for (const t of usable) {
    const r = ratios[t.id], held = unresolvedPairs.has(t.id) || unexplained.has(t.id);
    if (f.v === undefined) {
      out.absolute.push({ id: t.id, ...decideProportion(t.widthPx, t.lenPx, f.band, DEFAULT_BOUNDS), breakeven: breakeven(r, f.band),
                          bandVerdict: "ASSUMED_ANGLE", actionable: false, pairUnresolved: unresolvedPairs.has(t.id),
                          unexplainedOutlier: unexplained.has(t.id),
                          why: "angle is assumed, not measured; no pixel move is given" });
      continue;
    }
    if (f.vSd === undefined) {
      out.absolute.push({ id: t.id, trueRatio: trueRatio(r, f.v), bandVerdict: "UNKNOWN", inside: "UNKNOWN",
                          actionable: false, pairUnresolved: unresolvedPairs.has(t.id), unexplainedOutlier: unexplained.has(t.id),
                          why: "v has no uncertainty, so this tooth cannot be called inside or outside the band; give vSd" });
      continue;
    }
    // THE VERDICT IS AN INTERVAL. A point ratio that lands on a band edge is not "inside": it is undecided,
    // and undecided must not be able to propose a move.
    const rel = Math.hypot(pxSd / t.widthPx, pxSd / t.lenPx);
    const rr = trueRatioRange(r, f.v, f.vSd, rel), [lo, hi] = rr.range, band = f.band;
    const bandVerdict = lo >= band[0] && hi <= band[1] ? "INSIDE"
      : hi < band[0] ? "OUTSIDE_NARROW" : lo > band[1] ? "OUTSIDE_WIDE" : "STRADDLES";
    const moveLenPct = bandVerdict === "OUTSIDE_WIDE" ? (lo / band[1] - 1) * 100
                     : bandVerdict === "OUTSIDE_NARROW" ? (1 - hi / band[0]) * 100 : 0;
    out.absolute.push({ id: t.id, trueRatio: rr.ratio, trueRatioRange: rr.range, bandVerdict, inside: bandVerdict === "INSIDE",
      moveLenPct, actionable: f.bandIsFromYourCases && !held && (bandVerdict === "OUTSIDE_WIDE" || bandVerdict === "OUTSIDE_NARROW"),
      pairUnresolved: unresolvedPairs.has(t.id), unexplainedOutlier: unexplained.has(t.id),
      why: held ? "needs a second look: pair differs or ratio is an unexplained outlier"
         : bandVerdict === "STRADDLES" ? "the bar straddles the band edge: neither inside nor outside, so no move"
         : f.bandIsFromYourCases ? "calibrated, band is yours, and the verdict is clear of the band by more than its bar"
         : "calibrated, but band is a textbook's: not actionable" });
  }
  out.tier = f.v === undefined ? 0 : calibrated && f.bandIsFromYourCases && usable.length > 0 ? 2 : 1;
  return out;
}

export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  const mk = (id: string, w: number, l: number, cov = 0.9): Tooth => ({ id, widthPx: w, lenPx: l, lenSdPx: 2, edgeY: 880, edgeSdPx: 1, diag: { marginCoverage: cov } });
  const teeth = [mk("t11", 98, 99.5), mk("t21", 100, 101), mk("t12", 80, 82), mk("t22", 78, 80), mk("t13", 70, 70), mk("t23", 70, 150, 0.4)];
  const a = analyzeFrame({ teeth, band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(a.tier === 0 && a.absolute.every((x: any) => x.actionable === false), "tier 0 never actionable");
  ok(a.quarantined.includes("t23"), "bad tooth quarantined");
  const b = analyzeFrame({ teeth, v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(b.tier === 1 && b.absolute.every((x: any) => !x.actionable), "tier 1 not actionable on textbook band");
  const c = analyzeFrame({ teeth, v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(c.tier === 2 && c.absolute.some((x: any) => x.actionable), "tier 2 actionable");
  ok(Math.abs(vFromTwoRulers(88, 10, 85, 8.5) - 0.88) < 1e-12, "two rulers");
  // ASYMMETRIC PATIENT: centrals truly differ (0.80 vs 1.00), both measured cleanly -> both kept, difference reported.
  const asym = analyzeFrame({ teeth: [mk("t11", 80, 100), mk("t21", 100, 100)], band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(asym.quarantined.length === 0, "asymmetric pair: nobody quarantined");
  ok(asym.pairs[0].status === "AT_LEAST_ONE_FAILED" && asym.relative.lengthRatio && asym.relative.level, "difference reported as a finding");
  ok(asym.absolute.length === 2 && asym.absolute.every((x: any) => x.pairUnresolved), "both kept, flagged unresolved");
  // ONE bad tooth in a pair: only that one goes, the partner stands alone.
  const one = analyzeFrame({ teeth: [mk("t11", 80, 100), mk("t21", 100, 100, 0.3)], band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(one.quarantined.length === 1 && one.quarantined[0] === "t21" && one.absolute.length === 1, "only the gated tooth is dropped");
  // END-TO-END PHYSICAL CASE: true 8.5 x 10 tooth at v=0.88 -> 85 x 88 px; pipeline must report true ratio 0.85.
  const phys = analyzeFrame({ teeth: [mk("t11", 85, 88)], v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(Math.abs(phys.absolute[0].trueRatio - 0.85) < 1e-9, "pipeline true ratio = 0.85, not 1.098");
  // A held tooth is never actionable even in tier 2.
  const held = analyzeFrame({ teeth: [mk("t11", 80, 100), mk("t21", 100, 100)], v: 1, vSd: 0.01, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(held.absolute.every((x: any) => !x.actionable), "unresolved pair is not actionable");
  // margin-disagreement gate: a crown whose mid-column length is 15% short of the highest margin point is refused
  const curved = analyzeFrame({ teeth: [{ ...mk("t11", 98, 99), diag: { marginCoverage: 0.9, marginDisagree: 0.15 } }, mk("t21", 99, 100)], band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(curved.quarantined.length === 1 && curved.quarantined[0] === "t11" && /highest margin/.test(curved.quarantineReasons.t11[0]), "curved-margin disagreement refused");
  // roll allowance must actually use the central width: 100 px wide, 5 deg -> 8.72 px
  const w = analyzeFrame({ teeth: [mk("t11", 100, 100), mk("t21", 100, 100)], band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(Math.abs(w.relative.level.rollAllowancePx - 100 * Math.sin((5 * Math.PI) / 180)) < 1e-9, "roll allowance uses mean width");

  // REGRESSION 1: v without an sd cannot produce a band verdict, and cannot reach tier 2.
  const noSd = analyzeFrame({ teeth: [mk("t11", 85, 88)], v: 0.88, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(noSd.tier === 1 && noSd.absolute[0].bandVerdict === "UNKNOWN" && noSd.absolute[0].actionable === false, "v with no sd: no verdict, no tier 2");
  ok(noSd.notes.some((n: string) => /without an uncertainty/.test(n)), "and it says why");
  // REGRESSION 2: the physical 0.850 tooth sits ON the 0.85 edge; with its real bar it is undecided, not inside.
  const edge = analyzeFrame({ teeth: [mk("t11", 85, 88)], v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(edge.absolute[0].trueRatioRange[0] < 0.85 && 0.85 < edge.absolute[0].trueRatioRange[1], "0.850 tooth straddles the 0.85 edge");
  ok(edge.absolute[0].bandVerdict === "STRADDLES" && edge.absolute[0].actionable === false, "straddling is not actionable");
  // REGRESSION 3: a clear miss IS actionable and carries the move it needs.
  const wide = analyzeFrame({ teeth: [mk("t11", 108, 100)], v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(wide.absolute[0].bandVerdict === "OUTSIDE_WIDE" && wide.absolute[0].actionable === true, "a clear miss is actionable");
  ok(wide.absolute[0].moveLenPct > 0, `and it says how far: ${wide.absolute[0].moveLenPct}`);
  // REGRESSION 5: spread must be diagnosed on the teeth that survived, not on every tooth in the frame,
  // or a quarantined tooth moves the median that decides what counts as an outlier.
  const mixed = analyzeFrame({ teeth: [mk("t11",90,100), mk("t21",91,100), mk("t12",89,100), mk("t22",90,100),
                                       mk("t13",50,100), mk("t23",140,100),
                                       mk("t14",130,100,0.2), mk("t24",130,100,0.2), mk("t15",130,100,0.2), mk("t25",130,100,0.2)],
                               band: [0.75, 0.85], bandIsFromYourCases: false });
  ok(mixed.spread.status === "OK" && Math.abs(mixed.spread.medianRatio - 0.90) < 0.02,
     `median must come from the four survivors (0.90), not from all ten (${mixed.spread.medianRatio})`);
  // REGRESSION 4: a frame where everything was quarantined cannot claim tier 2.
  const dead = analyzeFrame({ teeth: [mk("t11", 80, 100, 0.2), mk("t21", 80, 100, 0.2)], v: 0.88, vSd: 0.01, band: [0.75, 0.85], bandIsFromYourCases: true });
  ok(dead.tier === 1 && dead.survived === 0 && dead.notes.some((n: string) => /every tooth was quarantined/.test(n)), "nothing survived: no tier 2");
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1] ? /dsdPipeline(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false) console.log(selfTest());

// dsdGuard.ts -- forces the system to behave like a careful dentist.
// Nothing leaves the tool except through release(). release() audits the output against conduct rules
// and WITHHOLDS it (with the reasons) if any rule is broken. A bug that produces a bad claim becomes a refusal.
import { analyzeFrame, FrameIn } from "./dsdPipeline";

// ---- Crown length: to the HIGHEST point of the gingival margin, not one column (margins are curves) ----
// marginYs: margin y (image coords, y grows downward) sampled across the tooth width. Smaller y = more apical-of-crown = higher.
export function crownLength(marginYs: number[], edgeY: number, maxDisagree = 0.10) {
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const sorted = [...marginYs].sort((x, y) => x - y), mid0 = med(marginYs);
  // highest point = the most apical sample that is NOT a spike. Taking the second smallest y protected
  // against one stray column only: two adjacent pixels are far likelier than one (a plaque tag, a papilla
  // tip), and two of them set the length for the whole tooth. Reject by distance from the margin's median
  // instead, with a floor so a perfectly flat margin keeps every sample.
  const mad = med(marginYs.map(y => Math.abs(y - mid0)));
  const lim = Math.max(3 * mad, 4);
  const kept = marginYs.filter(y => Math.abs(y - mid0) <= lim);
  const rejected = marginYs.length - kept.length;
  const top = Math.min(...(kept.length ? kept : [sorted[0]])), spikePx = top - sorted[0];
  const mid = med(marginYs.slice((marginYs.length >> 1) - 2, (marginYs.length >> 1) + 3));
  const lenTop = edgeY - top, lenMid = edgeY - mid, disagree = lenTop > 0 ? (lenTop - lenMid) / lenTop : NaN;
  if (!(lenTop > 0)) return { status: "REFUSED", reason: "edge is not below the margin", lenTop, lenMid, disagree, spikePx, rejected };
  if (disagree < -0.02) return { status: "REFUSED", reason: `the mid column is ${(-disagree * 100).toFixed(0)}% MORE apical than the apex estimate, so the apex estimate is wrong`, lenTop, lenMid, disagree, spikePx, rejected };
  if (disagree > maxDisagree) return { status: "REFUSED", reason: `mid-column length is ${(disagree * 100).toFixed(0)}% shorter than length to the highest margin point (limit ${(maxDisagree * 100).toFixed(0)}%)`, lenTop, lenMid, disagree, spikePx };
  return { status: "OK", lenPx: lenTop, lenMid, disagree, spikePx, rejected };
}

// ---- Conduct rules: each is a post-condition on EVERY output ----
export interface Violation { rule: string; detail: string; }
export function audit(out: any, source?: string): Violation[] {
  const v: Violation[] = [], add = (rule: string, detail: string) => v.push({ rule, detail });
  if (![0, 1, 2].includes(out.tier)) add("C1 state your tier", `tier is ${out.tier}`);
  if (!source) add("C2 document provenance", "no source recorded for this photograph");
  for (const a of out.absolute ?? []) {
    if (a.actionable && out.tier !== 2) add("C3 never treat on an unverified basis", `${a.id} actionable at tier ${out.tier}`);
    if (a.actionable && (out.quarantined ?? []).includes(a.id)) add("C4 never act on a refused measurement", `${a.id} is quarantined and actionable`);
    const hasRange = Array.isArray(a.trueRatioRange) && a.trueRatioRange.length === 2;
    const nums = hasRange ? a.trueRatioRange : a.trueRatio !== undefined ? [a.trueRatio] : [];
    if (!hasRange) add("C5 give the range, not a bare number", a.trueRatio !== undefined
      ? `${a.id} reports a bare ratio ${a.trueRatio} with no interval: a point value cannot say whether it is inside the band`
      : `${a.id} has no ratio or interval`);
    nums.forEach((x: number) => { if (!Number.isFinite(x) || x < 0.4 || x > 1.5) add("C6 do not believe an impossible tooth", `${a.id} ratio ${x} is outside 0.4 to 1.5 and was not refused`); });
    if (a.status && a.status !== "ANGLE_DEPENDENT" && a.status !== "INSIDE_BAND" && !a.caveat) add("C7 state what the verdict depends on", `${a.id} has verdict ${a.status} with no stated validity`);
  }
  for (const id of out.quarantined ?? []) if (!out.quarantineReasons?.[id]?.length) add("C8 say why you refused", `${id} quarantined with no reason`);
  for (const a of out.absolute ?? []) {
    const bv = a.bandVerdict;
    if (bv !== undefined && !["INSIDE", "OUTSIDE_NARROW", "OUTSIDE_WIDE", "STRADDLES", "UNKNOWN", "ASSUMED_ANGLE"].includes(bv))
      add("C9 name the verdict", `${a.id} has bandVerdict ${bv}`);
    if ((bv === "STRADDLES" || bv === "UNKNOWN") && a.actionable)
      add("C9 name the verdict", `${a.id} is actionable while its verdict is ${bv}`);
    if (a.actionable && a.moveLenPct === undefined) add("C9 name the verdict", `${a.id} is actionable with no move length`);
  }
  return v;
}
const NEXT = ["Hold the tool still: add one calibration (probe or calipered tooth in frame) to measure the camera angle.",
              "Add your own finished-case proportions (30) so a band from your patients replaces the textbook's.",
              "All inputs present; findings may be acted on after clinical review."];
export function release(f: FrameIn, source?: string) {
  const out = analyzeFrame(f), violations = audit(out, source);
  if (violations.length) return { status: "WITHHELD", violations };
  return { status: "RELEASED", source, tier: out.tier, nextStep: NEXT[out.tier], ...out };
}

export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  // diagonal margin like the canine in the photograph: highest point at one end, 12 px lower at the middle
  const xs = Array.from({ length: 41 }, (_, i) => i - 20), diag = xs.map(x => 800 + (24 * (x + 20)) / 40);   // true crown length ~100 px, mid reads 88
  const flat = crownLength(xs.map(() => 800), 900); ok(flat.status === "OK" && Math.abs((flat as any).lenPx - 100) < 1e-9, "flat margin ok");
  const lenient = crownLength(diag, 900, 0.2);
  ok(lenient.status === "OK" && Math.abs((lenient as any).lenPx - 100) < 1.5 && Math.abs((lenient as any).lenMid - 88) < 1, "reports highest point (~100), not the mid column (88)");
  ok(crownLength(diag, 900).status === "REFUSED", "12% disagreement refused at the 10% limit");
  const spiky = diag.map((y, i) => (i === 25 ? 760 : y));   // one stray column far above the margin
  ok(Math.abs((crownLength(spiky, 900, 0.2) as any).lenPx - 100) < 1.5, "a single stray column does not set the length");
  ok(crownLength([1, 2, 3], 0).status === "REFUSED", "edge above margin refused");
  // REGRESSION: TWO adjacent stray columns must not set the crown length either
  const two = diag.map((y, i) => (i === 25 || i === 26 ? 760 : y));
  ok(Math.abs((crownLength(two, 900, 0.2) as any).lenPx - 100) < 1.5, `two stray columns rejected: ${(crownLength(two, 900, 0.2) as any).lenPx}`);
  // REGRESSION: a bare ratio is exactly what C5 exists to catch
  const bare = audit({ tier: 2, absolute: [{ id: "t11", actionable: true, trueRatio: 0.9, moveLenPct: 1 }], quarantined: [] }, "s");
  ok(bare.some(v => v.rule.startsWith("C5")), "C5 fires on a bare ratio with no interval");
  // REGRESSION: an actionable tooth whose verdict is STRADDLES is a contradiction
  const contra = audit({ tier: 2, absolute: [{ id: "t11", actionable: true, trueRatioRange: [0.84, 0.86], moveLenPct: 0, bandVerdict: "STRADDLES" }], quarantined: [] }, "s");
  ok(contra.some(v => /STRADDLES/.test(v.detail)), "STRADDLES cannot be actionable");
  const T = (id: string, w: number, l: number, cov = 0.9) => ({ id, widthPx: w, lenPx: l, lenSdPx: 2, edgeY: 880, edgeSdPx: 1, diag: { marginCoverage: cov } });
  const good = release({ teeth: [T("t11", 85, 88), T("t21", 86, 88)], v: 0.88, vSd: 0.0144, band: [0.75, 0.85], bandIsFromYourCases: true }, "supplied by Mohamed");
  ok(good.status === "RELEASED" && (good as any).tier === 2, "clean frame released");
  ok(release({ teeth: [T("t11", 85, 88)], band: [0.75, 0.85], bandIsFromYourCases: false }).status === "WITHHELD", "no provenance -> withheld");
  // conduct rules fire on forged bad output
  const bad = [
    { tier: 0, absolute: [{ id: "t11", actionable: true, trueRatio: 0.9 }], quarantined: [] },
    { tier: 2, absolute: [{ id: "t11", actionable: true, trueRatio: 0.9 }], quarantined: ["t11"], quarantineReasons: { t11: ["x"] } },
    { tier: 1, absolute: [{ id: "t11", actionable: false, trueRatio: 1.9 }], quarantined: [] },
    { tier: 1, absolute: [{ id: "t11", actionable: false }], quarantined: [] },
    { tier: 1, absolute: [], quarantined: ["t11"], quarantineReasons: {} },
    { tier: 7, absolute: [], quarantined: [] }];
  const fired = bad.map(o => audit(o, "s").map(x => x.rule.slice(0, 2)).join(","));
  ok(fired[0].includes("C3") && fired[1].includes("C4") && fired[2].includes("C6") && fired[3].includes("C5") && fired[4].includes("C8") && fired[5].includes("C1"), "every conduct rule fires: " + fired.join(" | "));
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1] ? /dsdGuard(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false) console.log(selfTest());

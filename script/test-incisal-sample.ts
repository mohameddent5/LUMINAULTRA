/**
 * The crown bottom read from a traced contour: the sampler must remove a ragged one-column spike and a two-column notch,
 * keep a genuine cusp, keep the tip on the plane, and say when it hands the edge back to the plane.
 * Controlled inputs only, no photo: the contour is built, so every expected value is known.
 * Run with `npm run test:incisal-sample`.
 */
import { sampleIncisalContour } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

const cols = 13, lo = -60, hi = 60, span = hi - lo, step = span / cols;
const colA = (k: number) => lo + ((k + 0.5) / cols) * span;
const planeAt = () => 0;
const budget = 6;

/** a contour sampled at one point per column, from a per-column bottom value */
const contourFrom = (bottom: (k: number) => number) => {
  const pts: { a: number; b: number }[] = [];
  for (let k = 0; k < cols; k++) { const b = bottom(k); pts.push({ a: colA(k) - step * 0.3, b }); pts.push({ a: colA(k) + step * 0.3, b: b - 40 }); }
  return pts;
};
const curveAt = (cv: { a: number; b: number }[], a: number) => {
  if (a <= cv[0]!.a) return cv[0]!.b;
  if (a >= cv[cv.length - 1]!.a) return cv[cv.length - 1]!.b;
  for (let k = 1; k < cv.length; k++) if (cv[k]!.a >= a) { const p0 = cv[k - 1]!, p1 = cv[k]!; return p0.b + (p1.b - p0.b) * ((a - p0.a) / Math.max(1e-6, p1.a - p0.a)); }
  return cv[cv.length - 1]!.b;
};

// 1. a smooth edge: the sampler returns it unchanged and reports no fallback
{
  const s = sampleIncisalContour(contourFrom((k) => 2 * Math.sin(k / 3)), { lo, hi, budgetPx: budget, planeAt });
  const worst = Math.max(...s.curve.map((p, k) => Math.abs(p.b - 2 * Math.sin(k / 3))));
  check("a smooth edge is returned as it is", s.used && s.planeCols === 0 && worst < 0.1, `worst ${worst.toFixed(3)} px`);
  check("a smooth edge carries no fallback note", s.note === undefined);
}

// 2. one ragged column: a single pixel 20 px below its neighbours is not a biting edge
{
  const s = sampleIncisalContour(contourFrom((k) => (k === 6 ? 20 : 0)), { lo, hi, budgetPx: budget, planeAt });
  const worst = Math.max(...s.curve.map((p) => Math.abs(p.b)));
  check("a one-column spike is removed", s.used && worst < 0.01, `worst ${worst.toFixed(2)} px`);
}

// 3. a two-column notch deeper than the smoothness budget goes back to the plane, and says so
{
  const s = sampleIncisalContour(contourFrom((k) => (k === 5 || k === 6 ? 14 : 0)), { lo, hi, budgetPx: budget, planeAt });
  // the notch and both of its shoulders sit further from their neighbours' line than the budget, which is a quarter of the
  // crown: the whole edge is the plane rather than a contour with a hole in it
  check("a two-column notch hands the whole edge to the plane", !s.used && s.curve.length === 0, `planeCols ${s.planeCols}`);
  check("the fallback is labelled", !!s.note && /plane/.test(s.note!), s.note ?? "");
}

// 4. a genuine cusp, four columns wide and 18 px deep, must not be flattened
{
  const cusp = (k: number) => 18 * Math.max(0, 1 - Math.abs(k - 6) / 4);
  const s = sampleIncisalContour(contourFrom(cusp), { lo, hi, budgetPx: budget, planeAt });
  const kept = s.curve[6]!.b, want = cusp(6);
  check("a cusp four columns wide survives", s.used && Math.abs(kept - want) <= 1, `kept ${kept.toFixed(1)} of ${want} px`);
  check("a cusp keeps its shape across its own columns", Math.abs(s.curve[5]!.b - cusp(5)) <= 1 && Math.abs(s.curve[7]!.b - cusp(7)) <= 1, `${s.curve[5]!.b.toFixed(1)}/${cusp(5)} and ${s.curve[7]!.b.toFixed(1)}/${cusp(7)}`);
}

// 5. the tip stays on the plane: the drawn bottom is anchored where the tooth's lowest point meets the plane
{
  const tip = (k: number) => (k >= 5 && k <= 7 ? 0 : 6);
  const s = sampleIncisalContour(contourFrom(tip), { lo, hi, budgetPx: budget, planeAt });
  const m = (lo + hi) / 2, anchor = planeAt() - curveAt(s.curve, m);
  check("the centre column lands on the plane after the anchor", Math.abs(curveAt(s.curve, m) + anchor) < 0.01, `${(curveAt(s.curve, m) + anchor).toFixed(3)} px`);
}

// 6. width is untouched: the curve spans the crown, never more
{
  const s = sampleIncisalContour(contourFrom(() => 0), { lo, hi, budgetPx: budget, planeAt });
  check("the sampled edge spans the crown and no more", s.curve.length === cols && s.curve[0]!.a > lo && s.curve[cols - 1]!.a < hi, `${s.curve[0]!.a.toFixed(1)} to ${s.curve[cols - 1]!.a.toFixed(1)} in ${lo}..${hi}`);
}

// 7. a trace too rough to be a contour gives the whole edge to the plane, and says so
{
  const jag = (k: number) => (k % 2 ? 25 : -25);
  const s = sampleIncisalContour(contourFrom(jag), { lo, hi, budgetPx: budget, planeAt });
  check("a jagged trace falls back to the plane whole", !s.used && s.curve.length === 0 && /plane/.test(s.note ?? ""), s.note ?? "");
}

// 8. too few columns to read a contour is a fallback, not a silent edge
{
  const thin = [{ a: lo + 1, b: 0 }, { a: lo + 4, b: 0 }];
  const s = sampleIncisalContour(thin, { lo, hi, budgetPx: budget, planeAt });
  check("two columns of trace is a labelled fallback", !s.used && /too few/.test(s.note ?? ""), s.note ?? "");
}

// 9. a missing column is bridged, not treated as a notch
{
  const holes = contourFrom(() => 3).filter((p) => Math.abs(p.a - colA(6)) > step * 0.5);
  const s = sampleIncisalContour(holes, { lo, hi, budgetPx: budget, planeAt });
  const worst = Math.max(...s.curve.map((p) => Math.abs(p.b - 3)));
  check("a column the trace missed is bridged", s.used && worst < 0.5, `worst ${worst.toFixed(2)} px`);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall incisal-sample checks passed");
process.exit(failed ? 1 : 0);

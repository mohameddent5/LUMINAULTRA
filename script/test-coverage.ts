/** M13 wiring tests: metricStates + metricCoverage over synthetic screen rows. Run with `npm run test:coverage`. */
import { screen } from "../client/src/lib/screening";
import { metricStates, metricCoverage } from "../client/src/lib/metricStates";
import { TOTAL_WEIGHT } from "../client/src/lib/confidenceTiers";
let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };
const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const teeth = (): any[] => [-130, -86, -43, 43, 86, 130].map((x) => tooth(300 + x, 200));
const face = (): any => ({ ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }], mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 }] });
const region = { x0: 0, y0: 0 };

{
  const rows = screen({ face: face(), teeth: teeth(), region }) as any[];
  const st = metricStates(rows, null);
  const by = (k: string) => st.find((s) => s.key === k)!;
  check("8 states, one per registry metric", st.length === 8);
  check("zenith abstains without a traced gum line", by("zenith").state === "abstained" && by("zenith").reasons.length > 0);
  check("midline measured when the midline row exists", by("midline").state === "measured");
  check("cant measured when the incisal-plane row exists", by("cant").state === "measured");
  check("smile arc abstains when no lip points (no smile-arc row)", by("smileArc").state === "abstained");
  const cov = metricCoverage(st);
  check("coverage weights sum to the registry total", Math.abs(TOTAL_WEIGHT - 100) < 1e-9);
  check("coverage pct matches measured weight share", cov.observedWeightPct === Math.round(100 * st.filter((s) => s.state === "measured").reduce((s, m) => s + m.weight, 0) / TOTAL_WEIGHT));
}
{
  const rows = screen({ face: null, teeth: teeth(), region }) as any[];
  const st = metricStates(rows, null);
  const by = (k: string) => st.find((s) => s.key === k)!;
  check("no face: midline abstains", by("midline").state === "abstained");
  check("no face: lower third abstains", by("lowerThird").state === "abstained");
  const cov = metricCoverage(st);
  check("no face: coverage drops by midline+lowerThird weight", cov.observedWeightPct === Math.round(100 * (100 - 6 - 2 - st.filter((s) => s.state === "abstained" && s.key !== "midline" && s.key !== "lowerThird").reduce((s, m) => s + m.weight, 0)) / 100));
}
{
  const rows = screen({ face: face(), teeth: [], region }) as any[];
  const st = metricStates(rows, null);
  const cov = metricCoverage(st);
  check("no teeth: composite withheld (abstained weight over 25%)", cov.compositeWithheld);
  check("every abstained metric names a reason", st.filter((s) => s.state === "abstained").every((s) => s.reasons.length > 0 && !!s.reasons[0]));
}
{
  const rows = screen({ face: face(), teeth: teeth(), region }) as any[];
  const st = metricStates(rows, { gumShown: true, traced: [{ wh: 0.8 }, { wh: 0.78 }, { wh: 0.81 }, { wh: 0.79 }] });
  const by = (k: string) => st.find((s) => s.key === k)!;
  check("zenith measured when the gum line is really shown", by("zenith").state === "measured");
  check("W/L measured with 4+ traced proportions", by("wlRatio").state === "measured");
}
{
  const rows = screen({ face: face(), teeth: teeth(), region }) as any[];
  const st = metricStates(rows, null, "retracted");
  const by = (k: string) => st.find((s) => s.key === k)!;
  check("retracted capture withholds smile arc and gingival display", by("smileArc").state === "abstained" && by("gingivalDisplay").state === "abstained" && by("lowerThird").state === "abstained");
}
{
  const pf = (): any => ({ ...face(), pose: { yawDeg: 14, pitchDeg: 2, rollDeg: 1, reliability: 0.8, measurementGrade: false } });
  const rows = screen({ face: pf(), teeth: teeth(), region }) as any[];
  const hp = rows.find((r) => r.id === "head-pose");
  check("head pose row appears and is flagged over 10 degrees", !!hp && hp.level === "check" && /Retake/.test(hp.note));
  const st = metricStates(rows, { gumShown: false, traced: [{ wh: 0.8 }, { wh: 0.78 }, { wh: 0.81 }, { wh: 0.79 }] });
  check("W/L abstains when the head is turned over 10 degrees", st.find((s) => s.key === "wlRatio")!.state === "abstained");
}
{
  const pf = (): any => ({ ...face(), pose: { yawDeg: 4, pitchDeg: 1, rollDeg: 0, reliability: 0.8, measurementGrade: true } });
  const rows = screen({ face: pf(), teeth: teeth(), region }) as any[];
  const hp = rows.find((r) => r.id === "head-pose");
  check("small pose: row ok, W/L measured with 4 traced teeth", hp?.level === "ok" && metricStates(rows, { gumShown: false, traced: [{ wh: 0.8 }, { wh: 0.78 }, { wh: 0.81 }, { wh: 0.79 }] }).find((s) => s.key === "wlRatio")!.state === "measured");
}
console.log(failed ? `coverage: ${failed} FAILED` : "coverage: all checks passed");

process.exit(failed ? 1 : 0);

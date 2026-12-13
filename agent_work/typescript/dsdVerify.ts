// dsdVerify.ts -- checks the MEASUREMENT ENGINE itself with no ground truth, no calibration, no cases.
// Idea (metamorphic testing): if I transform the real photograph in a way whose effect on the answer is KNOWN,
// a correct engine must answer accordingly. Shift it 7 px down -> every edge moves 7 px. Make it brighter ->
// nothing may move. Mirror it -> left and right teeth swap. Add noise -> the answer may wobble, and the
// wobble is the engine's REAL uncertainty (use it instead of an assumed lenSdPx).
// It catches: brightness/exposure dependence, resolution dependence, left-right bias, noise fragility,
// refusals that flip-flop. It CANNOT catch an error that is the same in every transformed copy
// (e.g. always measuring the margin at the middle column). Use handVsEngine for that.
import { rng } from "./dsdRobust";

export interface Img { w: number; h: number; ch: number; d: Float32Array; }
export interface Meas { edgeY: number; marginY: number; widthPx: number; }
export type Measure = (img: Img) => Record<string, Meas | null>;

function sample(img: Img, x: number, y: number, c: number) {
  const X = Math.min(img.w - 1, Math.max(0, x)), Y = Math.min(img.h - 1, Math.max(0, y));
  const x0 = Math.floor(X), y0 = Math.floor(Y), x1 = Math.min(img.w - 1, x0 + 1), y1 = Math.min(img.h - 1, y0 + 1), fx = X - x0, fy = Y - y0;
  const g = (xx: number, yy: number) => img.d[(yy * img.w + xx) * img.ch + c];
  return (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy;
}
export function warp(img: Img, w: number, h: number, f: (x: number, y: number) => [number, number]): Img {
  const d = new Float32Array(w * h * img.ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [sx, sy] = f(x, y); for (let c = 0; c < img.ch; c++) d[(y * w + x) * img.ch + c] = sample(img, sx, sy, c); }
  return { w, h, ch: img.ch, d };
}
export const shiftY = (i: Img, k: number) => warp(i, i.w, i.h, (x, y) => [x, y - k]);
export const scaleImg = (i: Img, s: number) => warp(i, Math.round(i.w * s), Math.round(i.h * s), (x, y) => [(x + 0.5) / s - 0.5, (y + 0.5) / s - 0.5]);
export const mirrorX = (i: Img) => warp(i, i.w, i.h, (x, y) => [i.w - 1 - x, y]);
export const gainImg = (i: Img, g: number, gamma = 1): Img => ({ ...i, d: i.d.map(v => Math.min(255, 255 * Math.pow(v / 255, gamma) * g)) });
export function noisy(i: Img, sd: number, seed: number): Img {
  const r = rng(seed);
  return { ...i, d: i.d.map(v => Math.min(255, Math.max(0, v + sd * Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r())))) };
}
const swapSide = (id: string) => id.replace(/^t([12])(\d)$/, (_, s, n) => `t${s === "1" ? 2 : 1}${n}`);

export interface Check { name: string; maxDevPx: number; worstTooth: string; compared: number; pass: boolean; }
export function metamorphic(measure: Measure, img: Img, o: { tolPx?: number; seed?: number; noiseSd?: number; reps?: number } = {}) {
  const tol = o.tolPx ?? 2, base = measure(img), checks: Check[] = [], unstable = new Set<string>();
  const id = (m: Meas) => m;
  const run = (name: string, tr: Img, map: (s: string) => string, back: (m: Meas) => Meas) => {
    const m2 = measure(tr); let worst = { dev: 0, id: "" }, n = 0;
    for (const k of Object.keys(base)) {
      const a = base[k], b = m2[map(k)];
      if (!a && !b) continue;
      if (!a || !b) { unstable.add(`${k} under ${name}`); continue; }
      const bb = back(b), dv = Math.max(Math.abs(bb.edgeY - a.edgeY), Math.abs(bb.marginY - a.marginY), Math.abs(bb.widthPx - a.widthPx));
      n++; if (!(dv <= worst.dev)) worst = { dev: dv, id: k };      // NaN counts as the worst deviation
    }
    checks.push({ name, maxDevPx: worst.dev, worstTooth: worst.id, compared: n, pass: n > 0 && worst.dev <= tol });
  };
  for (const k of [7, -5.5]) run(`shift ${k}px`, shiftY(img, k), s => s, m => ({ ...m, edgeY: m.edgeY - k, marginY: m.marginY - k }));
  for (const s of [0.75, 1.5]) run(`scale x${s}`, scaleImg(img, s), x => x, m => ({ edgeY: (m.edgeY + 0.5) / s - 0.5, marginY: (m.marginY + 0.5) / s - 0.5, widthPx: m.widthPx / s }));
  for (const [g, gm] of [[0.7, 1], [1.4, 1], [1, 0.7], [1, 1.4]]) run(`exposure gain ${g} gamma ${gm}`, gainImg(img, g, gm), s => s, id);
  run("mirror left-right", mirrorX(img), swapSide, id);
  const reps = o.reps ?? 9, vals: Record<string, number[][]> = {};
  for (let r = 0; r < reps; r++) {
    const tr = noisy(img, o.noiseSd ?? 4, (o.seed ?? 1) + r);
    run(`noise rep ${r}`, tr, s => s, id);
    const m2 = measure(tr); for (const k of Object.keys(base)) if (m2[k]) (vals[k] ??= []).push([m2[k]!.edgeY, m2[k]!.marginY]);
  }
  const sd = (a: number[]) => { const u = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - u) ** 2, 0) / Math.max(1, a.length - 1)); };
  const noiseFloor = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { edgeSdPx: sd(v.map(x => x[0])), marginSdPx: sd(v.map(x => x[1])) }]));
  const failed = checks.filter(c => !c.pass);
  return { verdict: failed.length === 0 && unstable.size === 0 ? "PASS" : "FAIL", tolPx: tol,
           failed: failed.map(c => `${c.name}: ${c.maxDevPx.toFixed(1)}px on ${c.worstTooth || "nothing compared"}`),
           unstableRefusals: [...unstable], noiseFloor, checks };
}

// Bland-Altman against YOUR hand marks: the check for a bias every transformed copy shares.
// Ten teeth, two clicks each (margin, edge) is enough to see a 3-16% crown bias.
export function handVsEngine(pairs: { engine: number; hand: number }[]) {
  const n = pairs.length, d = pairs.map(p => p.engine - p.hand), bias = d.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(d.reduce((s, x) => s + (x - bias) ** 2, 0) / Math.max(1, n - 1)), se = sd / Math.sqrt(n);
  return { n, biasPx: bias, sdPx: sd, limitsOfAgreementPx: [bias - 1.96 * sd, bias + 1.96 * sd] as [number, number],
           systematicBias: n >= 3 && Math.abs(bias) > 2 * se, provisional: n < 10 };
}

// ---------- self-test: a harness must prove it can tell a good engine from bad ones ----------
function synth(edgeL: number, edgeR: number): Img {
  const w = 200, h = 100, d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = x < 100 ? edgeL : edgeR; d[y * w + x] = y >= 20 && y < e ? 200 : 60; }
  return { w, h, ch: 1, d };
}
const profile = (img: Img, x0: number, x1: number) => Array.from({ length: img.h }, (_, y) => { let s = 0; for (let x = x0; x < x1; x++) s += img.d[y * img.w + x]; return s / (x1 - x0); });
function gradHalf(img: Img, x0: number, x1: number, edgeBias = 0): Meas {
  const p = profile(img, x0, x1), g = p.map((_, y) => (p[Math.min(img.h - 1, y + 1)] - p[Math.max(0, y - 1)]));
  return { edgeY: g.indexOf(Math.min(...g)) + edgeBias, marginY: g.indexOf(Math.max(...g)), widthPx: x1 - x0 };
}
const good: Measure = img => ({ t11: gradHalf(img, 0, img.w >> 1), t21: gradHalf(img, img.w >> 1, img.w) });
const threshold: Measure = img => { const f = (x0: number, x1: number): Meas => { const p = profile(img, x0, x1); let e = 0, m = 0; p.forEach((v, y) => { if (v > 170) { if (!m) m = y; e = y; } }); return { edgeY: e, marginY: m, widthPx: x1 - x0 }; }; return { t11: f(0, img.w >> 1), t21: f(img.w >> 1, img.w) }; };
const rightBiased: Measure = img => ({ t11: gradHalf(img, 0, img.w >> 1), t21: gradHalf(img, img.w >> 1, img.w, 4) });
// refuses t11 only when the picture is noisy (corner pixels no longer flat); every noise-free check still passes
const flaky: Measure = img => { const r = good(img); return img.d[0] === img.d[1] ? r : { ...r, t11: null }; };
const fixedSizeOnly: Measure = img => img.w === 200 ? good(img) : { t11: null, t21: null };

export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  const img = synth(50, 60);
  const g = metamorphic(good, img); ok(g.verdict === "PASS", "a sound engine passes: " + g.failed.join("; "));
  ok(g.noiseFloor.t11.edgeSdPx < 1, "noise floor measured");
  const t = metamorphic(threshold, img); ok(t.verdict === "FAIL" && t.failed.some(s => s.startsWith("exposure")), "brightness-threshold engine caught by exposure checks");
  const r = metamorphic(rightBiased, img); ok(r.verdict === "FAIL" && r.failed.some(s => s.startsWith("mirror")), "left-right bias caught by mirror check");
  const f = metamorphic(fixedSizeOnly, img); ok(f.verdict === "FAIL" && f.unstableRefusals.length > 0, "refusal that flips with image size is flagged");
  const fl = metamorphic(flaky, img); ok(fl.verdict === "FAIL" && fl.failed.length === 0 && fl.unstableRefusals.length > 0, "a refusal that flips under noise fails the verdict by itself");
  const h = handVsEngine([[784, 780.5], [878, 880], [790, 786], [870, 868], [800, 797], [812, 809], [790, 787], [801, 798], [776, 773], [795, 792]].map(([hand, engine]) => ({ engine, hand })));
  ok(h.n === 10 && h.provisional === false, "n=10 not provisional");
  ok(handVsEngine([1, 2, 3, 4].map(i => ({ engine: 100 + 3 + (i % 2), hand: 100 }))).systematicBias === true, "consistent +3px is a systematic bias");
  ok(handVsEngine([1, -1, 2, -2, 1, -1].map(x => ({ engine: 100 + x, hand: 100 }))).systematicBias === false, "zero-mean scatter is not bias");
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1]?.endsWith("dsdVerify.ts")) console.log(selfTest());

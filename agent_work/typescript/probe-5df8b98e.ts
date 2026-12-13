/**
 * probe.ts — the six defects, reproduced on his own six files, and re-run after the patch.
 * Each block prints the number that decides the defect. Nothing here is asserted silently.
 */
import { proposeDsd, scaleFromAssumedCentral, RULES, type Observation, type FaceObs } from "../src/dsdRules";
import { plainSummary, type CaptureState } from "../src/dsdSummary";
import { fuseViews, selfTest3D, observationFromFusion, type Frame, type Fusion3D } from "../src/dsd3D";
import type { Pt } from "../src/dsdEyes";
import { footerLines } from "../src/dsdRender";

const line = (s: string) => console.log("\n" + s);
const cap: CaptureState = { faceInFrame: true, multiView: false, mouthOpenFrame: true, measuredScale: false };
const fin = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(3) : String(v));

const { fu, hidden } = selfTest3D();
const scale = scaleFromAssumedCentral(170);            // 8.5 mm over a 170 px central

// ─────────────── A. does a non-finite target reach the clinician? ───────────────
line("A. NaN AT THE CLINICIAN");
const faces: [string, FaceObs][] = [
  ["complete face", { interpupillaryAngleDeg: 0, facialMidlineX: 500, dentalMidlineX: 500, headYawDeg: 0 }],
  ["eye line undefined", { facialMidlineX: 500, dentalMidlineX: 500, headYawDeg: 0 } as unknown as FaceObs],
  ["empty face object", {} as unknown as FaceObs],
];
for (const [name, face] of faces) {
  const { obs } = observationFromFusion(fu, hidden, face, scale);
  const p = proposeDsd(obs);
  const s = plainSummary(p, cap);
  const t11 = p.teeth.find(t => t.tooth === "t11");
  const proposed = p.teeth.filter(t => t.status === "PROPOSED").length;
  console.log(`  ${name}: t11 ${t11?.status} targetIncisalY=${fin(t11?.targetIncisalY)} resultingWL=${fin(t11?.resultingWL)} proposed=${proposed}/6`);
  console.log(`     headline: ${s.headline}`);
  s.drawn.forEach(d => console.log(`     drawn: ${d}`));
  const bad = JSON.stringify(s).match(/NaN|null/g);
  console.log(`     non-finite tokens in the clinician's summary: ${bad ? bad.join(",") : "none"}`);
  const foot = footerLines(p, obs).map(l => l.text);
  const badFoot = foot.filter(t => /NaN|undefined/.test(t));
  console.log(`     footer lines: ${foot.length}, carrying NaN/undefined: ${badFoot.length ? badFoot.join(" | ") : "none"}`);
  foot.filter(t => /^(Scale|Eye line)/.test(t)).forEach(t => console.log(`     assumption: ${t}`));
  s.withheld.forEach(w => console.log(`     withheld: ${w.teeth.join(", ")} - ${w.why}`));
}

// ─────────────── B. is the fixture an arch? ───────────────
line("B. FIXTURE CONTACTS (3D, recovered arch; adjacent contacts must coincide)");
const S = fu.S;
const p3 = (i: number) => [S[0][i], S[1][i], S[2][i]];
const d3 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const idx = (t: number, k: number) => t * 4 + k;             // M=0 D=1 I=2 Z=3, order t13 t12 t11 t21 t22 t23
const pxPerMm = 20;
// Adjacent contacts: distal faces away from the midline, mesial toward it. Left half: t13.M <-> t12.D,
// t12.M <-> t11.D. Right half: t21.D <-> t22.M, t22.D <-> t23.M. And the two central mesials must meet.
const pairs: [string, number, number][] = [
  ["t13.M <-> t12.D", idx(0, 0), idx(1, 1)],
  ["t12.M <-> t11.D", idx(1, 0), idx(2, 1)],
  ["t11.M <-> t21.M", idx(2, 0), idx(3, 0)],
  ["t21.D <-> t22.M", idx(3, 1), idx(4, 0)],
  ["t22.D <-> t23.M", idx(4, 1), idx(5, 0)],
  ["the swapped pair, t13.D <-> t12.M (not adjacent)", idx(0, 1), idx(1, 0)],
];
for (const [label, a, b] of pairs) console.log(`  ${label}: ${d3(p3(a), p3(b)).toFixed(2)} px (${(d3(p3(a), p3(b)) / pxPerMm).toFixed(2)} mm)`);
for (const t of [2, 3, 0]) {
  const w = d3(p3(idx(t, 0)), p3(idx(t, 1)));
  console.log(`  width t${["13","12","11","21","22","23"][t]}: ${w.toFixed(2)} px (${(w / pxPerMm).toFixed(2)} mm)`);
}

// ─────────────── C. the noise alarm, in its own units ───────────────
line("C. NOISE ALARM vs INJECTED NOISE (8 views, one arch)");
const project = (yawDeg: number, pitchDeg: number, noise: number, seed0: number): Frame => {
  let seed = seed0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const y = (yawDeg * Math.PI) / 180, p = (pitchDeg * Math.PI) / 180;
  const out: Frame = [];
  for (let j = 0; j < S[0].length; j++) {
    const X = [S[0][j], S[1][j], S[2][j]];
    const x1 = Math.cos(y) * X[0] + Math.sin(y) * X[2], z1 = -Math.sin(y) * X[0] + Math.cos(y) * X[2];
    const y2 = Math.cos(p) * X[1] - Math.sin(p) * z1;
    out.push({ x: 500 + x1 + gauss() * noise, y: 300 + y2 + gauss() * noise });
  }
  return out;
};
const views = [[-14, -4], [-9, 3], [-4, -2], [0, 4], [4, -3], [9, 2], [14, -4], [0, 0]];
for (const noise of [0.8, 3, 6, 10, 15, 20, 25, 30]) {
  const frames = views.map(([y, p], i) => project(y, p, noise, 11 + i));
  const f = fuseViews(frames);
  console.log(`  injected ${String(noise).padStart(4)} px -> sigma est ${f.noiseSigmaPx.toFixed(2)} px, worst residual ${(f.worstResidualPx ?? 0).toFixed(1)} px, unexplained ${(f.unexplained * 100).toFixed(3)}%, warnings ${f.warnings.length}${f.warnings.length ? ": " + f.warnings.join("; ") : ""}`);
}
// one point displaced 20 px in one frame
const spike = views.map(([y, p], i) => project(y, p, 0.8, 11 + i));
const f0 = spike[3];
const shifted: Pt = { x: f0[5]!.x + 20, y: f0[5]!.y };
spike[3] = spike[3].map((q, i) => (i === 5 ? shifted : q));
const fs = fuseViews(spike);
console.log(`  one point displaced 20 px in one frame -> sigma ${fs.noiseSigmaPx.toFixed(2)} px, worst residual ${(fs.worstResidualPx ?? 0).toFixed(1)} px, unexplained ${(fs.unexplained * 100).toFixed(3)}%, warnings ${fs.warnings.length}${fs.warnings.length ? ": " + fs.warnings.join("; ") : ""}`);

// ─────────────── D. can fusion ingest a partial frame? ───────────────
line("D. PARTIAL FRAMES");
const clean = views.map(([y, p], i) => project(y, p, 0.8, 31 + i));
const dropout = clean.map((fr, i) => fr.map((q, j) => (j === i % 24 ? null : q)));   // one landmark lost per frame
try {
  const f = fuseViews(dropout);
  console.log(`  one dropout per frame: fused ${f.usedFrames.length} frames, partial ${(f.partialFrames ?? []).length}, sigma ${f.noiseSigmaPx.toFixed(2)} px (injected 0.8), warnings ${f.warnings.length}`);
} catch (e) {
  console.log(`  one dropout per frame THREW: ${(e as Error).message}`);
}
const mixed = clean.map((fr, i) => (i < 4 ? fr : fr.map((q, j) => (j === i ? null : q))));   // 4 complete + 4 partial
try {
  const f = fuseViews(mixed);
  console.log(`  4 complete + 4 partial: fused ${f.usedFrames.length} frames, partial ${(f.partialFrames ?? []).length} usable by the occlusion path, sigma ${f.noiseSigmaPx.toFixed(2)} px`);
} catch (e) {
  console.log(`  4 complete + 4 partial THREW: ${(e as Error).message}`);
}
const noCanineDistal = clean.map(fr => fr.map((q, j) => (j === idx(0, 1) || j === idx(5, 1) ? null : q)));
try {
  const f = fuseViews(noCanineDistal);
  console.log(`  canine distal contacts untracked: fused ${f.usedFrames.length} frames, sigma ${f.noiseSigmaPx.toFixed(2)} px`);
} catch (e) {
  console.log(`  canine distal contacts untracked THREW: ${(e as Error).message}`);
}

// ─────────────── E. what the summary promises, and what it reads ───────────────
line("E. SUMMARY: TARGET SOURCE AND THE UNLOCK PROMISE");
{
  const { obs } = observationFromFusion(fu, hidden, faces[0][1], scale);
  const p = proposeDsd(obs);
  const s = plainSummary(p, cap);
  console.log(`  RULES.centralWL.target = ${RULES.centralWL.target}`);
  s.drawn.forEach(d => console.log(`  drawn: ${d}`));
  s.toUnlock.forEach(u => console.log(`  toUnlock: ${u}`));
  const laterals = p.teeth.filter(t => ["t12", "t22", "t13", "t23"].includes(t.tooth));
  console.log(`  side teeth status: ${laterals.map(t => `${t.tooth} ${t.status}${t.targetWidthPx ? " width=" + t.targetWidthPx.toFixed(1) : " no-width"}`).join(", ")}`);
  for (const basis of ["FRONTAL", "ANATOMICAL"] as const) {
    const b = observationFromFusion(fu, hidden, faces[0][1], scale, { basis });
    const yawed: Observation = { ...b.obs, face: { ...b.obs.face, headYawDeg: 6 } };
    const q = proposeDsd(yawed);
    const side = q.teeth.filter(t => ["t12", "t22", "t13", "t23"].includes(t.tooth));
    console.log(`  basis ${basis} at yaw 6 deg: ${side.map(t => `${t.tooth} ${t.status}`).join(", ")}`);
  }
}

// ─────────────── F. what the plane assumption is worth ───────────────
line("F. EYE-LINE TILT vs THE PRINTED PROPORTION");
for (const tilt of [0, 1, 3, 5]) {
  const face: FaceObs = { interpupillaryAngleDeg: tilt, facialMidlineX: 500, dentalMidlineX: 500, headYawDeg: 0 };
  const { obs } = observationFromFusion(fu, hidden, face, scale);
  const p = proposeDsd(obs);
  const wl = p.teeth.filter(t => t.tooth === "t11" || t.tooth === "t21")
    .map(t => `${t.tooth} ${typeof t.resultingWL === "number" && Number.isFinite(t.resultingWL) ? t.resultingWL.toFixed(4) : String(t.resultingWL)}`);
  console.log(`  eye line ${String(tilt).padStart(2)}°: ${wl.join(",  ")}   assumptions printed: ${JSON.stringify(p.assumptions)}`);
}

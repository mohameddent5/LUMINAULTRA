/**
 * The project's tests. Every assertion here was written against a defect that actually shipped
 * at some point, so a pass means the defect is still closed.
 */
import { selfTest, proposeDsd, scaleFromAssumedCentral, RULES } from "../src/dsdRules";
import { selfTest3D, fuseViews, observationFromFusion, toothGeometry, TOOTH_ORDER, LM, pointIndex } from "../src/dsd3D";
import type { Frame } from "../src/dsd3D";
declare const process: any;
import { plainSummary } from "../src/dsdSummary";
import { footerLines } from "../src/dsdRender";
import type { Pt } from "../src/dsdEyes";
import { teethFromDetections } from "../src/dsdEyes";
import type { Observation } from "../src/dsdRules";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? " :: " + detail : ""}`); }
};
const throws = (name: string, fn: () => unknown, mustMention: string[]) => {
  try { fn(); fail++; console.log(`  FAIL ${name} :: did not throw`); }
  catch (e: any) {
    const m = String(e.message ?? e);
    const missing = mustMention.filter(t => !m.includes(t));
    if (missing.length) { fail++; console.log(`  FAIL ${name} :: message missing ${missing.join(", ")} :: ${m}`); }
    else { pass++; console.log(`  ok   ${name}`); }
  }
};

// ── a synthetic clip from the self-test arch ──
const { fu } = selfTest3D();
const S = fu.S;
let seed = 4242;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const proj = (yaw: number, pitch: number, noise = 0.8): Frame =>
  S[0].map((_, i) => {
    const y = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
    const X = [S[0][i], S[1][i], S[2][i]];
    const x1 = Math.cos(y) * X[0] + Math.sin(y) * X[2], z1 = -Math.sin(y) * X[0] + Math.cos(y) * X[2];
    const y2 = Math.cos(p) * X[1] - Math.sin(p) * z1;
    return { x: 500 + x1 + gauss() * noise, y: 300 + y2 + gauss() * noise };
  });
const YAWS = [-14, -9, -4, 0, 4, 9, 14, 0], PITCHES = [-4, 3, -2, 4, -3, 2, -4, 0];
const scale = scaleFromAssumedCentral(170);
const FACE = { interpupillaryAngleDeg: 0, eyeLineProvenance: "MEASURED" as const, facialMidlineX: 500, dentalMidlineX: 500, headYawDeg: 0 };
const fullCap = { faceInFrame: true, multiView: true, mouthOpenFrame: true, measuredScale: true };

console.log("\n1. the engine's own tests");
ok("dsdRules selfTest", (() => { selfTest(); return true; })());

console.log("\n2. the ground-truth arch is an arch");
{
  const P = (t: number, k: number) => [S[0][pointIndex(t, k)], S[1][pointIndex(t, k)], S[2][pointIndex(t, k)]];
  const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const i = (id: string) => TOOTH_ORDER.indexOf(id as any);
  const midline = d(P(i("t11"), LM.M), P(i("t21"), LM.M));
  ok("the two central mesial contacts coincide", midline < 5, `${midline.toFixed(2)} px apart`);
  // adjacency runs distal of one tooth to mesial of the next, outward from the midline on both sides
  const pairs = [["t21", "t22"], ["t22", "t23"], ["t11", "t12"], ["t12", "t13"]];
  const worst = Math.max(...pairs.map(([a, b]) => d(P(i(a), LM.D), P(i(b), LM.M))));
  ok("every adjacent contact pair is within a few px", worst < 40, `worst ${worst.toFixed(2)} px`);
}

console.log("\n3. no NaN ever reaches the clinician");
for (const [label, face] of [["complete face", FACE], ["no eye line", { ...FACE, interpupillaryAngleDeg: undefined }], ["no face at all", {}]] as [string, any][]) {
  seed = 4242;
  const f0 = proj(0, 0);
  const { obs } = observationFromFusion(fu, f0, face, scale, { basis: "ANATOMICAL" });
  const p: any = proposeDsd(obs);
  const s = plainSummary(p, fullCap);
  const blob = JSON.stringify({ p, s });
  ok(`${label}: no NaN in the proposal or the summary`, !/NaN/.test(blob));
  ok(`${label}: no undefined rendered`, !/undefined/.test(JSON.stringify(s)));
  ok(`${label}: both centrals still drawn`, p.teeth.filter((t: any) => t.status === "PROPOSED").length >= 2);
  if (label !== "complete face") {
    ok(`${label}: the horizontal fallback is declared`, p.assumptions.some((a: string) => /HORIZONTAL by assumption/.test(a)));
    // Changed on Main's instruction at 6:51: an unmeasured eye line must say so and must NOT quote a
    // tilt-sensitivity figure. The earlier assertion demanded that figure; it was wrong.
    ok(`${label}: no tilt-sensitivity figure is quoted for an unmeasured eye line`,
      !p.assumptions.some((a: string) => /worth 0\.\d+ in width\/length/.test(a)) &&
      !p.assumptions.some((a: string) => /3° error/.test(a)));
  }
}

console.log("\n4. the summary states the target it read");
{
  seed = 4242;
  const { obs } = observationFromFusion(fu, proj(0, 0), FACE, scale, { basis: "ANATOMICAL" });
  const s = plainSummary(proposeDsd(obs), fullCap);
  ok("target string comes from RULES", s.drawn[0].includes(`target of ${RULES.centralWL.target.toFixed(2)}`), s.drawn[0]);
  ok("no side-tooth width promise", !s.toUnlock.some(u => /fixes the width of the side teeth/.test(u)));
}

console.log("\n5. a 3D width opens the foreshortening gate, a projected one does not");
{
  seed = 4242;
  const f6 = proj(6, 0);
  const YAWED = { ...FACE, headYawDeg: 6 };
  const frontal: any = proposeDsd(observationFromFusion(fu, f6, YAWED, scale, { basis: "FRONTAL" }).obs);
  const threeD: any = proposeDsd(observationFromFusion(fu, f6, YAWED, scale, { basis: "ANATOMICAL" }).obs);
  const side = ["t12", "t22", "t13", "t23"];
  ok("FRONTAL withholds all four side teeth", frontal.teeth.filter((t: any) => side.includes(t.tooth) && t.status === "PROPOSED").length === 0);
  ok("ANATOMICAL proposes all four", threeD.teeth.filter((t: any) => side.includes(t.tooth) && t.status === "PROPOSED").length === 4);
  ok("the 3D side teeth carry a width reason", threeD.teeth.some((t: any) => /width measured in 3D/.test(t.reason ?? "")));
}

console.log("\n6. a clip with no complete frame fuses; a clip too sparse to solve is refused by name");
{
  seed = 4242;
  const base = YAWS.map((y, i) => proj(y, PITCHES[i]));
  const drop = base.map((f, i) => f.map((p, j) => (j === (i * 3) % 24 ? null : p)));
  // Every capture we get is this clip: one landmark missing in every frame. It used to fuse nothing.
  const solved = fuseViews(drop);
  ok("a clip with no complete frame fuses", solved.usedFrames.length === 8 && solved.missingData === true, `${solved.usedFrames.length} frames`);
  // 5 landmarks per frame cannot seed a pose: that is still a refusal, and it still names what is missing.
  const sparse = base.map(f => f.map((p, j) => (j < 5 ? p : null)));
  throws("a clip too sparse to solve", () => fuseViews(sparse), ["landmarks", "missing"]);
  const mixed = base.map((f, i) => (i < 4 ? f : f.map((p, j) => (j === 5 ? null : p))));
  const r = fuseViews(mixed);
  ok("a clip with some complete frames still uses the complete-frame path", r.usedFrames.length >= 4 && !r.missingData);
}

console.log("\n7. the alarm catches one mis-tracked landmark");
{
  seed = 4242;
  const clean = fuseViews(YAWS.map((y, i) => proj(y, PITCHES[i])));
  ok("clean data is silent", clean.warnings.length === 0, clean.warnings.join(" | "));
  seed = 4242;
  const bad = YAWS.map((y, i) => proj(y, PITCHES[i]));
  const j = pointIndex(2, LM.I);
  bad[3][j] = { x: (bad[3][j] as Pt).x + 20, y: (bad[3][j] as Pt).y };
  const r = fuseViews(bad);
  ok("a 20 px mis-track raises a warning", r.warnings.some(w => /mis-track|off the rank-3/.test(w)), r.warnings.join(" | "));
  ok("and it names the landmark", r.warnings.some(w => new RegExp(`landmark ${r.worstLandmark}`).test(w)));
}

console.log("\n8. a declared plane is not cited as a measured one, and absent noise is not a pass");
{
  seed = 4242;
  const withEye = observationFromFusion(fu, proj(0, 0), FACE, scale, { basis: "ANATOMICAL" }).obs;
  const noEye = { ...withEye, face: { ...withEye.face, interpupillaryAngleDeg: undefined } } as unknown as Observation;
  const a: any = proposeDsd(noEye), b: any = proposeDsd(withEye);
  const cites = (p: any) => p.teeth.filter((t: any) => t.rulesApplied.includes(RULES.incisalPlaneParallelToEyeLine.id)).map((t: any) => t.tooth);
  ok("no eye line: nothing cites the eye-line rule", cites(a).length === 0, cites(a).join(","));
  ok("no eye line: the centrals cite the declared horizontal instead",
    ["t11", "t21"].every(id => a.teeth.find((t: any) => t.tooth === id).rulesApplied.includes(RULES.incisalPlaneHorizontalAssumed.id)));
  ok("eye line present: the centrals still cite the measured rule", cites(b).join(",") === "t11,t21", cites(b).join(","));
  ok("the citations follow the rule applied", !a.citations.some((c: string) => /reference-line protocol/.test(c)));

  // A number in the angle field with nothing saying it was measured is a defaulted zero, not an eye
  // line. It used to print "drawn parallel to it (0.0°)" and a 3-degree sensitivity figure on a frame
  // with no eyes in it at all.
  const defaulted = { ...withEye, face: { ...withEye.face, eyeLineProvenance: undefined } } as unknown as Observation;
  const d: any = proposeDsd(defaulted);
  const eyeLine = (p: any) => p.assumptions.filter((x: string) => /^Eye line/.test(x)).join(" | ");
  ok("an unprovenanced angle is not called a measured eye line",
    /NOT measured/.test(eyeLine(d)) && !/parallel to it/.test(eyeLine(d)), eyeLine(d));
  ok("and no tilt-sensitivity figure is quoted for it",
    !/worth/.test(eyeLine(d)) && !/3° error/.test(eyeLine(d)), eyeLine(d));
  ok("and the centrals cite the declared horizontal, not the measured rule",
    cites(d).length === 0 && ["t11", "t21"].every(id => d.teeth.find((t: any) => t.tooth === id).rulesApplied.includes(RULES.incisalPlaneHorizontalAssumed.id)),
    cites(d).join(","));
  ok("a measured eye line still gets its worth figure", /parallel to it/.test(eyeLine(b)) && /worth/.test(eyeLine(b)), eyeLine(b));

  const nan: any = proposeDsd({ ...withEye, landmarkNoisePx: NaN } as Observation);
  ok("NaN noise claims nothing is below noise",
    !nan.teeth.some((t: any) => t.rulesApplied.includes("edgeDifferenceBelowNoise")));
  ok("NaN noise prints the missing precision",
    footerLines(nan, { ...withEye, landmarkNoisePx: NaN } as Observation).some(l => /noise is not measurable/.test(l.text)));

  const broken: any = proposeDsd({
    ...withEye,
    teeth: { ...withEye.teeth, t11: { ...withEye.teeth.t11!, zenithY: withEye.teeth.t11!.incisalY + 40 } },
  } as Observation);
  const t11 = broken.teeth.find((t: any) => t.tooth === "t11");
  ok("an impossible tooth geometry is refused, not given a proportion",
    t11.status === "INSUFFICIENT_VISUAL_EVIDENCE" && t11.resultingWL === undefined, `${t11.status} ${t11.resultingWL} "${t11.reason}"`);
}

console.log("\n9. an impossible side tooth is refused, not drawn");
{
  seed = 4242;
  const { obs } = observationFromFusion(fu, proj(0, 0), FACE, scale, { basis: "ANATOMICAL" });
  const good: any = proposeDsd(obs);
  ok("the side teeth are drawn when their landmarks are consistent",
    good.teeth.filter((t: any) => ["t12", "t22", "t13", "t23"].includes(t.tooth) && t.status === "PROPOSED").length === 4);
  const broken = { ...obs, teeth: { ...obs.teeth, t12: { ...(obs.teeth.t12 as any), zenithY: (obs.teeth.t12 as any).incisalY + 20 } } };
  const bad: any = proposeDsd(broken);
  const t12 = bad.teeth.find((t: any) => t.tooth === "t12");
  ok("a lateral with its zenith below its edge is refused", t12.status === "INSUFFICIENT_VISUAL_EVIDENCE", t12.status);
  ok("and it is refused for that reason", /zenith is not above the incisal edge/.test(t12.reason ?? ""), t12.reason);
  ok("the other three still draw", bad.teeth.filter((t: any) => ["t22", "t13", "t23"].includes(t.tooth) && t.status === "PROPOSED").length === 3);
}

console.log("\n10. an unchecked midline says so instead of staying silent");
{
  seed = 4242;
  // what a close-up with no face detected actually hands over: the fields exist, their values do not
  const emptyFace = { interpupillaryAngleDeg: undefined, facialMidlineX: undefined, dentalMidlineX: undefined, headYawDeg: undefined } as any;
  const noFace: any = proposeDsd(observationFromFusion(fu, proj(0, 0), emptyFace, scale, { basis: "ANATOMICAL" }).obs);
  ok("the absence is declared", noFace.assumptions.some((a: string) => /midline is NOT compared/.test(a)));
  ok("and no midline finding is invented", !noFace.findings.some((f: any) => /midline/i.test(f.text)));
  const withFace: any = proposeDsd(observationFromFusion(fu, proj(0, 0), FACE, scale, { basis: "ANATOMICAL" }).obs);
  ok("with a face, the declaration is absent", !withFace.assumptions.some((a: string) => /midline is NOT compared/.test(a)));
  // One midline present and the other absent is not "no face in this photograph": say what is missing.
  const halfFace = { ...FACE, facialMidlineX: undefined } as any;
  const half: any = proposeDsd(observationFromFusion(fu, proj(0, 0), halfFace, scale, { basis: "ANATOMICAL" }).obs);
  const decl: string = half.assumptions.find((a: string) => /midline is NOT compared/.test(a)) ?? "";
  ok("a half-known midline is declared as half-known, not as no face",
    /not both known/.test(decl) && !/no face/.test(decl), decl.slice(0, 90));
}

console.log("\n11. the missing-data solve reaches the fully-observed answer, and beats the baseline");
{
  // The fixture is built on the GROUND-TRUTH arch, not on the engine's estimate of it, so the noise
  // draw is the only error in it. 8 frames, 24 landmarks, yaw span 28, pitch span 8, 0.8 px.
  const widthsT: Record<string, number> = { t11: 8.5, t21: 8.5, t12: 6.5, t22: 6.5, t13: 7.5, t23: 7.5 };
  const lensT: Record<string, number> = { t11: 10.5, t21: 10.5, t12: 9, t22: 9, t13: 10, t23: 10 };
  const a0 = 25, b0 = 17;
  const arc = (phi: number) => ({ x: a0 * Math.sin(phi), z: b0 * (1 - Math.cos(phi)), tx: a0 * Math.cos(phi), tz: b0 * Math.sin(phi) });
  const phiAt = (sArc: number) => { let ph = 0, acc = 0; const h = 1e-4; while (acc < sArc) { const p = arc(ph); acc += Math.hypot(p.tx, p.tz) * h; ph += h; } return ph; };
  const truthPts: number[][] = new Array(24);
  for (const side of [1, -1]) {
    let cum = 0;
    for (const id of side === 1 ? ["t21", "t22", "t23"] : ["t11", "t12", "t13"]) {
      const w = widthsT[id], ti = TOOTH_ORDER.indexOf(id as any);
      const ph = phiAt(cum + w / 2), p = arc(ph), tn = Math.hypot(p.tx, p.tz);
      const tx = (side * p.tx) / tn, tz = p.tz / tn, cx = side * p.x, cz = p.z;
      truthPts[pointIndex(ti, LM.M)] = [cx - (w / 2) * tx, 0, cz - (w / 2) * tz];
      truthPts[pointIndex(ti, LM.D)] = [cx + (w / 2) * tx, 0, cz + (w / 2) * tz];
      truthPts[pointIndex(ti, LM.I)] = [cx, lensT[id] / 2, cz];
      truthPts[pointIndex(ti, LM.Z)] = [cx, -lensT[id] / 2, cz];
      cum += w;
    }
  }
  const PX = 20, NOISE = 0.8;
  seed = 4242;
  const projectTruth = (yawDeg: number, pitchDeg: number): (Pt | null)[] => {
    const y = (yawDeg * Math.PI) / 180, p = (pitchDeg * Math.PI) / 180;
    return truthPts.map(X => {
      const x1 = Math.cos(y) * X[0] + Math.sin(y) * X[2], z1 = -Math.sin(y) * X[0] + Math.cos(y) * X[2];
      const y2 = Math.cos(p) * X[1] - Math.sin(p) * z1;
      return { x: 500 + x1 * PX + gauss() * NOISE, y: 300 + y2 * PX + gauss() * NOISE };
    });
  };
  const fullFrames = YAWS.map((y, i) => projectTruth(y, PITCHES[i]));
  let sd = 7;
  const pick = (n: number) => { const out: number[] = []; while (out.length < n) { sd = (sd * 1664525 + 1013904223) >>> 0; const j = sd % 24; if (!out.includes(j)) out.push(j); } return out; };
  const dropped = fullFrames.map((f, i) => { const js = pick(1 + (i % 3)); return f.map((p, j) => (js.includes(j) ? null : p)); });
  ok("no frame is complete", dropped.every(f => f.some(p => p === null)));

  const fuFull = fuseViews(fullFrames);
  const fuMiss = fuseViews(dropped);
  const wOf = (S2: number[][]) => TOOTH_ORDER.map((_, t) => Math.hypot(
    S2[0][pointIndex(t, LM.D)] - S2[0][pointIndex(t, LM.M)],
    S2[1][pointIndex(t, LM.D)] - S2[1][pointIndex(t, LM.M)],
    S2[2][pointIndex(t, LM.D)] - S2[2][pointIndex(t, LM.M)]));
  const wF = wOf(fuFull.S), wM = wOf(fuMiss.S);
  const worstW = Math.max(...TOOTH_ORDER.map((_, t) => Math.abs(wM[t] - wF[t]) / wF[t]));
  ok("recovered widths are within 2% of the fully-observed solution", worstW < 0.02, `worst ${(worstW * 100).toFixed(2)}%`);
  ok("the noise estimate is within 20% of the injected 0.8 px",
    Math.abs(fuMiss.noiseSigmaPx - NOISE) / NOISE < 0.2, `${fuMiss.noiseSigmaPx.toFixed(2)} px`);
  ok("the solve used every frame", fuMiss.usedFrames.length === 8);

  const truthPx = [0, 1, 2].map(k => truthPts.map(p => p[k] * PX));
  const pairErr = (S2: number[][]) => {
    const P = S2[0].length;
    const d = (A: number[][], j: number, k: number) => Math.hypot(A[0][j] - A[0][k], A[1][j] - A[1][k], A[2][j] - A[2][k]);
    let num = 0, den = 0;
    for (let j = 0; j < P; j++) for (let k = j + 1; k < P; k++) { num += d(truthPx, j, k) * d(S2, j, k); den += d(S2, j, k) ** 2; }
    const sc = den > 0 ? num / den : 1;
    let e2 = 0, n = 0;
    for (let j = 0; j < P; j++) for (let k = j + 1; k < P; k++) { e2 += (sc * d(S2, j, k) - d(truthPx, j, k)) ** 2; n++; }
    return Math.sqrt(e2 / n);
  };
  const meanFill = (frames: (Pt | null)[][]) => {
    const P = 24, F = frames.length;
    const mean = Array.from({ length: P }, (_, j) => {
      const v = frames.map(f => f[j]).filter(p => p !== null) as Pt[];
      return { x: v.reduce((s2, p) => s2 + p.x, 0) / v.length, y: v.reduce((s2, p) => s2 + p.y, 0) / v.length };
    });
    const W = frames.map(f => {
      const q = f.map((p, j) => p ?? mean[j]);
      const mx = q.reduce((s2, p) => s2 + p.x, 0) / P, my = q.reduce((s2, p) => s2 + p.y, 0) / P;
      return q.map(p => [p.x - mx, p.y - my]);
    });
    const G = Array.from({ length: P }, () => new Array(P).fill(0));
    for (let j = 0; j < P; j++) for (let k = 0; k < P; k++) for (let f = 0; f < F; f++) G[j][k] += W[f][j][0] * W[f][k][0] + W[f][j][1] * W[f][k][1];
    const Gc = G.map((r: number[]) => r.slice());
    const out: number[][] = [];
    for (let k = 0; k < 3; k++) {
      let v: number[] = new Array(P).fill(1 / Math.sqrt(P));
      for (let it = 0; it < 300; it++) {
        const nv = Gc.map((row: number[]) => row.reduce((s2: number, val: number, j: number) => s2 + val * v[j], 0));
        const nn = Math.hypot(...nv) || 1;
        v = nv.map((x: number) => x / nn);
      }
      let lam = 0;
      for (let i2 = 0; i2 < P; i2++) for (let j2 = 0; j2 < P; j2++) lam += v[i2] * Gc[i2][j2] * v[j2];
      out.push(v.map((x: number) => x * Math.sqrt(Math.max(lam, 0))));
      for (let i2 = 0; i2 < P; i2++) for (let j2 = 0; j2 < P; j2++) Gc[i2][j2] -= lam * v[i2] * v[j2];
    }
    return out;
  };
  const baseErr = pairErr(meanFill(dropped));
  const mine = pairErr(fuMiss.S);
  const floor = pairErr(fuFull.S);
  ok("the solve beats the column-mean rank-3 refit on shape error", mine < baseErr, `new ${mine.toFixed(2)} px vs baseline ${baseErr.toFixed(2)} px`);
  ok("and it lands on the fully-observed shape, not merely closer than the baseline",
    mine <= floor * 1.5 + 0.2, `new ${mine.toFixed(2)} px vs fully-observed ${floor.toFixed(2)} px`);
}

console.log("\n12. a contact never tracked in any frame is declared, and its width withheld");
{
  seed = 4242;
  const fullFrames = YAWS.map((y, i) => proj(y, PITCHES[i]));
  const canine = [pointIndex(0, LM.D), pointIndex(5, LM.D)];       // t13 distal, t23 distal
  const gone = fullFrames.map(f => f.map((p, j) => (canine.includes(j) ? null : p)));
  const fu = fuseViews(gone);
  ok("the never-tracked landmarks are named", JSON.stringify(fu.unobservedLandmarks) === JSON.stringify(canine), JSON.stringify(fu.unobservedLandmarks));
  ok("and the warning says it is a prior, not a measurement",
    fu.warnings.some(w => /never tracked in any frame/.test(w) && /SHAPE PRIOR/.test(w)));
  const g = toothGeometry(fu);
  ok("only the two canines are unmeasured",
    g.filter(t => !t.widthMeasured).map(t => t.id).join(",") === "t13,t23",
    g.filter(t => !t.widthMeasured).map(t => t.id).join(","));

  const { obs } = observationFromFusion(fu, fullFrames[3], FACE as any, scale, { basis: "ANATOMICAL" });
  ok("the bridge refuses to call it a 3D measurement",
    obs.teeth.t13!.widthBasis === "UNMEASURED" && obs.teeth.t11!.widthBasis === "THREE_D",
    `${obs.teeth.t13!.widthBasis}/${obs.teeth.t11!.widthBasis}`);
  const p: any = proposeDsd(obs);
  const t13 = p.teeth.find((t: any) => t.tooth === "t13");
  ok("the canine keeps an edge and gets no proportion",
    t13.status === "PROPOSED" && t13.resultingWL === undefined && /width not measured in this clip/.test(t13.reason), `${t13.status} ${t13.reason}`);
  ok("a tooth whose contacts were tracked still gets its proportion",
    p.teeth.find((t: any) => t.tooth === "t11").status === "PROPOSED");

  // A CENTRAL whose width is a prior: the reference plane is built from that width, so the whole
  // frame loses its level and every other tooth has to say why, not just quietly not propose.
  const centralGone = fullFrames.map(f => f.map((q, j) => (j === pointIndex(2, LM.D) ? null : q)));
  const fuC = fuseViews(centralGone);
  const { obs: obsC } = observationFromFusion(fuC, fullFrames[3], FACE as any, scale, { basis: "ANATOMICAL" });
  ok("the central's width is declared unmeasured", obsC.teeth.t11!.widthBasis === "UNMEASURED", String(obsC.teeth.t11!.widthBasis));
  const pc: any = proposeDsd(obsC);
  const t11c = pc.teeth.find((t: any) => t.tooth === "t11");
  ok("the central gets no proportion and says why",
    t11c.status === "INSUFFICIENT_VISUAL_EVIDENCE" && /width is not measured in this clip/.test(t11c.reason), `${t11c.status} ${t11c.reason}`);
  ok("and the frame declares it has no level to place other edges against",
    pc.teeth.filter((t: any) => t.tooth !== "t11" && t.status !== "PROPOSED").some((t: any) => /no level to place this edge against/.test(t.reason)),
    pc.teeth.map((t: any) => `${t.tooth}:${t.status}`).join(" "));
}


console.log("\n13. one mask under two labels is one measurement, not two");
{
  // The fixture is the real defect: the same pixels come back under two tooth identities, the way
  // the detector returned one lateral as both a lateral and a central on the stills.
  const W = 120, H = 80;
  const rect = (x0: number, w: number) => {
    const m = new Uint8Array(W * H);
    for (let y = 20; y < 50; y++) for (let x = x0; x < x0 + w; x++) m[y * W + x] = 1;
    return m;
  };
  // Two detections of one tooth: 1200 of the smaller mask's 1800 px are inside the larger one, and the
  // smaller one keeps 600 px of its own - enough to become a second tooth if nothing refuses it.
  const big = rect(10, 80), smaller = rect(50, 60);   // x10..89 and x50..109: 1200 of 1800 shared
  const two = teethFromDetections(W, H, [
    { tooth: "t12", mask: smaller, confidence: 0.96 },
    { tooth: "t11", mask: big, confidence: 0.21 },
  ]);
  ok("one mask cannot become two teeth", Object.keys(two.teeth).length === 1, Object.keys(two.teeth).join(","));
  ok("the second identity is refused, and the higher confidence is not what survives",
    two.refused.length === 1 && two.refused[0].tooth === "t12" && two.refused[0].duplicateOf === "t11" &&
    Math.abs(two.refused[0].sharedFraction - 1200 / 1800) < 1e-9,
    `kept ${Object.keys(two.teeth).join(",")} (conf 0.21), refused ${JSON.stringify(two.refused)}`);
  ok("the surviving tooth still carries a real measurement",
    Number.isFinite(two.teeth.t11?.widthPx) && (two.teeth.t11?.widthPx ?? 0) > 0 && two.teeth.t12 === undefined,
    `${two.teeth.t11?.widthPx}`);

  // Two real teeth that touch: their masks meet at the contact. That must not be refused, or the
  // guard would delete a tooth every time two teeth touch.
  const touching = teethFromDetections(W, H, [
    { tooth: "t11", mask: rect(20, 20) },     // x 20..39
    { tooth: "t12", mask: rect(38, 20) },     // x 38..57, two columns shared = 10% of 600
  ]);  ok("two teeth that touch at the contact are both kept",
    Object.keys(touching.teeth).length === 2 && touching.refused.length === 0,
    `${Object.keys(touching.teeth).join(",")} refused ${touching.refused.length}`);

  // The refusal has to reach the clinician as UNMEASURED, not as "not visible".
  const obs: Observation = {
    scale, landmarkNoisePx: 3, face: FACE as any, teeth: { ...two.teeth },
    identityConflicts: two.refused.map(r => ({ tooth: r.tooth, duplicateOf: r.duplicateOf, sharedFraction: r.sharedFraction })),
  };
  const p: any = proposeDsd(obs);
  const t12 = p.teeth.find((t: any) => t.tooth === "t12");
  ok("the refused tooth is UNMEASURED by name, and never called 'not visible'",
    t12.status === "INSUFFICIENT_VISUAL_EVIDENCE" && /same mask/.test(t12.reason) && !/not visible/.test(t12.reason),
    `${t12.status} :: ${t12.reason}`);
  ok("the frame states the identity conflict in its assumptions",
    p.assumptions.some((a: string) => /Identity: t12 and t11 were returned on the same mask/.test(a)),
    p.assumptions.join(" | "));
  const sum = plainSummary(p, fullCap);
  const w = sum.withheld.find(g => g.teeth.includes("t12"));
  ok("the plain summary says the same mask, not 'could not be found'",
    !!w && /same mask/.test(w.why) && !/could not be found/.test(w.why), JSON.stringify(sum.withheld));

  // One tooth's identity conflict must not disturb the rest of the frame.
  seed = 4242;
  const f0 = proj(0, 0);
  const { obs: base } = observationFromFusion(fu, f0, FACE as any, scale, { basis: "ANATOMICAL" });
  const withConflict: Observation = { ...base, identityConflicts: [{ tooth: "t12", duplicateOf: "t11", sharedFraction: 0.93 }] };
  const p2: any = proposeDsd(withConflict);
  ok("the rest of the frame is untouched by one tooth's identity conflict",
    p2.teeth.filter((t: any) => t.status === "PROPOSED" && (t.tooth === "t11" || t.tooth === "t21")).length === 2 &&
    p2.teeth.find((t: any) => t.tooth === "t12").status === "INSUFFICIENT_VISUAL_EVIDENCE",
    p2.teeth.map((t: any) => `${t.tooth}:${t.status}`).join(" "));
}

console.log("\n14. two centrals that disagree on their own length refuse the length and say why");
{
  seed = 4242;
  const { obs: base } = observationFromFusion(fu, proj(0, 0), FACE as any, scale, { basis: "ANATOMICAL" });
  // The numbers the real run reported on image-9cd530f5.jpg: t11 length 87 px width 88, t21 length
  // 110 px width 97, which read as W/L 1.01 and 0.88 and drew both edges onto the lip.
  const real: Observation = {
    ...base,
    teeth: {
      ...base.teeth,
      t11: { ...base.teeth.t11!, widthPx: 88, lengthPx: 87, incisalY: 400, zenithY: 313 },
      t21: { ...base.teeth.t21!, widthPx: 97, lengthPx: 110, incisalY: 400, zenithY: 290 },
    },
  };
  const p: any = proposeDsd(real);
  const c11 = p.teeth.find((t: any) => t.tooth === "t11"), c21 = p.teeth.find((t: any) => t.tooth === "t21");
  ok("no length is stated for either central",
    c11.resultingWL === undefined && c21.resultingWL === undefined && c11.status !== "PROPOSED",
    `${c11.status}/${c21.status}`);
  ok("the disagreement is named with both lengths in px",
    /disagree on their own length by 23 px/.test(c11.reason) && /t11 87/.test(c11.reason) && /t21 110/.test(c11.reason), c11.reason);
  ok("and it is a finding on the drawing, not a silent empty frame",
    p.findings.some((f: any) => f.rule === RULES.centralLengthAgreementMaxRel.id));
  ok("the rest of the frame says it has no level instead of inventing one",
    p.teeth.filter((t: any) => t.tooth === "t12").every((t: any) => t.status !== "PROPOSED" && /no level/.test(t.reason)),
    p.teeth.map((t: any) => `${t.tooth}:${t.status}`).join(" "));
  ok("the footer prints the disagreement",
    footerLines(p, real).some(l => /disagree on their own length/.test(l.text)));

  // Centrals that agree are untouched by the guard.
  seed = 4242;
  const agree = observationFromFusion(fu, proj(0, 0), FACE as any, scale, { basis: "ANATOMICAL" }).obs;
  const pa: any = proposeDsd(agree);
  ok("centrals that agree keep their length",
    pa.teeth.filter((t: any) => t.status === "PROPOSED" && (t.tooth === "t11" || t.tooth === "t21")).length === 2,
    pa.teeth.map((t: any) => `${t.tooth}:${t.status}`).join(" "));
  const rel = Math.abs(agree.teeth.t11!.lengthPx - agree.teeth.t21!.lengthPx) / Math.max(agree.teeth.t11!.lengthPx, agree.teeth.t21!.lengthPx);
  ok("and that frame's disagreement is well inside the guard", rel < RULES.centralLengthAgreementMaxRel.maxRel, `${(rel * 100).toFixed(1)}%`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

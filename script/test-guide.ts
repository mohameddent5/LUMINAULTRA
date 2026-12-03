/** Guided-capture gate and shutter-lock tests. Run with `npm run test:guide`. */
import { laplacianVariance } from "../client/src/lib/captureQuality";
import { headStraight, poseFromMatrix, rollFromEyeLine } from "../client/src/lib/headPose";
import { focusNumbers, FocusPeak, BestFrame, focusScore, resampleLuma, FOCUS_CROP_W, FOCUS_CROP_H, evaluateGuide, GuideSmoother, GateDebounce, MotionTracker, medianOf, type Gate, GuideLock, lumaStats, conditionsOf, conditionsLine, gateChecklist, GUIDE_LIMITS, GUIDE_VERSION, type GuideInput } from "../client/src/lib/captureGuide";
let f = 0; const check = (n: string, ok: boolean) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) f++; };
const pose = (yaw: number, pitch = 0, roll = 0, reliability = 0.95) => ({ yawDeg: yaw, pitchDeg: pitch, rollDeg: roll, reliability, measurementGrade: true, reasons: [] as string[] });
const LIM = { yawDeg: GUIDE_LIMITS.maxYawDeg, pitchDeg: GUIDE_LIMITS.maxPitchDeg, rollDeg: GUIDE_LIMITS.maxRollDeg, agreementDeg: 8 };
const head = (yaw = 0, pitch = 0, roll = 0, target: number | null = null) => headStraight({ matrix: { yawDeg: yaw, pitchDeg: pitch, rollDeg: roll }, landmarkYawDeg: yaw, landmarkRollDeg: roll, limits: LIM, targetYawDeg: target });
const base = (over: Partial<GuideInput> = {}): GuideInput => ({
  pose: pose(0), head: head(), mouthWidth: 0.25, mouthCx: 0.5, mouthCy: 0.5, edge: false, teethShow: 0.25,
  luma: { mean: 130, clippedHigh: 0, clippedLow: 0, leftMean: 132, rightMean: 128 }, sharpness: 200, tenengrad: 5, motion: 3,
  jitterPct: 0.1, widthJitterPct: 1, targetYawDeg: null, ...over,
});
const ok = evaluateGuide(base());
check("a good frame passes every gate and is ready", ok.ready && ok.gates.every((g) => g.pass) && ok.gates.length === 11);
check("checklist lists every gate with its measured value", gateChecklist(ok).length === 11 && gateChecklist(ok).every((c) => c.pass && c.value.length > 0));
check("version tag is recorded", GUIDE_VERSION === "guide-2");
const far = evaluateGuide(base({ mouthWidth: 0.05 }));
check("too far gives Move closer and blocks", !far.ready && /^Move a little closer/.test(far.cue) && far.blocking?.id === "distance");
check("too close gives Move back a little", evaluateGuide(base({ mouthWidth: 0.7 })).cue === "Move back a little");
check("off-centre gives a side cue", /right|left/.test(evaluateGuide(base({ mouthCx: 0.75 })).cue) && /camera/.test(evaluateGuide(base({ mouthCx: 0.75 })).cue));
check("high mouth gives a height cue", /camera/.test(evaluateGuide(base({ mouthCy: 0.9 })).cue));
check("yaw over the limit blocks with a head cue", evaluateGuide(base({ head: head(9) })).blocking?.id === "pose" && !evaluateGuide(base({ head: head(9) })).ready);
check("pitch over its (looser) limit blocks", evaluateGuide(base({ head: head(0, 16) })).blocking?.id === "pose");
check("a few degrees of pitch, which holding a phone forces, is accepted", evaluateGuide(base({ head: head(0, 9) })).ready);
check("roll over the limit blocks", evaluateGuide(base({ head: head(0, 0, 9) })).blocking?.id === "pose");
check("yaw inside the limit passes", evaluateGuide(base({ head: head(GUIDE_LIMITS.maxYawDeg - 0.5) })).ready);
check("a head reading the two pose sources disagree on is refused, not averaged", (() => {
  const h = headStraight({ matrix: { yawDeg: 1, pitchDeg: 1, rollDeg: 0 }, landmarkYawDeg: 14, landmarkRollDeg: 0, limits: LIM });
  const r = evaluateGuide(base({ head: h }));
  return !r.ready && r.blocking?.id === "pose" && /unstable/.test(r.cue);
})());
check("without the mesh pose the landmark reading is used and says so", (() => {
  const h = headStraight({ matrix: null, landmarkYawDeg: 2, landmarkRollDeg: 1, limits: LIM });
  return h.pass && h.source === "landmarks" && /mesh pose unavailable/.test(h.value);
})());
check("poseFromMatrix reads a level face as level", (() => {
  const m = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const p = poseFromMatrix(m)!;
  return Math.abs(p.yawDeg) < 0.01 && Math.abs(p.pitchDeg) < 0.01 && Math.abs(p.rollDeg) < 0.01;
})());
check("poseFromMatrix reads a yawed face as yawed", (() => {
  const a = 12 * Math.PI / 180, c = Math.cos(a), s2 = Math.sin(a);
  const m = [c,0,-s2,0, 0,1,0,0, s2,0,c,0, 0,0,0,1];
  const p = poseFromMatrix(m)!;
  return Math.abs(Math.abs(p.yawDeg) - 12) < 0.5 && Math.abs(p.pitchDeg) < 0.5;
})());
check("poseFromMatrix refuses a short or empty matrix", poseFromMatrix(null) === null && poseFromMatrix([1,2,3]) === null);
check("a level eye line reads as zero roll at any aspect", Math.abs(rollFromEyeLine([{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }] as any, 0.75)!) < 0.01);
check("unreliable pose counts as no face", evaluateGuide(base({ pose: pose(0, 0, 0, 0.2) })).cue === "Face the camera");
check("no pose at all counts as no face", evaluateGuide(base({ pose: null })).blocking?.id === "face");
const turned = evaluateGuide(base({ head: head(10, 0, 0, 10), targetYawDeg: 10 }));
check("session shot at 10 deg passes when the head is at 10 deg", turned.ready);
check("the same head fails a straight-on shot", !evaluateGuide(base({ head: head(10), targetYawDeg: 0 })).ready);
check("target shot too far turned says turn more", /more/.test(evaluateGuide(base({ head: head(0, 0, 0, 10), targetYawDeg: 12 })).cue));
check("dark frame asks for more light", evaluateGuide(base({ luma: { mean: 40, clippedHigh: 0, clippedLow: 0, leftMean: 40, rightMean: 40 } })).blocking?.id === "light");
check("blown highlights are glare", evaluateGuide(base({ luma: { mean: 150, clippedHigh: 0.2, clippedLow: 0, leftMean: 150, rightMean: 150 } })).blocking?.id === "glare");
check("one dark side is a shadow", evaluateGuide(base({ luma: { mean: 130, clippedHigh: 0, clippedLow: 0, leftMean: 190, rightMean: 70 } })).blocking?.id === "shadow");
check("a frame soft by both measures is refused", evaluateGuide(base({ sharpness: 2, tenengrad: 3 })).blocking?.id === "sharp");
check("one focus measure passing is enough (weak Laplacian, strong edges)", evaluateGuide(base({ sharpness: 2, tenengrad: 20 })).ready);
check("one focus measure passing is enough (weak edges, strong Laplacian)", evaluateGuide(base({ sharpness: 20, tenengrad: 2 })).ready);
check("a mouth that moves relative to the face is refused", evaluateGuide(base({ jitterPct: GUIDE_LIMITS.maxJitterPct + 1 })).blocking?.id === "still");
check("a mouth whose width keeps changing is refused", evaluateGuide(base({ widthJitterPct: 9 })).blocking?.id === "still");
check("handheld micro-motion is not treated as movement", evaluateGuide(base({ jitterPct: 0.45, widthJitterPct: 2 })).ready);
check("with no motion samples yet the gate does not block", evaluateGuide(base({ jitterPct: null, widthJitterPct: null })).ready);
check("an unmeasured motion or focus number does not block", evaluateGuide(base({ motion: null, tenengrad: null })).ready);
check("closed lips are refused", evaluateGuide(base({ teethShow: 0.02 })).blocking?.id === "teeth");
check("face against the edge is refused", evaluateGuide(base({ edge: true })).blocking?.id === "frame");
check("cue order is shooting order: distance before light", evaluateGuide(base({ mouthWidth: 0.05, sharpness: 5 })).blocking?.id === "distance");
const L = new GuideLock();
const m = { x: 0.5, y: 0.5 };
check("a single ready frame does not fire", !L.push(true, m, 100, 1000).fire);
let fired = 0, last = { progress: 0, fire: false };
for (let t = 1000; t <= 3000; t += 50) { last = L.push(true, m, 100, t); if (last.fire) { fired++; break; } }
check("steady ready frames fire exactly once after the hold", fired === 1);
check("progress reaches 1 when it fires", last.progress === 1);
const L2 = new GuideLock();
L2.push(true, m, 100, 0); L2.push(true, m, 100, 300);
const paused = L2.push(false, m, 100, 600);
check("a brief dropout pauses the hold instead of throwing it away", paused.progress > 0 && !paused.fire);
check("the hold carries on after a brief dropout", L2.push(true, m, 100, 700).progress > 0);
const L2b = new GuideLock();
L2b.push(true, m, 100, 0); L2b.push(true, m, 100, 300);
let held = { progress: 1, fire: false };
for (let t = 600; t <= 1400; t += 100) held = L2b.push(false, m, 100, t);
check("a dropout longer than the tolerance restarts the hold", held.progress === 0 && !held.fire);
const L5 = new GuideLock();
let firesAfterBlip = 0;
for (let t = 0; t <= 2600; t += 100) { const ready = !(t === 800 || t === 900); if (L5.push(ready, m, 100, t).fire) firesAfterBlip++; }
check("one blip inside the hold still lets the shutter fire", firesAfterBlip === 1);
const L3 = new GuideLock();
let fires = 0;
for (let t = 0; t <= 1200; t += 100) { if (L3.push(true, { x: 0.5 + (t / 100) * 0.1, y: 0.5 }, 100, t).fire) fires++; }
check("a mouth that keeps moving never fires", fires === 0);
const L4 = new GuideLock();
let first = 0;
for (let t = 0; t <= 2000; t += 50) if (L4.push(true, m, 100, t).fire) { first = t; break; }
check("hold is at least the configured window", first >= GUIDE_LIMITS.holdMs);
check("no second fire during the cooldown", !L4.push(true, m, 100, first + 100).fire);
const stats = lumaStats(new Uint8Array([0, 255, 255, 0, 100, 100, 100, 100]), 4, 2);
check("luma mean and clipped shares", stats.mean === 113.75 && stats.clippedHigh === 0.25 && stats.clippedLow === 0.25);
const sides = lumaStats(new Uint8Array([0, 0, 200, 200, 100, 100, 100, 100]), 4, 2);
check("left and right means split the frame", sides.leftMean === 50 && sides.rightMean === 150 && sides.mean === 100);
const c = conditionsOf(base({ pose: pose(2.345, 1, -1) }), new Date("2026-12-01T10:00:00Z"));
check("conditions keep the guide version, time and measured values", c.guide === GUIDE_VERSION && c.at === "2026-12-01T10:00:00.000Z" && c.mouthWidth === 0.25 && c.poseSource === "matrix");
check("conditions line states what was captured", /guide-2/.test(conditionsLine(c)) && /head 0 deg yaw/.test(conditionsLine(c)) && /25% of frame width/.test(conditionsLine(c)) && /focus/.test(conditionsLine(c)));
check("conditions with no pose say n/a rather than a number", /n\/a/.test(conditionsLine(conditionsOf(base({ pose: null, head: null })))));
check("stored head angles are the ones the gate judged, not the mesh proxy", (() => {
  const cc = conditionsOf(base({ pose: pose(7, -20, 3), head: head(1.5, 2, 0.5) }));
  return cc.yawDeg === 1.5 && cc.pitchDeg === 2 && cc.rollDeg === 0.5 && cc.poseSource === "matrix";
})());

// --- synthetic condition sweeps: does the gate react the way it is meant to when the picture changes? ---
// A synthetic mouth area (a bright tooth band with dark gaps), not a photo: this tests the gate's behaviour, not accuracy.
const W = 160, H = 80;
const mouthImg = (bright: number, contrast: number): number[] => {
  const a = new Array<number>(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = bright + (x % 20 < 10 ? contrast : 0);
  return a;
};
const blur3 = (src: number[], passes = 4): number[] => {
  let cur = src;
  for (let pass = 0; pass < passes; pass++) {
    const out = new Array<number>(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < W && yy >= 0 && yy < H) { s += cur[yy * W + xx]; n++; } }
      out[y * W + x] = s / n;
    }
    cur = out;
  }
  return cur;
};
const shadeLeft = (src: number[], k: number) => src.map((v, i) => ((i % W) < W / 2 ? v * k : v));
const specular = (src: number[]) => src.map((v, i) => ((i % W) % 5 === 0 ? 255 : v));
const fromPixels = (px: number[]) => { const f = focusNumbers(px, W, H, null); return evaluateGuide(base({ luma: lumaStats(px, W, H), sharpness: f.sharpness, tenengrad: f.tenengrad, motion: null })); };
const sharpMouth = mouthImg(110, 90);
check("a crisp synthetic mouth passes sharpness and light", fromPixels(sharpMouth).ready);
check("the same mouth blurred is refused as soft", fromPixels(blur3(sharpMouth, 40)).blocking?.id === "sharp");
check("a dark frame is refused as too dark", fromPixels(mouthImg(20, 20)).blocking?.id === "light");
check("a blown frame is refused as too bright", fromPixels(mouthImg(200, 60)).blocking?.id === "light");
check("a blown highlight is refused as glare", fromPixels(specular(sharpMouth)).blocking?.id === "glare");
check("a frame that is simply too bright is refused as brightness, not glare", fromPixels(mouthImg(252, 8)).blocking?.id === "light");
check("one shaded side is refused as uneven light", fromPixels(shadeLeft(sharpMouth, 0.45)).blocking?.id === "shadow");
check("the sharpness measure falls by more than half under blur", laplacianVariance(blur3(sharpMouth, 40), W, H) < laplacianVariance(sharpMouth, W, H) / 2);

// temporal smoothing and hysteresis: the numbers and the dots must not flicker on noise
const sm = new GuideSmoother();
sm.v("motion", 0); const spike = sm.v("motion", 40);
check("smoothing pulls a spike toward the previous value", spike < 20 && spike > 0);
const steady = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0].reduce(() => sm.v("motion", 0), 0);
check("smoothing settles back to a steady value", Math.abs(steady) < 0.5);
check("a non-finite reading passes through instead of poisoning the average", !Number.isFinite(sm.v("motion", NaN)));
check("median ignores a single spike", medianOf([1, 1, 1, 50, 1]) === 1 && medianOf([2, 4]) === 3);
const db = new GateDebounce(4, 2);
const st = (gates: Gate[]) => gates.find((g) => g.id === "still")!.pass;
db.apply(ok.gates);
const blip = db.apply(evaluateGuide(base({ jitterPct: GUIDE_LIMITS.maxJitterPct + 1 })).gates);
check("one bad frame does not flip a passing gate", st(blip) === true);
let after3 = blip;
for (let i = 0; i < 3; i++) after3 = db.apply(evaluateGuide(base({ jitterPct: GUIDE_LIMITS.maxJitterPct + 1 })).gates);
check("a gate that stays bad flips after the debounce", st(after3) === false);
const rec1 = db.apply(ok.gates);
check("one good frame does not flip it straight back", st(rec1) === false);
check("two good frames do", st(db.apply(ok.gates)) === true);
const db2 = new GateDebounce();
const mixed = db2.apply([{ ...ok.gates[0], pass: false }, ...ok.gates.slice(1)]);
check("the first reading sets the state without a delay", mixed[0].pass === false);
// landmark motion: scale-invariant, ignores a fixed offset, follows a real wobble
const tr = new MotionTracker(7);
for (let i = 0; i < 7; i++) tr.push(0.5 + i * 1e-5, 0.5, 0.4, 0.1);
const steadyM = tr.read();
check("a steady mouth reads almost no movement", steadyM.jitterPct! < 0.05 && steadyM.widthPct === 0);
const tr2 = new MotionTracker(7);
for (let i = 0; i < 7; i++) tr2.push(0.5 + (i % 2 ? 0.024 : -0.024), 0.5, 0.4, 0.1);
check("a wobbling mouth reads movement", tr2.read().jitterPct! > GUIDE_LIMITS.maxJitterPct);
const tr3 = new MotionTracker(7);
for (let i = 0; i < 7; i++) tr3.push(0.25 + (i % 2 ? 0.002 : -0.002), 0.25, 0.2, 0.05);
const tr4 = new MotionTracker(7);
for (let i = 0; i < 7; i++) tr4.push(0.5 + (i % 2 ? 0.004 : -0.004), 0.5, 0.4, 0.1);
check("the same wobble reads the same at half the face size (scale-invariant)", Math.abs(tr3.read().jitterPct! - tr4.read().jitterPct!) < 0.02);
const tr5 = new MotionTracker(7);
for (let i = 0; i < 7; i++) tr5.push(0.5, 0.5, 0.4, 0.1 + (i === 3 ? 0.02 : 0));
check("a mouth width that jumps once shows as a width swing", tr5.read().widthPct! > 15);
check("fewer than three samples give no reading", new MotionTracker(7).read().jitterPct === null);
/* ---- the sharpness gate must not depend on the camera's resolution ---- */
// A mouth-like pattern (vertical tooth stripes with a gum gradient) rendered at a given size, so the CONTENT is the
// same at every scale: the stripe period is always a fixed share of the width.
const mouthPattern = (w: number, h: number, blurPx = 0) => {
  const a = new Array<number>(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const stripe = Math.floor((x / w) * 10) % 2 ? 205 : 150; // teeth and the gaps between them
    a[y * w + x] = stripe - 40 * (y / h); // darker toward the gum
  }
  if (blurPx > 0) {
    const b = a.slice();
    const r = Math.round(blurPx);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
        s += a[yy * w + xx]; n++;
      }
      b[y * w + x] = s / n;
    }
    return b;
  }
  return a;
};
const fixed = (w: number, h: number, blurPx = 0) => {
  const rs = resampleLuma(mouthPattern(w, h, blurPx), w, h);
  const f = focusNumbers(rs.luma, rs.width, rs.height, null);
  return f;
};
check("the focus crop has a fixed size", FOCUS_CROP_W === 256 && FOCUS_CROP_H === 170);
const rsId = resampleLuma(mouthPattern(256, 170), 256, 170);
check("resampling to the size it already is changes nothing", Math.abs((rsId.luma[400] as number) - (mouthPattern(256, 170)[400] as number)) < 1e-9);
const flat = resampleLuma(new Array(64 * 48).fill(120), 64, 48);
check("a flat crop stays flat after resampling", flat.luma.every((v) => Math.abs(v - 120) < 1e-6) && flat.width === 256);
// Band-limited content (a sinusoid with a fixed number of cycles across the mouth, plus a gum gradient) is the fair test
// of the resampling step: the same content rendered at any pixel size must measure the same after resampling.
const smooth = (w: number, h: number, blurPx = 0) => {
  const a = new Array<number>(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = 150 + 45 * Math.sin((2 * Math.PI * 8 * x) / w) - 40 * (y / h);
  if (blurPx > 0) {
    const b = a.slice(); const r = Math.round(blurPx);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let t = 0, n = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
        t += a[yy * w + xx]; n++;
      }
      b[y * w + x] = t / n;
    }
    return b;
  }
  return a;
};
const smoothAt = (w: number, h: number) => { const rs = resampleLuma(smooth(w, h), w, h); return focusNumbers(rs.luma, rs.width, rs.height, null); };
const m300 = smoothAt(300, 200), m600 = smoothAt(600, 400), m900 = smoothAt(900, 600);
check("the same content scores the same at 2x and 3x the camera resolution", Math.abs(m300.sharpness - m900.sharpness) / Math.max(1, m900.sharpness) < 0.1 && Math.abs(m600.sharpness - m900.sharpness) / Math.max(1, m900.sharpness) < 0.1,
  `focus ${m300.sharpness.toFixed(2)} / ${m600.sharpness.toFixed(2)} / ${m900.sharpness.toFixed(2)}`);
check("and the edge measure too", Math.abs(m300.tenengrad - m900.tenengrad) / Math.max(1, m900.tenengrad) < 0.1,
  `edges ${m300.tenengrad.toFixed(2)} / ${m600.tenengrad.toFixed(2)} / ${m900.tenengrad.toFixed(2)}`);
// The regression this replaced: measured at the crop's own resolution, the same content falls away as the crop grows.
const rawSmall = focusNumbers(smooth(144, 96), 144, 96, null), rawBig = focusNumbers(smooth(432, 288), 432, 288, null);
check("unresampled, a 3x larger crop of the same content scores far lower (the bug that was fixed)", rawBig.sharpness < rawSmall.sharpness / 3,
  `raw focus ${rawSmall.sharpness.toFixed(2)} at 144 px vs ${rawBig.sharpness.toFixed(2)} at 432 px`);
// A genuinely soft frame: the same content with a much wider blur.
const softAt = (w: number, h: number) => { const rs = resampleLuma(smooth(w, h, Math.round(w / 20)), w, h); return focusNumbers(rs.luma, rs.width, rs.height, null); };
const sharp600 = smoothAt(600, 400), soft600 = softAt(600, 400);
check("a much softer frame of the same content scores far lower", soft600.sharpness < sharp600.sharpness / 2 && soft600.tenengrad < sharp600.tenengrad / 2,
  `focus ${sharp600.sharpness.toFixed(2)} -> ${soft600.sharpness.toFixed(2)}, edges ${sharp600.tenengrad.toFixed(2)} -> ${soft600.tenengrad.toFixed(2)}`);
// The thresholds against the real readings they were set from (three sharp smile photos, and 2 px Gaussian copies):
const sharpGate = (f: { sharpness: number; tenengrad: number }) => evaluateGuide(base({ sharpness: f.sharpness, tenengrad: f.tenengrad })).gates.find((g) => g.id === "sharp")!;
check("his sharpest-to-softest real readings pass the gate", sharpGate({ sharpness: 29.8, tenengrad: 40.8 }).pass && sharpGate({ sharpness: 49.0, tenengrad: 65.7 }).pass);
check("a 2 px blurred copy still passes on the edge measure, the intended leniency", sharpGate({ sharpness: 1.2, tenengrad: 13.7 }).pass);
check("a frame soft on both measures is refused", !sharpGate({ sharpness: 0.9, tenengrad: 5 }).pass);
check("one of the two measures clearing is enough, which is the intended leniency", sharpGate({ sharpness: 2.0, tenengrad: 20.4 }).pass);
check("the gate names both measures and their limits", /of 3/.test(sharpGate({ sharpness: 30, tenengrad: 45 }).value) && /of 8/.test(sharpGate({ sharpness: 30, tenengrad: 45 }).value));
check("a live frame at the bottom of the useful range passes", sharpGate({ sharpness: 3.2, tenengrad: 9 }).pass);
check("a frame with no usable focus reading is still refused", !sharpGate({ sharpness: 0.4, tenengrad: 2 }).pass);
// The peak of the last frames, which is what the gate now sees: live video hunts for focus, so the sharpest recent frame
// is the one a person means by "in focus".
const pk = new FocusPeak(4);
pk.push(0.5, 2); pk.push(1.2, 3); pk.push(0.8, 2.5);
check("the peak keeps the sharpest recent frame, not the newest", pk.read().focus === 1.2 && pk.read().edges === 3);
pk.push(9, 20);
check("a sharp frame raises the reading immediately", pk.read().focus === 9 && pk.read().edges === 20);
for (let i = 0; i < 5; i++) pk.push(0.2, 1);
check("and it ages out of the window", pk.read().focus === 0.2 && pk.read().edges === 1);
pk.push(null, null);
check("missing readings do not enter the window", pk.read().focus === 0.2);
{ const p2 = new FocusPeak(6); p2.push(0.6, 2); p2.push(0.4, 3); p2.push(4.1, 11); const r2 = p2.read(); check("one in-focus frame inside a second of soft ones is enough", sharpGate({ sharpness: r2.focus!, tenengrad: r2.edges! }).pass); }

if (f) { console.log(`guide: ${f} FAILED`); process.exit(1); } else 
// the frame the shutter saves is the frame whose numbers the gate read (sharp, then soft just before capture)
{
  const bf = new BestFrame<string>(10);
  bf.push(1.0, 4, () => "soft0");
  bf.push(30, 50, () => "sharp");
  for (let i = 0; i < 5; i++) bf.push(0.5, 3, () => `soft${i + 1}`);
  const r = bf.read()!;
  check("the buffered frame is the sharp one, not the current soft one", r.payload === "sharp" && r.focus === 30 && r.edges === 50);
  check("its numbers clear the floors", focusScore(r.focus, r.edges) >= 1);
  const bg = new BestFrame<string>(3);
  bg.push(30, 50, () => "sharp");
  for (let i = 0; i < 5; i++) bg.push(0.5, 3, () => `s${i}`);
  const r2 = bg.read()!;
  check("an old sharp frame expires, then the numbers are the current frame's own", r2.payload.startsWith("s") && r2.focus === 0.5 && focusScore(r2.focus, r2.edges) < 1);
  check("a frame clearing only the edges floor ranks as clearing a floor", focusScore(0.1, 9) >= 1 && focusScore(0.1, 3) < 1);
}

console.log("guide: all checks passed");

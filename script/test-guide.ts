/** Guided-capture gate and shutter-lock tests. Run with `npm run test:guide`. */
import { laplacianVariance } from "../client/src/lib/captureQuality";
import { evaluateGuide, GuideLock, lumaStats, conditionsOf, conditionsLine, gateChecklist, GUIDE_LIMITS, GUIDE_VERSION, type GuideInput } from "../client/src/lib/captureGuide";
let f = 0; const check = (n: string, ok: boolean) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) f++; };
const pose = (yaw: number, pitch = 0, roll = 0, reliability = 0.95) => ({ yawDeg: yaw, pitchDeg: pitch, rollDeg: roll, reliability, measurementGrade: true, reasons: [] as string[] });
const base = (over: Partial<GuideInput> = {}): GuideInput => ({
  pose: pose(0), mouthWidth: 0.25, mouthCx: 0.5, mouthCy: 0.5, edge: false, teethShow: 0.25,
  luma: { mean: 130, clippedHigh: 0, clippedLow: 0, leftMean: 132, rightMean: 128 }, sharpness: 200, targetYawDeg: null, ...over,
});
const ok = evaluateGuide(base());
check("a good frame passes every gate and is ready", ok.ready && ok.gates.every((g) => g.pass) && ok.gates.length === 10);
check("checklist lists every gate", gateChecklist(ok).length === 10 && gateChecklist(ok).every((c) => c.pass));
check("version tag is recorded", GUIDE_VERSION === "guide-1");
const far = evaluateGuide(base({ mouthWidth: 0.05 }));
check("too far gives Move closer and blocks", !far.ready && far.cue === "Move closer" && far.blocking?.id === "distance");
check("too close gives Move back a little", evaluateGuide(base({ mouthWidth: 0.7 })).cue === "Move back a little");
check("off-centre gives a side cue", /right|left/.test(evaluateGuide(base({ mouthCx: 0.75 })).cue) && /camera/.test(evaluateGuide(base({ mouthCx: 0.75 })).cue));
check("high mouth gives a height cue", /camera/.test(evaluateGuide(base({ mouthCy: 0.9 })).cue));
check("yaw over the limit blocks with a head cue", evaluateGuide(base({ pose: pose(9) })).blocking?.id === "pose" && !evaluateGuide(base({ pose: pose(9) })).ready);
check("roll over the limit blocks", evaluateGuide(base({ pose: pose(0, 0, 9) })).blocking?.id === "pose");
check("yaw inside the limit passes", evaluateGuide(base({ pose: pose(GUIDE_LIMITS.maxYawDeg - 0.5) })).ready);
check("unreliable pose counts as no face", evaluateGuide(base({ pose: pose(0, 0, 0, 0.2) })).cue === "Face the camera");
check("no pose at all counts as no face", evaluateGuide(base({ pose: null })).blocking?.id === "face");
const turned = evaluateGuide(base({ pose: pose(10), targetYawDeg: 10 }));
check("session shot at 10 deg passes when the head is at 10 deg", turned.ready);
check("the same head fails a straight-on shot", !evaluateGuide(base({ pose: pose(10), targetYawDeg: 0 })).ready);
check("target shot too far turned says turn more", /more/.test(evaluateGuide(base({ pose: pose(2), targetYawDeg: 10 })).cue));
check("dark frame asks for more light", evaluateGuide(base({ luma: { mean: 40, clippedHigh: 0, clippedLow: 0, leftMean: 40, rightMean: 40 } })).blocking?.id === "light");
check("blown highlights are glare", evaluateGuide(base({ luma: { mean: 150, clippedHigh: 0.2, clippedLow: 0, leftMean: 150, rightMean: 150 } })).blocking?.id === "glare");
check("one dark side is a shadow", evaluateGuide(base({ luma: { mean: 130, clippedHigh: 0, clippedLow: 0, leftMean: 190, rightMean: 70 } })).blocking?.id === "shadow");
check("soft frame is refused", evaluateGuide(base({ sharpness: 20 })).blocking?.id === "sharp");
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
const afterFail = L2.push(false, m, 100, 600);
check("a failing gate resets the hold", afterFail.progress === 0 && !L2.push(true, m, 100, 700).fire);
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
check("conditions keep the guide version, time and measured values", c.guide === GUIDE_VERSION && c.at === "2026-12-01T10:00:00.000Z" && c.yawDeg === 2.35 && c.mouthWidth === 0.25);
check("conditions line states what was captured", /guide-1/.test(conditionsLine(c)) && /head 2.35 deg yaw/.test(conditionsLine(c)) && /25% of frame width/.test(conditionsLine(c)));
check("conditions with no pose say n/a rather than a number", /n\/a/.test(conditionsLine(conditionsOf(base({ pose: null })))));

// --- synthetic condition sweeps: does the gate react the way it is meant to when the picture changes? ---
// A synthetic mouth area (a bright tooth band with dark gaps), not a photo: this tests the gate's behaviour, not accuracy.
const W = 160, H = 80;
const mouthImg = (bright: number, contrast: number): number[] => {
  const a = new Array<number>(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = bright + (x % 20 < 10 ? contrast : 0);
  return a;
};
const blur3 = (src: number[]): number[] => {
  let cur = src;
  for (let pass = 0; pass < 4; pass++) {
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
const fromPixels = (px: number[]) => evaluateGuide(base({ luma: lumaStats(px, W, H), sharpness: laplacianVariance(px, W, H) }));
const sharpMouth = mouthImg(110, 90);
check("a crisp synthetic mouth passes sharpness and light", fromPixels(sharpMouth).ready);
check("the same mouth blurred is refused as soft", fromPixels(blur3(sharpMouth)).blocking?.id === "sharp");
check("a dark frame is refused as too dark", fromPixels(mouthImg(20, 20)).blocking?.id === "light");
check("a blown frame is refused as too bright", fromPixels(mouthImg(200, 60)).blocking?.id === "light");
check("a blown highlight is refused as glare", fromPixels(specular(sharpMouth)).blocking?.id === "glare");
check("a frame that is simply too bright is refused as brightness, not glare", fromPixels(mouthImg(252, 8)).blocking?.id === "light");
check("one shaded side is refused as uneven light", fromPixels(shadeLeft(sharpMouth, 0.45)).blocking?.id === "shadow");
check("the sharpness measure falls by more than half under blur", laplacianVariance(blur3(sharpMouth), W, H) < laplacianVariance(sharpMouth, W, H) / 2);

if (f) { console.log(`guide: ${f} FAILED`); process.exit(1); } else console.log("guide: all checks passed");

/**
 * Guided, locked capture (Dec 1 direction from Mohamed).
 *
 * The shutter stays locked until every capture condition holds for a short steady window, then fires by itself.
 * The point is repeatability: if every analysed photo was taken at nearly the same distance, pose and lighting,
 * the numbers between sessions have less room to move. It narrows the conditions. It does NOT make two captures
 * give identical numbers, and nothing here is allowed to say that.
 *
 * Every limit below is our own engineering choice, picked to be tight enough to be worth something and loose
 * enough that a person can actually hold still inside it. They are not clinical thresholds and they were not
 * tuned on the locked set. `GUIDE_VERSION` is stored with each capture so a later change to a limit is visible
 * in the stored record rather than silently rewriting old captures.
 *
 * The face mesh gives pose (yaw/pitch/roll) and geometry (mouth width, centring). Lighting, glare, shadow and
 * sharpness come from the pixels of the mouth area of the same frozen frame, so the conditions stored with a
 * capture describe exactly the frame that was captured.
 */
import type { PoseEstimate } from "./poseDepth";
import type { HeadStraight } from "./headPose";
import { laplacianVariance } from "./captureQuality";

export const GUIDE_VERSION = "guide-2";

export const GUIDE_LIMITS = {
  /** Largest head rotation accepted, degrees. Tighter than the 10 deg measurement-grade limit because the guide's job is to remove variation.
   * 5 -> 8 (guide-2): his Dec 2 guided attempt was locked out at -5.02 deg and the photo he then took by hand still read 8 teeth;
   * a gate that refuses a usable frame over 0.02 deg is friction, not repeatability. 8 stays well inside the 10 deg grade. */
  maxYawDeg: 8,
  /** Pitch is judged more loosely than yaw: the measurement grade allows 10, and holding a phone forces some pitch. */
  maxPitchDeg: 14,
  maxRollDeg: 6,
  /** Mouth outer width as a share of the frame width: the distance band. */
  minMouthWidth: 0.12,
  /** Mouth width in pixels of the captured frame: below this the tooth model has too little detail (a 288 px mouth gave 13 px teeth). Capped at 45% of the frame width so small frames can still pass. */
  minMouthPx: 300,
  maxMouthWidth: 0.5,
  /** Mouth centre must sit inside this band of the frame. */
  maxCentreOffsetX: 0.12,
  minMouthCentreY: 0.25,
  maxMouthCentreY: 0.75,
  /** Mean luma of the mouth area (0-255). */
  minMeanLuma: 70,
  maxMeanLuma: 195,
  /** Share of mouth-area pixels at the very top of the range (glare) and at the very bottom (crushed shadow). */
  maxClippedHigh: 0.01,
  maxClippedLow: 0.02,
  /** Allowed left/right brightness difference across the mouth, as a share of the mean (shadow on one side). */
  maxSideAsymmetry: 0.25,
  /**
   * Sharpness. Two measures on the mouth crop: Laplacian variance and Tenengrad gradient energy, both normalised by
   * mean luma squared (x1000) so exposure does not move them. ONE of the two passing is enough, so a device where one
   * measure behaves oddly is not locked out.
   *
   * Both are measured on the crop RESAMPLED to a fixed FOCUS_CROP_W x FOCUS_CROP_H, never at the camera's own
   * resolution. Dividing by mean luma squared removes exposure but not scale: the same mouth read 10 to 20 times lower
   * on a 1920 px frame than on a 640 px one, because more pixels per edge means a smaller second difference per pixel.
   * Measured on one sharp photo of a mouth, crop 144 px wide read 9.69 / 29.85 and the same content at 432 px wide read
   * 0.36 / 4.38. That is why a 1080p camera with a small mouth in frame failed this gate on every frame.
   *
   * The value the gate sees is the BEST of the last ten frames, not the current frame and not an average: live video
   * hunts for focus, so a single sharp frame inside a second of soft ones is exactly the frame a person means by "in
   * focus". Averaging (the EMA used for the cues) dragged the reading down and refused frames that were fine.
   *
   * Set on still photos and blurred copies of them, then relaxed after live use: sharp stills read 29.8 to 49.0 focus and
   * 40.8 to 65.7 edges at the fixed crop size, a 2 px blur 1.2 to 2.0 and 13.7 to 20.4. Live frames sit below the stills
   * (compression, autofocus hunting, hand motion), and at 8 / 18 the gate still refused them, so the floor is now 3 and
   * 8: on live frames the edge measure is the one that carries, and a frame has to be badly soft to fail both. Still a
   * working calibration from one mouth, not a validated one.
   */
  minSharpness: 3,
  minTenengrad: 8,
  /**
   * "Holding still", measured on the face landmarks, not on pixels. Handheld selfie video always has tiny motion and
   * compression noise; a whole-frame difference sees both (and the background, and auto-exposure), so it never settles.
   * What matters is whether the mouth moved relative to the face: the mouth centre's mean deviation from its median over
   * the last half second, as a percentage of the face width, and the swing in mouth width as a percentage of itself.
   * Both are scale-invariant, so distance from the camera does not change them.
   * 0.6 -> 1.0 after his 3rd phone file: over 54 guide frames this gate failed on 28 (52%) and blocked first on 11, while the
   * sharp gate failed on none, and his one automatic capture passed at 0.38 and a near miss read 0.56. Real blur is still
   * caught by the sharp gate on the saved frame; the hold timer (1.2 s, 6 frames) and the pose gates are unchanged.
   * 1.5 -> 3 (guide-2): his Dec 2 attempt sat at 2.71% with the shutter locked, and the hand-taken frame was sharp enough
   * for a full 8-tooth reading. The still gate is a proxy for motion blur; the sharp gate plus the best-of-ten buffer catch
   * real blur, so the proxy now only blocks a genuinely unsteady hold.
   */
  maxJitterPct: 3,
  maxWidthJitterPct: 3,
  /** Diagnostic only (not a gate): the pixel frame-to-frame change, kept in the stored record. */
  maxMotion: 12,
  /** Inner lip opening as a share of inner mouth width: the lips must be parted and the teeth showing. */
  minTeethShow: 0.1,
  /** Pose reliability below this means the mesh is not tracking well enough to trust the gates. */
  minPoseReliability: 0.5,
  /** How long every gate must hold before the shutter fires, milliseconds. */
  holdMs: 1200,
  /** Minimum number of passing frames inside that window. */
  minHoldFrames: 6,
  /** Largest mouth movement between passing frames, as a share of face width, before the hold restarts. */
  maxJitter: 0.02,
} as const;

export type GateId = "face" | "frame" | "distance" | "centre" | "pose" | "light" | "glare" | "shadow" | "still" | "sharp" | "teeth";
export interface Gate { id: GateId; label: string; pass: boolean; cue: string | null; /** The measured value against the limit, for the debug readout. */ value: string }
export interface MouthLuma { mean: number; clippedHigh: number; clippedLow: number; leftMean: number; rightMean: number }
export interface GuideInput {
  pose: PoseEstimate | null;
  /** Combined head-straight reading (matrix pose cross-checked against the mesh); null when neither is available. */
  head?: HeadStraight | null;
  /** Outer mouth width as a share of frame width. */
  mouthWidth: number;
  /** Frame width in pixels, for the pixel-size floor on the mouth. */
  frameW?: number;
  /** Mouth centre, 0..1 of the frame. */
  mouthCx: number;
  mouthCy: number;
  /** Any tracked face point is against the frame edge. */
  edge: boolean;
  /** Inner lip opening / inner mouth width. */
  teethShow: number;
  luma: MouthLuma | null;
  /** Laplacian variance of the mouth crop, normalised by mean luma squared and scaled by 1000. */
  sharpness: number | null;
  /** Tenengrad gradient energy of the same crop, normalised the same way. */
  tenengrad?: number | null;
  /** Diagnostic only: mean absolute frame-to-frame change of the mouth crop (x1000). Not gated. */
  motion?: number | null;
  /** Mouth centre jitter over the last half second, percent of face width. */
  jitterPct?: number | null;
  /** Swing in mouth width over the same window, percent of the median width. */
  widthJitterPct?: number | null;
  /** Session mode: the head turn this shot is meant to be taken at, degrees. null = straight on. */
  targetYawDeg?: number | null;
}
export interface GuideResult { gates: Gate[]; ready: boolean; cue: string; blocking: Gate | null }

const G = (id: GateId, label: string, pass: boolean, cue: string | null, value = ""): Gate => ({ id, label, pass, cue, value });
/**
 * Still enough: the mouth has not moved relative to the face over the last half second. Landmark-based, so handheld
 * micro-motion and video noise do not count, and scale-invariant, so it does not depend on the distance.
 */
function stillOk(inp: GuideInput): boolean {
  const L = GUIDE_LIMITS;
  const j = inp.jitterPct, w = inp.widthJitterPct;
  if (j === null || j === undefined) return true; // not enough samples yet: do not block on a missing reading
  return j <= L.maxJitterPct && (w === null || w === undefined || w <= L.maxWidthJitterPct);
}
function stillValue(inp: GuideInput): string {
  const L = GUIDE_LIMITS;
  const j = inp.jitterPct, w = inp.widthJitterPct;
  if (j === null || j === undefined) return "not measured yet";
  return `mouth moved ${fx(j, 2)}% of face width (max ${L.maxJitterPct}%), width swing ${fx(w ?? 0, 1)}% (max ${L.maxWidthJitterPct}%)`;
}

/**
 * Sharp enough: two independent focus measures, and one of them passing is enough. A frame has to fail both to be
 * refused, so a device where one measure behaves oddly is not locked out. Calibrated on real frames: a sharp photo
 * reads focus 24.2 / edges 28.9, a low-resolution video 2.9 / 10.6, a still frame 8.2 / 9.8, a blurred copy of the
 * sharp photo 0.3 / 4.3 (the only one that fails both).
 */
function sharpOk(inp: GuideInput): boolean {
  const L = GUIDE_LIMITS;
  const hasS = inp.sharpness !== null && inp.sharpness !== undefined && Number.isFinite(inp.sharpness);
  const hasT = inp.tenengrad !== null && inp.tenengrad !== undefined && Number.isFinite(inp.tenengrad);
  if (!hasS && !hasT) return false;
  return (hasS && (inp.sharpness as number) >= L.minSharpness) || (hasT && (inp.tenengrad as number) >= L.minTenengrad);
}
const fx = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "n/a" : v.toFixed(d));

/** Evaluate every gate. `cue` is the single instruction to show, taken from the first failing gate in shooting order. */
export function evaluateGuide(inp: GuideInput): GuideResult {
  const L = GUIDE_LIMITS;
  const p = inp.pose;
  const poseOk = !!p && p.reliability >= L.minPoseReliability;
  const target = inp.targetYawDeg ?? null;
  const head = inp.head ?? null;
  const yaw = head ? head.yawDeg : p ? p.yawDeg : NaN;
  const yawErr = target === null ? yaw : yaw - target;
  const headOk = !!head && head.pass && (target === null || Math.abs(yawErr) <= L.maxYawDeg);
  const headCue = !poseOk ? "Face the camera"
    : !head ? "Face the camera"
    : head.reason === "the two pose readings disagree" ? "Hold still, the head reading is unstable"
    : Math.abs(yawErr) > L.maxYawDeg ? (target === null ? "Face the camera straight on" : Math.abs(yaw) < Math.abs(target) ? "Turn your head a little more" : "Turn your head back toward the camera")
    : head.reason === "roll" ? "Level your head"
    : head.reason === "pitch" ? "Raise the phone to your eye level" : "Keep your chin level";
  const gates: Gate[] = [
    G("face", "Face found", poseOk, "Face the camera", p ? `reliability ${fx(p.reliability, 2)} of ${L.minPoseReliability}` : "no face"),
    G("frame", "Whole face in frame", !inp.edge, "Keep your whole face in view", inp.edge ? "a face point is against the frame edge" : "all face points inside the frame"),
    G("distance", "Distance", inp.mouthWidth >= Math.max(L.minMouthWidth, inp.frameW ? Math.min(L.minMouthPx, 0.45 * inp.frameW) / inp.frameW : 0) && inp.mouthWidth <= L.maxMouthWidth,
      inp.mouthWidth < L.maxMouthWidth * 0.6 ? "Move a little closer, until your smile fills more of the screen" : "Move back a little",
      `mouth ${Math.round(inp.mouthWidth * 100)}% of frame width${inp.frameW ? `, ${Math.round(inp.mouthWidth * inp.frameW)} px (min ${Math.round(Math.min(L.minMouthPx, 0.45 * inp.frameW))})` : ` (${Math.round(L.minMouthWidth * 100)}-${Math.round(L.maxMouthWidth * 100)}%)`}`),
    G("centre", "Centred", Math.abs(inp.mouthCx - 0.5) <= L.maxCentreOffsetX && inp.mouthCy >= L.minMouthCentreY && inp.mouthCy <= L.maxMouthCentreY,
      inp.mouthCx - 0.5 > L.maxCentreOffsetX ? "Move the camera to your right" : inp.mouthCx - 0.5 < -L.maxCentreOffsetX ? "Move the camera to your left"
        : inp.mouthCy < L.minMouthCentreY ? "Raise the camera to mouth height" : "Lower the camera to mouth height",
      `x ${Math.round((inp.mouthCx - 0.5) * 100)}% from middle (+/-${Math.round(L.maxCentreOffsetX * 100)}), y ${Math.round(inp.mouthCy * 100)}% (${Math.round(L.minMouthCentreY * 100)}-${Math.round(L.maxMouthCentreY * 100)})`),
    G("pose", "Head straight", headOk, headCue,
      head ? `${head.value}${target !== null ? `, target ${target} deg` : ""}${head.source === "landmarks" ? " (mesh pose unavailable)" : ""}` : "no pose reading"),
    G("light", "Brightness", !!inp.luma && inp.luma.mean >= L.minMeanLuma && inp.luma.mean <= L.maxMeanLuma,
      !inp.luma ? "More light" : inp.luma.mean < L.minMeanLuma ? "More light" : "Less light or move away from the lamp",
      inp.luma ? `mean ${Math.round(inp.luma.mean)} of 255 (${L.minMeanLuma}-${L.maxMeanLuma})` : "not measured"),
    G("glare", "Glare and crushed shadow", !!inp.luma && inp.luma.clippedHigh <= L.maxClippedHigh && inp.luma.clippedLow <= L.maxClippedLow,
      !inp.luma ? "More light" : inp.luma.clippedHigh > L.maxClippedHigh ? "Glare on the teeth, tilt the light away" : "Lift the shadow, more light from the front",
      inp.luma ? `glare ${fx(inp.luma.clippedHigh * 100, 1)}% (max ${fx(L.maxClippedHigh * 100, 0)}%), black ${fx(inp.luma.clippedLow * 100, 1)}% (max ${fx(L.maxClippedLow * 100, 0)}%)` : "not measured"),
    G("shadow", "Even light", !!inp.luma && inp.luma.mean > 1 && Math.abs(inp.luma.leftMean - inp.luma.rightMean) / inp.luma.mean <= L.maxSideAsymmetry,
      !inp.luma ? "More light" : "Light one side evenly, one side is in shadow",
      inp.luma && inp.luma.mean > 1 ? `side difference ${Math.round((Math.abs(inp.luma.leftMean - inp.luma.rightMean) / inp.luma.mean) * 100)}% (max ${Math.round(L.maxSideAsymmetry * 100)}%)` : "not measured"),
    G("still", "Holding still", stillOk(inp), "Hold still", stillValue(inp)),
    G("sharp", "Sharp", sharpOk(inp), "Hold still, the photo is soft",
      `focus ${fx(inp.sharpness)} of ${L.minSharpness}, edges ${fx(inp.tenengrad, 2)} of ${L.minTenengrad} (one of the two is enough)`),
    G("teeth", "Teeth showing", inp.teethShow >= L.minTeethShow, "Smile and show your teeth", `opening ${Math.round(inp.teethShow * 100)}% of the inner mouth (min ${Math.round(L.minTeethShow * 100)}%)`),
  ];
  const blocking = gates.find((g) => !g.pass) ?? null;
  return { gates, ready: !blocking, cue: blocking?.cue ?? "Hold still", blocking };
}

/** One line per gate for the on-screen checklist. */
export function gateChecklist(r: GuideResult): { label: string; pass: boolean; value: string }[] {
  return r.gates.map((g) => ({ label: g.label, pass: g.pass, value: g.value }));
}

/**
 * Smooths the per-frame numbers before they reach the gates. One raw frame is noisy (sensor noise, compression, a
 * landmark that jumps), and a gate fed raw numbers flickers: the cue and the dots jump between states many times a
 * second. An exponential moving average over a few frames removes the noise and still follows a real change within
 * about a third of a second.
 */
/** The best of the last N frames of one or more named measures. Live video hunts for focus; the gate should see the
 * sharpest recent frame, not the current one and not an average of a second of frames. */
export class FocusPeak {
  private f: number[] = [];
  private e: number[] = [];
  constructor(private n = 10) {}
  push(focus: number | null | undefined, edges: number | null | undefined) {
    if (typeof focus === "number" && Number.isFinite(focus)) { this.f.push(focus); if (this.f.length > this.n) this.f.shift(); }
    if (typeof edges === "number" && Number.isFinite(edges)) { this.e.push(edges); if (this.e.length > this.n) this.e.shift(); }
  }
  read(): { focus: number | null; edges: number | null } {
    return { focus: this.f.length ? Math.max(...this.f) : null, edges: this.e.length ? Math.max(...this.e) : null };
  }
  reset() { this.f = []; this.e = []; }
}

/**
 * The sharpest recent frame together with the frame itself. The sharp gate used to read the best number of the last
 * ten frames while the shutter saved the current frame, so the photo could be a soft one and the report would still
 * quote the sharp number. Here the numbers and the payload (the frame, its landmarks) always belong together: the gate
 * reads the numbers of the buffered frame and the shutter saves that frame. A frame replaces the best when it scores at
 * least as well, or when the best is older than `n` frames. The score is the better of the two measures against their
 * own floors, so a frame that clears either floor ranks above one that clears neither.
 */
export function focusScore(focus: number | null | undefined, edges: number | null | undefined): number {
  const a = typeof focus === "number" && Number.isFinite(focus) ? focus / GUIDE_LIMITS.minSharpness : -1;
  const b = typeof edges === "number" && Number.isFinite(edges) ? edges / GUIDE_LIMITS.minTenengrad : -1;
  return Math.max(a, b);
}
export class BestFrame<T> {
  private best: { focus: number | null; edges: number | null; score: number; age: number; payload: T } | null = null;
  constructor(private n = 10) {}
  /** `make` runs only when this frame becomes the best, so the (large) frame copy is not made every tick. */
  push(focus: number | null | undefined, edges: number | null | undefined, make: () => T): void {
    const score = focusScore(focus, edges);
    const f = typeof focus === "number" && Number.isFinite(focus) ? focus : null;
    const e = typeof edges === "number" && Number.isFinite(edges) ? edges : null;
    if (!this.best || this.best.age >= this.n || score >= this.best.score) this.best = { focus: f, edges: e, score, age: 0, payload: make() };
    else this.best.age += 1;
  }
  read(): { focus: number | null; edges: number | null; payload: T } | null {
    return this.best ? { focus: this.best.focus, edges: this.best.edges, payload: this.best.payload } : null;
  }
  reset() { this.best = null; }
}

export class GuideSmoother {
  private prev = new Map<string, number>();
  constructor(private alpha = 0.4) {}
  /** Smoothed value for one named input. Non-finite values pass through untouched. */
  v(key: string, x: number): number {
    if (!Number.isFinite(x)) return x;
    const p = this.prev.get(key);
    const y = p === undefined ? x : p + this.alpha * (x - p);
    this.prev.set(key, y);
    return y;
  }
  reset() { this.prev.clear(); }
}

/** Median of a short window, used for the frame-to-frame change where a single spike must not matter. */
export function medianOf(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Hysteresis in time: a gate that is passing only starts failing after `kBad` consecutive failing readings, and a
 * failing gate only starts passing after `kGood` consecutive passing ones. That is what stops a one-frame blip from
 * moving the dots, the cue or the shutter, while a real change still lands in about a third of a second.
 */
export class GateDebounce {
  private st = new Map<GateId, { pass: boolean; bad: number; good: number }>();
  constructor(private kBad = 4, private kGood = 2) {}
  apply(gates: Gate[]): Gate[] {
    return gates.map((g) => {
      const s = this.st.get(g.id) ?? { pass: g.pass, bad: 0, good: 0 };
      if (g.pass) {
        s.good++; s.bad = 0;
        if (!s.pass && s.good >= this.kGood) s.pass = true;
      } else {
        s.bad++; s.good = 0;
        if (s.pass && s.bad >= this.kBad) s.pass = false;
      }
      this.st.set(g.id, s);
      return s.pass === g.pass ? g : { ...g, pass: s.pass };
    });
  }
  reset() { this.st.clear(); }
}

/**
 * The shutter lock. Fires only after every gate has passed continuously for `holdMs` and at least `minHoldFrames`
 * frames, with the mouth not moving more than `maxJitter` of the face width between passing frames.
 */
export class GuideLock {
  private since = 0;
  private frames = 0;
  private prev: { x: number; y: number } | null = null;
  private cooldownUntil = 0;
  private badSince = 0;
  /** 0..1 progress of the steady window, for the on-screen ring. */
  push(ready: boolean, mouth: { x: number; y: number } | null, faceW: number, now: number, dropoutMs = 400): { progress: number; fire: boolean } {
    const L = GUIDE_LIMITS;
    if (now < this.cooldownUntil) return { progress: 0, fire: false };
    if (!mouth) { this.reset(); this.badSince = 0; return { progress: 0, fire: false }; }
    if (!ready) {
      // a brief dropout pauses the hold instead of throwing it away; only a real failure restarts it
      if (!this.badSince) this.badSince = now;
      if (now - this.badSince > dropoutMs) { this.reset(); this.badSince = 0; return { progress: 0, fire: false }; }
      return { progress: this.since ? Math.min(1, (now - this.since) / L.holdMs) : 0, fire: false };
    }
    this.badSince = 0;
    const jitter = this.prev ? Math.hypot(mouth.x - this.prev.x, mouth.y - this.prev.y) / Math.max(1e-6, faceW) : 0;
    this.prev = mouth;
    if (jitter > L.maxJitter) { this.since = now; this.frames = 1; return { progress: 0, fire: false }; }
    if (!this.since) { this.since = now; this.frames = 1; return { progress: 0, fire: false }; }
    this.frames++;
    const held = now - this.since;
    const progress = Math.min(1, held / L.holdMs);
    if (held >= L.holdMs && this.frames >= L.minHoldFrames) {
      this.reset();
      this.cooldownUntil = now + 1500;
      return { progress: 1, fire: true };
    }
    return { progress, fire: false };
  }
  reset() { this.since = 0; this.frames = 0; this.prev = null; }
}

/** What is stored with a capture so repeatability can be reported later. */
export interface CaptureConditions {
  guide: string;
  at: string;
  /** True when the person took the photo before every condition held. The values below are then the real readings at
   * that moment, and the report says the photo was not taken under the guide. */
  notUnderGuide?: boolean;
  /** Diagnostics for the dentist's own device: per gate, in how many guide frames it failed and how often it was the first blocker, plus the gates failing at the moment of capture. */
  gateTally?: { frames: number; gates: Record<string, { failed: number; firstBlocker: number }>; failingNow: { id: string; value: string }[]; poseReasons?: Record<string, number> };
  /** Head angles as the gate judged them: the landmarker's own transform when it was available. */
  yawDeg: number | null;
  pitchDeg: number | null;
  rollDeg: number | null;
  /** Where the head angles came from, and how far the two independent readings were apart. */
  poseSource?: "matrix" | "landmarks";
  poseGapDeg?: number | null;
  poseReliability: number | null;
  mouthWidth: number;
  mouthCx: number;
  mouthCy: number;
  meanLuma: number | null;
  clippedHigh: number | null;
  clippedLow: number | null;
  sideAsymmetry: number | null;
  /** Focus measures as the gate judged them (normalised, x1000). */
  sharpness: number | null;
  tenengrad?: number | null;
  motion?: number | null;
  /** Landmark motion over the last half second, as the gate judged it. */
  jitterPct?: number | null;
  widthJitterPct?: number | null;
  teethShow: number;
  targetYawDeg: number | null;
  sessionShot: string | null;
  /** Resolution of the photo the report was measured on, and whether it is the camera's own still or the preview frame. */
  capturePx?: string;
  captureSource?: "still" | "frame";
}
export function conditionsOf(inp: GuideInput, at = new Date()): CaptureConditions {
  const p = inp.pose;
  const h = inp.head ?? null;
  const useMatrix = !!h && h.source === "matrix";
  return {
    guide: GUIDE_VERSION, at: at.toISOString(),
    yawDeg: h ? round(h.yawDeg) : p ? round(p.yawDeg) : null,
    pitchDeg: h ? round(h.pitchDeg) : p ? round(p.pitchDeg) : null,
    rollDeg: h ? round(h.rollDeg) : p ? round(p.rollDeg) : null,
    poseSource: h ? h.source : undefined,
    poseGapDeg: h ? (h.disagreementDeg === null ? null : round(h.disagreementDeg)) : null,
    poseReliability: p ? round(p.reliability) : null,
    mouthWidth: round(inp.mouthWidth), mouthCx: round(inp.mouthCx), mouthCy: round(inp.mouthCy),
    meanLuma: inp.luma ? round(inp.luma.mean) : null, clippedHigh: inp.luma ? round(inp.luma.clippedHigh, 4) : null,
    clippedLow: inp.luma ? round(inp.luma.clippedLow, 4) : null,
    sideAsymmetry: inp.luma && inp.luma.mean > 1 ? round(Math.abs(inp.luma.leftMean - inp.luma.rightMean) / inp.luma.mean) : null,
    sharpness: inp.sharpness === null ? null : round(inp.sharpness),
    tenengrad: inp.tenengrad === null || inp.tenengrad === undefined ? null : round(inp.tenengrad),
    motion: inp.motion === null || inp.motion === undefined ? null : round(inp.motion),
    jitterPct: inp.jitterPct === null || inp.jitterPct === undefined ? null : round(inp.jitterPct),
    widthJitterPct: inp.widthJitterPct === null || inp.widthJitterPct === undefined ? null : round(inp.widthJitterPct),
    teethShow: round(inp.teethShow),
    targetYawDeg: inp.targetYawDeg ?? null, sessionShot: null,
  };
}
const round = (x: number, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : 0);

/** One line describing a capture's conditions, for the report and the archive. */
export function conditionsLine(c: CaptureConditions): string {
  const n = (v: number | null | undefined, u = "") => (v === null || v === undefined ? "n/a" : `${v}${u}`);
  return `${c.notUnderGuide ? "Taken before every condition held, so not a guided capture. " : ""}Captured under the guide (${c.guide}): head ${n(c.yawDeg, " deg yaw")}, ${n(c.pitchDeg, " deg pitch")}, ${n(c.rollDeg, " deg roll")}${c.poseSource === "landmarks" ? " (mesh pose unavailable, from the face landmarks)" : ""}; mouth ${Math.round(c.mouthWidth * 100)}% of frame width; brightness ${n(c.meanLuma)} of 255, side difference ${n(c.sideAsymmetry === null ? null : Math.round(c.sideAsymmetry * 100), "%")}; focus ${n(c.sharpness)} (edge energy ${n(c.tenengrad)}, mouth movement ${n(c.jitterPct)}% of face width, width swing ${n(c.widthJitterPct)}%); teeth showing ${Math.round(c.teethShow * 100)}% of the inner mouth${c.capturePx ? `; photo ${c.capturePx}${c.captureSource === "still" ? " (the camera's own still)" : " (preview frame: this browser exposed no still capture)"}` : ""}.`;
}

/** Share of the mouth-area pixels that are luma, split left/right, with the clipped shares. Pure, so it is testable. */
export function lumaStats(pixels: ArrayLike<number>, width: number, height: number): MouthLuma {
  const n = width * height;
  if (!n) return { mean: 0, clippedHigh: 0, clippedLow: 0, leftMean: 0, rightMean: 0 };
  let sum = 0, hi = 0, lo = 0, ls = 0, lc = 0, rs = 0, rc = 0;
  const half = width / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const v = pixels[y * width + x] ?? 0;
    sum += v;
    if (v >= 250) hi++;
    if (v <= 5) lo++;
    if (x < half) { ls += v; lc++; } else { rs += v; rc++; }
  }
  return { mean: sum / n, clippedHigh: hi / n, clippedLow: lo / n, leftMean: lc ? ls / lc : 0, rightMean: rc ? rs / rc : 0 };
}

/** Tenengrad gradient energy: mean of gx^2 + gy^2 over the interior. Raw units; normalise with `focusNumbers`. */
export function gradientEnergy(lum: ArrayLike<number>, width: number, height: number): number {
  const w = Math.floor(width), h = Math.floor(height);
  if (w < 3 || h < 3 || lum.length < w * h) return 0;
  let s = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = (lum[i + 1] as number) - (lum[i - 1] as number);
    const gy = (lum[i + w] as number) - (lum[i - w] as number);
    s += gx * gx + gy * gy; n++;
  }
  return n ? s / n : 0;
}

/** Mean absolute difference between two same-sized luma arrays, for the "holding still" gate. */
export function meanAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs((a[i] as number) - (b[i] as number));
  return s / n;
}

/** Size the mouth crop is resampled to before the focus measures, so they do not depend on the camera's resolution. */
export const FOCUS_CROP_W = 256;
export const FOCUS_CROP_H = 170;

/**
 * Bilinear resample of a luma plane to a fixed size. The focus measures are only comparable at a fixed number of pixels
 * per tooth, so the crop is always taken to this size before they run (see minSharpness above for the measurement).
 */
export function resampleLuma(lum: ArrayLike<number>, width: number, height: number, tw = FOCUS_CROP_W, th = FOCUS_CROP_H): { luma: number[]; width: number; height: number } {
  const w = Math.floor(width), h = Math.floor(height);
  const out = new Array<number>(Math.max(1, tw) * Math.max(1, th));
  if (w < 2 || h < 2 || lum.length < w * h) return { luma: out.fill(0), width: tw, height: th };
  for (let y = 0; y < th; y++) {
    const sy = ((y + 0.5) * h) / th - 0.5;
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(sy)));
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < tw; x++) {
      const sx = ((x + 0.5) * w) / tw - 0.5;
      const x0 = Math.max(0, Math.min(w - 1, Math.floor(sx)));
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const a = (lum[y0 * w + x0] as number) * (1 - fx) + (lum[y0 * w + x1] as number) * fx;
      const b = (lum[y1 * w + x0] as number) * (1 - fx) + (lum[y1 * w + x1] as number) * fx;
      out[y * tw + x] = a * (1 - fy) + b * fy;
    }
  }
  return { luma: out, width: tw, height: th };
}

/**
 * The three focus numbers the guide uses, all scaled by 1000 and divided by mean luma squared, so they do not change
 * when the exposure or the crop size changes. `motion` needs the previous crop and is null on the first frame.
 */
export function focusNumbers(lum: ArrayLike<number>, width: number, height: number, prev: ArrayLike<number> | null): { mean: number; sharpness: number; tenengrad: number; motion: number | null } {
  const w = Math.floor(width), h = Math.floor(height);
  let sum = 0; const n = Math.min(lum.length, w * h);
  for (let i = 0; i < n; i++) sum += lum[i] as number;
  const mean = n ? sum / n : 0;
  const norm = Math.max(1, mean * mean);
  const lap = laplacianVariance(lum, w, h);
  return {
    mean,
    sharpness: (1000 * lap) / norm,
    tenengrad: (1000 * gradientEnergy(lum, w, h)) / norm,
    motion: prev && prev.length === lum.length ? (1000 * meanAbsDiff(lum, prev)) / Math.max(1, mean) : null,
  };
}

/**
 * Landmark motion over a short window: how far the mouth centre wandered, relative to the face, and how much the mouth
 * width changed. Percent of face width, so it is the same at any distance and on any camera resolution.
 */
export class MotionTracker {
  private buf: { x: number; y: number; w: number }[] = [];
  constructor(private maxSamples = 7) {}
  /** Add one sample. `faceW` is the face width in the same normalised units as x/y, so the ratio is scale-free. */
  push(x: number, y: number, faceW: number, mouthW: number): void {
    if (![x, y, faceW, mouthW].every(Number.isFinite) || !(faceW > 1e-6)) return;
    this.buf.push({ x: x / faceW, y: y / faceW, w: mouthW });
    if (this.buf.length > this.maxSamples) this.buf.shift();
  }
  reset() { this.buf = []; }
  get n() { return this.buf.length; }
  read(): { jitterPct: number | null; widthPct: number | null } {
    if (this.buf.length < 3) return { jitterPct: null, widthPct: null };
    const mx = medianOf(this.buf.map((b) => b.x));
    const my = medianOf(this.buf.map((b) => b.y));
    const dev = this.buf.map((b) => Math.hypot(b.x - mx, b.y - my));
    const jitterPct = (dev.reduce((a, b) => a + b, 0) / dev.length) * 100;
    const ws = this.buf.map((b) => b.w);
    const wMed = medianOf(ws);
    const widthPct = wMed > 1e-6 ? ((Math.max(...ws) - Math.min(...ws)) / wMed) * 100 : 0;
    return { jitterPct, widthPct };
  }
}

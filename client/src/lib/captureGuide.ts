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

export const GUIDE_VERSION = "guide-1";

export const GUIDE_LIMITS = {
  /** Largest head rotation accepted, degrees. Tighter than the 10 deg measurement-grade limit because the guide's job is to remove variation. */
  maxYawDeg: 5,
  maxPitchDeg: 6,
  maxRollDeg: 6,
  /** Mouth outer width as a share of the frame width: the distance band. */
  minMouthWidth: 0.12,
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
  maxSideAsymmetry: 0.18,
  /** Laplacian variance of the mouth area, measured on a crop 320 px wide. Soft frames are refused. */
  minSharpness: 60,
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

export type GateId = "face" | "frame" | "distance" | "centre" | "pose" | "light" | "glare" | "shadow" | "sharp" | "teeth";
export interface Gate { id: GateId; label: string; pass: boolean; cue: string | null }
export interface MouthLuma { mean: number; clippedHigh: number; clippedLow: number; leftMean: number; rightMean: number }
export interface GuideInput {
  pose: PoseEstimate | null;
  /** Outer mouth width as a share of frame width. */
  mouthWidth: number;
  /** Mouth centre, 0..1 of the frame. */
  mouthCx: number;
  mouthCy: number;
  /** Any tracked face point is against the frame edge. */
  edge: boolean;
  /** Inner lip opening / inner mouth width. */
  teethShow: number;
  luma: MouthLuma | null;
  /** Laplacian variance of the mouth crop at 320 px wide. */
  sharpness: number | null;
  /** Session mode: the head turn this shot is meant to be taken at, degrees. null = straight on. */
  targetYawDeg?: number | null;
}
export interface GuideResult { gates: Gate[]; ready: boolean; cue: string; blocking: Gate | null }

const G = (id: GateId, label: string, pass: boolean, cue: string | null): Gate => ({ id, label, pass, cue });

/** Evaluate every gate. `cue` is the single instruction to show, taken from the first failing gate in shooting order. */
export function evaluateGuide(inp: GuideInput): GuideResult {
  const L = GUIDE_LIMITS;
  const p = inp.pose;
  const poseOk = !!p && p.reliability >= L.minPoseReliability;
  const yawLimit = L.maxYawDeg;
  const target = inp.targetYawDeg ?? null;
  const yawErr = p ? (target === null ? p.yawDeg : p.yawDeg - target) : NaN;
  const gates: Gate[] = [
    G("face", "Face found", poseOk, "Face the camera"),
    G("frame", "Whole face in frame", !inp.edge, "Keep your whole face in view"),
    G("distance", "Distance", inp.mouthWidth >= L.minMouthWidth && inp.mouthWidth <= L.maxMouthWidth,
      inp.mouthWidth < L.minMouthWidth ? "Move closer" : "Move back a little"),
    G("centre", "Centred", Math.abs(inp.mouthCx - 0.5) <= L.maxCentreOffsetX && inp.mouthCy >= L.minMouthCentreY && inp.mouthCy <= L.maxMouthCentreY,
      inp.mouthCx - 0.5 > L.maxCentreOffsetX ? "Move the camera to your right" : inp.mouthCx - 0.5 < -L.maxCentreOffsetX ? "Move the camera to your left"
        : inp.mouthCy < L.minMouthCentreY ? "Raise the camera to mouth height" : "Lower the camera to mouth height"),
    G("pose", "Head straight", poseOk && Math.abs(yawErr) <= yawLimit && Math.abs(p!.pitchDeg) <= L.maxPitchDeg && Math.abs(p!.rollDeg) <= L.maxRollDeg,
      !poseOk ? "Face the camera"
        : Math.abs(yawErr) > yawLimit ? (target === null ? "Face the camera straight on"
          : Math.abs(p!.yawDeg) < Math.abs(target) ? "Turn your head a little more" : "Turn your head back toward the camera")
        : Math.abs(p!.rollDeg) > L.maxRollDeg ? "Level your head" : "Keep your chin level"),
    G("light", "Brightness", !!inp.luma && inp.luma.mean >= L.minMeanLuma && inp.luma.mean <= L.maxMeanLuma,
      !inp.luma ? "More light" : inp.luma.mean < L.minMeanLuma ? "More light" : "Less light or move away from the lamp"),
    G("glare", "Glare and crushed shadow", !!inp.luma && inp.luma.clippedHigh <= L.maxClippedHigh && inp.luma.clippedLow <= L.maxClippedLow,
      !inp.luma ? "More light" : inp.luma.clippedHigh > L.maxClippedHigh ? "Glare on the teeth, tilt the light away" : "Lift the shadow, more light from the front"),
    G("shadow", "Even light", !!inp.luma && inp.luma.mean > 1 && Math.abs(inp.luma.leftMean - inp.luma.rightMean) / inp.luma.mean <= L.maxSideAsymmetry,
      !inp.luma ? "More light" : "Light one side evenly, one side is in shadow"),
    G("sharp", "Sharp", inp.sharpness !== null && inp.sharpness >= L.minSharpness, "Hold still, the photo is soft"),
    G("teeth", "Teeth showing", inp.teethShow >= L.minTeethShow, "Smile and show your teeth"),
  ];
  const blocking = gates.find((g) => !g.pass) ?? null;
  return { gates, ready: !blocking, cue: blocking?.cue ?? "Hold still", blocking };
}

/** One line per gate for the on-screen checklist. */
export function gateChecklist(r: GuideResult): { label: string; pass: boolean }[] {
  return r.gates.map((g) => ({ label: g.label, pass: g.pass }));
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
  /** 0..1 progress of the steady window, for the on-screen ring. */
  push(ready: boolean, mouth: { x: number; y: number } | null, faceW: number, now: number): { progress: number; fire: boolean } {
    const L = GUIDE_LIMITS;
    if (now < this.cooldownUntil) return { progress: 0, fire: false };
    if (!ready || !mouth) { this.reset(); return { progress: 0, fire: false }; }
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
  yawDeg: number | null;
  pitchDeg: number | null;
  rollDeg: number | null;
  poseReliability: number | null;
  mouthWidth: number;
  mouthCx: number;
  mouthCy: number;
  meanLuma: number | null;
  clippedHigh: number | null;
  clippedLow: number | null;
  sideAsymmetry: number | null;
  sharpness: number | null;
  teethShow: number;
  targetYawDeg: number | null;
  sessionShot: string | null;
}
export function conditionsOf(inp: GuideInput, at = new Date()): CaptureConditions {
  const p = inp.pose;
  return {
    guide: GUIDE_VERSION, at: at.toISOString(),
    yawDeg: p ? round(p.yawDeg) : null, pitchDeg: p ? round(p.pitchDeg) : null, rollDeg: p ? round(p.rollDeg) : null,
    poseReliability: p ? round(p.reliability) : null,
    mouthWidth: round(inp.mouthWidth), mouthCx: round(inp.mouthCx), mouthCy: round(inp.mouthCy),
    meanLuma: inp.luma ? round(inp.luma.mean) : null, clippedHigh: inp.luma ? round(inp.luma.clippedHigh, 4) : null,
    clippedLow: inp.luma ? round(inp.luma.clippedLow, 4) : null,
    sideAsymmetry: inp.luma && inp.luma.mean > 1 ? round(Math.abs(inp.luma.leftMean - inp.luma.rightMean) / inp.luma.mean) : null,
    sharpness: inp.sharpness === null ? null : round(inp.sharpness),
    teethShow: round(inp.teethShow),
    targetYawDeg: inp.targetYawDeg ?? null, sessionShot: null,
  };
}
const round = (x: number, d = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : 0);

/** One line describing a capture's conditions, for the report and the archive. */
export function conditionsLine(c: CaptureConditions): string {
  const n = (v: number | null, u = "") => (v === null ? "n/a" : `${v}${u}`);
  return `Captured under the guide (${c.guide}): head ${n(c.yawDeg, " deg yaw")}, ${n(c.pitchDeg, " deg pitch")}, ${n(c.rollDeg, " deg roll")}; mouth ${Math.round(c.mouthWidth * 100)}% of frame width; brightness ${n(c.meanLuma)} of 255, side difference ${n(c.sideAsymmetry === null ? null : Math.round(c.sideAsymmetry * 100), "%")}; sharpness ${n(c.sharpness)}; teeth showing ${Math.round(c.teethShow * 100)}% of the inner mouth.`;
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

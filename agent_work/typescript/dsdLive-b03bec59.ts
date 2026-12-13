/**
 * dsdLive.ts — the live capture path: his live_measure.js, in this tree, with its thresholds and its words
 * unchanged. The product shape it brings: refuse the FRAME and coach the person until the frame is good,
 * then ACCUMULATE across frames instead of trusting one photograph.
 *
 * The detector is injected. Nothing here imports a landmark model, and nothing here needs one to be tested:
 * every rule below is exercised on synthetic landmarks and a synthetic detect().
 *
 * Source: his live_measure.js (2026-12-11), read verbatim. The numbers are his: yaw 10 deg, roll 8 deg,
 * mouth opening 15% of its width, mouth width 150 px, 600 px upscale, window 30 frames, need 15, IQR within
 * 6% of the ratio. The four sentences a person sees are his, word for word.
 */

export type Pt = { x: number; y: number };
export type Lm = { x: number; y: number; z: number };
export type Frame = { data: Uint8ClampedArray; width: number; height: number };
export type ToothPoints = [Pt, Pt, Pt, Pt]; // margin (gum side), incisal edge, mesial, distal
export type DetectResult =
  | { ok: true; teeth: Record<string, ToothPoints>; warnings?: string[] }
  | { ok: false; reason: string; teeth?: Record<string, ToothPoints>; warnings?: string[] };
export type Detect = (im: { data: Uint8ClampedArray; width: number; height: number }) => DetectResult;

/** MediaPipe FaceMesh inner-lip ring, in order (his constant, unchanged). */
export const INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

/**
 * The capture gates, declared as a table so the page and the code quote one source. `words` is what the
 * person is told; a refusal that tells someone what to do is worth more than one that names a missing margin.
 */
export const CAPTURE_GATES = {
  landmarks: { need: 468, words: "Look at the camera", source: "his live_measure.js: fewer than 468 mesh points is no face" },
  yaw: { maxDeg: 10, words: "Face the camera straight on", source: "his live_measure.js, declared" },
  roll: { maxDeg: 8, words: "Keep your head level", source: "his live_measure.js, declared" },
  opening: { minFractionOfWidth: 0.15, words: "Smile wide with teeth slightly apart", source: "his live_measure.js, declared" },
  mouthWidth: { minPx: 150, words: "Move closer", source: "his live_measure.js: under 150 px the crop cannot resolve a margin" },
  detect: { words: "Show more of your upper teeth", source: "his live_measure.js, when the reader finds nothing in the crop" },
  lip: { words: "Lift your upper lip: smile bigger to show the gums", source: "his live_measure.js: more than half the teeth have their gum margin under the lip" },
  hold: { words: "Hold still", source: "his live_measure.js: accumulating, not yet settled" },
  done: { words: "Done", source: "his live_measure.js: both centrals locked" },
} as const;

export type CaptureCode = "NO_FACE" | "YAW" | "ROLL" | "OPENING" | "MOUTH_WIDTH" | "DETECT" | "LIP" | "HOLD" | "DONE";

export interface ToothState {
  /** Median width/length over the accumulated frames. Null until at least one frame measured this tooth. */
  ratio: number | null;
  /** Millimetres from the iris estimate. INFERRED, never measured: the iris sits deeper than the teeth. */
  widthMm: number | null;
  lengthMm: number | null;
  /** Frames that contributed a length for this tooth (a frame whose margin was under the lip contributes none). */
  frames: number;
  /** Interquartile range of the ratio, as a fraction of the ratio itself. Null with fewer than two frames. */
  spread: number | null;
  /** The lock: at least `need` frames and a spread within `spread` of the ratio. One frame is never locked. */
  locked: boolean;
}

export interface LiveOut {
  /** The sentence the person sees. */
  message: string;
  code: CaptureCode;
  teeth: Record<string, ToothState>;
  /** Set when the frame was refused for a capture reason: the page prints this, not a margin failure. */
  guidance?: string;
}

export interface LiveOpts {
  window?: number; need?: number; spread?: number; maxYaw?: number; maxRoll?: number;
}

interface Reading { width: number; length: number | null; mmPerPx: number | null }

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const iqr = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(0.75 * (s.length - 1))] - s[Math.floor(0.25 * (s.length - 1))];
};
const inside = (poly: Pt[], x: number, y: number): boolean => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

export function createLiveMeasure(detect: Detect, opts: LiveOpts = {}) {
  const window = opts.window ?? 30, need = opts.need ?? 15, spread = opts.spread ?? 0.06;
  const maxYaw = opts.maxYaw ?? CAPTURE_GATES.yaw.maxDeg, maxRoll = opts.maxRoll ?? CAPTURE_GATES.roll.maxDeg;
  const history: Record<string, Reading[]> = {};

  function summary(): Record<string, ToothState> {
    const out: Record<string, ToothState> = {};
    for (const [fdi, h] of Object.entries(history)) {
      const lengths = h.filter(m => m.length !== null);
      const ratios = lengths.map(m => m.width / (m.length as number));
      const ratio = ratios.length ? median(ratios) : null;
      const mm = h.filter(m => m.mmPerPx !== null).map(m => m.width * (m.mmPerPx as number));
      const mmL = lengths.filter(m => m.mmPerPx !== null).map(m => (m.length as number) * (m.mmPerPx as number));
      const spreadNow = ratios.length >= 2 && ratio ? iqr(ratios) / ratio : null;
      out[fdi] = {
        ratio,
        widthMm: mm.length ? median(mm) : null,
        lengthMm: mmL.length ? median(mmL) : null,
        frames: ratios.length,
        spread: spreadNow,
        locked: ratio !== null && ratios.length >= need && spreadNow !== null && spreadNow <= spread,
      };
    }
    return out;
  }

  function push(frame: Frame, lm: Lm[] | null): LiveOut {
    const say = (code: CaptureCode, message: string, guidance = true): LiveOut =>
      ({ message, code, teeth: summary(), ...(guidance ? { guidance: message } : {}) });

    if (!lm || lm.length < CAPTURE_GATES.landmarks.need) return say("NO_FACE", CAPTURE_GATES.landmarks.words);
    const W = frame.width, H = frame.height;
    const P = (i: number): Pt & { z: number } => ({ x: lm[i].x * W, y: lm[i].y * H, z: lm[i].z * W });
    const le = P(33), re = P(263), cl = P(234), cr = P(454);
    const deg = 180 / Math.PI;
    if (Math.abs(Math.atan2(cr.z - cl.z, cr.x - cl.x) * deg) > maxYaw) return say("YAW", CAPTURE_GATES.yaw.words);
    if (Math.abs(Math.atan2(re.y - le.y, re.x - le.x) * deg) > maxRoll) return say("ROLL", CAPTURE_GATES.roll.words);

    const lip = INNER_LIP.map(P);
    const xs = lip.map(p => p.x), ys = lip.map(p => p.y);
    const mw = Math.max(...xs) - Math.min(...xs), mh = Math.max(...ys) - Math.min(...ys);
    if (mh / mw < CAPTURE_GATES.opening.minFractionOfWidth) return say("OPENING", CAPTURE_GATES.opening.words);
    if (mw < CAPTURE_GATES.mouthWidth.minPx) return say("MOUTH_WIDTH", CAPTURE_GATES.mouthWidth.words);

    // Crop the mouth, upscale to 600 px wide, black out everything outside the inner lips.
    const x0 = Math.min(...xs) - 0.05 * mw, y0 = Math.min(...ys) - 0.25 * mh;
    const cw = 1.1 * mw, ch = 1.5 * mh, k = 600 / cw, w = 600, h = Math.round(ch * k);
    const poly = lip.map(p => ({ x: (p.x - x0) * k, y: (p.y - y0) * k }));
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4; data[o + 3] = 255;
      if (!inside(poly, x + 0.5, y + 0.5)) continue;
      const sx = Math.min(W - 1, Math.max(0, x0 + x / k)), sy = Math.min(H - 1, Math.max(0, y0 + y / k));
      const ax = Math.floor(sx), ay = Math.floor(sy);
      const bx = Math.min(W - 1, ax + 1), by = Math.min(H - 1, ay + 1), fx = sx - ax, fy = sy - ay;
      for (let c = 0; c < 3; c++) {
        const at = (px: number, py: number) => frame.data[(py * W + px) * 4 + c];
        data[o + c] = (at(ax, ay) * (1 - fx) + at(bx, ay) * fx) * (1 - fy) + (at(ax, by) * (1 - fx) + at(bx, by) * fx) * fy;
      }
    }
    const res = detect({ data, width: w, height: h });
    if (!res.ok) return say("DETECT", CAPTURE_GATES.detect.words);

    // Millimetres from the iris (about 11.7 mm). His estimate, and an INFERRED one: the iris sits deeper
    // than the teeth, so this never becomes a measured millimetre on the page.
    let mmPerPx: number | null = null;
    if (lm.length >= 478) {
      const d = (a: number, b: number) => Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y);
      mmPerPx = 11.7 / ((d(469, 471) + d(474, 476)) / 2);
    }
    let hidden = 0;
    const found = Object.keys(res.teeth).length;
    for (const [fdi, [margin, edge, mesial, distal]] of Object.entries(res.teeth)) {
      const covered = !inside(poly, margin.x, margin.y - 4); // lip, not gum, just above the tooth
      if (covered) hidden++;
      const list = history[fdi] || (history[fdi] = []);
      list.push({ width: Math.abs(distal.x - mesial.x) / k, length: covered ? null : (edge.y - margin.y) / k, mmPerPx });
      if (list.length > window) list.shift();
    }
    if (hidden > found / 2) return say("LIP", CAPTURE_GATES.lip.words);
    const t = summary();
    const locked = t["11"]?.locked && t["21"]?.locked;
    return locked ? say("DONE", CAPTURE_GATES.done.words, false) : say("HOLD", CAPTURE_GATES.hold.words, false);
  }
  return { push, reset: () => { for (const k of Object.keys(history)) delete history[k]; } };
}

/**
 * THE PRIOR RULE, written down as his order 3 asks.
 *
 * A mouth prior outranks a whole-image reader, always. auto_detect is a pure-JS Otsu-on-a* reader with no
 * prior: on a wide frame with a beard it locks onto the wrong region, which is what his reader did this
 * morning before we handed it the detector's masks. So:
 *   - a face is in the frame  -> the face mesh gives the mouth region, and only that region is measured;
 *   - no face, but the detector's masks exist -> the masks give the region;
 *   - neither -> refuse. Never fall back to a whole-image search.
 */
export type RegionSource = "FACE_MESH" | "DETECTOR_MASKS";
export type PriorChoice = { source: RegionSource } | { source: null; reason: string };

export function chooseRegionSource(face: { present: boolean }, masks: { present: boolean }): PriorChoice {
  if (face.present) return { source: "FACE_MESH" };
  if (masks.present) return { source: "DETECTOR_MASKS" };
  return {
    source: null,
    reason: "no mouth prior: no face in the frame and no detector masks, so there is no region to measure. " +
      "A whole-image reader (auto_detect) is not used here: on a wide frame with a beard it locks onto the wrong region.",
  };
}

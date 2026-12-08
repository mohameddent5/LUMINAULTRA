/**
 * Live face tracking for the camera screen. Light work only: one face-mesh pass per video frame,
 * no tooth reading. Draws the lips, midline, eye line and an idealised upper-six design inside
 * the mouth opening, and decides when the smile is ready to capture.
 *
 * The drawn teeth are a template (red 75% width ratio, W/H 78%) fitted to the mouth opening,
 * not a trace of the real teeth. The real tooth reading runs later, on the captured frame only.
 */
const BASE = import.meta.env.BASE_URL;
// Self-hosted: no CDN dependency, works on slow or filtered mobile networks and offline after the first load.
const MP_WASM = `${BASE}mediapipe/wasm`;
const MP_MODEL = `${BASE}mediapipe/face_landmarker.task`;

export type LM = { x: number; y: number; z?: number }[];
type P = { x: number; y: number };

const OUTER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const INNER_UP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const INNER_LO = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

let sdkP: Promise<any> | null = null;

/**
 * The three face-tracking files (about 13 MB raw, 6.7 MB on the wire) are fetched by us, so the page can show
 * real progress, and kept in the browser's Cache API so the second visit starts at once. MediaPipe then
 * reads them from memory (blob URLs and a model buffer): nothing is downloaded twice.
 */
const FACE_FILES = [
  { key: "loader", url: `${MP_WASM}/vision_wasm_internal.js`, size: 209826, type: "text/javascript" },
  { key: "wasm", url: `${MP_WASM}/vision_wasm_internal.wasm`, size: 9423986, type: "application/wasm" },
  { key: "model", url: MP_MODEL, size: 3758596, type: "application/octet-stream" },
] as const;
import { downloadKept } from "./modelStore";
import { DECLARED_SCALE_SHORT, DECLARED_SCALE_SHORT_MARGIN, apertureSplit, designFromRefs, mouthRefs } from "./anchorOutline";
const FACE_CACHE = "lu-face-v1";
const FACE_TOTAL = FACE_FILES.reduce((n, f) => n + f.size, 0);
let faceBytes = 0;
let faceDone = false;
const faceSubs = new Set<(pct: number) => void>();
const tellFace = () => faceSubs.forEach((cb) => cb(faceDone ? 100 : Math.min(99, Math.round((faceBytes / FACE_TOTAL) * 100))));
/** Subscribe to face-tracking load progress (0 to 100). Returns an unsubscribe function. */
export function onFaceProgress(cb: (pct: number) => void): () => void {
  faceSubs.add(cb); cb(faceDone ? 100 : Math.min(99, Math.round((faceBytes / FACE_TOTAL) * 100)));
  return () => { faceSubs.delete(cb); };
}

async function fetchKept(f: (typeof FACE_FILES)[number]): Promise<ArrayBuffer> {
  const buf = await downloadKept({ url: f.url, cacheName: FACE_CACHE, type: f.type, knownSize: f.size, onBytes: (d) => { faceBytes += d; tellFace(); } });
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

let assetsP: Promise<{ fileset: { wasmLoaderPath: string; wasmBinaryPath: string }; model: Uint8Array }> | null = null;
/** Start (or join) the face-tracking download. Safe to call early: it is the only thing it fetches. */
export function warmFace() {
  if (!assetsP) {
    assetsP = (async () => {
      faceBytes = 0; faceDone = false;
      const [loader, wasm, model] = await Promise.all(FACE_FILES.map(fetchKept));
      faceDone = true; tellFace();
      return {
        fileset: { wasmLoaderPath: URL.createObjectURL(new Blob([loader], { type: "text/javascript" })), wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: "application/wasm" })) },
        model: new Uint8Array(model),
      };
    })().catch((e) => { assetsP = null; throw e; });
  }
  return assetsP;
}

/** Tolerant thresholds: the defaults (0.5) drop the face on a tilted phone or in dim light. */
// outputFacialTransformationMatrixes gives the landmarker's own head pose (a rigid 4x4 face-to-camera transform), which
// the capture guide uses as its primary "head straight" reading and cross-checks against the mesh geometry.
const CONF = { minFaceDetectionConfidence: 0.3, minFacePresenceConfidence: 0.3, minTrackingConfidence: 0.3, outputFacialTransformationMatrixes: true };

const cache: Record<string, Promise<any>> = {};
/**
 * A face landmarker for live video (VIDEO mode). CPU by default: in our tests the GPU delegate returned landmarks
 * offset from the real face (and ran slower on the test box), the CPU one landed on the pupils and mouth corners.
 * GPU stays available by asking for it.
 */
export function getVideoLandmarker(delegate: "GPU" | "CPU" = "CPU"): Promise<any> {
  if (!cache[delegate]) {
    cache[delegate] = (async () => {
      const [sdk, a] = await Promise.all([sdkP ?? (sdkP = import("@mediapipe/tasks-vision")), warmFace()]);
      const make = async (d: string) => { const o = await sdk.FaceLandmarker.createFromOptions(a.fileset, { baseOptions: { modelAssetBuffer: a.model.slice(), delegate: d }, runningMode: "VIDEO", numFaces: 1, ...CONF }); o.__d = d; return o; };
      if (delegate === "GPU") {
        try { return await make("GPU"); } catch { /* no GPU: fall through */ }
      }
      return make("CPU");
    })().catch((e) => { delete cache[delegate]; throw e; });
  }
  return cache[delegate];
}

/**
 * A second, independent detector (BlazeFace short range, 0.2 MB) used only to check the landmarks: it sees the
 * same frame but does not share the mesh model, so a landmark set that is shifted away from the face disagrees with it.
 */
let detP: Promise<any> | null = null;
export function getFaceDetector(): Promise<any> {
  if (!detP) {
    detP = (async () => {
      const [sdk, a] = await Promise.all([sdkP ?? (sdkP = import("@mediapipe/tasks-vision")), warmFace()]);
      return sdk.FaceDetector.createFromOptions(a.fileset, { baseOptions: { modelAssetPath: `${BASE}mediapipe/face_detector.tflite`, delegate: "CPU" }, runningMode: "VIDEO", minDetectionConfidence: 0.4 });
    })().catch((e) => { detP = null; throw e; });
  }
  return detP;
}

export interface AlignCheck { eyeDx: number; eyeDy: number; mouthDx: number; mouthDy: number; worst: number }
/**
 * Offset of the mesh landmarks from the detector's keypoints, as a share of face width (x and y, sign: mesh minus detector).
 * Eyes: midpoint of the two irises vs the detector eyes. Mouth: middle of the lips vs the detector mouth point.
 * Returns null when the detector sees no face.
 */
export function alignCheck(det: any, video: HTMLVideoElement | HTMLCanvasElement, f: LM, ts: number): AlignCheck | null {
  const vw = video instanceof HTMLVideoElement ? video.videoWidth : video.width, vh = video instanceof HTMLVideoElement ? video.videoHeight : video.height;
  const r = det.detectForVideo(video, ts)?.detections?.[0];
  const k = r?.keypoints;
  if (!k || k.length < 4 || !vw) return null;
  const W = vw, H = vh;
  const fw = Math.hypot((f[454].x - f[234].x) * W, (f[454].y - f[234].y) * H) || 1;
  const eyeM = f.length > 473 ? { x: (f[468].x + f[473].x) / 2, y: (f[468].y + f[473].y) / 2 } : { x: (f[33].x + f[263].x) / 2, y: (f[33].y + f[263].y) / 2 };
  const eyeD = { x: (k[0].x + k[1].x) / 2, y: (k[0].y + k[1].y) / 2 };
  const mouthM = { x: (f[13].x + f[14].x) / 2, y: (f[13].y + f[14].y) / 2 };
  const o = { eyeDx: ((eyeM.x - eyeD.x) * W) / fw, eyeDy: ((eyeM.y - eyeD.y) * H) / fw, mouthDx: ((mouthM.x - k[3].x) * W) / fw, mouthDy: ((mouthM.y - k[3].y) * H) / fw };
  return { ...o, worst: Math.max(Math.abs(o.eyeDx), Math.abs(o.eyeDy), Math.abs(o.mouthDx)) };
}

/** A face landmarker for single photos (IMAGE mode). */
let imageP: Promise<any> | null = null;
export function getImageLandmarker(): Promise<any> {
  if (!imageP) {
    imageP = (async () => {
      const [sdk, a] = await Promise.all([sdkP ?? (sdkP = import("@mediapipe/tasks-vision")), warmFace()]);
      return sdk.FaceLandmarker.createFromOptions(a.fileset, { baseOptions: { modelAssetBuffer: a.model.slice(), delegate: "CPU" }, runningMode: "IMAGE", numFaces: 1, outputFacialTransformationMatrixes: true });
    })().catch((e) => { imageP = null; throw e; });
  }
  return imageP;
}

export interface LiveMetrics {
  faceW: number; // face width as a share of the frame width
  cx: number; // face centre, 0..1
  roll: number; // degrees
  yaw: number; // nose offset from the eye midpoint, share of eye distance
  open: number; // inner lip opening height / inner mouth width
  smile: number; // outer mouth width / face width
  mouth: P; // mouth centre in px
  edge: boolean; // part of the face is outside the frame
}

export function liveMetrics(f: LM, w: number, h: number): LiveMetrics {
  const p = (i: number): P => ({ x: f[i].x * w, y: f[i].y * h });
  const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
  const eR = p(33), eL = p(263), nose = p(1);
  const faceW = d(p(234), p(454)) / w;
  const iw = d(p(78), p(308)) || 1;
  const eyeD = d(eR, eL) || 1;
  return {
    faceW,
    cx: (p(234).x + p(454).x) / 2 / w,
    roll: (Math.atan2(eL.y - eR.y, eL.x - eR.x) * 180) / Math.PI,
    yaw: (nose.x - (eR.x + eL.x) / 2) / eyeD,
    open: d(p(13), p(14)) / iw,
    smile: d(p(61), p(291)) / (d(p(234), p(454)) || 1),
    mouth: { x: (p(78).x + p(308).x) / 2, y: (p(13).y + p(14).y) / 2 },
    edge: [234, 454, 10, 152, 61, 291].some((i) => f[i].x < 0.01 || f[i].x > 0.99 || f[i].y < 0.01 || f[i].y > 0.99),
  };
}

/**
 * What to tell the person, in order of what to fix first. null = ready.
 * Hysteresis: once ready, the limits widen so a small wobble does not flip the prompt.
 */
export function liveHint(m: LiveMetrics | null, wasReady = false): string | null {
  if (!m) return "Face the camera";
  const k = wasReady ? 1.5 : 1;
  if (m.faceW < 0.22 / k) return "Move closer";
  if (m.faceW > 0.9) return "Move back a little";
  if (m.edge) return "Keep your whole face in view";
  if (Math.abs(m.cx - 0.5) > 0.3 * k) return "Centre your face";
  if (Math.abs(m.roll) > 14 * k) return "Level your head";
  if (Math.abs(m.yaw) > 0.22 * k) return "Look straight at the camera";
  if (m.open < (wasReady ? 0.05 : 0.08)) return "Smile and show your teeth";
  return null;
}

export interface LiveReadout { cant: number; mid: number; sym: number; width: number; show: number }
/**
 * Live numbers in degrees and percent only (no mm: one camera cannot give millimetres).
 * cant: tilt of the eye line. mid: mouth-centre offset from the face midline, % of face width.
 * sym: left/right balance of the two mouth corners about the midline, 100 = equal.
 * width: mouth width as % of the distance between the pupils. show: inner lip opening as % of mouth width.
 */
export function liveReadout(f: LM, w: number, h: number): LiveReadout {
  const p = (i: number): P => ({ x: f[i].x * w, y: f[i].y * h });
  const nas = p(168), chin = p(152), eR = f.length > 473 ? p(468) : p(33), eL = f.length > 473 ? p(473) : p(263);
  const dx = chin.x - nas.x, dy = chin.y - nas.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  // signed distance from the face midline
  const sd = (q: P) => ((q.x - nas.x) * -uy + (q.y - nas.y) * ux);
  const c0 = p(61), c1 = p(291), mc = { x: (p(13).x + p(14).x) / 2, y: (p(13).y + p(14).y) / 2 };
  const fw = Math.hypot(p(234).x - p(454).x, p(234).y - p(454).y) || 1;
  const a = Math.abs(sd(c0)), b = Math.abs(sd(c1));
  const eyeD = Math.hypot(eL.x - eR.x, eL.y - eR.y) || 1;
  const iw = Math.hypot(p(78).x - p(308).x, p(78).y - p(308).y) || 1;
  let cant = (Math.atan2(eL.y - eR.y, eL.x - eR.x) * 180) / Math.PI;
  if (cant > 90) cant -= 180; if (cant < -90) cant += 180;
  return {
    cant,
    mid: (sd(mc) / fw) * 100,
    sym: (Math.min(a, b) / (Math.max(a, b) || 1)) * 100,
    width: (Math.hypot(c1.x - c0.x, c1.y - c0.y) / eyeD) * 100,
    show: (Math.hypot(p(13).x - p(14).x, p(13).y - p(14).y) / iw) * 100,
  };
}


function lerpAt(pts: P[], x: number): number {
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].x) { const t = (x - pts[i - 1].x) / (pts[i].x - pts[i - 1].x || 1); return pts[i - 1].y + t * (pts[i].y - pts[i - 1].y); }
  }
  return pts[pts.length - 1].y;
}

export interface DrawOpts {
  mirror?: boolean;
  refs?: boolean;
  unit?: number;
  lines?: boolean;
  teeth?: boolean;
  ready?: boolean;
  noClear?: boolean;
  mode?: "trace" | "propose";
  /**
   * The mouth aperture, in the same coordinates as the face landmarks: the polygon round the inside of the lip. When it is
   * supplied nothing is drawn outside it, because a line on a lip reads as a line on a tooth and the dentist can no longer
   * tell what is proposed from what is real. Where a crown continues behind the lip it is clipped and the overlay says so.
   * Without it the clip is the lip opening the overlay derives from the landmarks itself.
   */
  aperture?: { x: number; y: number }[];
  /** The gingival margin found on the frame, one per slot, in the same coordinates as the landmarks: the patient's zenith. */
  margin?: ({ x: number; y: number } | null | undefined)[];
}

/**
 * Draw the live overlay. Coordinates are canvas pixels of a w x h frame. Thin lines only.
 * Returns false when there is no face to draw on.
 */
export function drawLive(g: CanvasRenderingContext2D, f: LM | null, w: number, h: number, o: DrawOpts = {}): boolean {
  if (!o.noClear) g.clearRect(0, 0, w, h);
  if (!f || f.length < 400) return false;
  const u = o.unit ?? Math.max(1, w / 640);
  const p = (i: number): P => ({ x: f[i].x * w, y: f[i].y * h });
  const lw = 1.4 * u;
  g.lineJoin = "round"; g.lineCap = "round";
  const eR = f.length > 473 ? p(468) : p(33), eL = f.length > 473 ? p(473) : p(263);
  const nas = p(168), chin = p(152);
  const mdx = chin.x - nas.x, mdy = chin.y - nas.y, ml = Math.hypot(mdx, mdy) || 1;
  const ux = mdx / ml, uy = mdy / ml;
  if (o.lines !== false) {
    g.strokeStyle = "rgba(250,204,21,0.75)"; g.lineWidth = lw;
    g.beginPath(); g.moveTo(nas.x - ux * ml * 0.5, nas.y - uy * ml * 0.5); g.lineTo(chin.x + ux * ml * 0.1, chin.y + uy * ml * 0.1); g.stroke();
    g.strokeStyle = "rgba(125,211,252,0.7)";
    const ex = eL.x - eR.x, ey = eL.y - eR.y;
    g.beginPath(); g.moveTo(eR.x - ex * 0.5, eR.y - ey * 0.5); g.lineTo(eL.x + ex * 0.5, eL.y + ey * 0.5); g.stroke();
  }
  if (o.refs) {
    const px = -uy, py = ux; // across the face, square to the midline
    const half = Math.hypot(p(234).x - p(454).x, p(234).y - p(454).y) * 0.5;
    g.save();
    g.font = `${Math.round(13 * u)}px sans-serif`;
    g.setLineDash([4 * u, 5 * u]); g.lineWidth = Math.max(1, u);
    for (const [id, name] of [[9, "Glabella"], [168, "Nasion"], [2, "Subnasale"], [152, "Menton"]] as [number, string][]) {
      const q = p(id);
      g.strokeStyle = "rgba(226,232,240,0.4)";
      g.beginPath(); g.moveTo(q.x - px * half, q.y - py * half); g.lineTo(q.x + px * half, q.y + py * half); g.stroke();
      g.save(); g.setLineDash([]); g.fillStyle = "rgba(226,232,240,0.7)";
      g.translate(q.x + px * half, q.y + py * half - 3 * u);
      if (o.mirror) g.scale(-1, 1);
      g.textAlign = "right"; g.fillText(name, -3 * u, 0);
      g.restore();
    }
    g.restore();
  }
  const ring = (ids: number[], style: string, width: number) => {
    g.beginPath();
    ids.forEach((i, k) => { const q = p(i); if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.closePath(); g.strokeStyle = style; g.lineWidth = width; g.stroke();
  };
  ring(OUTER_LIP, "rgba(255,255,255,0.45)", lw);
  ring(INNER_LIP, o.ready ? "rgba(110,231,183,0.95)" : "rgba(255,255,255,0.7)", lw);

  if (o.teeth === false) return true;
  // local frame: x along the mouth-corner line, y down it
  const c0 = p(78), c1 = p(308);
  const iw = Math.hypot(c1.x - c0.x, c1.y - c0.y);
  const op = Math.hypot(p(13).x - p(14).x, p(13).y - p(14).y);
  if (op < iw * 0.06) return true; // lips closed: nothing to design on
  // the facial midline at the height of the mouth
  const o0 = { x: (c0.x + c1.x) / 2, y: (c0.y + c1.y) / 2 };
  const tt = (o0.y - nas.y) / (uy || 1e-6);
  // One derivation of the design's references from the mouth, shared with the offscreen proof (script/prove-anchor-tracking.ts),
  // so what the proof shows is what this draws.
  const mouth = mouthRefs({
    cornerR: c0,
    cornerL: c1,
    // The inner lower lip, which is the level-1 stand-in for the incisal edges and not them: the lip's line sits below the
    // edges when the lip is up and above them when the lip is down over the teeth. See FrameRefs.incisal in anchorOutline.ts.
    lowerLip: INNER_LO.map((i) => p(i)),
    midline: { x: nas.x + ux * tt, y: o0.y },
    opening: op,
    smileHalfPx: iw * 0.55,
  });
  // the margin comes in landmark coordinates and is converted with the same transform as everything else, so a caller that
  // found it on the frame cannot hand the layer a point in a different space by accident
  const marginLocal = o.margin?.map((q) => (q ? mouth.local(q) : null));
  const design = designFromRefs({ ...mouth.refs, margin: marginLocal }, o.mode ?? "propose");
  const toCanvas = (q: P): P => mouth.toCanvas(q);
  const up = INNER_UP.map((i) => mouth.local(p(i))).sort((a, b) => a.x - b.x);
  const lo = mouth.lowerLipLocal;
  const text = (s: string, x: number, y: number, colour: string) => {
    g.save();
    g.fillStyle = colour;
    if (o.mirror) { g.translate(x, y); g.scale(-1, 1); g.textAlign = "center"; g.fillText(s, 0, 0); }
    else { g.textAlign = "center"; g.fillText(s, x, y); }
    g.restore();
  };
  // clip to the mouth aperture, so an outline that runs past the lip is not drawn on the face. The aperture the segmentation
  // workstream recovers is the authority when it is supplied; without one the lip opening the overlay derives is used.
  const apertureLocal = o.aperture && o.aperture.length >= 3 ? o.aperture.map((q) => mouth.local(q)) : null;
  g.save();
  g.beginPath();
  const clipPoly = apertureLocal ? apertureLocal.map(toCanvas) : [...up, ...[...lo].reverse()].map(toCanvas);
  clipPoly.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
  g.closePath();
  g.clip();
  // the smile curve, carried past the last tooth out to the corners of the smile
  const curve = design.curve;
  if (curve && design.curveFrom && design.curveTo) {
    g.strokeStyle = "rgba(167,139,250,0.95)";
    g.lineWidth = 1.6 * u;
    g.setLineDash([6 * u, 4 * u]);
    g.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const x = design.curveFrom.x + ((design.curveTo.x - design.curveFrom.x) * i) / steps;
      const q = toCanvas({ x, y: curve.at(x) });
      if (i) g.lineTo(q.x, q.y);
      else g.moveTo(q.x, q.y);
    }
    g.stroke();
    g.setLineDash([]);
  }
  // one closed outline per tooth: cervical margin, two contours, incisal edge
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 1.5 * u;
  for (const tooth of design.teeth) {
    g.beginPath();
    tooth.outline.map(toCanvas).forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.fill();
    g.stroke();
  }
  // each tooth's own axis, from its incisal edge to its zenith: what the parallelism and proportion checks read from
  g.strokeStyle = "rgba(250,204,21,0.5)";
  g.lineWidth = Math.max(1, u);
  for (const tooth of design.teeth) {
    const a = toCanvas(tooth.zenith), b = toCanvas(tooth.incisal);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }
  g.restore();
  // A width ruler under each tooth: a line across the tooth's own widest extent with a tick at each end, so the number is
  // tied to a span you can see rather than floating under the crown.
  const rulerColour = "rgba(253,224,71,0.95)";
  for (const tooth of design.teeth) {
    const pts = tooth.outline.map(toCanvas);
    const x0 = Math.min(...pts.map((q) => q.x));
    const x1 = Math.max(...pts.map((q) => q.x));
    const yBar = Math.max(...pts.map((q) => q.y)) + 8 * u;
    g.strokeStyle = rulerColour;
    g.lineWidth = Math.max(1, u);
    g.beginPath();
    g.moveTo(x0, yBar);
    g.lineTo(x1, yBar);
    g.moveTo(x0, yBar - 4 * u);
    g.lineTo(x0, yBar + 4 * u);
    g.moveTo(x1, yBar - 4 * u);
    g.lineTo(x1, yBar + 4 * u);
    g.stroke();
    g.font = `${Math.round(11 * u)}px sans-serif`;
    text(`${tooth.widthMm.toFixed(1)} mm`, (x0 + x1) / 2, yBar + 14 * u, rulerColour);
  }
  // the sentences that say what the numbers are, and what was not drawn
  g.font = `${Math.round(10 * u)}px sans-serif`;
  const wrap = (s: string, maxW: number): string[] => {
    const lines: string[] = [];
    let cur = "";
    for (const word of s.split(" ")) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && g.measureText(next).width > maxW) {
        lines.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  let footY = h - 8 * u;
  const grey = "rgba(226,232,240,0.85)";
  const marginsUsed = design.teeth.some((t) => t.zenithSource === "margin");
  for (const line of wrap(marginsUsed ? DECLARED_SCALE_SHORT_MARGIN : DECLARED_SCALE_SHORT, w - 16 * u).reverse()) {
    if (o.mirror) { g.save(); g.translate(w / 2, footY); g.scale(-1, 1); g.fillStyle = grey; g.textAlign = "center"; g.fillText(line, 0, 0); g.restore(); }
    else { g.fillStyle = grey; g.textAlign = "center"; g.fillText(line, w / 2, footY); }
    footY -= 12 * u;
  }
  if (apertureLocal) {
    const split = apertureSplit(design.teeth, apertureLocal);
    const bits: string[] = [];
    if (split.clipped.length) bits.push(`${split.clipped.length} of the ${design.teeth.length} crowns continue behind the lip and are drawn only where the mouth is open, so those crowns are not fully visible`);
    if (split.outside.length) bits.push(`${split.outside.length} of the ${design.teeth.length} fall outside the mouth aperture and are not drawn at all`);
    if (bits.length) {
      for (const line of wrap(`${bits.join("; ")}.`, w - 16 * u).reverse()) {
        if (o.mirror) { g.save(); g.translate(w / 2, footY); g.scale(-1, 1); g.fillStyle = grey; g.textAlign = "center"; g.fillText(line, 0, 0); g.restore(); }
        else { g.fillStyle = grey; g.textAlign = "center"; g.fillText(line, w / 2, footY); }
        footY -= 12 * u;
      }
    }
  }
  return true;
}

/** Decides when to auto-capture: a ready smile held steady, at about its widest. */
export class SmileGate {
  private still = 0;
  private best = 0;
  private prev: P | null = null;
  private since = 0;
  push(m: LiveMetrics | null, hint: string | null, now: number): { steady: boolean; fire: boolean } {
    if (!m || hint) { this.reset(); return { steady: false, fire: false }; }
    const mv = this.prev ? Math.hypot(m.mouth.x - this.prev.x, m.mouth.y - this.prev.y) / (m.faceW * 640 || 1) : 1;
    this.prev = m.mouth;
    if (mv > 0.05) { this.still = 0; this.best = 0; this.since = 0; return { steady: false, fire: false }; }
    if (!this.since) this.since = now;
    this.still++;
    const score = m.open * 0.6 + m.smile * 0.4;
    if (score > this.best) this.best = score;
    const fire = this.still >= 4 && now - this.since >= 600 && score >= this.best * 0.96;
    return { steady: true, fire };
  }
  reset() { this.still = 0; this.best = 0; this.prev = null; this.since = 0; }
}

export interface LiveHandle { stop: () => void; last: () => LM | null }

export interface LiveStatus { readout: LiveReadout | null; text: string; ok: boolean; fps: number; delegate: string; faceSeen: boolean }

/**
 * The live loop. Never gives up: model loading is retried, a stalled video is restarted, a thrown
 * error skips one frame instead of ending the loop, and a face that disappears for a moment is
 * held (not reset) for 0.6 s. The GPU delegate is swapped for the CPU one if it returns no face
 * for a few seconds or throws.
 */
export function startLive(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  cb: {
    mirror?: boolean;
    onStatus: (s: LiveStatus) => void;
    onFire: (lm: LM) => void;
    onDims?: (w: number, h: number) => void;
    /** the design mode, read every frame so a switch takes effect without restarting the camera */
    getMode?: () => "trace" | "propose";
    /** the mouth aperture in landmark coordinates, when the segmentation workstream supplies one */
    getAperture?: () => { x: number; y: number }[] | undefined;
    /** the gingival margin per slot in landmark coordinates, when the detector supplies one */
    getMargin?: () => ({ x: number; y: number } | null | undefined)[] | undefined;
  },
): LiveHandle {
  let stopped = false;
  let lm: any = null;
  let delegate: "GPU" | "CPU" = "GPU";
  let gen = 0; // each (re)start of the loop gets a new number; older loops end themselves
  let lastRaw: LM | null = null; // newest detection, for the capture
  let shown: { x: number; y: number; z?: number }[] | null = null; // smoothed copy, for drawing and metrics
  let lastSeen = 0, lastFrameAt = performance.now();
  let lastT = -1, tsLast = 0, fps = 0, frames = 0, t0 = performance.now(), noFace = 0, errs = 0, tick = 0;
  let lastText = "", lastKey = "", dimsSent = "", wasReady = false, bright = 128, loadingSince = performance.now();
  const gate = new SmileGate();
  const lum = document.createElement("canvas");
  lum.width = 32; lum.height = 24;
  const lx = lum.getContext("2d", { willReadFrequently: true })!;
  let ro: LiveReadout | null = null, roAt = 0;
  const status = (text: string, ok = false) => {
    const key = `${text}|${ok}|${delegate}|${ro ? Math.round(ro.cant) + Math.round(ro.mid) + Math.round(ro.sym / 2) : ""}`;
    if (key !== lastKey) { lastKey = key; lastText = text; cb.onStatus({ text, ok, fps, delegate, faceSeen: !!shown, readout: ro }); }
  };

  // load the model; keep retrying with a growing pause, say what is happening
  const acquire = async () => {
    for (let n = 0; !stopped; n++) {
      try { lm = await getVideoLandmarker(delegate); return; } catch (e) {
        console.warn("[live] face model failed to load, retrying", e);
        status(performance.now() - loadingSince > 8000 ? "Still loading face tracking. Check the connection." : "Loading face tracking...");
        await new Promise((r) => setTimeout(r, Math.min(4000, 800 * (n + 1))));
      }
    }
  };
  status("Loading face tracking...");
  void acquire();

  const swapToCpu = () => {
    if (delegate === "CPU") return;
    delegate = "CPU"; lm = null; noFace = 0;
    void acquire();
  };

  const smooth = (f: LM | null, now: number): LM | null => {
    if (f) {
      lastSeen = now;
      if (!shown || shown.length !== f.length) shown = f.map((q) => ({ ...q }));
      else for (let i = 0; i < f.length; i++) { shown[i].x += (f[i].x - shown[i].x) * 0.6; shown[i].y += (f[i].y - shown[i].y) * 0.6; }
      return shown;
    }
    if (shown && now - lastSeen < 600) return shown; // brief dropout: keep the last face
    shown = null;
    return null;
  };

  const frame = () => {
    const now = performance.now();
    lastFrameAt = now;
    const key = `${video.videoWidth}x${video.videoHeight}`;
    if (key !== dimsSent) { dimsSent = key; cb.onDims?.(video.videoWidth, video.videoHeight); }
    const cw = Math.min(640, video.videoWidth), chh = Math.round((cw * video.videoHeight) / video.videoWidth);
    if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; }
    if (!lm) { status(now - loadingSince > 8000 ? "Still loading face tracking. Check the connection." : "Loading face tracking..."); return; }
    if (video.currentTime === lastT) return;
    lastT = video.currentTime;
    let raw: LM | null = null;
    try {
      const ts = Math.max(tsLast + 1, now); tsLast = ts; // timestamps must increase
      raw = lm.detectForVideo(video, ts)?.faceLandmarks?.[0] ?? null;
      errs = 0;
    } catch (e) {
      console.warn("[live] detect failed", e);
      if (++errs >= 3) { errs = 0; if (delegate === "GPU") swapToCpu(); else { lm = null; delete cache.CPU; void acquire(); } }
    }
    if (raw) { lastRaw = raw; noFace = 0; } else if (++noFace === 60 && delegate === "GPU") swapToCpu();
    const f = smooth(raw, now);
    if (++tick % 12 === 0) {
      lx.drawImage(video, 0, 0, 32, 24);
      const d = lx.getImageData(0, 0, 32, 24).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      bright = s / (d.length / 4);
    }
    const m = f ? liveMetrics(f, cw, chh) : null;
    let hint = liveHint(m, wasReady);
    if (!hint && bright < 45) hint = "Too dark, find more light";
    if (!hint && bright > 230) hint = "Too bright, reduce the glare";
    wasReady = !hint;
    const g = gate.push(m, hint, now);
    if (f && now - roAt > 200) { roAt = now; ro = liveReadout(f, cw, chh); } else if (!f) ro = null;
    drawLive(canvas.getContext("2d")!, f, cw, chh, {
      ready: !hint,
      refs: true,
      mirror: cb.mirror,
      // read every frame, so the mode and the margin can change while the loop runs instead of needing a restart
      mode: cb.getMode?.(),
      aperture: cb.getAperture?.(),
      margin: cb.getMargin?.(),
    });
    frames++;
    if (now - t0 > 1000) { fps = (frames * 1000) / (now - t0); frames = 0; t0 = now; }
    status(hint ?? (g.steady ? "Hold it, capturing" : "Hold still"), !hint && g.steady);
    if (g.fire && raw && !localStorage.getItem("dbgNoFire")) { stopped = true; cb.onFire(raw); }
  };

  const loop = (myGen: number) => {
    if (stopped || myGen !== gen) return;
    try {
      if (video.videoWidth && video.readyState >= 2) frame();
    } catch (e) { console.warn("[live] frame skipped", e); }
    if (stopped || myGen !== gen) return;
    const next = () => loop(myGen);
    if ("requestVideoFrameCallback" in video) (video as any).requestVideoFrameCallback(next);
    else requestAnimationFrame(next);
  };
  const restart = () => { gen++; loop(gen); };
  restart();
  // watchdog: a paused or stalled video (phone locked, autoplay blocked, callback never fired) is restarted
  const dog = setInterval(() => {
    if (stopped) return;
    if (performance.now() - lastFrameAt > 1500) {
      if (video.paused) void video.play().catch(() => status("Tap the screen to start the camera"));
      restart();
    }
  }, 700);
  return { stop: () => { stopped = true; gen++; clearInterval(dog); }, last: () => lastRaw };
}

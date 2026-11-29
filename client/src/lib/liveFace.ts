/**
 * Live face tracking for the camera screen. Light work only: one face-mesh pass per video frame,
 * no tooth reading. Draws the lips, midline, eye line and an idealised upper-six design inside
 * the mouth opening, and decides when the smile is ready to capture.
 *
 * The drawn teeth are a template (red 75% width ratio, W/H 78%) fitted to the mouth opening,
 * not a trace of the real teeth. The real tooth reading runs later, on the captured frame only.
 */
const MP_ESM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";
const MP_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

export type LM = { x: number; y: number; z?: number }[];
type P = { x: number; y: number };

const OUTER_LIP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const INNER_UP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const INNER_LO = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

const cache: Record<string, Promise<any>> = {};
/** A face landmarker in video mode. Tries the GPU first, then the CPU. */
export function getVideoLandmarker(delegate: "GPU" | "CPU" = "GPU"): Promise<any> {
  if (!cache[delegate]) {
    cache[delegate] = (async () => {
      const sdk: any = await import(/* @vite-ignore */ MP_ESM);
      const files = await sdk.FilesetResolver.forVisionTasks(MP_WASM);
      const make = (d: string) => sdk.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MP_MODEL, delegate: d }, runningMode: "VIDEO", numFaces: 1 });
      if (delegate === "GPU") {
        try { return await make("GPU"); } catch { /* no GPU: fall through */ }
      }
      return make("CPU");
    })().catch((e) => { delete cache[delegate]; throw e; });
  }
  return cache[delegate];
}

export interface LiveMetrics {
  faceW: number; // face width as a share of the frame width
  cx: number; // face centre, 0..1
  roll: number; // degrees
  yaw: number; // nose offset from the eye midpoint, share of eye distance
  open: number; // inner lip opening height / inner mouth width
  smile: number; // outer mouth width / face width
  mouth: P; // mouth centre in px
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
  };
}

/** What to tell the person, in order of what to fix first. null = ready. */
export function liveHint(m: LiveMetrics | null): string | null {
  if (!m) return "Face the camera";
  if (m.faceW < 0.28) return "Move closer";
  if (m.faceW > 0.8) return "Move back a little";
  if (Math.abs(m.cx - 0.5) > 0.22) return "Centre your face";
  if (Math.abs(m.roll) > 10) return "Level your head";
  if (Math.abs(m.yaw) > 0.16) return "Look straight at the camera";
  if (m.open < 0.1) return "Smile and show your teeth";
  return null;
}

/** Ratio template: central 1, lateral 0.75, canine 0.5625 (red 75% rule). */
const WR = [0.5625, 0.75, 1, 1, 0.75, 0.5625];
const HR = [0.93, 0.96, 1, 1, 0.96, 0.93]; // lateral incisors sit a little shorter

function lerpAt(pts: P[], x: number): number {
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].x) { const t = (x - pts[i - 1].x) / (pts[i].x - pts[i - 1].x || 1); return pts[i - 1].y + t * (pts[i].y - pts[i - 1].y); }
  }
  return pts[pts.length - 1].y;
}

function toothPath(g: CanvasRenderingContext2D, x: number, yt: number, w: number, yb: number) {
  const r = Math.min(w * 0.3, (yb - yt) * 0.4), rt = Math.min(w * 0.16, r);
  g.beginPath();
  g.moveTo(x - w / 2 + rt, yt);
  g.lineTo(x + w / 2 - rt, yt);
  g.quadraticCurveTo(x + w / 2, yt, x + w / 2, yt + rt);
  g.lineTo(x + w / 2, yb - r);
  g.quadraticCurveTo(x + w / 2, yb, x + w / 2 - r, yb);
  g.lineTo(x - w / 2 + r, yb);
  g.quadraticCurveTo(x - w / 2, yb, x - w / 2, yb - r);
  g.lineTo(x - w / 2, yt + rt);
  g.quadraticCurveTo(x - w / 2, yt, x - w / 2 + rt, yt);
  g.closePath();
}

export interface DrawOpts { unit?: number; lines?: boolean; teeth?: boolean; ready?: boolean; noClear?: boolean }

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
  const th = Math.atan2(c1.y - c0.y, c1.x - c0.x);
  const iw = Math.hypot(c1.x - c0.x, c1.y - c0.y);
  const op = Math.hypot(p(13).x - p(14).x, p(13).y - p(14).y);
  if (op < iw * 0.06) return true; // lips closed: nothing to design on
  const o0 = { x: (c0.x + c1.x) / 2, y: (c0.y + c1.y) / 2 };
  const cs = Math.cos(-th), sn = Math.sin(-th);
  const loc = (q: P): P => ({ x: (q.x - o0.x) * cs - (q.y - o0.y) * sn, y: (q.x - o0.x) * sn + (q.y - o0.y) * cs });
  const up = INNER_UP.map((i) => loc(p(i))).sort((a, b) => a.x - b.x);
  const lo = INNER_LO.map((i) => loc(p(i))).sort((a, b) => a.x - b.x);
  // facial midline x at the height of the mouth
  const tt = (o0.y - nas.y) / (uy || 1e-6);
  const mid = loc({ x: nas.x + ux * tt, y: o0.y });
  const span = iw * 0.88;
  const wc = span / (2 * (WR[0] + WR[1] + WR[2]));
  const xs: number[] = [];
  let acc = mid.x - wc * (WR[0] + WR[1] + WR[2]);
  WR.forEach((r) => { xs.push(acc + (r * wc) / 2); acc += r * wc; });
  g.save();
  g.translate(o0.x, o0.y); g.rotate(th);
  g.beginPath();
  const poly = [...up, ...[...lo].reverse()];
  poly.forEach((q, k) => (k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
  g.closePath(); g.clip();
  g.strokeStyle = "rgba(255,255,255,0.95)"; g.fillStyle = "rgba(255,255,255,0.10)"; g.lineWidth = 1.5 * u;
  xs.forEach((x, i) => {
    const wi = WR[i] * wc;
    const yb = lerpAt(lo, x) - op * 0.04; // incisal edge follows the lower lip
    const yt = yb - (wc / 0.78) * HR[i];
    toothPath(g, x, yt, wi * 0.96, yb);
    g.fill(); g.stroke();
  });
  g.restore();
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
    if (mv > 0.03) { this.still = 0; this.best = 0; this.since = 0; return { steady: false, fire: false }; }
    if (!this.since) this.since = now;
    this.still++;
    const score = m.open * 0.6 + m.smile * 0.4;
    if (score > this.best) this.best = score;
    const fire = this.still >= 6 && now - this.since >= 700 && score >= this.best * 0.96;
    return { steady: true, fire };
  }
  reset() { this.still = 0; this.best = 0; this.prev = null; this.since = 0; }
}

export interface LiveHandle { stop: () => void; last: () => LM | null }

/** Run the loop on a video element. Calls onStatus on every change and onFire once when the smile is ready. */
export function startLive(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  cb: { onStatus: (text: string, ok: boolean, fps: number) => void; onFire: (lm: LM) => void; onDims?: (w: number, h: number) => void },
): LiveHandle {
  let stopped = false;
  let lm: any = null;
  let lastLM: LM | null = null;
  const gate = new SmileGate();
  let lastT = -1, fails = 0, frames = 0, t0 = performance.now(), fps = 0, lastText = "", dimsSent = "";
  let tick = 0;
  const lum = document.createElement("canvas");
  lum.width = 32; lum.height = 24;
  const lx = lum.getContext("2d", { willReadFrequently: true })!;
  let bright = 128;
  void getVideoLandmarker().then((x) => { lm = x; }).catch(() => cb.onStatus("Face tracking could not start. Use Take photo.", false, 0));
  const loop = () => {
    if (stopped) return;
    const sched = () => { if (stopped) return; if ("requestVideoFrameCallback" in video) (video as any).requestVideoFrameCallback(loop); else requestAnimationFrame(loop); };
    if (!video.videoWidth || video.readyState < 2) { setTimeout(sched, 100); return; }
    const key = `${video.videoWidth}x${video.videoHeight}`;
    if (key !== dimsSent) { dimsSent = key; cb.onDims?.(video.videoWidth, video.videoHeight); }
    const cw = Math.min(640, video.videoWidth), chh = Math.round((cw * video.videoHeight) / video.videoWidth);
    if (canvas.width !== cw || canvas.height !== chh) { canvas.width = cw; canvas.height = chh; }
    if (!lm || video.currentTime === lastT) return sched();
    lastT = video.currentTime;
    let f: LM | null = null;
    try { f = lm.detectForVideo(video, performance.now())?.faceLandmarks?.[0] ?? null; fails = 0; } catch { if (++fails > 3) { fails = -999; void getVideoLandmarker("CPU").then((x) => { lm = x; fails = 0; }); } }
    lastLM = f;
    if (++tick % 12 === 0) {
      lx.drawImage(video, 0, 0, 32, 24);
      const d = lx.getImageData(0, 0, 32, 24).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      bright = s / (d.length / 4);
    }
    const m = f ? liveMetrics(f, cw, chh) : null;
    let hint = liveHint(m);
    if (!hint && bright < 50) hint = "Too dark, find more light";
    if (!hint && bright > 225) hint = "Too bright, reduce the glare";
    const g = gate.push(m, hint, performance.now());
    drawLive(canvas.getContext("2d")!, f, cw, chh, { ready: !hint });
    const text = hint ?? (g.steady ? "Hold it, capturing" : "Hold still");
    frames++;
    const now = performance.now();
    if (now - t0 > 1000) { fps = (frames * 1000) / (now - t0); frames = 0; t0 = now; }
    if (text !== lastText) { lastText = text; cb.onStatus(text, !hint && g.steady, fps); }
    if (g.fire && f) { stopped = true; cb.onFire(f); return; }
    sched();
  };
  loop();
  return { stop: () => { stopped = true; }, last: () => lastLM };
}

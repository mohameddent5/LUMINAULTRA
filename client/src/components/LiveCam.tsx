import { useEffect, useRef, useState, useCallback } from "react";
import { getVideoLandmarker, getFaceDetector, alignCheck, onFaceProgress, liveReadout, type LM, type LiveReadout } from "@/lib/liveFace";
import { openCamera } from "@/lib/camera";
import { estimatePose } from "@/lib/poseDepth";
import { laplacianVariance } from "@/lib/captureQuality";
import { evaluateGuide, GuideLock, GuideSmoother, GateDebounce, MotionTracker, medianOf, conditionsOf, gateChecklist, focusNumbers, FocusPeak, BestFrame, focusScore, resampleLuma, lumaStats, GUIDE_VERSION, GUIDE_LIMITS, type CaptureConditions, type GuideInput, type MouthLuma } from "@/lib/captureGuide";
import { poseFromMatrix, rollFromEyeLine, headStraight } from "@/lib/headPose";

/**
 * The live camera screen, restored from the first Lumina Ultra build (ARCanvas.tsx, commit 436007c).
 * Same idea: a full-screen camera, the clinical overlay drawn on every frame that has a face, toggles
 * for Facial / Dental / Gingival / Measures, a readout panel and a Snapshot button. No gate, no prompts,
 * no auto-capture.
 * Changes from that build: the face model is served from this site (not a CDN), the GPU falls back to the
 * CPU, a failed model load is retried, the overlay text is no longer mirrored, and the invented numbers
 * (harmony score, fixed confidences, constants shown as results) are gone. Values here come straight from
 * the face landmarks and are in degrees or percent only. This is a live guide, not a diagnosis.
 *
 * Guided capture (Dec 1): the shutter is locked. The screen shows one instruction at a time until pose,
 * distance, centring, brightness, glare, shadow, sharpness and a parted smile all hold together for a
 * steady window; then it fires by itself and stores the conditions with the frame. This narrows the
 * conditions a photo is taken under. It does not make two sessions give identical numbers.
 */

type Ctx = CanvasRenderingContext2D;
let MIRROR = false;
let K = 1; // canvas pixels per screen pixel, so lines and text keep the same on-screen size at any camera resolution
const mir = (f: LM): LM => f.map((q) => ({ ...q, x: 1 - q.x }));

/**
 * The guided shutter's photo. The browser can hand back the camera's own still (ImageCapture.takePhoto), which is
 * bigger than the preview the guide judges; when it cannot, the exact frozen preview frame is used instead. The
 * landmarks were measured on the preview, so a still with a different field of view is refused: a bigger photo whose
 * points no longer line up would be worse than a smaller one whose points do.
 */
async function fullResStill(stream: MediaStream | null, frame: HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; source: "still" | "frame" }> {
  const copy = (src: CanvasImageSource, w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(src, 0, 0, w, h);
    return c;
  };
  try {
    const track = stream?.getVideoTracks?.()[0];
    const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto?: () => Promise<Blob> } }).ImageCapture;
    if (track && IC) {
      const cap = new IC(track);
      if (typeof cap.takePhoto === "function") {
        const blob = await cap.takePhoto();
        const bmp = await createImageBitmap(blob);
        const ar = bmp.width / bmp.height, fr = frame.width / frame.height;
        const sameView = Math.abs(ar - fr) / fr <= 0.02;
        if (sameView) { const c = copy(bmp, bmp.width, bmp.height); bmp.close?.(); return { canvas: c, source: "still" }; }
        bmp.close?.();
      }
    }
  } catch { /* no still on this browser or this camera: fall through to the frame */ }
  return { canvas: copy(frame, frame.width, frame.height), source: "frame" };
}

function drawFacial(g: Ctx, f: LM, w: number, h: number, refs: boolean, left: number, yMin: number, yMax: number) {
  g.lineWidth = 2 * K;
  g.strokeStyle = "hsl(180, 100%, 50%)";
  g.beginPath(); g.moveTo(f[10].x * w, f[10].y * h); g.lineTo(f[152].x * w, f[152].y * h); g.stroke();
  g.strokeStyle = "hsl(50, 100%, 50%)";
  const a = f.length > 473 ? f[468] : f[33], b = f.length > 473 ? f[473] : f[263];
  g.beginPath(); g.moveTo(a.x * w, a.y * h); g.lineTo(b.x * w, b.y * h); g.stroke();
  g.strokeStyle = "rgba(200, 200, 200, 0.25)"; g.lineWidth = K; g.setLineDash([5 * K, 5 * K]);
  const rl = (y: number, name?: string) => {
    g.beginPath(); g.moveTo(0, y * h); g.lineTo(w, y * h); g.stroke();
    if (name && y * h >= yMin && y * h <= yMax) { g.setLineDash([]); g.fillStyle = "rgba(255, 214, 120, 0.9)"; g.font = `bold ${Math.round(11 * K)}px sans-serif`; g.textAlign = "left"; if (MIRROR) { g.save(); g.translate(w - left, y * h - 4); g.scale(-1, 1); g.textAlign = "left"; g.fillText(name, 0, 0); g.restore(); } else g.fillText(name, left, y * h - 4); g.setLineDash([5 * K, 5 * K]); }
  };
  rl(f[13].y);
  if (refs) { rl(f[9].y, "Glabella"); rl(f[168].y, "Nasion"); rl(f[2].y, "Subnasale"); rl(f[152].y, "Menton"); }
  g.setLineDash([]);
}

function drawDental(g: Ctx, f: LM, w: number, h: number) {
  g.lineWidth = 2 * K;
  g.strokeStyle = "hsl(180, 100%, 50%)";
  g.beginPath();
  [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308].forEach((i, k) => (k ? g.lineTo(f[i].x * w, f[i].y * h) : g.moveTo(f[i].x * w, f[i].y * h)));
  g.stroke();
  g.strokeStyle = "hsl(50, 100%, 50%)";
  g.beginPath(); g.moveTo(f[61].x * w, f[61].y * h); g.lineTo(f[291].x * w, f[291].y * h); g.stroke();
  g.strokeStyle = "hsl(180, 100%, 50%)";
  g.beginPath(); g.moveTo(f[13].x * w, (f[13].y - 0.15) * h); g.lineTo(f[14].x * w, (f[14].y + 0.15) * h); g.stroke();
  g.lineWidth = K; g.strokeStyle = "rgba(100, 200, 255, 0.3)";
  [82, 83, 84, 13, 314, 315, 316].forEach((i) => { g.beginPath(); g.moveTo(f[i].x * w, (f[i].y - 0.08) * h); g.lineTo(f[i].x * w, (f[i].y + 0.08) * h); g.stroke(); });
}

function drawGingival(g: Ctx, f: LM, w: number, h: number) {
  const up = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
  g.lineWidth = 2 * K; g.strokeStyle = "hsl(0, 100%, 50%)";
  g.beginPath(); up.forEach((i, k) => (k ? g.lineTo(f[i].x * w, f[i].y * h) : g.moveTo(f[i].x * w, f[i].y * h))); g.stroke();
  g.strokeStyle = "rgba(0, 200, 100, 0.4)"; g.lineWidth = K; g.setLineDash([3 * K, 3 * K]);
  g.beginPath(); g.moveTo(f[up[0]].x * w, f[13].y * h); g.lineTo(f[up[up.length - 1]].x * w, f[13].y * h); g.stroke(); g.setLineDash([]);
  up.forEach((i) => {
    const dev = Math.abs(f[i].y - f[13].y) * 100;
    g.fillStyle = dev > 5 ? "rgba(255,100,100,0.6)" : dev > 2 ? "rgba(255,200,100,0.6)" : "rgba(100,255,100,0.6)";
    g.beginPath(); g.arc(f[i].x * w, f[i].y * h, 3.5 * K, 0, Math.PI * 2); g.fill();
  });
}

function _unusedLabels(g: Ctx, f: LM, w: number, h: number, r: LiveReadout) {
  g.font = `${Math.max(11, Math.round(w / 50))}px sans-serif`; g.fillStyle = "rgba(255,255,255,0.9)"; g.textAlign = "center";
  g.fillText(`Teeth show ${r.show.toFixed(0)}%`, f[13].x * w, (f[13].y + 0.05) * h);
  g.fillText(`Smile width ${r.width.toFixed(0)}%`, f[14].x * w, (f[14].y + 0.08) * h);
  g.fillText(`Symmetry ${r.sym.toFixed(0)}%`, f[2].x * w, (f[2].y + 0.1) * h);
}

function _unusedBars(g: Ctx, w: number, h: number, r: LiveReadout) {
  const cx = w * 0.5, top = h * 0.12, bw = Math.min(90, w * 0.2);
  const col = (dev: number, good: number, ok: number) => (dev <= good ? "hsl(150, 80%, 50%)" : dev <= ok ? "hsl(45, 100%, 55%)" : "hsl(0, 85%, 58%)");
  const m = [
    { l: "Symmetry", v: `${r.sym.toFixed(0)}%`, c: col(100 - r.sym, 10, 20) },
    { l: "Midline", v: `${Math.abs(r.mid).toFixed(1)}%`, c: col(Math.abs(r.mid), 2, 4) },
    { l: "Cant", v: `${Math.abs(r.cant).toFixed(1)}°`, c: col(Math.abs(r.cant), 2, 4) },
  ];
  g.font = `${Math.max(11, Math.round(w / 48))}px monospace`; g.textAlign = "center";
  m.forEach((q, i) => {
    const x = cx - (bw * 3 + 20) / 2 + i * (bw + 10);
    g.fillStyle = q.c; g.fillRect(x, top, bw, 3);
    g.fillStyle = "rgba(255,255,255,0.9)"; g.fillText(q.l, x + bw / 2, top + 16); g.fillText(q.v, x + bw / 2, top + 29);
  });
}

export interface GuideShot { targetYawDeg?: number | null; sessionShot?: string | null; shotLabel?: string }

/** Focus numbers of a mouth crop on any canvas, measured exactly as the live guide does (crop 1.5x mouth width, resampled to a fixed size). */
function measureFocusAt(src: HTMLCanvasElement, mcx: number, mcy: number, mw: number): { sharpness: number; tenengrad: number } | null {
  try {
    const W = src.width, H = src.height;
    const mwPx = mw * W;
    const bwN = Math.max(24, Math.round(mwPx * 1.5)), bhN = Math.max(16, Math.round(mwPx));
    const bx = Math.max(0, Math.min(W - bwN, Math.round(mcx * W - bwN / 2)));
    const by = Math.max(0, Math.min(H - bhN, Math.round(mcy * H - bhN / 2)));
    const cw = Math.max(16, Math.round(bwN / 16) * 16), ch = Math.max(16, Math.round(bhN / 16) * 16);
    const t = document.createElement("canvas"); t.width = cw; t.height = ch;
    const g = t.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(src, bx, by, bwN, bhN, 0, 0, cw, ch);
    const d = g.getImageData(0, 0, cw, ch).data;
    const lumN = new Array<number>(cw * ch);
    for (let i = 0, k = 0; i < d.length; i += 4, k++) lumN[k] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const rs = resampleLuma(lumN, cw, ch);
    const fn = focusNumbers(rs.luma, rs.width, rs.height, null);
    return { sharpness: fn.sharpness, tenengrad: fn.tenengrad };
  } catch { return null; }
}

export function LiveCam({ onSnapshot, onClose, error, shot }: {
  onSnapshot: (frame: HTMLCanvasElement, lm: LM | null, conditions: CaptureConditions) => void;
  onClose: () => void; error?: boolean; shot?: GuideShot;
}) {
  const vRef = useRef<HTMLVideoElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastRaw = useRef<LM | null>(null);
  const flags = useRef({ facial: true, dental: true, gingival: true, measures: true, refs: true });
  const [tog, setTog] = useState(flags.current);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [loading, setLoading] = useState(true);
  const [camErr, setCamErr] = useState(false);
  const [ro, setRo] = useState<LiveReadout | null>(null);
  const [face, setFace] = useState(false);
  const [pct, setPct] = useState(0);
  const [perf, setPerf] = useState("");
  const [diag, setDiag] = useState("");
  const [align, setAlign] = useState("");
  const [stale, setStale] = useState(false);
  const [guide, setGuide] = useState<{ cue: string; ready: boolean; progress: number; gates: { label: string; pass: boolean; value: string }[] } | null>(null);
  const [dbg, setDbg] = useState("");
  const [open, setOpen] = useState(false); // details panel, collapsed by default so the camera view stays big
  const [showValues, setShowValues] = useState(false);
  const mat = useRef<ArrayLike<number> | null>(null);
  // temporal smoothing, hysteresis and a minimum time on screen: one noisy frame must not move the cue, the dots or the shutter
  const smooth = useRef(new GuideSmoother(0.4));
  // The sharp gate reads the numbers of the sharpest of the last ~10 frames and the shutter saves that same frame.
  const best = useRef(new BestFrame<{ canvas: HTMLCanvasElement; f: LM }>(10));
  const bestCanvas = useRef<HTMLCanvasElement | null>(null);
  const nowFocus = useRef<{ focus: number | null; edges: number | null }>({ focus: null, edges: null });
  const mouthBox = useRef<{ mcx: number; mcy: number; mw: number } | null>(null);
  const lastGi = useRef<GuideInput | null>(null);
  const tally = useRef<{ frames: number; gates: Record<string, { failed: number; firstBlocker: number }>; failingNow: { id: string; value: string }[]; poseReasons?: Record<string, number> }>({ frames: 0, gates: {}, failingNow: [] });
  const debounce = useRef(new GateDebounce(4, 2));
  const tracker = useRef(new MotionTracker(7));
  const cueHold = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const lock = useRef(new GuideLock());
  const snapRef = useRef(onSnapshot); snapRef.current = onSnapshot;
  const shotRef = useRef(shot); shotRef.current = shot;
  const fired = useRef(false);
  const mouthC = useRef<{ c: HTMLCanvasElement | null }>({ c: null });
  // a phone can keep an old page for minutes: ask the server which build is current and say so if this one is older
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}build.json?t=${Date.now()}`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j?.id && j.id !== __BUILD_ID__) setStale(true); }).catch(() => {});
  }, []);
  useEffect(() => onFaceProgress(setPct), []);
  useEffect(() => { flags.current = tog; }, [tog]);

  // camera
  useEffect(() => {
    let dead = false;
    setCamErr(false);
    (async () => {
      try {
        const { stream } = await openCamera({ facingMode: facing, portrait: window.innerHeight > window.innerWidth });
        if (dead) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const v = vRef.current!;
        v.srcObject = stream;
        await v.play().catch(() => {});
      } catch { if (!dead) setCamErr(true); }
    })();
    return () => { dead = true; streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  }, [facing]);

  // tracking loop: same as the first build (rAF, overlay on every frame that has a face), plus retry and CPU fallback
  useEffect(() => {
    const frame: { c: HTMLCanvasElement | null; d?: HTMLCanvasElement | null } = { c: null };
    let frames = 0, fpsAt = performance.now(); let stop = false, lm: any = null, delegate: "GPU" | "CPU" = import.meta.env.DEV && localStorage.getItem("dbgGpu") ? "GPU" : "CPU", noFace = 0, lastT = -1, tsLast = 0, roAt = 0, faceShown = false, guideAt = 0, prevLum: number[] | null = null;
    const load = async () => {
      for (let n = 0; !stop; n++) {
        try { lm = await getVideoLandmarker(delegate); setLoading(false); return; } catch { await new Promise((r) => setTimeout(r, Math.min(4000, 700 * (n + 1)))); }
      }
    };
    void load();
    // every ~1 s, compare the landmarks with an independent detector on the same frame and show the gap
    let det: any = null, detTs = 0, nCheck = 0;
    void getFaceDetector().then((d) => { det = d; }).catch(() => {});
    const sinceCheck = { t: 0 };
    // The shutter. The photo is the camera's own still when the browser offers one, and the report is told which photo
    // it got and at what size, because that decides how many pixels a small tooth is traced on.
    const deliver = async (frameC: HTMLCanvasElement, f: LM, cond: CaptureConditions) => {
      let still = await fullResStill(streamRef.current, frameC);
      // The camera's own still is a NEW exposure, not the frame the gate approved. Measure it the same way; if it is
      // softer than the floors, save the buffered frame the gate actually read, so the photo and the numbers agree.
      const mb = mouthBox.current;
      if (still.source === "still" && mb) {
        const m = measureFocusAt(still.canvas, mb.mcx, mb.mcy, mb.mw);
        if (m && focusScore(m.sharpness, m.tenengrad) >= 1) { cond.sharpness = Math.round(m.sharpness * 100) / 100; cond.tenengrad = Math.round(m.tenengrad * 100) / 100; }
        else if (m) still = { canvas: frameC, source: "frame" } as typeof still;
      }
      cond.capturePx = `${still.canvas.width}x${still.canvas.height}`;
      cond.captureSource = still.source;
      snapRef.current(still.canvas, f, cond);
    };
    const tick = () => {
      if (stop) return;
      try {
        const v = vRef.current, cv = cvRef.current;
        if (v && cv && lm && v.videoWidth && v.readyState >= 2) {
          if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
          if (v.currentTime !== lastT) {
            lastT = v.currentTime;
            const now = performance.now(); const ts = Math.max(tsLast + 1, now); tsLast = ts;
            // freeze this exact frame into a canvas, detect on that canvas, and draw that same canvas: the picture and the points
            // can never come from different frames, even when the model is slow (the video keeps moving while it thinks)
            if (!frame.c) frame.c = document.createElement("canvas");
            const fc = frame.c; if (fc.width !== v.videoWidth || fc.height !== v.videoHeight) { fc.width = v.videoWidth; fc.height = v.videoHeight; }
            fc.getContext("2d")!.drawImage(v, 0, 0);
            // The face model reads a copy capped at 1280 px wide, so asking the camera for a 1080p frame does not make
            // the guide any slower. Landmarks are normalised, so they still land on the full-size frame and on the photo.
            if (!frame.d) frame.d = document.createElement("canvas");
            const dc = frame.d;
            const dsc = Math.min(1, 1280 / v.videoWidth);
            const dw = Math.max(1, Math.round(v.videoWidth * dsc)), dh = Math.max(1, Math.round(v.videoHeight * dsc));
            if (dc.width !== dw || dc.height !== dh) { dc.width = dw; dc.height = dh; }
            dc.getContext("2d")!.drawImage(fc, 0, 0, dw, dh);
            let raw: LM | null = null;
            try { const res = lm.detectForVideo(dc, ts); raw = res?.faceLandmarks?.[0] ?? null; mat.current = res?.facialTransformationMatrixes?.[0]?.data ?? null; } catch { if (delegate === "GPU") { delegate = "CPU"; lm = null; void load(); } }
            if (raw && det && now - sinceCheck.t > 1000) {
              sinceCheck.t = now;
              try {
                const c = alignCheck(det, dc, raw, ++detTs * 40 + 1);
                if (c) { nCheck++; setAlign(`check eyes ${(c.eyeDx * 100).toFixed(0)},${(c.eyeDy * 100).toFixed(0)} mouth ${(c.mouthDx * 100).toFixed(0)},${(c.mouthDy * 100).toFixed(0)} (% of face, x,y)`); }
              } catch { /* detector failed: no check */ }
            }
            if (raw) { lastRaw.current = raw; noFace = 0; } else if (++noFace === 90 && delegate === "GPU") { delegate = "CPU"; lm = null; void load(); }
            frames++; if (now - fpsAt > 1500) { setPerf(`${Math.round((frames * 1000) / (now - fpsAt))} fps, ${(lm as any)?.__d ?? delegate}`); frames = 0; fpsAt = now; }
            const g = cv.getContext("2d")!;
            g.drawImage(fc, 0, 0, cv.width, cv.height);
            const seen = !!raw;
            if (seen !== faceShown) { faceShown = seen; setFace(seen); }
            if (raw) {
              const f = raw; // the picture is mirrored for a selfie; draw on the mirrored points so the text reads normally
              const fl = flags.current, W = cv.width, H = cv.height;
              const r = liveReadout(raw, W, H);
              if (now - roAt > 250) {
                roAt = now; setRo(r);
                const eye = Math.hypot(raw[263].x - raw[33].x, (raw[263].y - raw[33].y) * (H / W)); const fw = Math.hypot(raw[454].x - raw[234].x, (raw[454].y - raw[234].y) * (H / W));
                setDiag(`video ${v.videoWidth}x${v.videoHeight}, view ${Math.round(cv.clientWidth)}x${Math.round(cv.clientHeight)}, dpr ${window.devicePixelRatio}, face ${(fw * 100).toFixed(0)}% of width, eye/face ${(eye / (fw || 1)).toFixed(2)} (usual 0.65 to 0.8)`);
              }
              MIRROR = facing === "user"; const er = cv.getBoundingClientRect(); K = Math.min(W / (er.width || W), H / (er.height || H));
              const vis = Math.min(1, (er.width / (er.height || 1)) / (W / H)); // share of the picture width that is on screen (object-cover crops the sides)
              if (fl.facial) {
                // labels only where they are on screen and clear of the stat bars at the top (object-cover crops the picture)
                const sc = 1 / K, off = Math.max(0, (H * sc - er.height) / 2);
                drawFacial(g, f, W, H, fl.refs, (0.5 - vis / 2) * W + W * 0.02, (off + 135) / sc, (off + er.height - 16) / sc);
              }
              if (fl.dental) drawDental(g, f, W, H);
              if (fl.gingival) drawGingival(g, f, W, H);

              // guided capture: pose from the landmarker's own transform cross-checked against the mesh, lighting and
              // focus from the pixels of this exact frozen frame
              if (now - guideAt > 90 && !fired.current) {
                guideAt = now;
                const pose = estimatePose(f);
                const aspect = H / W;
                const mw = Math.hypot(f[291].x - f[61].x, (f[291].y - f[61].y) * (H / W));
                const mcx = (f[61].x + f[291].x) / 2, mcy = (f[13].y + f[14].y) / 2;
                const innerW = Math.hypot(f[308].x - f[78].x, (f[308].y - f[78].y) * (H / W));
                const teethShow = innerW > 1e-4 ? Math.abs(f[14].y - f[13].y) * (H / W) / innerW : 0;
                const fwNorm = Math.hypot(f[454].x - f[234].x, (f[454].y - f[234].y) * (H / W));
                const edge = [10, 152, 234, 454, 61, 291, 33, 263].some((i) => Math.min(f[i].x, 1 - f[i].x, f[i].y, 1 - f[i].y) < 0.02);
                const S = smooth.current;
                const mpRaw = poseFromMatrix(mat.current);
                const mp = mpRaw ? { yawDeg: S.v("yaw", mpRaw.yawDeg), pitchDeg: S.v("pitch", mpRaw.pitchDeg), rollDeg: S.v("roll", mpRaw.rollDeg) } : null;
                const lRollRaw = rollFromEyeLine(f, 1 / aspect);
                const head = headStraight({
                  matrix: mp,
                  landmarkYawDeg: Number.isFinite(pose.yawDeg) ? S.v("lyaw", pose.yawDeg) : null,
                  landmarkRollDeg: lRollRaw === null ? null : S.v("lroll", lRollRaw),
                  limits: { yawDeg: GUIDE_LIMITS.maxYawDeg, pitchDeg: GUIDE_LIMITS.maxPitchDeg, rollDeg: GUIDE_LIMITS.maxRollDeg, agreementDeg: 11 },
                  targetYawDeg: shotRef.current?.targetYawDeg ?? null,
                });
                // Focus numbers on the mouth crop, always resampled to a fixed size before measuring. Both focus measures
                // fall as more pixels span the same edge, so measuring at the camera's own resolution made the thresholds
                // depend on the phone and on how large the mouth was in frame: the same sharp mouth read 9.69 at a 144 px
                // crop and 0.36 at 432 px, so a 1080p frame with a small mouth failed "sharp" on every frame. The crop box
                // follows the mouth (1.5x its width), so a fixed output size means a fixed number of pixels per tooth.
                const mwPx = mw * W;
                const bwN = Math.max(24, Math.round(mwPx * 1.5)), bhN = Math.max(16, Math.round(mwPx));
                const bx = Math.max(0, Math.min(W - bwN, Math.round(mcx * W - bwN / 2)));
                const by = Math.max(0, Math.min(H - bhN, Math.round(mcy * H - bhN / 2)));
                let luma: MouthLuma | null = null, sharpness: number | null = null, tenengrad: number | null = null, motion: number | null = null;
                if (bwN >= 8 && bhN >= 8) {
                  if (!mouthC.current.c) mouthC.current.c = document.createElement("canvas");
                  const mc = mouthC.current.c;
                  // quantised to 16 px so consecutive frames share a canvas and the pixel diff stays meaningful
                  const cw = Math.max(16, Math.round(bwN / 16) * 16), ch = Math.max(16, Math.round(bhN / 16) * 16);
                  if (mc.width !== cw || mc.height !== ch) { mc.width = cw; mc.height = ch; }
                  try {
                    const mg = mc.getContext("2d", { willReadFrequently: true })!;
                    mg.drawImage(fc, bx, by, bwN, bhN, 0, 0, cw, ch);
                    const d = mg.getImageData(0, 0, cw, ch).data;
                    const lumN = new Array<number>(cw * ch);
                    for (let i = 0, k = 0; i < d.length; i += 4, k++) lumN[k] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                    const rs = resampleLuma(lumN, cw, ch);
                    const lum = rs.luma;
                    const fn = focusNumbers(lum, rs.width, rs.height, prevLum);
                    prevLum = lum;
                    const st0 = lumaStats(lum, rs.width, rs.height);
                    luma = { mean: S.v("mean", st0.mean), clippedHigh: S.v("hi", st0.clippedHigh), clippedLow: S.v("lo", st0.clippedLow), leftMean: S.v("left", st0.leftMean), rightMean: S.v("right", st0.rightMean) };
                    // The sharp gate gets the best of the last ten frames. The cues stay smoothed, but sharpness must not be:
                    // averaging a second of live video refuses a frame that is genuinely in focus because its neighbours
                    // were not. This is what made auto-capture fail on a phone.
                    nowFocus.current = { focus: fn.sharpness, edges: fn.tenengrad };
                    mouthBox.current = { mcx, mcy, mw };
                    best.current.push(fn.sharpness, fn.tenengrad, () => {
                      if (!bestCanvas.current) bestCanvas.current = document.createElement("canvas");
                      const bc = bestCanvas.current; if (bc.width !== fc.width || bc.height !== fc.height) { bc.width = fc.width; bc.height = fc.height; }
                      bc.getContext("2d")!.drawImage(fc, 0, 0);
                      return { canvas: bc, f };
                    });
                    const pk = best.current.read();
                    sharpness = pk?.focus ?? null; tenengrad = pk?.edges ?? null;
                    motion = fn.motion; // diagnostic only: the still gate uses the landmark tracker below
                  } catch { luma = null; sharpness = null; tenengrad = null; motion = null; } // no pixel access, so the pixel gates stay closed
                }
                const mwS = S.v("mw", mw), mcxS = S.v("mcx", mcx), mcyS = S.v("mcy", mcy);
                // raw, unsmoothed positions: smoothing the mouth centre would smooth away the very motion this measures
                tracker.current.push(mcx, mcy, Math.max(1e-4, fwNorm), mw);
                const mo = tracker.current.read();
                const gi: GuideInput = {
                  pose, head,
                  mouthWidth: mwS, frameW: v.videoWidth, mouthCx: mcxS, mouthCy: mcyS,
                  edge, teethShow: S.v("teeth", teethShow), luma, sharpness, tenengrad, motion,
                  jitterPct: mo.jitterPct, widthJitterPct: mo.widthPct,
                  targetYawDeg: shotRef.current?.targetYawDeg ?? null,
                };
                lastGi.current = gi;
                const raw = evaluateGuide(gi);
                const gates = debounce.current.apply(raw.gates);
                const blocking = gates.find((g) => !g.pass) ?? null;
                const ready = !blocking;
                {
                  const ty = tally.current; ty.frames += 1;
                  for (const g of gates) { const e = (ty.gates[g.id] ||= { failed: 0, firstBlocker: 0 }); if (!g.pass) e.failed += 1; }
                  if (blocking) ty.gates[blocking.id].firstBlocker += 1;
                  if (gates.some((g) => g.id === "pose" && !g.pass) && gi.head) { const pr = (ty.poseReasons ||= {}); pr[gi.head.reason] = (pr[gi.head.reason] || 0) + 1; }
                  ty.failingNow = gates.filter((g) => !g.pass).map((g) => ({ id: g.id, value: String(g.value) }));
                }
                let cue = blocking?.cue ?? "Hold still";
                // a cue that changes faster than the eye can read is a glitch: hold each one for a moment
                if (cue !== cueHold.current.text) {
                  if (now - cueHold.current.at < 450) cue = cueHold.current.text;
                  else cueHold.current = { text: cue, at: now };
                }
                const lk = lock.current.push(ready, { x: mcx, y: mcy }, Math.max(1e-4, fwNorm), now);
                setGuide({ cue, ready, progress: lk.progress, gates: gateChecklist({ gates, ready, cue, blocking }) });
                setDbg(`${GUIDE_VERSION} ${W}x${H} aspect ${aspect.toFixed(2)} | ${gates.map((g) => `${g.id}${g.pass ? "+" : "-"} ${g.value}`).join(" | ")}`);
                if (lk.fire) {
                  fired.current = true;
                  const cond = conditionsOf(gi);
                  cond.sessionShot = shotRef.current?.sessionShot ?? null;
                  cond.gateTally = JSON.parse(JSON.stringify(tally.current));
                  const bf = best.current.read();
                  void deliver(bf?.payload.canvas ?? fc, bf?.payload.f ?? f, cond);
                }
              }
            }
          }
        }
      } catch (e) { console.warn("[live] frame skipped", e); }
      const v2: any = vRef.current;
      if (v2 && "requestVideoFrameCallback" in v2) v2.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // a paused video or a lost callback would freeze the loop: poke it
    const dog = setInterval(() => { const v = vRef.current; if (v && v.srcObject && v.paused) void v.play().catch(() => {}); if (!stop) requestAnimationFrame(() => {}); }, 1000);
    return () => { stop = true; clearInterval(dog); };
  }, [facing]);

  /**
   * The shutter. The automatic fire is the normal path; the button also works when the guide has not passed, because a
   * person looking at their own mouth can judge a photo the gates cannot, and being locked out of the camera is worse
   * than a photo that does not meet every condition. Such a photo keeps its real readings and is marked as not taken
   * under the guide.
   */
  const snap = useCallback((force = false) => {
    if ((!force && !guide?.ready) || fired.current) return;
    const v = vRef.current;
    if (!v || !v.videoWidth) return;
    const bf = !force ? best.current.read() : null;
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    // guided (ready) shutter saves the buffered frame the gate read; the forced one saves this frame and its own numbers
    c.getContext("2d")!.drawImage(bf ? bf.payload.canvas : v, 0, 0);
    fired.current = true;
    const cond = lastGi.current
      ? conditionsOf(lastGi.current)
      : conditionsOf({ pose: null, mouthWidth: 0, mouthCx: 0.5, mouthCy: 0.5, edge: false, teethShow: 0, luma: null, sharpness: null });
    if (!guide?.ready) cond.notUnderGuide = true;
    if (force) { const nf = nowFocus.current; cond.sharpness = nf.focus === null ? null : Math.round(nf.focus * 100) / 100; cond.tenengrad = nf.edges === null ? null : Math.round(nf.edges * 100) / 100; }
    cond.sessionShot = shotRef.current?.sessionShot ?? null;
    cond.capturePx = `${c.width}x${c.height}`;
    cond.captureSource = "frame";
    cond.gateTally = JSON.parse(JSON.stringify(tally.current));
    onSnapshot(c, bf ? bf.payload.f : lastRaw.current, cond);
  }, [guide?.ready, onSnapshot]);
  const T = (k: keyof typeof tog, label: string) => (
    <button key={k} type="button" aria-pressed={tog[k]} onClick={() => setTog((s) => ({ ...s, [k]: !s[k] }))}
      style={{ color: "#fff", background: tog[k] ? "rgba(34,211,238,.18)" : "rgba(255,255,255,.06)", opacity: tog[k] ? 1 : 0.6 }} className={`flex items-center rounded-full border px-3 py-1.5 text-xs font-medium ${tog[k] ? "border-cyan-400/60" : "border-white/10"}`}>
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white" dir="ltr" data-testid="livecam">
      <div className="relative flex-1 overflow-hidden">
        <video ref={vRef} playsInline muted className="absolute inset-0 h-full w-full object-cover opacity-0" />
        <canvas ref={cvRef} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`} data-testid="live-overlay" />
        {loading && !camErr && (
          <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3" role="status">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-white/70 border-t-transparent" />
            <p className="rounded-full bg-black/55 px-4 py-1 text-sm">Loading face tracking {pct < 100 ? `${pct}%` : "..."}</p>
          </div>
        )}
        {(camErr || error) && <p role="alert" className="absolute inset-x-4 top-1/2 rounded-xl bg-black/70 p-4 text-center">The camera could not start. Allow camera access in the browser and try again.</p>}

        {/* the one thing to do right now */}
        {guide && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 px-6 text-center" data-testid="guide-cue-big">
            <span className={`inline-block rounded-2xl px-5 py-3 text-xl font-semibold ${guide.ready ? "bg-emerald-400 text-black" : "bg-black/70 text-white"}`}>
              {guide.ready ? (guide.progress > 0 ? "Hold still" : "Ready") : guide.cue}
            </span>
          </div>
        )}
        {stale && (
          <button type="button" onClick={() => location.reload()} style={{ background: "#f59e0b", color: "#000" }} className="absolute inset-x-4 bottom-24 z-20 rounded-xl px-4 py-3 text-sm font-semibold">A newer version is ready. Tap to reload.</button>
        )}

        <div className="absolute inset-x-0 top-0 z-20 flex items-start justify-between p-3">
          <div>
            <p className="text-sm font-bold drop-shadow">Lumina<span className="text-cyan-300">Ultra</span></p>
            {shot?.shotLabel && <p className="mt-0.5 max-w-[52vw] text-xs font-semibold text-cyan-200 drop-shadow" data-testid="shot-label">{shot.shotLabel}</p>}
          </div>
          <div className="flex gap-2">
            <button type="button" aria-label="Flip camera" className="rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>Flip</button>
            <button type="button" aria-label="Close" className="rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium" onClick={onClose}>Close</button>
          </div>
        </div>

        {/* compact gate indicator and shutter status */}
        <div className="absolute inset-x-0 bottom-0 z-20 p-3" data-testid="guide">
          <div className="rounded-2xl bg-black/60 px-3 py-2 backdrop-blur">
            <div className="flex items-center gap-2">
              <div className="flex flex-wrap gap-1" aria-hidden>
                {(guide?.gates ?? []).map((g, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${g.pass ? "bg-emerald-400" : "bg-amber-400"}`} />)}
              </div>
              <span className="text-[11px] text-white/80" data-testid="guide-count">{guide ? `${guide.gates.filter((g) => g.pass).length}/${guide.gates.length} ready` : "starting"}</span>
              <button type="button" className="ms-auto rounded-full border border-white/20 px-3 py-1 text-[11px]" onClick={() => setOpen((o) => !o)} data-testid="guide-details">{open ? "Hide details" : "Details"}</button>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded bg-white/15"><div className="h-full bg-cyan-400" style={{ width: `${Math.round((guide?.progress ?? 0) * 100)}%` }} /></div>
            <p className="mt-1.5 text-xs text-white/70" data-testid="guide-status">
              {guide?.ready ? "Taking the photo" : guide ? `Locked: ${guide.cue}` : "Looking for a face"}
            </p>
            {guide && !guide.ready && guide.gates.filter((g) => !g.pass).length === 1 && (
              <p className="mt-0.5 text-[11px] text-amber-200/90" data-testid="guide-single-value">{guide.gates.find((g) => !g.pass)?.label}: {guide.gates.find((g) => !g.pass)?.value}</p>
            )}
          </div>
        </div>
      </div>

      {open && (
        <div className="max-h-[52vh] space-y-3 overflow-auto border-t border-white/10 bg-neutral-900/95 px-3 pb-4 pt-3" data-testid="guide-panel">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Overlay layers">
            {T("facial", "Facial")}{T("dental", "Dental")}{T("gingival", "Gingival")}{T("measures", "Numbers")}{T("refs", "Ref. lines")}
          </div>
          {face && ro && tog.measures && (
            <div className="grid grid-cols-3 gap-2" data-testid="live-bars">
              {([
                ["Symmetry", `${ro.sym.toFixed(0)}%`, 100 - ro.sym, 10, 20],
                ["Midline", `${Math.abs(ro.mid).toFixed(1)}%`, Math.abs(ro.mid), 2, 4],
                ["Cant", `${Math.abs(ro.cant).toFixed(1)}°`, Math.abs(ro.cant), 2, 4],
              ] as [string, string, number, number, number][]).map(([k, v, d, g1, g2]) => (
                <div key={k} className="text-center text-xs font-medium">
                  <div className={`h-[3px] rounded ${d <= g1 ? "bg-emerald-400" : d <= g2 ? "bg-amber-400" : "bg-rose-400"}`} />
                  <div className="mt-1">{k} <b>{v}</b></div>
                </div>
              ))}
            </div>
          )}
          <div className="text-xs text-white/80" data-testid="live-readout">
            {ro && face ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span>Cant {Math.abs(ro.cant).toFixed(1)}°</span>
                <span>Midline {Math.abs(ro.mid).toFixed(1)}%</span>
                <span>Sym {ro.sym.toFixed(0)}%</span>
                <span>Smile width {ro.width.toFixed(0)}%</span>
                <span>Teeth show {ro.show.toFixed(0)}%</span>
              </div>
            ) : <span className="text-white/50">Looking for a face...</span>}
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]" data-testid="guide-gates">
            {(guide?.gates ?? []).map((g) => (
              <li key={g.label} className={g.pass ? "text-emerald-300" : "text-amber-200"}>
                <span>{g.pass ? "\u2713" : "\u2022"} {g.label}</span>
                {showValues && <span className="block text-white/50">{g.value}</span>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded-full border border-white/20 px-3 py-1.5 text-xs" onClick={() => setShowValues((v) => !v)} data-testid="guide-values">{showValues ? "Hide measured values" : "Measured values"}</button>
            <button type="button" onClick={() => snap(false)} data-testid="snapshot" style={{ background: guide?.ready ? "#22d3ee" : "rgba(255,255,255,.12)", color: guide?.ready ? "#000" : "rgba(255,255,255,.6)" }} className="rounded-xl px-4 py-2 text-sm font-semibold">
              {guide?.ready ? "Take the photo now" : "Take the photo now"}
            </button>
            {!guide?.ready && (
              <button type="button" onClick={() => snap(true)} data-testid="snapshot-anyway" className="rounded-xl border border-amber-300/60 px-3 py-2 text-xs font-semibold text-amber-200">
                Take it anyway
              </button>
            )}
          </div>
          {showValues && <p className="break-all text-[10px] leading-snug text-white/45" data-testid="guide-debug">{dbg}</p>}
          <p className="text-[10px] leading-snug text-white/40">Guide {GUIDE_VERSION}. The shutter opens only when every condition holds for about a second, then it takes the photo itself. This narrows the capture conditions; it does not make two sessions give identical numbers. To use a photo you already have, close this and choose a photo: it is marked as not captured under the guide.</p>
          <p className="mt-0.5 text-[10px] leading-snug text-white/35" data-testid="build-id">Build {__BUILD_ID__}{perf ? ` | ${perf}` : ""}{diag ? ` | ${diag}` : ""}{align ? ` | ${align}` : ""}</p>
        </div>
      )}
    </div>
  );
}

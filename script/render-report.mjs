/**
 * Render the dentist report in both modes, from a case built out of a real traced frame, and save the two canvases as PNGs.
 *
 * Why a harness: the report is canvas-drawn inside the app, and the claim under test is what a reader sees on the pixels, not
 * that a function returned a string. So this builds the input from the frame's own traced contours (real boxes, real widths,
 * real W/H), runs the app's own screening and resolver over them, draws the report, and photographs it.
 *
 * What is real and what is placed:
 *   - the tooth geometry is the frame's traced contours, scaled from working to source coordinates;
 *   - the widths are the traced pixel widths divided by the traced central width, which is the app's own uncalibrated path;
 *   - the face landmarks are placed on this frame (there is no face mesh here), so anything the report reads off the eye line,
 *     the facial midline or the mouth corners is a landmark set on a photo, not a captured case's face mesh;
 *   - the design's basis sentences are written the way autoDesign writes them; they are fixture copy, not measurements.
 *
 * Usage:
 *   node script/render-report.mjs --photo P --contours J --frame F --out-dir D [--refuse 11] [--calibrated]
 */
// esbuild is not a dependency of this repo: it is the copy tsx carries, so it is resolved from there rather than assumed
const ESBUILD = [
  "/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js",
  "/usr/lib/node_modules/esbuild/lib/main.js",
].find((p) => existsSync(p));
if (!ESBUILD) throw new Error("esbuild not found: the harness bundles the report's modules with the copy tsx carries");
const { build } = await import("file://" + ESBUILD);
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const repo = path.resolve(import.meta.dirname, "..");
const photoPath = arg("photo");
const contoursPath = arg("contours");
const frameName = arg("frame", "clinical-sample");
const outDir = arg("out-dir", "/downloads");
const refuse = (arg("refuse", "") || "").split(",").filter(Boolean).map(Number);
const calibrated = args.includes("--calibrated");
// the design image the app would draw: the panel's own render, cropped to the frame. Without it the harness draws the raw
// mask contours on the photo, which is the finder's blob rather than the proposed outline the report shows a dentist.
const designImagePath = arg("design-image", "");
// how far the placed facial midline is moved from the central gap. The axis column does not read it: this is how the harness
// shows that a disagreement in the axis column comes from the traced contour, not from where the midline was put.
const midShift = Number(arg("mid-shift", "0"));
if (!photoPath || !contoursPath) {
  console.error("usage: node script/render-report.mjs --photo P --contours J [--frame F] [--out-dir D] [--refuse 11,21]");
  process.exit(2);
}

const dir = mkdtempSync(path.join(tmpdir(), "report-"));
const entry = path.join(dir, "entry.ts");
writeFileSync(
  entry,
  [
    `export { renderDentistReport, compactCards, cardBoxes, CARD } from ${JSON.stringify(path.join(repo, "client/src/lib/dentistReport.ts"))};`,
    `export { screen } from ${JSON.stringify(path.join(repo, "client/src/lib/screening.ts"))};`,
    `export { resolveFromDesign } from ${JSON.stringify(path.join(repo, "client/src/lib/resolvedValues.ts"))};`,
  ].join("\n"),
);
const bundle = path.join(dir, "bundle.js");
await build({
  entryPoints: [entry],
  bundle: true,
  format: "iife",
  globalName: "App",
  outfile: bundle,
  loader: { ".ts": "ts" },
  logLevel: "error",
  platform: "browser",
});

const js = readFileSync(bundle, "utf8");
const frames = JSON.parse(readFileSync(contoursPath, "utf8")).frames;
const frame = frames.find((f) => f.frame.includes(frameName)) ?? frames[0];
const photoB64 = readFileSync(photoPath).toString("base64");
const photoMime = photoPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
const designB64 = designImagePath ? readFileSync(designImagePath).toString("base64") : "";
const designMime = designImagePath && designImagePath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";

const NAMES = { 11: "Central incisor", 21: "Central incisor", 12: "Lateral incisor", 22: "Lateral incisor", 13: "Canine", 23: "Canine", 14: "First premolar", 24: "First premolar" };
const GOAL = {
  midline: "coincident",
  "midline-angle": "under 2°",
  "incisal-plane": "level",
  "smile-arc": "consonant",
  "gum-show": "0 to 2 mm",
  "incisal-asym": "under 5%",
};
const SRC = {
  midline: ["Face mesh facial midline and the gap between the centrals", "landmarks"],
  "midline-angle": ["The same two midlines, as an angle", "landmarks"],
  "incisal-plane": ["The line through the incisal edges of the traced teeth", "traced edges"],
};

function page(mode) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}canvas{display:block}</style></head>
<body><canvas id="rep"></canvas><pre id="info" hidden></pre>
<script>${js}</script>
<script>
(async () => {
const FRAME = ${JSON.stringify(frame)};
const PHOTO = "data:${photoMime};base64,${photoB64}";
const DESIGN = ${JSON.stringify(designB64)} ? "data:${designMime};base64,${designB64}" : "";
const MODE = ${JSON.stringify(mode)};
const MID_SHIFT = ${JSON.stringify(midShift)};
const REFUSE = ${JSON.stringify(refuse)};
const CALIBRATED = ${JSON.stringify(calibrated)};
const NAMES = ${JSON.stringify(NAMES)};
const GOAL = ${JSON.stringify(GOAL)};
const SRC = ${JSON.stringify(SRC)};

// the dump names the working-to-source scale k; older dumps named it scaleWorkingToSource
const k = FRAME.k ?? FRAME.scaleWorkingToSource;
const raw = FRAME.teeth.map((t) => {
  // the contour dump stores points as [x, y] pairs, in working coordinates
  const pts = t.points.map((p) => ({ x: p[0] * k, y: p[1] * k }));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { fdi: t.fdi, pts, bx: x0, by: y0, bw: x1 - x0, bh: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
});
// the long axis of the traced outline, by shape moments: the same first read the app takes, and only that one
const axisDeg = (pts) => {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  // the axis nearest vertical, signed the way the app signs it: positive leans toward the image right
  let a = (th * 180) / Math.PI;
  while (a > 90) a -= 180;
  while (a < -90) a += 180;
  const lean = a > 45 ? a - 90 : a < -45 ? a + 90 : a;
  return lean;
};

const front = raw.filter((t) => t.fdi !== 14 && t.fdi !== 24);
const extra = raw.filter((t) => t.fdi === 14 || t.fdi === 24);
const cw = (front.find((t) => t.fdi === 11) || front[0]).bw;
// The crown heights: this frame has no visible gum line (the upper lip covers it), which is what the app itself reports for
// every tooth here, so no crown height was placed and no ratio exists. The row flags below are the state the app puts on each
// row for that case; the harness carries them because it builds the design from the traced contours rather than from the
// pipeline. The bounding-box height is the visible part of the crown, not a crown height, so it is not used as one.
const NO_GUM_LINE = ${JSON.stringify(!args.includes("--with-heights"))};
const tracedRows = front.map((t) => ({
  fdi: t.fdi,
  wMm: CALIBRATED ? t.bw / (cw / 8.5) : (8.5 * t.bw) / cw,
  wh: NO_GUM_LINE ? null : t.bh / t.bw,
  ...(NO_GUM_LINE ? { heightNotPlaced: true } : {}),
  axisDeg: axisDeg(t.pts),
  axisSpreadDeg: 0,
}));

// the design the report draws beside the photo: the photo with the traced outlines on it
const designCanvas = document.createElement("canvas");
designCanvas.width = FRAME.sourceWidth; designCanvas.height = FRAME.sourceHeight;
const dctx = designCanvas.getContext("2d");
const img = new Image();
await new Promise((res) => { img.onload = res; img.src = PHOTO; });
dctx.drawImage(img, 0, 0, designCanvas.width, designCanvas.height);
if (DESIGN) {
  // the panel's own render, cropped to the frame: the design image the app puts beside the photo
  const dimg = new Image();
  await new Promise((res, rej) => { dimg.onload = res; dimg.onerror = rej; dimg.src = DESIGN; });
  dctx.drawImage(dimg, 0, 0, designCanvas.width, designCanvas.height, 0, 0, designCanvas.width, designCanvas.height);
} else {
  dctx.strokeStyle = "rgba(255,255,255,0.95)"; dctx.lineWidth = 3;
  for (const t of raw.filter((q) => q.fdi !== 14 && q.fdi !== 24)) { dctx.beginPath(); t.pts.forEach((p, i) => (i ? dctx.lineTo(p.x, p.y) : dctx.moveTo(p.x, p.y))); dctx.closePath(); dctx.stroke(); }
}

const before = document.createElement("canvas");
before.width = designCanvas.width; before.height = designCanvas.height;
before.getContext("2d").drawImage(img, 0, 0);

const d3 = {
  traced: tracedRows.map((t) => ({ fdi: t.fdi, name: NAMES[t.fdi], wMm: t.wMm, wh: t.wh, axisDeg: t.axisDeg, axisSpreadDeg: 0, ...(t.heightNotPlaced ? { heightNotPlaced: true } : {}) })),
  extra: extra.map((t) => ({ fdi: t.fdi, name: NAMES[t.fdi], wMm: (8.5 * t.bw) / cw, wh: t.bh / t.bw })),
  basis: {
    midline: "the facial midline from the face landmarks, and the gap between the two central outlines",
    plane: "the line through the incisal edges of the traced front teeth, fitted by least squares",
  },
  incBasis: "a quadratic fitted to the incisal edge points of the traced front teeth",
  gumShown: !NO_GUM_LINE,
  lenSkipped: NO_GUM_LINE ? tracedRows.length : 0,
  scaleTag: CALIBRATED ? "calibrated" : "assumed",
};

// the screening rows, from the app's own function over this frame's boxes
const screenTeeth = raw.map((t) => ({ cx: t.cx, cy: t.cy, bx: t.bx, by: t.by, bw: t.bw, bh: t.bh, incisalDown: true, solidity: 0.92 }));
const c11 = front.find((t) => t.fdi === 11), c21 = front.find((t) => t.fdi === 21);
// the dental midline is the gap between the two centrals, not the midpoint of their left edges
const midX = (c11.bx + c11.bw + c21.bx) / 2 + MID_SHIFT;
const ctop = (c11.by + c21.by) / 2;
const incisalY = front.reduce((s, t) => s + t.by + t.bh, 0) / front.length;
const lowerLip = Array.from({ length: 7 }, (_, i) => ({ x: 190 + i * 200, y: incisalY + 70 + 16 * Math.abs(i - 3) }));
const rows = App.screen({
  // landmarks placed on this frame: an eye line above the teeth, a facial midline through the central gap, the mouth corners,
  // and an upper lip edge just above the central tooth tops so the gum-show row has the two points it reads
  face: {
    ipl: [{ x: 120, y: 150 }, { x: 1450, y: 150 }],
    mid: [{ x: midX, y: 60 }, { x: midX, y: 700 }],
    com: [{ x: 90, y: 560 }, { x: 1480, y: 560 }],
    lowerLip,
    marks: {
      glabella: { x: midX, y: 60 },
      subnasale: { x: midX, y: 430 },
      stomion: { x: midX, y: 560 },
      menton: { x: midX, y: 720 },
      upperLip: { x: midX, y: ctop - 8 },
    },
  },
  teeth: screenTeeth,
  region: { x0: 0, y0: 0 },
});

const resolved = App.resolveFromDesign({
  design: {
    teeth: raw.map((t) => ({
      fdi: t.fdi,
      // a refused tooth: the outline the finder had is not the proposal's, by most of a crown, so identity fails
      real: REFUSE.includes(t.fdi) ? t.pts.map((p) => ({ x: p.x + t.bw * 0.8, y: p.y + t.bh * 0.4 })) : t.pts,
      poly: t.pts,
      widthRel: t.bw / cw,
      wh: t.bh / t.bw,
      extra: t.fdi === 14 || t.fdi === 24,
    })),
    traced: tracedRows,
  },
});

const input = {
  before, design: designCanvas, rows, goals: GOAL, sources: SRC, design3: d3, flags: [],
  resolved,
  clinic: "Fixture clinic", patient: "Fixture patient", caseId: "fx-" + FRAME.sourceWidth, date: "8/12/2026",
  // The four tests the capture check actually makes, named, with no confidence letter standing in for them and no claim about
  // the capture standard. The app's own line (studio.tsx) now reads the same way.
  // PLACED, NOT COMPUTED, and it must not claim a verdict: the harness does not run evaluateCapture. The app's own gate on this
  // frame rejects it (the audit ran evaluateCapture: acceptable false, exposure the failing term, blown highlights well past the
  // limit), so any line here that reads as a pass is false about checks that ran. The four tests are named; the verdict is left
  // to the gate the render does not call.
  captureLine: "Photo capture: the four checks it makes are sharpness, even lighting, resolution and mouth framing. The gum margin is not one of those four: the capture step does not look at the gum margin, the lip or the gingival display, so a passed capture is not a claim that the crowns are fully visible. This report does check the gum margin once the outlines exist, and says on each tooth where it could not. Source: imported photo, not captured under the guide.",
  resolutionLine: "Analysis resolution 1280 px wide, from a 1572 px photo.",
  scaleLine: CALIBRATED ? "calibrated on the entered central width" : "no caliper calibration: the mm column assumes a central incisor is 8.5 mm wide, so it moves with that assumption; the ratio column needs no scale",
  consentRecorded: true,
  calibrated: CALIBRATED,
  compact: MODE === "compact",
};
const rep = App.renderDentistReport(input);

// THE CARD CHECK, on the layout the draw uses: every card carries a reference, and the value's last line ends above it.
const cards = App.compactCards(input);
const boxes = App.cardBoxes(rep.getContext("2d"), cards);
const CARD = App.CARD;
const bad = boxes.filter((b) => {
  const valueBottom = CARD.padTop + 36 + (b.valueLines.length - 1) * CARD.valueLh + 6;
  return !b.ref || !b.ref.trim() || valueBottom > b.refY;
});
if (bad.length) throw new Error("card layout: " + bad.map((b) => b.label + ": value ends at " + (CARD.padTop + 36 + (b.valueLines.length - 1) * CARD.valueLh) + ", reference at " + b.refY + ", ref [" + b.ref + "]").join(" | "));
const cardReport = boxes.map((b) => b.label + " = [" + b.value + "] against [" + b.ref + "] (" + b.valueLines.length + " line(s))");

const el = document.getElementById("rep");
el.width = rep.width; el.height = rep.height;
el.getContext("2d").drawImage(rep, 0, 0);
document.getElementById("info").textContent = "@@" + JSON.stringify({
  w: rep.width, h: rep.height,
  rows: rows.map((r) => ({ id: r.id, label: r.label, value: r.value, unreliable: r.unreliable || null })),
  cards: cardReport,
  midX: Math.round(midX),
  axes: tracedRows.map((t) => t.fdi + ":" + (t.axisDeg === null ? "null" : t.axisDeg.toFixed(1))),
}) + "@@";
document.title = "ready " + rep.width + "x" + rep.height;
})().catch((e) => { document.title = "error " + e.message; document.body.insertAdjacentHTML("beforeend", "<pre id=err>" + String(e && e.stack || e) + "</pre>"); });
</script></body></html>`;
}

function chrome(extra, what) {
  const r = spawnSync("google-chrome", ["--headless", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", ...extra], { stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0)
    throw new Error("chrome failed for " + what + " (status " + r.status + ")\nstderr: " + String(r.stderr || "").split("\n").filter((l) => !l.includes("dbus")).join("\n").slice(0, 700));
  return String(r.stdout || "");
}

const written = [];
for (const mode of ["compact", "full"]) {
  const htmlPath = path.join(dir, "report-" + mode + ".html");
  writeFileSync(htmlPath, page(mode));
  // first pass: let the page draw and report its size
  const dom = chrome(["--virtual-time-budget=8000", "--dump-dom", "file://" + htmlPath], mode);
  // the page marks its JSON with @@ so nothing in a card's own text can end the match early
  const raw = /@@([\s\S]*?)@@/.exec(dom.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  const m = raw ? [raw[0], null, null, null, null] : null;
  if (!m) {
    const err = /<pre id="err">([\s\S]*?)<\/pre>/.exec(dom.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
    throw new Error("no size in the page for " + mode + ": " + (err ? err[1].slice(0, 1200) : dom.slice(0, 400)));
  }
  const info = JSON.parse(raw[1]);
  const shot = path.join(outDir, "report-" + mode + (refuse.length ? "-refused" : "") + ".png");
  chrome(["--virtual-time-budget=8000", "--window-size=" + info.w + "," + info.h, "--screenshot=" + shot, "file://" + htmlPath], mode);
  written.push({ mode, w: info.w, h: info.h, shot, rows: info.rows, cards: info.cards, axes: info.axes, midX: info.midX });
}

for (const r of written) console.log(r.mode, r.w + "x" + r.h, r.shot);
// the rows as the report received them, so the reading of the cards can be checked against the values behind them
for (const r of written.slice(0, 1)) {
  for (const row of r.rows) console.log("  row " + row.id + " | " + row.label + " | " + row.value + (row.unreliable ? " [unreliable]" : ""));
  for (const c of r.cards) console.log("  card " + c);
  console.log("  axis " + (r.axes || []).join(" ") + "   (placed midline at x=" + r.midX + ")");
}

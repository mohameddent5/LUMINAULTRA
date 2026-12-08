/**
 * Render the design panel headlessly: (clinical photograph, per-tooth contours) in, one PNG out.
 *
 * There is no bundler and no npm install on this path. The renderer is the repository's own
 * client/src/lib/panelRender.ts; Node strips its type annotations with the built-in
 * module.stripTypeScriptTypes, the photo goes in as a data URL, and headless Chrome draws the canvas and screenshots it
 * at exactly the panel's pixel size. What comes out is the same drawing code the app runs, not a second implementation.
 *
 * Usage:
 *   node script/render-panel.mjs --photo /downloads/frame.png --contours fixture.json --out /downloads/panel.png
 *        [--width 1572] [--style '{"lineWidth":2.4}']
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const photoPath = arg("photo");
const contoursPath = arg("contours");
const outPath = arg("out");
if (!photoPath || !contoursPath || !outPath) {
  console.error("usage: node script/render-panel.mjs --photo P --contours J --out O [--width 1572] [--style JSON]");
  process.exit(2);
}
const widthArg = arg("width", "");
const width = Number(widthArg || 0);
const styleOverride = arg("style", "{}");

const mime = photoPath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";

/** Width and height of a PNG or JPEG from its header, so the screenshot is exactly the canvas. */
function imageSize(buf) {
  if (buf.slice(1, 4).toString() === "PNG") return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    }
    i += 2 + len;
  }
  throw new Error("cannot read image size");
}
const src = imageSize(readFileSync(photoPath));
const outWidth = width || src.w;
const height = Math.round((outWidth * src.h) / src.w);
const photoB64 = readFileSync(photoPath).toString("base64");
const contours = JSON.parse(readFileSync(contoursPath, "utf8"));
const frameSelector = arg("frame", "");
/**
 * Two input shapes: a plain {teeth:[{fdi, points}]} fixture, or the tracer's handset dump
 * {frames:[{frame, sourceWidth, sourceHeight, teeth:[{fdi, points|null, reason}]}]}. Contours in the dump are already in
 * source pixels, so nothing is rescaled here; the frame's own size sets the panel width.
 */
let teeth;
let frameMeta = null;
if (Array.isArray(contours.frames)) {
  const pick =
    contours.frames.find((f) => frameSelector && String(f.frame).includes(frameSelector)) ?? contours.frames[0];
  if (!pick) throw new Error("no frames in the contours file");
  frameMeta = pick;
  teeth = (pick.teeth ?? [])
    .filter((t) => Array.isArray(t.points) && t.points.length >= 5)
    .map((t) => ({
      fdi: t.fdi,
      points: t.points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)),
    }));
  const skipped = (pick.teeth ?? []).filter((t) => !Array.isArray(t.points) || t.points.length < 5);
  if (skipped.length) console.error("no contour: " + skipped.map((t) => t.fdi + (t.reason ? " (" + t.reason + ")" : "")).join(", "));
} else {
  teeth = (contours.teeth ?? []).map((t) => ({
    fdi: t.fdi,
    points: t.points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)),
  }));
}

const tsSource = readFileSync(path.join(process.cwd(), "client/src/lib/panelRender.ts"), "utf8");
const jsSource = stripTypeScriptTypes(tsSource, { mode: "strip" });
// fail loudly on a broken module instead of screenshotting a blank canvas
const checkPath = path.join(tmpdir(), "panel-check.mjs");
writeFileSync(checkPath, jsSource);
execFileSync("node", ["--check", checkPath], { stdio: "inherit" });

const dir = mkdtempSync(path.join(tmpdir(), "panel-"));
const htmlPath = path.join(dir, "panel.html");
const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#000}canvas{display:block}</style></head>
<body><canvas id="panel"></canvas>
<script type="module">
${jsSource}
const img = new Image();
img.onload = () => {
  const c = document.getElementById("panel");
  c.width = ${outWidth}; c.height = ${height};
  const ctx = c.getContext("2d");
  renderPanel(ctx, {
    image: img,
    teeth: ${JSON.stringify(teeth)},
    style: Object.assign({ width: ${outWidth}, height: ${height} }, ${styleOverride}),
  });
  document.title = "done";
};
img.onerror = () => { document.title = "error"; };
img.src = "data:${mime};base64,${photoB64}";
</script></body></html>`;
writeFileSync(htmlPath, html);

execFileSync(
  "google-chrome",
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--window-size=" + outWidth + "," + height,
    "--virtual-time-budget=8000",
    "--screenshot=" + outPath,
    "file://" + htmlPath,
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
console.log(outPath, outWidth + "x" + height + (frameMeta ? " frame=" + frameMeta.frame : ""), teeth.length + " crowns");

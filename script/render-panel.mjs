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
 * Crowns whose cervical margin the frame does not show, as a comma list of FDIs. The panel cannot read that off a
 * contour - a lip over the margin looks like a margin in the trace - so the caller states it, having looked at the frame,
 * and the cervical end of those forms is drawn broken instead of solid.
 */
/**
 * Crowns the detection side has refused, as a comma list of FDIs. The dump carries a verdict for at most the first one in
 * its prose, so the rest arrive as a list: a refused crown is drawn as its own trace, dashed, and takes no part in the
 * arc, the contacts, the midline or the anatomy.
 */
const refusedExtra = new Set(
  arg("refused", "").split(",").map((v) => Number(v.trim())).filter((v) => Number.isFinite(v) && v > 0),
);
/**
 * The highest point on each tooth where the photograph shows enamel, as `11:238,21:226` in source pixels. The panel
 * cannot read it off a contour, so the caller states it; every part of the form above it is drawn broken. A tooth with no
 * entry gets a wholly broken outline, because then nothing is known about where its gum is.
 */
const enamelTop = new Map(
  arg("enamel-top", "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => {
      const [fdi, y] = v.split(":");
      return [Number(fdi), Number(y)];
    })
    .filter(([fdi, y]) => Number.isFinite(fdi) && Number.isFinite(y)),
);
/**
 * Use each tooth's own traced top as its enamel top, for a frame where the detection side has not sent the value yet. The
 * panel says so in the caption: the trace's box top is not the enamel boundary, and on a mask that runs up into the lip it
 * is the lip.
 */
const enamelTopFromTrace = args.includes("--enamel-top-from-trace");
const cervicalTruncated = new Set(
  arg("cervical-truncated", "").split(",").map((v) => Number(v.trim())).filter((v) => Number.isFinite(v) && v > 0),
);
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
  const sentence = String(pick.pipelineRefusal ?? "");
  const refusedInSentence = [...sentence.matchAll(/tooth\s+(\d{2})/g)].map((m) => Number(m[1]));
  teeth = (pick.teeth ?? [])
    .filter((t) => Array.isArray(t.points) && t.points.length >= 5)
    .map((t) => ({
      fdi: t.fdi,
      points: t.points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)),
      refused: t.verified === false || refusedInSentence.includes(t.fdi) || refusedExtra.has(t.fdi),
      cervicalTruncated: cervicalTruncated.has(t.fdi),
      enamelTopY: enamelTop.has(t.fdi) ? enamelTop.get(t.fdi) : (t.enamelTopY ?? null),
      enamelTopFromTrace: enamelTopFromTrace || t.enamelTopFromTrace === true,
    }));
  const skipped = (pick.teeth ?? []).filter((t) => !Array.isArray(t.points) || t.points.length < 5);
  if (skipped.length) console.error("no contour: " + skipped.map((t) => t.fdi + (t.reason ? " (" + t.reason + ")" : "")).join(", "));
} else {
  teeth = (contours.teeth ?? []).map((t) => ({
    fdi: t.fdi,
    points: t.points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)),
    refused: refusedExtra.has(t.fdi),
    cervicalTruncated: cervicalTruncated.has(t.fdi),
    enamelTopY: enamelTop.has(t.fdi) ? enamelTop.get(t.fdi) : (t.enamelTopY ?? null),
    enamelTopFromTrace,
  }));
}

/**
 * Bundle the renderer and its relative imports into one script: strip each file's types, drop the import statements and
 * the export keywords, and concatenate dependencies first. No bundler, no npm install, and the harness runs the
 * repository's own modules rather than a copy.
 */
function bundle(entry) {
  const seen = new Set();
  const parts = [];
  const visit = (file) => {
    const abs = path.resolve(file);
    if (seen.has(abs)) return;
    seen.add(abs);
    const raw = readFileSync(abs, "utf8");
    for (const m of raw.matchAll(/^\s*import[^;]*from\s+["'](\.[^"']+)["'];?/gm)) {
      const dep = path.resolve(path.dirname(abs), m[1].replace(/\.ts$/, "") + ".ts");
      visit(dep);
    }
    let src = stripTypeScriptTypes(raw, { mode: "strip" });
    src = src.replace(/^\s*import[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "");
    src = src.replace(/^export\s+/gm, "");
    parts.push(src);
  };
  visit(entry);
  return parts.join("\n");
}
const jsSource = bundle(path.join(process.cwd(), "client/src/lib/panelRender.ts"));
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
  let summary = null;
  try {
    summary = renderPanel(ctx, {
      image: img,
      teeth: ${JSON.stringify(teeth)},
      style: Object.assign({ width: ${outWidth}, height: ${height} }, ${styleOverride}),
    });
    document.title = "done";
  } catch (e) {
    document.title = "ERR " + String(e && e.stack ? e.stack : e).slice(0, 400);
  }
};
img.onerror = () => { document.title = "ERR image"; };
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
    "--enable-logging=stderr",
    "--screenshot=" + outPath,
    "file://" + htmlPath,
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
console.log(outPath, outWidth + "x" + height + (frameMeta ? " frame=" + frameMeta.frame : ""), teeth.length + " crowns");

/**
 * Print the expansion: every caveat the panel carries, with its tier and the crowns it is about. It comes out of the same
 * renderPanel the screenshot runs - the same code, driven by a context that draws nothing - so this is the panel's own
 * list and not a second copy kept in the harness.
 */
if (args.includes("--caveats")) {
  const geoPath = path.join(tmpdir(), "panel-geo.mjs");
  writeFileSync(geoPath, jsSource + "\nexport { renderPanel };\n");
  const { renderPanel: geometry } = await import(geoPath);
  const noop = () => {};
  const stub = new Proxy(
    {},
    {
      get: (target, key) => {
        if (key === "measureText") return () => ({ width: 0 });
        if (key in target) return target[key];
        return typeof key === "string" ? noop : undefined;
      },
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    },
  );
  const list = geometry(stub, { image: {}, teeth, style: { width: outWidth, height: height } });
  for (const c of list) console.log([c.tier, c.fdi.length ? "FDI " + c.fdi.join(",") : "panel", c.text].join(" | "));
  console.log(list.length + " caveats");
}

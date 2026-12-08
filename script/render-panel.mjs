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
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";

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
/**
 * How the card shows this canvas, when the caller knows it: the CSS width the card gives the canvas and the card's body
 * font size. The caption is drawn at the size that reads as body text after the card scales it, so the number that matters
 * is measured where it is read rather than where it is drawn: on a canvas 1572 wide shown 848 wide the scale is 0.5396 and
 * body size is 30px of canvas type. The two go together and neither has a default, because a guessed ratio is how a caption
 * ends up under body size on the one sentence that must never be small print.
 */
const displayWidth = Number(arg("display-width", "0"));
const bodyCssPx = Number(arg("body-css-px", "0"));
const styleOverride = (() => {
  const base = arg("style", "{}");
  if (!(displayWidth > 0) && !(bodyCssPx > 0)) return base;
  if (!(displayWidth > 0 && bodyCssPx > 0)) {
    console.error("--display-width and --body-css-px go together: the CSS width the card gives the canvas, and the card's body font size");
    process.exit(2);
  }
  const obj = JSON.parse(base || "{}");
  obj.body = { cssPx: bodyCssPx, displayWidth };
  return JSON.stringify(obj);
})();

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
// A number does not say which pixels it is in. The page's canvas is not the photograph's, and a display-space row read as a
// photo-space one draws the whole panel at 81 per cent scale - which looks like a contour in the wrong place, not like a
// unit error. An input that names its space must name the photograph's; anything else is refused here, not rescaled.
const inputSpace = contours && contours.space;
if (inputSpace && inputSpace.name !== "photo") {
  console.error(
    `refusing: the contours are in ${inputSpace.name} space ${inputSpace.width}x${inputSpace.height}; this harness draws in the photograph's own pixels ${src.w}x${src.h}. Convert them with toPhotoSpace and pass the result.`,
  );
  process.exit(3);
}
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
/**
 * The detection's verdict on each contour against the enamel edge, which is what a width is taken against. The dump
 * carries `verified` when the detection has a verdict, and `edgeSupport.within3px` - the share of the contour that sits
 * within three pixels of the enamel edge - when it does not. On clinical-sample those read 0.71 and 0.62 for 11 and 21,
 * 0.43 for 12, and 0.33, 0.18 and 0.07 for 13, 22 and 23: two verified, one partial, three unverified, which is the split
 * the panel is asked to show. The thresholds live here rather than in the renderer, because the verdict is the detection's
 * to make; --width-verification states it outright and skips the derivation.
 */
const widthVerificationOverride = new Map(
  arg("width-verification", "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => {
      const [fdi, verdict] = v.split(":");
      return [Number(fdi), verdict];
    })
    .filter(([fdi, verdict]) => Number.isFinite(fdi) && ["verified", "partial", "unverified"].includes(verdict)),
);
const VERIFIED_AT = 0.6;
const PARTIAL_AT = 0.4;
function widthVerificationOf(t) {
  const override = widthVerificationOverride.get(t.fdi);
  if (override) return override;
  if (t.verified === true) return "verified";
  if (t.verified === false) return "unverified";
  const within = t.edgeSupport && typeof t.edgeSupport.within3px === "number" ? t.edgeSupport.within3px : null;
  if (within === null) return "unverified";
  return within >= VERIFIED_AT ? "verified" : within >= PARTIAL_AT ? "partial" : "unverified";
}
const contactsPath = arg("contacts", "");
let contactLines = [];
let contactGaps = [];
let rejectedContacts = [];
let expectedContacts = [];

/**
 * The detection's contacts, turned into the lines the panel draws and the sides it has to refuse. One interproximal is one
 * line: the two walls that name it are merged, its x is the mean of the DRAWN walls that found it, and its rows are the
 * band those walls were both scored over. The band is a search parameter rather than a height, which is why the line says
 * where a boundary is and never how far it runs.
 */
function buildContacts(file, drawnFdis) {
  if (!file) return { lines: [], gaps: [], rejected: [] };
  const d = JSON.parse(readFileSync(file, "utf8"));
  const k = typeof d.k === "number" ? d.k : 1;
  const all = (d.contacts ?? []).filter((c) => c.found && c.band);
  const sorted = [...all.filter((c) => c.wallClass === "contact")].sort((a, b) => a.xFrame - b.xFrame);
  const clusters = [];
  for (const w of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(w.xFrame - last.xFrame) <= 2) last.members.push(w);
    else clusters.push({ xFrame: w.xFrame, members: [w] });
  }
  const lines = [];
  // what the pixels are checked against: only a boundary with a drawn crown on BOTH sides gets a line, which is the rule
  // the renderer applies and the only claim the check can hold it to
  const expected = [];
  for (const cl of clusters) {
    const mine = cl.members.filter((w) => drawnFdis.includes(w.fdi));
    if (!mine.length) continue;
    const x = mine.reduce((sum, w) => sum + w.xFrame, 0) / mine.length;
    const y0 = Math.max(...mine.map((w) => w.band.y0)) * k;
    const y1 = Math.min(...mine.map((w) => w.band.y1)) * k;
    if (y1 - y0 < 6) continue;
    const line = { x, y0, y1, fdi: cl.members.map((w) => w.fdi) };
    lines.push(line);
    if (new Set(mine.map((w) => w.fdi)).size >= 2) expected.push(line);
  }
  const refused = all.filter((c) => c.wallClass !== "contact" && drawnFdis.includes(c.fdi));
  const gaps = refused.map((c) => ({
    fdi: c.fdi,
    side: c.side,
    reason: c.polarity === "ridge" ? "ridge" : c.polarity === "step" ? "step" : "none",
  }));
  const rejected = refused.map((c) => ({ x: c.xFrame, fdi: c.fdi, side: c.side }));
  return { lines, expected, gaps, rejected };
}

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
      widthVerification: widthVerificationOf(t),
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
    widthVerification: widthVerificationOf(t),
    cervicalTruncated: cervicalTruncated.has(t.fdi),
    enamelTopY: enamelTop.has(t.fdi) ? enamelTop.get(t.fdi) : (t.enamelTopY ?? null),
    enamelTopFromTrace,
  }));
}
// The harness never derives a boundary. It takes the enamel top the page measured, and where there is none it says so
// loudly rather than inventing one from the contour's box: a derived boundary is exactly what the check would then be
// compared against, and two estimates grown from one source cannot check each other.
const withoutTop = teeth.filter((t) => t.enamelTopY == null).map((t) => t.fdi);
if (withoutTop.length) console.error(`no enamel top supplied for ${withoutTop.join(", ")}: the harness does not derive one`);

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
const CHROME_BASE = [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--hide-scrollbars",
  "--force-device-scale-factor=1",
  "--virtual-time-budget=8000",
];

/** the layout the page reported, out of the DOM a headless run dumps */
function layoutFromDom(html, what) {
  const m = /<pre id="layout"[^>]*>([\s\S]*?)<\/pre>/.exec(html);
  if (!m) throw new Error("no layout in the page for " + what + ": " + String(html).slice(0, 300));
  const text = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return JSON.parse(text);
}

function chromeRun(args, what) {
  const r = spawnSync("google-chrome", args, { stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0)
    throw new Error(
      "chrome failed for " + what + " (status " + r.status + ")\nstderr: " +
        String(r.stderr || "").split("\n").filter((l) => !l.includes("dbus")).join("\n").slice(0, 700),
    );
  return String(r.stdout || "");
}

/**
 * The panel is taller than the frame: the photograph at the top, then the band that carries the caption and the tag. The
 * canvas has to be sized from the layout the renderer returns, never from the photograph, or the sentence that makes the
 * drawing honest is clipped off the bottom. So the page is run twice: once to report its layout, once to be photographed at
 * exactly that size.
 */
function renderShot(shotPath, styleJson) {
  const htmlPath = path.join(dir, "panel-" + path.basename(shotPath) + ".html");
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#000}canvas{display:block}</style></head>
<body><canvas id="panel"></canvas><pre id="layout" hidden></pre>
<script type="module">
${jsSource}
const img = new Image();
img.onload = () => {
  const c = document.getElementById("panel");
  const opts = {
    image: img,
    teeth: ${JSON.stringify(teeth)},
    contacts: ${JSON.stringify(contactLines)},
    contactGaps: ${JSON.stringify(contactGaps)},
    style: Object.assign({ width: ${outWidth}, height: ${height} }, ${styleJson}),
  };
  try {
    // one throwaway render on a scratch canvas, because the size has to be known before the real canvas exists
    const sized = renderPanel(document.createElement("canvas").getContext("2d"), opts);
    c.width = sized.width;
    c.height = sized.height;
    const out = renderPanel(c.getContext("2d"), opts);
    document.getElementById("layout").textContent = JSON.stringify(out);
    document.title = "done";
  } catch (e) {
    document.title = "ERR " + String(e && e.stack ? e.stack : e).slice(0, 400);
  }
};
img.onerror = () => { document.title = "ERR image"; };
img.src = "data:${mime};base64,${photoB64}";
</script></body></html>`;
  writeFileSync(htmlPath, html);
  const url = "file://" + htmlPath;
  const profile = ["--user-data-dir=" + path.join(dir, "chrome-" + path.basename(shotPath))];
  const layout = layoutFromDom(chromeRun([...CHROME_BASE, ...profile, "--dump-dom", url], "layout of " + path.basename(shotPath)), path.basename(shotPath));
  chromeRun([...CHROME_BASE, ...profile, "--window-size=" + layout.width + "," + layout.height, "--screenshot=" + shotPath, url], path.basename(shotPath));
  if (!existsSync(shotPath)) throw new Error("chrome wrote no screenshot for " + shotPath);
  return layout;
}

/**
 * The caption at a canvas the panel was not written for. The app crops the frame before it draws, so the same sentence has
 * less room per row of type there than in the full frame. This draws the caption alone at a set of aspects and asserts that
 * no ink crosses the right margin, which is the failure a reader would read as a rendering fault.
 */
/**
 * The band, drawn alone at a canvas the panel was not written for. This is the check that would have caught the defect it
 * replaces: the caption drawn on the photograph, over the crowns, colliding with the tag, in grey on gum, while a check that
 * only measured width passed. It now measures the four things that went wrong.
 */
function captionShot(shotPath, W, H, inject, colours) {
  const name = "cap-" + W + "x" + H + (inject ? "-inj" : "");
  const htmlPath = path.join(dir, name + ".html");
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#000}canvas{display:block}</style></head>
<body><canvas id="cap"></canvas><pre id="layout" hidden></pre>
<script type="module">
${jsSource}
const c = document.getElementById("cap");
const ctx = c.getContext("2d");
const style = Object.assign({}, DEFAULT_STYLE, { width: ${W}, height: ${H} }, ${styleOverride}, { colours: Object.assign({}, DEFAULT_STYLE.colours, ${JSON.stringify(colours)}) });
// the longest caption the panel can carry: the standing sentence with the angle clause in it
const SENT = CANVAS_SENTENCE;
const layout = panelLayout(ctx, style, SENT, INCISAL_TAG);
c.width = layout.width;
c.height = layout.height;
const g = c.getContext("2d");
// the frame region stands in for the photograph: flat, so any pixel that is not this colour is ink where no ink may land
g.fillStyle = "#2b2b2b";
g.fillRect(0, 0, layout.width, layout.frameHeight);
drawCanvasSentence(g, style, SENT, INCISAL_TAG);
if (${inject ? "true" : "false"}) {
  // THE INJECTED FAULT, and it lives here rather than in the renderer: the same rows drawn 40 px too high, which is the
  // collision this check exists to catch. Nothing the app can reach draws this.
  g.fillStyle = style.colours.caption;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = layout.captionSize + "px ui-sans-serif, system-ui, -apple-system, sans-serif";
  let y = layout.frameHeight - 40 + layout.pad + layout.captionSize;
  for (const row of layout.rows) {
    g.fillText(row, layout.pad, y);
    y += layout.lineHeight;
  }
}
document.getElementById("layout").textContent = JSON.stringify(layout);
</script></body></html>`;
  writeFileSync(htmlPath, html);
  const url = "file://" + htmlPath;
  const profile = ["--user-data-dir=" + path.join(dir, "chrome-" + name)];
  const layout = layoutFromDom(chromeRun([...CHROME_BASE, ...profile, "--dump-dom", url], name), name);
  chromeRun([...CHROME_BASE, ...profile, "--window-size=" + layout.width + "," + layout.height, "--screenshot=" + shotPath, url], name);
  if (!existsSync(shotPath)) throw new Error("chrome wrote no caption shot for " + name);
  return layout;
}

const hexRgb = (hex) => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const channelLum = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const luminance = (c) => 0.2126 * channelLum(c[0]) + 0.7152 * channelLum(c[1]) + 0.0722 * channelLum(c[2]);
const contrastRatio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/**
 * The four assertions, on the pixels: no text over the frame, every text pixel inside the band, contrast at or above the
 * body floor against the surface the text sits on, and no two runs sharing pixels. Each one is a defect that shipped.
 */
function captionProblems(img, layout, colours) {
  const problems = [];
  const captionInk = hexRgb(colours.caption);
  const tagInk = hexRgb(colours.bandTag);
  const standIn = [0x2b, 0x2b, 0x2b];
  const near = (r, g, b, c, tol) => Math.abs(r - c[0]) <= tol && Math.abs(g - c[1]) <= tol && Math.abs(b - c[2]) <= tol;
  let captionBox = null;
  let tagBox = null;
  let frameInk = 0;
  let firstOver = null;
  const grow = (box, x, y) => (box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) } : { x0: x, y0: y, x1: x, y1: y });
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * img.channels;
      const r = img.data[p];
      const g = img.data[p + 1];
      const b = img.data[p + 2];
      if (y < layout.frameHeight) {
        if (!near(r, g, b, standIn, 10)) {
          frameInk += 1;
          if (!firstOver) firstOver = { x, y };
        }
        continue;
      }
      if (near(r, g, b, captionInk, 50)) captionBox = grow(captionBox, x, y);
      else if (near(r, g, b, tagInk, 50)) tagBox = grow(tagBox, x, y);
    }
  }
  if (frameInk) problems.push(frameInk + " text pixels over the frame region, the first at " + firstOver.x + "," + firstOver.y);
  if (!captionBox) problems.push("no caption ink found in the band");
  if (!tagBox) problems.push("no tag ink found in the band");
  if (captionBox && captionBox.y0 < layout.frameHeight) problems.push("caption ink at y=" + captionBox.y0 + ", above the band");
  if (tagBox && tagBox.y0 < layout.frameHeight) problems.push("tag ink at y=" + tagBox.y0 + ", above the band");
  for (const [what, box] of [["caption", captionBox], ["tag", tagBox]])
    if (box && (box.x1 >= layout.width || box.y1 >= layout.height)) problems.push(what + " ink runs off the canvas at " + box.x1 + "," + box.y1);
  if (captionBox && tagBox && captionBox.x0 <= tagBox.x1 && tagBox.x0 <= captionBox.x1 && captionBox.y0 <= tagBox.y1 && tagBox.y0 <= captionBox.y1)
    problems.push(
      "the caption and the tag share pixels: caption x " + captionBox.x0 + "-" + captionBox.x1 + " y " + captionBox.y0 + "-" + captionBox.y1 +
        ", tag x " + tagBox.x0 + "-" + tagBox.x1 + " y " + tagBox.y0 + "-" + tagBox.y1,
    );
  const captionContrast = contrastRatio(captionInk, hexRgb(colours.band));
  const tagContrast = contrastRatio(tagInk, hexRgb(colours.band));
  if (captionContrast < 4.5) problems.push("caption contrast " + captionContrast.toFixed(2) + ":1 on the band, under the 4.5 body floor");
  if (tagContrast < 4.5) problems.push("tag contrast " + tagContrast.toFixed(2) + ":1 on the band, under the 4.5 body floor");
  return { problems, captionContrast, tagContrast, captionBox, tagBox };
}

if (args.includes("--caption-check")) {
  const aspects = [
    [1572, 735],
    [1200, 900],
    [900, 1200],
    [640, 960],
    [480, 640],
    [1600, 520],
  ];
  // one run per theme, with that theme's real surface and ink: a check that measures whatever it was handed, run once, is how
  // a dark-mode band ends up white with dark ink on it
  const modes = [
    { name: "light", colours: { band: "#ffffff", caption: "#1f2933", bandTag: "#7a4f00" } },
    { name: "dark", colours: { band: "#14181d", caption: "#e6e8ea", bandTag: "#e8b45a" } },
    { name: "high contrast", colours: { band: "#000000", caption: "#ffffff", bandTag: "#ffd166" } },
  ];
  const inject = args.includes("--caption-too-high");
  const runs = inject
    ? [{ W: 1572, H: 735, mode: modes[0], tag: " INJECTED" }]
    : [
        ...aspects.map(([W, H]) => ({ W, H, mode: modes[0], tag: "" })),
        ...modes.slice(1).map((mode) => ({ W: 1572, H: 735, mode, tag: "" })),
      ];
  let bad = 0;
  for (const { W, H, mode, tag } of runs) {
    const name = W + "x" + H + (tag ? "-inj" : "") + "-" + mode.name.replace(/\s+/g, "");
    const shot = path.join(dir, "caption-" + name + ".png");
    const layout = captionShot(shot, W, H, inject, mode.colours);
    const img = decodePng(readFileSync(shot));
    const { problems, captionContrast, tagContrast } = captionProblems(img, layout, mode.colours);
    // when the card's scale is known, the number that matters is the size after it: type sized off the drawn width is only
    // body size if the scale happens to be the one that fraction assumes
    if (layout.cssCaptionPx !== null && layout.cssCaptionPx < bodyCssPx - 1)
      problems.push("the caption reads at " + layout.cssCaptionPx.toFixed(1) + " CSS px, under the " + bodyCssPx + " CSS px body size");
    if (tagContrast < 7) problems.push("tag contrast " + tagContrast.toFixed(2) + ":1 on the band, under the 7:1 floor for a label");
    if (problems.length) bad += 1;
    console.log(
      "caption " + W + "x" + H + " " + mode.name + " -> canvas " + layout.width + "x" + layout.height + ", band " + layout.bandHeight +
        "px (" + Math.round((100 * layout.bandHeight) / layout.frameHeight) + "% of frame), " +
        layout.captionSize + "px" + (layout.cssCaptionPx === null ? "" : " (" + layout.cssCaptionPx.toFixed(1) + " CSS px)") +
        " in " + layout.rows.length + " row(s), tag " + layout.tagSize + "px, contrast " +
        captionContrast.toFixed(2) + ":1 caption and " + tagContrast.toFixed(2) + ":1 tag: " +
        (problems.length ? "FAILED" : "fits, clear of the frame, no overlap"),
    );
    for (const p of problems) console.log("  " + p);
  }
  if (inject) console.log(bad ? "--caption-too-high: the check failed, which is what it must do" : "--caption-too-high: THE CHECK PASSED A CAPTION 40 PX TOO HIGH");
  process.exit(bad ? 1 : 0);
}

// the contacts need the drawn set, and the drawn set comes from a render, so probe with none: which crowns are drawn does
// not depend on where the contacts are
const probe = await geometryRun([], []);
const built = buildContacts(contactsPath, probe.drawn);
contactLines = built.lines;
contactGaps = built.gaps;
rejectedContacts = built.rejected;
expectedContacts = built.expected;
if (contactsPath)
  console.log(
    "contacts: " +
      (built.expected.length
        ? built.expected.map((l) => "x " + l.x.toFixed(1) + " rows " + Math.round(l.y0) + "-" + Math.round(l.y1) + " FDI " + l.fdi.join("/")).join(" | ")
        : "none") +
      "; refused sides: " +
      (built.gaps.map((g) => g.fdi + " " + g.side + " " + g.reason).join(", ") || "none"),
  );
const shotLayout = renderShot(outPath, styleOverride);
console.log(
  outPath,
  shotLayout.width + "x" + shotLayout.height + " (frame " + outWidth + "x" + height + ", band " + shotLayout.bandHeight +
    " = " + Math.round((100 * shotLayout.bandHeight) / shotLayout.frameHeight) + "% of the frame, caption " + shotLayout.captionSize + "px" +
    (shotLayout.cssCaptionPx === null ? "" : " = " + shotLayout.cssCaptionPx.toFixed(1) + " CSS px at " + displayWidth + " CSS wide") + ")",
  (frameMeta ? "frame=" + frameMeta.frame : ""),
  teeth.length + " crowns",
);
// the band's share is reported, not enforced: the panel is width-driven and the page grows, so the share is what the band
// costs in page length and nothing is bought with it. The caption's type size is the thing that must not give.
if (shotLayout.bandHeight > shotLayout.bandReference)
  console.log(
    "band share: " + shotLayout.bandHeight + "px on a " + shotLayout.frameHeight + "px frame is " +
      Math.round(100 * shotLayout.bandShare) + "% of the frame, past the " +
      Math.round((100 * shotLayout.bandReference) / shotLayout.frameHeight) + "% reference: information, not a failure.",
  );

/**
 * The renderer's own facts, without a canvas: the same renderPanel the screenshot runs, driven by a context that draws
 * nothing, plus the crowns it placed. This is what the expansion is printed from and what the pixel check is checked
 * against, so neither can drift from the drawing.
 */
async function geometryRun(contacts = [], gaps = []) {
  const geoPath = path.join(tmpdir(), "panel-geo.mjs");
  writeFileSync(geoPath, jsSource + "\nexport { renderPanel, panelMarks, DEFAULT_STYLE, crownIsDrawn, leanTickPositions, enamelCapY, caveatsFromPanel };\n");
  const mod = await import(geoPath);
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
  let crowns = [];
  const styleObj = JSON.parse(styleOverride || "{}");
  const style = Object.assign({ width: outWidth, height: height }, styleObj);
  const rendered = mod.renderPanel(stub, { image: {}, teeth, style, contacts, contactGaps: gaps, onCrowns: (c) => { crowns = c; } });
  const caveats = rendered.caveats;
  const colours = Object.assign({}, mod.DEFAULT_STYLE.colours, styleObj.colours || {});
  const drawn = crowns.filter((c) => mod.crownIsDrawn(c)).map((c) => c.fdi);
  const marks = mod.panelMarks(crowns);
  // where the ticks were actually placed, from the same function that draws them
  const leanTicks = crowns
    .filter((c) => marks.lean.includes(c.fdi))
    .flatMap((c) => mod.leanTickPositions(c, style, contacts).map((t) => ({ fdi: c.fdi, x: t.x, y: t.y })));
  return { caveats, crowns, drawn, marks, leanTicks, colours, enamelCapY: mod.enamelCapY, caveatsFromPanel: mod.caveatsFromPanel };
}

/** Decode an 8-bit, non-interlaced PNG. Chrome's screenshot is exactly that; anything else fails loudly. */
function decodePng(buf) {
  if (buf.slice(1, 4).toString() !== "PNG") throw new Error("not a PNG");
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colourType = 0;
  let interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.slice(pos + 4, pos + 8).toString();
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colourType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (bitDepth !== 8) throw new Error("only 8-bit PNGs are read here, got " + bitDepth);
  if (interlace !== 0) throw new Error("interlaced PNG not read here");
  const channels = colourType === 6 ? 4 : colourType === 2 ? 3 : 0;
  if (!channels) throw new Error("unsupported PNG colour type " + colourType);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const cur = Buffer.from(raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = cur[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 0xff;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { width, height, channels, data: out };
}

/** Which pixels are one of the panel's mark colours, as a 1-per-pixel mask. */
function markMask(img, hex, tol = 24) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const mask = new Uint8Array(img.width * img.height);
  for (let i = 0; i < mask.length; i++) {
    const p = i * img.channels;
    if (Math.abs(img.data[p] - r) <= tol && Math.abs(img.data[p + 1] - g) <= tol && Math.abs(img.data[p + 2] - b) <= tol)
      mask[i] = 1;
  }
  return mask;
}

/** The longest run of a mask inside a box, along one axis, with where it starts. */
function longestRun(mask, width, box, horizontal) {
  let best = { len: 0, x: 0, y: 0 };
  const x0 = Math.max(0, box.x0);
  const x1 = box.x1;
  const y0 = Math.max(0, box.y0);
  const y1 = box.y1;
  if (horizontal) {
    for (let y = y0; y <= y1; y++) {
      let run = 0;
      for (let x = x0; x <= x1; x++) {
        if (mask[y * width + x]) {
          run += 1;
          if (run > best.len) best = { len: run, x: x - run + 1, y };
        } else run = 0;
      }
    }
  } else {
    for (let x = x0; x <= x1; x++) {
      let run = 0;
      for (let y = y0; y <= y1; y++) {
        if (mask[y * width + x]) {
          run += 1;
          if (run > best.len) best = { len: run, x, y: y - run + 1 };
        } else run = 0;
      }
    }
  }
  return best;
}

/** Every blob of a mask that is tall and narrow: one of the short strokes a mark is made of. */
/** Every connected blob of a mask, with its box. */
function components(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  const out = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let bx0 = width;
    let bx1 = -1;
    let by0 = height;
    let by1 = -1;
    let count = 0;
    while (stack.length) {
      const p = stack.pop();
      const x = p % width;
      const y = (p - x) / width;
      count += 1;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
      const neighbours = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
      for (const q of neighbours) {
        if (q >= 0 && mask[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    out.push({ x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1, count });
  }
  return out;
}

/**
 * The lean ticks, as one stroke each. A tick is drawn across a side wall, so the crown's own white outline crosses it and
 * cuts it into two blobs; two halves are one tick when they share a column range and sit within a few pixels of each other.
 */
function mergeTicks(blobs) {
  const open = blobs.filter((b) => b.h >= 5 && b.w <= 10);
  const merged = [];
  for (const b of open.sort((a, c) => a.y - c.y)) {
    const near = merged.find(
      (m) => Math.abs(m.x - b.x) <= 3 && Math.abs(m.w - b.w) <= 3 && b.y - (m.y + m.h) >= -1 && b.y - (m.y + m.h) <= 12,
    );
    if (near) {
      const y1 = Math.max(near.y + near.h, b.y + b.h);
      near.x = Math.min(near.x, b.x);
      near.w = Math.max(near.w, b.w);
      near.h = y1 - near.y;
      near.count += b.count;
    } else merged.push({ ...b });
  }
  return merged;
}

/**
 * Check the PNG against what the renderer says it drew. A claim about pixels should be checked by code that fails loudly,
 * not by a person looking at a render and agreeing, so every render ends here: every crown must carry the width bar
 * exactly when panelMarks says it does, the incisal mark exactly when a form was drawn for it, and the lean ticks must be
 * there in the number panelMarks reports. Each mark is found as a blob of its own colour and assigned to the crown whose
 * box holds it and whose centre is nearest, so a tilted bar and two touching crowns both land on the right tooth. Any
 * mismatch fails the run with the FDI and the coordinates.
 */
/**
 * Nothing is drawn above the enamel line on any crown. The form is built to the tooth type's height, so on a frame whose
 * lip covers the margin most of the shape can sit above the enamel the photograph shows; drawing all of it put an outline
 * and its anatomy on the upper lip. This renders the panel a second time with the outline and the anatomy in sentinel
 * colours, so a bright enamel highlight cannot be counted as a line, and fails with the FDI and the coordinates of the
 * highest offending pixel.
 */
function checkAboveEnamel(facts) {
  // ONE sentinel for every colour in the palette, so every mark on the panel is ink to this check: outline, anatomy, axis,
  // lean ticks, contact line, incisal line, and whatever is added next. A check that has to be taught each new mark's
  // colour is a check that misses the next mark, which is exactly how the axis got 20 px above the enamel line unseen.
  const sentinel = Object.fromEntries(Object.keys(facts.colours).map((k) => [k, "#ff00ff"]));
  const shot = path.join(dir, "above-enamel.png");
  const base = JSON.parse(styleOverride || "{}");
  renderShot(shot, JSON.stringify(Object.assign({}, base, { colours: Object.assign({}, facts.colours, sentinel) })));
  const img = decodePng(readFileSync(shot));
  // the marks are drawn at partial alpha, so their pixels are a blend of the sentinel and the photograph and an exact
  // colour match would miss exactly the marks this check exists for. Anything whose green sits well below both red and
  // blue is the sentinel: the panel's photograph is dimmed and desaturated, so no photograph pixel can be that purple.
  const ink = new Uint8Array(img.width * img.height);
  let total = 0;
  for (let i = 0; i < ink.length; i++) {
    const p = i * img.channels;
    const r = img.data[p];
    const g = img.data[p + 1];
    const b = img.data[p + 2];
    const magenta = r > 60 && b > 60 && g + 40 < Math.min(r, b);
    if (magenta) {
      ink[i] = 1;
      total += 1;
    }
  }
  const problems = [];
  // a frame where no crown carries a form draws nothing at all, so there is nothing above the enamel line to find: that is
  // a pass with a reason, not a failure of the sentinel. A sentinel that draws nothing on a frame that DOES carry a form is
  // still a failure, and the count below is what catches it.
  if (!facts.marks.form.length) {
    console.log("above the enamel line: nothing to check, no crown on this frame carries a form");
    return;
  }
  if (total < 200) problems.push("the sentinel pass drew " + total + " mark pixels: there was nothing to check");

  // THE TEST IS THE TISSUE UNDER THE MARK, NOT THE DRAWING'S OWN BOUNDARY.
  //
  // Comparing a mark against enamelCapY asks the drawing whether it agrees with itself: feed it a boundary that is 40 px
  // too high and every mark above the enamel passes, because the clamp and the check share one estimate. That is how a
  // mark at 616,278 survived this check this morning. The lip is red and enamel is pale, and that separation needs no
  // boundary, no span and no per-crown calibration, so nothing about it can go circular.
  //
  // R-G alone carries it. Brightness does not: both tissues carry specular highlights. Saturation is weaker, and R-B
  // collapses because shadowed enamel is reddish. The threshold below is derived from this frame's own two populations,
  // 10 to 20 px either side of the boundary on every crown, 7,170 pixels a side: lip median R-G 96, enamel 66, equal-error
  // point 79. It is not tuned to any mark, and the audit's 73 and 75 are its own equal-error points, not inputs here.
  //
  // Known limit, not fixed: this cannot tell lip from gingiva, because both are red. Nothing above the crowns may depend
  // on it.
  //
  // Distance matters too, which is why this is two conditions and not a classifier. Inside 5 px of the boundary the two
  // populations genuinely overlap, so a mark legitimately clamped at the boundary must never fail; a violation needs BOTH
  // more than 5 px above the boundary AND a lip pixel under it.
  const LIP_RG = 79;
  const BAND_PX = 5;
  let photo;
  try {
    photo = decodePng(readFileSync(photoPath));
  } catch {
    console.error("above the enamel line: cannot read the photograph's pixels from " + photoPath + ", so the colour test cannot run");
    process.exitCode = 1;
    return;
  }
  const px = photo.width / img.width, py = photo.height / img.height;
  const rg = new Int16Array(img.width * img.height);
  for (let y = 0; y < img.height; y++) {
    const sy = Math.min(photo.height - 1, Math.round(y * py));
    for (let x = 0; x < img.width; x++) {
      const sx = Math.min(photo.width - 1, Math.round(x * px));
      const q = (sy * photo.width + sx) * photo.channels;
      rg[y * img.width + x] = photo.data[q] - photo.data[q + 1];
    }
  }
  // crowns overlap on a frame like this one, so a pixel belongs to a crown only if that crown's box holds it.
  const boxes = facts.crowns.map((c) => ({ c, capY: facts.enamelCapY(c) }));
  const crownAt = (x, y) =>
    boxes.filter((b) => x >= b.c.x0 - 4 && x <= b.c.x1 + 4 && y >= b.c.y0 - 6 && y <= b.c.y1 + 16);

  // A TEST INSTRUMENT, NOT A MODE. The panel clamps every mark to the boundary, so on a correct frame nothing can be drawn
  // above it and the colour test never fires - and a check that cannot fire looks exactly like a check that fires on nothing.
  // --inject-above N plants one 6x6 mark N px above the boundary of the first crown carrying a form, with the clamp
  // bypassed, and the run must then fail naming that pixel's R-G and its distance. The page has no path to this: it exists
  // so the check can be made to bite on purpose.
  const INJECT = Number(arg("inject-above", ""));
  if (Number.isFinite(INJECT) && INJECT > 0) {
    const target = boxes.find((b) => facts.marks.form.includes(b.c.fdi)) ?? boxes[0];
    if (target) {
      const ix = Math.round((target.c.x0 + target.c.x1) / 2);
      const iy = Math.max(0, Math.round(target.capY - INJECT));
      for (let y = iy - 3; y <= iy + 3; y++)
        for (let x = ix - 3; x <= ix + 3; x++)
          if (x >= 0 && y >= 0 && x < img.width && y < img.height) ink[y * img.width + x] = 1;
      console.log("  injected a mark on FDI " + target.c.fdi + " at " + ix + "," + iy + ", " + INJECT + " px above the boundary (test instrument)");
    }
  }
  // Every mark as one blob, so the report is per stroke rather than per pixel: a stroke is what a dentist sees.
  const seen = new Uint8Array(ink.length);
  const blobs = [];
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i] || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    const members = [];
    while (stack.length) {
      const j = stack.pop();
      members.push(j);
      const jx = j % img.width, jy = (j - jx) / img.width;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = jx + dx, ny = jy + dy;
        if (nx < 0 || ny < 0 || nx >= img.width || ny >= img.height) continue;
        const k = ny * img.width + nx;
        if (ink[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    if (members.length >= 12) blobs.push(members);
  }
  // WHERE ONE CROWN'S LIP AND ENAMEL DO NOT SEPARATE, THAT CROWN IS REFUSED, NOT GIVEN A SOFTER BAR.
  //
  // 23 on this frame is the case: its own lip median R-G is 67 and its enamel 59, so no single number separates them and the
  // best achievable error is high. A per-crown threshold would hand that crown the more lenient bar exactly where the
  // evidence is weakest, which is backwards; the check should be less able to certify there, not more permissive. So the
  // crown is reported as cannot-decide and its marks are not measured against a bar that would pass them. Same rule as a
  // missing enamel top: null, and say so.
  const cannotDecide = new Map();
  for (const b of boxes) {
    const span = b.c.x1 - b.c.x0;
    const xa = Math.round(b.c.x0 + span * 0.12), xb = Math.round(b.c.x1 - span * 0.12);
    const lip = [], enam = [];
    const take = (arr, y0, y1) => {
      for (let y = Math.round(y0); y <= Math.round(y1); y++) {
        if (y < 0 || y >= img.height) continue;
        for (let x = xa; x <= xb; x++) if (x >= 0 && x < img.width) arr.push(rg[y * img.width + x]);
      }
    };
    take(lip, b.capY - 20, b.capY - 10);
    take(enam, b.capY + 10, b.capY + 20);
    if (lip.length < 40 || enam.length < 40) {
      cannotDecide.set(b.c.fdi, { why: "too few pixels either side of the boundary to separate lip from enamel" });
      continue;
    }
    let best = { err: 1, th: LIP_RG };
    for (let th = 30; th <= 140; th++) {
      const fpr = enam.filter((v) => v >= th).length / enam.length;
      const fnr = lip.filter((v) => v < th).length / lip.length;
      const err = (fpr + fnr) / 2;
      if (err < best.err) best = { err, th };
    }
    if (best.err > 0.25)
      cannotDecide.set(b.c.fdi, {
        why: "lip and enamel do not separate (lip median R-G " + lip.slice().sort((x, y) => x - y)[lip.length >> 1] +
          ", enamel " + enam.slice().sort((x, y) => x - y)[enam.length >> 1] + ", best error " + Math.round(best.err * 100) + " per cent at R-G " + best.th + ")",
      });
  }

  const rows = [];
  let insideBand = 0;
  let worstPassing = -999;
  for (const members of blobs) {
    const cx = members.reduce((a, j) => a + (j % img.width), 0) / members.length;
    const cy = members.reduce((a, j) => a + ((j - (j % img.width)) / img.width), 0) / members.length;
    const held = crownAt(cx, cy);
    if (!held.length) continue;
    const capY = Math.min(...held.map((b) => b.capY));
    let above = -Infinity, worstRG = -999, lipAbove = 0;
    for (const j of members) {
      const jx = j % img.width, jy = (j - jx) / img.width;
      const dist = capY - jy;
      if (dist <= BAND_PX) continue;
      const v = rg[j];
      if (dist > above) above = dist;
      if (v > worstRG) worstRG = v;
      if (v >= LIP_RG) lipAbove += 1;
    }
    const highest = members.reduce((a, j) => Math.min(a, (j - (j % img.width)) / img.width), Infinity);
    const dist = capY - highest;
    if (dist > 0 && dist <= BAND_PX) insideBand += 1;
    const cannot = cannotDecide.get(held[0].c.fdi);
    const verdict = cannot ? "cannot-decide" : lipAbove > 0 ? "VIOLATION" : "pass";
    if (lipAbove === 0 && worstRG > worstPassing) worstPassing = worstRG;
    rows.push({
      fdi: held[0].c.fdi,
      x: Math.round(cx),
      y: Math.round(highest),
      dist: +dist.toFixed(1),
      rg: worstRG === -999 ? rg[members[0]] : worstRG,
      lipPixels: lipAbove,
      verdict,
    });
  }
  for (const r of rows) {
    const where = r.dist > 0 ? r.dist.toFixed(1) + " px above the boundary" : Math.abs(r.dist).toFixed(1) + " px below it";
    const band = r.dist > 0 && r.dist <= BAND_PX ? " (inside the " + BAND_PX + " px band, not judged)" : r.dist > BAND_PX ? ", " + r.lipPixels + " lip pixel(s)" : "";
    console.log("  mark FDI " + r.fdi + " at " + r.x + "," + r.y + ": R-G " + r.rg + ", " + where + band + " - " + r.verdict);
  }
  for (const r of rows) if (r.verdict === "VIOLATION") problems.push("FDI " + r.fdi + ": a mark at " + r.x + "," + r.y + " sits " + r.dist.toFixed(1) + " px above the boundary with R-G " + r.rg + " under it, at or above the lip threshold " + LIP_RG);
  if (problems.length) {
    console.error("above the enamel line: FAILED (R-G threshold " + LIP_RG + ", band " + BAND_PX + " px)");
    for (const p of problems) console.error("  " + p);
    process.exitCode = 1;
    return;
  }
  for (const [fdi, why] of cannotDecide) console.log("  crown FDI " + fdi + ": cannot-decide, " + why.why);
  console.log(
    "above the enamel line: " + rows.length + " marks, " + insideBand + " inside the " + BAND_PX + " px band, lip threshold R-G " + LIP_RG +
      (worstPassing === -999 ? ", no mark above the band so nothing to clear" : ", worst R-G among the marks that pass " + worstPassing),
  );
}

/**
 * What a violation says. It must not invent a boundary: when the detection supplied no enamel top, enamelCapY clamps every
 * mark to the crown's floor and the crown is not drawn, so that floor is not an enamel line, and naming it as one sends
 * whoever reads the failure looking for a boundary the frame never had. The two sentences are printed side by side by
 * --selfcheck-enamel-message, so the wording is checked rather than assumed.
 */
function aboveEnamelProblem(fdi, at) {
  const where = "FDI " + fdi + ": a mark at " + at.x + "," + at.y + ", ";
  if (at.crown && (at.crown.enamelTop === null || at.crown.enamelTop === undefined))
    return (
      where +
      "above the floor for this crown. No enamel top was supplied for it, so the crown was not drawn, and this frame has no enamel boundary on it to measure that mark against"
    );
  return (
    where +
    "above the enamel line (visible enamel at y=" +
    Math.round(at.topY) +
    ", nothing may be drawn above y=" +
    Math.round(at.capY) +
    ")"
  );
}

if (args.includes("--selfcheck-enamel-message")) {
  for (const enamelTop of [300, null]) {
    console.log(aboveEnamelProblem(21, { x: 640, y: 227, topY: 300, capY: 300, crown: { enamelTop } }));
  }
  process.exit(0);
}

/**
 * The contact lines against the pixels: a solid run of the guide's colour at every boundary it claims, nothing at a wall
 * the detection refused, and no guide-colour pixel anywhere else on the panel - which is what makes the dropped midline a
 * fact about the drawing rather than a promise in the expansion.
 */
function checkContacts(pngPath, facts) {
  const img = decodePng(readFileSync(pngPath));
  // the guide's colour over a photograph is not one value: at 90% over enamel it is bright, over the dark interproximal
  // gap it is dimmer, so the test is the hue and not a distance from the hex. Cyan, and no enamel is cyan.
  const cyan = new Uint8Array(img.width * img.height);
  for (let i = 0; i < cyan.length; i++) {
    const p = i * img.channels;
    const r = img.data[p];
    const g = img.data[p + 1];
    const b = img.data[p + 2];
    if (b > 190 && g > 200 && g - r >= 14 && b - r >= 16) cyan[i] = 1;
  }
  const problems = [];
  const at = (x, y) => x >= 0 && x < img.width && y >= 0 && y < img.height && cyan[y * img.width + x] === 1;
  const allowed = new Uint8Array(img.width * img.height);
  for (const c of facts.contacts) {
    const x = Math.round(c.x);
    const y0 = Math.round(c.y0);
    const y1 = Math.round(c.y1);
    let hit = 0;
    for (let y = y0; y <= y1; y++) if (at(x, y) || at(x - 1, y) || at(x + 1, y)) hit++;
    if (hit < (y1 - y0) * 0.8)
      problems.push("the contact at x " + c.x.toFixed(1) + " carries the line on " + hit + " of " + (y1 - y0) + " rows");
    for (let y = y0 - 4; y <= y1 + 4; y++)
      for (let xx = x - 4; xx <= x + 4; xx++)
        if (xx >= 0 && xx < img.width && y >= 0 && y < img.height) allowed[y * img.width + xx] = 1;
  }
  for (const r of facts.rejectedContacts ?? []) {
    const x = Math.round(r.x);
    for (let y = 0; y < img.height; y++) {
      let hit = null;
      for (let xx = x - 3; xx <= x + 3; xx++) if (at(xx, y)) hit = xx;
      if (hit !== null) {
        problems.push("a guide pixel at " + hit + "," + y + " on FDI " + r.fdi + "'s refused " + r.side + " wall (x " + r.x.toFixed(1) + ")");
        break;
      }
    }
  }
  // a lean tick on a shared wall must not sit on the contact line: the two marks would occupy the same pixels and the
  // blue would belong to the neighbour, the contact or the crown with nothing to say which
  // the tick is drawn before the contact line, so a tick sitting on the line is partly covered by it and the pixels cannot
  // prove the separation either way: the assertion is on the positions the renderer placed the ticks at, and the blob test
  // below stays as a gross-overlap net
  for (const t of facts.leanTicks ?? []) {
    for (const c of facts.contacts) {
      if (Math.abs(t.x - c.x) < 4)
        problems.push("the lean tick on FDI " + t.fdi + " at x " + t.x.toFixed(1) + " is " + Math.abs(t.x - c.x).toFixed(1) + " px from the contact line at x " + c.x.toFixed(1));
    }
  }
  const navy = markMask(img, facts.colours.zenith, 24);
  for (const b of components(navy, img.width, img.height)) {
    if (b.count < 6) continue;
    for (const c of facts.contacts) {
      const x = Math.round(c.x);
      if (x >= b.x - 1 && x <= b.x + b.w + 1)
        problems.push("a lean tick spanning x " + b.x + ".." + (b.x + b.w) + " reaches the contact line at x " + c.x.toFixed(1));
    }
  }
  let stray = 0;
  let first = null;
  for (let i = 0; i < cyan.length; i++) {
    if (!cyan[i] || allowed[i]) continue;
    stray++;
    if (!first) first = { x: i % img.width, y: Math.floor(i / img.width) };
  }
  if (stray)
    problems.push(
      stray + " guide pixels outside every contact line, first at " + first.x + "," + first.y +
        " - a line is drawn where the expansion says the midline was dropped",
    );
  if (problems.length) {
    for (const p of problems) console.error("CONTACT CHECK FAILED: " + p);
    process.exitCode = 1;
    return false;
  }
  console.log(
    "contacts OK: " +
      facts.contacts.map((c) => "x " + c.x.toFixed(1) + " rows " + Math.round(c.y0) + "-" + Math.round(c.y1)).join(", ") +
      "; nothing at " +
      ((facts.rejectedContacts ?? []).map((r) => "FDI " + r.fdi + " " + r.side + " x " + r.x.toFixed(1)).join(", ") || "any refused wall") +
      "; no guide pixel elsewhere",
  );
  return true;
}

function checkMarks(pngPath, facts) {
  const img = decodePng(readFileSync(pngPath));
  const bars = markMask(img, facts.colours.verify);
  const navy = markMask(img, facts.colours.zenith);
  const wantBar = new Set(facts.marks.width);
  const wantLean = new Set(facts.marks.lean);
  const wantForm = new Set(facts.marks.form);
  const problems = [];

  const centreX = (b) => b.x + b.w / 2;
  const centreY = (b) => b.y + b.h / 2;
  const owner = (b) => {
    const hits = facts.crowns.filter(
      (c) => centreX(b) >= c.x0 - 4 && centreX(b) <= c.x1 + 4 && centreY(b) >= c.y0 - 4 && centreY(b) <= c.y1 + 16,
    );
    if (!hits.length) return null;
    return hits.reduce((best, c) => (Math.abs(centreX(b) - c.cx) < Math.abs(centreX(b) - best.cx) ? c : best));
  };
  const assign = (blobs, minPixels, shape) => {
    const byFdi = new Map();
    const orphans = [];
    for (const b of blobs) {
      if (b.count < minPixels || !shape(b)) continue;
      const c = owner(b);
      if (c) byFdi.set(c.fdi, b);
      else orphans.push(b);
    }
    return { byFdi, orphans };
  };

  const barBlobs = assign(components(bars, img.width, img.height), 12, (b) => b.w >= 10 && b.w >= b.h);
  // the incisal edge is drawn heavier than the walls in the outline's own colour, so it is not a separable blob: check the
  // stroke's thickness at the middle of each crown that carries a form, and check that no red is anywhere on the panel -
  // red on a tooth reads as inflammation, and nothing on this panel is a finding about disease
  const red = markMask(img, "#d9503f", 40);
  let redCount = 0;
  for (let i = 0; i < red.length; i++) redCount += red[i];
  if (redCount > 0) problems.push(redCount + " red pixels on the panel: red is not used on this surface");

  for (const fdi of wantBar)
    if (!barBlobs.byFdi.has(fdi))
      problems.push("FDI " + fdi + ": no width bar in the pixels, but panelMarks says it carries one");
  for (const [fdi, b] of barBlobs.byFdi)
    if (!wantBar.has(fdi))
      problems.push("FDI " + fdi + ": width bar found at " + b.x + "," + b.y + " (" + b.w + "x" + b.h + ") but panelMarks says it carries none");
  for (const b of barBlobs.orphans) problems.push("width bar at " + b.x + "," + b.y + " (" + b.w + "x" + b.h + ") belongs to no crown");
  // the incisal edge of every drawn crown is white. The contour is one closed white shape, and a guide drawn along the edge
  // in another colour replaces it rather than sitting beside it - which is what happened, and took a measurement from you
  // to catch. Every column across the crown must have a white pixel in the band around its incisal edge.
  const white = markMask(img, "#ffffff", 26);
  for (const fdi of facts.drawn ?? []) {
    const c = facts.crowns.find((k) => k.fdi === fdi);
    if (!c) continue;
    const y0 = Math.max(0, Math.floor(c.y1) - 9);
    const y1 = Math.min(img.height - 1, Math.ceil(c.y1) + 9);
    // the span of the crown's own ring in that band, not its bounding box: the box reaches to the walls, which are not in
    // the incisal band at all, and columns there would fail for a reason that has nothing to do with the edge
    const band = (c.ring ?? []).filter((p) => p.y >= c.y1 - 9 && p.y <= c.y1 + 9);
    if (band.length < 2) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...band.map((p) => p.x))) + 1);
    const x1 = Math.min(img.width - 1, Math.ceil(Math.max(...band.map((p) => p.x))) - 1);
    const bare = [];
    for (let x = x0; x <= x1; x++) {
      let hit = false;
      for (let y = y0; y <= y1 && !hit; y++) if (white[y * img.width + x]) hit = true;
      if (!hit) bare.push(x);
    }
    if (bare.length)
      problems.push(
        "FDI " + fdi + ": the incisal edge is not white at x=" + bare.slice(0, 6).join(",") +
          (bare.length > 6 ? " (+" + (bare.length - 6) + " more)" : "") + " - " + bare.length + " of " +
          (x1 - x0 + 1) + " columns in the band y=" + y0 + "-" + y1,
      );
  }
  const ticks = mergeTicks(components(navy, img.width, img.height));
  if (ticks.length !== wantLean.size * 2)
    problems.push(
      "lean ticks: " + ticks.length + " strokes of navy found, " + wantLean.size * 2 + " expected for FDI " +
        ([...wantLean].join(",") || "none") + " - at " + ticks.map((t) => t.x + "," + t.y + " (" + t.w + "x" + t.h + ")").join(" "),
    );

  if (args.includes("--marks-debug")) {
    console.log(
      "crowns: " +
        facts.crowns
          .map((c) => "FDI " + c.fdi + " cx " + Math.round(c.cx) + " box " + [c.x0, c.x1, c.y0, c.y1].map(Math.round).join(","))
          .join(" | "),
    );
    const dump = (name, blobs) =>
      console.log(name + ": " + (blobs.length ? blobs.map((b) => b.x + "," + b.y + " " + b.w + "x" + b.h).join(" | ") : "none"));
    dump("bars", [...barBlobs.byFdi].map(([fdi, b]) => ({ ...b, x: b.x, y: b.y, fdi })).concat(barBlobs.orphans));
    console.log("forms: " + (facts.marks.form.join(",") || "none"));
    dump("ticks", ticks);
  }

  if (problems.length) {
    for (const p of problems) console.error("MARK CHECK FAILED: " + p);
    process.exitCode = 1;
    return false;
  }
  console.log(
    "marks OK: bars on " + (facts.marks.width.join(",") || "none") + ", lean ticks on " + (facts.marks.lean.join(",") || "none") +
      ", forms on " + (facts.marks.form.join(",") || "none"),
  );
  return true;
}

const facts = await geometryRun(contactLines, contactGaps);
facts.contacts = expectedContacts;
facts.contactGaps = contactGaps;
facts.rejectedContacts = rejectedContacts;

/**
 * Print the expansion: every caveat the panel carries, with its tier and the crowns it is about, out of the same render
 * that drew the PNG.
 */
if (args.includes("--caveats")) {
  for (const c of facts.caveats)
    console.log([c.tier, c.fdi.length ? "FDI " + c.fdi.join(",") : "panel", c.id, c.text].join(" | "));
  console.log(facts.caveats.length + " caveats");
}

/**
 * The two ways into the expansion, compared: the list renderPanel returns while drawing, and the list a screen gets from the
 * panel's facts through caveatsFromPanel. They are meant to be the same list, line for line, and a change to one that misses
 * the other is how a screen ends up telling a different story from the PNG it sits beside.
 */
if (args.includes("--compare-paths")) {
  const inputs = facts.crowns.map((c) => ({
    fdi: c.fdi,
    contour: c.measured,
    proposed: c.proposed,
    refused: c.refused,
    widthVerification: c.widthVerification,
    leanUnresolved: c.leanUnresolved,
    unresolvedHeight: c.unresolvedHeight,
    tooTruncated: c.tooTruncated,
    shapeImplausible: c.shapeImplausible,
    shapeFromTrace: c.shapeFromTrace,
    maskUnusable: c.maskUnusable,
    widestAtUsed: c.widestAtUsed,
    widestAtTable: c.widestAtTable,
    widestSpread: c.widestSpread,
    enamelTopProvisional: c.enamelTopProvisional,
    truncated: c.truncated,
  }));
  const fromScreen = facts.caveatsFromPanel(inputs, contactLines, contactGaps);
  const line = (c) => [c.tier, c.fdi.length ? c.fdi.join(",") : "panel", c.id, c.text].join(" | ");
  const drawn = facts.caveats.map(line);
  const screen = fromScreen.map(line);
  const isPlane = (l) => l.includes("| incisal-plane-");
  // the facts path reports no angle at all. The line is fitted to the ring the panel drew, and a screen quoting a second
  // angle for the same frame is worse than a screen quoting none: a reader does not check which came from the drawing, he
  // stops believing both. So the drawing's angle rows and the screen's one sentence about them are set aside, printed for
  // the developer, and everything else must match line for line.
  const drawnRest = drawn.filter((l) => !isPlane(l));
  const drawnPlane = drawn.filter(isPlane);
  const screenPlane = screen.filter(isPlane);
  const screenRest = screen.filter((l) => !isPlane(l));
  const contactRows = drawnRest.filter((l) => l.includes("| contact-") || l.includes("| midline-on-contact")).length;
  for (const l of drawnPlane) console.log("  drawn: " + l);
  for (const l of screenPlane) console.log("  facts: " + l);

  let differs = 0;
  for (let i = 0; i < Math.max(drawnRest.length, screenRest.length); i++) {
    if (drawnRest[i] === screenRest[i]) continue;
    differs++;
    if (differs <= 6) {
      console.error("  renderPanel: " + (drawnRest[i] ?? "(none)"));
      console.error("  from facts : " + (screenRest[i] ?? "(none)"));
    }
  }
  const problems = [];
  if (differs)
    problems.push(
      "PATHS DIFFER: " + differs + " of " + Math.max(drawnRest.length, screenRest.length) + " lines outside the fitted line's angle, with " + contactRows + " contact lines in the drawn list",
    );
  // the screen must not quote a plane it cannot compute: one sentence, no digits in it, and it appears exactly when the
  // drawing has a plane to describe
  const sentences = screenPlane.filter((l) => l.includes("| incisal-plane-needs-drawing |"));
  const strays = screenPlane.filter((l) => !l.includes("| incisal-plane-needs-drawing |"));
  if (strays.length) problems.push("THE FACTS PATH STILL QUOTES AN INCISAL-LINE ANGLE ROW: " + strays.join(" ;; "));
  if (sentences.some((l) => /\d/.test(l.split("|")[3] ?? ""))) problems.push("THE FACTS PATH'S ONE SENTENCE CARRIES A NUMBER: " + sentences.join(" ;; "));
  const wantSentences = drawnPlane.length ? 1 : 0;
  if (sentences.length !== wantSentences)
    problems.push("THE FACTS PATH HAS " + sentences.length + " SENTENCE(S) WHERE THE DRAWING HAS " + drawnPlane.length + " ANGLE ROW(S)");
  if (problems.length) {
    for (const p of problems) console.error(p);
    process.exitCode = 1;
  } else {
    console.log(
      "paths agree: " + drawnRest.length + " lines from the drawing and " + screenRest.length + " from the facts, " + contactRows +
        " of them about contacts; the facts path quotes no angle" +
        (drawnPlane.length ? " and says so in one line instead of the drawing's " + drawnPlane.length : ", and this frame draws no incisal line to quote"),
    );
  }
}

// every render is checked against the pixels unless the caller says otherwise
if (!args.includes("--no-check-marks")) {
  checkMarks(outPath, facts);
  checkAboveEnamel(facts);
  if (contactLines.length) checkContacts(outPath, facts);
}

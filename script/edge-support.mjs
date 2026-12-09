/**
 * EDGE SUPPORT PER TOOTH, HEADLESS, ON THE APP'S OWN CODE PATH.
 *
 * In: a photograph. Out: for every upper tooth the finder places, the contour the app would draw (autoDesign's `real`) and how
 * well that contour sits on an image edge - the fraction of its samples within 3 px of a strong edge and the median distance in
 * pixels, from client/src/lib/edgeSupport.ts. That is the same quantity the panel and the report read, computed by the same
 * functions; nothing here re-implements the measurement.
 *
 * Why a browser: the input to the segmentation is a region built from canvas pixels (autoSeed, buildSeeded, buildRegion in
 * client/src/lib/toothRegion.ts), the segmentation reads ImageData, and autoDesign reads the photo canvas for its gum step. All
 * of that is the app's own code. Rather than shim a canvas and risk a different number, this runs the app's modules inside
 * headless Chrome, on the photograph decoded by the same browser the app runs in. There is no canvas shim and no image decoder
 * of our own: the only things added are a <canvas> and a data URL.
 *
 * The one thing that is NOT the app's path: findSmile (the face engine) is not run. The harness takes the close-up path the app
 * takes when there is no face in the frame - autoSeed + buildSeeded, which is what studio.tsx's findSmile falls back to - and it
 * prints which path it took in its own output. On a frame where the app found a face, the region differs and so will the
 * contours: pass --polygon to give the harness the inner-lip polygon the face engine produced, and it builds the region with
 * buildRegion exactly as the page does.
 *
 * The depth floor: segmentation's switch is the global __lumDepthFloor (0 = off, default on) in client/src/lib/detectEdges.ts on
 * dsd/depth-filter (62abbf8). --depth-floor off sets it to 0 before the segmentation runs. On a branch where that switch does
 * not exist the global is inert, which is why this prints which branch the harness itself is running from.
 *
 * What it reproduces, and what it does not. On clinical-sample.png at the panel's 1280x598 working canvas, scoring the app's own
 * contour (app-contour-source.json, floats scaled from its 1572 source space) against the app's own recorded edgeSupport for that
 * same contour, harness first: 13 0.33 / 10.9 px (recorded 0.325 / 10.899, exact), 21 0.71 / 1.0 (0.708 / 1.000), 22 0.18 / 9.2
 * (0.167 / 9.243), 23 0.07 / 25.0 (0.067 / 24.97), 11 0.62 / 2.0 (0.617 / 1.414), 12 0.42 / 6.2 (0.425 / 5.414).
 *
 * KNOWN GAP: tooth 12 reads 0.42 / 6.2 px against the app's recorded 0.43 / 5.4 px - one sample of 120 on the wrong side of the
 * 3 px line, and one distance bucket in the median. Cause unknown. The first suspect is that the app recorded its support on a
 * smoothed contour while the stored dumps hold the pre-smoothing one; that is a suspicion, not a finding. The gap is recorded
 * rather than smoothed over, and it does not touch comparisons made with this harness - depth floor on vs off, or one frame
 * against another - because both sides ride this same path.
 *
 * Without --masks or --polygon the classical close-up path finds all six teeth on the 192x128 samples and on
 * synthetic-20px-per-mm.png, three on img0.png and one on clinical-sample.png, so a real frame needs masks from the segmentation
 * stage (or the face engine's inner-lip polygon).
 *
 * Three ways in, one measurement out:
 *   --photo P                    build the region, segment, design, and score the contours the app would draw
 *   --masks FILE                 the same, but the per-tooth masks come from the caller's segmentation instead of the classical
 *                                pass. FILE is JSON {width, height, labels:[...]} or {width, height, runs:[[label,count],...]}
 *                                in FULL PHOTO pixel coordinates at the canvas size this harness prints; the harness crops it to
 *                                its own region and hands it to segmentTeeth as instance labels, which is the app's own input.
 *   --contours FILE              score contours that already exist (a dump of the app's own, or another tool's), skipping the
 *                                finder entirely. JSON [{fdi, points:[{x,y}]}] or {teeth:[{fdi, poly|points}]}, in canvas pixels.
 *
 * Usage:
 *   node script/edge-support.mjs --photo /downloads/frame.jpg [--json out.json] [--max-width N]
 *        [--depth-floor on|off] [--polygon inner-lip.json] [--masks masks.json] [--contours contours.json] [--label name]
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const photoPath = arg("photo");
if (!photoPath) {
  console.error("usage: node script/edge-support.mjs --photo P [--json out.json] [--max-width N] [--depth-floor on|off] [--polygon P]");
  process.exit(2);
}
const repo = path.resolve(import.meta.dirname, "..");
const outJson = arg("json", "");
const maxWidth = Number(arg("max-width", "0"));
const depthFloor = (arg("depth-floor", "on") || "on").toLowerCase();
if (!["on", "off"].includes(depthFloor)) {
  console.error("--depth-floor takes on or off");
  process.exit(2);
}
const polygonPath = arg("polygon", "");
const masksPath = arg("masks", "");
const contoursPath = arg("contours", "");
const label = arg("label", path.basename(photoPath));

const photoB64 = readFileSync(photoPath).toString("base64");
const ext = path.extname(photoPath).toLowerCase();
const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

// esbuild is not a dependency of this repo: it is the copy tsx carries, so it is resolved from there rather than assumed
const ESBUILD = [
  "/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js",
  "/usr/lib/node_modules/esbuild/lib/main.js",
].find((p) => existsSync(p));
if (!ESBUILD) throw new Error("esbuild not found: the harness bundles the app's modules with the copy tsx carries");
const { build } = await import("file://" + ESBUILD);

const dir = mkdtempSync(path.join(tmpdir(), "edge-support-"));
const entry = path.join(dir, "entry.ts");
const mod = (rel) => JSON.stringify(path.join(repo, rel));
writeFileSync(
  entry,
  [
    `export { autoSeed, buildRegion, buildSeeded } from ${mod("client/src/lib/toothRegion.ts")};`,
    `export { segmentTeeth } from ${mod("client/src/lib/smileEngine.ts")};`,
    `export { autoDesign, getDesignRefusal } from ${mod("client/src/lib/autoDesign.ts")};`,
    `export { edgeField, support } from ${mod("client/src/lib/edgeSupport.ts")};`,
  ].join("\n") + "\n",
);
const bundled = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "APP",
  platform: "browser",
  target: "es2020",
  logLevel: "silent",
});
const js = bundled.outputFiles[0].text;
// whether the tree this harness is running in actually reads the switch, so the output cannot claim a floor that nothing honours
const readsDepthFloor = /__lumDepthFloor/.test(js);
const depthFloorNote = depthFloor === "off" && !readsDepthFloor ? "off (set, but nothing in this tree reads __lumDepthFloor, so it is inert here)" : depthFloor;

const branch = (() => {
  try {
    const head = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
    const rev = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
    const dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: repo, encoding: "utf8" }).trim().length > 0;
    return `${head} ${rev}${dirty ? " (dirty tree)" : ""}`;
  } catch {
    return "unknown";
  }
})();

const masksJson = masksPath ? JSON.parse(readFileSync(masksPath, "utf8")) : null;
const contoursJson = contoursPath ? JSON.parse(readFileSync(contoursPath, "utf8")) : null;
const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style></head>
<body><canvas id="src"></canvas><pre id="out" hidden></pre>
<script>
${js}
(function () {
  const out = document.getElementById("out");
  const fail = (m) => { out.textContent = JSON.stringify({ error: String(m) }); document.title = "ERR"; };
  try {
    if (${JSON.stringify(depthFloor)} === "off") window.__lumDepthFloor = 0;
    const img = new Image();
    img.onload = () => {
      try {
        // The photo goes onto the canvas the way studio.tsx's toCanvas does it (studio.tsx:490), because the
        // resampling decides the edge field: same width-based scale, plain 2d context, Chrome's default smoothing
        // quality. Changing any of the three moves the distance field and the medians with it.
        const maxW = ${maxWidth};
        const s = Math.min(1, maxW / img.naturalWidth);
        const c = document.getElementById("src");
        c.width = Math.round(img.naturalWidth * s);
        c.height = Math.round(img.naturalHeight * s);
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0, c.width, c.height);
        const f = APP.edgeField(c);
        const score = (fdi, name, pts, extra) => {
          const s = APP.support(pts, f.dist, f.width, f.height, [2, 3, 5, 8]);
          return {
            fdi, name, extra: !!extra, points: pts.length,
            within2: s.frac.within2, within3: s.frac.within3, within5: s.frac.within5, within8: s.frac.within8,
            medianPx: s.medianPx, samples: s.n,
          };
        };
        const CONTOURS = ${JSON.stringify(contoursJson)};
        if (CONTOURS) {
          const list = Array.isArray(CONTOURS) ? CONTOURS : (CONTOURS.teeth || []);
          const rows = list.map((t) => {
            const raw = t.points || t.poly || [];
            const pts = raw.map((q) => Array.isArray(q) ? { x: q[0], y: q[1] } : q);
            return score(t.fdi, t.name || "", pts, false);
          }).filter((r) => r.points >= 3);
          out.textContent = JSON.stringify({
            photo: ${JSON.stringify(photoPath)},
            canvas: { width: c.width, height: c.height },
            regionPath: "none: the contours were given, so the finder did not run",
            region: null,
            depthFloor: ${JSON.stringify(depthFloorNote)},
            teeth: rows.sort((a, b) => a.fdi - b.fdi),
          });
          document.title = "done";
          return;
        }
        const poly = ${polygonPath ? JSON.stringify(JSON.parse(readFileSync(polygonPath, "utf8"))) : "null"};
        const region = poly ? APP.buildRegion(c, poly, false) : APP.buildSeeded(c, APP.autoSeed(c));
        if (!region) return fail("no region: the seed or the polygon produced no tooth colour on this photo");
        const MASKS = ${JSON.stringify(masksJson)};
        let labels = null;
        if (MASKS) {
          const total = MASKS.width * MASKS.height;
          let full;
          if (MASKS.labels) full = Int32Array.from(MASKS.labels);
          else if (MASKS.runs) {
            full = new Int32Array(total);
            let i = 0;
            for (const [v, n] of MASKS.runs) { for (let k = 0; k < n && i < total; k++, i++) full[i] = v; }
          } else return fail("--masks: the file has neither labels nor runs");
          if (full.length !== total) return fail("--masks: " + full.length + " labels for " + MASKS.width + "x" + MASKS.height);
          const scale = MASKS.width === c.width && MASKS.height === c.height ? 1 : MASKS.width / c.width;
          labels = new Int32Array(region.w * region.h);
          let any = 0;
          for (let y = 0; y < region.h; y++)
            for (let x = 0; x < region.w; x++) {
              const sx = Math.round((x + region.x0) * scale), sy = Math.round((y + region.y0) * scale);
              if (sx < 0 || sy < 0 || sx >= MASKS.width || sy >= MASKS.height) continue;
              const v = full[sy * MASKS.width + sx];
              if (v > 0) { labels[y * region.w + x] = v; any++; }
            }
          if (!any) return fail("--masks: none of the mask pixels fall inside the region this harness built (" + region.w + "x" + region.h + " at " + region.x0 + "," + region.y0 + ")");
        }
        const eng = APP.segmentTeeth(region, labels || undefined);
        if (!eng) return fail("segmentTeeth returned null on this region");
        const d = APP.autoDesign({ face: null, teeth: eng.teeth, region: { x0: region.x0, y0: region.y0 } }, c);
        if (!d) return fail("autoDesign returned null: " + APP.getDesignRefusal() + " (engine teeth " + eng.teeth.length + ", upper " + eng.teeth.filter((t) => t.incisalDown).length + ")");
        const rows = [];
        for (const t of d.teeth) {
          if (!t.real || t.real.length < 3) continue;
          rows.push(score(t.fdi, t.name, t.real, t.extra));
        }
        out.textContent = JSON.stringify({
          photo: ${JSON.stringify(photoPath)},
          canvas: { width: c.width, height: c.height },
          regionPath: (labels ? "buildSeeded/buildRegion + your per-tooth masks (instance labels)" : poly ? "buildRegion (inner-lip polygon given), classical segmentation" : "buildSeeded + autoSeed (close-up path, no face engine), classical segmentation"),
          region: { x0: region.x0, y0: region.y0, w: region.w, h: region.h, toothShare: region.toothShare },
          engineTeeth: eng.teeth.length,
          depthFloor: ${JSON.stringify(depthFloorNote)},
          teeth: rows.sort((a, b) => a.fdi - b.fdi),
        });
        document.title = "done";
      } catch (e) { fail(e && e.stack ? e.stack : e); }
    };
    img.onerror = () => fail("the browser could not decode " + ${JSON.stringify(photoPath)});
    img.src = "data:${mime};base64,${photoB64}";
  } catch (e) { fail(e && e.stack ? e.stack : e); }
})();
</script></body></html>`;

const htmlPath = path.join(dir, "edge-support.html");
writeFileSync(htmlPath, html);
const r = spawnSync(
  "google-chrome",
  ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--virtual-time-budget=20000", "--user-data-dir=" + path.join(dir, "chrome"), "--dump-dom", "file://" + htmlPath],
  { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 },
);
if (r.status !== 0) {
  console.error("chrome failed (status " + r.status + ")\n" + String(r.stderr || "").split("\n").filter((l) => !l.includes("dbus")).join("\n").slice(0, 800));
  process.exit(1);
}
const dom = String(r.stdout || "");
const m = /<pre id="out"[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
if (!m) {
  console.error("the page wrote no result. DOM head:\n" + dom.slice(0, 600));
  process.exit(1);
}
const decode = (t) => t.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
const res = JSON.parse(decode(m[1]));
if (res.error) {
  console.error("harness error: " + res.error);
  process.exit(1);
}
res.label = label;
res.harnessBranch = branch;

const rg = res.region ? `region ${res.region.w}x${res.region.h} at (${res.region.x0}, ${res.region.y0})  toothShare ${res.region.toothShare.toFixed(3)}` : "region none (contours given)";
console.log(`\n${label}  canvas ${res.canvas.width}x${res.canvas.height}  ${rg}`);
console.log(`  path: ${res.regionPath}`);
console.log(`  depth floor: ${res.depthFloor}   harness: ${res.harnessBranch}${readsDepthFloor ? "" : "   (this tree has no __lumDepthFloor switch)"}`);
console.log(`  tooth  points  within2 within3 within5 within8  medianPx  samples`);
for (const t of res.teeth) {
  console.log(
    `  ${String(t.fdi).padStart(5)}  ${String(t.points).padStart(6)}  ${t.within2.toFixed(2).padStart(7)} ${t.within3.toFixed(2).padStart(7)} ${t.within5.toFixed(2).padStart(7)} ${t.within8.toFixed(2).padStart(7)}  ${t.medianPx.toFixed(1).padStart(8)}  ${String(t.samples).padStart(7)}${t.extra ? "  (extra)" : ""}`,
  );
}
if (!res.teeth.length) console.log("  (no tooth contour came out of this photo)");
if (outJson) {
  writeFileSync(outJson, JSON.stringify(res, null, 1));
  console.log(`\nwrote ${outJson}`);
}

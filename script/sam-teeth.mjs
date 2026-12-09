/**
 * THE APP'S OWN PER-TOOTH MASK PATH (MobileSAM), HEADLESS, ON A PHOTOGRAPH.
 *
 * This runs `samTeethRobust` - the zero-shot per-tooth mask pass the app already ships - in headless Chrome against the
 * app's own modules and its own self-hosted model files, then hands those masks to the app's segmenter and design exactly
 * as the page does, and scores the contours the design would draw with the app's own edge field. It exists because the
 * classical pass cannot separate a continuous enamel band into teeth, and SAM is the app's answer to that: one mask per
 * tooth, prompted from boxes, with no need for a dark gap between crowns.
 *
 * NOTHING IS DOWNLOADED AND NOTHING IS FETCHED FROM THE INTERNET. The two ONNX models and the onnxruntime wasm are the
 * files already in this repository, served over a loopback HTTP server so the page can fetch them the way the app does.
 * What they are, where they came from and their licences are in the doc beside this script (research/dsd/SAM-PER-TOOTH.md)
 * and in client/public/models/MOBILESAM_LICENSE.txt, which ships with them.
 *
 * Why a loopback server rather than file://: the model store fetches its bytes and the engine fetches its wasm, and a
 * file:// page cannot fetch either. The server is 127.0.0.1 only, it serves the repository's own public directory, and it
 * is closed when the run ends.
 *
 * Usage:
 *   node script/sam-teeth.mjs --photo P [--json out.json] [--dump-dir DIR] [--max-width 1280] [--timeout 300]
 *        [--roi x,y,w,h] [--label name]
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const photoPath = arg("photo");
if (!photoPath) {
  console.error("usage: node script/sam-teeth.mjs --photo P [--json out.json] [--dump-dir DIR] [--max-width 1280]");
  process.exit(2);
}
const outJson = arg("json", "");
const dumpDir = arg("dump-dir", "");
const maxWidth = Number(arg("max-width", "1280"));
const timeoutS = Number(arg("timeout", "300"));
const roiArg = arg("roi", "");
const label = arg("label", path.basename(photoPath));
const samSide = Number(arg("sam-side", "0"));
const samThreads = Number(arg("threads", "0"));
const repo = path.resolve(import.meta.dirname, "..");

const ORT_MODULES = "/tmp/ortmod/node_modules";
if (!existsSync(path.join(ORT_MODULES, "onnxruntime-web"))) throw new Error(`onnxruntime-web is not installed at ${ORT_MODULES}: npm i onnxruntime-web@1.31.1 there (the version package-lock.json pins)`);
const ESBUILD = ["/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js", "/usr/lib/node_modules/esbuild/lib/main.js"].find((p) => existsSync(p));
if (!ESBUILD) throw new Error("esbuild not found: the harness bundles the app's modules with the copy tsx carries");
const { build } = await import("file://" + ESBUILD);

const dir = mkdtempSync(path.join(tmpdir(), "sam-teeth-"));
const entry = path.join(dir, "entry.ts");
const mod = (rel) => JSON.stringify(path.join(repo, rel));
writeFileSync(
  entry,
  [
    `import { samTeethRobust, getSamStage, getSamCrop } from ${mod("client/src/lib/samTeeth.ts")};`,
    `import { buildRegion } from ${mod("client/src/lib/toothRegion.ts")};`,
    `import { segmentTeeth } from ${mod("client/src/lib/smileEngine.ts")};`,
    `import { autoDesign, getDesignRefusal } from ${mod("client/src/lib/autoDesign.ts")};`,
    `import { edgeField, support } from ${mod("client/src/lib/edgeSupport.ts")};`,
    `import { configureOrt } from ${mod("client/src/lib/dentalNet.ts")};`,
    `import * as ort from "onnxruntime-web/wasm";`,
    `(globalThis as any).APP = { configureOrt, ort, samTeethRobust, getSamStage, getSamCrop, buildRegion, segmentTeeth, autoDesign, getDesignRefusal, edgeField, support };`,
  ].join("\n") + "\n",
);
// onnxruntime-web is not installed in this checkout, so the harness borrows the exact version the lockfile pins (1.31.1)
// from a scratch install. The "use-extern-wasm" condition is the build the app ships: the JS API from the package, the
// .wasm binary from client/public/ort, which configureOrt() points the runtime at.
const bundled = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2020",
  logLevel: "silent",
  nodePaths: [ORT_MODULES],
  conditions: ["onnxruntime-web-use-extern-wasm"],
  // Vite supplies this in the app; the harness has to supply it too or the model URLs cannot be built
  define: { "import.meta.env.BASE_URL": '"/"', "import.meta.env.MODE": '"production"', "import.meta.env.DEV": "false" },
});
const js = bundled.outputFiles[0].text;

const branch = (() => {
  try {
    const head = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repo, encoding: "utf8" }).stdout.trim();
    const rev = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" }).stdout.trim();
    return `${head} ${rev}`;
  } catch {
    return "unknown";
  }
})();

const photoB64 = readFileSync(photoPath).toString("base64");
const ext = path.extname(photoPath).toLowerCase();
const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
const roi = roiArg ? roiArg.split(",").map(Number) : null;

const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;background:#000}</style></head>
<body><canvas id="src"></canvas><pre id="out" hidden></pre>
<script>
const stage = (m) => { try { fetch("/stage", { method: "POST", body: m }); } catch (e) {} };
window.addEventListener("error", (e) => stage("pageerror: " + e.message + " @ " + (e.filename || "") + ":" + e.lineno));
window.addEventListener("unhandledrejection", (e) => stage("rejection: " + ((e.reason && e.reason.message) || e.reason)));
</script>
<script type="module">
${js}
(async function () {
  const out = document.getElementById("out");
  const post = async (payload) => {
    try { await fetch("/result", { method: "POST", body: JSON.stringify(payload) }); } catch (e) { out.textContent = "POST failed: " + e; }
    document.title = "done";
  };
  try {
    stage("module ran, APP keys " + Object.keys(APP || {}).length);
    try {
      APP.configureOrt();
      stage("runtime: crossOriginIsolated=" + crossOriginIsolated + " SharedArrayBuffer=" + (typeof SharedArrayBuffer) + " numThreads=" + APP.ort.env.wasm.numThreads + " simd=" + APP.ort.env.wasm.simd + " cores=" + (navigator.hardwareConcurrency || 0));
    } catch (e) { stage("configureOrt failed: " + e.message); }
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("decode failed")); img.src = "data:${mime};base64,${photoB64}"; });
    const c = document.getElementById("src");
    const s = Math.min(1, ${maxWidth} / img.naturalWidth);
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    stage("image drawn " + c.width + "x" + c.height);
    const t0 = performance.now();
    const roi = ${JSON.stringify(roi)} ? { x: ${JSON.stringify(roi)}[0], y: ${JSON.stringify(roi)}[1], w: ${JSON.stringify(roi)}[2], h: ${JSON.stringify(roi)}[3] } : null;
    ${""}
    let sam = null, err = "";
    try {
      if (${samThreads} > 0) { globalThis.__samThreads = ${samThreads}; APP.ort.env.wasm.numThreads = ${samThreads}; stage("threads forced to " + APP.ort.env.wasm.numThreads); }
      if (${samSide} > 0) { globalThis.__samSide = ${samSide}; stage("sam side forced to " + globalThis.__samSide); }
      stage("sam start");
      const tSam = performance.now();
      const tick = setInterval(() => { try { stage("tick " + Math.round(performance.now() - tSam) + " ms  stage: " + APP.getSamStage()); } catch (e) {} }, 3000);
      sam = await APP.samTeethRobust(c, roi);
      clearInterval(tick);
      stage("sam done " + (sam ? sam.count : "null"));
    } catch (e) {
      err = String((e && e.message) || e) + " [stage: " + APP.getSamStage() + "]";
    }
    const ms = Math.round(performance.now() - t0);
    const perf = (globalThis.__samPerf || []).slice();
    const isolated = typeof crossOriginIsolated === "boolean" ? crossOriginIsolated : null;
    const row = { photo: ${JSON.stringify(photoPath)}, label: ${JSON.stringify(label)}, canvas: { width: c.width, height: c.height }, samMs: ms, samError: err, samStage: APP.getSamStage(), crop: APP.getSamCrop(), crossOriginIsolated: isolated, perf };
    if (sam) {
      row.sam = { count: sam.count, borders: sam.borders, boxes: sam.boxes, upperRowSuspect: sam.upperRowSuspect, scale: sam.scale ?? 1, lowerBoxes: sam.lowerBoxes };
      // the app's own region over the whole canvas, then the SAM labels as the engine's instances
      const region = APP.buildRegion(c, [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }], false);
      const sc = sam.scale && sam.scale !== 1 ? sam.scale : 1;
      const labels = new Int32Array(region.w * region.h);
      for (let y = 0; y < region.h; y++)
        for (let x = 0; x < region.w; x++) {
          const sx = Math.round((x + region.x0) / sc), sy = Math.round((y + region.y0) / sc);
          if (sx < 0 || sy < 0 || sx >= sam.w || sy >= sam.h) continue;
          const v = sam.labels[sy * sam.w + sx];
          if (v > 0) labels[y * region.w + x] = v;
        }
      const eng = APP.segmentTeeth(region, labels);
      row.region = { x0: region.x0, y0: region.y0, w: region.w, h: region.h, toothShare: region.toothShare };
      row.engineTeeth = eng ? eng.teeth.length : null;
      const d = eng ? APP.autoDesign({ face: null, teeth: eng.teeth, region: { x0: region.x0, y0: region.y0 } }, c) : null;
      row.design = d ? { ok: true, fdi: d.teeth.map((t) => t.fdi) } : { ok: false, refusal: eng ? APP.getDesignRefusal() : "segmentTeeth returned null" };
      if (d) {
        const f = APP.edgeField(c);
        row.support = d.teeth.map((t) => {
          const pts = t.real || t.poly;
          const sup = APP.support(pts, f.dist, f.width, f.height, [2, 3, 5, 8]);
          return { fdi: t.fdi, extra: !!t.extra, within3: sup.frac.within3, medianPx: sup.medianPx, samples: sup.n };
        });
        const o = document.createElement("canvas");
        o.width = c.width; o.height = c.height;
        const oc = o.getContext("2d");
        oc.drawImage(c, 0, 0);
        oc.lineWidth = 2;
        for (const t of d.teeth) {
          const pts = t.real || t.poly;
          if (!pts || pts.length < 3) continue;
          oc.beginPath();
          pts.forEach((q, i) => (i ? oc.lineTo(q.x, q.y) : oc.moveTo(q.x, q.y)));
          oc.closePath();
          oc.strokeStyle = t.extra ? "#ffd60a" : "#00e0ff";
          oc.stroke();
          oc.fillStyle = "#ff2d55";
          oc.font = "bold 15px sans-serif";
          oc.fillText(String(t.fdi), pts.reduce((a, q) => a + q.x, 0) / pts.length - 8, pts.reduce((a, q) => a + q.y, 0) / pts.length + 5);
        }
        row.dump = o.toDataURL("image/png");
      }
      const runs = [];
      let cur = sam.labels[0], cnt = 0;
      for (let i = 0; i < sam.labels.length; i++) { if (sam.labels[i] === cur) cnt++; else { runs.push([cur, cnt]); cur = sam.labels[i]; cnt = 1; } }
      runs.push([cur, cnt]);
      row.labelsOut = { width: sam.w, height: sam.h, runs, teeth: sam.count };
    }
    await post(row);
  } catch (e) {
    await post({ photo: ${JSON.stringify(photoPath)}, label: ${JSON.stringify(label)}, error: String((e && e.stack) || e) });
  }
})();
</script></body></html>`;

// --- loopback server: the repository's own public files, plus the page, plus one POST endpoint for the result ---
const PUB = path.join(repo, "client/public");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".json": "application/json", ".txt": "text/plain" };
let resolveResult;
const resultP = new Promise((res) => { resolveResult = res; });
const server = createServer((req, res) => {
  if (req.method === "POST" && req.url === "/stage") {
    let b = "";
    req.on("data", (d) => { b += d; });
    req.on("end", () => { console.error("  [page] " + b); res.writeHead(204); res.end(); });
    return;
  }
  if (req.method === "POST" && req.url === "/result") {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => { res.writeHead(204); res.end(); resolveResult(body); });
    return;
  }
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const iso = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin" };
  if (url === "/" || url === "/index.html") {
    res.writeHead(200, { "content-type": "text/html", ...iso });
    res.end(html);
    return;
  }
  const file = path.join(PUB, url.replace(/^\/+/, ""));
  if (!file.startsWith(PUB) || !existsSync(file)) {
    res.writeHead(404); res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", ...iso });
  res.end(readFileSync(file));
});
await new Promise((res) => server.listen(0, "127.0.0.1", res));
const port = server.address().port;

const chromeDir = mkdtempSync(path.join(tmpdir(), "sam-chrome-"));
const chrome = spawn(
  "google-chrome",
  ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--user-data-dir=" + chromeDir, "--dump-dom", `http://127.0.0.1:${port}/index.html`],
  { stdio: ["ignore", "pipe", "pipe"] },
);
let chromeErr = "";
chrome.stderr.on("data", (d) => { const t = String(d); chromeErr += t; if (process.env.SAM_VERBOSE) process.stderr.write(t); });

const timer = setTimeout(() => resolveResult(""), timeoutS * 1000);
const body = await resultP;
clearTimeout(timer);
try { chrome.kill("SIGKILL"); } catch { /* already gone */ }
server.close();

if (!body) {
  console.error(`no result after ${timeoutS}s. chrome stderr:\n` + chromeErr.split("\n").filter((l) => !l.includes("dbus")).join("\n").slice(0, 800));
  process.exit(1);
}
const res = JSON.parse(body);
if (res.error) {
  console.error("sam harness error: " + res.error);
  process.exit(1);
}
res.harnessBranch = branch;
if (res.labelsOut && dumpDir) {
  mkdirSync(dumpDir, { recursive: true });
  writeFileSync(path.join(dumpDir, label + "_sam_labels.json"), JSON.stringify(res.labelsOut));
  delete res.labelsOut;
}
if (res.dump) {
  if (dumpDir) {
    mkdirSync(dumpDir, { recursive: true });
    writeFileSync(path.join(dumpDir, label + "_sam_design.png"), Buffer.from(res.dump.replace(/^data:image\/png;base64,/, ""), "base64"));
  }
  delete res.dump;
}
if (outJson) writeFileSync(outJson, JSON.stringify(res, null, 1));

console.log(`\n${label}  canvas ${res.canvas.width}x${res.canvas.height}  harness ${res.harnessBranch}`);
if (res.crossOriginIsolated !== null) console.log(`  crossOriginIsolated: ${res.crossOriginIsolated}`);
if (res.perf) for (const line of res.perf) console.log(`    ${line}`);
console.log(`  SAM: ${res.sam ? res.sam.count + " teeth, borders " + res.sam.borders.join(",") : "no result"}  ${res.samMs} ms  stage "${res.samStage}"${res.samError ? "  ERROR " + res.samError : ""}`);
if (res.sam) console.log(`  boxes: ${res.sam.boxes.map((b) => `[${b.x0}-${b.x1} x ${b.y0}-${b.y1}]`).join(" ")}${res.sam.upperRowSuspect ? "   UPPER ROW SUSPECT" : ""}`);
if (res.region) console.log(`  region ${res.region.w}x${res.region.h} at (${res.region.x0},${res.region.y0})  engine teeth ${res.engineTeeth}`);
console.log(`  design: ${res.design && res.design.ok ? res.design.fdi.join(",") : res.design ? "REFUSED: " + res.design.refusal : "-"}`);
if (res.support) for (const t of res.support) console.log(`    fdi ${String(t.fdi).padStart(3)}${t.extra ? "*" : " "}  within3 ${t.within3.toFixed(2)}  median ${t.medianPx.toFixed(1)} px  n ${t.samples}`);
if (outJson) console.log(`\nwrote ${outJson}`);

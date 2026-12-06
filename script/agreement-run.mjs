#!/usr/bin/env node
/* Repeated-read agreement run (audit M12.7 / gap 9, second half).
 *
 * Reads the same plates more than once, under photometric conditions that leave the anatomy alone, through the real
 * shipped metric path (gradeFrame -> refineWithSam -> autoLines -> measureLines), and writes one CSV row per
 * plate x condition x metric for script/agreement-stats.mjs (ICC(2,1), CV%, Bland-Altman).
 *
 *   node script/agreement-run.mjs                      plates img0..img3, conditions original+4
 *   node script/agreement-run.mjs --plates img0,img1 --conditions original,dark,bright
 *   node script/agreement-run.mjs --out /tmp/agree.csv
 *
 * What this measures, and what it does not: the conditions are the same plate re-encoded or re-exposed, so the
 * differences are the reader's own sensitivity to light, blur, noise and compression. It is not inter-operator
 * agreement, not a second phone, not a second pose, and the plates are not patient frames. The plates live in the
 * repo (img0..img3.png, the same ones the design-page regression uses), so the run carries no private data and can
 * be repeated by anyone.
 *
 * Needs the eval build and a Chrome:
 *   npx vite build --config vite.eval.config.ts   # -> dist-eval/
 *   CHROME=/usr/bin/google-chrome node script/agreement-run.mjs
 * Headless Chrome has no webgpu, and the webgpu path falls back to the main thread and hangs, so the page is pinned
 * to the wasm provider. The page is served with COOP/COEP because the wasm build uses threads.
 */
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { analyse } from "./agreement-stats.mjs";

const arg = (name, def) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : def; };
const plates = arg("plates", "img0,img1,img2,img3").split(",").filter(Boolean);
const conditions = arg("conditions", "original,dark,bright,blur,noise").split(",").filter(Boolean);
const out = arg("out", "docs/regress/agreement.csv");
const root = resolve("dist-eval");
if (!existsSync(join(root, "eval.html"))) { console.log("agreement-run: dist-eval/eval.html is missing; run npx vite build --config vite.eval.config.ts first"); process.exit(1); }
const onPath = (n) => (process.env.PATH || "").split(":").filter(Boolean).map((d) => d + "/" + n).find((p) => existsSync(p)) || null;
const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/opt/google/chrome/chrome", onPath("google-chrome"), onPath("chromium")].find((p) => p && existsSync(p));
if (!chrome) { console.log("agreement-run: no Chrome found (set CHROME=...)"); process.exit(1); }

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".webmanifest": "application/manifest+json", ".task": "application/octet-stream", ".binarypb": "application/octet-stream", ".data": "application/octet-stream", ".css": "text/css" };
const server = createServer((req, res) => {
  const p = join(root, decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/+/, "") || "eval.html");
  if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, {
    "content-type": TYPES[extname(p)] || "application/octet-stream",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "require-corp",
    "cross-origin-resource-policy": "cross-origin",
  });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const b = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
const page = await b.newPage();
await page.addInitScript(() => { globalThis.__samEP = "wasm"; });
page.on("pageerror", (e) => console.log("page error:", e.message));
await page.goto(`http://127.0.0.1:${port}/eval.html`, { waitUntil: "load" });
await page.waitForFunction(() => typeof globalThis.__metrics === "function", null, { timeout: 60000 });

// The variant transforms are the shipped stability check's four (client/src/lib/stability.ts) plus a JPEG re-encode,
// written here in the page so the pixels go through a canvas exactly as the app's do. None of them moves anatomy.
await page.evaluate(() => {
  globalThis.__plate = async (dataUrl) => {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    globalThis.__src = c;
    return { w: c.width, h: c.height };
  };
  globalThis.__variant = async (kind) => {
    const src = globalThis.__src;
    if (kind === "original") return src;
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    if (kind === "dark") g.filter = "brightness(0.6)";
    else if (kind === "bright") g.filter = "brightness(1.45)";
    else if (kind === "blur") g.filter = "blur(2px)";
    g.drawImage(src, 0, 0);
    g.filter = "none";
    if (kind === "noise") {
      let s = 12345; // same seed as the app, so the same plate gives the same variant every run
      const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const nz = (rnd() + rnd() + rnd() - 1.5) * 16; d[i] += nz; d[i + 1] += nz; d[i + 2] += nz; }
      g.putImageData(im, 0, 0);
    }
    if (kind === "jpeg") {
      const j = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = c.toDataURL("image/jpeg", 0.45); });
      const d2 = document.createElement("canvas");
      d2.width = src.width; d2.height = src.height;
      d2.getContext("2d").drawImage(j, 0, 0);
      return d2;
    }
    return c;
  };
});

const rows = [];
const refused = [];
for (const plate of plates) {
  const file = plate.endsWith(".png") ? plate : plate + ".png";
  if (!existsSync(file)) { console.log("missing plate", file); continue; }
  const dataUrl = "data:image/png;base64," + readFileSync(file).toString("base64");
  const size = await page.evaluate((d) => globalThis.__plate(d), dataUrl);
  for (const kind of conditions) {
    const t0 = Date.now();
    const res = await page.evaluate(async (k) => {
      const c = await globalThis.__variant(k);
      return await globalThis.__metrics(c);
    }, kind);
    const ms = Date.now() - t0;
    const id = plate.replace(/\.png$/, "");
    if (!res) { refused.push({ subject: id, condition: kind }); console.log(`${id} ${kind}: refused (no row) ${ms} ms`); continue; }
    rows.push({ subject: id, condition: kind, metric: "upper-teeth", value: res.nUp });
    for (const r of res.rows || []) if (typeof r.num === "number" && Number.isFinite(r.num)) rows.push({ subject: id, condition: kind, metric: r.id, value: r.num });
    console.log(`${id} ${kind}: ${size.w}x${size.h} teeth ${res.nUp}, ${(res.rows || []).filter((r) => typeof r.num === "number").length} numeric rows, ${ms} ms`);
  }
}
await b.close();
server.close();

const csv = ["subject,condition,metric,value", ...rows.map((r) => [r.subject, r.condition, r.metric, r.value].join(","))].join("\n");
writeFileSync(out, csv + "\n");
console.log(`\nwrote ${out} (${rows.length} rows, ${plates.length} plates x ${conditions.length} conditions, ${refused.length} refused reads)`);
if (refused.length) console.log("refused:", refused.map((r) => r.subject + "/" + r.condition).join(" "));
console.log(JSON.stringify(analyse(rows), null, 1));

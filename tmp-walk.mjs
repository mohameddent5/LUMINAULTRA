import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = "/home/sandbox/lum/dist/public";
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg", ".wasm":"application/wasm", ".mjs":"text/javascript", ".data":"application/octet-stream", ".tflite":"application/octet-stream", ".task":"application/octet-stream", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json", ".woff2":"font/woff2", ".onnx":"application/octet-stream", ".bin":"application/octet-stream" };
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let p = path.join(root, url);
  try { const s = await stat(p); if (s.isDirectory()) p = path.join(p, "index.html"); } catch { p = path.join(root, "index.html"); }
  try {
    const b = await readFile(p);
    res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream", "cross-origin-opener-policy":"same-origin", "cross-origin-embedder-policy":"require-corp" });
    res.end(b);
  } catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(8098, "127.0.0.1", r));

const frame = process.argv[2];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 430, height: 1200 }, deviceScaleFactor: 2 });
const errs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 300)));
await page.addInitScript(() => { window.__samEP = "wasm"; });
await page.goto("http://127.0.0.1:8098/index.html", { waitUntil: "load" });
await page.waitForTimeout(2500);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
log("title:", await page.title());
await page.screenshot({ path: "/downloads/shots/walk-1-start.png" });
// name + consent
const name = await page.$("#pname");
if (name) { await name.fill("Mohamed"); log("filled name"); }
const boxes = await page.$$("input[type=checkbox]");
if (boxes.length) { await boxes[0].check(); log("ticked consent"); }
await page.waitForTimeout(300);
const nextBtn = await page.$("button:has-text('Next')") || await page.$("button[aria-label='Next']");
if (nextBtn) { await nextBtn.click(); log("clicked next"); } else log("NO NEXT BUTTON");
await page.waitForTimeout(1500);
await page.screenshot({ path: "/downloads/shots/walk-2-step.png" });
const inputs = await page.$$("input[type=file]");
log("file inputs:", inputs.length);
if (inputs.length) { await inputs[0].setInputFiles(frame); log("uploaded frame"); }
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(5000);
  const t = await page.evaluate(() => document.body.innerText);
  if (/Report/.test(t)) { log("report button present at", i * 5, "s"); break; }
  if (i % 3 === 0) log("waiting", i * 5, "s; tail:", t.slice(-160).replace(/\n+/g, " | "));
}
await page.screenshot({ path: "/downloads/shots/walk-3-result.png", fullPage: false });
const text = await page.evaluate(() => document.body.innerText);
log("---- body tail ----\n" + text.slice(-1500));
const rep = await page.$("button:has-text('Report')");
if (rep) {
  await rep.click();
  log("clicked report");
  await page.waitForTimeout(6000);
  await page.screenshot({ path: "/downloads/shots/walk-4-report.png" });
  const t2 = await page.evaluate(() => document.body.innerText);
  log("---- after report ----\n" + t2.slice(-800));
}
log("console errors:", errs.length ? errs.slice(0, 6).join(" || ") : "none");
await browser.close();
server.close();

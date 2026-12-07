// Measures a frame through the page's own pipeline, not a parallel one.
//
// Why this exists: the page decodes a JPEG with the browser's decoder and reads the pixels the page itself will read.
// A node-side read of the same file is a different decoder, and on the phone frames it moves the contact columns by up
// to 50 px, which is enough to change which seven the fit chooses. PNG frames come out identical both ways; JPEG frames
// do not. So any number quoted about a frame - candidate count, columns, widths - has to come from here.
//
// Usage: node script/probe-frame.mjs new1=/downloads/frame.jpg sample=client/public/samples/clinical-sample.png
// Needs a current `npm run build`: it serves dist/public.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
const root = path.join(process.cwd(), "dist", "public");
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".json":"application/json", ".png":"image/png", ".wasm":"application/wasm" };
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let p = path.join(root, url);
  try { const s = await stat(p); if (s.isDirectory()) p = path.join(p, "index.html"); } catch { p = path.join(root, "index.html"); }
  try { const b = await readFile(p); res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(8101, "127.0.0.1", r));
const frames = process.argv.slice(2).map((a) => {
  const i = a.indexOf("=");
  return [a.slice(0, i), a.slice(i + 1)];
});
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } });
await page.goto("http://127.0.0.1:8101/design.html", { waitUntil: "load" });
await page.waitForTimeout(800);
for (const [tag, file] of frames) {
  await page.setInputFiles("input[type=file]", file);
  await page.waitForTimeout(4500);
  const out = await page.evaluate(() => {
    const f = window.__lumLastFrame;
    if (!f) return { none: true };
    return { w: f.width, h: f.height, fromDetect: f.fromDetect, b: f.detect.boundaries, patch: f.patch ? "yes" : "no" };
  });
  console.log(`${tag.padEnd(7)} ${out.w}x${out.h} patch=${out.patch} cands=${out.b ? out.b.length : "?"} [${out.b ? out.b.join(",") : ""}]`);
}
await browser.close(); server.close();

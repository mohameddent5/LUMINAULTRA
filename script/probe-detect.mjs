// Runs a frame through the page's own detector, with no strokes and no marks of any kind, and prints what it found.
//
// Why the browser: the page decodes the JPEG with the browser's decoder, and a node-side decode moves the contact
// columns on the phone frames by up to 50 px. Any number quoted about a frame has to come from the page's own read.
//
// Usage: node script/probe-detect.mjs new1=/downloads/frame.jpg m1=/downloads/a.jpg ...
// Needs a current `npm run build`: it serves dist/public.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.join(process.cwd(), "dist", "public");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm" };
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  let p = path.join(root, url);
  try { const s = await stat(p); if (s.isDirectory()) p = path.join(p, "index.html"); } catch { p = path.join(root, "index.html"); }
  try { const b = await readFile(p); res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("no"); }
});
await new Promise((r) => server.listen(8110, "127.0.0.1", r));
const frames = process.argv.slice(2).map((a) => { const i = a.indexOf("="); return [a.slice(0, i), a.slice(i + 1)]; });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } });
await page.goto("http://127.0.0.1:8110/design.html", { waitUntil: "load" });
await page.waitForTimeout(800);
for (const [tag, file] of frames) {
  await page.evaluate(() => { delete window.__lumLastFrame; delete window.__lumLastReply; });
  await page.setInputFiles("input[type=file]", file);
  let out = null;
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(1000);
    out = await page.evaluate(() => {
      const f = window.__lumLastFrame;
      if (!f) return null;
      return {
        label: f.label, w: f.width, h: f.height, fromDetect: f.fromDetect, patch: f.patch ? "yes" : "no",
        heightPx: f.detect.heightPx, note: f.detect.note, six: f.detect.six, boundaries: f.detect.boundaries,
        teeth: f.detect.teeth.map((t) => ({ x0: Math.round(t.x0), x1: Math.round(t.x1), y0: Math.round(t.y0), y1: Math.round(t.y1), y0r: Math.round(t.y0r), y1r: Math.round(t.y1r), split: !!t.split })),
        maskSmall: f.detect.maskSmall ? { w: f.detect.maskSmall.w, h: f.detect.maskSmall.h, step: f.detect.maskSmall.step, data: Array.from(f.detect.maskSmall.data) } : null,
        reply: window.__lumLastReply ? { error: window.__lumLastReply.error ?? null, best: window.__lumLastReply.best ? window.__lumLastReply.best.boundaries : null } : null,
      };
    });
    if (out && out.reply) break;
  }
  console.log(`@@${tag} ` + JSON.stringify(out));
}
await browser.close(); server.close();

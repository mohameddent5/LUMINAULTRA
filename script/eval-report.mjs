// The acceptance test at output level: drive the real studio page, let it produce the report PDF, and write the PDF out so its
// text can be read. The app's own pipeline and its own renderer, in a browser - not a re-implementation.
//
// usage: node script/eval-report.mjs --photo /downloads/x.jpg --out /tmp/x.report.pdf [--port 5058] [--dir dist]
import { chromium } from "playwright-core";
import fs from "fs";
import { spawn } from "child_process";
import path from "path";

const argv = process.argv.slice(2);
const val = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const photo = val("--photo");
if (!photo) { console.error("need --photo PATH"); process.exit(3); }
const out = val("--out", `/tmp/${path.basename(photo).replace(/\.[^.]+$/, "")}.report.pdf`);
const port = Number(val("--port", "5058"));
const dir = val("--dir", "dist");
const full = val("--view", "short"); // "short" = compact report, "full" = every row and note

const srv = spawn("python3", ["-m", "http.server", String(port), "--directory", dir], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
let browser;
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await browser.newPage();
  const logs = [];
  p.on("pageerror", (e) => logs.push(`pageerror: ${e.message.slice(0, 200)}`));
  p.on("console", (m) => { if (m.type() === "error") logs.push(`console: ${m.text().slice(0, 200)}`); });
  // Capture every blob the page creates: the report JPEG and its PDF.
  await p.addInitScript(() => {
    window.__blobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { const u = orig(b); try { window.__blobs.push({ url: u, type: b.type, size: b.size, blob: b }); } catch {} return u; };
  });
  await p.goto(`http://localhost:${port}/`, { waitUntil: "load" });
  await sleep(1500);
  if (!(await p.$('[data-testid="photo-input"]'))) {
    console.log("no photo input on the page; body text:", (await p.evaluate(() => document.body.innerText)).slice(0, 800));
  }
  // The input is visually hidden behind a styled button, so wait for it to exist rather than to be visible.
  await p.waitForSelector('[data-testid="photo-input"]', { state: "attached", timeout: 90000 });
  await p.setInputFiles('[data-testid="photo-input"]', photo);
  // The page runs its own pipeline; wait for the design step, or for a refusal it names.
  const ready = await p.waitForFunction(
    () => {
      const q = document.querySelector('[data-testid="engine-down"]');
      if (q) return "engine-down";
      const nd = document.querySelector('[data-testid="no-design"]');
      if (nd) return "no-design";
      const b = document.querySelector('[data-testid="report-pdf"]');
      return b && !b.hasAttribute("disabled") ? "ready" : false;
    },
    { timeout: 240000 },
  );
  const state = await ready.jsonValue();
  console.log(`page state: ${state}`);
  if (state !== "ready") {
    const txt = await p.evaluate(() => document.body.innerText.slice(0, 1200));
    console.log("page text:", txt.replace(/\n{2,}/g, "\n"));
    console.log("logs:", logs.join(" | ") || "none");
    process.exit(6);
  }
  if (full === "full") {
    const toggle = await p.$('[data-testid="report-toggle"]');
    if (toggle) { await toggle.click(); await sleep(1500); }
  }
  await p.click('[data-testid="report-pdf"]');
  const got = await p.waitForFunction(
    () => {
      const b = window.__blobs.find((x) => x.type === "application/pdf");
      return b ? b.size : false;
    },
    { timeout: 180000 },
  );
  const size = await got.jsonValue();
  const b64 = await p.evaluate(async () => {
    const b = window.__blobs.find((x) => x.type === "application/pdf").blob;
    const buf = new Uint8Array(await b.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return btoa(s);
  });
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log(`pdf: ${out} (${size} bytes)`);
  console.log("logs:", logs.join(" | ") || "none");
} finally {
  if (browser) await browser.close();
  srv.kill();
}

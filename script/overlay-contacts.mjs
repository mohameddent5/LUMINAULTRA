// The overlay check for one frame: the app's outlines, its incisal edge curve and every contact it exported, on the photo.
//
// usage: node script/overlay-contacts.mjs --photo /downloads/x.jpg --out /downloads/x.overlay.png [--dir dist-eval]
//
// This is the visual half of the export's gate: the coordinates are only reportable once a person has looked at where the
// markers land on the pixels. The document it also writes carries overlayChecked = null, because a machine cannot perform
// the check; the person who looked sets it.
import { chromium } from "playwright-core";
import fs from "fs";
import { spawn } from "child_process";
import path from "path";

const argv = process.argv.slice(2);
const val = (n, d = null) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const photo = val("--photo");
if (!photo || !fs.existsSync(photo)) {
  console.error("need --photo PATH");
  process.exit(3);
}
const out = val("--out", `/downloads/${path.basename(photo).replace(/\.[^.]+$/, "")}.overlay.png`);
const dir = val("--dir", "dist-eval");
const port = Number(val("--port", "5058"));
const commit = val("--commit", "unknown");

const srv = spawn("python3", ["-m", "http.server", String(port), "--directory", dir], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(900);
let browser;
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await browser.newPage();
  p.on("pageerror", (e) => console.error("page error:", e.message));
  await p.goto(`http://localhost:${port}/eval.html`, { waitUntil: "load" });
  const data = fs.readFileSync(photo).toString("base64");
  const mime = photo.endsWith(".png") ? "image/png" : "image/jpeg";
  const got = await p.evaluate(
    async ({ d, mime, opts }) => {
      for (let i = 0; i < 100 && !window.__contactsOverlay; i++) await new Promise((r) => setTimeout(r, 200));
      if (!window.__contactsOverlay) return { error: "window.__contactsOverlay did not appear in the eval build" };
      const img = new Image();
      img.src = `data:${mime};base64,${d}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      return await window.__contactsOverlay(c, opts);
    },
    { d: data, mime, opts: { commit } },
  );
  if (got.error) {
    console.error(got.error);
    process.exit(4);
  }
  const b64 = String(got.png).split(",")[1];
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  const doc = got.doc;
  if (process.argv.includes("--polys")) fs.writeFileSync(out.replace(/\.png$/, ".polys.json"), JSON.stringify(got.polys, null, 1));
  console.log(out);
  console.log(`${doc.contacts.length} contacts drawn | pitch ${doc.pitch.px === null ? "n/a" : doc.pitch.px.toFixed(1)} px`);
  for (const k of doc.contacts) console.log(`  ${k.a}/${k.b} at (${k.x}, ${k.y}) gap ${k.gapPx} px${k.closed ? " closed" : ""}`);
} finally {
  if (browser) await browser.close();
  srv.kill();
}

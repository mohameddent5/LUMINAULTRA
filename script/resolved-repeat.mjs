// Is the resolved object run-stable? Runs the eval build in headless Chrome and calls window.__resolvedExport N times on one
// photo, in one browser session, and prints each run plus whether they agree field by field. Run it again after a rebuild and
// compare the two transcripts: the same session tests the page, the two transcripts test the build.
//
// usage: node script/resolved-repeat.mjs --photo /downloads/x.jpg [--repeat 5] [--label "before rebuild"] [--port 5058]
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
if (!photo) { console.error("need --photo PATH"); process.exit(3); }
const repeat = Number(val("--repeat", "5"));
const label = val("--label", "one session");
const port = Number(val("--port", "5058"));
const dir = val("--dir", "dist-eval");
const outJson = val("--out", `/tmp/resolved-repeat-${label.replace(/[^a-z0-9]+/gi, "-")}.json`);

const srv = spawn("python3", ["-m", "http.server", String(port), "--directory", dir], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);
let browser;
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const p = await browser.newPage();
  await p.addInitScript(() => {
    (window).__log = [];
    const push = (k, m) => (window).__log.push(`${k}: ${String(m).slice(0, 300)}`);
    const ce = console.error.bind(console);
    console.error = (...a) => { push("console.error", a.join(" ")); ce(...a); };
    const cw = console.warn.bind(console);
    console.warn = (...a) => { push("console.warn", a.join(" ")); cw(...a); };
    window.addEventListener("error", (e) => push("error", e.message));
    window.addEventListener("unhandledrejection", (e) => push("rejection", e.reason && e.reason.message ? e.reason.message : e.reason));
  });
  p.on("pageerror", (e) => console.error("page error:", e.message));
  await p.goto(`http://localhost:${port}/eval.html`, { waitUntil: "load" });
  const data = fs.readFileSync(photo).toString("base64");
  const mime = photo.endsWith(".png") ? "image/png" : "image/jpeg";
  const runs = [];
  for (let r = 0; r < repeat; r++) {
    const got = await p.evaluate(
      async ({ d, mime }) => {
        for (let i = 0; i < 150 && !window.__resolvedExport; i++) await new Promise((r) => setTimeout(r, 200));
        if (!window.__resolvedExport) return { error: "window.__resolvedExport did not appear in the eval build" };
        const img = new Image();
        img.src = `data:${mime};base64,${d}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        const rv = await window.__resolvedExport(c);
        const log = (window).__log.slice(-8);
        return rv ? { rv, log } : { error: "the pipeline returned no design for this frame" };
      },
      { d: data, mime },
    );
    if (got.error) { console.error(got.error); process.exit(4); }
    runs.push(got.rv);
    if (got.log && got.log.length) console.log(`  run ${r + 1} page log: ${got.log.join(" | ")}`);
  }
  const sig = (x) => JSON.stringify(x);
  const first = sig(runs[0]);
  const disagree = runs.map((x, i) => [i, sig(x) === first]).filter(([, same]) => !same).map(([i]) => i + 1);
  fs.writeFileSync(outJson, JSON.stringify({ label, photo: path.basename(photo), repeat, runs }, null, 2));
  console.log(`${label}: ${repeat} runs on ${path.basename(photo)}, ${disagree.length ? `DISAGREE at runs ${disagree.join(", ")}` : "all identical"}`);
  runs.forEach((x, i) => console.log(`  run ${i + 1}: ${x.reference} | anchor ${x.anchor} | span ${x.spanPx} px | denom ${x.denom} | failed ${x.failed.join(",") || "none"} | ${x.teeth.map((t) => `${t.fdi}:${t.iou}/${t.widthPct}`).join(" ")}`));
  console.log(`written: ${outJson}`);
} finally {
  if (browser) await browser.close();
  srv.kill();
}

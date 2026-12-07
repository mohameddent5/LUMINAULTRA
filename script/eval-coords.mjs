// Coordinates out of the app for one real frame, written as a lumina.contacts/1 document.
//
// usage: node script/eval-coords.mjs --photo /downloads/x.jpg --out /tmp/x.coords.json [--frame-id id] [--trace-valid true|false|unknown] [--config name]
//
// Runs the eval build (dist-eval) in headless Chrome and calls window.__contactsExport, so the numbers are the app's own
// pipeline output for that frame, not a node-side re-implementation. The photo is used at its natural size; the document
// records that size, so a score can never be read against the wrong pixel grid.
//
// The trace-validity gate is passed through, never assumed: --trace-valid defaults to unknown, which means the scorer will
// refuse to print a number off this frame until the gate is actually evaluated.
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
if (!photo) {
  console.error("need --photo PATH");
  process.exit(3);
}
const out = val("--out", `/tmp/${path.basename(photo).replace(/\.[^.]+$/, "")}.coords.json`);
const frameId = val("--frame-id", path.basename(photo).replace(/\.[^.]+$/, ""));
const tv = val("--trace-valid", "unknown");
const traceValid = tv === "true" ? true : tv === "false" ? false : null;
const config = val("--config", "eval-harness, natural size, no resample");
const commit = val("--commit", "unknown");
const port = Number(val("--port", "5058"));
const dir = val("--dir", "dist-eval");
// A pipeline document is shipped only when the contacts agree across runs: the pipeline is not run-stable, so one draw is
// not a value. This applies to the pipeline only, never to a marker's pass, which must stay an independent draw.
const repeat = Number(val("--repeat", "1"));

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
  const runs = [];
  for (let r = 0; r < Math.max(1, repeat); r++) {
  const doc = await p.evaluate(
    async ({ d, mime, opts }) => {
      for (let i = 0; i < 100 && !window.__contactsExport; i++) await new Promise((r) => setTimeout(r, 200));
      if (!window.__contactsExport) return { error: "window.__contactsExport did not appear in the eval build" };
      const img = new Image();
      img.src = `data:${mime};base64,${d}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      const got = await window.__contactsExport(c, opts);
      return got ? { doc: got } : { error: "the pipeline returned no design for this frame" };
    },
    { d: data, mime, opts: { frameId, commit, config, traceValid, overlayChecked: null } },
  );
  if (doc.error) {
    console.error(doc.error);
    process.exit(4);
  }
  runs.push(doc.doc);
  }
  const sig = (x) => JSON.stringify({ c: x.contacts.map((c) => [c.a, c.b, c.x, c.y]), p: x.pitch.px });
  const first = sig(runs[0]);
  const disagree = runs.findIndex((x) => sig(x) !== first);
  if (disagree > 0) {
    runs.forEach((x, i) => fs.writeFileSync(out.replace(/\.json$/, `.run${i + 1}.json`), JSON.stringify(x, null, 2)));
    console.error(`${repeat} runs disagree at run ${disagree + 1}:`);
    runs.forEach((x, i) => console.error(`  run ${i + 1}: ${x.contacts.length} contacts, pitch ${x.pitch.px}, ${x.contacts.map((c) => `${c.a}/${c.b}@${c.x},${c.y}`).join(" ")}`));
    console.error("no document written: a pipeline document is shipped only when the runs agree");
    process.exit(5);
  }
  const d = runs[0];
  fs.writeFileSync(out, JSON.stringify(d, null, 2));
  console.log(`${out}`);
  console.log(
    `${d.frame.id} | ${d.frame.widthPx}x${d.frame.heightPx} px | ${d.contacts.length} contacts | pitch ${d.pitch.px === null ? "n/a" : d.pitch.px.toFixed(1)} px | trace-validity gate ${String(d.gates.traceValid)}`,
  );
  console.log(
    d.contacts.length
      ? d.contacts.map((c) => `${c.a}/${c.b} at (${c.x}, ${c.y}) gap ${c.gapPx} px`).join("; ")
      : "no contacts: the pipeline found no neighbouring traced outlines on this frame",
  );
  console.log(`emits ${d.producer.landmarkEmitted} (target definition ${d.landmark.version}, ${d.landmark.date})`);
} finally {
  if (browser) await browser.close();
  srv.kill();
}

// Video frames through the existing export, in one command.
//
// usage: node script/video-frames.mjs --video /downloads/clip.mp4 --out /downloads/video-set [--every 0.5] [--max 40]
//
// Pulls frames with ffmpeg, runs each one through the app's own path (gradeFrame, refineWithSam, autoDesign) in a single
// browser session, and reports per frame: the app's photo check and its reasons, how many contacts were found, the pitch, and
// the trace-validity gate (which this command cannot evaluate, so it is reported as not evaluated, never as passed).
//
// Video frames are a SEPARATE SET. They cannot hold a fixed distance or cross-polarised light, so every document written here
// says so in its pipeline.config and the manifest marks the whole set as video. Nothing here pools them with protocol stills.
import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { chromium } from "playwright-core";

const argv = process.argv.slice(2);
const val = (n, d = null) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const video = val("--video");
if (!video || !fs.existsSync(video)) {
  console.error("need --video PATH");
  process.exit(3);
}
const out = val("--out", `/downloads/video-set-${Date.now()}`);
const every = Number(val("--every", "0.5"));
const max = Number(val("--max", "20"));
const commit = val("--commit", "unknown");
const dir = val("--dir", "dist-eval");
const port = Number(val("--port", "5058"));
const frameDir = path.join(out, "frames");
fs.mkdirSync(frameDir, { recursive: true });

// 1. frames
const ff = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", video, "-vf", `fps=1/${every}`, "-frames:v", String(max), path.join(frameDir, "frame-%03d.jpg")], { encoding: "utf8" });
if (ff.status !== 0) {
  console.error(`ffmpeg could not read the video: ${(ff.stderr || "").trim().slice(0, 400)}`);
  process.exit(4);
}
const frames = fs.readdirSync(frameDir).filter((f) => f.endsWith(".jpg")).sort();
if (!frames.length) {
  console.error("ffmpeg produced no frames");
  process.exit(4);
}
console.log(`${frames.length} frames pulled from ${path.basename(video)} at one every ${every}s (max ${max})`);

// 2. one browser session for all of them
const srv = spawn("python3", ["-m", "http.server", String(port), "--directory", dir], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(900);
let browser;
const rows = [];
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/eval.html`, { waitUntil: "load" });
  for (const f of frames) {
    const data = fs.readFileSync(path.join(frameDir, f)).toString("base64");
    const r = await page.evaluate(
      async ({ d, name, commit }) => {
        for (let i = 0; i < 200 && !window.__frameReport; i++) await new Promise((r) => setTimeout(r, 200));
        if (!window.__frameReport) return { error: "window.__frameReport missing from the eval build" };
        const img = new Image();
        img.src = `data:image/jpeg;base64,${d}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d").drawImage(img, 0, 0);
        const rep = await window.__frameReport(c, { commit, config: "video frame, separate set, not pooled with protocol stills" });
        return { q: rep ? rep.quality : null, doc: rep ? rep.doc : null, w: c.width, h: c.height };
      },
      { d: data, name: f, commit },
    );
    if (r.error) { console.error(r.error); break; }
    const post = r.q;
    const doc = r.doc && typeof r.doc === "object" && "contacts" in r.doc ? r.doc : null;
    const row = {
      frame: f,
      widthPx: r.w,
      heightPx: r.h,
      photoCheck: post && typeof post.acceptable === "boolean" ? (post.acceptable ? "pass" : "fail") : "unknown",
      photoReasons: post && post.reasons ? post.reasons : [],
      teeth: post && typeof post.teeth === "number" ? post.teeth : null,
      contacts: doc ? doc.contacts.length : 0,
      pitchPx: doc ? doc.pitch.px : null,
      traceGate: "not evaluated",
      document: null,
    };
    if (doc) {
      const p = path.join(out, `${f.replace(/\.jpg$/, "")}.coords.json`);
      fs.writeFileSync(p, JSON.stringify(doc, null, 2));
      row.document = path.basename(p);
    }
    rows.push(row);
    console.log(
      `${f} | ${r.w}x${r.h} | photo check ${row.photoCheck}${row.photoReasons.length ? ` (${row.photoReasons.join("; ")})` : ""} | teeth ${row.teeth} | contacts ${row.contacts} | pitch ${row.pitchPx === null ? "n/a" : row.pitchPx.toFixed(1)} px | trace gate not evaluated`,
    );
  }
} finally {
  if (browser) await browser.close();
  srv.kill();
}

const passed = rows.filter((r) => r.photoCheck === "pass");
const withContacts = rows.filter((r) => r.contacts > 0);
const manifest = {
  kind: "lumina-video-set/1",
  set: "video",
  note: "Video frames. They cannot hold a fixed distance or cross-polarised light, so this set is never pooled with protocol stills. The trace-validity gate is not evaluated by this command.",
  video: path.basename(video),
  everySeconds: every,
  maxFrames: max,
  commit,
  frames: rows,
  summary: {
    frames: rows.length,
    photoCheckPassed: passed.length,
    photoCheckFailed: rows.length - passed.length,
    withContacts: withContacts.length,
    withNoDesign: rows.length - withContacts.length,
  },
};
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(
  `${rows.length} frames: ${passed.length} pass the app's photo check, ${rows.length - passed.length} do not; ${withContacts.length} produced contacts, ${rows.length - withContacts.length} produced no design. Set: video, separate.`,
);
console.log(path.join(out, "manifest.json"));

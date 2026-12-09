/**
 * SEGMENTATION DIAGNOSTIC, HEADLESS, ON THE APP'S OWN CODE.
 *
 * Where script/edge-support.mjs answers "how well does the contour the app would draw sit on an edge", this one answers
 * "what did the segmenter see, and where did a tooth go". It builds the same region the app builds (buildRegion from the
 * inner-lip polygon, or buildSeeded + autoSeed on the close-up path), runs segmentTeeth, and prints the engine's own
 * per-stage mask columns, its per-tooth boxes and the autoDesign refusal verbatim. It also writes a PNG per job: the
 * region pixels with the working mask and the per-tooth labels drawn over them, so the loss can be seen instead of argued.
 *
 * Nothing here is a second implementation of the finder: the region, the segmentation, the design and the refusal all come
 * from the app's modules, bundled out of client/src/lib with the copy of esbuild that tsx carries.
 *
 * Usage:
 *   node script/segment-diag.mjs --jobs jobs.json --out out.json [--dump-dir DIR] [--max-width 1280]
 *
 * jobs.json: [{ "name": "image-xxxx", "photo": "/path/p.jpg", "polygon": [[x,y],...] | null }]
 *   polygon null = the close-up path (autoSeed + buildSeeded), exactly what gradeFrame takes when findSmile finds no face.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const jobsPath = arg("jobs");
const outPath = arg("out", "");
const dumpDir = arg("dump-dir", "");
const labelsOut = arg("labels-out", "");
if (!jobsPath) {
  console.error("usage: node script/segment-diag.mjs --jobs jobs.json --out out.json [--dump-dir DIR]");
  process.exit(2);
}
const maxWidth = Number(arg("max-width", "1280"));
const depthFloor = (arg("depth-floor", "on") || "on").toLowerCase();
const repo = path.resolve(import.meta.dirname, "..");

const ESBUILD = [
  "/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js",
  "/usr/lib/node_modules/esbuild/lib/main.js",
].find((p) => existsSync(p));
if (!ESBUILD) throw new Error("esbuild not found: the harness bundles the app's modules with the copy tsx carries");
const { build } = await import("file://" + ESBUILD);

const dir = mkdtempSync(path.join(tmpdir(), "segment-diag-"));
const entry = path.join(dir, "entry.ts");
const mod = (rel) => JSON.stringify(path.join(repo, rel));
writeFileSync(
  entry,
  [
    `export { autoSeed, buildRegion, buildSeeded } from ${mod("client/src/lib/toothRegion.ts")};`,
    `export { segmentTeeth } from ${mod("client/src/lib/smileEngine.ts")};`,
    `export { autoDesign, getDesignRefusal } from ${mod("client/src/lib/autoDesign.ts")};`,
    `export { autoLines } from ${mod("client/src/lib/screening.ts")};`,
    `export { rowPolygon, rowLabels } from ${mod("client/src/lib/rowSplit.ts")};`,
    `export { detectBoundaries, contactFractions, contactFlanks } from ${mod("client/src/lib/detectEdges.ts")};`,
    `export { findNeutralPatch, applyPatch } from ${mod("client/src/lib/neutralPatch.ts")};`,
    `export { chooseCrownPartition, CROWN_RATIO } from ${mod("client/src/lib/shapeSelect.ts")};`,
  ].join("\n") + "\n",
);
const bundled = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "APP",
  platform: "browser",
  target: "es2020",
  logLevel: "silent",
});
const js = bundled.outputFiles[0].text;
const readsDepthFloor = /__lumDepthFloor/.test(js);

const branch = (() => {
  try {
    const head = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
    const rev = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
    return `${head} ${rev}`;
  } catch {
    return "unknown";
  }
})();

const jobs = JSON.parse(readFileSync(jobsPath, "utf8")).map((j) => ({
  ...j,
  b64: readFileSync(j.photo).toString("base64"),
  mime: path.extname(j.photo).toLowerCase() === ".png" ? "image/png" : "image/jpeg",
}));

const html = `<!doctype html>
<html><head><meta charset="utf-8"></head><body><canvas id="src"></canvas><pre id="out" hidden></pre>
<script>
${js}
(async function () {
  const out = document.getElementById("out");
  // detectEdges reads process.env for a debug flag; the page has no process, so give it an empty one
  if (typeof window.process === "undefined") window.process = { env: {} };
  const JOBS = ${JSON.stringify(jobs.map(({ b64, mime, ...rest }) => rest))};
  const IMGS = ${JSON.stringify(jobs.map((j) => ({ b64: j.b64, mime: j.mime })))};
  const results = [];
  const nextLabelCount = (a) => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
  const load = (i) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("decode failed: " + JOBS[i].name));
    img.src = "data:" + IMGS[i].mime + ";base64," + IMGS[i].b64;
  });
  try {
    if (${JSON.stringify(depthFloor)} === "off") window.__lumDepthFloor = 0;
    for (let i = 0; i < JOBS.length; i++) {
      const job = JOBS[i];
      const row = { name: job.name, polygon: !!job.polygon };
      try {
        const img = await load(i);
        const c = document.getElementById("src");
        const s = Math.min(1, ${maxWidth} / img.naturalWidth);
        c.width = Math.round(img.naturalWidth * s);
        c.height = Math.round(img.naturalHeight * s);
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, c.width, c.height);
        row.canvas = { width: c.width, height: c.height };
        if (job.mode === "detect") {
          const px = g.getImageData(0, 0, c.width, c.height);
          if (job.balance) {
            const look = APP.findNeutralPatch(px.data, c.width, c.height);
            row.patch = look && look.patch ? true : false;
            if (look && look.patch) APP.applyPatch(px.data, look.patch);
          }
          const det = APP.detectBoundaries(px.data, c.width, c.height);
          row.detect = {
            teeth: det.teeth.length,
            boxes: det.teeth.map((t) => [Math.round(t.x0), Math.round(t.x1), Math.round(t.y0), Math.round(t.y1)]),
            boundaries: det.boundaries.map((v) => Math.round(v)),
            six: det.six.map((v) => Math.round(v)),
            weak: det.weak.map((v) => Math.round(v)),
            heightPx: Math.round(det.heightPx),
            note: det.note,
            debug: { lCut: +Number(det.debug.lCut).toFixed(1), yCut: +Number(det.debug.yCut).toFixed(1), blobs: det.debug.blobs, row: det.debug.row, mouth: det.debug.mouth.map((v) => Math.round(v)) },
          };
          if (${JSON.stringify(dumpDir)} ) {
            const o = document.createElement("canvas");
            o.width = c.width; o.height = c.height;
            const oc = o.getContext("2d");
            oc.drawImage(c, 0, 0);
            oc.lineWidth = 3;
            const m = det.debug.mouth;
            oc.strokeStyle = "#00ff00"; oc.strokeRect(m[0], m[1], m[2] - m[0], m[3] - m[1]);
            oc.strokeStyle = "#ff2d55";
            for (const t of det.teeth) oc.strokeRect(t.x0, t.y0, t.x1 - t.x0, t.y1 - t.y0);
            oc.strokeStyle = "#00e0ff"; oc.lineWidth = 2;
            for (const b of det.boundaries) { oc.beginPath(); oc.moveTo(b, m[1]); oc.lineTo(b, m[3]); oc.stroke(); }
            row.dump = o.toDataURL("image/png");
          }
          const part = APP.chooseCrownPartition(det.boundaries, det.teeth.map((t) => ({ y0: Number.isFinite(t.y0r) ? t.y0r : t.y0, y1: Number.isFinite(t.y1r) ? t.y1r : t.y1 })));
          row.detect.partition = part
            ? { crowns: part.intervals.length, plausible: part.plausible.length, widths: part.intervals.map((v) => Math.round(v.widthPx)), ratios: part.intervals.map((v) => +v.ratio.toFixed(2)), complete: part.intervals.map((v) => v.complete) }
            : null;
          const cf = APP.contactFractions(px.data, c.width, c.height, det.boundaries);
          row.detect.contactFrac = cf.map((v) => (Number.isFinite(v) ? +v.toFixed(2) : null));
          results.push(row);
          continue;
        }
        let poly = job.polygon ? job.polygon.map((q) => Array.isArray(q) ? { x: q[0], y: q[1] } : q) : null;
        let region;
        if (job.region === "row") {
          const rp = APP.rowPolygon(c);
          if (!rp) { row.error = "rowPolygon found no row"; results.push(row); continue; }
          poly = rp.poly;
          row.row = rp.stats;
          region = APP.buildRegion(c, poly, true);
        } else region = poly ? APP.buildRegion(c, poly, false) : APP.buildSeeded(c, APP.autoSeed(c));
        if (!region) { row.error = "no region"; results.push(row); continue; }
        row.region = { x0: region.x0, y0: region.y0, w: region.w, h: region.h, toothShare: region.toothShare, luma: region.luma, yellow: region.yellow };
        let seam = null;
        if (job.labels === "seam") {
          seam = APP.rowLabels(region, {});
          if (!seam) { row.error = "rowLabels returned null"; results.push(row); continue; }
          row.seam = seam.report;
        }
        const eng = APP.segmentTeeth(region, seam ? seam.labels : undefined);
        if (!eng) { row.error = "segmentTeeth returned null"; results.push(row); continue; }
        row.stages = (eng.debugStages || []).map((st) => {
          let area = 0, cols = 0;
          for (const y of st.maxY) { if (y >= 0) cols++; }
          for (let x = 0; x < region.w; x++) for (let y = 0; y < region.h; y++) if (st.maxY[x] >= y) area++;
          return { stage: st.stage, cols, area };
        });
        row.engine = {
          n: eng.teeth.length,
          medianArea: eng.medianArea,
          medianSolidity: eng.medianSolidity,
          teeth: eng.teeth.map((t) => ({ id: t.id, cx: Math.round(t.cx), cy: Math.round(t.cy), area: t.area, mw: t.mw, bw: t.bw, bh: t.bh, bx: t.bx, by: t.by, solidity: +t.solidity.toFixed(3), incisalDown: t.incisalDown })),
        };
        const d = APP.autoDesign({ face: null, teeth: eng.teeth, region: { x0: region.x0, y0: region.y0 } }, c);
        row.design = d
          ? { ok: true, n: d.teeth.length, fdi: d.teeth.map((t) => t.fdi), named: d.teeth.map((t) => t.name) }
          : { ok: false, refusal: APP.getDesignRefusal() };
        // the label map the engine worked on, in full canvas coordinates, for feeding back in as --masks
        if (${JSON.stringify(labelsOut)} ) {
          const src = seam ? seam.labels : (eng.debugLab || []).find((l) => l.stage === "labelled")?.data;
          if (src) {
            const full = new Int32Array(c.width * c.height);
            for (let y = 0; y < region.h; y++)
              for (let x = 0; x < region.w; x++) {
                const v = src[y * region.w + x];
                if (v > 0) full[(y + region.y0) * c.width + (x + region.x0)] = v;
              }
            const runs = [];
            let cur = full[0], cnt = 0;
            for (let i = 0; i < full.length; i++) { if (full[i] === cur) cnt++; else { runs.push([cur, cnt]); cur = full[i]; cnt = 1; } }
            runs.push([cur, cnt]);
            row.labelsOut = { width: c.width, height: c.height, runs, teeth: nextLabelCount(full) };
          }
        }
        // dump: region pixels with the working mask outline and the tooth labels over them
        if (${JSON.stringify(dumpDir)} ) {
          const sc = Math.max(1, Math.round(700 / region.w));
          const o = document.createElement("canvas");
          o.width = region.w * sc;
          o.height = region.h * sc;
          const oc = o.getContext("2d");
          oc.imageSmoothingEnabled = false;
          const tmp = document.createElement("canvas");
          tmp.width = region.w; tmp.height = region.h;
          tmp.getContext("2d").putImageData(region.base, 0, 0);
          oc.drawImage(tmp, 0, 0, o.width, o.height);
          const lab = seam ? { data: Array.from(seam.labels) } : (eng.debugLab || []).find((l) => l.stage === "labelled");
          const cols = ["#ff2d55", "#00e0a0", "#ffd60a", "#5ac8fa", "#bf5af2", "#ff9f0a", "#64d2ff", "#ff453a", "#30d158", "#ff6482"];
          if (lab) {
            for (let y = 0; y < region.h; y++) for (let x = 0; x < region.w; x++) {
              const v = lab.data[y * region.w + x];
              if (!v) continue;
              oc.fillStyle = cols[(v - 1) % cols.length];
              oc.fillRect(x * sc, y * sc, Math.max(1, sc - 0), Math.max(1, sc - 0));
            }
          }
          // mask edge in white
          for (let x = 0; x < region.w; x++) for (let y = 0; y < region.h; y++) {
            const v = region.mask[y * region.w + x];
            if (v <= 0.5) continue;
            const nb = x === 0 || y === 0 || x === region.w - 1 || y === region.h - 1 ? 0 : region.mask[(y - 1) * region.w + x] <= 0.5 || region.mask[(y + 1) * region.w + x] <= 0.5 || region.mask[y * region.w + x - 1] <= 0.5 || region.mask[y * region.w + x + 1] <= 0.5;
            if (nb) { oc.fillStyle = "#ffffff"; oc.fillRect(x * sc, y * sc, sc, sc); }
          }
          row.dump = o.toDataURL("image/png");
          if (d && d.teeth && d.teeth.length) {
            const o2 = document.createElement("canvas");
            o2.width = c.width; o2.height = c.height;
            const g2 = o2.getContext("2d");
            g2.drawImage(c, 0, 0);
            g2.lineWidth = 2;
            for (const t of d.teeth) {
              const pts = t.real || t.poly;
              if (!pts || pts.length < 3) continue;
              g2.beginPath();
              pts.forEach((q, i) => (i ? g2.lineTo(region.x0 + q.x, region.y0 + q.y) : g2.moveTo(region.x0 + q.x, region.y0 + q.y)));
              g2.closePath();
              g2.strokeStyle = t.extra ? "#ffd60a" : "#00e0ff";
              g2.stroke();
              g2.fillStyle = "#ff2d55";
              g2.font = "bold 15px sans-serif";
              const cx0 = region.x0 + pts.reduce((a, q) => a + q.x, 0) / pts.length;
              const cy0 = region.y0 + pts.reduce((a, q) => a + q.y, 0) / pts.length;
              g2.fillText(String(t.fdi), cx0 - 8, cy0 + 5);
            }
            row.designDump = o2.toDataURL("image/png");
          }
        }
      } catch (e) {
        row.error = e && e.stack ? e.stack : String(e);
      }
      results.push(row);
    }
    out.textContent = JSON.stringify({ harnessBranch: ${JSON.stringify(branch)}, readsDepthFloor: ${readsDepthFloor}, results });
    document.title = "done";
  } catch (e) {
    out.textContent = JSON.stringify({ error: e && e.stack ? e.stack : String(e) });
    document.title = "ERR";
  }
})();
</script></body></html>`;

const htmlPath = path.join(dir, "segment-diag.html");
writeFileSync(htmlPath, html);
const r = spawnSync(
  "google-chrome",
  ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1", "--virtual-time-budget=120000", "--user-data-dir=" + path.join(dir, "chrome"), "--dump-dom", "file://" + htmlPath],
  { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 512 * 1024 * 1024 },
);
if (r.status !== 0) {
  console.error("chrome failed (status " + r.status + ")\n" + String(r.stderr || "").split("\n").filter((l) => !l.includes("dbus")).join("\n").slice(0, 800));
  process.exit(1);
}
const dom = String(r.stdout || "");
const m = /<pre id="out"[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
if (!m) {
  console.error("the page wrote no result. DOM head:\n" + dom.slice(0, 600));
  process.exit(1);
}
const decode = (t) => t.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'");
const res = JSON.parse(decode(m[1]));
if (res.error) {
  console.error("diag error: " + res.error);
  process.exit(1);
}
for (const row of res.results) {
  if (row.labelsOut) {
    if (labelsOut) {
      mkdirSync(labelsOut, { recursive: true });
      writeFileSync(path.join(labelsOut, row.name + ".json"), JSON.stringify(row.labelsOut));
    }
    delete row.labelsOut;
  }
  if (row.designDump) {
    if (dumpDir) {
      mkdirSync(dumpDir, { recursive: true });
      writeFileSync(path.join(dumpDir, row.name + "_design.png"), Buffer.from(row.designDump.replace(/^data:image\/png;base64,/, ""), "base64"));
    }
    delete row.designDump;
  }
  if (row.dump) {
    if (!dumpDir) continue;
    mkdirSync(dumpDir, { recursive: true });
    const b64 = row.dump.replace(/^data:image\/png;base64,/, "");
    writeFileSync(path.join(dumpDir, row.name + ".png"), Buffer.from(b64, "base64"));
    delete row.dump;
  }
}
if (outPath) writeFileSync(outPath, JSON.stringify(res, null, 1));
console.log(`${res.results.length} jobs, branch ${res.harnessBranch}, readsDepthFloor=${res.readsDepthFloor}`);
for (const row of res.results) {
  const reg = row.region ? `${row.region.w}x${row.region.h} share ${row.region.toothShare.toFixed(3)}` : "-";
  const eng = row.engine ? `${row.engine.n} teeth` : row.error || "-";
  const des = row.design ? (row.design.ok ? `design ${row.design.fdi.join(",")}` : `REFUSED: ${row.design.refusal}`) : "-";
  console.log(`  ${row.name.padEnd(22)} region ${reg.padEnd(26)} ${eng.padEnd(12)} ${des}`);
  if (row.detect) {
    const pt = row.detect.partition;
    console.log(`      detect: ${row.detect.teeth} teeth h=${row.detect.heightPx} boundaries=[${row.detect.boundaries.join(",")}]`);
    console.log(`      partition: ${pt ? pt.crowns + " crowns (" + pt.plausible + " plausible) widths=[" + pt.widths.join(",") + "] ratios=[" + pt.ratios.join(",") + "]" : "null"}`);
  }
  if (row.row) console.log(`      row: rows=${row.row.rows} bandY=${row.row.bandY.map(Math.round)} rowPx=${row.row.rowPx} (${(100*row.row.rowPx/row.row.framePx).toFixed(1)}% of frame)`);
  if (row.seam) console.log(`      row labels: ${row.seam.teeth} teeth from ${row.seam.compsKept} components (${row.seam.compsDropped} dropped), ${row.seam.compsSplit} split at [${row.seam.seams.join(",")}] contrast=[${row.seam.contrast.join(",")}] h=[${row.seam.heightPx.join(",")}]`);
  if (row.stages) console.log(`      stages: ${row.stages.map((s) => `${s.stage} cols=${s.cols} area=${s.area}`).join("  ")}`);
  if (row.engine) console.log(`      teeth: ${row.engine.teeth.map((t) => `#${t.id} @${t.cx},${t.cy} a=${t.area} w=${t.mw} h=${t.bh} sol=${t.solidity}`).join("  ")}`);
}
if (outPath) console.log(`\nwrote ${outPath}`);

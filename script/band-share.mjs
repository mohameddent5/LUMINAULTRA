/**
 * The finder's lip share, measured the same way every time.
 *
 * The finder's outlines are scored against autoDesign's own per-column enamel level: for each column of a shape's own pixels
 * the median redness r - (g + b) / 2 is that column's enamel level, a pixel more than LIP_STEP redder than its level reads
 * lip, and the share is lip pixels over the shape's pixels. The finder's share of shapes above the cut is the acceptance
 * number for the mask work upstream, so it has to come from one piece of code before and after, not from a fresh
 * measurement each time.
 *
 * Usage:
 *   node script/band-share.mjs --dump DIR --photos DIR [--cut 0.15]
 *
 * DIR holds one JSON per frame (the finder's dump: teeth[].outline in that photo's pixel space, plus width/height) and DIR2
 * holds the photographs named by each JSON's `photo` field. Neither is ever read from the repository, copied into it, or
 * printed here: this script only reads them where they lie and prints numbers.
 *
 * Prints the distribution, the shapes above the cut, and the count over the total. Prints nothing about a photograph.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, join, resolve } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const dumpDir = arg("--dump"), photoDir = arg("--photos"), cut = Number(arg("--cut", "0.15"));
if (!dumpDir || !photoDir) { console.error("usage: node script/band-share.mjs --dump DIR --photos DIR [--cut 0.15]"); process.exit(2); }

const frames = [];
const skipped = [];
for (const f of readdirSync(dumpDir).filter((n) => n.endsWith(".json")).sort()) {
  const d = JSON.parse(readFileSync(join(dumpDir, f), "utf8"));
  const photo = join(photoDir, basename(String(d.photo ?? "")));
  if (!d.teeth || !existsSync(photo)) { skipped.push(`${f}${d.teeth ? " (no photograph)" : " (no teeth)"}`); continue; }
  frames.push({ id: f.replace(/\.json$/, ""), w: d.width, h: d.height, img: readFileSync(photo).toString("base64"), polys: d.teeth.map((t) => t.outline) });
}
if (!frames.length) { console.error("no frame had both a dump entry and its photograph"); process.exit(1); }

writeFileSync("/tmp/band-share-entry.ts", `
const FRAMES = ${JSON.stringify(frames)};
const LIP_STEP = 40;
const inPoly = (px: number, py: number, pts: number[][]) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > py) !== (b[1] > py) && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const share = (pts: number[][], d: Uint8ClampedArray, W: number) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cols = new Map<number, number[]>();
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.floor(Math.max(...ys)); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.floor(Math.max(...xs)); x++) {
      if (!inPoly(x + 0.5, y + 0.5, pts)) continue;
      const k = (y * W + x) * 4, s = d[k] - (d[k + 1] + d[k + 2]) / 2;
      const l = cols.get(x); if (l) l.push(s); else cols.set(x, [s]);
    }
  let tot = 0, lip = 0;
  for (const rows of cols.values()) { const s2 = [...rows].sort((a, b) => a - b); const lvl = s2[Math.floor(s2.length / 2)]; for (const v of rows) { tot++; if (v > lvl + LIP_STEP) lip++; } }
  return tot ? lip / tot : 0;
};
(async () => {
  const out: { frame: string; i: number; px: number; share: number }[] = [];
  for (const f of FRAMES) {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = "data:image/jpeg;base64," + f.img; });
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d")!; g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    f.polys.forEach((pts: number[][], i: number) => { const s = share(pts, d, c.width); out.push({ frame: f.id, i, px: pts.length, share: s }); });
  }
  document.body.dataset.out = JSON.stringify(out);
})();
`);

const ESBUILD = ["/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js", "/usr/lib/node_modules/esbuild/lib/main.js"].find((p) => existsSync(p));
const { build } = await import("file://" + ESBUILD);
await build({ entryPoints: ["/tmp/band-share-entry.ts"], bundle: true, platform: "browser", format: "iife", outfile: "/tmp/band-share.js", loader: { ".ts": "ts" }, logLevel: "error" });
writeFileSync("/tmp/band-share.html", `<!doctype html><html><body><script src="band-share.js"></script></body></html>`);
const chrome = ["google-chrome", "chromium", "chromium-browser"].find((b) => { try { execFileSync("which", [b], { stdio: "ignore" }); return true; } catch { return false; } });
const dom = execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=120000", "--dump-dom", "file:///tmp/band-share.html"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
const m = dom.match(/data-out="([^"]*)"/);
if (!m) { console.error("the page produced no measurement"); process.exit(1); }
const rows = JSON.parse(m[1].replace(/&quot;/g, '"'));
const shares = rows.map((r) => r.share).sort((a, b) => a - b);
const at = (p) => shares[Math.min(shares.length - 1, Math.round(p * (shares.length - 1)))];
const pc = (v) => `${(v * 100).toFixed(1)}%`;
const over = rows.filter((r) => r.share > cut);
console.log(`frames ${frames.length}, shapes ${rows.length}`);
if (skipped.length) console.log(`skipped ${skipped.length}: ${skipped.join(", ")}`);
console.log(`share: min ${pc(shares[0])}, p10 ${pc(at(0.1))}, p25 ${pc(at(0.25))}, median ${pc(at(0.5))}, p75 ${pc(at(0.75))}, p90 ${pc(at(0.9))}, max ${pc(shares[shares.length - 1])}`);
console.log(`at or below 1%: ${shares.filter((v) => v <= 0.01).length} of ${rows.length}`);
console.log(`above the cut (${pc(cut)}): ${over.length} of ${rows.length} (${((100 * over.length) / rows.length).toFixed(0)}%)`);
if (over.length) console.log(`flagged: ${over.map((r) => `${r.frame}#${r.i} ${pc(r.share)}`).join(", ")}`);

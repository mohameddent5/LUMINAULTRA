// Emit one contour dump with its coordinate space declared, plus the working image it was read from. Usage:
//   node script/emit-contour-dump.mjs sample out-basename
import { chromium } from "playwright-core";
import { spawn } from "child_process";
import fs from "fs";
const [frame, base] = process.argv.slice(2);
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", "client/dist-static"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
const p = await ctx.newPage(); p.setDefaultTimeout(240000);
await p.addInitScript(() => { try { localStorage.setItem("dbgEdge", "1"); } catch {} });
await p.goto("http://localhost:5059/", { waitUntil: "load" }); await p.waitForTimeout(800);
await p.fill("#pname", "dump " + base);
await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
await p.getByRole("button", { name: "Next" }).first().click(); await p.waitForTimeout(800);
if (frame === "sample") await p.locator('[data-testid="load-sample"]').click(); else await p.setInputFiles('[data-testid="photo-input"]', frame);
const drawn = await p.waitForSelector('[data-testid="proposed-design"][data-drawn="1"]', { timeout: 200000 }).catch(() => null);
if (!drawn) { console.log("panel never drawn"); await b.close(); srv.kill(); process.exit(1); }
// the source file's own size, read from the file's own header, so k is source over working and not a guess.
// PNG and JPEG only: reading a JPEG's bytes as a PNG header wrote a source of 8x983299 on 20261207, and a dump that
// declares a nonsense source is worse than no dump, because its k is nonsense too.
const sourceDims = (path) => {
  const buf = fs.readFileSync(path);
  const isPng = buf.length > 24 && buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG";
  if (isPng) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  const isJpeg = buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8;
  if (!isJpeg) throw new Error(`cannot read the source size of ${path}: not a PNG and not a JPEG`);
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  throw new Error(`cannot read the source size of ${path}: no JPEG frame header found`);
};
const srcDims = sourceDims(frame === "sample" ? "client/public/samples/clinical-sample.png" : frame);
await p.evaluate((d2) => { window.__srcDims = d2; }, srcDims);
const out = await p.evaluate(() => window.__contourDump());
// a dump whose declared space does not survive its own arithmetic is not written at all
if (!(srcDims[0] >= 64 && srcDims[1] >= 64)) throw new Error(`source reads ${srcDims[0]}x${srcDims[1]}, which is not a photograph`);
if (!(out.k > 0.05 && out.k < 20)) throw new Error(`k reads ${out.k}, which is not a scale between the source and the working frame`);
const png = out.photoPng; delete out.photoPng;
out.producedBy = JSON.parse(fs.readFileSync("client/dist-static/build.json", "utf8")).id;
// The check reads a dump as {producedBy, frames: [...]}, and each frame carries the photo it was traced from and the
// photo's own pixel size; the space the points are in stays declared on the frame beside them. A bare frame object was
// written until now, which the check reads as a dump holding 0 frames: that is a NOT RUN, not a pass, so it never
// produced a wrong number, but it produced no number at all.
// The check reads the points as the photo's own pixels and does not scale them, so the dump is written in SOURCE pixels:
// k is the factor from the working frame the finder traced to the photo, and it is applied here, once, and declared.
// Written in working pixels, every outline read 25 to 150 rows short of its line on clinical-sample and the whole frame
// failed, which is what a dump in the wrong space looks like from the other side.
const kk = out.k;
if (out.space !== "source" && kk > 0) {
  for (const t of out.teeth) t.points = t.points.map(([x, y]) => [Math.round(x * kk), Math.round(y * kk)]);
  out.space = "source";
  out.note = `Points in SOURCE image pixels (${srcDims[0]}x${srcDims[1]}), converted from the working frame ${out.frame.w}x${out.frame.h} the finder traced by k ${kk}.`;
}
const framePath = frame === "sample" ? "client/public/samples/clinical-sample.png" : frame;
const frameEntry = { ...out, working: out.frame, frame: framePath, sourceWidth: srcDims[0], sourceHeight: srcDims[1] };
const dump = { kind: out.kind, version: out.version, producedBy: out.producedBy, frames: [frameEntry] };
fs.writeFileSync(`/downloads/${base}.json`, JSON.stringify(dump, null, 1));
fs.writeFileSync(`/downloads/${base}-photo.png`, Buffer.from(png.split(",")[1], "base64"));
console.log("WROTE", `/downloads/${base}.json`, "space", out.space, "frame", out.frame.w + "x" + out.frame.h, "k", out.k, "teeth", out.teeth.length);
await b.close(); srv.kill();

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
// the source file's own size, read from its PNG header, so k is source over working and not a guess
const buf = fs.readFileSync(frame === "sample" ? "client/public/samples/clinical-sample.png" : frame);
const srcDims = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
await p.evaluate((d2) => { window.__srcDims = d2; }, srcDims);
const out = await p.evaluate(() => window.__contourDump());
const png = out.photoPng; delete out.photoPng;
out.producedBy = JSON.parse(fs.readFileSync("client/dist-static/build.json", "utf8")).id;
fs.writeFileSync(`/downloads/${base}.json`, JSON.stringify(out, null, 1));
fs.writeFileSync(`/downloads/${base}-photo.png`, Buffer.from(png.split(",")[1], "base64"));
console.log("WROTE", `/downloads/${base}.json`, "space", out.space, "frame", out.frame.w + "x" + out.frame.h, "k", out.k, "teeth", out.teeth.length);
await b.close(); srv.kill();

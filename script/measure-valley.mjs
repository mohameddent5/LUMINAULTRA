// Measurement harness for the valley row (wallDetect.valley): runs the page pipeline on frames, writes UNMARKED 6x crops to /downloads/valley (outside git). Usage: node script/measure-valley.mjs sample /path/frame.jpg ; then script/valley-montage.py for ruler montages. Patient crops never enter the repo.
import { chromium } from "playwright-core";
import { spawn } from "child_process";
import fs from "fs";
const FRAMES = process.argv.slice(2);
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", "client/dist-static"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
console.log("BUILD", JSON.parse(fs.readFileSync("client/dist-static/build.json", "utf8")).id);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
for (const f of FRAMES) {
  const name = f === "sample" ? "clinical-sample" : f.split("/").pop().replace(/\.[a-z]+$/, "");
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(240000);
  await p.addInitScript(() => { try { localStorage.setItem("dbgEdge", "1"); } catch {} });
  try {
    await p.goto("http://localhost:5059/", { waitUntil: "load" }); await p.waitForTimeout(800);
    await p.fill("#pname", "valley " + name);
    await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
    await p.getByRole("button", { name: "Next" }).first().click(); await p.waitForTimeout(800);
    if (f === "sample") await p.locator('[data-testid="load-sample"]').click(); else await p.setInputFiles('[data-testid="photo-input"]', f);
    const drawn = await p.waitForSelector('[data-testid="proposed-design"][data-drawn="1"]', { timeout: 200000 }).catch(() => null);
    if (!drawn) { console.log("FRAME " + name + " panel never drawn"); await ctx.close(); continue; }
    const out = await p.evaluate(() => window.__walls());
    const rows = [];
    for (const w of out.walls) for (const side of ["left", "right"]) {
      const wl = w[side];
      if (wl.wallClass !== "contact") { rows.push({ fdi: w.fdi, side, cls: wl.wallClass }); continue; }
      const v = wl.valley;
      const y0 = w.band.y0 - 8, y1 = w.band.y1 + 8, half = 30;
      const url = await p.evaluate(([x, a, c, h]) => window.__wallCrop(x, a, c, h), [wl.x, y0, y1, half]);
      const file = `/downloads/valley/${name}-${w.fdi}-${side}.png`;
      fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
      rows.push({ fdi: w.fdi, side, cls: "contact", x: wl.x, bandY: [w.band.y0, w.band.y1], bandMid: wl.y, valley: v, crop: { file, x0: wl.x - half, y0, scale: 6 } });
    }
    console.log("FRAME " + JSON.stringify({ frame: name, size: [out.width, out.height], rows }));
  } catch (e) { console.log("FRAME " + name + " error " + String(e).slice(0, 160)); }
  await ctx.close().catch(() => {});
}
await b.close(); srv.kill(); console.log("ALLDONE");

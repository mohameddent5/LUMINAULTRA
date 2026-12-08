// The incisal acceptance check, run in the page so the polygons and the pixels are the app's own. Usage:
//   node script/probe-incisal.mjs sample /downloads/frame.jpg
// Per drawn tooth: the outline's bottom row, how many columns have the outline at or above the biting edge found from the photo
// alone (colour, not the mask), and the redness of the photo pixels in the outline's own lowest two rows. Lip reads 120 to 145 on
// that score, enamel 4 to 18, so a lipFrac near 1 is the lip lobe and near 0 is enamel.
import { chromium } from "playwright-core";
import { spawn } from "child_process";
import fs from "fs";
const FRAMES = process.argv.slice(2);
const DIST = process.env.DIST || "client/dist-static";
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", DIST], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
console.log("BUILD", JSON.parse(fs.readFileSync(DIST + "/build.json", "utf8")).id);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
for (const f of FRAMES) {
  const name = f === "sample" ? "clinical-sample" : f.split("/").pop().replace(/\.[a-z]+$/, "");
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(240000);
  const pageLog = []; p.on("console", (m) => { try { pageLog.push(m.text().slice(0, 220)); } catch {} }); p.on("pageerror", (e) => { try { pageLog.push("PAGEERROR " + String(e).slice(0, 220)); } catch {} });
  await p.addInitScript(() => { try { localStorage.setItem("dbgEdge", "1"); } catch {} });
  if (process.env.SECOND) await p.addInitScript((pts) => { (globalThis).__secondProbe = pts; }, JSON.parse(process.env.SECOND));
  if (process.env.NOSNAP) await p.addInitScript(() => { (globalThis).__noSnap = true; });
  if (process.env.NOHYG) await p.addInitScript(() => { (globalThis).__noHygiene = true; });
  try {
    await p.goto("http://localhost:5059/", { waitUntil: "load" }); await p.waitForTimeout(800);
    if (process.env.SECOND) await p.evaluate((pts) => { (globalThis).__secondProbe = pts; }, JSON.parse(process.env.SECOND));
    await p.fill("#pname", "incisal " + name);
    await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
    await p.getByRole("button", { name: "Next" }).first().click(); await p.waitForTimeout(800);
    if (f === "sample") await p.locator('[data-testid="load-sample"]').click(); else await p.setInputFiles('[data-testid="photo-input"]', f);
    const drawn = await p.waitForSelector('[data-testid="proposed-design"][data-drawn="1"]', { timeout: 200000 }).catch(() => null);
    if (!drawn) { console.log("FRAME " + name + " panel never drawn"); console.log("LOG " + JSON.stringify(pageLog.slice(-40))); await ctx.close(); continue; }
    await p.evaluate(() => { window.__wantProfiles = true; });
    const out = await p.evaluate(() => window.__incisalAudit());
    try { out.masks = await p.evaluate(() => window.__masks && window.__masks()); } catch {}
    try { out.stages = await p.evaluate(() => window.__stages && window.__stages()); } catch {}
    try { out.lab = await p.evaluate(() => window.__lab && window.__lab()); } catch {}
    try { out.arch = await p.evaluate(() => window.__arch && window.__arch()); } catch {}
    try { out.perf = await p.evaluate(() => (globalThis.__samPerf || []).slice(-200)); } catch {}
    console.log("FRAME " + JSON.stringify({ frame: name, ...out }));
  } catch (e) { console.log("FRAME " + name + " error " + String(e).slice(0, 160)); }
  await ctx.close().catch(() => {});
}
await b.close(); srv.kill(); console.log("ALLDONE");

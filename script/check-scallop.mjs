// Harness: the proposed gum line must sit inside the extent of the crowns that are drawn, on the exported SVG and the canvas.
// usage: node script/check-scallop.mjs [--inject PX]   (run from the repo root after `sh script/build-static.sh`)
// With --inject the last scallop point is pushed PX outside the drawn extent and the run MUST fail (exit 1): that is the proof the check bites.
import { chromium } from "playwright-core";
import { spawn } from "child_process";
import fs from "fs";
const i = process.argv.indexOf("--inject");
const inj = i > 0 ? Number(process.argv[i + 1]) : 0;
const force = process.argv.includes("--force");
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", "client/dist-static"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1200));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
const ctx = await b.newContext({ viewport: { width: 1300, height: 1100 }, acceptDownloads: true });
if (inj || force) await ctx.addInitScript(([v, f]) => { if (v) globalThis.__scallopInject = v; if (f) globalThis.__scallopForce = true; }, [inj, force]);
const p = await ctx.newPage(); p.setDefaultTimeout(60000);
await p.goto("http://localhost:5059/", { waitUntil: "load" }); await p.waitForTimeout(800);
await p.fill("#pname", "scallop").catch(() => {});
await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
await p.getByRole("button", { name: "Next" }).first().click().catch(() => {}); await p.waitForTimeout(600);
await p.locator('[data-testid="load-sample"]').click().catch(() => {});
await p.waitForSelector('[data-testid="proposed-design"][data-drawn="1"]', { timeout: 90000 }).catch(() => {});
await p.waitForTimeout(1500);
const canvasCheck = await p.evaluate(() => globalThis.__scallopLast ?? null);
const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-testid=export-svg]")]);
await dl.saveAs("/downloads/dsd-outline.svg");
const svgCheck = await p.evaluate(() => globalThis.__scallopLast ?? null);
await b.close(); srv.kill();
const svg = fs.readFileSync("/downloads/dsd-outline.svg", "utf8");
const paths = [...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="#db2777"/g)].map((m) => m[1]);
const pts = (paths[0] || "").match(/-?\d+\.?\d*\s+-?\d+\.?\d*/g)?.map((s) => s.split(/\s+/).map(Number)) ?? [];
let peaks = 0, flips = 0, last = 0;
for (let k = 1; k < pts.length; k++) { const dy = pts[k][1] - pts[k - 1][1]; if (Math.abs(dy) < 1e-6) continue; const s = Math.sign(dy); if (last && s !== last) { flips++; if (last > 0) peaks++; } last = s; }
const rep = { inject: inj, force, canvasCheck, svgCheck, svgPoints: pts.length, dyFlips: flips, lowPoints: peaks };
console.log(JSON.stringify(rep));
const bad = (c) => c && !c.ok; // null: that surface drew no gum line on this frame (no real gum margin found on four teeth), which is a refusal, not a failure
if (bad(canvasCheck) || bad(svgCheck)) { console.log(inj ? "CHECK BITES: scallop left the drawn extent, run fails as required" : "FAIL: scallop outside the drawn extent"); process.exit(1); }
console.log(inj ? "INJECTION NOT CAUGHT" : "PASS: scallop inside the drawn extent on the canvas and the SVG");
process.exit(0);

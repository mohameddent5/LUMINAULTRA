/**
 * Deterministic panel check. Waits for the panel's own "I have drawn" signal (data-drawn="1"), never for a clock, and fails
 * loudly with a named reason instead of returning nothing: a panel that never draws is a finding about the product, not a
 * timeout to be retried. Prints the commit the capture was taken at, so a panel and a table can never drift apart.
 *
 *   node script/render-check.mjs <frame|clinical> <tag> [--shot]
 */
import { chromium } from "playwright-core";
import { spawn, execSync } from "child_process";
import fs from "fs";
const [frameArg, tag = "frame"] = process.argv.slice(2);
const clinical = frameArg === "clinical";
const HEAD = execSync("git rev-parse --short HEAD").toString().trim();
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", "client/dist-static"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const stamp = await (await fetch("http://localhost:5059/build.json", { cache: "no-store" })).json().catch(() => null);
if (!stamp || stamp.id !== HEAD) { console.error(`FAIL build-stamp: served ${stamp?.id ?? "nothing"}, expected ${HEAD}`); srv.kill(); process.exit(2); }
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 1300, height: 1200 }, deviceScaleFactor: 2 });
const p = await ctx.newPage(); p.setDefaultTimeout(240000);
const errs = [];
p.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 300)));
p.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 300)); });
const fail = async (why) => {
  const text = await p.locator('[data-testid="proposed-design"]').innerText().catch(() => "(no panel in the DOM)");
  const derr = await p.locator('[data-testid="design-error"]').innerText().catch(() => "(no design-error)");
  const body = await p.evaluate(() => document.body.innerText.slice(0, 400)).catch(() => "");
  console.error(`FAIL ${why} at ${HEAD}\npanel text:\n${text.slice(0, 600)}\ndesign-error: ${derr.slice(0, 400)}\nbody: ${body}\nerrors:\n${errs.slice(0, 6).join("\n")}`);
  await p.screenshot({ path: `/downloads/fail-${tag}-${HEAD}.png` }).catch(() => {});
  await b.close(); srv.kill(); process.exit(3);
};
await p.goto("http://localhost:5059/", { waitUntil: "load" });
// The waits here are for the flow's own step transitions, not for the render: the render is waited for by its signal below.
await p.waitForTimeout(700);
await p.fill("#pname", "check " + tag);
await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
await p.getByRole("button", { name: "Next" }).first().click();
await p.waitForTimeout(700);
if (clinical) await p.locator('[data-testid="load-sample"]').click();
else await p.setInputFiles('[data-testid="photo-input"]', frameArg);
const drawn = await p.waitForSelector('[data-testid="proposed-design"][data-drawn="1"]', { timeout: 210000 }).catch(() => null);
if (!drawn) await fail("panel never signalled drawn");
await p.locator('[data-testid="dsd-tab-design"]').click().catch(() => {});
const out = await p.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const t = q('[data-testid="traced-table"]');
  if (t && t.parentElement) t.parentElement.setAttribute("open", "");
  return { refused: q('[data-testid="design-refused"]')?.textContent ?? null, cervical: q('[data-testid="cervical-not-visible"]')?.textContent ?? null, table: t?.innerText ?? null, edge: q('[data-testid="design-edge-support"]')?.textContent ?? null };
});
console.log(`OK panel drawn at ${HEAD}`);
console.log(JSON.stringify(out, null, 1).slice(0, 2500));
await p.locator('[data-testid="proposed-design"]').screenshot({ path: `/downloads/panel-${tag}-${HEAD}.png` }).catch(() => {});
await b.close(); srv.kill();

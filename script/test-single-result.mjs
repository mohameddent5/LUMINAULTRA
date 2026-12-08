/**
 * One verdict on every surface a dentist can read, on a frame whose photo checks failed.
 *
 * Why this is a browser test and not a unit test: the claim is about what the app draws and prints, and the fail-closed guard
 * is a `return null` inside a React component, which no pure function can observe. So this drives the real app and asserts on
 * the surfaces themselves: the design step, the per-tooth table on the Tracing step, and the printed report.
 *
 * WHAT THIS TEST CANNOT TELL YOU, and nobody should read a green run as more than this: the only frame in the repository that
 * reaches the design step with a verdict is the clinical sample, and its capture checks fail. So this asserts the refusing
 * side - that a failed frame draws no crown and prints no height on any surface, and that all three name the same failure. It
 * says nothing about a frame that passes, because the repository has no frame that both passes the capture checks and draws a
 * design (clinical-sample is withheld, img0 yields "No tooth outline could be read", img1 fails the sharpness and size checks,
 * and script/fixtures/panel-clinical-sample.json carries no width verdict). A drawing-path regression on a passing frame would
 * not be caught here.
 *
 * Run with: npm run test:singleresult   (starts its own dev server, needs no browser download: uses /usr/bin/google-chrome)
 */
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// detached so the whole process group can be stopped: killing the npm wrapper alone leaves the tsx server holding :5000,
// which would make the next run attach to a server from a previous run and pass for the wrong reason.
const server = spawn("npm", ["run", "dev"], { cwd: process.cwd(), stdio: "ignore", detached: true });
const stop = () => { try { process.kill(-server.pid, "SIGTERM"); } catch { try { server.kill("SIGTERM"); } catch { /* already gone */ } } };
const wait200 = async () => { for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1000)); try { const res = await fetch("http://localhost:5000/"); if (res.ok) return true; } catch { /* not up */ } } return false; };

let browser;
try {
  if (!(await wait200())) throw new Error("dev server did not come up on :5000");
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--disable-gpu"] });
  const p = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  await p.goto("http://localhost:5000/", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1200);
  await p.locator("text=/Create an account/i").first().click(); await p.waitForTimeout(500);
  const inp = p.locator("input"); const uname = "sr" + String(Date.now()).slice(-8);
  await inp.nth(0).fill(uname); await inp.nth(1).fill("renderpass123");
  await p.locator("button", { hasText: "Create account" }).first().click(); await p.waitForTimeout(2000);
  await p.locator("input").first().fill("Render Case");
  await p.locator("input[type=checkbox]").first().check({ force: true });
  await p.locator("button", { hasText: /^Next$/ }).first().click(); await p.waitForTimeout(900);
  // the photo step has to be on screen before its button is clicked; a bare click here used to miss and the run then asserted
  // about a design step with no photograph on it, which passes the "nothing is drawn" checks for the wrong reason
  const sampleBtn = p.locator("button", { hasText: /Load the sample photograph/i }).first();
  await sampleBtn.waitFor({ state: "visible", timeout: 20000 });
  await sampleBtn.click();
  await p.waitForTimeout(1500);
  ok("the sample photograph started loading", /Reading|tooth|Design/.test(await p.innerText("body")));
  for (let k = 0; k < 30; k++) { await p.waitForTimeout(3000); const t = (await p.innerText("body")).replace(/\s+/g, " "); if (!/Reading each tooth|Looking again at a closer crop/.test(t)) break; }
  await p.waitForTimeout(2000);
  // reach the design step explicitly; the assertions below are about that step and the report, not about the photo step
  for (const label of ["Design", "Next"]) {
    const el = p.locator(`button:has-text("${label}"), [role=tab]:has-text("${label}")`).first();
    if (await el.count()) { try { await el.click(); await p.waitForTimeout(2000); } catch { /* not a control on this step */ } }
    if (/Step 3 of 4/.test(await p.innerText("body"))) break;
  }
  const onDesign = /Step 3 of 4/.test(await p.innerText("body"));
  ok("the design step was reached", onDesign, (await p.innerText("body")).replace(/\s+/g, " ").slice(0, 160));

  const REFUSAL = /The photo checks did not pass/;
  const designText = (await p.innerText("body")).replace(/\s+/g, " ");

  // 1. the design step: one sentence, no drawing, no export
  const refusalCount = (designText.match(new RegExp(REFUSAL.source, "g")) || []).length;
  ok("the design step says the photo checks did not pass", REFUSAL.test(designText));
  ok("the sentence appears once, not once per surface", refusalCount === 1, `${refusalCount} occurrences`);
  ok("no panel is drawn", (await p.locator('[data-drawn="1"]').count()) === 0);
  ok("no design canvas is on the page", (await p.locator('[data-testid=proposed-design] canvas').count()) === 0);
  ok("no crown is named", !/Design outline/.test(designText));
  ok("the outline export is not offered", (await p.locator('[data-testid=export-svg]').count()) === 0);
  ok("no image export is offered", (await p.locator('[data-testid=export-png]').count()) === 0);

  // 2. the table on the Tracing step: absent, so it cannot print a height
  ok("no per-tooth table is shown on a failed frame", (await p.locator('[data-testid=traced-table]').count()) === 0);

  // 3. the report: the same verdict, and no height anywhere in it
  const reportBtn = p.locator('button:has-text("Report"), [role=tab]:has-text("Report")').first();
  let reportText = "";
  if (await reportBtn.count()) { await reportBtn.click(); await p.waitForTimeout(2500); reportText = (await p.innerText("body")).replace(/\s+/g, " "); }
  ok("the report step is reachable", !!reportText);
  ok("the report carries the same verdict as the design step", REFUSAL.test(reportText), reportText ? reportText.slice(0, 120) : "no report text");
  ok("the report prints no crown height", !/Crown height/i.test(reportText));
  ok("the report prints no per-tooth height row", !/\bHeight\b[^.]{0,40}\d\s*(mm|px)/i.test(reportText));

  // 4. the same frame, loaded a second time in the same run. One sentence on the first load is not the same claim as the same
  // sentence on a reload: a verdict that depends on which build of the design ran first would read the same once and differently
  // the second time. So the second load has to produce the same words, not just any refusal.
  const sentence = (t) => (t.match(/The photo checks did not pass[^.]*\./) || [""])[0];
  const first = sentence(designText);
  // A reload lands on step 1 with the case gone: this app keeps the case in memory, so a reload is not a second load of the same
  // frame unless the flow is walked again. It is walked again here, the same way as the first pass, so the assertion is about the
  // app producing the same words twice and not about the browser restoring state.
  await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(2500);
  if (/Sign in/i.test(await p.innerText("body")) && (await p.locator("input").count()) > 1) {
    const back = p.locator("input"); await back.nth(0).fill(uname); await back.nth(1).fill("renderpass123");
    await p.locator("button", { hasText: /Sign in/i }).first().click(); await p.waitForTimeout(2500);
  }
  if (await p.locator("input[type=checkbox]").count()) {
    await p.locator("input").first().fill("Render Case");
    await p.locator("input[type=checkbox]").first().check({ force: true });
    await p.locator("button", { hasText: /^Next$/ }).first().click(); await p.waitForTimeout(900);
  }
  const sample2 = p.locator("button", { hasText: /Load the sample photograph/i }).first();
  await sample2.waitFor({ state: "visible", timeout: 20000 }); await sample2.click();
  for (let k = 0; k < 30; k++) { await p.waitForTimeout(3000); const t = (await p.innerText("body")).replace(/\s+/g, " "); if (!/Reading each tooth|Looking again at a closer crop/.test(t)) break; }
  await p.waitForTimeout(2000);
  for (const label of ["Design", "Next"]) {
    const el = p.locator(`button:has-text("${label}"), [role=tab]:has-text("${label}")`).first();
    if (await el.count()) { try { await el.click(); await p.waitForTimeout(2000); } catch { /* not a control on this step */ } }
    if (/Step 3 of 4/.test(await p.innerText("body"))) break;
  }
  const secondText = (await p.innerText("body")).replace(/\s+/g, " ");
  const second = sentence(secondText);
  ok("the second load reaches the design step again", /Step 3 of 4/.test(secondText), secondText.slice(0, 160));
  ok("the second load says the same sentence", !!second && second === first, `first: ${first || "(none)"} :: second: ${second || "(none)"}`);
  ok("the second load says it once, not once per surface", (secondText.match(new RegExp(REFUSAL.source, "g")) || []).length === 1);
  ok("the second load draws nothing either", (await p.locator('[data-drawn="1"]').count()) === 0);
  ok("the second load offers no export either", (await p.locator('[data-testid=export-svg]').count()) === 0);
} catch (e) {
  fail++;
  console.log("  FAIL the run threw :: " + (e && e.message ? e.message : String(e)));
} finally {
  if (browser) await browser.close().catch(() => {});
  stop();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

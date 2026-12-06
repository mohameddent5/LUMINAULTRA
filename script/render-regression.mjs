#!/usr/bin/env node
/* Before/after images for the design page (audit M12.4).
 *
 * Renders the design page on the plates that live in the repo, so the pictures are reproducible in CI with no private
 * data. Two modes:
 *   node script/render-regression.mjs            write docs/regress/<plate>.png (the reference set)
 *   node script/render-regression.mjs --compare  render again and compare with the reference set, fail above TOL
 * The diff is a mean absolute difference over RGB in the browser's own canvas, so nothing here needs an image library.
 * A missing browser is reported as "skipped", never as a pass, so CI on a runner with no Chrome cannot look green.
 * The fresh images are written without a leading dot on purpose: actions/upload-artifact@v4 skips hidden files by default,
 * so a dotfile artifact step uploads nothing and the job looks like it kept the images when it did not.
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const PLATES = ["img0.png", "img1.png", "img2.png", "img3.png"];
const OUT = "docs/regress";
const TOL = 2.0; // mean absolute RGB difference out of 255 that still counts as the same picture
const compare = process.argv.includes("--compare");
const onPath = (name) => (process.env.PATH || "").split(":").filter(Boolean).map((d) => d + "/" + name).find((p) => existsSync(p)) || null;
const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/opt/google/chrome/chrome", onPath("google-chrome"), onPath("google-chrome-stable"), onPath("chromium"), onPath("chromium-browser")].find((p) => p && existsSync(p));
if (!chrome) { console.log("render-regression: no Chrome found (set CHROME=...); skipped, NOT passed"); process.exit(process.env.CI ? 1 : 0); }

if (!existsSync("dist/design.html")) {
  try { execFileSync("node", ["script/build-design-single.mjs", "dist/design.html"], { stdio: "inherit" }); }
  catch (e) { console.log("render-regression: the single-file design build failed, so there is nothing to render (its output is above)"); process.exit(1); }
  if (!existsSync("dist/design.html")) { console.log("render-regression: the build reported success but dist/design.html is not there"); process.exit(1); }
}
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 900, height: 1400 } });
let bad = 0, made = 0;

async function diff(a, bb) {
  const q = await b.newPage();
  await q.setContent("<body></body>");
  const v = await q.evaluate(async ([da, db]) => {
    const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const [ia, ib] = await Promise.all([load(da), load(db)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { size: false };
    const c = document.createElement("canvas"); c.width = ia.width; c.height = ia.height;
    const g = c.getContext("2d");
    g.drawImage(ia, 0, 0); const A = g.getImageData(0, 0, c.width, c.height).data;
    g.clearRect(0, 0, c.width, c.height); g.drawImage(ib, 0, 0); const B = g.getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 0; i < A.length; i += 4) s += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
    return { size: true, mae: s / ((A.length / 4) * 3), w: c.width, h: c.height };
  }, ["data:image/png;base64," + readFileSync(a).toString("base64"), "data:image/png;base64," + readFileSync(bb).toString("base64")]);
  await q.close();
  return v;
}

for (const plate of PLATES) {
  await p.goto("file://" + process.cwd() + "/dist/design.html", { waitUntil: "load" });
  await p.locator("input[type=file]").first().setInputFiles(process.cwd() + "/" + plate);
  // wait for the page's own fonts before the shot, so a slower runner cannot photograph a half-drawn page; the page has no
  // network dependency (the build inlines its CSS and scripts), so this is the only readiness signal it needs
  await p.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true)).catch(() => {});
  await p.waitForTimeout(9000);
  const shot = `${OUT}/${plate}`;
  const fresh = `${OUT}/fresh-${plate}`;
  await p.screenshot({ path: compare ? fresh : shot, fullPage: true });
  if (!compare) { made++; console.log("wrote", shot); continue; }
  if (!existsSync(shot)) { bad++; console.log("NO REFERENCE for", plate); continue; }
  const d = await diff(shot, fresh);
  if (!d.size) { bad++; console.log("SIZE CHANGED", plate); continue; }
  const verdict = d.mae <= TOL ? "same" : "CHANGED";
  if (d.mae > TOL) bad++;
  console.log(`${plate}: ${d.w}x${d.h} mean absolute difference ${d.mae.toFixed(2)} of 255 -> ${verdict}`);
}
await b.close();
if (!compare) { console.log(`render-regression: ${made} reference image(s) written to ${OUT}`); process.exit(0); }
console.log(bad ? `render-regression: ${bad} image(s) differ from the reference set or are missing` : "render-regression: all images match the reference set");
process.exit(bad ? 1 : 0);

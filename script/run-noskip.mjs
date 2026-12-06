/** Runs script/exp-noskip.ts in a browser against frames given on the command line. Not the page, not shipped. */
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2); // file[:out.png] ...
const browser = await chromium.launch({ executablePath: "/opt/google/chrome/chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
await page.goto("file:///tmp/noskip.html", { waitUntil: "load" });
for (const a of args) {
  const [file, out] = a.split(":");
  const b64 = readFileSync(file).toString("base64");
  const r = await page.evaluate(
    ([d, p]) => window.runNoSkip(d, p),
    [`data:image/jpeg;base64,${b64}`, Boolean(out)],
  );
  if (out && r.png) writeFileSync(out, Buffer.from(r.png.split(",")[1], "base64"));
  delete r.png;
  console.log(file, JSON.stringify(r));
}
await browser.close();

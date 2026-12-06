import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ executablePath: "/opt/google/chrome/chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
await page.goto("file:///tmp/columns.html", { waitUntil: "load" });
for (const file of process.argv.slice(2)) {
  const b64 = readFileSync(file).toString("base64");
  const r = await page.evaluate((d) => window.runColumns(d), `data:image/jpeg;base64,${b64}`);
  console.log(JSON.stringify({ file, ...r }));
}
await browser.close();

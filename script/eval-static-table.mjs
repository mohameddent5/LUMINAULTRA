// The studio, driven end to end without the clinic sign-in, through the app's OWN static test build.
//
// Route: `VITE_STATIC=1 npx vite build --outDir dist-static` (output client/dist-static). With VITE_STATIC set, AuthGate
// returns "in" immediately (client/src/components/AuthGate.tsx:45) because that is the build mode for a static demo with no
// server. This is not an auth bypass: it is a flag the app already has, and the page driven here is the app's own studio.
//
// What it does: Patient step -> Photo step -> upload -> wait for the design -> Tracing tab -> expand "Per-tooth widths and
// heights" -> screenshot the table and dump the text. The table is where the per-tooth widths and any withheld cell print,
// so this is the surface that answers "does a refused tooth still print a number".
//
// usage: node script/eval-static-table.mjs [photo] [outDir]
// The app's own PDF button ("Print or save the report") opens the browser print dialog, which headless Chrome cannot
// complete. Use page.pdf() or emulateMedia("print") for a rendering of the print stylesheet, and say which one was used.
import { chromium } from "playwright-core";
import { spawn } from "child_process";
import fs from "fs";
const photo = process.argv[2] || "/downloads/image-b073d815.jpg";
const out = process.argv[3] || "/tmp";
const srv = spawn("python3", ["-m", "http.server", "5059", "--directory", "client/dist-static"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1800));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1500, height: 1200 } });
await p.goto("http://localhost:5059/", { waitUntil: "load" });
await new Promise((r) => setTimeout(r, 4500));
await p.fill("#pname", "Test case");
await p.locator('input[type="checkbox"]').first().check({ force: true }).catch(() => {});
await p.getByRole("button", { name: "Next" }).first().click();
await new Promise((r) => setTimeout(r, 2500));
await p.setInputFiles('[data-testid="photo-input"]', photo);
await p.waitForSelector('[data-testid="proposed-design"]', { timeout: 300000 });
console.log("design ready");
await p.locator('[data-testid="dsd-tab-trace"]').click().catch(() => {});
await new Promise((r) => setTimeout(r, 2000));
const disc = p.getByText("Per-tooth widths and heights").first();
if (await disc.count()) { await disc.click().catch(() => {}); await new Promise((r) => setTimeout(r, 1200)); }
await p.screenshot({ path: out + "/widths-table.png", fullPage: true });
const t = await p.evaluate(() => document.body.innerText);
fs.writeFileSync(out + "/widths.txt", t);
const editor = await p.evaluate(() => ({
  buttons: Array.from(document.querySelectorAll("button")).map((b) => ({ t: (b.textContent || "").trim().slice(0, 32), disabled: b.disabled })).filter((b) => /undo|redo|reset|automatic|add tooth|insert/i.test(b.t)),
  grade: (document.querySelector('[role="status"]')?.innerText || "").split("\n").slice(0, 6),
  capLine: document.querySelector('[data-testid="grade-cap"]')?.textContent || null,
}));
console.log("editor buttons:", JSON.stringify(editor.buttons));
console.log("grade:", JSON.stringify(editor.grade));
console.log("cap line:", JSON.stringify(editor.capLine));
console.log("---- table area ----");
console.log(t.split("\n").filter((l) => /FDI|width|Width|central|reference|Reference|not |unverified|ideal/i.test(l)).slice(0, 40).join("\n"));
console.log("DONE");
await b.close(); srv.kill();

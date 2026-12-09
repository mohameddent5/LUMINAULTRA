/**
 * Mounts the real DsdFlow headless and screenshots the report's provenance block where a dentist reads it.
 *
 * Why: the report is the artifact a dentist would show a colleague, so the lines it prints have to be seen on a page, in the
 * page's own font and colour, and not only asserted as a function's output.
 *
 *   ?stage=1  no record: the report must say it cannot tell, not assume the app drew every outline
 *   ?stage=2  a record for this photo: one line per outline, the tooth named, a refused one saying it is not a finding, an
 *             accepted suggestion saying it is not a measurement
 *
 * The record in stage 2 is CONSTRUCTED for the sample fixture, because the sample's own design is not traced here: it goes in
 * through the same channel the editor writes, so what is being shown is the report's rendering of a record, not a record the
 * editor produced. Where the editor's own records come from is covered by script/mount-unplaced-note.mjs.
 *
 * Usage: node script/mount-report-provenance.mjs [--out-prefix /downloads/report-provenance]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.cwd();
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const prefix = arg("--out-prefix", "/downloads/report-provenance");

const photo = readFileSync(resolve(root, "client/public/samples/clinical-sample.png")).toString("base64");
const fixture = JSON.parse(readFileSync(resolve(root, "script/fixtures/panel-clinical-sample.json"), "utf8"));
const contours = fixture.teeth.map((t) => t.points.map(([x, y]) => ({ x, y })));
const teeth = contours.map((c) => {
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, bx: x0, by: y0, bw: x1 - x0, bh: y1 - y0, incisalDown: true };
});
const fdis = fixture.teeth.map((t) => t.fdi);

const entry = resolve("/tmp", "mount-report-provenance.tsx");
writeFileSync(entry, `
import { createRoot } from "react-dom/client";
import { DsdFlow } from ${JSON.stringify(resolve(root, "client/src/components/DsdFlow"))};
import { buildRecord, setProvenance } from ${JSON.stringify(resolve(root, "client/src/lib/contourProvenance"))};
const INPUT = { teeth: ${JSON.stringify(teeth)}, region: { x0: 0, y0: 0 }, face: null };
const PHOTO = "data:image/png;base64,${photo}";
const FDIS: number[] = ${JSON.stringify(fdis)};
const stage = Number(new URLSearchParams(location.search).get("stage") ?? "1");
const probe = (k, v) => { document.body.dataset[k] = typeof v === "string" ? v : JSON.stringify(v); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const img = new Image();
img.onload = async () => {
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    if (stage >= 2) {
      // One line per outline, the way the editor writes them: the app's own, his correction of one, his edit of a suggestion,
      // one the width check refused, one he placed with no tooth name, and one he accepted as it stood.
      setProvenance(buildRecord("mount", [
        { fdi: FDIS[0], origin: "finder", fromProposal: null, acceptedUntouched: FDIS[0], band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null },
        { fdi: FDIS[1], origin: "hand", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null },
        { fdi: FDIS[2], origin: "proposal-moved", fromProposal: FDIS[2], acceptedUntouched: null, band: "lip-coloured enamel, so the band reads as lip", derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null },
        { fdi: FDIS[3], origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: true },
        { fdi: FDIS[0], origin: "hand", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: "split", splitFromFdi: FDIS[0], outlineRefused: false, erosionPx: null, maskFragments: null },
        { fdi: null, origin: "added", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null },
      ], [null]));
    }
    createRoot(document.getElementById("root")!).render(<DsdFlow src={c} input={INPUT as any} flags={[]} caseKey="mount" muted="text-slate-400" card="bg-slate-900" guided={false} />);
    await wait(500);
    (document.querySelector('[data-testid="dsd-tab-report"]') as HTMLButtonElement | null)?.click();
    await wait(600);
    const lines = Array.from(document.querySelectorAll('[data-testid^="provenance-line-"]')).map((n) => n.textContent);
    probe("lines", { count: lines.length, lines, block: !!document.querySelector('[data-testid="report-provenance"]') });
    probe("done", "1");
  } catch (e) { probe("err", String(e)); }
};
img.src = PHOTO;
`);

const ESBUILD = ["/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js", "/usr/lib/node_modules/esbuild/lib/main.js"].find((p) => existsSync(p));
const { build } = await import("file://" + ESBUILD);
await build({ entryPoints: [entry], bundle: true, platform: "browser", format: "iife", outfile: "/tmp/mount-report-provenance.js",
  loader: { ".ts": "ts", ".tsx": "tsx" }, jsx: "automatic",
  define: { "import.meta.env": JSON.stringify({ BASE_URL: "/", MODE: "test" }), "process.env.NODE_ENV": '"production"' },
  nodePaths: [resolve(root, "node_modules")], logLevel: "error" });
const css = existsSync("/tmp/viteout/assets") ? readdirSync("/tmp/viteout/assets").filter((f) => f.endsWith(".css"))[0] : null;
writeFileSync("/tmp/mount-report-provenance.html", `<!doctype html><html><head>${css ? `<link rel="stylesheet" href="file:///tmp/viteout/assets/${css}">` : ""}</head><body class="lu-dark" style="margin:0;background:#0f172a"><div id="root"></div><script src="mount-report-provenance.js"></script></body></html>`);

const chrome = ["google-chrome", "chromium", "chromium-browser"].find((b) => { try { execFileSync("which", [b], { stdio: "ignore" }); return true; } catch { return false; } });
const run = (stage, shot) => {
  const url = `file:///tmp/mount-report-provenance.html?stage=${stage}`;
  if (shot) execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--window-size=1100,1600", `--screenshot=${shot}`, url], { stdio: "ignore" });
  const dom = execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--window-size=1100,1600", "--dump-dom", url], { encoding: "utf8" });
  const pick = (k) => { const m = dom.match(new RegExp('data-' + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) + '="([^"]*)"')); return m ? m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null; };
  const g = (k) => (pick(k) ? JSON.parse(pick(k)) : null);
  return { lines: g("lines"), err: pick("err"), done: pick("done") };
};
const noRecord = run(1, `${prefix}-no-record.png`);
const withRecord = run(2, `${prefix}-record.png`);
console.log(JSON.stringify({ shots: { noRecord: `${prefix}-no-record.png`, record: `${prefix}-record.png` }, noRecord, withRecord }, null, 1));

let bad = 0;
const check = (name, ok, got) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${JSON.stringify(got)})`}`); if (!ok) bad++; };
console.log("\nthe report's provenance block on a page");
check("the block is on the report", noRecord.lines?.block === true, noRecord.lines);
check("with no record it says it cannot tell, in one line", noRecord.lines?.count === 1 && noRecord.lines?.lines?.[0] === "Not recorded for this photo, so this report cannot say.", noRecord.lines);
check("with a record it prints one line per outline", withRecord.lines?.count === 7, withRecord.lines?.count);
check("a suggestion the app could not place says it was not used", (withRecord.lines?.lines ?? []).some((l) => l === "A suggested outline could not be placed on a tooth, so it was not used."), withRecord.lines?.lines);
check("the refused outline says refused and not a finding", (withRecord.lines?.lines ?? []).some((l) => /refused by the width check, so not a finding/.test(l)), withRecord.lines?.lines);
check("the accepted suggestion says it is not a measurement", (withRecord.lines?.lines ?? []).some((l) => /accepted as it stood, so not a measurement/.test(l)), withRecord.lines?.lines);
check("a split half names the tooth it came from", (withRecord.lines?.lines ?? []).some((l) => /split from /.test(l)), withRecord.lines?.lines);
check("a line with no tooth name says so", (withRecord.lines?.lines ?? []).some((l) => l.startsWith("No tooth name:")), withRecord.lines?.lines);
check("every line is a single sentence", (withRecord.lines?.lines ?? []).every((l) => (l.match(/\./g) ?? []).length === 1), withRecord.lines?.lines);
console.log(bad === 0 ? "\nreport provenance: all checks passed" : `\nreport provenance: ${bad} FAILED`);
process.exit(bad === 0 ? 0 : 1);

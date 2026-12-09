/**
 * Mounts the real ContourEditor React component headless and screenshots it.
 *
 * Why: script/render-panel.mjs draws panelRender.ts, a plain canvas function, so it can prove what the canvas draws but not
 * that the editor the dentist uses draws it. This bundles the component with esbuild, renders it into react-dom in headless
 * chrome, and reads back the canvas' own data-state, so the screenshot is of the component and the counts are the
 * component's own.
 *
 * Usage: node script/mount-contour-editor.mjs [--out /downloads/editor.png] [--proposals]
 * Prints one line of JSON: what was parsed, what each proposal was named, and the overlaps between them.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.cwd();
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg("--out", "/downloads/editor-mount.png");
const withProposals = process.argv.includes("--proposals");

const photo = readFileSync(resolve(root, "client/public/samples/clinical-sample.png")).toString("base64");
const fixture = JSON.parse(readFileSync(resolve(root, "script/fixtures/panel-clinical-sample.json"), "utf8"));
const contours = fixture.teeth.map((t) => t.points.map(([x, y]) => ({ x, y })));
// Three outlines nudged off the finder's own, standing in for an import: same shape, different place, so a proposal is
// visibly not the app's outline.
const outlines = contours.slice(1, 4).map((t) => {
  const xs = t.map((p) => p.x), ys = t.map((p) => p.y);
  return { points: t.map((p) => [p.x + 7, p.y - 5]), box: { x0: Math.min(...xs) + 7, y0: Math.min(...ys) - 5, x1: Math.max(...xs) + 7, y1: Math.max(...ys) - 5 }, source: "finder" };
});

const entry = resolve("/tmp", "mount-contour-editor.tsx");
writeFileSync(entry, `
import { createRoot } from "react-dom/client";
import { ContourEditor } from ${JSON.stringify(resolve(root, "client/src/components/ContourEditor"))};
import { parseProposals, nameProposals, overlapPairs } from ${JSON.stringify(resolve(root, "client/src/lib/proposalImport"))};
const CONTOURS: { x: number; y: number }[][] = ${JSON.stringify(contours)};
const OUTLINES = ${JSON.stringify(outlines)};
const PHOTO = "data:image/png;base64,${photo}";
const img = new Image();
img.onload = () => {
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    const parsed = parseProposals(JSON.stringify({ outlines: OUTLINES }), { width: c.width, height: c.height });
    const named = nameProposals(parsed.proposals, ${withProposals ? "c.width / 2" : "null"});
    document.body.dataset.probe = JSON.stringify({ parsed: parsed.proposals.length, rejected: parsed.rejected, names: named.map((q) => q.name), overlaps: overlapPairs(named) });
    createRoot(document.getElementById("root")!).render(<ContourEditor src={c} contours={CONTOURS} proposals={${withProposals ? "named.map((q) => ({ pts: q.pts, name: q.name }))" : "undefined"}} caseKey="mount" muted="" card="" />);
  } catch (e) { document.body.dataset.err = String(e); }
};
img.src = PHOTO;
`);

const ESBUILD = ["/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js", "/usr/lib/node_modules/esbuild/lib/main.js"].find((p) => existsSync(p));
const { build } = await import("file://" + ESBUILD);
await build({ entryPoints: [entry], bundle: true, platform: "browser", format: "iife", outfile: "/tmp/mount-contour-editor.js",
  loader: { ".ts": "ts", ".tsx": "tsx" }, jsx: "automatic",
  define: { "import.meta.env": JSON.stringify({ BASE_URL: "/", MODE: "test" }), "process.env.NODE_ENV": '"production"' },
  nodePaths: [resolve(root, "node_modules")], logLevel: "error" });
writeFileSync("/tmp/mount-contour-editor.html", `<!doctype html><html><body style="margin:0;background:#111"><div id="root"></div><script src="mount-contour-editor.js"></script></body></html>`);

const chrome = ["google-chrome", "chromium", "chromium-browser"].find((b) => { try { execFileSync("which", [b], { stdio: "ignore" }); return true; } catch { return false; } });
execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=8000", "--window-size=1200,900",
  `--screenshot=${out}`, "file:///tmp/mount-contour-editor.html"], { stdio: "ignore" });
const dom = execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=8000", "--dump-dom", "file:///tmp/mount-contour-editor.html"], { encoding: "utf8" });
const pick = (k) => { const m = dom.match(new RegExp(k + '="([^"]*)"')); return m ? m[1].replace(/&quot;/g, '"') : null; };
console.log(JSON.stringify({ out, err: pick("data-err"), probe: JSON.parse(pick("data-probe") ?? "null"), state: JSON.parse(pick("data-state") ?? "null") }));

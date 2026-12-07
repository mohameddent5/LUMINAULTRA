// SUPERSEDED for labelling by tools/label.html, which is the tool that places and saves the outlines. This script only builds the
// printable page per frame plus an empty template; keep it for the paper route.
//
// Build the hand-labelling pack: one page per frame with the RAW photograph and nothing else, plus an empty label file that carries
// the provenance fields. No traced contour, no overlay, no number: all of those anchor the eye (docs/hand-label-protocol.md).
//
// usage: node script/label-pack.mjs --out /downloads/label-pack-YYYY-MM-DD --frame out1=/downloads/image-b073d815.jpg \
//          --frame face3b=/downloads/image-c6c06891.jpg [--pass 2]
import fs from "fs";
import path from "path";

const argv = process.argv.slice(2);
const vals = (n) => argv.reduce((acc, a, i) => (a === n && argv[i + 1] ? [...acc, argv[i + 1]] : acc), []);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const outDir = (flag("--out", "/downloads/label-pack")).replace(/\/$/, "");
const pass = Number(flag("--pass", "1"));
const frames = vals("--frame").map((s) => {
  const [name, p] = s.split("=");
  return { name, photo: p };
});
if (!frames.length) { console.error("need at least one --frame name=/path/to/photo.jpg"); process.exit(3); }
for (const f of frames) if (!fs.existsSync(f.photo)) { console.error(`missing photo: ${f.photo}`); process.exit(4); }

fs.mkdirSync(outDir, { recursive: true });
const manifest = { protocol: "docs/hand-label-protocol.md", pass, builtAt: new Date().toISOString(), frames: [] };
for (const f of frames) {
  const ext = path.extname(f.photo);
  const photoOut = path.join(outDir, `${f.name}-raw${ext}`);
  fs.copyFileSync(f.photo, photoOut);
  const page = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${f.name} - label pass ${pass}</title>
<style>body{margin:0;background:#111;color:#ddd;font:14px system-ui}img{display:block;max-width:100%;height:auto}header{padding:8px 12px}code{color:#9fe}</style></head>
<body><header>${f.name} - pass ${pass}. Raw photo only: no traced contour, no overlay, no number. Record the FDI number with each
outline, and mark a tooth <code>unclear</code> rather than guessing. Freeze the labels before any comparison.</header>
<img src="${path.basename(photoOut)}" alt="${f.name}"></body></html>`;
  fs.writeFileSync(path.join(outDir, `${f.name}-pass${pass}.html`), page);
  const labels = {
    frame: f.name,
    photo: path.basename(photoOut),
    pass,
    provenance: {
      whoPlaced: "",
      tool: "",
      placedAt: "",
      proposalSeenBeforeFreeze: null, // must be false for the fixture to count
      corrections: [], // dated corrections; the original outline stays
    },
    teeth: [], // { fdi: number|null, label: "tooth"|"unclear"|"absent", outline: [[x,y], ...] }
    note: "outline points are in the photograph's own pixel grid; an unclear tooth has no outline",
  };
  fs.writeFileSync(path.join(outDir, `${f.name}-labels-pass${pass}.json`), JSON.stringify(labels, null, 2));
  manifest.frames.push({ name: f.name, photo: path.basename(photoOut), page: `${f.name}-pass${pass}.html`, labels: `${f.name}-labels-pass${pass}.json` });
}
fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`${outDir}: ${frames.length} frame(s), pass ${pass}`);
for (const f of manifest.frames) console.log(`  ${f.name}: ${f.page} + ${f.labels}`);
console.log("Frames still to add: out1, face3b, face2 and f687dfecca (docs/hand-label-protocol.md item 6).");

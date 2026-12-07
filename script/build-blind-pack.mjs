// Builds the blind marking pack: one self-contained marking page per frame, a one-page sheet, and the pipeline coordinates
// the scorer will use. No photograph, and nothing derived from one, is written into the repository: the pack is generated into
// a directory outside it.
//
// usage:
//   node script/build-blind-pack.mjs --out DIR --commit HASH \
//     --frame id:photo:pipelineDoc:scorable \
//     --frame id:photo::picture-only:WxH
//
// The page takes one click per gap, left to right, and assigns the pairs in that order - the pairs come from the pipeline
// document for that frame, so no control is needed for them. It refuses to export until every gap has been clicked, because a
// skipped gap would shift every pair after it.
import fs from "fs";
import path from "path";

const argv = process.argv.slice(2);
const vals = (n) => argv.reduce((acc, a, i) => (a === n && argv[i + 1] ? [...acc, argv[i + 1]] : acc), []);
const out = vals("--out")[0];
const commit = vals("--commit")[0] || "unknown";
if (!out || !vals("--frame").length) {
  console.error("need --out DIR and at least one --frame id:photo:pipelineDoc:scorable");
  process.exit(3);
}
fs.mkdirSync(out, { recursive: true });
const LANDMARK = { id: "incisal-embrasure-apex", version: "landmark v1", date: "2026-12-07" };

function page(opts) {
  const { title, frame, pairs, scorable, b64, mime } = opts;
  return `<!doctype html>
<meta charset="utf-8">
<title>${title}</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; margin: 0; background: #111; color: #eee; }
  header { padding: 12px 16px; background: #1c1c1c; border-bottom: 1px solid #333; position: sticky; top: 0; z-index: 5; }
  h1 { font-size: 17px; margin: 0 0 6px; }
  .hint { color: #ffcc66; margin: 4px 0; }
  .bad { color: #ff6b6b; font-weight: 600; }
  .row { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin: 8px 0 0; }
  label { display: flex; gap: 6px; align-items: center; }
  button { background: #2d6cdf; color: #fff; border: 0; padding: 9px 18px; border-radius: 6px; font-size: 15px; cursor: pointer; }
  button.ghost { background: #333; }
  #wrap { overflow: auto; padding: 14px; }
  canvas { display: block; cursor: crosshair; background: #000; }
</style>
<header>
  <h1>${title}</h1>
  <div>Click the lowest point of the V between two teeth. Start at the left gap and work right. The picture is at 100%: do not zoom.</div>
  <div class="hint">The coloured outlines are part of the picture. Ignore them and mark the real edge.</div>
  <div class="row">
    <label><input type="checkbox" id="closed"> this V is closed</label>
    <label><input type="checkbox" id="blind"> I cannot see this edge</label>
    <label><input type="radio" name="pass" value="1" checked> first pass</label>
    <label><input type="radio" name="pass" value="2"> second pass</label>
    <button id="save">Download</button>
    <button class="ghost" id="undo">Undo</button>
    <span id="count">0 of ${pairs.length}</span>
    <span id="warn" class="bad"></span>
  </div>
</header>
<div id="wrap"><canvas id="cv"></canvas></div>
<script>
const FRAME = ${JSON.stringify(frame)};
const PAIRS = ${JSON.stringify(pairs)};
const SCORABLE = ${JSON.stringify(scorable)};
const LANDMARK = ${JSON.stringify(LANDMARK)};
const COMMIT = ${JSON.stringify(commit)};
const IMG = "data:${mime};base64,${b64}";
const cv = document.getElementById("cv"), g = cv.getContext("2d");
const marks = [];
const img = new Image();
img.onload = () => {
  if (img.naturalWidth !== FRAME.widthPx || img.naturalHeight !== FRAME.heightPx) {
    document.getElementById("warn").textContent = "Wrong picture: this is " + img.naturalWidth + "x" + img.naturalHeight + ", the pack expects " + FRAME.widthPx + "x" + FRAME.heightPx + ". Do not mark.";
    document.getElementById("save").disabled = true;
    return;
  }
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  cv.style.width = img.naturalWidth + "px"; cv.style.height = img.naturalHeight + "px";
  draw();
};
img.src = IMG;

function draw() {
  g.drawImage(img, 0, 0);
  const sorted = [...marks].sort((a, b) => a.x - b.x);
  g.font = "14px system-ui, sans-serif";
  sorted.forEach((m, i) => {
    const pair = PAIRS[i] || [];
    g.strokeStyle = m.visible ? "#00ff88" : "#ff6666";
    g.lineWidth = 1;
    g.beginPath(); g.arc(m.x, m.y, 6, 0, Math.PI * 2);
    g.moveTo(m.x - 11, m.y); g.lineTo(m.x + 11, m.y); g.moveTo(m.x, m.y - 11); g.lineTo(m.x, m.y + 11); g.stroke();
    g.fillStyle = "#000"; g.fillRect(m.x + 9, m.y - 19, 76, 16);
    g.fillStyle = m.visible ? "#00ff88" : "#ff6666";
    g.fillText((pair[0] || "?") + "/" + (pair[1] || "?") + (m.closed ? " shut" : ""), m.x + 11, m.y - 7);
  });
  document.getElementById("count").textContent = marks.length + " of " + PAIRS.length;
}
cv.addEventListener("click", (e) => {
  const r = cv.getBoundingClientRect();
  marks.push({
    x: Math.round(((e.clientX - r.left) / r.width) * cv.width),
    y: Math.round(((e.clientY - r.top) / r.height) * cv.height),
    closed: document.getElementById("closed").checked,
    visible: !document.getElementById("blind").checked,
  });
  draw();
});
document.getElementById("undo").onclick = () => { marks.pop(); draw(); };
document.getElementById("save").onclick = () => {
  const warn = document.getElementById("warn");
  if (marks.length !== PAIRS.length) {
    warn.textContent = "Mark all " + PAIRS.length + " gaps, including any you cannot see (tick the box for those). You have " + marks.length + ".";
    return;
  }
  warn.textContent = "";
  const pass = document.querySelector('input[name=pass]:checked').value;
  const sorted = [...marks].sort((a, b) => a.x - b.x);
  const doc = {
    schema: "lumina.contacts/1",
    landmark: LANDMARK,
    producer: { kind: "marker", name: "pass " + pass, landmarkEmitted: LANDMARK.id, landmarkVersion: LANDMARK.version },
    frame: FRAME,
    pipeline: { commit: COMMIT, config: "blind pack marking page, 1:1, outlines present (blind in time only)" },
    gates: { traceValid: null, overlayChecked: null },
    pitch: { px: null, basis: "computed by the scorer from the visible neighbouring gaps" },
    contacts: sorted.map((m, i) => ({
      i, a: Math.min(PAIRS[i][0], PAIRS[i][1]), b: Math.max(PAIRS[i][0], PAIRS[i][1]), x: m.x, y: m.y,
      gapPx: 0, bandRows: 0, heightSharePct: 0, separated: false,
      closed: m.closed, visible: m.visible, note: SCORABLE ? "" : "picture-only frame, not scorable",
    })),
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
  a.download = FRAME.id + ".p" + pass + ".marker.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
</script>
`;
}

const made = [];
for (const spec of vals("--frame")) {
  const [id, photo, pipe, mode, dims] = spec.split(":");
  if (!photo || !fs.existsSync(photo)) {
    console.error(`frame ${id}: photo not found: ${photo}`);
    process.exit(3);
  }
  const scorable = (mode || "scorable") === "scorable";
  let frame, pairs;
  if (pipe && fs.existsSync(pipe)) {
    const d = JSON.parse(fs.readFileSync(pipe, "utf8"));
    frame = { id: d.frame.id, widthPx: d.frame.widthPx, heightPx: d.frame.heightPx, sha256: d.frame.sha256 ?? null };
    pairs = d.contacts.map((c) => [c.a, c.b]);
    fs.copyFileSync(pipe, path.join(out, `${id}.pipeline.json`));
  } else {
    const m = /^(\d+)x(\d+)$/.exec(dims || "");
    if (!m) {
      console.error(`frame ${id}: picture-only frames need their size as the fifth field, WxH`);
      process.exit(3);
    }
    frame = { id: `frame-${id}`, widthPx: Number(m[1]), heightPx: Number(m[2]), sha256: null };
    pairs = [[13, 12], [12, 11], [11, 21], [21, 22], [22, 23]];
  }
  const b64 = fs.readFileSync(photo).toString("base64");
  const mime = photo.endsWith(".png") ? "image/png" : "image/jpeg";
  const title = scorable ? `${id}: mark the gaps` : `${id}: picture only, not scored`;
  fs.writeFileSync(path.join(out, `${id}-mark.html`), page({ title, frame, pairs, scorable, b64, mime }));
  made.push({ id, scorable, frame, pairs: pairs.length });
  console.log(`${id}-mark.html  ${scorable ? "scorable" : "picture-only"}  ${pairs.length} gaps  ${frame.widthPx}x${frame.heightPx}`);
}

if (fs.existsSync("docs/shot-card.md")) fs.copyFileSync("docs/shot-card.md", path.join(out, "shot-card.md"));
const sc = made.filter((m) => m.scorable);
const pic = made.filter((m) => !m.scorable);
const sheet = `# Marking the gaps - one page

Open **${sc.length ? sc[0].id : "out1"}-mark.html** (double-click it). It works offline.

## What to mark

The lowest point of the V where the edge of the tooth dips between two teeth - on the edge itself, not up where the teeth touch.

- If the V is flat or rounded at the bottom, mark the middle of the flat.
- If the teeth overlap and there is no V, mark where the two edges meet and tick **this V is closed**.
- If you cannot see the edge (lip, blur, worn flat), tick **I cannot see this edge**. Do not guess.

Marking it wrong means putting the point anywhere off the edge: up at the touching point, inside a tooth, or on the gum.

## What to do

1. Click the left-most gap, then work rightwards. One click per gap.
2. Tick the box before you click, when a gap is closed or you cannot see it.
3. Press **Download**. The file goes to your Downloads.
4. Do it again with **second pass** selected, and download that too.
5. Send me both files. That is the whole job.

${pic.length ? `**${pic[0].id}-mark.html** is there as a picture only. You can mark it if you want, but nothing is scored from it.\n` : ""}
The coloured outlines are part of the picture, not something you can switch off. Ignore them; mark the real edge.
`;
fs.writeFileSync(path.join(out, "sheet.md"), sheet);
fs.writeFileSync(path.join(out, "pack.json"), JSON.stringify({ builtAt: new Date().toISOString(), commit, frames: made }, null, 2));
console.log("sheet.md, pack.json");

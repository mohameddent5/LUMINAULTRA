// Builds the blind marking pack: one self-contained marking page per frame, the marker-facing sheet, the pipeline
// coordinates the scorer will use, and the exact Thursday steps. No image, and nothing derived from an image, is written
// into the repository: the pack is generated into a directory outside it.
//
// usage:
//   node script/build-blind-pack.mjs --out DIR --commit HASH \
//     --frame id:photo:pipelineDoc:scorable \
//     --frame id:photo::picture-only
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

const PAIRS = [
  [11, 12], [11, 21], [21, 22], [12, 13], [22, 23], [13, 14], [23, 24], [14, 15], [24, 25], [15, 16], [25, 26],
];
const LANDMARK = { id: "incisal-embrasure-apex", version: "landmark v1", date: "2026-12-07" };

function page(opts) {
  const { title, frame, scorable, b64, mime } = opts;
  return `<!doctype html>
<meta charset="utf-8">
<title>${title}</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 0; background: #111; color: #eee; }
  header { padding: 10px 14px; background: #1c1c1c; position: sticky; top: 0; z-index: 5; border-bottom: 1px solid #333; }
  h1 { font-size: 15px; margin: 0 0 6px; font-weight: 600; }
  .note { color: #ffcc66; font-size: 13px; margin: 4px 0; }
  .bad { color: #ff6b6b; font-weight: 600; }
  .row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin: 6px 0; }
  label { display: flex; gap: 4px; align-items: center; }
  select, input[type=text] { background: #222; color: #eee; border: 1px solid #444; padding: 3px 5px; border-radius: 4px; }
  button { background: #2d6cdf; color: #fff; border: 0; padding: 6px 12px; border-radius: 4px; font-size: 14px; cursor: pointer; }
  button.ghost { background: #333; }
  #wrap { overflow: auto; padding: 12px; }
  canvas { display: block; cursor: crosshair; image-rendering: pixelated; background: #000; }
  #list { font-size: 13px; }
  #list div { padding: 1px 0; border-bottom: 1px solid #262626; }
  code { color: #9cdcfe; }
</style>
<header>
  <h1>${title}</h1>
  <div class="note">Blind in time only: the app's coloured crown outlines are burned into this image. Do not trace them.
  Mark the incisal edge in the photograph itself.</div>
  <div class="note">Shown at 1:1: one screen pixel per photo pixel. Do not zoom or rescale. Scroll instead.</div>
  <div class="row">
    <label>Pair for the next mark <select id="pair"></select></label>
    <label><input type="checkbox" id="closed"> closed V</label>
    <label><input type="checkbox" id="invisible"> not visible</label>
    <label>Pass <select id="pass"><option>1</option><option>2</option><option>3</option></select></label>
    <label>Marked by <input type="text" id="who" size="14" placeholder="initials"></label>
  </div>
  <div class="row">
    <button id="save">Download marks JSON</button>
    <button class="ghost" id="undo">Undo last</button>
    <span id="count">0 marks</span>
    <span id="warn" class="bad"></span>
  </div>
  <div id="list"></div>
</header>
<div id="wrap"><canvas id="cv"></canvas></div>
<script>
const FRAME = ${JSON.stringify(frame)};
const SCORABLE = ${JSON.stringify(scorable)};
const LANDMARK = ${JSON.stringify(LANDMARK)};
const COMMIT = ${JSON.stringify(commit)};
const PAIRS = ${JSON.stringify(PAIRS)};
const IMG = "data:${mime};base64,${b64}";
const cv = document.getElementById("cv");
const g = cv.getContext("2d");
const marks = [];
const sel = document.getElementById("pair");
for (const [a, b] of PAIRS) {
  const o = document.createElement("option");
  o.value = a + "-" + b;
  o.textContent = a + " / " + b;
  sel.appendChild(o);
}
const img = new Image();
img.onload = () => {
  if (img.naturalWidth !== FRAME.widthPx || img.naturalHeight !== FRAME.heightPx) {
    document.getElementById("warn").textContent =
      "WRONG IMAGE: this is " + img.naturalWidth + "x" + img.naturalHeight + ", the pack expects " +
      FRAME.widthPx + "x" + FRAME.heightPx + ". Do not mark, do not export.";
    document.getElementById("save").disabled = true;
    return;
  }
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  cv.style.width = img.naturalWidth + "px";
  cv.style.height = img.naturalHeight + "px";
  g.drawImage(img, 0, 0);
};
img.src = IMG;

function redraw() {
  g.drawImage(img, 0, 0);
  g.font = "13px system-ui, sans-serif";
  for (const m of marks) {
    g.strokeStyle = m.visible ? "#00ff88" : "#ff6666";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(m.x, m.y, 5, 0, Math.PI * 2);
    g.moveTo(m.x - 10, m.y); g.lineTo(m.x + 10, m.y);
    g.moveTo(m.x, m.y - 10); g.lineTo(m.x, m.y + 10);
    g.stroke();
    g.fillStyle = "#000";
    g.fillRect(m.x + 8, m.y - 18, 78, 14);
    g.fillStyle = m.visible ? "#00ff88" : "#ff6666";
    g.fillText(m.a + "/" + m.b + (m.closed ? " closed" : "") + (m.visible ? "" : " hidden"), m.x + 10, m.y - 7);
  }
  document.getElementById("count").textContent = marks.length + " mark" + (marks.length === 1 ? "" : "s");
  const list = document.getElementById("list");
  list.innerHTML = "";
  marks.forEach((m, i) => {
    const d = document.createElement("div");
    d.textContent = (i + 1) + ". " + m.a + "/" + m.b + " at (" + m.x + ", " + m.y + ")" +
      (m.closed ? " closed" : "") + (m.visible ? "" : " not visible");
    list.appendChild(d);
  });
}

cv.addEventListener("click", (e) => {
  const r = cv.getBoundingClientRect();
  const x = Math.round(((e.clientX - r.left) / r.width) * cv.width);
  const y = Math.round(((e.clientY - r.top) / r.height) * cv.height);
  const [a, b] = sel.value.split("-").map(Number);
  marks.push({ a, b, x, y, closed: document.getElementById("closed").checked, visible: !document.getElementById("invisible").checked });
  redraw();
});
document.getElementById("undo").onclick = () => { marks.pop(); redraw(); };
document.getElementById("save").onclick = () => {
  if (!marks.length) { document.getElementById("warn").textContent = "no marks yet"; return; }
  const who = (document.getElementById("who").value || "marker").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
  const pass = document.getElementById("pass").value;
  const doc = {
    schema: "lumina.contacts/1",
    landmark: LANDMARK,
    producer: { kind: "marker", name: who + ", pass " + pass, landmarkEmitted: LANDMARK.id, landmarkVersion: LANDMARK.version },
    frame: FRAME,
    pipeline: { commit: COMMIT, config: "blind pack marking page, 1:1 native pixels, outlines present (blind in time only)" },
    gates: { traceValid: null, overlayChecked: null },
    pitch: { px: null, basis: "computed by the scorer from the visible neighbouring gaps" },
    contacts: marks.map((m, i) => ({
      i, a: Math.min(m.a, m.b), b: Math.max(m.a, m.b), x: m.x, y: m.y,
      gapPx: 0, bandRows: 0, heightSharePct: 0, separated: false,
      closed: m.closed, visible: m.visible, note: SCORABLE ? "" : "picture-only frame, not scorable",
    })),
  };
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = FRAME.id + ".p" + pass + "." + who + ".marker.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
redraw();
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
  let frame;
  if (pipe && fs.existsSync(pipe)) {
    const d = JSON.parse(fs.readFileSync(pipe, "utf8"));
    frame = { id: d.frame.id, widthPx: d.frame.widthPx, heightPx: d.frame.heightPx, sha256: d.frame.sha256 ?? null };
    fs.copyFileSync(pipe, path.join(out, `${id}.pipeline.json`));
  } else {
    // No pipeline document: the frame is picture-only, so the id is a label and there is no hash to inherit. The pixel size
    // is passed in and checked on screen all the same, so a wrong file cannot be marked by accident.
    const m = /^(\d+)x(\d+)$/.exec(dims || "");
    if (!m) {
      console.error(`frame ${id}: picture-only frames need their size as the fifth field, WxH`);
      process.exit(3);
    }
    frame = { id: `frame-${id}`, widthPx: Number(m[1]), heightPx: Number(m[2]), sha256: null };
  }
  const b64 = fs.readFileSync(photo).toString("base64");
  const mime = photo.endsWith(".png") ? "image/png" : "image/jpeg";
  const title = scorable
    ? `${id} - blind marking, landmark v1 (7 Dec 2026)`
    : `${id} - PICTURE ONLY, NOT SCORABLE - landmark v1 (7 Dec 2026)`;
  const html = page({ title, frame, scorable, b64, mime });
  const file = path.join(out, `${id}-mark.html`);
  fs.writeFileSync(file, html);
  made.push({ id, file, scorable, frame, bytes: html.length });
  console.log(`${file}  ${Math.round(html.length / 1024)} kB  ${scorable ? "scorable" : "picture-only"}`);
}
const scorable = made.filter((m) => m.scorable);
const picture = made.filter((m) => !m.scorable);
const sheet = `# Blind marking pack - landmark v1, 7 Dec 2026

One job: mark the incisal embrasure apex on each contact, once per contact, on the photographs in this folder.

## Frames

${scorable.map((m) => `- **${m.id}** - ${m.frame.widthPx}x${m.frame.heightPx} px, frame id \`${m.frame.id}\`. Scorable: its pipeline coordinates are in the pack, so your marks can be compared with them.`).join("\n")}
${picture.length ? picture.map((m) => `- **${m.id}** - ${m.frame.widthPx}x${m.frame.heightPx} px. PICTURE-ONLY, NOT SCORABLE: the app's photo check rejects this frame ("mouth is too small in frame - move closer") and the tooth finder returns nothing, so there is no design and no coordinates to score against. Mark it if you want to see it drawn, but its marks cannot enter any number.`).join("\n") : ""}

## What "blind" means here, plainly

Your earlier pass on these frames and every score so far are hidden. The app's coloured crown outlines are **not** hidden: they
are burned into the pixels of these image files, not a separate layer. So this pass is **blind in time only**. Do not trace the
outlines. Mark the incisal edge in the photograph itself. Your own scatter is measurable from this; separating your scatter from
the outline derivation is not.

## The landmark, landmark v1 (7 Dec 2026)

**The lowest point of the V-shaped gap in the incisal edge profile, between two adjacent crowns, on the edge line, not at the
gingival side where the crowns touch.**

- How it is located: on the incisal edge, at the deepest point of the notch where the edge dips between two teeth. It is not the
  contact point, which sits further up the tooth where the crowns touch.
- Rounded or flat-bottomed V: mark the horizontal midpoint of the flat part.
- Teeth overlapping, or the V closed: mark where the two edge lines meet, and tick **closed V** so it is scored on its own.
- Cannot see the edge - lip, blur, a worn edge with no dip: tick **not visible**. Do not guess. A high not-visible count is a
  finding about the photograph, not a failure by you.
- Marking it wrongly means any point that is not on the incisal edge line: the contact point higher up the tooth, a point inside a
  crown, a point on the gum, or a guess where the edge cannot be seen.

The same definition applies to the model's output. What the pipeline emits today is called \`contact-min-gap\` - the row where two
traced outlines come closest - which is not this landmark, so any number against it includes that mismatch.

## How to mark

1. Double-click the frame's \`-mark.html\` file. It opens in your browser, offline, with the photo embedded.
2. The photo is shown at **1:1, one screen pixel per photo pixel**. Do not zoom or rescale; scroll instead. If the page says the
   image is the wrong size, stop and say so - do not mark.
3. Choose the pair (for example 11 / 21), tick **closed V** or **not visible** if they apply, then click the point.
4. Set **Pass** to 1 for the first pass. Mark every contact in the row.
5. Press **Download marks JSON**. The file is named \`<frame id>.p1.<initials>.marker.json\`.
6. For a repeat pass, set Pass to 2 and mark the same contacts again. Two passes measure your own consistency, which is the
   number that decides whether a 6 per cent target is even reachable.

## What happens to the file

Nothing is transcribed by hand. The file is read directly by the scorer: pixels and per cent of the frame's pitch per contact,
median and worst contact per frame, closed V's scored on their own, not-visible contacts excluded from the error and reported as
a rate, every number carrying the frame count. The pitch comes from the gaps between visible neighbours only, and a frame with
fewer than two such gaps is refused rather than scored.

The frame id in the file is a hash of the photograph. The file carries no patient name, date of birth or case ID.

Nothing in the pack changes a measured value: the images are the app's own exports, unmodified.
`;
fs.writeFileSync(path.join(out, "sheet.md"), sheet);

const steps = `# Thursday: what to do, in order

Everything is in this folder. Nothing needs assembling.

1. Read \`sheet.md\` first. It carries the landmark definition you are marking to.
2. Double-click \`${scorable[0] ? scorable[0].id : "out1"}-mark.html\`. It opens in the browser, offline.
3. Pass **1**, your initials, then mark every contact on the incisal edge, one point each. Tick **closed V** where the V is shut,
   **not visible** where the edge cannot be seen.
4. Press **Download marks JSON**. You get \`${scorable[0] ? scorable[0].frame.id : "frame-<hash>"}.p1.<initials>.marker.json\`.
5. Do a second pass: set Pass **2**, mark the same contacts again, download again. That gives your own scatter.
6. Optional, and it scores nothing: \`face3b-mark.html\` is the picture-only frame. Mark it if you want to see it, but say so -
   its marks cannot enter a number.
7. Hand back the JSON files. That is the whole job.

## What I run, so you know what the files mean

- Your two passes against each other (your scatter):
  \`npm run score:contacts -- --reference <pass1>.marker.json --candidate <pass2>.marker.json\`
- Your pass against the pipeline (this is the model comparison, and it stays refused until the trace-validity gate for the frame
  is certified; the gate is not moved by the pack):
  \`npm run score:contacts -- --reference <pass1>.marker.json --candidate ${scorable[0] ? scorable[0].id : "out1"}.pipeline.json\`

Both print the landmark version and date on every line, the pitch and how it was obtained, and the frame count.
`;
fs.writeFileSync(path.join(out, "STEPS.md"), steps);

fs.writeFileSync(path.join(out, "pack.json"), JSON.stringify({ builtAt: new Date().toISOString(), commit, frames: made }, null, 2));
console.log(path.join(out, "pack.json"));

/**
 * Mounts the real ContourEditor headless and screenshots the unplaced sentence where a dentist reads it: in the editor's
 * card, under the canvas, at the page's own font and colour.
 *
 * Why: the sentence was tested as a function and, in 638cab0, described as rendered when nothing rendered it. This drives the
 * component the page mounts, on the repository's own sample frame, and reads the sentence out of the rendered DOM.
 *
 * The row it starts from is the sample fixture's outlines with the fixture's FDIs, plus ONE line with no tooth name (the
 * shape a line that reached no tooth has). That extra line is CONSTRUCTED: no control in the editor produces an unnamed row
 * line today, because the editor names every row line from the design. Everything after that is the component's own: the
 * drag is a real pointer gesture on the canvas, and the sentence is the editor's own render of its own record.
 *
 *   ?stage=1  one named line dragged  -> the page must say NOTHING (a line that lands is not news)
 *   ?stage=2  the unnamed line dragged -> the page must name the fact
 *
 * Usage: node script/mount-unplaced-note.mjs [--out-prefix /downloads/unplaced]
 * Prints one line of JSON: the sentence in each stage, and the editor's own row size.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.cwd();
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const prefix = arg("--out-prefix", "/downloads/unplaced");

const photo = readFileSync(resolve(root, "client/public/samples/clinical-sample.png")).toString("base64");
const fixture = JSON.parse(readFileSync(resolve(root, "script/fixtures/panel-clinical-sample.json"), "utf8"));
const contours = fixture.teeth.map((t) => t.points.map(([x, y]) => ({ x, y })));
const fdis = fixture.teeth.map((t) => t.fdi);
const w0 = Math.max(...contours[0].map((p) => p.x)) - Math.min(...contours[0].map((p) => p.x));
// far enough left that it touches no tooth in the row, so the only note on the card is the sentence
const extra = contours[0].map((p) => ({ x: p.x - w0 * 2.4, y: p.y }));

const entry = resolve("/tmp", "mount-unplaced-note.tsx");
writeFileSync(entry, `
import { createRoot } from "react-dom/client";
import { ContourEditor } from ${JSON.stringify(resolve(root, "client/src/components/ContourEditor"))};
import { getProvenance } from ${JSON.stringify(resolve(root, "client/src/lib/contourProvenance"))};
import { pointInPoly } from ${JSON.stringify(resolve(root, "client/src/lib/contourEdit"))};
const CONTOURS = ${JSON.stringify(contours)};
const FDIS: (number | null)[] = ${JSON.stringify(fdis)};
const EXTRA = ${JSON.stringify(extra)};
// A suggested outline the app offered with no tooth under it and no name: the case the take must refuse. It sits below the row,
// inside the editor's crop, where the app drew nothing.
const PROP = ${JSON.stringify(contours[0].map((q) => ({ x: q.x, y: q.y + 150 })))};
const ROW = [...CONTOURS, EXTRA];
// The width check refused the second tooth in the fixture: the record must carry that state for its line.
const refusedX = CONTOURS[1].reduce((a, q) => a + q.x, 0) / CONTOURS[1].length;
const ROWFDIS = [...FDIS, null];
const PHOTO = "data:image/png;base64,${photo}";
const stage = Number(new URLSearchParams(location.search).get("stage") ?? "1");
const probe = (k, v) => { document.body.dataset[k] = typeof v === "string" ? v : JSON.stringify(v); };
const sentence = () => document.querySelector('[data-testid="manual-unplaced"]')?.textContent ?? null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// The editor's crop, computed the way the component computes it, so a synthetic gesture lands on the shape it aims at.
const cropOf = (all: { x: number; y: number }[][], w: number, h: number) => {
  const xs = all.flat().map((q) => q.x), ys = all.flat().map((q) => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), m = 0.18 * (x1 - x0);
  const x = Math.max(0, Math.floor(x0 - m)), y = Math.max(0, Math.floor(y0 - 1.2 * m));
  const cw = Math.min(w, Math.ceil(x1 + m)) - x, ch = Math.min(h, Math.ceil(y1 + 1.6 * m)) - y;
  return cw > 50 && ch > 30 ? { x, y, w: cw, h: ch } : { x: 0, y: 0, w, h };
};
const img = new Image();
img.onload = async () => {
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    createRoot(document.getElementById("root")!).render(<ContourEditor src={c} contours={ROW} contourFdis={ROWFDIS} refusedCx={[refusedX]} proposals={stage >= 4 ? [{ pts: PROP, name: null }] : undefined} caseKey="mount" muted="text-slate-400" card="bg-slate-900" />);
    await wait(400);
    const cv = document.querySelector('[data-testid="contour-canvas"]') as HTMLCanvasElement;
    const rect = cv.getBoundingClientRect();
    const crop = cropOf(ROW, c.width, c.height);
    const toClient = (p: { x: number; y: number }) => ({ clientX: rect.left + ((p.x - crop.x) / crop.w) * rect.width, clientY: rect.top + ((p.y - crop.y) / crop.h) * rect.height });
    const drag = async (shape: { x: number; y: number }[], dx: number, dy: number, side: "l" | "r" = "r") => {
      // grab the outermost point on the side away from the rest of the row, so the gesture cannot land on a neighbour
      const grab = shape.reduce((m, q) => ((side === "r" ? q.x > m.x : q.x < m.x) ? q : m), shape[0]);
      const a = toClient(grab), b = toClient({ x: grab.x + dx, y: grab.y + dy });
      cv.dispatchEvent(new PointerEvent("pointerdown", { ...a, bubbles: true, pointerId: 1 }));
      await wait(30);
      cv.dispatchEvent(new PointerEvent("pointermove", { ...b, bubbles: true, pointerId: 1 }));
      await wait(30);
      cv.dispatchEvent(new PointerEvent("pointerup", { ...b, bubbles: true, pointerId: 1 }));
      await wait(300);
    };
    probe("before", { sentence: sentence(), adjusted: document.querySelector('[data-testid="contour-adjusted"]')?.textContent ?? null });
    if (stage >= 1 && stage <= 3) await drag(CONTOURS[0], 5, 3);
    probe("afterNamed", { sentence: sentence(), adjusted: document.querySelector('[data-testid="contour-adjusted"]')?.textContent ?? null });
    if (stage >= 2 && stage <= 3) await drag(EXTRA, -5, 3, "l");
    if (stage === 3) {
      // A real split: arm the insert control, then tap inside the first tooth, which is the gesture the editor documents.
      (document.querySelector('[data-testid="contour-insert"]') as HTMLButtonElement | null)?.click();
      await wait(60);
      const target = CONTOURS[0];
      const xs0 = target.map((q) => q.x), ys0 = target.map((q) => q.y);
      const centre = { x: (Math.min(...xs0) + Math.max(...xs0)) / 2, y: (Math.min(...ys0) + Math.max(...ys0)) / 2 };
      const at = toClient(centre);
      cv.dispatchEvent(new PointerEvent("pointerdown", { ...at, bubbles: true, pointerId: 2 }));
      await wait(400);
      probe("afterSplit", { sentence: sentence(), splitMsg: document.querySelector('[data-testid="contour-add-reason"]')?.textContent ?? null });
    }
    probe("afterUnnamed", { sentence: sentence(), adjusted: document.querySelector('[data-testid="contour-adjusted"]')?.textContent ?? null, notes: document.querySelectorAll('[data-testid="manual-unplaced"]').length });
    if (stage === 4) {
      // The take control beside the suggestion, clicked the way a dentist would: no hidden gesture.
      const btn = document.querySelector('[data-testid="contour-take-0"]') as HTMLButtonElement | null;
      probe("buttonLabel", btn?.textContent ?? null);
      btn?.click();
      await wait(400);
      const r0 = getProvenance("mount");
      probe("afterTake", {
        refusal: document.querySelector('[data-testid="contour-drag-reason"]')?.textContent ?? null,
        lines: r0?.lines.length ?? null,
        refused: r0?.refusedSuggestions.length ?? null,
        stillOffered: !!document.querySelector('[data-testid="contour-take-0"]'),
      });
    }
    const rec = getProvenance("mount");
    probe("record", rec ? {
      lines: rec.lines.length,
      origins: rec.lines.reduce((m: Record<string, number>, l) => ({ ...m, [l.origin]: (m[l.origin] ?? 0) + 1 }), {}),
      named: rec.lines.filter((l) => l.fdi !== null).length,
      unnamed: rec.lines.filter((l) => l.fdi === null).length,
      banded: rec.lines.filter((l) => l.band !== null).length,
      refusedSuggestions: rec.refusedSuggestions.length,
      refused: rec.lines.filter((l) => l.outlineRefused).length,
      split: rec.lines.filter((l) => l.derivedBy === "split").map((l) => l.origin + ":" + l.splitFromFdi),
      fdis: rec.lines.map((l) => l.fdi),
    } : null);
    probe("done", "1");
  } catch (e) { probe("err", String(e)); }
};
img.src = PHOTO;
`);

const ESBUILD = ["/usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js", "/usr/lib/node_modules/esbuild/lib/main.js"].find((p) => existsSync(p));
const { build } = await import("file://" + ESBUILD);
await build({ entryPoints: [entry], bundle: true, platform: "browser", format: "iife", outfile: "/tmp/mount-unplaced-note.js",
  loader: { ".ts": "ts", ".tsx": "tsx" }, jsx: "automatic",
  define: { "import.meta.env": JSON.stringify({ BASE_URL: "/", MODE: "test" }), "process.env.NODE_ENV": '"production"' },
  nodePaths: [resolve(root, "node_modules")], logLevel: "error" });
// The app's own compiled stylesheet, so the sentence is shot in the page's real font and colour and not in a harness style.
const css = existsSync("/tmp/viteout/assets") ? readdirSync("/tmp/viteout/assets").filter((f) => f.endsWith(".css"))[0] : null;
writeFileSync("/tmp/mount-unplaced-note.html", `<!doctype html><html><head>${css ? `<link rel="stylesheet" href="file:///tmp/viteout/assets/${css}">` : ""}</head><body class="lu-dark" style="margin:0;background:#0f172a"><div id="root"></div><script src="mount-unplaced-note.js"></script></body></html>`);
console.log(JSON.stringify({ css: css ?? "none: the app stylesheet was not built, so the shot is unstyled" }));

const chrome = ["google-chrome", "chromium", "chromium-browser"].find((b) => { try { execFileSync("which", [b], { stdio: "ignore" }); return true; } catch { return false; } });
const run = (stage, shot) => {
  const url = `file:///tmp/mount-unplaced-note.html?stage=${stage}`;
  if (shot) execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--window-size=1100,1000", `--screenshot=${shot}`, url], { stdio: "ignore" });
  const dom = execFileSync(chrome, ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--window-size=1100,1000", "--dump-dom", url], { encoding: "utf8" });
  // the DOM lowercases attribute names, so data-afterNamed is written data-afternamed
  const pick = (k) => { const m = dom.match(new RegExp('data-' + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) + '="([^"]*)"')); return m ? m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&") : null; };
  const g = (k) => (pick(k) ? JSON.parse(pick(k)) : null);
  return { afterTake: g("afterTake"), buttonLabel: pick("buttonLabel"), before: g("before"), afterNamed: g("afterNamed"), afterUnnamed: g("afterUnnamed"), afterSplit: g("afterSplit"), afterTake: g("afterTake"), record: g("record"), err: pick("err"), done: pick("done") };
};
const named = run(1, `${prefix}-named-edit.png`);
const unnamed = run(2, `${prefix}-sentence.png`);
const split = run(3, `${prefix}-split.png`);
const take = run(4, `${prefix}-refused-take.png`);
console.log(JSON.stringify({
  shots: { namedEdit: `${prefix}-named-edit.png`, sentence: `${prefix}-sentence.png` },
  // stage 1: a named line dragged. The page must say nothing.
  namedEdit: named,
  // stage 2: the constructed unnamed line dragged. The page must name the fact.
  unnamedLine: unnamed,
  split: split,
  refusedTake: take,
}, null, 1));

// The gate is the rendered page, not the function: what the component prints when a line lands, and when one does not.
const want = "One line is not on a tooth: it has no tooth named.";
let bad = 0;
const check = (name, ok, got) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` (got ${JSON.stringify(got)})`}`); if (!ok) bad++; };
console.log("\nwhat the editor prints on a page");
check("nothing said before any edit", named.before?.sentence === null, named.before);
check("a line dragged on its own tooth says nothing", named.afterNamed?.sentence === null, named.afterNamed);
check("...and still nothing when a second line is untouched", named.afterUnnamed?.sentence === null, named.afterUnnamed);
check("a line with no tooth name says so", unnamed.afterUnnamed?.sentence === want, unnamed.afterUnnamed);
check("...once, not once per line on the row", unnamed.afterUnnamed?.notes === 1, unnamed.afterUnnamed);
check("...and nothing before that line was edited", unnamed.afterNamed?.sentence === null, unnamed.afterNamed);
check("both drags were the component's own edits", (unnamed.afterUnnamed?.adjusted ?? "").includes("2 edits"), unnamed.afterUnnamed?.adjusted);
// The record beside the polygons: one entry per line on the page, and the origins the component recorded for them.
const rec = unnamed.record;
check("the editor writes a record for the case it is showing", !!rec, JSON.stringify(rec));
check("...one entry per line on the page", rec?.lines === 5, String(rec?.lines));
check("...the two lines he dragged are his corrections", rec?.origins?.hand === 2, JSON.stringify(rec?.origins));
check("...the lines he never touched are the app's own", rec?.origins?.finder === 3, JSON.stringify(rec?.origins));
check("...the line with no tooth name carries a null FDI and the named ones keep theirs", rec?.unnamed === 1 && rec?.named === 4, JSON.stringify(rec));
check("...no line claims a band note that was never measured", rec?.banded === 0, String(rec?.banded));
check("...the tooth the width check refused carries that state", rec?.refused === 1, String(rec?.refused));
// A split, driven by the editor's own control: two halves, marked derived, inheriting the tooth they came from.
const sp = split.record;
check("a split keeps one entry per line, so the row grew by one", sp?.lines === 6, String(sp?.lines));
check("...both halves are marked derived by a split", (sp?.split ?? []).length === 2, JSON.stringify(sp?.split));
check("...and both inherit the origin and the tooth of the line they came from (his correction of 11)", (sp?.split ?? []).every((x) => x === "hand:11"), JSON.stringify(sp?.split));
check("...and nothing is recorded as a refused suggestion when nothing was refused", sp?.refusedSuggestions === 0, String(sp?.refusedSuggestions));
// The take control, clicked: a suggestion with no tooth under it is refused, not added and captioned.
const tk = take.afterTake;
check("the take control is labelled in his words", take.buttonLabel === "Use this outline", String(take.buttonLabel));
check("a take with no tooth to land on is refused in his terms", /could not be placed on a tooth/.test(tk?.refusal ?? ""), tk?.refusal);
check("...the refusal says what is missing, not what the record lacks", /the app drew no tooth where it sits/.test(tk?.refusal ?? ""), tk?.refusal);
check("...no line was added to the drawing by the refused take", tk?.lines === 5, String(tk?.lines));
check("...the outline stays a suggestion he can still take", tk?.stillOffered === true, String(tk?.stillOffered));
check("...and the record carries the refused suggestion", tk?.refused === 1, String(tk?.refused));
console.log(bad === 0 ? "\nunplaced note: all checks passed" : `\nunplaced note: ${bad} FAILED`);
process.exit(bad === 0 ? 0 : 1);

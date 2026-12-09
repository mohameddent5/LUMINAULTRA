/**
 * Drives a proposal through the real editor headless: drags one of its points, takes it, then takes another with nothing
 * moved, and prints what the canvas' own data-state says at each step. Proves the two acceptance branches differ:
 *
 *   moved     the shape enters his row (n rises, an edit is logged, "Adjusted by hand" appears) - his outline, ordinary
 *   unchanged still a proposal (n and the edit count do not move; it is recorded as accepted unchanged)
 *
 * Usage: node script/verify-proposal-accept.mjs [/downloads/shot.png]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const root = process.cwd();
const photo = readFileSync("client/public/samples/clinical-sample.png").toString("base64");
const fx = JSON.parse(readFileSync("script/fixtures/panel-clinical-sample.json", "utf8"));
const cs = fx.teeth.map((t) => t.points.map(([x, y]) => ({ x, y })));
const outs = cs.slice(1, 4).map((t) => { const xs = t.map((p) => p.x), ys = t.map((p) => p.y); return { points: t.map((p) => [p.x + 7, p.y - 5]), box: { x0: Math.min(...xs) + 7, y0: Math.min(...ys) - 5, x1: Math.max(...xs) + 7, y1: Math.max(...ys) - 5 }, source: "finder" }; });
// A fourth proposal out in the open, where no outline of his holds its centre: taking it must refuse rather than add a line.
{ const t = cs[3].map((p) => ({ x: p.x + 320, y: p.y - 150 })); const xs = t.map((p) => p.x), ys = t.map((p) => p.y);
  outs.push({ points: t.map((p) => [p.x, p.y]), box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, source: "finder" }); }
// A sixth shape sitting on the lower lip, for the enamel-band flag: it must be flagged before the take and carry the note
// onto the line after it, and it must not be blocked.
{ const t = [[600, 460], [740, 460], [740, 545], [600, 545]].map(([x, y]) => ({ x, y }));
  outs.push({ points: t.map((p) => [p.x, p.y]), box: { x0: 600, y0: 460, x1: 740, y1: 545 }, source: "finder" }); }
// A fifth, out on the other side, for the case the fourth does not cover: moved where no outline of his holds it, which must
// become a line because that is the tooth the app missed.
{ const t = cs[0].map((p) => ({ x: p.x - 150, y: p.y + 120 })); const xs = t.map((p) => p.x), ys = t.map((p) => p.y);
  outs.push({ points: t.map((p) => [p.x, p.y]), box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, source: "finder" }); }
// A sixth shape sitting on the lower lip, for the enamel-band flag: it must be flagged before the take and carry the note
// onto the line after it, and it must not be blocked.
{ const t = [[600, 460], [740, 460], [740, 545], [600, 545]].map(([x, y]) => ({ x, y }));
  outs.push({ points: t.map((p) => [p.x, p.y]), box: { x0: 600, y0: 460, x1: 740, y1: 545 }, source: "finder" }); }
writeFileSync("/tmp/verify-entry.tsx", `
import { createRoot } from "react-dom/client";
import { ContourEditor } from ${JSON.stringify(resolve(root, "client/src/components/ContourEditor"))};
import { parseProposals, nameProposals } from ${JSON.stringify(resolve(root, "client/src/lib/proposalImport"))};
const CONTOURS: { x: number; y: number }[][] = ${JSON.stringify(cs)};
const OUTLINES = ${JSON.stringify(outs)};
const PHOTO = "data:image/png;base64,${photo}";
const acc: any[] = [];
const frame = () => new Promise((r) => setTimeout(r, 40));
const img = new Image();
img.onload = async () => {
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    const parsed = parseProposals(JSON.stringify({ outlines: OUTLINES }), { width: c.width, height: c.height });
    const named = nameProposals(parsed.proposals, c.width / 2);
    createRoot(document.getElementById("root")!).render(<ContourEditor src={c} contours={CONTOURS} proposals={named.map((q) => ({ pts: q.pts, name: q.name }))} onProposalAccepted={(r) => acc.push(r)} caseKey="mount" muted="" card="" />);
    let cv: HTMLCanvasElement | null = null;
    for (let i = 0; i < 60 && !(cv && cv.dataset.state); i++) { await frame(); cv = document.querySelector("canvas"); }
    if (!cv || !cv.dataset.state) { document.body.dataset.err = "no canvas+state after 60 frames: " + (cv ? cv.outerHTML.slice(0, 120) : "no canvas") + " | root=" + document.getElementById("root")!.innerHTML.length; return; }
    const st0 = JSON.parse(cv.dataset.state!);
    const rect = cv.getBoundingClientRect();
    // The crop moves when an outline is added, so the photo-to-client mapping is read fresh at every click rather than once.
    const toClient = (p: { x: number; y: number }) => { const c0 = JSON.parse(cv.dataset.state!).crop; return { clientX: rect.left + (p.x - c0.x) * rect.width / cv.width, clientY: rect.top + (p.y - c0.y) * rect.height / cv.height }; };
    const fire = (type: string, p: { x: number; y: number }, extra: any = {}) => cv.dispatchEvent(new PointerEvent(type, { ...toClient(p), bubbles: true, pointerId: 1, isPrimary: true, ...extra }));
    document.body.dataset.step = "mounted";
    // 1. drag one point of proposal 0 by 30, 12
    const p0 = named[0].pts[0];
    fire("pointerdown", p0);
    fire("pointermove", { x: p0.x + 30, y: p0.y + 12 });
    fire("pointerup", { x: p0.x + 30, y: p0.y + 12 });
    await frame();
    document.body.dataset.step = "dragged";
    const st1 = JSON.parse(cv.dataset.state!);
    // 2. accept the moved one by double clicking inside it
    const centre = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length });
    const c1 = toClient(centre(named[0].pts));
    cv.dispatchEvent(new MouseEvent("dblclick", { ...c1, bubbles: true }));
    await frame();
    document.body.dataset.step = "accepted-moved";
    const st2 = JSON.parse(cv.dataset.state!);
    // 3. accept proposal 2 with nothing moved
    const c3 = toClient(centre(named[2].pts));
    cv.dispatchEvent(new MouseEvent("dblclick", { ...c3, bubbles: true }));
    await frame();
    const st3 = JSON.parse(cv.dataset.state!);
    // 4. take the one out in the open: no outline of his holds it, so it is refused and stays a proposal
    const c4 = toClient(centre(named[3].pts));
    cv.dispatchEvent(new MouseEvent("dblclick", { ...c4, bubbles: true }));
    await frame();
    const st4 = JSON.parse(cv.dataset.state!);
    // 5. drag the fifth one, then take it: no outline of his holds it, but he moved it, so it becomes a line on that tooth
    const q4 = named[4].pts[0];
    fire("pointerdown", q4);
    fire("pointermove", { x: q4.x + 24, y: q4.y + 9 });
    fire("pointerup", { x: q4.x + 24, y: q4.y + 9 });
    await frame();
    const c5 = toClient(centre(named[4].pts));
    cv.dispatchEvent(new MouseEvent("dblclick", { ...c5, bubbles: true }));
    await frame();
    const st5 = JSON.parse(cv.dataset.state!);
    // 6. drag the shape on the lip and take it: flagged, and the note follows it onto his line
    // The flagged shape is whichever one the component flagged, not a fixed index: a fixed index drifted onto a shape that
    // was already taken and the click then landed on the taken one.
    const flagged = JSON.parse(cv.dataset.state!).bandNotes.findIndex((n: string | null) => n);
    const c6 = toClient(centre(named[flagged].pts));
    cv.dispatchEvent(new MouseEvent("dblclick", { ...c6, bubbles: true }));
    await frame();
    const st6 = JSON.parse(cv.dataset.state!);
    document.body.dataset.step = "done";
    document.body.dataset.dbg = JSON.stringify({ rect: { top: cv.getBoundingClientRect().top, h: cv.getBoundingClientRect().height, w: cv.getBoundingClientRect().width }, cw: cv.width, ch: cv.height, click5: toClient(centre(named[5].pts)), nProposals: named.length, centres: named.map((q) => ({ name: q.name, x: Math.round(q.pts.reduce((a, r) => a + r.x, 0) / q.pts.length), y: Math.round(q.pts.reduce((a, r) => a + r.y, 0) / q.pts.length) })) });
    document.body.dataset.probe = JSON.stringify({
      before: { n: st0.n, edits: st0.edits, proposals: st0.proposals, moved: st0.proposalMoved },
      afterDrag: { n: st1.n, edits: st1.edits, moved: st1.proposalMoved, accepted: st1.acceptedUnchanged },
      afterAcceptMoved: { n: st2.n, edits: st2.edits, moved: st2.proposalMoved, accepted: st2.acceptedUnchanged },
      afterAcceptUnchanged: { n: st3.n, edits: st3.edits, accepted: st3.acceptedUnchanged },
      afterRefusal: { n: st4.n, edits: st4.edits, refused: st4.proposalRefused, taken: st4.taken },
      afterMovedNoMatch: { n: st5.n, edits: st5.edits, refused: st5.proposalRefused, taken: st5.taken },
      bandNotes: st6.bandNotes,
      afterBandTake: { n: st6.n, edits: st6.edits, takenNote: st6.takenNote, refused: st6.proposalRefused },
      callbacks: acc,
    });
  } catch (e) { document.body.dataset.err = String(e) + " " + ((e as Error).stack ?? ""); }
};
img.src = PHOTO;
`);
const { build } = await import("file:///usr/lib/node_modules/tsx/node_modules/esbuild/lib/main.js");
await build({ entryPoints: ["/tmp/verify-entry.tsx"], bundle: true, platform: "browser", format: "iife", outfile: "/tmp/verify.js", loader: { ".ts": "ts", ".tsx": "tsx" }, jsx: "automatic", define: { "import.meta.env": JSON.stringify({ BASE_URL: "/", MODE: "test" }), "process.env.NODE_ENV": '"production"' }, nodePaths: [resolve(root, "node_modules")], logLevel: "error" });
writeFileSync("/tmp/verify.html", `<!doctype html><html><body style="margin:0;background:#111"><div id="root"></div><script src="verify.js"></script></body></html>`);
const out = process.argv[2] ?? "/downloads/editor-accept.png";
execFileSync("google-chrome", ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--window-size=1200,900", `--screenshot=${out}`, "file:///tmp/verify.html"], { stdio: "ignore" });
const dom = execFileSync("google-chrome", ["--headless", "--disable-gpu", "--no-sandbox", "--virtual-time-budget=12000", "--dump-dom", "file:///tmp/verify.html"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const g = (k) => { const m = dom.match(new RegExp(k + '="([^"]*)"')); return m ? m[1].replace(/&quot;/g, '"') : null; };
console.log("STEP:", g("data-step")); console.log("DBG:", g("data-dbg")); console.log("ERR:", g("data-err"));
console.log(JSON.stringify(JSON.parse(g("data-probe") ?? "null"), null, 1));

/**
 * Eval-only entry (client/eval.html, vite.eval.config.ts): exposes the tooth
 * finder as window.__sam(canvas, roi) so tools/eval/regress_browser.mjs can
 * run the frozen dev-set regression against the real MobileSAM pipeline in a
 * browser. Never imported by the shipped app.
 */
import { samTeethRobust, type SamBox, type SamTeeth } from "./lib/samTeeth";
import { gradeFrame, refineWithSam } from "./pages/studio";
import { autoLines, measureLines } from "./lib/screening";
import { normalizeRgba } from "./lib/photometric";
import { runStability, stabilityNote } from "./lib/stability";
import { lesionFlags } from "./lib/lesionFlags";
import { bracesSuspected, bracketProxy } from "./lib/bracesCheck";
import { engineConfidence } from "./lib/toothConfidence";
import type { TeethEngine } from "./lib/smileEngine";

let lastEngine: TeethEngine | null = null;

/** M9 harness: lesion flags + braces call on the last engine __metrics produced. */
(globalThis as { __lesions?: () => unknown }).__lesions = () => {
  if (!lastEngine) return null;
  return { lesions: lesionFlags(lastEngine), braces: bracesSuspected(lastEngine), nTeeth: lastEngine.teeth.length, conf: engineConfidence(lastEngine).map((c) => ({ id: c.id, s: Math.round(c.score * 100) / 100, low: c.low })), brackets: bracketProxy(lastEngine), erasedPng: (() => { const er = lastEngine!.erased; const c = document.createElement("canvas"); c.width = er.width; c.height = er.height; const g = c.getContext("2d")!; g.putImageData(er, 0, 0); for (const t of lastEngine!.teeth) { const tc = document.createElement("canvas"); tc.width = t.own.width; tc.height = t.own.height; tc.getContext("2d")!.putImageData(t.own, 0, 0); g.drawImage(tc, t.bx, t.by); } return c.toDataURL("image/png"); })(), teethBoxes: lastEngine.teeth.map((t) => ({ id: t.id, bx: t.bx, by: t.by, bw: t.bw, bh: t.bh })) };
};

(globalThis as { __sam?: (c: HTMLCanvasElement, roi: SamBox | null) => Promise<SamTeeth | null> }).__sam = (
  canvas: HTMLCanvasElement,
  roi: SamBox | null,
) => samTeethRobust(canvas, roi);

/**
 * The full still-photo metric path, mirrored from the studio flow
 * (gradeFrame then SAM refinement, then the screening rows). Returns the
 * rows' ids, values and numbers so the M12 reproducibility harness can
 * compare metric spreads across photometric variants of one photo.
 */
(globalThis as { __metrics?: (c: HTMLCanvasElement) => Promise<unknown> }).__metrics = async (canvas: HTMLCanvasElement) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) { lastEngine = null; return null; }
  lastEngine = g.engine;
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const a = autoLines(inp);
  const rows = measureLines(a.lines);
  return {
    nUp: g.engine.teeth.filter((t) => t.incisalDown).length,
    region: g.region,
    mouth: (g.analysis.face as any)?.mouthInner ?? null,
    teeth: g.engine.teeth.map((t) => ({ cx: Math.round(t.cx), bx: Math.round(t.bx), bw: Math.round(t.bw), by: Math.round(t.by), bh: Math.round(t.bh), down: !!t.incisalDown })),
    trusted: a.trusted,
    enough: a.enough,
    rows: rows.map((r) => ({ id: r.id, value: r.value, num: r.num ?? null, level: r.level, unreliable: r.unreliable ?? null })),
  };
};

/** Stability check through the real shipped runStability + variantCanvas, reads via the full metric path. */
(globalThis as { __stability?: (c: HTMLCanvasElement, orig: number | null) => Promise<unknown> }).__stability = async (canvas, orig) => {
  const r = await runStability(canvas, orig, async (c) => { const m = (await (globalThis as any).__metrics(c)) as { nUp: number } | null; return m ? m.nUp : null; });
  return { ...r, note: stabilityNote(r) };
};

/** Diagnostics: the studio's own ROI, finder on the main thread (worker perf logs are invisible), returns the perf log. */
(globalThis as { __samDiag?: (c: HTMLCanvasElement) => Promise<unknown> }).__samDiag = async (c: HTMLCanvasElement) => {
  const g = await gradeFrame(c);
  const k0 = Math.min(1, 1280 / Math.max(c.width, c.height));
  const xs = g.analysis.polygon.map((p) => p.x * k0), ys = g.analysis.polygon.map((p) => p.y * k0);
  const mw = Math.max(...xs) - Math.min(...xs), mh = Math.max(...ys) - Math.min(...ys);
  const roi = g.analysis.close ? null : { x: Math.min(...xs) - mw * 0.1, y: Math.min(...ys) - mh * 0.3, w: mw * 1.2, h: mh * 1.6 };
  const r = await samTeethRobust(c, roi);
  return { roi, count: r?.count ?? null, boxes: r?.boxes ?? null, perf: ((globalThis as { __samPerf?: string[] }).__samPerf || []).filter((x) => /outer|pool|pass|row/.test(x)) };
};

(globalThis as { __norm?: (c: HTMLCanvasElement) => unknown }).__norm = (c: HTMLCanvasElement) => { const g = c.getContext("2d")!; const im = g.getImageData(0, 0, c.width, c.height); const info = normalizeRgba(im.data); g.putImageData(im, 0, 0); return info; };

/** Standalone mount of the contour editor so its pointer handling can be tested headless (the studio page hangs headless). */
(globalThis as { __mountContour?: (src: HTMLCanvasElement, contours: { x: number; y: number }[][]) => void }).__mountContour = async (src, contours) => {
  const React = await import("react"); const { createRoot } = await import("react-dom/client"); const { ContourEditor } = await import("./components/ContourEditor");
  let el = document.getElementById("mnt"); if (!el) { el = document.createElement("div"); el.id = "mnt"; el.style.width = "800px"; document.body.appendChild(el); }
  createRoot(el).render(React.createElement(ContourEditor, { src, contours, caseKey: "t", muted: "", card: "" }));
};

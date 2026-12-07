import { setRulerScale } from "./lib/autoDesign";
import { samReport } from "./lib/samClient";
/**
 * Eval-only entry (client/eval.html, vite.eval.config.ts): exposes the tooth
 * finder as window.__sam(canvas, roi) so tools/eval/regress_browser.mjs can
 * run the frozen dev-set regression against the real MobileSAM pipeline in a
 * browser. Never imported by the shipped app.
 */
import { samTeethRobust, samFitBox, getPerf, type SamBox, type SamTeeth } from "./lib/samTeeth";
import { findSmile, gradeFrame, refineWithSam } from "./pages/studio";
import { autoLines, measureLines } from "./lib/screening";
import { normalizeRgba } from "./lib/photometric";
import { runStability, stabilityNote } from "./lib/stability";
import { lesionFlags } from "./lib/lesionFlags";
import { bracesSuspected, bracketProxy, bracesDiag, tooth_hardware } from "./lib/bracesCheck";
import { engineConfidence } from "./lib/toothConfidence";
import { autoDesign } from "./lib/autoDesign";
import { resolveFromDesign } from "./lib/resolvedValues";
import { drawDesignOverlay, setCleanIdeal } from "./lib/designDraw";
import { fitCrown, crownPoly } from "./lib/crownShape";
import { rowContacts } from "./lib/contacts";
import { studioContactExport } from "./lib/contactExport";
import type { ScreenInput } from "./lib/screening";
import type { TeethEngine } from "./lib/smileEngine";

let lastEngine: TeethEngine | null = null;
let lastInp: ScreenInput | null = null;
let lastCanvas: HTMLCanvasElement | null = null;

/** M9 harness: lesion flags + braces call on the last engine __metrics produced. */
(globalThis as { __lesions?: () => unknown }).__lesions = () => {
  if (!lastEngine) return null;
  return { lesions: lesionFlags(lastEngine), braces: bracesSuspected(lastEngine), nTeeth: lastEngine.teeth.length, conf: engineConfidence(lastEngine).map((c) => ({ id: c.id, s: Math.round(c.score * 100) / 100, low: c.low, parts: c.parts })), parts: engineConfidence(lastEngine).map((c) => ({ id: c.id, s: Math.round(c.score * 100) / 100, low: c.low, parts: c.parts })), hw: bracesDiag(lastEngine), hwAuto: lastEngine.teeth.map((t) => tooth_hardware(t)), sizes: lastEngine.teeth.map((t) => ({ id: t.id, w: t.bw, h: t.bh, ow: t.own.width, oh: t.own.height })), brackets: bracketProxy(lastEngine), erasedPng: (() => { const er = lastEngine!.erased; const c = document.createElement("canvas"); c.width = er.width; c.height = er.height; const g = c.getContext("2d")!; g.putImageData(er, 0, 0); for (const t of lastEngine!.teeth) { const tc = document.createElement("canvas"); tc.width = t.own.width; tc.height = t.own.height; tc.getContext("2d")!.putImageData(t.own, 0, 0); g.drawImage(tc, t.bx, t.by); } return c.toDataURL("image/png"); })(), teethBoxes: lastEngine.teeth.map((t) => ({ id: t.id, bx: t.bx, by: t.by, bw: t.bw, bh: t.bh })) };
};

(globalThis as { __perf?: () => string[] }).__perf = () => getPerf();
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
(globalThis as { __quality?: (c: HTMLCanvasElement, refine?: boolean) => Promise<unknown> }).__quality = async (canvas: HTMLCanvasElement, refine?: boolean) => {
  const g0 = await gradeFrame(canvas);
  const g = refine ? await refineWithSam(g0) : g0;
  const q = (v: typeof g0) => ({ acceptable: v.quality.acceptable, score: v.quality.score, reasons: v.quality.reasons, teeth: v.engine ? v.engine.teeth.length : 0, signals: v.quality.signals.map((x) => ({ id: x.id, value: x.value, unit: x.unit, ok: x.ok })) });
  return refine ? { pre: q(g0), post: q(g) } : q(g0);
};
/** Dev-only: one-tooth box fit, the same function the editor calls after an add or a drag. */
(globalThis as { __fit?: (c: HTMLCanvasElement, box: { x: number; y: number; w: number; h: number }, side?: number) => Promise<unknown> }).__fit = (c, box, side) => samFitBox(c, box, side);
(globalThis as { __samReport?: unknown }).__samReport = samReport;
(globalThis as { __setRuler?: unknown }).__setRuler = setRulerScale;
(globalThis as { __metrics?: (c: HTMLCanvasElement) => Promise<unknown> }).__metrics = async (canvas: HTMLCanvasElement) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) { lastEngine = null; return null; }
  lastEngine = g.engine;
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  lastInp = inp; lastCanvas = canvas;
  const a = autoLines(inp);
  const rows = measureLines(a.lines);
  return {
    nUp: g.engine.teeth.filter((t) => t.incisalDown).length,
    region: g.region,
    mouth: (g.analysis.face as any)?.mouthInner ?? null,
    teeth: g.engine.teeth.map((t) => ({ cx: Math.round(t.cx), bx: Math.round(t.bx), bw: Math.round(t.bw), by: Math.round(t.by), bh: Math.round(t.bh), down: !!t.incisalDown })),
    trusted: a.trusted,
    enough: a.enough,
    poseGeom: (g.analysis.face as { pose?: unknown } | undefined)?.pose ?? null,
    poseMatrix: (g.analysis.face as { matrixPose?: unknown } | undefined)?.matrixPose ?? null,
    poseSource: a.lines.poseSource ?? null,
    poseUsed: a.lines.pose ?? null,
    withheld: rows.filter((r) => r.unreliable).map((r) => r.id),
    headPose: (rows.find((r) => r.id === "head-pose") as { value?: string; level?: string } | undefined) ?? null,
    rows: rows.map((r) => ({ id: r.id, value: r.value, num: r.num ?? null, level: r.level, unreliable: r.unreliable ?? null })),
  };
};

/** Stability check through the real shipped runStability + variantCanvas, reads via the full metric path. */
(globalThis as { __stability?: (c: HTMLCanvasElement, orig: number | null) => Promise<unknown> }).__stability = async (canvas, orig) => {
  const r = await runStability(canvas, orig, async (c) => { const m = (await (globalThis as any).__metrics(c)) as { nUp: number } | null; return m ? m.nUp : null; });
  return { ...r, note: stabilityNote(r) };
};

/** Diagnostics: the studio's own ROI, finder on the main thread (worker perf logs are invisible), returns the perf log. */
/** Design harness: the proposal on the last __metrics frame, with the tilt of each proposed outline and any overlap between neighbours. */
/** Visual harness: the clean design overlay on the last __metrics frame, as a PNG data URL (for side-by-side with references). */
(globalThis as { __drawDesign?: (ideal?: boolean) => string | null }).__drawDesign = (ideal = false) => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  setCleanIdeal(ideal);
  const c = document.createElement("canvas");
  c.width = lastCanvas.width; c.height = lastCanvas.height;
  const g = c.getContext("2d")!;
  g.drawImage(lastCanvas, 0, 0);
  drawDesignOverlay(g, d, c.width, c.height, Math.max(1.1, c.width / 420), false, false, false, { w: c.width, h: c.height }, false, true);
  setCleanIdeal(false);
  return c.toDataURL("image/png");
};
/** Numbers behind the crown preview: the fitted box per tooth against the design's own incisal edge. */
(globalThis as { __crownDiag?: () => unknown }).__crownDiag = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  return d.teeth.map((t) => {
    const ys = t.poly.map((q) => q.y);
    const f = fitCrown(t.poly, (d.angle * 180) / Math.PI);
    const xs2 = t.poly.map((q) => q.x);
    return { name: t.name, w: Math.round(Math.max(...xs2) - Math.min(...xs2)), maskTop: Math.round(Math.min(...ys)), maskBottom: Math.round(Math.max(...ys)), zenithY: Math.round(t.zenith.y), gumY: t.gumReal ? Math.round(t.gumReal.y) : null, edgeY: Math.round(t.edge.y), fitH: f ? Math.round(f.h) : null };
  });
};
/** Visual harness: crown-model outlines over the last __metrics frame (white only, no overlay), for comparison with the references. */
(globalThis as { __drawCrown?: () => string | null }).__drawCrown = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  const c = document.createElement("canvas");
  c.width = lastCanvas.width; c.height = lastCanvas.height;
  const g = c.getContext("2d")!;
  g.drawImage(lastCanvas, 0, 0);
  g.save(); g.lineWidth = Math.max(1.2, c.width / 520); g.strokeStyle = "rgba(255,255,255,0.97)"; g.lineJoin = "round";
  let drawn = 0;
  for (const t of d.teeth) {
    const f = fitCrown(t.poly, (d.angle * 180) / Math.PI);
    if (!f) continue;
    const kind = /Canine/.test(t.name) ? "canine" : /Lateral/.test(t.name) ? "lateral" : "central";
    const poly = crownPoly(f, kind);
    g.beginPath(); g.moveTo(poly[0].x, poly[0].y); for (const q of poly) g.lineTo(q.x, q.y); g.closePath(); g.stroke();
    drawn++;
  }
  g.restore();
  (globalThis as { __crownCount?: number }).__crownCount = drawn;
  return c.toDataURL("image/png");
};
(globalThis as { __design?: () => unknown }).__design = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  const inside = (p: { x: number; y: number }, poly: { x: number; y: number }[]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
    }
    return c;
  };
  const teeth = d.teeth.map((t) => {
    const top = t.poly.reduce((a, p) => (p.y < a.y ? p : a), t.poly[0]);
    const deg = Math.round((Math.atan2(top.x - t.edge.x, -(top.y - t.edge.y)) * 1800) / Math.PI) / 10;
    const xs = t.poly.map((p) => p.x), ys = t.poly.map((p) => p.y);
    const top3 = [...t.poly].sort((a, b) => a.y - b.y).slice(0, 3);
    const cervX = top3.reduce((a, q) => a + q.x, 0) / top3.length;
    const cervOffsetPx = Math.round((cervX - t.edge.x) * 10) / 10;
    return { fdi: t.fdi, side: t.side, name: t.name, wPx: Math.round(Math.max(...xs) - Math.min(...xs)), hPx: Math.round(Math.max(...ys) - Math.min(...ys)), topDeg: deg, cervOffsetPx, edge: { x: Math.round(t.edge.x), y: Math.round(t.edge.y) } };
  });
  let overlapPairs = 0, overlapPts = 0;
  for (let i = 0; i + 1 < d.teeth.length; i++) {
    const A = d.teeth[i].poly, B = d.teeth[i + 1].poly;
    let n = 0; for (const p of A) if (inside(p, B)) n++;
    for (const p of B) if (inside(p, A)) n++;
    if (n > 0) { overlapPairs++; overlapPts += n; }
  }
  return { teeth, traced: d.traced, overlapPairs, overlapPts, corrections: d.corrections, modification: d.modification, basis: d.basis, arch: d.arch, counts: d.counts, extra: d.extra, bbox: d.bbox };
};

/** Face-only harness: the landmark model's pose (matrix) and the mesh-geometry pose on one image, fast (no finder). */
(globalThis as { __faceOnly?: (c: HTMLCanvasElement) => Promise<unknown> }).__faceOnly = async (c: HTMLCanvasElement) => {
  const a = await findSmile(c);
  if (!a.face) return { face: false };
  return { face: true, geom: a.face.pose ?? null, matrix: a.face.matrixPose ?? null };
};

/**
 * Mesh-z depth probe (prototype, eval only): how far back the mouth corners sit relative to the incisal-edge plane,
 * read from the face mesh's own z channel. Feasibility numbers only: nothing here is drawn or used in a measurement.
 */
(globalThis as { __meshZ?: (c: HTMLCanvasElement) => Promise<unknown> }).__meshZ = async (c: HTMLCanvasElement) => {
  const { getImageLandmarker } = await import("./lib/liveFace");
  const lm = await getImageLandmarker();
  const res = lm.detect(c);
  const f = res?.faceLandmarks?.[0];
  if (!f || f.length < 400) return { face: false };
  const z = (i: number) => (f[i].z ?? 0) as number;
  const p = (i: number) => ({ x: f[i].x as number, y: f[i].y as number });
  const io = Math.hypot(p(263).x - p(33).x, p(263).y - p(33).y); // interocular, normalised image units
  const corner = (z(61) + z(291)) / 2;
  const incisal = z(13); // inner upper lip at the midline: the plane the incisal edges sit near
  const dz = corner - incisal; // positive = corners are further from the camera than the incisal plane
  // sample the upper inner lip ring, which follows the arch, to see whether the z curve is smooth or noise
  const ring = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415];
  const zs = ring.map((i) => z(i));
  const zMin = Math.min(...zs), zMax = Math.max(...zs);
  return {
    face: true,
    interocular: +io.toFixed(4),
    zCorner: +corner.toFixed(4), zIncisal: +incisal.toFixed(4),
    dzOverIo: +(dz / io).toFixed(4),
    ringZ: zs.map((v) => +v.toFixed(4)),
    ringRangeOverIo: +((zMax - zMin) / io).toFixed(4),
    mmIfInterocular63: +(dz / io * 63).toFixed(1),
  };
};

/**
 * Gum-line feasibility probe (eval only): for each detected tooth, scan up from the mask top for the enamel-to-gum
 * colour change and report where it lands, plus how smooth the resulting line is across the row. Numbers only.
 */
(globalThis as { __gumLine?: () => unknown }).__gumLine = () => {
  if (!lastInp || !lastCanvas) return null;
  const ctx = lastCanvas.getContext("2d")!;
  const im = ctx.getImageData(0, 0, lastCanvas.width, lastCanvas.height).data;
  const W = lastCanvas.width;
  const px = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return [im[i], im[i + 1], im[i + 2]] as const;
  };
  const row = lastInp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  const res = row.map((t) => {
    const x0 = Math.round(lastInp!.region.x0 + t.bx), x1 = Math.round(x0 + t.bw);
    const yTop = Math.round(lastInp!.region.y0 + t.by);
    const reach = Math.max(3, Math.round(t.bh * 0.5));
    let hits = 0, sum = 0, cols = 0;
    for (let x = Math.round(x0 + t.bw * 0.3); x < Math.round(x1 - t.bw * 0.3); x++) {
      cols++;
      for (let dy = 1; dy <= reach; dy++) {
        const y = yTop - dy;
        if (y < 1) break;
        const [r, g2, b] = px(x, y);
        const lum = 0.299 * r + 0.587 * g2 + 0.114 * b;
        const red = (r - g2) / (lum + 1);
        if (red > 0.22 && lum < 175) { hits++; sum += y; break; }
      }
    }
    return { cx: Math.round(t.cx), yTop, found: hits > 0, y: hits ? Math.round(sum / hits) : null, hitShare: +(hits / Math.max(1, cols)).toFixed(2), risePx: hits ? Math.round(yTop - sum / hits) : null };
  });
  const got = res.filter((r) => r.y !== null);
  let maxResid: number | null = null;
  if (got.length >= 3) {
    const n = got.length;
    const mx = got.reduce((a, r) => a + r.cx, 0) / n, my = got.reduce((a, r) => a + (r.y as number), 0) / n;
    const sxy = got.reduce((a, r) => a + (r.cx - mx) * ((r.y as number) - my), 0);
    const sxx = got.reduce((a, r) => a + (r.cx - mx) ** 2, 0);
    const k = sxx ? sxy / sxx : 0;
    maxResid = Math.round(Math.max(...got.map((r) => Math.abs((r.y as number) - (my + k * (r.cx - mx))))));
  }
  return { teeth: res.length, found: got.length, maxResidPx: maxResid, risePx: got.map((r) => r.risePx), rows: res };
};

/** Contacts harness: the interproximal contact read from the traced outlines, as the report states it. */
(globalThis as { __contacts?: () => unknown }).__contacts = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  const outs = d.teeth.filter((t) => t.real && t.real.length >= 3).map((t) => ({ fdi: t.fdi, poly: t.real as { x: number; y: number }[] }));
  const cs = rowContacts(outs);
  return {
    traced: outs.length,
    pairs: cs.map((r) => ({ a: r.a, b: r.b, gap: r.contact.gapPx, band: r.contact.bandRows, h: Math.round(r.contact.heightShare * 100), x: Math.round(r.contact.x), y: Math.round(r.contact.y) })),
    meet: cs.filter((r) => r.contact.gapPx <= 2).length,
  };
};

/**
 * Coordinates harness: the contacts the app computes, written out as a coordinates document (lumina.contacts/1) instead of
 * as pixels. Runs the same still-photo path as __metrics and __contacts and the same serialisation the studio uses, so the
 * two paths cannot drift apart: the frame id is a hash of the decoded pixels in both.
 *
 * The document says which landmark the pipeline actually emits (MODEL_LANDMARK, now incisal-embrasure-apex) rather than calling it landmark v1. The gates
 * default to null, meaning not evaluated; the scorer excludes anything that is not certified true.
 */
(globalThis as {
  __contactsExport?: (
    c: HTMLCanvasElement,
    opts?: { commit?: string; config?: string; traceValid?: boolean | null; overlayChecked?: boolean | null },
  ) => Promise<unknown>;
}).__contactsExport = async (canvas, opts = {}) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) return null;
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const d = autoDesign(inp, canvas, undefined);
  if (!d) return null;
  return studioContactExport(canvas, d, {
    commit: opts.commit ?? "unknown",
    config: opts.config ?? "eval-harness",
    name: "eval harness (gradeFrame + refineWithSam + autoDesign)",
    gates: { traceValid: opts.traceValid ?? null, overlayChecked: opts.overlayChecked ?? null },
  });
};

/**
 * One pass over a frame, for the video route: the photo check and the coordinates document from the same run, so a clip is
 * not refined twice per frame. Same functions as __quality and __contactsExport, in the same order.
 */
(globalThis as {
  __frameReport?: (
    c: HTMLCanvasElement,
    opts?: { commit?: string; config?: string },
  ) => Promise<{ quality: { acceptable: boolean; score: number; reasons: string[]; teeth: number; signals: { id: string; ok: boolean; value: number; unit: string }[] }; doc: unknown } | null>;
}).__frameReport = async (canvas, opts = {}) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  const quality = {
    acceptable: g.quality.acceptable,
    score: g.quality.score,
    reasons: g.quality.reasons,
    teeth: g.engine ? g.engine.teeth.length : 0,
    signals: g.quality.signals.map((s) => ({ id: s.id, ok: s.ok, value: s.value, unit: s.unit })),
  };
  if (!g.engine || !g.region) return { quality, doc: null };
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const d = autoDesign(inp, canvas, undefined);
  const doc = d
    ? await studioContactExport(canvas, d, {
        commit: opts.commit ?? "unknown",
        config: opts.config ?? "eval-harness",
        name: "eval harness (gradeFrame + refineWithSam + autoDesign)",
        gates: { traceValid: null, overlayChecked: null },
      })
    : null;
  return { quality, doc };
};

/** Design harness: the raw PROPOSAL polygons drawn on the photo, so the shapes can be looked at, not just measured. */
(globalThis as { __drawProposal?: () => string | null }).__drawProposal = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  const c = document.createElement("canvas");
  c.width = lastCanvas.width; c.height = lastCanvas.height;
  const g = c.getContext("2d")!;
  g.drawImage(lastCanvas, 0, 0);
  g.lineWidth = Math.max(1, c.width / 600);
  const line = (pts: { x: number; y: number }[], color: string, close = false) => {
    g.strokeStyle = color; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    if (close) g.closePath();
    g.stroke();
  };
  for (const t of d.teeth) line(t.poly, "#ffffff", true);
  line(d.midline, "#ffcc00");
  line(d.plane, "#66ccff");
  line(d.gumCurve, "#ff99cc");
  if (d.edgeCurve.length > 1) line(d.edgeCurve, "#66ff99");
  return c.toDataURL("image/png");
};

/** The overlay check: the app's own outlines, edge curve and each contact it exported, drawn on the photograph. */
(globalThis as { __contactsOverlay?: (c: HTMLCanvasElement, opts?: { commit?: string; config?: string }) => Promise<{ doc: unknown; png: string; polys: { fdi: number; poly: { x: number; y: number }[]; real: { x: number; y: number }[] }[] } | { error: string }> }).__contactsOverlay = async (canvas, opts = {}) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) return { error: "the app found no design on this frame" };
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const d = autoDesign(inp, canvas, undefined);
  if (!d) return { error: "the app found no design on this frame" };
  const doc = await studioContactExport(canvas, d, {
    commit: opts.commit ?? "unknown",
    config: opts.config ?? "eval-harness",
    name: "eval harness (gradeFrame + refineWithSam + autoDesign)",
    gates: { traceValid: null, overlayChecked: null },
  });
  if (!doc) return { error: "the export returned no document for this frame" };
  const c = document.createElement("canvas");
  c.width = canvas.width;
  c.height = canvas.height;
  const x = c.getContext("2d")!;
  x.drawImage(canvas, 0, 0);
  const line = (pts: { x: number; y: number }[], color: string, close = false) => {
    x.strokeStyle = color;
    x.lineWidth = Math.max(1, c.width / 700);
    x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
    if (close) x.closePath();
    x.stroke();
  };
  // The export reads t.real (the traced contour), so the overlay must draw t.real. The proposal polygon is drawn dim.
  for (const t of d.teeth) line(t.poly, "rgba(160,160,160,0.75)", true);
  for (const t of d.teeth) if (t.real && t.real.length > 2) line(t.real, "rgba(255,255,255,0.98)", true);
  if (d.edgeCurve.length > 1) line(d.edgeCurve, "rgba(0,255,130,0.95)");
  if (d.midline.length > 1) line(d.midline, "rgba(255,214,0,0.95)");
  x.lineWidth = Math.max(1, c.width / 700);
  for (const k of doc.contacts) {
    x.strokeStyle = "#ff2d55";
    x.fillStyle = "#ff2d55";
    x.beginPath();
    x.arc(k.x, k.y, 5, 0, Math.PI * 2);
    x.stroke();
    x.beginPath();
    x.moveTo(k.x - 10, k.y);
    x.lineTo(k.x + 10, k.y);
    x.moveTo(k.x, k.y - 10);
    x.lineTo(k.x, k.y + 10);
    x.stroke();
    x.font = "600 13px system-ui, sans-serif";
    x.fillText(`${k.a}/${k.b} gap ${k.gapPx}`, k.x + 9, k.y - 11);
  }
  return { doc, png: c.toDataURL("image/png"), polys: d.teeth.map((t) => ({ fdi: t.fdi, poly: t.poly, real: t.real ?? [] })) };
};

/** The proposal's geometry on a plain background: outlines, midline, arc. No photo pixels, for judging alignment. */
(globalThis as { __drawDesignOnly?: () => string | null }).__drawDesignOnly = () => {
  if (!lastInp || !lastCanvas) return null;
  const d = autoDesign(lastInp, lastCanvas, undefined);
  if (!d) return null;
  const c = document.createElement("canvas");
  c.width = lastCanvas.width; c.height = lastCanvas.height;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
  g.lineWidth = Math.max(1, c.width / 500);
  const line = (pts: { x: number; y: number }[], color: string, close = false) => {
    g.strokeStyle = color; g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    if (close) g.closePath(); g.stroke();
  };
  for (const t of d.teeth) line(t.poly, "#111111", true);
  // vertical guide through each tooth's biting-edge midpoint: the outline's cervical end should sit on the midline
  // side of it, by more for the canine than the central
  for (const t of d.teeth) {
    const h = Math.max(...t.poly.map((q) => t.edge.y - q.y));
    line([{ x: t.edge.x, y: t.edge.y }, { x: t.edge.x, y: t.edge.y - h }], "#3aa0ff");
  }
  line(d.midline, "#c8a000");
  line(d.gumCurve, "#d060a0");
  if (d.edgeCurve.length > 1) line(d.edgeCurve, "#20a040");
  return c.toDataURL("image/png");
};

(globalThis as { __samDiag?: (c: HTMLCanvasElement) => Promise<unknown> }).__samDiag = async (c: HTMLCanvasElement) => {
  const g = await gradeFrame(c);
  const k0 = Math.min(1, 1280 / Math.max(c.width, c.height));
  const xs = g.analysis.polygon.map((p) => p.x * k0), ys = g.analysis.polygon.map((p) => p.y * k0);
  const mw = Math.max(...xs) - Math.min(...xs), mh = Math.max(...ys) - Math.min(...ys);
  const roi = g.analysis.close ? null : { x: Math.min(...xs) - mw * 0.1, y: Math.min(...ys) - mh * 0.3, w: mw * 1.2, h: mh * 1.6 };
  const r = await samTeethRobust(c, roi, undefined, g.analysis.close ? null : g.analysis.polygon);
  return { roi, count: r?.count ?? null, boxes: r?.boxes ?? null, perf: ((globalThis as { __samPerf?: string[] }).__samPerf || []).filter((x) => /outer|pool|pass|row/.test(x)) };
};

(globalThis as { __norm?: (c: HTMLCanvasElement) => unknown }).__norm = (c: HTMLCanvasElement) => { const g = c.getContext("2d")!; const im = g.getImageData(0, 0, c.width, c.height); const info = normalizeRgba(im.data); g.putImageData(im, 0, 0); return info; };

/** Standalone mount of the contour editor so its pointer handling can be tested headless (the studio page hangs headless). */
(globalThis as { __mountContour?: (src: HTMLCanvasElement, contours: { x: number; y: number }[][]) => void }).__mountContour = async (src, contours) => {
  const React = await import("react"); const { createRoot } = await import("react-dom/client"); const { ContourEditor } = await import("./components/ContourEditor");
  let el = document.getElementById("mnt"); if (!el) { el = document.createElement("div"); el.id = "mnt"; el.style.width = "800px"; document.body.appendChild(el); }
  createRoot(el).render(React.createElement(ContourEditor, { src, contours, caseKey: "t", muted: "", card: "" }));
};

/**
 * Determinism probe for the resolved object: the same still-photo path as __contactsExport (gradeFrame, refineWithSam,
 * autoDesign), then the same adapter every renderer calls. Returns only the facts the reference rule reads, so two runs can be
 * compared field by field. Dev-only, never imported by the shipped app.
 */
(globalThis as { __resolvedExport?: (c: HTMLCanvasElement) => Promise<unknown> }).__resolvedExport = async (canvas) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) return null;
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const d = autoDesign(inp, canvas, undefined);
  if (!d) return null;
  const rv = resolveFromDesign({ design: d });
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    reference: rv.reference.state,
    reason: rv.reference.reason,
    failed: rv.reference.failed,
    anchor: d.widthAnchor,
    spanPx: r2(d.spanPx),
    spanMm: r2(d.spanMm),
    denom: "value" in rv.widthDenominatorMm ? r2(rv.widthDenominatorMm.value.mm) : null,
    teeth: rv.teeth.map((t) => ({
      fdi: t.fdi,
      iou: "value" in t.identity ? Math.round(t.identity.value.iou * 1000) / 1000 : null,
      widthPct: "value" in t.widthPctMeasured ? Math.round(t.widthPctMeasured.value) : "withheld",
    })),
  };
};

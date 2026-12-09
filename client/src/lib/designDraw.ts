import type { AutoDesign } from "./autoDesign";
import { smoothSegments, openSegments } from "./designExport";
import { fitCrown, crownPoly, crownSilhouette, crownProportions, clampCrownRatio, type CrownKind } from "./crownShape";

/** Following the mask silhouette instead of the fitted crown: measured on a real photo it reads as blobs, not crowns. */
const CROWN_SILHOUETTE_ON = false;
/** Hold each central's width-to-height ratio inside CENTRAL_WH_RANGE before the outline is drawn. */
const CROWN_WH_CLAMP_ON = true;

type G = CanvasRenderingContext2D;

/** Full-size photo with the proposed design drawn on it, kept up to date by the Design tab; the saved image and the PDF report use it. */
export const designExport: {
  canvas: HTMLCanvasElement | null;
  crop: { sx: number; sy: number; sw: number; sh: number } | null;
  refused: { fdi: number | null; width?: boolean; sentence: string } | null;
  /** The crowns the panel actually stroked, by FDI. The share footer describes what was drawn from this list, never from the
   *  refused list, so a card cannot say nothing is drawn while the picture above it carries crowns. */
  drawn: number[];
  /** The design teeth the panel withheld, by FDI, for the same sentence. */
  withheld: number[];
  /** Teeth the edge check placed and rated PARTIAL, by FDI: no crown is drawn for them and the grade is not capped by them. */
  partial: number[];
  /** The layer the card's image was drawn from. The footer describes what is visible on the card, so it needs this: a card
   *  showing the traced outlines or the add/reduce map does not show the design layer at all. */
  layer: string;
} = { canvas: null, crop: null, refused: null, drawn: [], withheld: [], partial: [], layer: "proposal" };

/**
 * Teeth whose outline the width check refused. NO OUTLINE OF AN UNVERIFIED TOOTH IS DRAWN AS A FINDING ON ANY SURFACE:
 * not on the design canvas, not in the saved image, not in the PDF, not in Share. The list comes from the resolved object
 * (resolveFromDesign), which is the one place the refusal is decided, and the caller sets it before drawing.
 */
let withheldFdi: Set<number> = new Set();
const isWithheld = (fdi: number) => withheldFdi.has(fdi);
export function setWithheldFdi(s: Set<number> | null): void {
  withheldFdi = s ?? new Set();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("lumina-withheld"));
}
export function getWithheldFdi(): Set<number> {
  return withheldFdi;
}

/**
 * Designer-style overlay for the proposed design: thin consistent strokes with a soft dark halo so they read on any photo,
 * tooth outlines, midline, incisal plane, smile arc (through the incisal edges), the measured gum margin points where the frame
 * resolved one, RED proportion guides and label chips. No gum line is drawn: see the note at the top of the body.
 * Drawn in photo pixel coordinates (the caller applies the crop and scale transform). lw is the base stroke width in photo pixels.
 */
export function drawDesignOverlay(g: G, d: AutoDesign, sw: number, sh: number, lw: number, showReal = false, traced = false, markers = false, imgSize?: { w: number; h: number }, addReduce = false, clean = false) {
  const halo = (draw: () => void, color: string, w: number, dash: number[] = []) => {
    g.save(); g.lineJoin = "round"; g.lineCap = "round"; g.setLineDash(dash);
    g.strokeStyle = clean ? "rgba(15,23,42,0.22)" : "rgba(15,23,42,0.45)"; g.lineWidth = w + lw * (clean ? 0.7 : 1.6); draw(); g.stroke();
    g.strokeStyle = color; g.lineWidth = w; draw(); g.stroke(); g.restore();
  };
  const toothPath = (poly: { x: number; y: number }[]) => () => { g.beginPath(); g.moveTo(poly[0].x, poly[0].y); for (const s of smoothSegments(poly)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); g.closePath(); };
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => () => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); };
  const fs = Math.max(6.5, sw / 66);
  const chip = (text: string, x: number, y: number, align: CanvasTextAlign = "center") => {
    g.save(); g.font = `600 ${fs}px sans-serif`; g.textAlign = align; g.textBaseline = "middle";
    const w = g.measureText(text).width + fs * 0.9, h = fs * 1.45;
    const x0 = align === "center" ? x - w / 2 : align === "left" ? x : x - w;
    g.fillStyle = "rgba(15,23,42,0.72)"; g.beginPath(); g.roundRect(x0, y - h / 2, w, h, h / 2); g.fill();
    g.fillStyle = "#fff"; g.fillText(text, align === "center" ? x : align === "left" ? x + fs * 0.45 : x - fs * 0.45, y + fs * 0.04); g.restore();
  };
  // outer teeth with too little visible detail: label the side instead of leaving an unexplained empty gap
  if (false && d.endSides) { // caption removed from the image: the report says it instead
    const ey = (d.bbox.y0 + d.bbox.y1) / 2;
    if (d.endSides.left.low) { if (d.bbox.x0 < sw * 0.2) chip("low detail", 2, ey, "left"); else chip("low detail", d.bbox.x0 - fs * 0.5, ey, "right"); }
    if (d.endSides.right.low) { if (d.bbox.x1 > sw * 0.8) chip("low detail", sw - 2, ey, "right"); else chip("low detail", d.bbox.x1 + fs * 0.5, ey, "left"); }
  }
  const ux = Math.cos(d.angle), uy = Math.sin(d.angle);
  const bb = d.bbox, bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0;
  if (clean) { drawClean(g, d, lw, toothPath, halo); return; }
  if (addReduce) { drawAddReduce(g, d, sw, sh, lw, toothPath, halo); return; }
  if (traced) { drawTraced(g, d, lw, fs, halo, toothPath, line, markers, imgSize); return; }
  // Arch-model teeth beyond the front six: drawn only where the finder detected nothing, dashed and labelled, never
  // counted as a measurement.
  for (const a of d.arch || []) {
    if (!a.drawn) continue;
    halo(toothPath(a.poly), "rgba(255,255,255,0.55)", lw * 0.9, [lw * 3.2, lw * 2.4]);
    const top = a.poly.reduce((m, q) => (q.y < m.y ? q : m), a.poly[0]);
    chip("inferred", top.x, top.y - fs * 0.9);
  }
  // tooth fills (very faint) and outlines
  for (const t of d.teeth) { if (isWithheld(t.fdi)) continue; toothPath(t.poly)(); g.fillStyle = "rgba(255,255,255,0.07)"; g.fill(); }
  const sorted = [...d.teeth].filter((t) => !isWithheld(t.fdi)).sort((a, b) => a.zenith.x - b.zenith.x);
  const topY = bb.y0 - bh * 0.18;
  // incisal plane (design) across the smile
  const far = bw * 0.85, cx = (bb.x0 + bb.x1) / 2;
  const planeY = d.origin.y;
  void planeY;
  halo(line({ x: d.origin.x - ux * far, y: d.origin.y - uy * far }, { x: d.origin.x + ux * far, y: d.origin.y + uy * far }), "rgba(56,189,248,0.9)", lw * 0.8);
  // No gum line is drawn here: no layer of the app reaches this function's body, and a gum line that nothing exercises is not drawn.
  // gumScallop.ts keeps the construction and its extent check (script/check-scallop.mjs) for a surface that brings it back.
  // the incisal curve: one continuous smooth line along the incisal edges (consonant-style arc), drawn behind the tooth outlines
  halo(() => { g.beginPath(); g.moveTo(d.edgeCurve[0].x, d.edgeCurve[0].y); for (const p of d.edgeCurve) g.lineTo(p.x, p.y); }, "rgba(167,243,208,0.95)", lw * 0.8);
  if (d.idealCurve) halo(() => { const c = d.idealCurve!; g.beginPath(); g.moveTo(c[0].x, c[0].y); for (const p of c) g.lineTo(p.x, p.y); }, "rgba(253,224,71,0.95)", lw * 0.7, [lw * 3, lw * 2.4]);
  const arc = sorted.map((t) => t.edge);
  // tooth outlines on top. Real mask contours only when the gum margin is hidden by the lip (the full-height ideal arch would float over the lip); with the gum visible the ideal outline is kept, as before.
  for (const t of d.teeth) {
    if (isWithheld(t.fdi)) continue;
    if (!d.gumShown && t.real) {
      // as photographed: thin dashed contour of the real tooth; proposal: solid thin outline on the real incisal edge and measured widths
      if (showReal) halo(toothPath(t.real), "rgba(253,230,138,0.85)", lw * 0.4, [lw * 2, lw * 1.6]);
      // fit the proposal to the visible part: same top and bottom as the real tooth (the lip hides the neck), ideal widths and shape
      const pY = t.poly.map((q) => q.y), rY = t.real.map((q) => q.y);
      const p0 = Math.min(...pY), p1 = Math.max(...pY), r0 = Math.min(...rY), r1 = Math.max(...rY);
      const k = p1 - p0 > 1e-6 ? (r1 - r0) / (p1 - p0) : 1;
      // keep the proposal from running wider than the real tooth by more than 10 %, so canines do not lean out
      const pX = t.poly.map((q) => q.x), rX = t.real.map((q) => q.x);
      const pc = (Math.min(...pX) + Math.max(...pX)) / 2, rc = (Math.min(...rX) + Math.max(...rX)) / 2;
      const pw = Math.max(...pX) - Math.min(...pX), rw = Math.max(...rX) - Math.min(...rX);
      const kx = pw > 1e-6 ? Math.min(1, (1.1 * rw) / pw) : 1;
      const fit = t.poly.map((q) => ({ x: rc + (q.x - pc) * kx, y: r0 + (q.y - p0) * k }));
      halo(toothPath(fit), "rgba(255,255,255,0.97)", lw * 0.55);
    } else halo(toothPath(t.poly), "rgba(255,255,255,0.97)", lw * 0.7);
  }
  // midline
  halo(line(d.midline[0], d.midline[1]), "rgba(252,211,77,0.95)", lw * 0.8);
  if (d.tracedPlane) halo(line(d.tracedPlane[0], d.tracedPlane[1]), "rgba(192,132,252,0.95)", lw * 0.8, [lw * 4, lw * 2.5]);
  // traced real gum margin (solid, from the photo) against the proposed zenith line; the gap is the callout in mm, as on hand-made sheets
  const rg = sorted.filter((t) => t.gumReal);
  if (false && rg.length >= 4) { // disabled: on his degraded selfie the traced line cut through the crowns, not the gum margin (see docs/open-items.md)
    halo(() => { const pp = rg.map((t) => t.gumReal!); g.beginPath(); g.moveTo(pp[0].x, pp[0].y); for (const s of openSegments(pp)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); }, "rgba(251,146,60,0.95)", lw * 0.7, [lw * 3, lw * 2]);
  }
  // per-tooth axis (middle of the incisal edge to the zenith), thin and dashed
  for (const t of d.teeth) if (!isWithheld(t.fdi)) halo(line(t.edge, t.zenith), "rgba(255,255,255,0.55)", lw * 0.4, [lw * 2, lw * 2.2]);
  // per-tooth width labels: sized to the teeth (never larger than a third of a tooth width), nudged up or down when two would touch, dropped when there is no free spot
  {
    const tw = d.teeth.filter((t) => !isWithheld(t.fdi)).map((t) => { const xs = t.poly.map((q) => q.x); return Math.max(...xs) - Math.min(...xs); }).sort((p, q) => p - q);
    const medW = tw[Math.floor(tw.length / 2)] || fs * 4;
    const lf = Math.max(4.5, Math.min(fs * 0.95, medW * 0.3));
    g.save(); g.font = `600 ${lf}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const order = [...d.teeth].filter((t) => !isWithheld(t.fdi)).sort((p, q) => p.zenith.x - q.zenith.x);
    for (const t of order) {
      const cr = !d.gumShown && t.real ? { x: t.real.reduce((a2, q) => a2 + q.x, 0) / t.real.length, y: t.real.reduce((a2, q) => a2 + q.y, 0) / t.real.length } : null;
      const x = cr ? cr.x : t.zenith.x, y0 = cr ? cr.y : t.zenith.y - lf * 1.1, // A number on a crown is read as millimetres unless it says otherwise, so it says otherwise or it is not drawn: no
      // caliper scale, no number at all. A bare 412 on a tooth is a false claim in front of a dentist.
      txt = d.scaleTag === "calibrated" ? `${t.wMm.toFixed(1)} mm` : "";
      const wTxt = g.measureText(txt).width + lf * 0.3;
      let ok = false;
      for (const dy of [0, -1.3, 1.3, -2.6]) {
        const y = y0 + dy * lf, r = { x0: x - wTxt / 2, x1: x + wTxt / 2, y0: y - lf * 0.6, y1: y + lf * 0.6 };
        if (placed.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0)) continue;
        placed.push(r); ok = true;
        g.strokeStyle = "rgba(15,23,42,0.85)"; g.lineWidth = lf * 0.3; g.strokeText(txt, x, y); g.fillStyle = "#fff"; g.fillText(txt, x, y);
        break;
      }
      void ok;
    }
    g.restore();
  }
  // One compact callout for the central proportion, left of the smile. A width-over-height ratio is only a fact when the
  // cervical margin is in the frame: where the lip covers it, the height is the visible crown and stops short of the real
  // gingival margin, so the ratio is an upper bound and is not printed. d.gumShown is the same fact the panel already uses to
  // say crown length cannot be measured here, so the drawing cannot disagree with the table about it.
  const c = d.gumShown ? d.teeth.find((t) => t.name.startsWith("Central") && !isWithheld(t.fdi)) : undefined;
  if (c) chip(`W/H ${(c.wh * 100).toFixed(0)}%`, bb.x0, c.zenith.y - fs * 3.2, "left");
  void ux; void uy; void topY; void cx; void arc;
}

/** Touching-contact closing: where two neighbouring real contours leave a small gap, move each facing side half the gap toward the other (never more than 14 % of a tooth width). Pure geometry on the contours. */
export function tracedContours(d: AutoDesign): { fdi: number; pts: { x: number; y: number }[]; axis: [{ x: number; y: number }, { x: number; y: number }]; wPx: number }[] {
  const ts = d.teeth.filter((t) => t.real && t.real.length > 6).map((t) => {
    const xs = t.real!.map((q) => q.x);
    return { t, pts: t.real!.map((q) => ({ x: q.x, y: q.y })), x0: Math.min(...xs), x1: Math.max(...xs) };
  }).sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
  for (let i = 0; i + 1 < ts.length; i++) {
    const a = ts[i], b = ts[i + 1], gap = b.x0 - a.x1, wa = a.x1 - a.x0, wb = b.x1 - b.x0;
    if (gap <= 0 || gap > 0.14 * Math.min(wa, wb)) continue;
    const mv = gap / 2;
    for (const q of a.pts) { const k = (q.x - (a.x1 - 0.3 * wa)) / (0.3 * wa); if (k > 0) q.x += mv * Math.min(1, k); }
    for (const q of b.pts) { const k = ((b.x0 + 0.3 * wb) - q.x) / (0.3 * wb); if (k > 0) q.x -= mv * Math.min(1, k); }
  }
  return ts.map(({ t, pts }) => {
    const n = pts.length, mx = pts.reduce((u, q) => u + q.x, 0) / n, my = pts.reduce((u, q) => u + q.y, 0) / n;
    let sxx = 0, syy = 0, sxy = 0; for (const q of pts) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
    let th = 0.5 * Math.atan2(2 * sxy, sxx - syy); let ax = Math.cos(th), ay = Math.sin(th); if (ay > 0) { ax = -ax; ay = -ay; }
    // clamp the tilt to 25 degrees from vertical so a wide, short tooth does not get a sideways axis
    const tilt = Math.atan2(ax, -ay); const tc = Math.max(-0.44, Math.min(0.44, tilt)); ax = Math.sin(tc); ay = -Math.cos(tc);
    const ys = pts.map((q) => q.y), L = Math.max(...ys) - Math.min(...ys);
    const xs = pts.map((q) => q.x);
    return { fdi: t.fdi, pts, axis: [{ x: mx - ax * L * 0.4, y: my - ay * L * 0.4 }, { x: mx + ax * L * 0.4, y: my + ay * L * 0.4 }] as [{ x: number; y: number }, { x: number; y: number }], wPx: Math.max(...xs) - Math.min(...xs) };
  });
}

type Pt = { x: number; y: number };
function drawTraced(g: G, d: AutoDesign, lw: number, fs: number, halo: (draw: () => void, color: string, w: number, dash?: number[]) => void, toothPath: (poly: Pt[]) => () => void, line: (a: Pt, b: Pt) => () => void, markers: boolean, imgSize?: { w: number; h: number }) {
  const tc = tracedContours(d).filter((t) => !isWithheld(t.fdi));
  // a tooth cut by the frame edge has no real width: draw it dashed, with no width or axis
  const clipped = (pts: Pt[]) => !!imgSize && pts.some((q) => q.x <= 2 || q.y <= 2 || q.x >= imgSize.w - 2 || q.y >= imgSize.h - 2);
  for (const t of tc) halo(toothPath(t.pts), "rgba(253,224,71,0.97)", lw * 0.7, clipped(t.pts) ? [lw * 2, lw * 1.6] : []);
  for (const t of tc) if (!clipped(t.pts)) halo(line(t.axis[0], t.axis[1]), "rgba(15,23,42,0.9)", lw * 0.45);
  halo(line(d.midline[0], d.midline[1]), "rgba(252,211,77,0.95)", lw * 0.8);
  if (markers) {
    // measured gum margin point at each tooth's centre, where the gum edge was found (pink); none is drawn where it was not
    for (const t of d.teeth) if (t.gumReal && !isWithheld(t.fdi)) { g.save(); g.fillStyle = "rgba(244,114,182,1)"; g.strokeStyle = "rgba(15,23,42,0.9)"; g.lineWidth = lw * 0.5; g.beginPath(); g.arc(t.gumReal.x, t.gumReal.y, lw * 1.3, 0, 6.3); g.stroke(); g.fill(); g.restore(); }
    // contact points: where two neighbouring contours face each other, at the height of their most facing points (measured from the contours, not a rule)
    const ord = [...tc].sort((a, b) => Math.min(...a.pts.map((q) => q.x)) - Math.min(...b.pts.map((q) => q.x)));
    // PROVENANCE DUMP (2026-12-07): every marker records the two source points it was drawn between, the contour each came
    // from, the space they are in, and the gap. Written to window.__luminaMarkers so a probe can read what was drawn instead
    // of reading the picture. There is no run id in the app; one is minted here from the design's own data so two dumps can
    // be told apart: runId = fdi:pointcount:width of every contour, in order, hashed.
    const mlog: unknown[] = [];
    const space = { imgW: imgSize?.w ?? null, imgH: imgSize?.h ?? null, designSpanPx: d.spanPx ?? null, mmPerPx: d.mmPerPx ?? null, scaleTag: d.scaleTag ?? null };
    const sig = tc.map((t) => `${t.fdi}:${t.pts.length}:${Math.round(t.wPx)}`).join("|");
    let runId = 0; for (let k = 0; k < sig.length; k++) runId = (runId * 31 + sig.charCodeAt(k)) % 1e9;
    for (let i = 0; i + 1 < ord.length; i++) {
      const A = ord[i].pts.reduce((m, q) => (q.x > m.x ? q : m)), B = ord[i + 1].pts.reduce((m, q) => (q.x < m.x ? q : m));
      const gapPx = B.x - A.x;
      const skipped = gapPx > 0.2 * Math.min(ord[i].wPx, ord[i + 1].wPx);
      mlog.push({
        i, runId, space,
        left: { fdi: ord[i].fdi, poly: `real:${ord[i].fdi}`, nPts: ord[i].pts.length, wPx: +ord[i].wPx.toFixed(2), minX: +Math.min(...ord[i].pts.map((q) => q.x)).toFixed(2), maxX: +Math.max(...ord[i].pts.map((q) => q.x)).toFixed(2) },
        right: { fdi: ord[i + 1].fdi, poly: `real:${ord[i + 1].fdi}`, nPts: ord[i + 1].pts.length, wPx: +ord[i + 1].wPx.toFixed(2), minX: +Math.min(...ord[i + 1].pts.map((q) => q.x)).toFixed(2), maxX: +Math.max(...ord[i + 1].pts.map((q) => q.x)).toFixed(2) },
        A: { x: +A.x.toFixed(2), y: +A.y.toFixed(2) }, B: { x: +B.x.toFixed(2), y: +B.y.toFixed(2) },
        gapPx: +gapPx.toFixed(2), cx: +((A.x + B.x) / 2).toFixed(2), cy: +((A.y + B.y) / 2).toFixed(2), skipped,
      });
      if (skipped) continue;
      const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2;
      g.save(); g.fillStyle = "rgba(34,211,238,1)"; g.strokeStyle = "rgba(15,23,42,0.9)"; g.lineWidth = lw * 0.5; g.beginPath(); g.arc(cx, cy, lw * 1.3, 0, 6.3); g.stroke(); g.fill(); g.restore();
    }
    // the two source points themselves, so the marker can be judged against what it was drawn from: A red, B white.
    // DEBUG ONLY, OFF BY DEFAULT (his ruling): the diagnostic exists, the drawn surface does not change. Add ?markerdebug to
    // the URL to see the crosses. The dump below is data and draws nothing, so it stays on.
    const debugCrosses = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("markerdebug");
    for (const m of debugCrosses ? (mlog as { A: { x: number; y: number }; B: { x: number; y: number } }[]) : []) {
      for (const [q, col] of [[m.A, "rgba(248,113,113,1)"], [m.B, "rgba(255,255,255,1)"]] as [{ x: number; y: number }, string][]) {
        g.save(); g.strokeStyle = col; g.lineWidth = lw * 0.7; g.beginPath(); g.moveTo(q.x - lw * 2.2, q.y); g.lineTo(q.x + lw * 2.2, q.y); g.moveTo(q.x, q.y - lw * 2.2); g.lineTo(q.x, q.y + lw * 2.2); g.stroke(); g.restore();
      }
    }
    if (typeof window !== "undefined") (window as unknown as { __luminaMarkers?: unknown }).__luminaMarkers = { runId, space, contours: tc.map((t) => ({ fdi: t.fdi, nPts: t.pts.length, wPx: +t.wPx.toFixed(2) })), markers: mlog };
    // DIAGNOSTIC ONLY, NOTHING IS DRAWN FROM THIS: the same pairing run over every traced contour, including the ones the
    // refusal removed from the layer above. It answers "what would a build without the withheld filter have drawn", which is
    // how a marker seen on an older build is checked against this one. No path, arc or label is drawn from this block.
    const all = tracedContours(d);
    const ordAll = [...all].sort((a, b) => Math.min(...a.pts.map((q) => q.x)) - Math.min(...b.pts.map((q) => q.x)));
    const mAll: unknown[] = [];
    for (let i = 0; i + 1 < ordAll.length; i++) {
      const A = ordAll[i].pts.reduce((m, q) => (q.x > m.x ? q : m)), B = ordAll[i + 1].pts.reduce((m, q) => (q.x < m.x ? q : m));
      mAll.push({ i, left: ordAll[i].fdi, right: ordAll[i + 1].fdi, leftMaxX: +Math.max(...ordAll[i].pts.map((q) => q.x)).toFixed(2), rightMinX: +Math.min(...ordAll[i + 1].pts.map((q) => q.x)).toFixed(2), leftMinX: +Math.min(...ordAll[i].pts.map((q) => q.x)).toFixed(2), rightMaxX: +Math.max(...ordAll[i + 1].pts.map((q) => q.x)).toFixed(2), A: { x: +A.x.toFixed(2), y: +A.y.toFixed(2) }, B: { x: +B.x.toFixed(2), y: +B.y.toFixed(2) }, gapPx: +(B.x - A.x).toFixed(2), cx: +((A.x + B.x) / 2).toFixed(2), cy: +((A.y + B.y) / 2).toFixed(2), drawnInThisBuild: !isWithheld(ordAll[i].fdi) && !isWithheld(ordAll[i + 1].fdi) });
    }
    if (typeof window !== "undefined") (window as unknown as { __luminaMarkersAll?: unknown }).__luminaMarkersAll = { runId, contours: all.map((t) => ({ fdi: t.fdi, nPts: t.pts.length, wPx: +t.wPx.toFixed(2), minX: +Math.min(...t.pts.map((q) => q.x)).toFixed(2), maxX: +Math.max(...t.pts.map((q) => q.x)).toFixed(2), minY: +Math.min(...t.pts.map((q) => q.y)).toFixed(2), maxY: +Math.max(...t.pts.map((q) => q.y)).toFixed(2) })), markers: mAll };
  }
  const lf = Math.max(4.5, Math.min(fs * 0.95, (tc.length ? Math.min(...tc.map((t) => t.wPx)) : fs * 4) * 0.3));
  g.save(); g.font = `600 ${lf}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  for (const t of tc) {
    if (clipped(t.pts)) continue;
    const cx = t.pts.reduce((u, q) => u + q.x, 0) / t.pts.length, cy = t.pts.reduce((u, q) => u + q.y, 0) / t.pts.length, txt = d.scaleTag === "calibrated" ? `${(t.wPx * d.mmPerPx).toFixed(1)} mm` : "";
    g.strokeStyle = "rgba(15,23,42,0.85)"; g.lineWidth = lf * 0.3; g.strokeText(txt, cx, cy); g.fillStyle = "#fff"; g.fillText(txt, cx, cy);
    // FDI tooth number (by position from the midline, not read from the photo), just above the contour
    const top = Math.min(...t.pts.map((q) => q.y)), tx = t.pts.reduce((u, q) => u + q.x, 0) / t.pts.length;
    g.strokeStyle = "rgba(15,23,42,0.85)"; g.lineWidth = lf * 0.3; g.strokeText(String(t.fdi), tx, top - lf * 0.9); g.fillStyle = "rgba(253,224,71,1)"; g.fillText(String(t.fdi), tx, top - lf * 0.9);
  }
  g.restore();
}

/** Add/reduce map: where the ideal outline lies outside the photographed tooth (green, material to add) and where the tooth lies outside the ideal (red, to reduce). Planning aid on estimated outlines, not a prescription. */
function drawAddReduce(g: G, d: AutoDesign, sw: number, sh: number, lw: number, toothPath: (poly: Pt[]) => () => void, halo: (draw: () => void, color: string, w: number, dash?: number[]) => void) {
  const tc = tracedContours(d);
  const mk = () => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(sw)); c.height = Math.max(1, Math.round(sh)); return c; };
  const sc = mk().width / sw;
  for (const t of d.teeth) {
    const r = tc.find((x) => x.fdi === t.fdi);
    if (!r) continue;
    const fill = (c: HTMLCanvasElement, poly: Pt[]) => { const q = c.getContext("2d")!; q.scale(sc, sc); q.fillStyle = "#000"; q.beginPath(); q.moveTo(poly[0].x, poly[0].y); for (const s of smoothSegments(poly)) q.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); q.closePath(); q.fill(); return q; };
    const part = (a: Pt[], b: Pt[], color: string) => {
      const c = mk(); const q = fill(c, a); q.globalCompositeOperation = "destination-out"; q.fillStyle = "#000"; q.beginPath(); q.moveTo(b[0].x, b[0].y); for (const s of smoothSegments(b)) q.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); q.closePath(); q.fill();
      const o = mk(); const oq = o.getContext("2d")!; oq.drawImage(c, 0, 0); oq.globalCompositeOperation = "source-in"; oq.fillStyle = color; oq.fillRect(0, 0, o.width, o.height);
      g.drawImage(o, 0, 0, sw, sh);
    };
    part(t.poly, r.pts, "rgba(34,197,94,0.55)");
    part(r.pts, t.poly, "rgba(239,68,68,0.55)");
  }
  for (const t of tc) halo(toothPath(t.pts), "rgba(253,224,71,0.9)", lw * 0.5);
  for (const t of d.teeth) halo(toothPath(t.poly), "rgba(255,255,255,0.95)", lw * 0.5, [lw * 2, lw * 1.5]);
}

/** Display-only outline fullness for the clean layer, percent grown about each tooth centre (3 = the long-standing default). Does not touch any measurement. */
type Pt0 = { x: number; y: number };
let manualContours: Pt0[][] | null = null;
/** The dentist's hand-edited outlines (from the Trace step). Used in the default view in place of the automatic outline of the same tooth. */
export function setManualContours(c: Pt0[][] | null): void { manualContours = c && c.length ? c : null; if (typeof window !== "undefined") window.dispatchEvent(new Event("lumina-manual")); }
/** Fewest points an extra contour needs before it is drawn as a tooth: a coarse trace is a blob, not an outline. */
const EXTRA_MIN_PTS = 24;
/** How far the outline runs past the biting edge, share of the crown height. His reference plates draw the line on the
 * edge itself, so this is 0: the 0.05 that was here put every outline visibly below the tooth on his own plate. */
const EDGE_PAST = 0;
/** How much of the crown's width the drawn outline keeps, per side. The mask runs a little wider than the tooth - a soft
 * edge and a shadow sit inside it - and his plates draw the line inside that edge, so the outline is pulled in by 4% of
 * the width on each side. Drawing only: no measurement reads this. */
const DRAW_INSET = 0.92;
let manualAdds: Pt0[][] = [];
/** Outlines the dentist added by hand for a tooth the finder missed. Drawn dashed (an estimate), never counted in any measurement. */
export function setManualAdds(c: Pt0[][]): void { manualAdds = c; if (typeof window !== "undefined") window.dispatchEvent(new Event("lumina-manual")); }
let cleanIdeal = false;
/** Crown-model outlines (OFF until it is verified visually against the references and the PDF export): the clean outline is drawn from a fitted crown instead of a spline through the raw
 * mask, which turned crowns into pointed balloons wherever the mask was deformed by a dark gap or a merged neighbour.
 * Set false to fall back to the spline. */
let cleanCrown = true;
export function getCleanCrown(): boolean { return cleanCrown; }
export function setCleanCrown(v: boolean): void { cleanCrown = v; }
export function getCleanIdeal(): boolean { return cleanIdeal; }
export function setCleanIdeal(v: boolean): void { cleanIdeal = v; }
let cleanFullnessPct = 3;
export function getCleanFullness(): number { return cleanFullnessPct; }
export function setCleanFullness(v: number): void { cleanFullnessPct = Math.max(0, Math.min(12, Number.isFinite(v) ? v : 3)); }

/** Closed polygon drawn as a quadratic through each vertex, so every joint is cut by half a segment. That rounds the
 * incisal corners and the cervical corners of the crown polygon - the references have no sharp corner anywhere - while
 * the sides and the incisal edge stay where the crown model put them (the curve cuts inside by well under a pixel at
 * this point density). Straight lineTo left every joint as a visible corner at 25-35 px crown widths. */
function polyPath(g: G, poly: Pt[]): () => void {
  return () => {
    const n = poly.length;
    if (n < 3) return;
    const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const m0 = mid(poly[0], poly[1]);
    g.beginPath(); g.moveTo(m0.x, m0.y);
    for (let i = 1; i <= n; i++) { const p = poly[i % n], q = mid(p, poly[(i + 1) % n]); g.quadraticCurveTo(p.x, p.y, q.x, q.y); }
    g.closePath();
  };
}

/**
 * Which of his manual contours belongs to this traced outline, and whether anything belongs to it at all.
 *
 * The rule, unchanged since it was first written and now testable without a canvas: the manual contour with the nearest
 * centroid wins, and only when it sits nearer than `guard` times the traced outline's width. Exported so
 * script/test-manual-attach.ts can state what it does and what it cannot do, without a design being drawn.
 *
 * What it cannot do, and this is why it is being replaced: it has no identity. Two neighbouring anteriors are closer to each
 * other than half a tooth width, so a line can attach to the wrong tooth, and a line with no outline near it is attached to
 * nothing and disappears without a word. `attached: null` is that second case, named rather than silent.
 */
export function attachManual(pts: Pt[], manuals: Pt[][], guard = 0.5): { pts: Pt[]; attached: Pt[] | null; distance: number } {
  const cen = (a: Pt[]) => ({ x: a.reduce((u, q) => u + q.x, 0) / a.length, y: a.reduce((u, q) => u + q.y, 0) / a.length });
  const c0 = cen(pts), wd = Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
  let best: Pt[] | null = null, bd = Infinity;
  for (const m of manuals) { const c1 = cen(m), dd = Math.hypot(c1.x - c0.x, c1.y - c0.y); if (dd < bd) { bd = dd; best = m; } }
  const wins = !!best && bd < guard * wd;
  return { pts: wins ? best! : pts, attached: wins ? best : null, distance: bd };
}

/**
 * Identity first: which of his lines belongs to the traced outline with this FDI.
 *
 * This is the replacement for the nearest-centroid rule, and it answers a question geometry cannot: two neighbouring anteriors
 * are closer than half a tooth width, so `attachManual` can put a line on either of them, and a line drawn on a tooth the
 * finder missed belongs to none. Here the line carries the FDI of the tooth it was drawn on, so:
 *
 *   attached   exactly one line carries that FDI: it is his line for this tooth
 *   none       no line carries it: nothing is attached, and the caller must say so rather than fall back to geometry
 *   ambiguous  more than one line carries it: nothing is attached, and the caller must say which lines are competing
 *   stale      the row has no tooth with that FDI (after a delete, or before a renumber): attached to nothing
 *
 * There is deliberately no geometric fallback. A fallback is how a guess reaches the report as a tooth.
 */
export function attachByIdentity(
  manuals: { pts: Pt[]; fdi: number | null }[],
  fdi: number,
  /** the FDUIs the row actually has; when given, a line carrying one that is not in the row is stale, not attached */
  rowFdis: number[] | null = null,
): { pts: Pt[] | null; reason: "attached" | "none" | "ambiguous" | "stale"; count: number } {
  // A line can carry an FDI the row no longer has, after a delete or before a renumber: that must never come back as
  // attached to a tooth that does not exist.
  if (rowFdis && !rowFdis.includes(fdi)) return { pts: null, reason: "stale", count: 0 };
  const hits = manuals.filter((m) => m.fdi === fdi);
  if (hits.length === 1) return { pts: hits[0].pts, reason: "attached", count: 1 };
  return { pts: null, reason: hits.length === 0 ? "none" : "ambiguous", count: hits.length };
}

/**
 * Renumber after a tooth is added to the row, whether by insert or by split: both add one tooth at `at`.
 *
 * FDI numbers a quadrant from the midline outward, so a tooth added at `at` pushes the teeth outward of it one place further
 * from the midline, which is +1 on the same side only. A line that was drawn on one of those teeth must be renumbered in the
 * same operation, or it goes on pointing at the tooth that used to be there: not a wrong-tooth bug that looks like one, but a
 * line jumping one tooth after the edit he uses most.
 *
 * A tooth pushed past the last slot of its quadrant (x5) has no number left. It comes back null rather than being given a
 * number that belongs to another tooth, and the caller must say which lines that happened to.
 *
 * The same function is applied to the row's numbers and to every line's, so the two cannot drift apart.
 */
export function renumberAfterAdd<T extends number | null>(fdis: T[], at: number): T[] {
  // Which side of the midline the new tooth falls on, read from the tooth next to it rather than assumed: the right quadrant
  // (1x, 4x) runs outward to the left in image order, the left (2x, 3x) outward to the right. Getting this backwards
  // renumbers every line across the midline, which is a worse fault than the one being fixed, so the direction is read.
  const anchor = fdis[at - 1] ?? fdis[at];
  if (anchor === null || anchor === undefined) return fdis.slice();
  const quad = Math.floor(anchor / 10); // FDI quadrant: 1 upper right, 2 upper left, 3 lower left, 4 lower right
  const rightSide = quad === 1 || quad === 4;
  return fdis.map((f, i) => {
    if (f === null) return f;
    if (Math.floor(f / 10) !== quad) return f; // another quadrant keeps its numbers
    const outwardOfInsert = rightSide ? i < at : i >= at;
    if (!outwardOfInsert) return f;
    return (f % 10 >= 5 ? null : f + 1) as T;
  });
}

/** Clean layer: thin outline on each detected tooth (its own traced outline, slightly smoothed and opened 3% about its centre), the midline and the smile arc through the incisal edges. No fills, no numbers. */
function drawClean(g: G, d: AutoDesign, lw: number, toothPath: (poly: Pt[]) => () => void, halo: (draw: () => void, color: string, w: number, dash?: number[]) => void) {
  const tr0 = tracedContours(d).filter((t) => !isWithheld(t.fdi));
  // two centrals that differ by more than 15% in width usually mean one mask is merged with a neighbour or clipped: the wider outline is drawn dashed (uncertain), nothing else changes
  const c1 = tr0.find((t) => t.fdi === 11), c2 = tr0.find((t) => t.fdi === 21);
  const uncertain = c1 && c2 && Math.max(c1.wPx, c2.wPx) / Math.max(1, Math.min(c1.wPx, c2.wPx)) > 1.15 ? (c1.wPx > c2.wPx ? c1 : c2) : null;
  const swapManual = (pts: Pt[]): Pt[] => (manualContours ? attachManual(pts, manualContours).pts : pts);
  // Extra contours are teeth the finder detected outside the front six. Only the ones that sit next to the row are drawn:
  // on his photo the finder also returns one contour out on the cheek, and drawn as an outline it reads as a stray box on
  // the face rather than as a tooth. An extra more than about one tooth-width beyond the row's edge is not drawn at all -
  // it is not counted in any measurement either way, so nothing measured changes.
  const rowXs = d.teeth.flatMap((t) => t.poly.map((q) => q.x));
  const rowW = [...d.teeth.map((t) => { const xs = t.poly.map((q) => q.x); return Math.max(...xs) - Math.min(...xs); })].sort((a, b) => a - b);
  const medW = rowW.length ? rowW[Math.floor(rowW.length / 2)] : 0;
  const nearRow = (pts: Pt[]) => {
    if (!rowXs.length || !(medW > 0)) return true;
    const xs = pts.map((q) => q.x), c = (Math.min(...xs) + Math.max(...xs)) / 2;
    return c > Math.min(...rowXs) - 1.2 * medW && c < Math.max(...rowXs) + 1.2 * medW;
  };
  // An extra contour is only a usable outline when its own trace is dense enough to be a tooth. On his photo the contour
  // beyond the last front tooth traced 16 points against 36-44 on every real tooth, and drawn as a crown it read as a box
  // on the gum. A coarse trace is not drawn; extras are not measured either way, so no number changes.
  const tc = [...tr0.map((t) => ({ pts: swapManual(t.pts), dash: t === uncertain, fdi: t.fdi })), ...d.extra.filter((pts) => pts.length >= EXTRA_MIN_PTS && nearRow(pts)).map((pts) => ({ pts: swapManual(pts), dash: false, fdi: 0 })), ...manualAdds.map((pts) => ({ pts, dash: true, fdi: 0 }))];
  // idealized look (default): a smooth superellipse per tooth, just outside the crown, neighbours meeting at a shared edge
  const ext = tc.map((t) => { const xs = t.pts.map((q) => q.x), ys = t.pts.map((q) => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
  // flat shared contacts (tight mode): neighbours whose gap is under a quarter tooth meet at the middle of the gap
  const ord0 = tc.map((_, i) => i).sort((a, b) => ext[a].x0 + ext[a].x1 - ext[b].x0 - ext[b].x1);
  const xbR: (number | null)[] = tc.map(() => null), xbL: (number | null)[] = tc.map(() => null);
  for (let k = 0; k + 1 < ord0.length; k++) { const A = ext[ord0[k]], B = ext[ord0[k + 1]]; const gap = B.x0 - A.x1; if (gap < 0.25 * Math.min(A.x1 - A.x0, B.x1 - B.x0)) { const m = (A.x1 + B.x0) / 2; xbR[ord0[k]] = m; xbL[ord0[k + 1]] = m; } }
  if (cleanIdeal) {
    const ord = tc.map((_, i) => i).sort((a, b) => ext[a].x0 + ext[a].x1 - ext[b].x0 - ext[b].x1);
    for (let k = 0; k + 1 < ord.length; k++) { const a = ext[ord[k]], b = ext[ord[k + 1]]; const gap = b.x0 - a.x1; if (gap < 0.25 * Math.min(a.x1 - a.x0, b.x1 - b.x0)) { const m = (a.x1 + b.x0) / 2; a.x1 = m; b.x0 = m; } }
  }
  const WHLOG = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("whlog");
  if (WHLOG) console.log(`EXTRAS n=${d.extra.length} pts=${d.extra.map((q) => q.length).join(",")}`);
  if (WHLOG) for (let ti = 0; ti < tc.length; ti++) {
    const q = tc[ti].pts, xs = q.map((v) => v.x), ys = q.map((v) => v.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    console.log(`OUTL i=${ti} fdi=${tc[ti].fdi} n=${q.length} x0=${Math.min(...xs).toFixed(0)} x1=${Math.max(...xs).toFixed(0)} y0=${Math.min(...ys).toFixed(0)} y1=${Math.max(...ys).toFixed(0)} w=${w.toFixed(0)} h=${h.toFixed(0)} wh=${(w / h).toFixed(2)}`);
  }
  for (let ti = 0; ti < tc.length; ti++) {
    const t = tc[ti];
    if (cleanIdeal) {
      const e = ext[ti], ecx = (e.x0 + e.x1) / 2, ecy = (e.y0 + e.y1) / 2, rx = (e.x1 - e.x0) / 2, ry = (e.y1 - e.y0) / 2 * 1.04;
      const ncp = t.pts.length; let sxx = 0, syy = 0, sxy = 0; for (const q of t.pts) { sxx += (q.x - ecx) ** 2; syy += (q.y - ecy) ** 2; sxy += (q.x - ecx) * (q.y - ecy); }
      let th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ax = Math.cos(th), ay = Math.sin(th); if (ay < 0) { ax = -ax; ay = -ay; }
      const lim = 6 * Math.PI / 180, tt = ncp ? Math.max(-lim, Math.min(lim, Math.atan2(ax, ay))) : 0, co = Math.cos(tt), si = Math.sin(tt);
      const N = 2.6, dense: Pt[] = [];
      for (let i = 0; i < 72; i++) { const a = (i / 72) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a); const ux = Math.sign(c) * Math.abs(c) ** (2 / N) * rx, uy = Math.sign(sn) * Math.abs(sn) ** (2 / N) * ry; dense.push({ x: ecx + ux * co + uy * si, y: ecy - ux * si + uy * co }); }
      halo(() => { g.beginPath(); g.moveTo(dense[0].x, dense[0].y); for (let i = 1; i < dense.length; i++) g.lineTo(dense[i].x, dense[i].y); g.closePath(); }, "rgba(255,255,255,0.97)", lw * 0.9, t.dash ? [lw * 2, lw * 1.6] : []);
      halo(() => { g.beginPath(); g.moveTo(ecx - si * ry * 1.15, ecy - co * ry * 1.15); g.lineTo(ecx + si * ry * 1.15, ecy + co * ry * 1.15); }, "rgba(255,255,255,0.85)", lw * 0.45);
      continue;
    }
    const n = t.pts.length, cx = t.pts.reduce((a, q) => a + q.x, 0) / n, cy = t.pts.reduce((a, q) => a + q.y, 0) / n;
    // light smoothing passes (1-2-1 kernel, 3 times) then a closed Catmull-Rom spline: removes mask staircase without moving the outline more than about 1 px
    let sm = t.pts;
    {
      const e = ext[ti], wT = e.x1 - e.x0, band = 0.25 * wT;
      sm = sm.map((q) => {
        let x = q.x;
        const bR = xbR[ti], bL = xbL[ti];
        if (bR !== null) { const w = Math.max(0, Math.min(1, (q.x - (e.x1 - band)) / band)); x = x + (bR - e.x1) * w; }
        if (bL !== null) { const w = Math.max(0, Math.min(1, ((e.x0 + band) - q.x) / band)); x = x + (bL - e.x0) * w; }
        if (bR !== null) x = Math.min(x, bR);
        if (bL !== null) x = Math.max(x, bL);
        // reference style: the outline runs a little past the biting edge (about 5% of the crown height, fading in over the lower half)
        const hh0 = e.y1 - e.y0, w2 = Math.max(0, Math.min(1, (q.y - (e.y0 + 0.5 * hh0)) / (0.5 * hh0)));
        return { x, y: q.y + EDGE_PAST * hh0 * w2 };
      });
    }
    for (let k = 0; k < (ti === 0 || ti === tc.length - 1 ? 7 : 3); k++) { const src = sm; sm = src.map((q, i) => { const a = src[(i + n - 1) % n], b = src[(i + 1) % n]; return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4 }; }); }
    const dense: Pt[] = [];
    for (let i = 0; i < n; i++) { const p0 = sm[(i + n - 1) % n], p1 = sm[i], p2 = sm[(i + 1) % n], p3 = sm[(i + 2) % n]; for (let u = 0; u < 4; u++) { const s = u / 4, s2 = s * s, s3 = s2 * s; dense.push({ x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * s + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * s2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * s3), y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * s + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * s2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * s3) }); } }
    const big = dense.map((q) => ({ x: q.x, y: cy + (q.y - cy) * (1 + cleanFullnessPct / 100) }));
    // crown model: position, width, height and tilt come from the mask; the outline itself is a crown. Manual contours
    // are the operator's own drawing and are never replaced.
    const crownFit = cleanCrown && !manualContours ? fitCrown(big, (d.angle * 180) / Math.PI) : null;
    if (crownFit) {
      const fdi = t.fdi ?? 0;
      const kind: CrownKind = fdi % 10 === 3 ? "canine" : fdi % 10 === 2 ? "lateral" : "central";
      // a mask can run up into the gum, which draws a crown taller than the tooth and is what made 23 read as tall on his
      // test card. Where the real gum margin was found for this tooth, the crown stops at it instead of at the mask top.
      const gumPt = fdi ? d.teeth.find((x) => x.fdi === fdi)?.gumReal : undefined;
      if (gumPt) {
        const topY = crownFit.cy - crownFit.h / 2, bottomY = crownFit.cy + crownFit.h / 2;
        if (gumPt.y > topY) {
          // the biting edge stays where the mask put it and the top comes down to the margin; shrinking about the centre
          // would both leave the crown starting above the gum and lift its edge off the tooth
          const hNew = Math.max(0.6 * crownFit.h, crownFit.h - (gumPt.y - topY));
          crownFit.cy = bottomY - hNew / 2; crownFit.h = hNew;
        }
      }
      // anchor the biting edge to the design's own detected incisal edge: a mask that stops short of the edge would
      // otherwise lift the whole crown off the tooth
      // NOTE: anchoring the bottom to the design's detected incisal edge was tried and reverted: on a tooth whose mask
      // runs long into the gum the anchor lifted the crown off the photo (Mohamed's 2nd tooth). The mask's own box keeps
      // every crown on its tooth; the remaining offset is the gum margin, which the references draw too.
      // flat shared contacts: where the neighbours' masks nearly touch, both crowns meet on the middle of that gap, so
      // the row reads as touching teeth instead of a string of separate boxes (the references all show shared contacts)
      const lft = xbL[ti] !== null ? xbL[ti]! : crownFit.cx - crownFit.w / 2;
      const rgt = xbR[ti] !== null ? xbR[ti]! : crownFit.cx + crownFit.w / 2;
      if (xbL[ti] !== null || xbR[ti] !== null) {
        const wNew = Math.max(2, rgt - lft);
        // The contact span is where the outline should end: his plates draw the crown from contact to contact, while the
        // mask's own box runs a little wider (shadow and a soft edge are inside it). The crown keeps the contact span as
        // long as that is not more than a third of the detected width, which is the point where a boundary would be
        // moving the crown rather than trimming it.
        if (WHLOG) console.log(`SPAN fdi=${fdi} maskW=${crownFit.w.toFixed(1)} span=${wNew.toFixed(1)} d=${(wNew - crownFit.w).toFixed(1)}`);
        if (Math.abs(wNew - crownFit.w) < 0.33 * crownFit.w) { crownFit.cx = (lft + rgt) / 2; crownFit.w = wNew; }
      }
      // central proportion: the mask's own width-to-height ratio is pulled inside the range a central can be, keeping the
      // biting edge and the contact width; see clampCrownRatio. Off by a flag so it can be compared against the plain fit.
      // only a maxillary central incisor is held to that proportion: the kind above falls back to "central" for every
      // tooth that is not a lateral or a canine, and clamping a premolar or a molar to an incisor's ratio drew crowns
      // taller than their teeth (his own photo, build 15a4ea5)
      if (CROWN_WH_CLAMP_ON && (fdi === 11 || fdi === 21)) {
        const r0 = crownFit.w / crownFit.h;
        if (clampCrownRatio(crownFit, kind)) {
          const r1 = crownFit.w / crownFit.h;
          if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("whlog")) {
            console.log(`WHCLAMP fdi=${fdi} ${r0.toFixed(2)} -> ${r1.toFixed(2)} w=${crownFit.w.toFixed(1)} h=${crownFit.h.toFixed(1)}`);
          }
        }
      }
      // the outline follows the mask's own silhouette where the mask is a plausible single crown, so it hugs the tooth
      // and meets its neighbour at the contact; the fitted crown polygon is the fallback for a merged or ragged mask
      // NOTE: following the mask silhouette directly was tried and is OFF: at 25 px crown widths the masks are too
      // small and too noisy for it, and the outlines came out as rounded blobs that lost the flat incisal edge and the
      // parallel sides the references show (Mohamed's own photo, build 6f8cb56). The crown polygon is the better shape
      // at this pixel budget; the silhouette code stays for masks that are large enough to test it on.
      const sil = CROWN_SILHOUETTE_ON ? crownSilhouette(big, { left: xbL[ti], right: xbR[ti] }) : null;
      if (sil) halo(toothPath(sil), "rgba(255,255,255,0.97)", lw * 1.0, t.dash ? [lw * 2, lw * 1.6] : []);
      else {
        // per-tooth proportions: where this mask is widest and how wide its incisal band is, so a worn central and a
        // long lateral do not get the same template. Clamped inside crownProportions.
        const cp0 = crownPoly(crownFit, kind, 10, crownProportions(big) ?? undefined).map((q) => ({ x: crownFit!.cx + (q.x - crownFit!.cx) * DRAW_INSET, y: q.y }));
        // the references let neighbouring outlines cross a little at the contact, so the row reads as one drawing instead
        // of six boxes with the photo's own tooth gap showing between them; the facing side stretches by this share of
        // the crown's half-width, and only where a contact was found
        const OVERLAP = 0.14;
        const cp = (xbL[ti] !== null || xbR[ti] !== null)
          ? cp0.map((q) => {
              const half = crownFit!.w / 2;
              if (q.x > crownFit!.cx && xbR[ti] !== null) return { x: crownFit!.cx + (q.x - crownFit!.cx) * (1 + OVERLAP), y: q.y };
              if (q.x < crownFit!.cx && xbL[ti] !== null) return { x: crownFit!.cx - (crownFit!.cx - q.x) * (1 + OVERLAP), y: q.y };
              return q;
            })
          : cp0;
        halo(polyPath(g, cp), "rgba(255,255,255,0.97)", lw * 0.75, t.dash ? [lw * 2, lw * 1.6] : []);
      }
    } else {
      halo(toothPath(big), "rgba(255,255,255,0.97)", lw * 0.75, t.dash ? [lw * 2, lw * 1.6] : []);
    }
    // no per-tooth axis line in this layer: the reference look is the outlines, the midline and the incisal arc.
    // At 25 px tooth widths a line inside every crown is the clutter the references do not have. The axis stays in the
    // proposal and traced layers, where it is the thing being judged.
  }
  // the incisal plane line is skipped here: the arc already carries that information, and two near-parallel lines
  // crossing the crowns is the clutter the references do not have. It stays in the proposal and traced layers.

  halo(() => { g.beginPath(); g.moveTo(d.midline[0].x, d.midline[0].y); g.lineTo(d.midline[1].x, d.midline[1].y); }, "rgba(252,211,77,0.95)", lw * 0.65);
  const ec = d.edgeCurve;
  if (ec && ec.length > 2) halo(() => { g.beginPath(); g.moveTo(ec[0].x, ec[0].y); for (let i = 1; i < ec.length; i++) g.lineTo(ec[i].x, ec[i].y); }, "rgba(252,211,77,0.95)", lw * 0.65);
}

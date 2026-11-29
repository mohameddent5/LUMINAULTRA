import type { AutoDesign } from "./autoDesign";
import { smoothSegments, openSegments } from "./designExport";

type G = CanvasRenderingContext2D;

/** Full-size photo with the proposed design drawn on it, kept up to date by the Design tab; the saved image and the PDF report use it. */
export const designExport: { canvas: HTMLCanvasElement | null; crop: { sx: number; sy: number; sw: number; sh: number } | null } = { canvas: null, crop: null };

/**
 * Designer-style overlay for the proposed design: thin consistent strokes with a soft dark halo so they read on any photo,
 * tooth outlines, midline, incisal plane, smile arc (through the incisal edges), gum zenith line, RED proportion guides and label chips.
 * Drawn in photo pixel coordinates (the caller applies the crop and scale transform). lw is the base stroke width in photo pixels.
 */
export function drawDesignOverlay(g: G, d: AutoDesign, sw: number, sh: number, lw: number, showReal = false) {
  const halo = (draw: () => void, color: string, w: number, dash: number[] = []) => {
    g.save(); g.lineJoin = "round"; g.lineCap = "round"; g.setLineDash(dash);
    g.strokeStyle = "rgba(15,23,42,0.45)"; g.lineWidth = w + lw * 1.6; draw(); g.stroke();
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
  const ux = Math.cos(d.angle), uy = Math.sin(d.angle);
  const bb = d.bbox, bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0;
  // tooth fills (very faint) and outlines
  for (const t of d.teeth) { toothPath(t.poly)(); g.fillStyle = "rgba(255,255,255,0.07)"; g.fill(); }
  const sorted = [...d.teeth].sort((a, b) => a.zenith.x - b.zenith.x);
  const topY = bb.y0 - bh * 0.18;
  // incisal plane (design) across the smile
  const far = bw * 0.85, cx = (bb.x0 + bb.x1) / 2;
  const planeY = d.origin.y;
  void planeY;
  halo(line({ x: d.origin.x - ux * far, y: d.origin.y - uy * far }, { x: d.origin.x + ux * far, y: d.origin.y + uy * far }), "rgba(56,189,248,0.9)", lw * 0.8);
  if (d.gumShown) {
  // soft gum tint above the scalloped line so the gingival contour reads as a shape
  g.save(); g.beginPath(); g.moveTo(d.gumCurve[0].x, d.gumCurve[0].y); for (const s of openSegments(d.gumCurve)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y);
  const gl = d.gumCurve[d.gumCurve.length - 1], gf = d.gumCurve[0]; g.lineTo(gl.x, gl.y - bh * 0.3); g.lineTo(gf.x, gf.y - bh * 0.3); g.closePath(); g.fillStyle = "rgba(244,114,182,0.16)"; g.fill(); g.restore();
  // gum zenith line (soft) and zeniths
  halo(() => { g.beginPath(); g.moveTo(d.gumCurve[0].x, d.gumCurve[0].y); for (const s of openSegments(d.gumCurve)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); }, "rgba(244,114,182,0.95)", lw * 0.7);
  g.fillStyle = "rgba(244,114,182,1)"; for (const p of d.gum) { g.beginPath(); g.arc(p.x, p.y, lw * 0.9, 0, 6.3); g.fill(); }
  }
  // the incisal curve: one continuous smooth line along the incisal edges (consonant-style arc), drawn behind the tooth outlines
  halo(() => { g.beginPath(); g.moveTo(d.edgeCurve[0].x, d.edgeCurve[0].y); for (const p of d.edgeCurve) g.lineTo(p.x, p.y); }, "rgba(167,243,208,0.95)", lw * 0.8);
  if (d.idealCurve) halo(() => { const c = d.idealCurve!; g.beginPath(); g.moveTo(c[0].x, c[0].y); for (const p of c) g.lineTo(p.x, p.y); }, "rgba(253,224,71,0.95)", lw * 0.7, [lw * 3, lw * 2.4]);
  const arc = sorted.map((t) => t.edge);
  // tooth outlines on top. Real mask contours only when the gum margin is hidden by the lip (the full-height ideal arch would float over the lip); with the gum visible the ideal outline is kept, as before.
  for (const t of d.teeth) {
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
  for (const t of d.teeth) halo(line(t.edge, t.zenith), "rgba(255,255,255,0.55)", lw * 0.4, [lw * 2, lw * 2.2]);
  // per-tooth width labels: sized to the teeth (never larger than a third of a tooth width), nudged up or down when two would touch, dropped when there is no free spot
  {
    const tw = d.teeth.map((t) => { const xs = t.poly.map((q) => q.x); return Math.max(...xs) - Math.min(...xs); }).sort((p, q) => p - q);
    const medW = tw[Math.floor(tw.length / 2)] || fs * 4;
    const lf = Math.max(4.5, Math.min(fs * 0.95, medW * 0.3));
    g.save(); g.font = `600 ${lf}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const order = [...d.teeth].sort((p, q) => p.zenith.x - q.zenith.x);
    for (const t of order) {
      const cr = !d.gumShown && t.real ? { x: t.real.reduce((a2, q) => a2 + q.x, 0) / t.real.length, y: t.real.reduce((a2, q) => a2 + q.y, 0) / t.real.length } : null;
      const x = cr ? cr.x : t.zenith.x, y0 = cr ? cr.y : t.zenith.y - lf * 1.1, txt = t.wMm.toFixed(1);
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
  // one compact callout for the central proportion, left of the smile
  const c = d.teeth.find((t) => t.name.startsWith("Central"));
  if (c) chip(`W/H ${(c.wh * 100).toFixed(0)}%`, bb.x0, c.zenith.y - fs * 3.2, "left");
  void ux; void uy; void topY; void cx; void arc;
}

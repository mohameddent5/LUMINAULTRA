import type { AutoDesign } from "./autoDesign";
import { smoothSegments, openSegments } from "./designExport";

type G = CanvasRenderingContext2D;

/**
 * Designer-style overlay for the proposed design: thin consistent strokes with a soft dark halo so they read on any photo,
 * tooth outlines, midline, incisal plane, smile arc (through the incisal edges), gum zenith line, RED proportion guides and label chips.
 * Drawn in photo pixel coordinates (the caller applies the crop and scale transform). lw is the base stroke width in photo pixels.
 */
export function drawDesignOverlay(g: G, d: AutoDesign, sw: number, sh: number, lw: number) {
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
  for (const t of d.teeth) { toothPath(t.poly)(); g.fillStyle = "rgba(255,255,255,0.10)"; g.fill(); }
  // RED proportion guides: hairlines at the tooth boundaries, from above the zeniths to below the edges
  const xs = new Set<number>();
  for (const t of d.teeth) for (const p of t.poly) xs.add(Math.round(p.x));
  const topY = bb.y0 - bh * 0.18, botY = bb.y1 + bh * 0.12;
  const edges: { x: number }[] = [];
  const sorted = [...d.teeth].sort((a, b) => a.zenith.x - b.zenith.x);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i].poly.reduce((m, p) => (p.x > m ? p.x : m), -1e9), b = sorted[i + 1].poly.reduce((m, p) => (p.x < m ? p.x : m), 1e9);
    edges.push({ x: (a + b) / 2 });
  }
  const outerL = sorted[0].poly.reduce((m, p) => (p.x < m ? p.x : m), 1e9), outerR = sorted[sorted.length - 1].poly.reduce((m, p) => (p.x > m ? p.x : m), -1e9);
  for (const e of [{ x: outerL }, ...edges, { x: outerR }]) halo(line({ x: e.x, y: topY }, { x: e.x, y: botY }), "rgba(255,255,255,0.45)", lw * 0.55, [lw * 3, lw * 3]);
  // incisal plane (design) across the smile
  const far = bw * 0.85, cx = (bb.x0 + bb.x1) / 2;
  const planeY = d.origin.y;
  void planeY;
  halo(line({ x: d.origin.x - ux * far, y: d.origin.y - uy * far }, { x: d.origin.x + ux * far, y: d.origin.y + uy * far }), "rgba(56,189,248,0.9)", lw * 0.8);
  // gum zenith line (soft) and zeniths
  halo(() => { g.beginPath(); g.moveTo(d.gumCurve[0].x, d.gumCurve[0].y); for (const s of openSegments(d.gumCurve)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); }, "rgba(244,114,182,0.9)", lw * 0.9);
  g.fillStyle = "rgba(244,114,182,1)"; for (const p of d.gum) { g.beginPath(); g.arc(p.x, p.y, lw * 1.2, 0, 6.3); g.fill(); }
  // smile arc through the incisal edge midpoints
  const arc = sorted.map((t) => t.edge);
  if (arc.length > 2) halo(() => { g.beginPath(); g.moveTo(arc[0].x, arc[0].y); for (const s of openSegments(arc)) g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y); }, "rgba(167,243,208,0.95)", lw * 0.8);
  // tooth outlines on top
  for (const t of d.teeth) halo(toothPath(t.poly), "rgba(255,255,255,0.97)", lw * 0.9);
  // midline
  halo(line(d.midline[0], d.midline[1]), "rgba(252,211,77,0.95)", lw * 0.8);
  if (d.tracedPlane) halo(line(d.tracedPlane[0], d.tracedPlane[1]), "rgba(192,132,252,0.95)", lw * 0.8, [lw * 4, lw * 2.5]);
  // one two-line chip per tooth, inside the crown: height on top, width below
  const chip2 = (l1: string, l2: string, x: number, y: number) => {
    g.save(); g.font = `600 ${fs}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    const w = Math.max(g.measureText(l1).width, g.measureText(l2).width) + fs * 0.9, h = fs * 2.7;
    g.fillStyle = "rgba(15,23,42,0.74)"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, fs * 0.7); g.fill();
    g.fillStyle = "#fff"; g.fillText(l1, x, y - fs * 0.62); g.fillStyle = "rgba(186,230,253,1)"; g.fillText(l2, x, y + fs * 0.7); g.restore();
  };
  for (const t of d.teeth) chip2(`H ${t.hMm.toFixed(1)}`, `W ${t.wMm.toFixed(1)}`, t.zenith.x * 0.45 + t.edge.x * 0.55, (t.zenith.y + t.edge.y) / 2);
  // line names, placed in clear space above the smile
  chip("midline", d.midline[0].y < d.midline[1].y ? d.midline[0].x : d.midline[1].x, topY - fs * 0.2);
  chip("incisal plane", d.origin.x + ux * far, d.origin.y + uy * far - fs * 1.2, "right");
  chip("smile arc", arc[0].x - fs * 0.4, arc[0].y + fs * 2.4, "right");
  void cx;
}

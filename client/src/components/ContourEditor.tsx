import { useEffect, useMemo, useRef, useState } from "react";
import { setManualContours } from "@/lib/designDraw";
import { controlPoints, toPolygon, applyEdit, recheckOverlaps, type Pt, type EditLogEntry } from "@/lib/contourEdit";

/**
 * Per-tooth contour editing: drag a control point on a traced outline. The
 * automatic outline stays on screen (dashed), overlap with neighbours is
 * re-checked after every edit and reported, never removed, and every edit is
 * logged with its shift in px. Edits are the dentist's own marks, not findings.
 */
const K = 12;
export function ContourEditor({ src, contours, caseKey, muted, card }: { src: HTMLCanvasElement; contours: Pt[][]; caseKey: string; muted: string; card: string }) {
  const auto = useMemo(() => contours.map((c) => c.slice()).sort((a, b) => Math.min(...a.map((p) => p.x)) - Math.min(...b.map((p) => p.x))), [contours]);
  const [cur, setCur] = useState<Pt[][]>(auto);
  const [log, setLog] = useState<EditLogEntry[]>([]);
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ t: number; i: number } | null>(null);
  const undo = useRef<Pt[][][]>([]);
  useEffect(() => { setCur(auto); setLog([]); undo.current = []; }, [auto, caseKey]);
  const cps = useMemo(() => cur.map((c) => controlPoints(c, K)), [cur]);
  const polys = useMemo(() => cps.map((c) => toPolygon(c)), [cps]);
  const flags = useMemo(() => recheckOverlaps(polys), [polys]);
  useEffect(() => { { const ed = polys.filter((_, t) => cur[t] !== auto[t]); setManualContours(log.length && ed.length ? ed : null); } }, [polys, log.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setManualContours(null), [caseKey]);
  const crop = useMemo(() => {
    const xs = auto.flat().map((q) => q.x), ys = auto.flat().map((q) => q.y);
    if (!xs.length) return { x: 0, y: 0, w: src.width, h: src.height };
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), m = 0.18 * (x1 - x0);
    const x = Math.max(0, Math.floor(x0 - m)), y = Math.max(0, Math.floor(y0 - 1.2 * m)), w = Math.min(src.width, Math.ceil(x1 + m)) - x, h = Math.min(src.height, Math.ceil(y1 + 1.6 * m)) - y;
    return w > 50 && h > 30 ? { x, y, w, h } : { x: 0, y: 0, w: src.width, h: src.height };
  }, [auto, src]);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    c.width = crop.w; c.height = crop.h;
    const g = c.getContext("2d")!; g.translate(-crop.x, -crop.y); g.drawImage(src, 0, 0);
    const lw = Math.max(1.5, crop.w / 600), hr = Math.max(4, crop.w / 190);
    auto.forEach((a) => { g.setLineDash([lw * 3, lw * 3]); g.strokeStyle = "rgba(148,163,184,0.7)"; g.lineWidth = lw; g.beginPath(); toPolygon(controlPoints(a, K)).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke(); });
    g.setLineDash([]);
    polys.forEach((poly, t) => {
      const hot = flags.some((f) => f.a === t || f.b === t);
      g.strokeStyle = hot ? "#fb923c" : "#ffffff"; g.lineWidth = lw * 1.4; g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
      cps[t].forEach((p) => { g.fillStyle = "#38bdf8"; g.strokeStyle = "#0f172a"; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, hr, 0, Math.PI * 2); g.fill(); g.stroke(); });
    });
    c.dataset.state = JSON.stringify({ n: cur.length, flags, edits: log.length });
  }, [src, auto, polys, cps, flags, cur.length, log.length, crop]);
  const pos = (e: React.PointerEvent) => { const c = cv.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width + crop.x, y: ((e.clientY - r.top) / r.height) * c.height + crop.y }; };
  const down = (e: React.PointerEvent) => {
    const p = pos(e), tol = Math.max(10, crop.w / 60); let best: { t: number; i: number; d: number } | null = null;
    cps.forEach((cp, t) => cp.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < tol && (!best || d < best.d)) best = { t, i, d }; }));
    if (best) { drag.current = { t: (best as { t: number }).t, i: (best as { i: number }).i }; undo.current.push(cur); (e.target as Element).setPointerCapture?.(e.pointerId); }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = pos(e); const r = applyEdit(auto[d.t], cur[d.t], d.t, d.i, p, { left: cur[d.t - 1] && toPolygon(controlPoints(cur[d.t - 1], K)), right: cur[d.t + 1] && toPolygon(controlPoints(cur[d.t + 1], K)) }, K);
    setCur((c) => c.map((x, t) => (t === d.t ? r.poly : x)));
    (drag.current as { last?: EditLogEntry }) && ((drag.current as unknown as { last: EditLogEntry }).last = r.entry);
  };
  const up = () => { const d = drag.current as (typeof drag.current & { last?: EditLogEntry }) | null; drag.current = null; if (d && d.last) setLog((l) => [...l, d.last!]); };
  const reset = () => { setCur(auto); undo.current = []; setLog((l) => [...l]); };
  const undoOne = () => { const p = undo.current.pop(); if (p) setCur(p); };
  const worst = log.reduce((m, e) => Math.max(m, e.maxShiftPx), 0);
  return (
    <div className={`rounded-2xl p-5 space-y-3 ${card}`} data-testid="contour-editor">
      <h3 className="font-semibold">Tooth outlines</h3>
      <p className={`${muted} text-sm`}>Drag a blue point to correct an outline. The dashed grey line is the automatic outline. An orange outline overlaps its neighbour; the overlap is reported, not removed.</p>
      <canvas ref={cv} className="w-full h-auto rounded-xl touch-none" data-testid="contour-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <button type="button" className="underline min-h-[44px]" onClick={undoOne} data-testid="contour-undo">Undo</button>
        <button type="button" className="underline min-h-[44px]" onClick={reset} data-testid="contour-reset">Back to automatic</button>
        {log.length > 0 && <span data-testid="contour-adjusted">Adjusted by hand: {log.length} edit{log.length > 1 ? "s" : ""}, largest shift {worst} px</span>}
        {flags.length > 0 && <span data-testid="contour-overlap">Overlap between {flags.map((f) => `teeth ${f.a + 1} and ${f.b + 1} (${Math.round(f.fraction * 100)}%)`).join(", ")}</span>}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { setManualContours, setManualAdds } from "@/lib/designDraw";
import { controlPoints, toPolygon, applyEdit, recheckOverlaps, type Pt, type EditLogEntry } from "@/lib/contourEdit";

/**
 * Per-tooth contour editing: drag a control point on a traced outline. The
 * automatic outline stays on screen (dashed), overlap with neighbours is
 * re-checked after every edit and reported, never removed, and every edit is
 * logged with its shift in px. Edits are the dentist's own marks, not findings.
 */
const K = 12;
/** Corrections are the only real labels the finder can learn from, so every edit is kept on this device and can be
 *  exported by hand. Nothing is uploaded: the store is localStorage and the export is a local file. */
const EDIT_STORE = "outlineEdits";
function saveEdits(entries: EditLogEntry[], caseKey: string): void {
  try {
    const prev = JSON.parse(window.localStorage.getItem(EDIT_STORE) || "[]") as unknown[];
    const rows = entries.map((e) => ({ case: caseKey, at: new Date().toISOString(), ...e }));
    window.localStorage.setItem(EDIT_STORE, JSON.stringify([...prev, ...rows].slice(-2000)));
  } catch { /* private mode or quota: the on-screen log still works */ }
}
function exportEdits(): void {
  try {
    const data = window.localStorage.getItem(EDIT_STORE) || "[]";
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "outline-corrections.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* nothing to export */ }
}
export function ContourEditor({ src, contours, caseKey, muted, card }: { src: HTMLCanvasElement; contours: Pt[][]; caseKey: string; muted: string; card: string }) {
  const auto0 = useMemo(() => contours.map((c) => c.slice()).sort((a, b) => Math.min(...a.map((p) => p.x)) - Math.min(...b.map((p) => p.x))), [contours]);
  const [nL, setNL] = useState(0), [nR, setNR] = useState(0);
  const [addL, setAddL] = useState<Pt[][]>([]), [addR, setAddR] = useState<Pt[][]>([]);
  const auto = useMemo(() => [...addL, ...auto0, ...addR], [auto0, addL, addR]);
  const [cur, setCur] = useState<Pt[][]>(auto0);
  const [log, setLog] = useState<EditLogEntry[]>([]);
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ t: number; i: number } | null>(null);
  const undo = useRef<Pt[][][]>([]);
  useEffect(() => { setAddL([]); setAddR([]); setNL(0); setNR(0); setCur(auto0); setLog([]); undo.current = []; }, [auto0, caseKey]);
  const cps = useMemo(() => cur.map((c) => controlPoints(c, K)), [cur]);
  const polys = useMemo(() => cps.map((c) => toPolygon(c)), [cps]);
  const flags = useMemo(() => recheckOverlaps(polys), [polys]);
  useEffect(() => {
    const ed = polys.filter((_, t) => t >= nL && t < cur.length - nR && cur[t] !== auto[t]);
    setManualContours(log.length && ed.length ? ed : null);
    setManualAdds(polys.filter((_, t) => t < nL || t >= cur.length - nR));
  }, [polys, log.length, nL, nR]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { setManualContours(null); setManualAdds([]); }, [caseKey]);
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
    const p = pos(e), rc = cv.current!.getBoundingClientRect(), tol = Math.max(10, crop.w / 60, 24 * (cv.current!.width / Math.max(1, rc.width))); let best: { t: number; i: number; d: number } | null = null;
    cps.forEach((cp, t) => cp.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < tol && (!best || d < best.d)) best = { t, i, d }; }));
    if (best) { drag.current = { t: (best as { t: number }).t, i: (best as { i: number }).i }; undo.current.push(cur); (e.target as Element).setPointerCapture?.(e.pointerId); }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = pos(e); const r = applyEdit(auto[d.t], cur[d.t], d.t, d.i, p, { left: cur[d.t - 1] && toPolygon(controlPoints(cur[d.t - 1], K)), right: cur[d.t + 1] && toPolygon(controlPoints(cur[d.t + 1], K)) }, K);
    setCur((c) => c.map((x, t) => (t === d.t ? r.poly : x)));
    (drag.current as { last?: EditLogEntry }) && ((drag.current as unknown as { last: EditLogEntry }).last = r.entry);
  };
  const up = () => { const d = drag.current as (typeof drag.current & { last?: EditLogEntry }) | null; drag.current = null; if (d && d.last) { setLog((l) => [...l, d.last!]); saveEdits([d.last], caseKey); } };
  const reset = () => { setAddL([]); setAddR([]); setNL(0); setNR(0); setCur(auto0); undo.current = []; setLog((l) => [...l]); };
  const undoOne = () => { const p = undo.current.pop(); if (p && p.length === cur.length) setCur(p); };
  const addEnd = (side: "L" | "R") => {
    const e = side === "L" ? cur[0] : cur[cur.length - 1]; if (!e || (side === "L" ? nL : nR) >= 2) return;
    const xs = e.map((q) => q.x), ys = e.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0;
    const nw = 0.7 * w, nx1 = side === "L" ? x0 + 0.1 * w : x1 + nw - 0.1 * w, nx0 = nx1 - nw, ny0 = y0 + 0.08 * h, ny1 = y1 - 0.05 * h;
    const poly: Pt[] = Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * Math.PI; return { x: (nx0 + nx1) / 2 + Math.cos(a) * nw / 2, y: (ny0 + ny1) / 2 + Math.sin(a) * (ny1 - ny0) / 2 }; });
    if (side === "L") { setAddL((l) => [poly, ...l]); setNL((n) => n + 1); setCur((c) => [poly, ...c]); } else { setAddR((l) => [...l, poly]); setNR((n) => n + 1); setCur((c) => [...c, poly]); }
    undo.current = [];
  };
  const worst = log.reduce((m, e) => Math.max(m, e.maxShiftPx), 0);
  return (
    <div className={`rounded-2xl p-5 space-y-3 ${card}`} data-testid="contour-editor">
      <h3 className="font-semibold">Tooth outlines</h3>
      <p className={`${muted} text-sm`}>Missed an end tooth? Add one, then drag its points to fit. An added tooth is drawn dashed: it is your estimate, not a finding. Drag a blue point to correct an outline. The dashed grey line is the automatic outline. An orange outline overlaps its neighbour; the overlap is reported, not removed.</p>
      <canvas ref={cv} className="w-full h-auto rounded-xl touch-none" data-testid="contour-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <button type="button" className="underline min-h-[44px]" onClick={undoOne} data-testid="contour-undo">Undo</button>
        <button type="button" className="underline min-h-[44px]" onClick={() => addEnd("L")} data-testid="contour-add-left">Add tooth on left</button>
        <button type="button" className="underline min-h-[44px]" onClick={() => addEnd("R")} data-testid="contour-add-right">Add tooth on right</button>
        <button type="button" className="underline min-h-[44px]" onClick={reset} data-testid="contour-reset">Back to automatic</button>
        {log.length > 0 && <button type="button" className="underline min-h-[44px]" onClick={exportEdits} data-testid="contour-export">Save my corrections</button>}
        {log.length > 0 && <span data-testid="contour-adjusted">Adjusted by hand: {log.length} edit{log.length > 1 ? "s" : ""}, largest shift {worst} px</span>}
        {flags.length > 0 && <span data-testid="contour-overlap">Overlap between {flags.map((f) => `teeth ${f.a + 1} and ${f.b + 1} (${Math.round(f.fraction * 100)}%)`).join(", ")}</span>}
      </div>
    </div>
  );
}

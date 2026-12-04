import { useEffect, useMemo, useRef, useState } from "react";
import { setManualContours, setManualAdds } from "@/lib/designDraw";
import { controlPoints, toPolygon, applyEdit, recheckOverlaps, overlapFraction, pointInPoly, distToPoly, polyArea, type Pt, type EditLogEntry } from "@/lib/contourEdit";
import { samFit } from "@/lib/samClient";

/**
 * Per-tooth contour editing: drag a control point on a traced outline. The
 * automatic outline stays on screen (dashed), overlap with neighbours is
 * re-checked after every edit and reported, never removed, and every edit is
 * logged with its shift in px. Edits are the dentist's own marks, not findings.
 */
const K = 12;
const bboxOf = (p: Pt[]) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
/** On: measured on ex7 and ex10 with a rough user shape (0.7x, shifted), 4 of 7 teeth accepted and those went from a
 *  20.2 px mean outline error to 3.0 px; the 3 refused ones would each have been worse than the user's own shape. */
const REFINE_ON = true;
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
export function ContourEditor({ src, contours, caseKey, muted, card, mouth }: { src: HTMLCanvasElement; contours: Pt[][]; caseKey: string; muted: string; card: string; mouth?: Pt[] | null }) {
  const auto0 = useMemo(() => contours.map((c) => c.slice()).sort((a, b) => Math.min(...a.map((p) => p.x)) - Math.min(...b.map((p) => p.x))), [contours]);
  const [nL, setNL] = useState(0), [nR, setNR] = useState(0);
  const [addL, setAddL] = useState<Pt[][]>([]), [addR, setAddR] = useState<Pt[][]>([]);
  const auto = useMemo(() => [...addL, ...auto0, ...addR], [auto0, addL, addR]);
  const [cur, setCur] = useState<Pt[][]>(auto0);
  const [log, setLog] = useState<EditLogEntry[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [fitted, setFitted] = useState(0);
  const refineSeq = useRef(0);
  const [addMsg, setAddMsg] = useState("");
  const [dragMsg, setDragMsg] = useState("");
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ t: number; i: number; start?: Pt[] } | null>(null);
  const undo = useRef<Pt[][][]>([]);
  useEffect(() => { setAddL([]); setAddR([]); setNL(0); setNR(0); setCur(auto0); setLog([]); undo.current = []; }, [auto0, caseKey]);
  // The user's control points are state: a tooth that was edited keeps them exactly (re-sampling the outline would move the dragged point).
  const ctrl = useRef(new WeakMap<Pt[], Pt[]>());
  const cpOf = (c: Pt[]) => ctrl.current.get(c) ?? controlPoints(c, K);
  const cps = useMemo(() => cur.map((c) => cpOf(c)), [cur]); // eslint-disable-line react-hooks/exhaustive-deps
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
      const hot = flags.some((f) => (f.a === t || f.b === t) && f.fraction > 0.15); // neighbours touching a little at a contact is normal: orange only for a real overlap
      g.strokeStyle = hot ? "#fb923c" : "#ffffff"; g.lineWidth = lw * 1.4; g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
      cps[t].forEach((p) => { g.fillStyle = "#38bdf8"; g.strokeStyle = "#0f172a"; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, hr, 0, Math.PI * 2); g.fill(); g.stroke(); });
    });
    c.dataset.state = JSON.stringify({ mouthPts: mouth ? mouth.length : 0, n: cur.length, flags, edits: log.length, busy: busy !== null, fitted, crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h }, cps: cur.map((t) => { const cp = cpOf(t); return cp.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })); }) });
  }, [src, auto, polys, cps, flags, cur.length, log.length, crop]);
  const pos = (e: React.PointerEvent) => { const c = cv.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width + crop.x, y: ((e.clientY - r.top) / r.height) * c.height + crop.y }; };
  const down = (e: React.PointerEvent) => {
    const p = pos(e), rc = cv.current!.getBoundingClientRect(), tol = Math.max(10, crop.w / 60, 24 * (cv.current!.width / Math.max(1, rc.width))); let best: { t: number; i: number; d: number } | null = null;
    cps.forEach((cp, t) => cp.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < tol && (!best || d < best.d)) best = { t, i, d }; }));
    setDragMsg("");
    if (best) { drag.current = { t: (best as { t: number }).t, i: (best as { i: number }).i, start: cur[(best as { t: number }).t] }; undo.current.push(cur); (e.target as Element).setPointerCapture?.(e.pointerId); }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = pos(e); const r = applyEdit(auto[d.t], cur[d.t], d.t, d.i, p, { left: cur[d.t - 1] && toPolygon(cpOf(cur[d.t - 1])), right: cur[d.t + 1] && toPolygon(cpOf(cur[d.t + 1])) }, K, cpOf(cur[d.t]));
    // A tooth never flips: an edge dragged past the middle of its own tooth, or one that would leave it under 40 percent of its width, is refused and the edge stays where it was.
    {
      const was = cpOf(cur[d.t]), wx = was.map((q) => q.x), nx = r.controlPoints.map((q) => q.x);
      const oldW = Math.max(...wx) - Math.min(...wx), newW = Math.max(...nx) - Math.min(...nx), mid = (Math.max(...wx) + Math.min(...wx)) / 2;
      const wasLeft = was[d.i].x < mid, crossed = wasLeft ? p.x >= mid : p.x <= mid;
      if (crossed || newW < 0.4 * oldW) { setDragMsg("Edge not moved: it cannot cross the middle of its own tooth or make the tooth narrower than 40 percent. Add a tooth instead."); const st0 = d.start; if (st0) setCur((c) => c.map((x, t) => (t === d.t ? st0 : x))); (drag.current as unknown as { last?: EditLogEntry }).last = undefined; return; }
      setDragMsg("");
    }
    ctrl.current.set(r.poly, r.controlPoints);
    setCur((c) => c.map((x, t) => (t === d.t ? r.poly : x)));
    (drag.current as { last?: EditLogEntry; pt?: Pt }) && ((drag.current as unknown as { last: EditLogEntry; pt: Pt }).last = r.entry, (drag.current as unknown as { pt: Pt }).pt = p);
  };
  const up = () => {
    const d = drag.current as (typeof drag.current & { last?: EditLogEntry; pt?: Pt }) | null; drag.current = null;
    if (d && d.last) { setLog((l) => [...l, d.last!]); saveEdits([d.last], caseKey); void refineTooth(d.t, cur[d.t], d.pt); }
  };
  /**
   * After the user adds a tooth or drags a point, ask the finder for the tooth's real edge inside a box around it and
   * keep the result only when it agrees with what the user drew. Anything else keeps the user's own shape. The outline
   * stays the user's edit either way: they put the tooth there.
   */
  const refineTooth = async (t: number, poly: Pt[] | undefined, dragged?: Pt) => {
    if (!REFINE_ON || !poly || !poly.length) return;
    const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), pad = 0.15 * Math.max(w, h);
    const box = { x: x0 - pad, y: y0 - pad, w: w + 2 * pad, h: h + 2 * pad };
    const mine = ++refineSeq.current;
    setBusy(t);
    let r: Awaited<ReturnType<typeof samFit>> = null;
    try { r = await samFit(src, box); } catch { r = null; }
    if (mine !== refineSeq.current) return; // a newer refine owns the screen
    setBusy(null);
    if (!r || r.poly.length < 8) return; // no usable edge: keep the user's shape
    const fit = r.poly;
    // A rough user shape is deliberately smaller than the tooth, so the fit is allowed to be up to 2.4x its area and no
    // more: on ex7 the three fits above that were 24-28 px against a 14-18 px shape, i.e. worse than leaving it alone.
    const agrees = overlapFraction(poly, fit) >= 0.6;
    const ratio = polyArea(fit) / Math.max(1, polyArea(poly));
    const sized = r.areaFrac >= 0.45 && r.areaFrac <= 1.6 && ratio >= 1 && ratio <= 2.4;
    // the user's edit beats the model's guess when they disagree: a drag landing inside the refit but more than 3 px from its edge is kept as drawn (the refit only wins when it agrees with the drag to within 3 px inside, or 8 px outside where it snaps to the real edge)
    const keepsDrag = !dragged || (pointInPoly(dragged, fit) ? distToPoly(dragged, fit) <= 3 : distToPoly(dragged, fit) <= 8);
    // An added end tooth often sits where there is no tooth, only dark mouth corner. There the fit latched onto that
    // boundary and grew a long teardrop down the cheek (ex7, accepted at first): so the fitted outline must keep roughly
    // the shape and the place of what the user drew, not just overlap it.
    const ub = bboxOf(poly), fb = bboxOf(fit);
    const wr = (fb.x1 - fb.x0) / Math.max(1, ub.x1 - ub.x0), hr = (fb.y1 - fb.y0) / Math.max(1, ub.y1 - ub.y0);
    const shaped = wr >= 0.6 && wr <= 1.7 && hr >= 0.6 && hr <= 1.7;
    const placed = fb.x0 >= box.x - 0.25 * box.w && fb.x1 <= box.x + 1.25 * box.w && fb.y0 >= box.y - 0.25 * box.h && fb.y1 <= box.y + 1.25 * box.h;
    if (!agrees || !sized || !keepsDrag || !shaped || !placed || r.iou < 0.5) return;
    const sh = fit.map((q, i) => Math.hypot(q.x - poly[Math.min(i, poly.length - 1)].x, q.y - poly[Math.min(i, poly.length - 1)].y));
    const entry: EditLogEntry = { tooth: t, point: -1, maxShiftPx: Math.round(Math.max(...sh) * 10) / 10, meanShiftPx: Math.round((sh.reduce((a, v) => a + v, 0) / sh.length) * 10) / 10, overlaps: [] };
    // the fit replaces the outline, but the point the user dragged stays exactly where they put it
    const fcp = controlPoints(fit, K);
    if (dragged) { let bi = 0, bd = Infinity; fcp.forEach((q, i) => { const dd = Math.hypot(q.x - dragged.x, q.y - dragged.y); if (dd < bd) { bd = dd; bi = i; } }); fcp[bi] = { x: dragged.x, y: dragged.y }; }
    const fitPoly = toPolygon(fcp); ctrl.current.set(fitPoly, fcp);
    setCur((c) => c.map((q, i) => (i === t ? fitPoly : q)));
    setLog((l) => [...l, entry]); saveEdits([entry], caseKey);
    setFitted((f) => f + 1);
  };
  const reset = () => { setAddL([]); setAddR([]); setNL(0); setNR(0); setCur(auto0); undo.current = []; setLog((l) => [...l]); };
  const undoOne = () => { const p = undo.current.pop(); if (p && p.length === cur.length) setCur(p); };
  const addEnd = (side: "L" | "R") => {
    const e = side === "L" ? cur[0] : cur[cur.length - 1]; const idx = side === "L" ? nL : nR; if (!e) return;
    if (idx >= 8) { setAddMsg(`No tooth added: ${idx} teeth already added on the ${side === "L" ? "left" : "right"}, the most this editor allows.`); return; }
    const xs = e.map((q) => q.x), ys = e.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0;
    const ws = auto0.map((a0) => { const px = a0.map((q) => q.x); return Math.max(...px) - Math.min(...px); }).sort((m, n) => m - n), medW = ws[Math.floor(ws.length / 2)] || w;
    // An end tooth sits further back, so each add is a little narrower and shorter than the one before it, but never under 60 percent of a normal tooth: no slivers.
    const nw = Math.max(0.85 * w, 0.6 * medW);
    const nx1 = side === "L" ? x0 + 0.1 * w : x1 + nw - 0.1 * w, nx0 = nx1 - nw, ny0 = y0 + 0.08 * h, ny1 = ny0 + (y1 - 0.05 * h - y0) * (idx === 0 ? 0.92 : 0.94);
    const poly: Pt[] = Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * Math.PI; return { x: (nx0 + nx1) / 2 + Math.cos(a) * nw / 2, y: (ny0 + ny1) / 2 + Math.sin(a) * (ny1 - ny0) / 2 }; });
    // Space rule: the new tooth must sit inside the photo and may overlap its neighbour by at most 40 percent.
    const ov = overlapFraction(poly, e);
    const rx0 = Math.min(...auto0.flat().map((q) => q.x)), rx1 = Math.max(...auto0.flat().map((q) => q.x));
    // Mouth room: with the face's inner-lip polygon, a new tooth must have its centre inside the mouth opening; without one (a mouth-only crop) it may sit at most 0.6 of a tooth width past the last tooth found (the largest gap between the found row and a marked contact on the dev plates is 0.59).
    if (mouth && mouth.length >= 3) { if (!pointInPoly({ x: (nx0 + nx1) / 2, y: (ny0 + ny1) / 2 }, mouth)) { setAddMsg(`No tooth added: the next tooth would sit outside the mouth opening, on the lip.`); return; } }
    else if (nx0 < rx0 - 0.6 * medW || nx1 > rx1 + 0.6 * medW) { setAddMsg(`No tooth added: the next tooth would be more than 0.6 of a tooth width past the last tooth found, which is past the mouth.`); return; }
    if (nx0 < 0 || nx1 > src.width) { setAddMsg(`No tooth added: there is no room left on the ${side === "L" ? "left" : "right"}, the next tooth would run past the edge of the photo.`); return; }
    if (ov > 0.4) { setAddMsg(`No tooth added: it would overlap the neighbouring tooth by ${Math.round(ov * 100)} percent, the limit is 40.`); return; }
    setAddMsg("");
    const next = side === "L" ? [poly, ...cur] : [...cur, poly];
    if (side === "L") { setAddL((l) => [poly, ...l]); setNL((n) => n + 1); } else { setAddR((l) => [...l, poly]); setNR((n) => n + 1); }
    setCur(next);
    undo.current = [];
    void refineTooth(side === "L" ? 0 : next.length - 1, poly);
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
        {dragMsg && <span data-testid="contour-drag-reason" className="text-amber-500">{dragMsg}</span>}
        {addMsg && <span data-testid="contour-add-reason" className="text-amber-500">{addMsg}</span>}
        {busy !== null && <span data-testid="contour-refining">Refining this tooth to the visible edge…</span>}
        {busy === null && fitted > 0 && <span data-testid="contour-fitted">Fitted {fitted} tooth{fitted > 1 ? "s" : ""} to the visible edge. Still your edit.</span>}
        {log.length > 0 && <span data-testid="contour-adjusted">Adjusted by hand: {log.length} edit{log.length > 1 ? "s" : ""}, largest shift {worst} px</span>}
        {flags.some((f) => f.fraction > 0.15) && <span data-testid="contour-overlap">Overlap between {flags.filter((f) => f.fraction > 0.15).map((f) => `teeth ${f.a + 1} and ${f.b + 1} (${Math.round(f.fraction * 100)}%)`).join(", ")}</span>}
      </div>
    </div>
  );
}

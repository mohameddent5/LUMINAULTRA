import { autoDesign } from "@/lib/autoDesign";
import { resolveFromDesign } from "@/lib/resolvedValues";
import { tracedContours } from "@/lib/designDraw";
import { useEffect, useMemo, useRef, useState } from "react";
import { autoLines, measureLines, type Finding, type P2, type RefLines, type ScreenInput } from "@/lib/screening";
import { refusalOfIdentity, refusalText, uiLang, type RefusalState } from "@/lib/withholdText";

/**
 * Reference lines on the photo for the dentist: eye line, facial midline, mouth-corner line, dental midline, incisal plane.
 * Drag any handle and the numbers update. Everything starts from the automatic landmarks; nothing here is a finding.
 */
type Key = "ipl" | "mid" | "com" | "dmid" | "inc";
const COL: Record<Key, string> = { ipl: "#e2e8f0", mid: "#e2e8f0", com: "#fcd34d", dmid: "#f472b6", inc: "#38bdf8" };
const NAME: Record<Key, string> = { ipl: "Eye line", mid: "Facial midline", com: "Mouth corners", dmid: "Dental midline", inc: "Incisal plane" };

export function RefLinesEditor({ src, input, caseKey, muted, card, calMm }: { calMm?: number; src: HTMLCanvasElement; input: ScreenInput; caseKey: string; muted: string; card: string }) {
  // One resolved object for this panel: the width chips, the table, the cant and the refusal wording all read it, so a tooth
  // the table refuses cannot print a number or a cant up here. The language comes from the same table the toggle writes.
  const lang = uiLang();
  // The design is built from the plain input. The refusal is downstream of the proposal, so feeding it back in would move the
  // proposal and change which teeth are refused - the same two-sources defect this file already carried once.
  const design = useMemo(() => { try { return autoDesign({ ...input, refusedCx: undefined }, src, calMm); } catch { return null; } }, [input, src, calMm]);
  const rv = useMemo(() => (design ? resolveFromDesign({ design }) : null), [design]);
  const refusedCx = useMemo(() => {
    if (!rv || !design) return input.refusedCx ?? [];
    const bad = new Set([...rv.unverified, ...rv.notDetected]);
    return tracedContours(design).filter((t) => bad.has(t.fdi)).map((t) => t.pts.reduce((a, q) => a + q.x, 0) / t.pts.length);
  }, [rv, design, input.refusedCx]);
  const cantWithheld = rv && "withheld" in rv.cant ? rv.cant.reason : undefined;
  const auto = useMemo(() => autoLines({ ...input, refusedCx }), [input, refusedCx]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lines, setLines] = useState<RefLines>(auto.lines);
    const [showW, setShowW] = useState(true);
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ k: Key; i: number | "move" } | null>(null);
  // M5: undo/redo stacks, an append-only audit trail (entries are never edited or removed),
  // and the adjusted-by-hand flag. Shift is measured against the automatic lines.
  const undoStack = useRef<RefLines[]>([]);
  const redoStack = useRef<RefLines[]>([]);
  const audit = useRef<{ at: string; action: string; maxShiftPx: number; meanShiftPx: number }[]>([]);
  const [adjusted, setAdjusted] = useState<{ maxShiftPx: number; meanShiftPx: number; edits: number } | null>(null);
  const [, bump] = useState(0);
  const shiftVs = (a: RefLines, b: RefLines) => {
    let max = 0, sum = 0, n = 0;
    for (const k of ["ipl", "mid", "com", "dmid", "inc"] as Key[]) {
      const la = a[k], lb = b[k];
      if (!la || !lb) continue;
      for (let i = 0; i < 2; i++) { const dd = Math.hypot(la[i].x - lb[i].x, la[i].y - lb[i].y); max = Math.max(max, dd); sum += dd; n++; }
    }
    return { maxShiftPx: Math.round(max * 10) / 10, meanShiftPx: n ? Math.round((sum / n) * 10) / 10 : 0 };
  };
  const logEdit = (action: string, cur: RefLines) => {
    const s = shiftVs(cur, auto.lines);
    audit.current.push({ at: new Date().toISOString(), action, ...s });
    setAdjusted(s.maxShiftPx > 0.5 ? { ...s, edits: audit.current.length } : null);
    bump((x) => x + 1);
  };
  useEffect(() => { setLines(auto.lines); undoStack.current = []; redoStack.current = []; audit.current = []; setAdjusted(null); }, [auto, caseKey]);
  const mm = calMm ?? NaN;
  const pxPerMm = lines.cw && mm > 3 && mm < 15 ? lines.cw / mm : undefined;
  const L2: RefLines = { ...lines, pxPerMm, cantWithheld };
  const findings: Finding[] = [...measureLines(L2)];
  if (!auto.enough) findings.push({ id: "no-teeth", label: "Upper teeth", value: "n/a", level: "note", note: "Fewer than 4 upper teeth were found, so no dental lines were drawn." });
  else if (!auto.trusted) findings.push({ id: "midline-unreliable", label: "Dental midline", value: "n/a", level: "note", note: "The row found is not symmetric enough (a missing, broken or merged tooth), so no dental midline was placed. Mark it by eye." });
  if (auto.asym) findings.push(auto.asym);

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext("2d")!;
    g.drawImage(src, 0, 0);
    c.dataset.lines = JSON.stringify(lines);
    const lw = Math.max(2, src.width / 450), hr = Math.max(5, src.width / 150);
    const ext = (a: P2, b: P2, k: number): [P2, P2] => [{ x: a.x - (b.x - a.x) * k, y: a.y - (b.y - a.y) * k }, { x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k }];
    if (lines.marks && lines.ipl) {
      const dir = { x: lines.ipl[1].x - lines.ipl[0].x, y: lines.ipl[1].y - lines.ipl[0].y };
      const dl = Math.hypot(dir.x, dir.y) || 1;
      g.setLineDash([lw * 4, lw * 4]); g.font = `600 ${Math.max(10, Math.round(src.width / 80))}px sans-serif`; g.textAlign = "left";
      (["glabella", "subnasale", "menton"] as const).forEach((n) => {
        const q = lines.marks![n], half = src.width * 0.3;
        g.strokeStyle = "rgba(148,163,184,0.8)"; g.lineWidth = Math.max(1, lw * 0.7);
        g.beginPath(); g.moveTo(q.x - (dir.x / dl) * half, q.y - (dir.y / dl) * half); g.lineTo(q.x + (dir.x / dl) * half, q.y + (dir.y / dl) * half); g.stroke();
        g.fillStyle = "rgba(203,213,225,0.95)"; g.fillText(n[0].toUpperCase() + n.slice(1), q.x + (dir.x / dl) * half + 4, q.y + (dir.y / dl) * half);
      });
      g.setLineDash([]);
    }
    (Object.keys(COL) as Key[]).forEach((k) => {
      const l = lines[k];
      if (!l) return;
      const [a, b] = k === "dmid" || k === "inc" ? ext(l[0], l[1], 0.15) : ext(l[0], l[1], k === "mid" ? 0.25 : 0.35);
      g.strokeStyle = COL[k]; g.lineWidth = lw;
      // A provisional cant is drawn as provisional: dashed, and the label says so. Drawing it solid is the page claiming a
      // confidence the resolved table does not have, which is the defect he named.
      if (k === "inc" && cantWithheld) { g.setLineDash([lw * 5, lw * 4]); } else { g.setLineDash([]); }
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]);
      g.font = `600 ${Math.max(11, Math.round(src.width / 70))}px sans-serif`; g.fillStyle = COL[k]; g.textAlign = "left";
      if (k === "dmid") g.fillText(NAME[k], a.x + hr, a.y - hr); else g.fillText(k === "inc" && cantWithheld ? `${NAME[k]} (provisional)` : NAME[k], b.x + hr, b.y);
      for (const p of l) { g.fillStyle = COL[k]; g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, hr, 0, Math.PI * 2); g.fill(); g.stroke(); }
      if (k === "dmid") { const m = { x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 }; g.fillStyle = COL[k]; g.beginPath(); g.rect(m.x - hr, m.y - hr, 2 * hr, 2 * hr); g.fill(); g.stroke(); }
    });
    if (showW && auto.enough) {
      const upT = input.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
      // The width chip on the photo is fed from the same resolved object as the table under it, so a tooth whose identity was
      // withheld cannot print a number up here while the table says "not verified". Before this, the chip read the engine's raw
      // box width directly - a different source - and printed 50% and 59% on the two refused teeth.
      const dd0 = design;
      const rv0 = rv;
      const withheldFdi = new Map<number, RefusalState>();
      if (rv0) for (const t of rv0.teeth) {
        const st = refusalOfIdentity(t.identity);
        if (st) withheldFdi.set(t.fdi, st);
      }
      const fdiAt = (cxImg: number): number | null => {
        let best: { fdi: number; d: number } | null = null;
        for (const tr of dd0 ? tracedContours(dd0) : []) {
          const mx = tr.pts.reduce((a, q) => a + q.x, 0) / tr.pts.length;
          const d = Math.abs(mx - cxImg);
          if (!best || d < best.d) best = { fdi: tr.fdi, d };
        }
        return best ? best.fdi : null;
      };
      const cwPx = lines.cw || 0;
      const ppm = lines.cw && mm > 3 && mm < 15 ? lines.cw / mm : 0;
      g.textAlign = "center";
      g.font = `600 ${Math.max(10, Math.round(src.width / 90))}px sans-serif`;
      const mid0 = lines.dmid ? (lines.dmid[0].x + lines.dmid[1].x) / 2 : upT.reduce((a, t) => a + t.cx, 0) / Math.max(1, upT.length);
      const six = [...upT].sort((a, b) => Math.abs(a.cx - mid0) - Math.abs(b.cx - mid0)).slice(0, 6);
      const base = Math.max(10, Math.round(src.width / 90));
      // The overlay's own data, exposed for the acceptance test: a chip's text and the FDI it was drawn for, so the test can
      // compare the render against the data source instead of reading the picture alone.
      const chips: { fdi: number | null; x: number; text: string }[] = [];
      for (const t of six) {
        const cxp = input.region.x0 + t.bx + t.bw / 2, yb = input.region.y0 + t.by + t.bh;
        const fs = Math.min(base, t.bw / 4.8);
        const wh = t.bw / Math.max(1, t.bh);
        const fdi = fdiAt(cxp);
        const st = fdi !== null ? withheldFdi.get(fdi) : undefined;
        const word = st ? refusalText(st, lang) : undefined;
        const w1 = word ?? (ppm ? `${(t.bw / ppm).toFixed(1)}mm` : cwPx ? `${Math.round((t.bw / cwPx) * 100)}%` : "");
        const f2 = Math.max(6, Math.min(base, fs));
        g.font = `600 ${f2}px sans-serif`;
        // One number per tooth on the photo: the width. The width/height ratio used to be printed as a second line under
        // every tooth, which put two stacked numbers under each of six teeth on top of a clinical photo. It is not lost:
        // the same ratio, per tooth, is in the "Per-tooth widths and heights" table right under this picture, and the
        // colour of the width still flags a ratio outside the normal band.
        //
        // The chip is sized to its own text and kept inside the photo, and it sits below the incisal plane line. It used to be
        // the width of the tooth, so a refusal longer than a narrow tooth was cut in half ("ot verified" on the export) and the
        // text sat on the line. A label a reader cannot parse is a failed check, not a cosmetic defect.
        const tw = g.measureText(w1).width;
        const bw2 = Math.max(t.bw - 2, tw + f2 * 0.9);
        const bx = Math.min(Math.max(cxp - bw2 / 2, 2), Math.max(2, src.width - bw2 - 2));
        const by = yb + lw * 2.4;
        g.fillStyle = "rgba(15,23,42,0.78)";
        g.fillRect(bx, by, bw2, f2 + 6);
        g.fillStyle = word ? "#e2e8f0" : Math.abs(wh - 0.75) > 0.12 ? "#fcd34d" : "#e2e8f0";
        g.fillText(w1, bx + bw2 / 2, by + f2 + 1);
        // No ratio flag on a withheld tooth: there is no number to judge, and the red note was the other half of the same leak.
        const odd = !word && (wh < 0.5 || wh > 1.15); // box is probably merged, split or includes gum: not a usable ratio
        if (odd) { g.fillStyle = "#f87171"; g.fillText("check by eye", bx + bw2 / 2, by + f2 * 2 + 8); }
        chips.push({ fdi, x: Math.round(bx + bw2 / 2), text: w1 });
      }
      if (cv.current) {
        cv.current.dataset.chips = JSON.stringify(chips);
        cv.current.dataset.rv = JSON.stringify(rv0 ? rv0.teeth.map((t) => ({ fdi: t.fdi, withheld: "withheld" in t.identity ? t.identity.withheld : null })) : []);
      }
    }
  }, [lines, src, showW, mm, input, calMm, cantWithheld, design, rv, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const toCanvas = (e: React.PointerEvent) => {
    const c = cv.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const pick = (p: P2) => {
    const c = cv.current!;
    const hr = Math.max(5, c.width / 150) * 3;
    let best: { k: Key; i: number | "move"; d: number } | null = null;
    (Object.keys(COL) as Key[]).forEach((k) => {
      const l = lines[k];
      if (!l) return;
      l.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < hr && (!best || d < best.d)) best = { k, i, d }; });
      if (k === "dmid") { const m = { x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 }; const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < hr && (!best || d < best.d)) best = { k, i: "move", d }; }
    });
    return best as { k: Key; i: number | "move" } | null;
  };
  const down = (e: React.PointerEvent) => {
    const h = pick(toCanvas(e));
    if (!h) return;
    drag.current = h;
    undoStack.current.push(structuredClone(lines));
    redoStack.current = [];
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toCanvas(e);
    setLines((cur) => {
      const l = cur[d.k];
      if (!l) return cur;
      let n: [P2, P2];
      if (d.i === "move") { const dx = p.x - (l[0].x + l[1].x) / 2, dy = p.y - (l[0].y + l[1].y) / 2; n = [{ x: l[0].x + dx, y: l[0].y + dy }, { x: l[1].x + dx, y: l[1].y + dy }]; }
      else n = d.i === 0 ? [p, l[1]] : [l[0], p];
      return { ...cur, [d.k]: n };
    });
  };
  const up = () => { if (drag.current) logEdit(`moved ${NAME[drag.current.k]}`, lines); drag.current = null; };
  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(structuredClone(lines));
    setLines(prev);
    logEdit("undo", prev);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(structuredClone(lines));
    setLines(next);
    logEdit("redo", next);
  };
  const reset = () => {
    undoStack.current.push(structuredClone(lines));
    redoStack.current = [];
    setLines(auto.lines);
    logEdit("reset to automatic", auto.lines);
  };
  const dot = (l: string) => (l === "check" ? "bg-red-400" : l === "note" ? "bg-amber-300" : "bg-emerald-400");
  const exportPng = () => {
    cv.current?.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = "reference-lines.png";
      a.click();
    }, "image/png");
  };
  const zoomBox = (() => {
    const T = input.teeth ?? [];
    if (T.length < 2 || !src.width) return { Z: 1, ml: 0, mt: 0, ar: src.width / src.height };
    const xs0 = Math.min(...T.map((t) => input.region.x0 + t.bx)), xs1 = Math.max(...T.map((t) => input.region.x0 + t.bx + t.bw));
    const ys0 = Math.min(...T.map((t) => input.region.y0 + t.by)), ys1 = Math.max(...T.map((t) => input.region.y0 + t.by + t.bh));
    const Wv = Math.min(src.width, Math.max(60, (xs1 - xs0) * 1.45)), Hv = Math.min(src.height, Math.max(40, Math.max(Wv * 0.5, (ys1 - ys0) * 1.9)));
    const x = Math.max(0, Math.min(src.width - Wv, (xs0 + xs1) / 2 - Wv / 2)), y = Math.max(0, Math.min(src.height - Hv, (ys0 + ys1) / 2 - Hv * 0.5));
    const Z = src.width / Wv;
    return { Z, ml: -(x / src.width) * Z * 100, mt: -(y / src.width) * Z * 100, ar: Wv / Hv };
  })();
  return (
    <section className={`rounded-2xl p-5 space-y-3 ${card}`} data-testid="dentist-screen" aria-label="Reference lines and screening for the dentist">
      <h2 className="font-semibold">Tracing</h2>
      <p className={`text-sm ${muted}`}>Drag a dot to correct a line. One 2D photo, so check by eye.</p>
      <div className="overflow-hidden rounded-xl" style={{ aspectRatio: `${zoomBox.ar}` }}><canvas ref={cv} data-testid="reflines-canvas" className="block touch-none" style={{ width: `${zoomBox.Z * 100}%`, maxWidth: "none", aspectRatio: `${src.width}/${src.height}`, marginLeft: `${zoomBox.ml}%`, marginTop: `${zoomBox.mt}%` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Photo with draggable reference lines" /></div>
      <div className="flex flex-wrap gap-3 items-center">
        <button type="button" className="underline text-base min-h-[44px] disabled:opacity-40" onClick={undo} disabled={!undoStack.current.length} data-testid="reflines-undo">Undo</button>
        <button type="button" className="underline text-base min-h-[44px] disabled:opacity-40" onClick={redo} disabled={!redoStack.current.length} data-testid="reflines-redo">Redo</button>
        <button type="button" className="underline text-base min-h-[44px]" onClick={reset} data-testid="reflines-reset">Reset</button>
        <button type="button" className="underline text-base min-h-[44px]" onClick={exportPng} data-testid="reflines-export">Save image</button>
        <label className="text-base flex items-center gap-2"><input type="checkbox" checked={showW} onChange={(e) => setShowW(e.target.checked)} data-testid="reflines-widths" />Tooth widths (W/H per tooth is in the table below)</label>
      </div>
      {adjusted && (
        <p className="text-base text-amber-600" data-testid="reflines-adjusted">
          Adjusted by hand: the automatic lines were moved (max {adjusted.maxShiftPx} px, mean {adjusted.meanShiftPx} px from automatic, {adjusted.edits} edit{adjusted.edits === 1 ? "" : "s"} this session). Numbers above follow the moved lines.
        </p>
      )}
      {audit.current.length > 0 && (
        <details className={`text-sm ${muted}`}><summary className="cursor-pointer min-h-[44px] flex items-center underline" data-testid="reflines-audit-summary">Edit log ({audit.current.length})</summary>
          <ul className="space-y-1" data-testid="reflines-audit">
            {audit.current.map((a, i) => <li key={i}>{a.at.slice(11, 19)} - {a.action}: max {a.maxShiftPx} px, mean {a.meanShiftPx} px from automatic</li>)}
          </ul>
        </details>
      )}
      {(() => {
        const dd = autoDesign(input, src, calMm);
        const tr = dd?.traced || [];
        if (!tr.length) return null;
        const cal = dd!.scaleTag === "calibrated", mpp = dd!.mmPerPx;
        const w = (v: number) => (cal ? v.toFixed(1) : `${Math.round(v / mpp)}`);
        // This table's cells and its reference line come from the one resolved object, so a tooth the trace did not find cannot
        // print a width, a crown height or a W/H here while the report withholds it. Nothing else in this file reads it.
        const rv = resolveFromDesign({ design: dd! });
        const why = (fdi: number) => {
          const t = rv.teeth.find((x) => x.fdi === fdi);
          if (!t) return refusalText("not_read", lang);
          const st = refusalOfIdentity(t.identity);
          return st ? refusalText(st, lang) : "";
        };
        const den = rv.widthDenominatorMm;
        const refLine = rv.widthColumnWithheld
          ? `No widths: ${rv.reference.reason.replace(/^no widths:\s*/i, "")}`
          : "value" in den
            ? `${rv.reference.label}. Denominator: ${den.value.from === "central_average" ? "the mean of the two traced centrals" : "the traced smile width"}, ${den.value.n} teeth.`
            : `No widths: ${"withheld" in den ? den.reason : ""}`;
        return (
          <details className={`text-sm ${muted}`}><summary className="cursor-pointer min-h-[44px] flex items-center underline">Per-tooth widths and heights</summary><table className="text-sm w-full" data-testid="traced-table">
            <caption className="text-left font-semibold">Traced per tooth (as detected, not idealized; {cal ? "caliper calibrated" : "pixels, no mm scale"})</caption>
            <thead><tr><th className="text-left">Tooth</th><th>Width {cal ? "mm" : "px"}</th><th>Crown height {cal ? "mm" : "px"} (gum step)</th><th>W/H</th><th>Note</th></tr></thead>
            <tbody>{tr.map((t) => {
              const blank = why(t.fdi);
              return (
                <tr key={t.fdi}><td>{t.fdi} {t.name}</td><td className="text-center" title={t.name === "Central" ? undefined : "Likely underestimated: arch curvature foreshortens side teeth in a frontal photo"}>{blank ? blank : `${w(t.wMm)}${t.name === "Central" ? "" : " *"}`}</td><td className="text-center">{blank ? blank : t.hMm === null ? "not found" : w(t.hMm)}</td><td className="text-center">{blank || t.wh === null ? "n/a" : `${Math.round(t.wh * 100)}%`}</td><td>{blank ? "" : t.wh !== null && (t.wh < 0.5 || t.wh > 1.15) ? "check by eye" : ""}</td></tr>
              );
            })}</tbody>
            <tfoot><tr><td colSpan={5} className="break-words" data-testid="traced-reference">{refLine}</td></tr><tr><td colSpan={5} className="break-words">* Side teeth read narrow in a frontal photo (arch curvature), not corrected. Boxes are rough (plus or minus 15%). Cast study: Acta Odontol Scand, medicaljournalssweden.se/actaodontologica/article/download/37852/43017/95597</td></tr></tfoot>
          </table></details>
        );
      })()}
      <details className={`text-sm ${muted}`}><summary className="cursor-pointer min-h-[44px] flex items-center underline">Screening notes ({findings.length})</summary><ul className="space-y-2">
        {findings.map((f) => (
          <li key={f.id} className="text-base" data-testid={`screen-${f.id}`}>
            <span className={`inline-block w-2.5 h-2.5 rounded-full mr-2 align-baseline ${dot(f.level)}`} aria-hidden />
            <span className="font-semibold">{f.label}: {f.value}</span>
            <span className="sr-only"> ({f.level})</span>
            <span className={`block text-sm ${muted}`}>{f.note}</span>
          </li>
        ))}
      </ul></details>
    </section>
  );
}

import { autoDesign } from "@/lib/autoDesign";
import { arabicDenominatorNote, denominatorWithheldNote, resolveFromDesign, whSurface } from "@/lib/resolvedValues";
import { tracedContours } from "@/lib/designDraw";
import { useEffect, useMemo, useRef, useState } from "react";
import { autoLines, measureLines, type ScreenFinding, type P2, type RefLines, type ScreenInput, type ScreenTooth } from "@/lib/screening";
import { cantRefusedRowAr, refusalOfIdentity, refusalText, tableCaption, uiLang, type RefusalState } from "@/lib/withholdText";
import { resolutionVerdict } from "@/lib/analysisResolution";
import { notMeasuredNote, noOutlinesLine } from "@/lib/withholdText";
import { numberStatesForCase, rowStateOf, toothRowCells, widthFromOutline, withheldWidthFdis } from "@/lib/toothRowStatus";
import { chipEntries } from "@/lib/photoChips";

/**
 * Reference lines on the photo for the dentist: eye line, facial midline, mouth-corner line, dental midline, incisal plane.
 * Drag any handle and the numbers update. Everything starts from the automatic landmarks; nothing here is a finding.
 */
type Key = "ipl" | "mid" | "com" | "dmid" | "inc";
const COL: Record<Key, string> = { ipl: "#e2e8f0", mid: "#e2e8f0", com: "#fcd34d", dmid: "#f472b6", inc: "#38bdf8" };
const NAME: Record<Key, string> = { ipl: "Eye line", mid: "Facial midline", com: "Mouth corners", dmid: "Dental midline", inc: "Incisal plane" };

export function RefLinesEditor({ src, input, caseKey, muted, card, calMm, analysisResolution, shared }: { analysisResolution?: import("@/lib/analysisResolution").AnalysisResolution | null; calMm?: number; src: HTMLCanvasElement; input: ScreenInput; caseKey: string; muted: string; card: string; shared?: { design: ReturnType<typeof autoDesign> | null; rv: ReturnType<typeof resolveFromDesign> | null } }) {
  // One resolved object for this panel: the width chips, the table, the cant and the refusal wording all read it, so a tooth
  // the table refuses cannot print a number or a cant up here. The language comes from the same table the toggle writes.
  const lang = uiLang();
  // The design is built from the plain input. The refusal is downstream of the proposal, so feeding it back in would move the
  // proposal and change which teeth are refused - the same two-sources defect this file already carried once.
  const design = useMemo(() => { try { return autoDesign({ ...input, refusedCx: undefined }, src, calMm); } catch { return null; } }, [input, src, calMm]);
  // FAIL CLOSED AND LOCAL: this call used to be unguarded, so a resolver throw took the whole step down through the app's
  // error boundary. The step now stays up and refuses: no table, one sentence, and the exception goes to the console.
  const rvState = useMemo(() => {
    if (!design) return { rv: null as ReturnType<typeof resolveFromDesign> | null, failed: false };
    try { return { rv: resolveFromDesign({ design }), failed: false }; } catch (e) { console.error("reflines resolver failed:", e); return { rv: null as ReturnType<typeof resolveFromDesign> | null, failed: true }; }
  }, [design]);
  const rv = rvState.rv;
  const rvFailed = rvState.failed;
  // One resolved object for the table and for the screening rows, and it is the app's own design (the input as given, refusal
  // included). This file used to resolve two different designs: the table's refused 22 and 23 while the screening row above it
  // printed a cant measured off those same refused teeth. Same defect as the report surfaces, in a smaller place.
  const tableDesign = useMemo(() => { try { return autoDesign(input, src, calMm); } catch (e) { console.error("reflines table design failed:", e); return null; } }, [input, src, calMm]);
  const rvTable = useMemo(() => {
    // THE TABLE'S VERDICT AND HEIGHT COME FROM THE FLOW'S ONE RESOLVED OBJECT when the flow has one: the same design and the
    // same resolution the design panel and the report read, so the three surfaces cannot disagree about a tooth. The width
    // chips above keep their own stripped design (refusedCx undefined), which is deliberate and is the only thing this file
    // still builds for itself. The fallback below is for a caller that hands no shared object - the harness and the fixtures.
    // WHAT THIS COMMENT CLAIMED BEFORE IT WAS TRUE, recorded rather than quietly repaired: the verdict and the refusal wording
    // were shared from 6fe97e3, but the height cells, the gum-shown flag, the scale tag and the tooth count kept reading the
    // private build until 538d8be. Commit 6fe97e3's subject claimed both were shared, and that claim was wrong until 538d8be.
    if (shared) return shared.rv;
    if (!tableDesign) return null;
    try { return resolveFromDesign({ design: tableDesign }); } catch (e) { console.error("reflines table resolver failed:", e); return null; }
  }, [tableDesign, shared]);
  const refusedCx = useMemo(() => {
    if (!rv || !design) return input.refusedCx ?? [];
    const bad = new Set([...rv.unverified, ...rv.notDetected]);
    return tracedContours(design).filter((t) => bad.has(t.fdi)).map((t) => t.pts.reduce((a, q) => a + q.x, 0) / t.pts.length);
  }, [rv, design, input.refusedCx]);
  // FAIL CLOSED: if either resolution withholds the cant, the row withholds it. If the table's resolution did not run at all,
  // the row withholds too, because a number from a resolution that never happened is the failure this whole file guards against.
  const cantWithheld = (() => {
    const reasons = [rvTable, rv].filter(Boolean).map((o) => (o && "withheld" in o.cant ? o.cant.reason : undefined)).filter((x): x is string => !!x);
    if (reasons.length) return reasons[0];
    if (!rvTable) return "the outline check did not run on this case, so no cant is printed";
    return undefined;
  })();
  const auto = useMemo(() => {
    const a = autoLines({ ...input, refusedCx });
    // The refusal follows the value into the rows that rest on the central pair: a refused 11 or 21 withholds the gum-show
    // row and the dental midline, and the row names the tooth instead of printing a number off an unverified box.
    const bad = rv ? [...rv.unverified, ...rv.notDetected] : [];
    // An untraced detected central is an anchor no row can use, so it withholds those rows and is named there too.
    const unmeasured = design?.count ? design.count.detectedNotMeasured : [];
    a.lines.centralRefusedFdi = [...bad, ...unmeasured].filter((f) => f === 11 || f === 21);
    return a;
  }, [input, refusedCx, rv]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const findings: ScreenFinding[] = [...measureLines(L2)];
  if (!auto.enough) findings.push({ id: "no-teeth", label: "Upper teeth", value: "n/a", level: "note", note: "Fewer than 4 upper teeth were found, so no dental lines were drawn." });
  // When a central is refused the withheld midline row above already says why and names the tooth; the generic "not symmetric"
  // row would be a second, different reason for the same silence on the same screen.
  else if (!auto.trusted && !auto.lines.centralRefusedFdi?.length) findings.push({ id: "midline-unreliable", label: "Dental midline", value: "n/a", level: "note", note: "The row found is not symmetric enough (a missing, broken or merged tooth), so no dental midline was placed. Mark it by eye." });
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
      // The incisal plane is drawn between the crowns it was fitted through and no further. It used to be extended 0.15 past each
      // end, which carried it through the width badge of the tooth beyond the row, and a dashed amber line crossing a badge that
      // says "outline not confirmed" reads as a finding on that tooth. A plane describes the row it was fitted through.
      const [a, b] = k === "inc" ? ext(l[0], l[1], 0) : k === "dmid" ? ext(l[0], l[1], 0.15) : ext(l[0], l[1], k === "mid" ? 0.25 : 0.35);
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
      // withheld cannot print a number up here while the table says "outline not confirmed". Before this, the chip read the engine's raw
      // box width directly - a different source - and printed 50% and 59% on the two refused teeth.
      const dd0 = design;
      const rv0 = rv;
      // ONE CHIP PER TRACED CONTOUR, and one source for its number. The chip used to be placed by pairing each engine box
      // with the nearest traced contour, which is how a single contour labelled two boxes on a wide frame (23 twice, 13
      // nowhere). It now hangs off the contour itself and prints what the width column prints, read from the same resolved
      // tooth: the traced width in mm when the photo is calibrated, the measured ratio against the reference when it is
      // not, and the refusal wording when either is withheld. No pairing, so no pairing to get wrong.
      // The 0.6-of-box-width distance cutoff that guarded the old pairing is recorded in docs/constants.md as a chosen
      // threshold; with the pairing gone it gates nothing.
      const cal = dd0?.scaleTag === "calibrated";
      const listed = new Set((dd0?.traced ?? []).map((t) => t.fdi));
      const tracedMm = new Map((dd0?.traced ?? []).map((t) => [t.fdi, t.wMm]));
      const rvBy = new Map((rv0?.teeth ?? []).map((t) => [t.fdi, t]));
      const conts = dd0 ? tracedContours(dd0) : [];
      // WHERE THE TABLE WITHHOLDS THE WIDTH, THE CHIP SHOWS THE TOOTH NUMBER AND NO VALUE AT ALL. The photograph is the surface
      // where a number reads most like a measurement, so it is the place to claim least: a bare number still says which tooth
      // the label belongs to, and the reason lives in the table and on the card, where there is room for a sentence. No dash, no
      // symbol and no shorter word for the state: the vocabulary is carrying enough weight already.
      const widthWithheld = dd0 && rv0
        ? new Set(
            [...numberStatesForCase({
              teeth: dd0.teeth.map((t) => ({ fdi: t.fdi, real: t.real ?? null, boxed: t.boxed === true })),
              identities: rv0.teeth.map((x) => ({ fdi: x.fdi, identity: x.identity })),
              tracedFdis: (dd0.traced ?? []).map((t) => t.fdi),
            })].filter(([, st2]) => !st2.ok).map(([fdi]) => fdi),
          )
        : new Set<number>();
      const base = Math.max(10, Math.round(src.width / 90));
      const chips: { fdi: number | null; x: number; text: string }[] = [];
      // THE LABEL SET IS THE TABLE'S ROW SET, from lib/photoChips: a contour whose FDI the resolved object carries a state
      // for gets a label with that state's word. It used to require a traced row, so a contour that was found and refused -
      // and therefore has no traced row - carried nothing on the photo while the table named it.
      const chipBy = new Map(
        chipEntries({ contours: conts.map((c) => ({ fdi: c.fdi })), resolved: rv0, widthWithheld, tracedMm, calibrated: cal, lang }).map((e) => [e.fdi, e]),
      );
      for (const c of conts) {
        const r = rvBy.get(c.fdi);
        const chip = chipBy.get(c.fdi);
        if (!r || !chip) continue;
        const st = chip.refused ? chip.text : "";
        const w1 = chip.text;
        const cxp = c.pts.reduce((a, q) => a + q.x, 0) / c.pts.length;
        const yb = Math.max(...c.pts.map((q) => q.y));
        const f2 = Math.max(6, Math.min(base, c.wPx / 4.8));
        g.font = `600 ${f2}px sans-serif`;
        const tw = g.measureText(w1).width;
        const bw2 = Math.max(c.wPx - 2, tw + f2 * 0.9);
        const bx = Math.min(Math.max(cxp - bw2 / 2, 2), Math.max(2, src.width - bw2 - 2));
        const by = yb + lw * 2.4;
        g.fillStyle = "rgba(15,23,42,0.78)";
        g.fillRect(bx, by, bw2, f2 + 6);
        const whs = whSurface(r.wh, design?.traced.find((q) => q.fdi === r.fdi)?.heightWithheld ?? null);
        g.fillStyle = st ? "#e2e8f0" : whs.colour === "amber" ? "#fcd34d" : "#e2e8f0";
        g.fillText(w1, bx + bw2 / 2, by + f2 + 1);
        // No ratio flag on a withheld tooth: there is no number to judge. The band and the flag are the table's own rule.
        const odd = !st && whs.checkByEye;
        if (odd) { g.fillStyle = "#f87171"; g.fillText("check by eye", bx + bw2 / 2, by + f2 * 2 + 8); }
        chips.push({ fdi: c.fdi, x: Math.round(bx + bw2 / 2), text: w1 });
      }
      if (cv.current) {
        cv.current.dataset.chips = JSON.stringify(chips);
        cv.current.dataset.rv = JSON.stringify(rv0 ? rv0.teeth.map((t) => ({ fdi: t.fdi, withheld: "withheld" in t.identity ? t.identity.withheld : "notMeasured" in t.identity ? t.identity.notMeasured : null })) : []);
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
  if (rvFailed) return (
    <section className={`${card} rounded-2xl p-4 space-y-2`} data-testid="reflines-failed">
      <p className="text-base">The measurement check could not run on this photo, so no table is printed here. Nothing on this step is a measurement until that check runs.</p>
    </section>
  );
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
        // THE SHARED DESIGN for everything the table prints that is not a width chip: the crown height cells (t.hMm off dd.traced),
        // the gum-shown flag, the scale tag and the tooth count all read the flow's one design when the flow hands one. The width
        // chips above keep the file's own stripped design, and tableDesign remains only as the fallback for callers that pass
        // nothing. Verdict and refusal wording come from rvTable, which reads the same shared object's resolution.
        const dd = shared?.design ?? tableDesign;
        const tr = dd?.traced || [];
        // The ruling: when the cervical margin is behind the lip, no crown carries a measured height, so no row prints a
        // ratio - whatever path an individual cell's number came through. The height cell says not found and the ratio n/a.
        const noGum = !dd?.gumShown;
        if (!rvTable) return <p className="text-sm" data-testid="traced-refused">The outline check did not run on this case, so no per-tooth table is shown.</p>;
        // RULING 6, ONE RESOLUTION PER CASE: a case whose stages ran at different resolutions prints no row, because a number
        // from a 512 detection refined at 1024 still carries the 512 placement error. The verdict is data on the case object.
        const resV = resolutionVerdict(analysisResolution);
        if (!resV.ok) return <p className="text-sm" data-testid="traced-resolution-refused">{resV.message}</p>;
        // THE COUNT GATE: when the case's own lists disagree about which teeth it has, no row prints. The table reads the same
        // count object the grade line reads, so it cannot list six teeth under a line that counted seven.
        if (dd!.count?.disagree) return <p className="text-sm" data-testid="traced-count-refused">{dd!.count.reason}</p>;
        const cal = dd!.scaleTag === "calibrated", mpp = dd!.mmPerPx;
        const w = (v: number) => (cal ? v.toFixed(1) : `${Math.round(v / mpp)}`);
        // This table's cells and its reference line come from the one resolved object, so a tooth the trace did not find cannot
        // print a width, a crown height or a W/H here while the report withholds it. Nothing else in this file reads it.
        const rv = rvTable;
        // A refusal that says nothing is the one shape of failure not allowed: an empty panel reads as a broken app. The test is
        // the case's teeth, not its traced rows: a frame where every box failed to trace still has teeth on it.
        if (!rv.teeth.length) return <p className="text-sm" data-testid="traced-none">{noOutlinesLine()}</p>;
        const why = (fdi: number) => {
          const t = rv.teeth.find((x) => x.fdi === fdi);
          if (!t) return refusalText("not_read", lang);
          const st = refusalOfIdentity(t.identity);
          return st ? refusalText(st, lang) : "";
        };
        const den = rv.widthDenominatorMm;
        // The reference line is a stated basis, not a value, so in Arabic mode it has to be Arabic too (clause 5). It is
        // built from the resolver's own codes and lists rather than translated from the English sentence, so the two cannot
        // drift apart.
        const refLine = lang === "ar"
          ? rv.widthColumnWithheld
            ? `لا توجد عروض: ${rv.reference.failed.length ? `فشل التحقق من ${rv.reference.failed.join("، ")}، لذا ` : ""}لا يتوفر متوسط القاطعين ولا عرض الابتسامة كمرجع.`
            : "value" in den
              ? `${den.value.from === "central_average" ? "العروض نسبةً إلى متوسط 11 و21" : "العروض نسبةً إلى عرض الابتسامة الكلي (بديل)، غير قابلة للمقارنة بصور أخرى"}. المقام: ${den.value.from === "central_average" ? "متوسط القاطعين المتتبَّعين" : "عرض الابتسامة المتتبَّع"}، ${den.value.n} أسنان.${arabicDenominatorNote(rv.reference.dependsOn, dd ? withheldWidthFdis(dd, rv.teeth) : [])}`
              : "لا توجد عروض: لم يُحدَّد المقام."
          : rv.widthColumnWithheld
            ? `No widths: ${rv.reference.reason.replace(/^no widths:\s*/i, "")}`
            : "value" in den
              ? `${rv.reference.label}. Denominator: ${den.value.from === "central_average" ? "the mean of the two traced centrals" : "the traced smile width"}, ${den.value.n} teeth.${denominatorWithheldNote(rv.reference.dependsOn, dd ? withheldWidthFdis(dd, rv.teeth) : []).trim() ? ` ${denominatorWithheldNote(rv.reference.dependsOn, dd ? withheldWidthFdis(dd, rv.teeth) : []).trim()}` : ""}`

              : `No widths: ${"withheld" in den ? den.reason : ""}`;
        return (
          <details className={`text-sm ${muted}`}><summary className="cursor-pointer min-h-[44px] flex items-center underline">Per-tooth widths and heights</summary><table className="text-sm w-full" data-testid="traced-table">
            <caption className="text-left font-semibold">{tableCaption(cal, lang)}</caption>
            <thead><tr><th className="text-left">Tooth</th><th>Width {cal ? "mm" : "px"}</th><th>Crown height {cal ? "mm" : "px"} (gum step)</th><th>W/H</th><th>Note</th></tr></thead>
            <tbody>{(() => {
              // The width rule needs the tooth's neighbours, so the outlines are put in the order they sit
              // across the photo once and each tooth's left and right neighbour is read from that order.
              const outlines = (design?.teeth ?? [])
                .filter((t) => t.real && t.real.length)
                .map((t) => ({ fdi: t.fdi, poly: t.real as { x: number; y: number }[] }));
              const cx = (fdi: number) => {
                const o = outlines.find((q) => q.fdi === fdi);
                if (!o || !o.poly.length) return null;
                return o.poly.reduce((a, q) => a + q.x, 0) / o.poly.length;
              };
              const order = [...outlines].filter((o) => o.poly.length).sort((a, b) => (cx(a.fdi) as number) - (cx(b.fdi) as number));
              // the design tooth's own fact, so a missing outline names its state rather than a cause; a traced row always has one
              const boxedOf = (fdi: number) => design?.teeth.find((d) => d.fdi === fdi)?.boxed ?? false;
              const neighbourOf = (fdi: number, side: "left" | "right") => {
                const i = order.findIndex((o) => o.fdi === fdi);
                if (i < 0) return undefined;
                const j = side === "left" ? i - 1 : i + 1;
                return j >= 0 && j < order.length ? order[j].poly : undefined;
              };
              // CLAUSE 5. Where a detection box exists and no anatomical boundary was identified on this frame, the note is the
              // contract's own sentence, verbatim, instead of a word that only says something is missing. A slot with no box at
              // all keeps the word: the sentence it gets is the hedged one, which says nothing was detected there.
              const notMeasuredOf = (fdi: number) => {
                const id = rv.teeth.find((x) => x.fdi === fdi)?.identity;
                return id && "notMeasured" in id ? id.notMeasured : null;
              };
              // THE ROW LIST IS THE CASE'S TEETH, NOT ITS TRACED ROWS. Every detection used to carry a traced row, so a boxed
              // tooth with no contour appeared here and read "outline not confirmed" in every cell - a word that claims a verification was
              // attempted. Now that such a tooth has no traced row, listing rows by `traced` would drop it from the table while the
              // count line still names it. A tooth the case carries gets a row, and the row says which of the two states it is in.
              return rv.teeth.map((rt) => {
                const fdi = rt.fdi;
                const t = tr.find((x) => x.fdi === fdi);
                const blank = why(fdi);
                // The row's state is decided by rowStateOf, so the table and its test read one function rather than one branch.
                const state = rowStateOf(rv.teeth.find((x) => x.fdi === fdi)?.identity, !!t);
                if (state !== "measured" || !t) {
                  const nm = notMeasuredOf(fdi);
                  const label = t?.name ?? dd!.teeth.find((x) => x.fdi === fdi)?.name ?? "";
                  const word = nm ? "not measured" : blank;
                  // a whole-row refusal fills every cell: a bare name with empty cells reads as a layout fault
                  return (
                    <tr key={fdi}><td>{fdi} {label}, {nm ? "not measured" : "outline not confirmed"}</td><td className="text-center">{nm ? notMeasuredNote(nm) : blank}</td><td className="text-center">{word}</td><td className="text-center">{word}</td><td>{notMeasuredNote(nm)}</td></tr>
                  );
                }
                const own = (outlines.find((o) => o.fdi === fdi)?.poly ?? []) as { x: number; y: number }[];
                const wd = widthFromOutline(own, neighbourOf(fdi, "left"), neighbourOf(fdi, "right"), fdi, boxedOf(fdi));
                const cells = toothRowCells({
                  fdi,
                  label: `${t.name}`,
                  width: wd,
                  height: noGum
                    ? { state: "not_measured", px: null, note: "the gum margin was placed at too few teeth for this photo to trust a height", sentence: null }
                    : t.hMm == null
                      ? { state: "withheld", px: null, note: "gum margin read on the wrong structure", sentence: t.heightWithheld ?? null }
                      : { state: "ok", px: t.hMm, note: null, sentence: null },
                  presence: { state: "present", sentence: null },
                  mmPerPx: mpp,
                  calibrated: !!cal,
                });
                return (
                  <tr key={fdi}><td>{fdi} {cells.name}</td><td className="text-center" title={t.name === "Central" ? undefined : "Side teeth read narrow in a frontal photograph because the arch curves away from the camera; not corrected"}>{cells.width}</td><td className="text-center">{cells.height}</td><td className="text-center">{cells.ratio}</td><td>{cells.note}</td></tr>
                );
              });
            })()}</tbody>
            <tfoot><tr><td colSpan={5} className="break-words" data-testid="traced-reference">{refLine}</td></tr><tr><td colSpan={5} className="break-words" data-testid="design-ratio-constant">The proportional design sets crown height to width over 0.78 for each proposed outline the lip does not cap; an outline capped by the lip shows only the visible part of the crown, and its height is not that ratio. The 0.78 is a design constant, not measured on this patient, so no per-tooth ratio is taken from it.</td></tr><tr><td colSpan={5} className="break-words">* Side teeth read narrow in a frontal photo (arch curvature), not corrected. Boxes are rough (plus or minus 15%). Cast study: Acta Odontol Scand, medicaljournalssweden.se/actaodontologica/article/download/37852/43017/95597</td></tr></tfoot>
          </table></details>
        );
      })()}
      <details className={`text-sm ${muted}`}><summary className="cursor-pointer min-h-[44px] flex items-center underline">Screening notes ({findings.length})</summary><ul className="space-y-2">
        {findings.map((f) => {
          // The cant's refusal row is a refusal statement, so it is Arabic in Arabic mode like every other one.
          const arCant = lang === "ar" && f.id === "incisal-plane" && cantWithheld ? cantRefusedRowAr() : null;
          return (
          <li key={f.id} className="text-base" data-testid={`screen-${f.id}`}>
            <span className={`inline-block w-2.5 h-2.5 rounded-full mr-2 align-baseline ${dot(f.level)}`} aria-hidden />
            <span className="font-semibold">{arCant ? arCant.label : f.label}: {arCant ? arCant.value : f.value}</span>
            <span className="sr-only"> ({f.level})</span>
            <span className={`block text-sm ${muted}`}>{arCant ? arCant.note : f.note}</span>
          </li>
          );
        })}
      </ul></details>
    </section>
  );
}

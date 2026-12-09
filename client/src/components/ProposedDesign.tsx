import { useEffect, useMemo, useRef, useState } from "react";
import { getCleanFullness, setCleanFullness, getCleanIdeal, setCleanIdeal } from "@/lib/designDraw";
import { autoDesign, getDesignRefusal, getDesignFit, setDesignFit, RATIO_SETS, LIP_STEP, type RatioSetId } from "@/lib/autoDesign";
import type { ScreenInput } from "@/lib/screening";
import { drawDesignOverlay, designExport, setWithheldFdi } from "@/lib/designDraw";
import { resolveFromDesign } from "@/lib/resolvedValues";
import { edgeField, support, supportSides, wallSupport, incisalSpan, sobel, toGray, type Pt } from "@/lib/edgeSupport";
import { ANTERIOR_DESIGN_SET, isDesignTooth } from "@/lib/designSet";
import { crownGate, findWalls, gateSummary, sharedVerdicts, verticalGradient } from "@/lib/wallDetect";
import { shapeOf, drawCrown, drawIncisalArc, drawContacts, drawMidline } from "@/lib/silhouette";
import { withheldBrowserNote } from "@/lib/dentistReport";
import { marginVerdict } from "@/lib/captureMargin";
import { correctionRefusedText, designRefusedLine, cervicalNotVisibleLine, placementRefusedListLine, notPlacedLine, placedRejectedLine, placedRejectedDetailLine, checkNotRunLine } from "@/lib/withholdText";
import { designSvg } from "@/lib/designExport";
import { renderPanel, panelLayout, canvasSentence, DEFAULT_STYLE, crownIsDrawn, type ToothContour, type Crown } from "@/lib/panelRender";
import { enamelTopOf } from "@/lib/enamelTop";
import { toPhotoSpace, type PanelSpace } from "@/lib/panelSpace";
import { numberStatesForCase, type NumberState } from "@/lib/toothRowStatus";
import { documentActionsClosed } from "@/lib/stepGate";

/** Automatic proposed design on the photo. An idealized proposal from a few anchors, not a trace and not a simulated result. */
export function ProposedDesign({ ratioSet = "red75", calMm, src, input, flags, muted, card, withheld = [], shared }: { ratioSet?: RatioSetId; calMm?: number; src: HTMLCanvasElement; input: ScreenInput; flags: string[]; muted: string; card: string; withheld?: number[]; shared?: { design: ReturnType<typeof autoDesign>; rv: ReturnType<typeof resolveFromDesign> | null } }) {
  const [fit, setFit] = useState(getDesignFit());
  // The one design the flow built, when the flow built one: same arguments, so this is the same object and not a second one.
  const own = useMemo(() => autoDesign(input, src, calMm, ratioSet, fit), [input.teeth, input.face, input.region.x0, input.region.y0, src, calMm, ratioSet, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = shared ? shared.design : own;
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null);
  // The crowns the renderer placed, kept so the outline export draws the same crowns the panel drew. Not a second derivation:
  // the renderer hands them back through onCrowns in the same call that paints them.
  const drawnCrowns = useRef<Crown[]>([]);
  const [crownsDrawn, setCrownsDrawn] = useState(0);
  const [showPhoto, setShowPhoto] = useState(false);
  const [showReal, setShowReal] = useState(false);
  const [markers, setMarkers] = useState(false);
  const [more, setMore] = useState(false);
  const [full, setFull] = useState(getCleanFullness());
  const [ideal, setIdeal] = useState(getCleanIdeal());
  const [manualTick, setManualTick] = useState(0);
  useEffect(() => { const f = () => setManualTick((n) => n + 1); window.addEventListener("lumina-manual", f); return () => window.removeEventListener("lumina-manual", f); }, []);
  const [layer, setLayer] = useState<"proposal" | "traced" | "map" | "clean">("clean");
  // The refusal is decided once, in the resolved object, and the drawing reads that list: a tooth whose outline the width
  // check refused is not drawn as a finding on the canvas, in the saved image, or in the PDF that reuses this canvas.
  // FAIL CLOSED. A resolver that throws used to return null, and null spread into an empty withheld set, which is
  // indistinguishable from "nothing was refused": every surface downstream then drew every tooth and declared nothing.
  // Now a failure refuses every tooth the design carries, so the failure is visible instead of silent.
  const rvFailed = useRef(false);
  const ownRv = useMemo(() => { try { const r = d ? resolveFromDesign({ design: d }) : null; rvFailed.current = !!d && !r; return r; } catch { rvFailed.current = true; return null; } }, [d]);
  const rv = shared ? shared.rv : ownRv;
  const failedAll = useMemo(() => (rvFailed.current && d ? d.teeth.map((t) => t.fdi) : []), [d, rv]);
  // The refusal is decided once for the whole flow and passed in: this component used to recompute it from its own design
  // object, which disagreed with the Trace table on the same frame and exported an SVG that drew the two teeth the table
  // refused. The set below is the union of both, so no surface can withhold less than the table does.
  // Edge support, measured on the page from the frame's own pixels, decides whether a crown's number may print. The thresholds
  // are the three tiers on the record: verified at 0.60 within 3 px and median 3 px or less; partial above 0.30 and median 8 px
  // or less, printed only inside its own sentence; below that no width at all and a dashed trace only. Edge support is evidence,
  // never proof - it cannot tell the crown from another strong edge - so the score lives in "How this was made", never on the canvas.
  const edge = useMemo(() => {
    try {
      if (!d || !src) return null;
      const f = edgeField(src);
      const out = new Map<number, { frac3: number; median: number; tier: "verified" | "partial" | "none" }>();
      for (const t of d.teeth) {
        if (!t.real || t.real.length < 3 || !isDesignTooth(t.fdi)) continue;
        const sup = support(t.real as Pt[], f.dist, f.width, f.height, [3]);
        const frac3 = sup.frac.within3 ?? 0, median = sup.medianPx;
        const tier = frac3 >= 0.6 && median <= 3 ? "verified" : frac3 > 0.3 && median <= 8 ? "partial" : "none";
        out.set(t.fdi, { frac3, median, tier });
      }
      return out;
    } catch { return null; }
  }, [d, src]);
  const edgeNone = useMemo(() => (edge ? Array.from(edge.entries()).filter(([, v]) => v.tier === "none").map(([fdi]) => fdi).sort((a, b) => a - b) : []), [edge]);
  // Only crowns in the design set can be refused by it: a contour outside the set is not a crown that failed, it is a contour the
  // surface is not about. The set comes from designSet.ts, never from a second local definition.
  const refusedList = useMemo(() => Array.from(new Set([...(rv?.unverified ?? []), ...(rv?.notDetected ?? []), ...withheld, ...failedAll, ...edgeNone])).filter(isDesignTooth).sort((a, b) => a - b), [rv, withheld, failedAll, edgeNone]);
  const withheldKey = refusedList.join(",");
  // THE PANEL INPUTS, built once here and used by every surface: the on-screen canvas, the saved image, the share card and the
  // hook a harness reads. One construction, so the app and the harness cannot be handed two different derivations of the same
  // crown. enamelTopY is measured from the photograph; when it cannot be found for a crown the value is null and the panel does
  // not draw that crown, which is the honest answer and never a fallback to the trace's box top.
  // WHETHER A NUMBER MAY BE PRINTED IS DECIDED ONCE, by the row state, and every surface that prints one asks the same
  // function: the table's rows and this export. The export used to size a crown the resolver withheld because it asked only
  // whether a crown was drawn, which is a question about a form and never a vote on a number. FAIL CLOSED: a resolver that
  // failed refuses every tooth the design carries, so a broken resolve cannot print a number anywhere.
  const numberStates = useMemo(() => {
    const refuseAll = () =>
      new Map<number, NumberState>(
        d ? d.teeth.map((t) => [t.fdi, { ok: false, reason: "outline not confirmed" }] as [number, NumberState]) : [],
      );
    try {
      if (!d) return new Map<number, NumberState>();
      if (!rv) return refuseAll();
      return numberStatesForCase({
        teeth: d.teeth.map((t) => ({ fdi: t.fdi, real: (t.real as Pt[] | undefined) ?? null, boxed: t.boxed === true })),
        identities: rv.teeth.map((x) => ({ fdi: x.fdi, identity: x.identity })),
        tracedFdis: (d.traced ?? []).map((t) => t.fdi),
      });
    } catch {
      return refuseAll();
    }
  }, [d, rv]);

  // WHY NO FORM IS DRAWN, in the row state's own words where the row state refuses the tooth, and in the edge tier's words
  // where the row state allows a number but the contour is not evidence of the enamel edge. The edge tier decides only whether a
  // form is drawn and never gets a vote on a number, so this string is printed only for a crown the panel does not draw.
  const notDrawnReasonOf = (fdi: number) => {
    const ns = numberStates.get(fdi);
    if (ns && !ns.ok) return ns.reason ?? "outline not confirmed";
    const tier = edge?.get(fdi)?.tier;
    return tier && tier !== "verified" ? "its contour did not verify against the enamel edge" : "no form was drawn for it";
  };
  const panelTeeth = useMemo<ToothContour[]>(() => {
    if (!d || !src) return [];
    try {
      const gray = toGray(src.getContext("2d")!.getImageData(0, 0, src.width, src.height));
      const lum = new Float32Array(gray.width * gray.height);
      for (let i = 0; i < lum.length; i++) lum[i] = gray.data[i];
      return d.teeth
        .filter((t) => t.real && t.real.length >= 5 && isDesignTooth(t.fdi))
        .map((t) => {
          const top = enamelTopOf(t.fdi, t.real as Pt[], lum, src.width, src.height);
          return {
            fdi: t.fdi,
            points: t.real as Pt[],
            refused: refusedList.includes(t.fdi),
            widthVerification: edge?.get(t.fdi)?.tier === "verified" ? "verified" : "unverified",
            enamelTopY: top ? top.y : null,
            enamelTopFromTrace: false,
            // printed by the card, never decided there: the row state's own words, from the one function every surface asks
            numberWithheldReason: numberStates.get(t.fdi)?.ok === false ? numberStates.get(t.fdi)!.reason ?? "outline not confirmed" : null,
            notDrawnReason: notDrawnReasonOf(t.fdi),
          };
        });
    } catch { return []; }
  }, [d, src, refusedList, edge, numberStates]);
  // The placement's own check decides whether a design is drawn at all. A refused tooth, or a width reference that could not
  // be established, means the placement was not accepted: this panel then says so and names the tooth instead of drawing.
  // His ruling: a design drawn from a placement the system refused is not a design, and showing one is the thing he called
  // unacceptable. The label "proposal, not a result" is not a substitute for the refusal.
  const gate = useMemo(() => {
    if (refusedList.length) return { fdi: refusedList[0], width: false };
    if (d && rv && rv.reference.state === "widths_refused") return { fdi: null, width: true };
    return null;
  }, [refusedList, d, rv]);
  const gateSentence = useMemo(() => (gate ? designRefusedLine({ fdi: gate.fdi, width: gate.width }) : ""), [gate]);
  // Instrumentation for the edge-support check: off unless the debug flag is set, so an ordinary session never runs it and no
  // rendered surface changes. It measures the contours the page actually has, on the pixels the page actually decoded.
  useEffect(() => {
    try {
      if (localStorage.getItem("dbgEdge") !== "1" || !d || !src) return;
      const w = window as unknown as { __edgeSupport?: (tols?: number[]) => unknown };
      w.__edgeSupport = (tols: number[] = [2, 3, 5, 8]) => {
        const f = edgeField(src);
        const g = toGray((src as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, src.width, src.height));
        const mag = sobel(g);
        return d.teeth.filter((t) => t.real && t.real.length >= 3).map((t) => ({ fdi: t.fdi, ...support(t.real as Pt[], f.dist, f.width, f.height, tols), sides: supportSides(t.real as Pt[], f.dist, f.width, f.height), walls: wallSupport(t.real as Pt[], f.dist, f.width, f.height, 3), incisal: incisalSpan(t.real as Pt[], mag, f.width, f.height) }));
      };
      // The contours themselves, in the working image's own pixels, so a 1:1 overlay can be drawn on the source and the
      // widths can be converted to source pixels without guessing which space the table prints.
      (window as unknown as { __contours?: () => unknown }).__contours = () => ({
        srcW: src.width, srcH: src.height, canvasW: (src as HTMLCanvasElement).width, canvasH: (src as HTMLCanvasElement).height,
        // The pipeline's own verdict, tooth by tooth: a tooth is verified when it is not on the refusal list the panel itself
        // acts on, so the dump cannot disagree with what the app would print.
        refused: refusedList,
        teeth: d.teeth.filter((t) => t.real && t.real.length >= 3).map((t) => ({ verified: !refusedFdi.has(t.fdi), fdi: t.fdi, poly: ((t as unknown as { poly?: Pt[] }).poly ?? []).map((q: Pt) => [Math.round(q.x), Math.round(q.y)]), real: (t.real as Pt[]).map((q) => [Math.round(q.x), Math.round(q.y)]) })),
      });
      // The wall detector, measured on the page: did each crown's window contain a ridge pair at all, and do neighbours agree on
      // the boundary they share. Debug only, like the measurements above.
      (window as unknown as { __walls?: () => unknown }).__walls = () => {
        const g = toGray((src as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, src.width, src.height));
        const gy = verticalGradient(g);
        const set = d.teeth.filter((t) => t.real && t.real.length >= 3 && isDesignTooth(t.fdi));
        const cx = (t: { real?: Pt[] }) => (t.real ?? []).reduce((a, q) => a + q.x, 0) / ((t.real ?? []).length || 1);
        const ordered = [...set].sort((a, b) => cx(a) - cx(b));
        const lum = new Float32Array(g.width * g.height);
        for (let i = 0; i < lum.length; i++) lum[i] = g.data[i];
        const walls = ordered.map((t, i) => {
          const c = cx(t);
          const prev = i > 0 ? cx(ordered[i - 1]) : c - 100, next = i < ordered.length - 1 ? cx(ordered[i + 1]) : c + 100;
          return findWalls(t.fdi, t.real as Pt[], gy, src.width, src.height, lum, (prev + c) / 2, (c + next) / 2);
        });
        // The gate is per crown and needs BOTH walls to be contact-class. Agreement is reported beside it because agreement on a
        // highlight is still agreement, and reading the two together is the only way to see that.
        const gate = crownGate(walls);
        return { width: g.width, height: g.height, walls, shared: sharedVerdicts(walls), gate, summary: gateSummary(gate) };
      };
      // Debug only: an UNMARKED crop of the frame around a wall's column, for reading the valley row by eye, blind to where the
      // detector put it. Scaled 6x with nearest-neighbour; source row = y0 + py / 6, source column = x - half + px / 6.
      // The incisal audit, for the acceptance check only: per drawn tooth, the traced outline's lowest rows against the photo
      // itself. It reads the outline and the pixels, never the mask, so it cannot be fooled by the same bad polygon twice.
      // One dump, with its own coordinate space declared in the file: a dump without its frame is a guess with numbers in it.
      // Debug only: the design's own record of what it named and where, so the naming can be printed beside the
      // detections it was given instead of inferred from the drawing it produced.
      (window as unknown as { __arch?: () => unknown }).__arch = () => ({
        arch: d.arch,
        traced: d.traced,
        counts: (d as { counts?: unknown }).counts ?? null,
        teeth: d.teeth.map((t) => ({ fdi: t.fdi, name: t.name, side: t.side, hasReal: !!(t.real && t.real.length >= 3) })),
      });
      (window as unknown as { __contourDump?: () => unknown }).__contourDump = () => {
        const img = src as HTMLCanvasElement;
        const set = d.teeth.filter((t) => t.real && t.real.length >= 3);
        return {
          kind: "lumina-contours", version: 1,
          space: "working", // the app's decoded working image, not the source file and not a crop
          frame: { w: img.width, h: img.height },
          // The source size is supplied by whoever loads the file (a canvas has no natural size); k is source over working.
          k: +(((window as unknown as { __srcDims?: [number, number] }).__srcDims?.[0] ?? img.width) / img.width).toFixed(6),
          cropOrigin: [0, 0],
          source: (() => { const s2 = (window as unknown as { __srcDims?: [number, number] }).__srcDims; return { w: s2?.[0] ?? img.width, h: s2?.[1] ?? img.height }; })(),
          teeth: set.map((t) => ({ fdi: t.fdi, label: t.name, points: t.real!.map((q) => [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10]) })),
          photoPng: img.toDataURL("image/png"),
        };
      };
      (window as unknown as { __incisalAudit?: () => unknown }).__incisalAudit = () => {
        const g = (src as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, src.width, src.height);
        const W = g.width, H = g.height, D = g.data;
        const red = (x: number, y: number) => { const k = (y * W + x) * 4; return D[k] - (D[k + 1] + D[k + 2]) / 2; };
        const set = d.teeth.filter((t) => t.real && t.real.length >= 8 && isDesignTooth(t.fdi));
        const rows = set.map((t) => {
          const poly = t.real!;
          const ys = poly.map((q) => q.y);
          const bottomAt = new Map<number, number>();
          for (const q of poly) { const c = Math.round(q.x); if (!bottomAt.has(c) || q.y > bottomAt.get(c)!) bottomAt.set(c, q.y); }
          const top = Math.round(Math.min(...ys));
          let cols = 0, within = 0, samples = 0, lip = 0, sum = 0;
          // Relative to the outline's own interior level, because the absolute lip level moves with the frame's light.
          const inside: number[] = [];
          for (const q of poly) { const cx = Math.round(q.x), cy = Math.round(q.y); if (cx >= 0 && cx < W && cy >= 0 && cy < H) inside.push(red(cx, cy)); }
          inside.sort((a, b) => a - b);
          const enamel = inside.length ? inside[inside.length >> 1] : 0;
          const lipAt = enamel + LIP_STEP;
          for (const [c, b] of bottomAt) {
            if (c < 0 || c >= W || b < 0 || b >= H) continue;
            cols++;
            let edge = -1;
            for (let y = Math.max(0, top); y < H - 1; y++) if (red(c, y) > lipAt && red(c, y + 1) > lipAt) { edge = y; break; }
            if (edge >= 0 && b <= edge + 2) within++;
            for (let y = Math.round(b) - 1; y <= Math.round(b); y++) {
              if (y < 0 || y >= H) continue;
              const sc = red(c, y); samples++; sum += sc; if (sc > lipAt) lip++;
            }
          }
          return { fdi: t.fdi, bottom: Math.round(Math.max(...ys)), cols, within, lipFrac: samples ? +(lip / samples).toFixed(2) : null, meanScore: samples ? Math.round(sum / samples) : null };
        });
        // Per-column evidence for the three teeth that disagree between the two readers: the outline's bottom row, the row the
        // colour edge is found at, and the score at the rows either side, so the disagreement is numbers rather than argument.
        const profiles = ((window as unknown as { __wantProfiles?: boolean }).__wantProfiles ? rows.slice(0, 3) : []).map((r) => {
          const t = set.find((q) => q.fdi === r.fdi)!;
          const bottomAt = new Map<number, number>();
          for (const q of t.real!) { const c = Math.round(q.x); if (!bottomAt.has(c) || q.y > bottomAt.get(c)!) bottomAt.set(c, q.y); }
          const cols = [...bottomAt.entries()].sort((a, b) => a[0] - b[0]).filter((_, i) => i % 4 === 0).map(([c, b]) => {
            const row: Record<string, number> = { x: c, bottom: Math.round(b) };
            for (let d = -6; d <= 4; d += 2) { const y = Math.round(b) + d; if (y >= 0 && y < H && c >= 0 && c < W) row["s" + d] = Math.round(red(c, y)); }
            return row;
          });
          // The polygon's own lowest point, and the photograph at it and the three rows under it: RGB, so the other reader's
          // numbers can be compared pixel for pixel rather than by score.
          const low = t.real!.reduce((a, q) => (q.y > a.y ? q : a), t.real![0]);
          const rgb = (x: number, y: number) => {
            const cx = Math.round(x), cy = Math.round(y);
            if (cx < 0 || cy < 0 || cx >= W || cy >= H) return null;
            const k = (cy * W + cx) * 4;
            return { x: cx, y: cy, rgb: [D[k], D[k + 1], D[k + 2]], score: Math.round(red(cx, cy)) };
          };
          return { fdi: r.fdi, cols, lowest: [0, 1, 2, 3].map((d) => rgb(low.x, low.y + d)) };
        });
        // Every canvas on the page, its size, and the pixel at each tooth's lowest point: the polygon's frame against each
        // canvas's frame, so a units mistake shows as a number rather than an argument.
        const canvases = Array.from(document.querySelectorAll("canvas")).map((c) => {
          let px: unknown = null;
          try {
            const g2 = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
            const lo = rows[1] ? { x: 386, y: 318 } : null;
            if (lo && lo.x < c.width && lo.y < c.height) {
              const k = (lo.y * c.width + lo.x) * 4;
              px = { at: [lo.x, lo.y], rgb: [g2.data[k], g2.data[k + 1], g2.data[k + 2]] };
            }
          } catch (e) { px = String(e).slice(0, 60); }
          return { w: c.width, h: c.height, px };
        });
        // The gap line, measured and not chosen: per column, from the crown's mid height downward, the largest drop in luma and
        // the row it happens on, with the luma above and below it. No threshold is applied here; the numbers are the evidence.
        const luma = (x: number, y: number) => { const k = (y * W + x) * 4; return (D[k] + D[k + 1] + D[k + 2]) / 3; };
        const gaps = set.map((t) => {
          const xs = t.real!.map((q) => q.x), ys = t.real!.map((q) => q.y);
          const top = Math.round(Math.min(...ys)), bot = Math.round(Math.max(...ys));
          const bottomAt = new Map<number, number>();
          for (const q of t.real!) { const c = Math.round(q.x); if (!bottomAt.has(c) || q.y > bottomAt.get(c)!) bottomAt.set(c, q.y); }
          const mid = Math.round((top + bot) / 2);
          const drops: { x: number; row: number; drop: number; above: number; below: number }[] = [];
          for (const [c, b] of bottomAt) {
            if (c < 0 || c >= W) continue;
            let best = { row: -1, drop: 0, above: 0, below: 0 };
            for (let y = mid; y < Math.min(b, H - 2); y++) {
              const a2 = luma(c, y), d2 = luma(c, y + 1);
              if (a2 - d2 > best.drop) best = { row: y, drop: a2 - d2, above: Math.round(a2), below: Math.round(d2) };
            }
            if (best.row >= 0) drops.push({ x: c, ...best });
          }
          drops.sort((p1, p2) => p1.drop - p2.drop);
          const med = (v: number[]) => (v.length ? v.slice().sort((p1, p2) => p1 - p2)[v.length >> 1] : null);
          return {
            fdi: t.fdi, top, bot, cols: drops.length,
            dropMed: med(drops.map((q) => q.drop)), aboveMed: med(drops.map((q) => q.above)), belowMed: med(drops.map((q) => q.below)),
            rowMed: med(drops.map((q) => q.row)),
            best: drops.slice(-3).map((q) => ({ x: q.x, row: q.row, drop: q.drop, above: q.above, below: q.below })),
          };
        });
        // Where the tip is lost: the mask's own vertical extent against the traced polygon's. If the mask reaches the cusp and the
        // polygon does not, the loss is in the contour stage (thinning, RDP, Chaikin); if the mask stops short, it is the engine.
        const extent = (img2: { data: Uint8ClampedArray; width: number; height: number } | undefined | null) => {
          if (!img2) return null;
          let top = -1, bot = -1;
          for (let y = 0; y < img2.height; y++) {
            let any = false;
            for (let x = 0; x < img2.width; x++) if (img2.data[(y * img2.width + x) * 4 + 3] > 127) { any = true; break; }
            if (any) { if (top < 0) top = y; bot = y; }
          }
          return top < 0 ? null : { top, bot, h: bot - top + 1 };
        };
        const tip = (d.teeth as unknown as { fdi: number; own?: ImageData; full?: ImageData; real?: Pt[] }[])
          .filter((t) => t.real && t.real.length >= 3)
          .map((t) => {
            const ys = t.real!.map((q) => q.y);
            const own = extent(t.own), full = extent(t.full);
            return { fdi: t.fdi, poly: { top: Math.round(Math.min(...ys)), bot: Math.round(Math.max(...ys)) }, own, full };
          });
        return { size: [W, H], rows, profiles, gaps, tip, canvases, bbox: d.bbox, diag: { teeth: d.teeth.length, withReal: d.teeth.filter((t) => t.real && t.real.length).length, design: d.teeth.filter((t) => isDesignTooth(t.fdi)).length, fdis: d.teeth.map((t) => t.fdi) } };
      };
      (window as unknown as { __wallCrop?: (x: number, y0: number, y1: number, half?: number) => string }).__wallCrop = (x, y0, y1, half = 30) => {
        const k = 6, c = document.createElement("canvas");
        c.width = half * 2 * k; c.height = Math.max(1, Math.round((y1 - y0) * k));
        const g2 = c.getContext("2d")!; g2.imageSmoothingEnabled = false;
        g2.drawImage(src as HTMLCanvasElement, x - half, y0, half * 2, y1 - y0, 0, 0, c.width, c.height);
        return c.toDataURL("image/png");
      };
      // Whether the image actually supports each part of an outline. Two measures, both along the contour's own normal, both
      // reported with the window they were computed in so a number never travels without it:
      //   edge - |L(p - o*n) - L(p + o*n)| / (2o), at o = 2 and o = 3, because two people measuring the same thing at
      //          different offsets get different numbers and a difference would otherwise read as a regression.
      //   drop - mean luminance 2 to 6 px inward minus mean luminance 2 to 6 px outward, inward being toward the crown's
      //          centroid. Positive means the outside is darker than the crown, which is what a real boundary looks like, and
      //          it separates a silhouette from shading on the face. The window is never widened outward: on an interproximal
      //          wall the dark embrasure is only a few pixels wide and a wider window steps over it onto the next crown.
      (window as unknown as { __outline?: () => unknown }).__outline = () => {
        const g = toGray((src as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, src.width, src.height));
        const lum = new Float32Array(g.width * g.height);
        for (let i = 0; i < lum.length; i++) lum[i] = g.data[i];
        const at = (x: number, y: number) => {
          const X = Math.round(x), Y = Math.round(y);
          if (X < 1 || Y < 1 || X >= g.width - 1 || Y >= g.height - 1) return null;
          return lum[Y * g.width + X];
        };
        const set = d.teeth.filter((t) => t.real && t.real.length >= 3 && isDesignTooth(t.fdi));
        return set.map((t) => {
          const pts = t.real as Pt[];
          const n = pts.length;
          const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          const w = x1 - x0, h = y1 - y0;
          const cxc = xs.reduce((a, b) => a + b, 0) / n, cyc = ys.reduce((a, b) => a + b, 0) / n;
          const measure = pts.map((p, i) => {
            const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
            let nx = -(b.y - a.y), ny = b.x - a.x;
            const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
            // inward is toward the centroid, so the sign of the normal does not depend on the point order
            const inward = (cxc - p.x) * nx + (cyc - p.y) * ny > 0 ? 1 : -1;
            const edge = (o: number) => {
              const l = at(p.x - nx * o, p.y - ny * o), r = at(p.x + nx * o, p.y + ny * o);
              return l === null || r === null ? 0 : Math.abs(r - l) / (2 * o);
            };
            const band = (from: number, to: number, sign: number) => {
              let sum = 0, cnt = 0;
              for (let k = from; k <= to; k++) { const v = at(p.x + sign * nx * k, p.y + sign * ny * k); if (v !== null) { sum += v; cnt++; } }
              return cnt ? sum / cnt : null;
            };
            const inside = band(2, 6, inward), outside = band(2, 6, -inward);
            return { p, e2: edge(2), e3: edge(3), drop: inside === null || outside === null ? null : inside - outside };
          });
          const region = (pred: (q: Pt) => boolean) => {
            const rows = measure.filter((m) => pred(m.p));
            const med = (v: number[]) => (v.length ? +v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)].toFixed(1) : 0);
            const drops = rows.map((m) => m.drop).filter((v): v is number => v !== null);
            return {
              n: rows.length,
              edge2: med(rows.map((m) => m.e2)), edge3: med(rows.map((m) => m.e3)),
              drop: med(drops),
              shareDrop30: drops.length ? +(drops.filter((v) => v > 30).length / drops.length).toFixed(2) : 0,
            };
          };
          return {
            fdi: t.fdi, box: { x0, x1, y0, y1, w, h }, n,
            windows: { edgeOffsets: [2, 3], dropInward: [2, 6], dropOutward: [2, 6] },
            left: region((q) => q.x <= x0 + w * 0.2), right: region((q) => q.x >= x1 - w * 0.2),
            cervical: region((q) => q.y <= y0 + h * 0.33), incisal: region((q) => q.y >= y1 - h * 0.33),
            all: region(() => true),
          };
        });
      };
      // The exact inputs this surface hands the renderer, so a harness can render the same frame from the same objects instead of
      // from a second derivation of them. Debug only, like the hooks above.
      // The same objects the surfaces are given, plus the verdict in the shape the harness reads: a bare widthVerification field
      // is ignored there and every crown would come back unverified, which is a difference between two drawings that looks like
      // a defect in one of them.
      // These numbers are in the page's own canvas space and they now say so. The panel's pixels are the photograph's,
      // and the two boxes are not the same: a harness that reads these rows as photo pixels draws the whole panel at
      // 81 per cent scale, which reads as "the app's contour is in the wrong place" rather than as a unit error. So the
      // export names its space, and the photo-space export goes through the one named conversion, which throws when the
      // boxes cannot be reconciled instead of scaling by a constant that is right for this photograph only.
      const panelSpace: PanelSpace = { name: "working", width: src.width, height: src.height };
      const harnessTeeth = () =>
        panelTeeth.map((t) => ({
          ...t,
          verified: t.widthVerification === "verified",
          edgeSupport: edge?.get(t.fdi) ? { within3px: edge.get(t.fdi)!.frac3, medianPx: edge.get(t.fdi)!.median } : null,
        }));
      (window as unknown as { __panelInputs?: () => unknown }).__panelInputs = () => ({ space: panelSpace, teeth: harnessTeeth() });
      (window as unknown as { __panelInputsPhoto?: (w: number, h: number) => unknown }).__panelInputsPhoto = (
        width: number,
        height: number,
      ) => {
        const photo: PanelSpace = { name: "photo", width, height };
        const out = toPhotoSpace(harnessTeeth(), panelSpace, photo);
        return { space: photo, kx: out.kx, ky: out.ky, teeth: out.teeth };
      };
      // The drawing, rendered from the contours the page holds, at 1:1 on the source resolution, so a panel can be judged beside
      // a reference. Debug only, like the measurements above.
      (window as unknown as { __drawPanel?: () => string }).__drawPanel = () => {
        const k = 1572 / src.width;
        const c = document.createElement("canvas");
        c.width = 1572; c.height = Math.round(src.height * k);
        const g = c.getContext("2d")!;
        g.drawImage(src, 0, 0, c.width, c.height);
        g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(0, 0, c.width, c.height);
        g.scale(k, k);
        // Only the crowns whose contour matches the crown's own visible width at the incisal third carry the arc and the contact
        // lines: an arc through a contour sitting on the gum would swing the whole curve, which is worse than no arc.
        const shapes = d.teeth
          .filter((t) => t.real && t.real.length >= 3)
          .map((t) => ({ t, sh: shapeOf(t.fdi, t.real as Pt[]) }))
          .filter(({ t }) => { const s2 = incisalSpan(t.real as Pt[], sobel(toGray(src.getContext("2d")!.getImageData(0, 0, src.width, src.height))), src.width, src.height); return s2.ratio > 0.7 && s2.ratio < 1.6; })
          .map(({ sh }) => sh);
        for (const sh of shapes) drawCrown(g, sh, { color: "#ffffff", lw: 2.4 / k });
        drawIncisalArc(g, shapes, { color: "#38bdf8", lw: 2.2 / k });
        drawContacts(g, shapes, { color: "#f472b6", lw: 1.6 / k });
        drawMidline(g, shapes, { color: "#facc15", lw: 1.6 / k, y0: 0, y1: c.height / k });
        return c.toDataURL("image/png");
      };
    } catch { /* no canvas, no measurement */ }
  }, [d, src]);
  // The same refusal reaches the export state, so the Share card and the report cannot draw what this panel refused.
  useEffect(() => { designExport.refused = gate ? { fdi: gate.fdi, width: gate.width, sentence: gateSentence } : null; return () => { designExport.refused = null; }; }, [gateSentence]);
  // The denominator is the anterior design set - the six front crowns, FDI 11 to 23 - not every contour the finder produced.
  // A fourth-molar-region contour must not inflate the count, and a tooth outside the design set must not be presented as one of
  // the six. Six when the design has none of them, so the sentence never reads "0 of 0".
  const anteriorCount = d ? d.teeth.filter((t) => isDesignTooth(t.fdi)).length : 0;
  // The two states are computed separately and never merged: a tooth with no placement at all is an invitation, a tooth that was
  // placed and failed the check is the system doing its job. One must not stand in for the other.
  const notPlaced = useMemo(() => (d ? d.teeth.filter((t) => isDesignTooth(t.fdi) && (!t.real || t.real.length < 3)).map((t) => t.fdi).sort((a, b) => a - b) : []), [d]);
  // Three states from two facts. No contour: not placed. Contour and no verdict recorded for it: the check has not run - null is
  // the absence of a check, not a rejection. Contour and a verdict of false: placed and did not pass. Only a verdict of true
  // gets a form.
  const checkNotRun = useMemo(() => (d ? d.teeth.filter((t) => isDesignTooth(t.fdi) && t.real && t.real.length >= 3 && !(edge && edge.has(t.fdi))).map((t) => t.fdi).sort((a, b) => a - b) : []), [d, edge]);
  const placedRejected = useMemo(() => refusedList.filter((fdi) => !notPlaced.includes(fdi) && !checkNotRun.includes(fdi)), [refusedList, notPlaced, checkNotRun]);
  // A PARTIAL PLACEMENT DID NOT PASS THE CHECK EITHER, and it is named with the word the expansion prints for it. The count and
  // the list used to be the refusals alone, so a partial tooth was in neither: the card said three while four had failed, and the
  // one it dropped was the tooth sitting bare on the canvas. This changes no drawing: the verified requirement for a form is
  // untouched.
  const placedRejectedDetail = useMemo(() => {
    const partial = d
      ? d.teeth.filter((t) => isDesignTooth(t.fdi) && t.real && t.real.length >= 3 && edge?.get(t.fdi)?.tier === "partial").map((t) => t.fdi)
      : [];
    const fdis = Array.from(new Set([...placedRejected, ...partial])).sort((a, b) => a - b);
    return fdis.map((fdi) => ({ fdi, word: edge?.get(fdi)?.tier === "partial" ? "partial edge support" : edge?.get(fdi)?.tier === "none" ? "no edge support" : "outline not confirmed" }));
  }, [d, placedRejected, edge]);
  const placementLine = [
    notPlaced.length ? notPlacedLine(notPlaced, Math.max(anteriorCount, 6)) : "",
    checkNotRun.length ? checkNotRunLine(checkNotRun, Math.max(anteriorCount, 6)) : "",
    placedRejectedDetail.length ? placedRejectedDetailLine(placedRejectedDetail, Math.max(anteriorCount, 6)) : "",
  ].filter(Boolean).join(" ");
  const refusedFdi = useMemo(() => new Set(refusedList), [refusedList]);
  // A correction tells a dentist what to do to enamel, so a refused tooth gets no row at all: no number, no direction, no
  // amount, and a line saying the measurement was refused.
  const corr = useMemo(() => {
    const rows = d ? d.corrections.map((text, i) => ({ text, fdi: d.correctionsFdi?.[i] ?? -1 })) : [];
    return {
      shown: rows.filter((r) => !refusedFdi.has(r.fdi)),
      refused: Array.from(new Set(rows.filter((r) => refusedFdi.has(r.fdi)).map((r) => r.fdi))).sort((a, b) => a - b),
    };
  }, [d, refusedFdi]);
  useEffect(() => {
    setWithheldFdi(refusedList.length ? new Set<number>(refusedList) : null);
  }, [withheldKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!d || !a.current || !b.current) { designExport.canvas = null; designExport.crop = null; return; }
    const bb = d.bbox, w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
    // the clean layer draws only the outlines, the midline and the incisal arc, so its crop is the row's own box with a
    // small margin: the design reads at the size of a reference close-up. The midline and the arc are not allowed to
    // widen the crop; they run off the edge instead, which is how a reference drawing crops. The labelled layers keep
    // the wide crop because their width numbers and gum line sit above and beside the row.
    // the clean layer also draws the further detected teeth beyond the front six, so the crop takes them in: a row
    // cropped to the front six alone cuts the last outline at the edge of the picture
    // The crop is the front row itself. An extra contour outside the row is still drawn, but it does not widen the picture:
    // on his photo the two extras stretch the crop by more than half its width, which shrinks the six front teeth to about
    // 20 px tall on a phone. Cropping to the row lets that outline run off the edge, which is what a reference close-up does.
    const kx0 = bb.x0, kx1 = bb.x1, ky0 = bb.y0, ky1 = bb.y1;
    const kw = kx1 - kx0, kh = ky1 - ky0;
    const padX = kw * (layer === "clean" ? 0.08 : 0.18), padY = kh * (layer === "clean" ? 0.16 : 0.5);
    const sx = Math.max(0, kx0 - padX), sy = Math.max(0, ky0 - padY);
    const sw = Math.min(src.width - sx, kw + 2 * padX), sh = Math.min(src.height - sy, kh + 2 * padY);
    const scale = Math.min(2.6, 900 / sw);
    // THE CAPTION IS SIZED WHERE IT IS READ, NOT WHERE IT IS DRAWN. The card shows this canvas at whatever width its column
    // gives it, so a caption chosen as a fraction of the canvas is body size only if that fraction happens to match that
    // width. The card measures its own body font size and the CSS width it gives the canvas and passes both, the way
    // colours.band is passed; the renderer does the arithmetic, and nothing about this frame's width lives in either tree.
    // colours.band is the card's own surface, read from the live theme, so the band is the card's surface in every mode.
    const cardEl = (b.current?.closest("section") as HTMLElement | null) ?? null;
    const cardStyle = cardEl ? getComputedStyle(cardEl) : null;
    const displayWidth = b.current?.clientWidth ?? 0;
    const bodyCss = cardStyle ? parseFloat(cardStyle.fontSize) : 0;
    const display = displayWidth > 0 && Number.isFinite(bodyCss) && bodyCss > 0 ? { cssPx: bodyCss, displayWidth } : undefined;
    // The card's surface is not always on the section itself: the theme paints it on an ancestor, so the first ancestor with
    // a background that is not transparent is the surface the band must match. A transparent result is passed as nothing,
    // which leaves the renderer's default rather than a colour invented here.
    let surfaceEl: HTMLElement | null = cardEl;
    let surface: { band: string } | undefined;
    for (let i = 0; i < 6 && surfaceEl; i++) {
      const bg = getComputedStyle(surfaceEl).backgroundColor;
      if (bg && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(bg)) {
        surface = { band: bg };
        break;
      }
      surfaceEl = surfaceEl.parentElement;
    }
    // The panel is taller than the frame by its band, so the canvas is sized from the layout the renderer returns and never
    // from the photograph: a canvas cut to the frame clips the sentence, which is the defect the band exists to fix.
    const panelStyle = (w: number, h: number) => ({
      width: w,
      height: h,
      ...(display ? { body: display } : {}),
      ...(surface ? { colours: { ...DEFAULT_STYLE.colours, band: surface.band } } : {}),
    });
    for (const [c, after] of [[a.current, false], [b.current, true]] as const) {
      c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
      const g = c.getContext("2d")!;
      g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
      if (!after) continue;
      g.save();
      if (layer === "proposal" || layer === "clean") {
        // The product surface is drawn by the renderer, not beside it: one call, the crop as its photograph, and the panel's own
        // rules - only crowns the design covers and that carry a verdict, nothing above the enamel line, nothing at all for a
        // refused crown. Both product layers - the default Outline view and Proposed - go through it, so there is one drawing on
        // every surface a dentist can reach; the debug layers below keep the older overlay, where a dashed trace is still allowed.
        const crop = document.createElement("canvas");
        crop.width = Math.round(sw); crop.height = Math.round(sh);
        crop.getContext("2d")!.drawImage(src, sx, sy, sw, sh, 0, 0, crop.width, crop.height);
        g.setTransform(1, 0, 0, 1, 0, 0);
        // The crop is a window onto the photograph, so the contours are shifted into the crop's own coordinates. Without this the
        // panel draws them where they sit in the whole frame and they land off the edge of a canvas that starts at sx, sy.
        const cropTeeth = panelTeeth.map((t) => ({
          ...t,
          points: t.points.map((q) => ({ x: q.x - sx, y: q.y - sy })),
          enamelTopY: t.enamelTopY === null || t.enamelTopY === undefined ? t.enamelTopY : t.enamelTopY - sy,
        }));
        // The frame's own size is what the panel is asked to draw; the canvas is then cut to what it returned, which is the
        // frame plus the band. Passing the enlarged height back in would stretch the photograph into the band and push the
        // sentence off the canvas - the export showed exactly that on the first attempt.
        const frameW = c.width, frameH = c.height;
        const probe = document.createElement("canvas").getContext("2d")!;
        probe.canvas.width = frameW;
        probe.canvas.height = frameH + Math.round(frameH * 0.6);
        const lay = renderPanel(probe, { image: crop, teeth: cropTeeth, style: panelStyle(frameW, frameH), calibrated: d?.scaleTag === "calibrated" });
        if (lay && lay.height > frameH) {
          c.width = lay.width;
          c.height = lay.height;
          g.setTransform(1, 0, 0, 1, 0, 0);
        }
        renderPanel(g, { image: crop, teeth: cropTeeth, style: panelStyle(frameW, frameH), calibrated: d?.scaleTag === "calibrated" });
      } else {
        g.scale(scale, scale); g.translate(-sx, -sy);
        drawDesignOverlay(g, d, sw, sh, Math.max(1.1, sw / 420), showReal, layer === "traced", markers, { w: src.width, h: src.height }, layer === "map", false);
      }
      g.restore();
    }
    // full-size copy for the saved image and the report
    const full = document.createElement("canvas");
    // The saved image, the share card and the report read this canvas, so it is the same drawing as the screen and not a second
    // one: a parallel path here is how the export came to disagree with the panel it was exporting. It is sized from the same
    // returned layout, because an export cut to the frame's height drops the honesty sentence - the caption defect, one file later.
    const fullProbe = document.createElement("canvas").getContext("2d")!;
    fullProbe.canvas.width = src.width;
    fullProbe.canvas.height = src.height + Math.round(src.height * 0.6);
    const fullLay =
      layer === "proposal" || layer === "clean"
        ? renderPanel(fullProbe, { image: src, teeth: panelTeeth, style: panelStyle(src.width, src.height), calibrated: d?.scaleTag === "calibrated" })
        : null;
    full.width = fullLay ? fullLay.width : src.width;
    full.height = fullLay ? fullLay.height : src.height;
    const fg = full.getContext("2d")!; fg.drawImage(src, 0, 0);
    // The drawn list is published here, in the same callback that paints the crowns, so the footer and the picture come from
    // one fact. A layer that draws no panel publishes an empty list rather than leaving the last one standing.
    designExport.drawn = [];
    if (layer === "proposal" || layer === "clean") renderPanel(fg, { image: src, teeth: panelTeeth, style: panelStyle(src.width, src.height), calibrated: d?.scaleTag === "calibrated", onCrowns: (cs) => { drawnCrowns.current = cs.filter((c) => crownIsDrawn(c) && c.ring.length >= 3); setCrownsDrawn(drawnCrowns.current.length); designExport.drawn = drawnCrowns.current.map((c) => c.fdi); } });
    else drawDesignOverlay(fg, d, src.width, src.height, Math.max(1.1, w / 420), false, layer === "traced", markers, { w: src.width, h: src.height }, layer === "map", false);
    designExport.withheld = refusedList.slice();
    // A PARTIAL TOOTH IS NEITHER DRAWN NOR WITHHELD, and the page's grade line could not see it: it counted the identity refusals
    // alone, so "3 of 6 outlines not confirmed" read as though the fourth tooth were fine. Published here, from the same edge verdict
    // the placement line uses, so the page cannot describe a different set.
    designExport.partial = placedRejectedDetail.filter((x) => x.word === "partial edge support").map((x) => x.fdi);
    designExport.layer = layer;
    try { window.dispatchEvent(new Event("lumina:design-drawn")); } catch { /* no window (server render) */ }
    designExport.canvas = full; designExport.crop = { sx, sy, sw, sh }; // stays after this tab closes: the saved image and report read it
    // A machine-readable signal that this panel has finished drawing, so an automated check waits for the render rather than for a
    // clock. It is the only reliable "the panel is up" fact the page emits, and without it a slow frame is indistinguishable from
    // a broken one.
    try { (b.current?.closest("section") as HTMLElement | null)?.setAttribute("data-drawn", "1"); } catch { /* no section */ }
  }, [d, src, showReal, layer, markers, full, ideal, manualTick, withheldKey]);
  // FAIL CLOSED, ONE PLACE. A frame whose photo checks failed draws no design here. The refusal sentence is computed
  // once by the page that holds the capture quality (studio.tsx, captureRefusal) and is printed by the design step's
  // refusal card, which carries the Retake action; this panel draws nothing and says nothing, so one sentence appears
  // on the screen rather than two. No verdict is not a failure: the printed report and the panel fixtures have none
  // and keep drawing.
  if (input.captureRefusal) return null;
  if (!d) return <section className={card} data-testid="proposed-design"><h3 className="text-xl font-semibold">Design</h3><p className={muted}>{getDesignRefusal() || "Fewer than 3 upper teeth were found, so no design is drawn."} Retake with all six upper front teeth in view, camera level and facing the mouth.</p></section>;
  // THE COUNT GATE: a case whose own lists disagree about which teeth it has is not drawn. The chips name teeth, and a name
  // is exactly what a disagreeing count cannot support.
  if (d.count?.disagree) return <section className={card} data-testid="proposed-design"><h3 className="text-xl font-semibold">Design</h3><p className={muted}>{d.count.reason}</p></section>;
  // Nothing is drawn on a refused placement: no canvas, no export button, no corrections list. The sentence names the tooth
  // that holds the design up and the action that fixes it, and it reads as a refusal rather than a test notice.

  const btn = (on: boolean) => `min-h-[40px] px-4 rounded-full text-sm border ${on ? "lu-btn text-white border-transparent" : "border-white/25"}`;
  return (
    <section className="space-y-2 pt-1" data-testid="proposed-design">
      {/* heading and the More toggle share one row: on a phone a separate row for a two-word control pushed the design
          canvas further down the page than the heading did */}
      {placementLine && <p role="alert" className="text-base font-semibold" data-testid="design-refused">{placementLine}</p>}
      {/* The capture refusal is its own line: a different cause with a different action for the dentist, never merged with the
          placement one. */}
      {d && !d.gumShown && <p className="text-base font-semibold" data-testid="cervical-not-visible">{cervicalNotVisibleLine()}</p>}
      <div className="flex items-baseline justify-between gap-2"><h3 className="text-xl font-semibold">Design outline</h3>
        <div className="flex items-baseline gap-3">
          <span className={`text-xs ${muted}`}>proposal, not a result</span>
          <button type="button" className="text-sm underline text-white/70 min-h-[28px]" aria-expanded={more} data-testid="more-menu" onClick={() => setMore((v) => !v)}>More</button>
        </div>
      </div>
      {more && <div className="flex flex-col gap-2 pt-1" data-testid="more-panel">
        <div className="flex gap-1" role="group" aria-label="Photo or design">
          <button type="button" className={btn(!showPhoto)} aria-pressed={!showPhoto} onClick={() => setShowPhoto(false)}>Design</button>
          <button type="button" className={btn(showPhoto)} aria-pressed={showPhoto} onClick={() => setShowPhoto(true)}>Photo</button>
        </div>
        <div className="flex gap-1 flex-wrap">
        <button type="button" className={btn(layer === "clean")} aria-pressed={layer === "clean"} data-testid="layer-clean" onClick={() => setLayer("clean")}>Outline</button>
        <button type="button" className={btn(layer === "proposal")} aria-pressed={layer === "proposal"} data-testid="layer-proposal" onClick={() => setLayer("proposal")}>Proposed</button>
        <button type="button" className={btn(layer === "traced")} aria-pressed={layer === "traced"} data-testid="layer-traced" onClick={() => setLayer("traced")}>Traced outline</button>
        <button type="button" className={btn(layer === "map")} aria-pressed={layer === "map"} data-testid="layer-map" onClick={() => setLayer("map")}>Add / reduce</button>
        </div>
      {/* Fit mode changes the PROPOSED outlines (and the corrections list), not the clean Outline layer, which is always
          fitted to the photographed teeth. Shown only where it applies, so it cannot read as a switch over the default
          view; the clean layer's own control is "Idealized ovals" below. */}
      {layer !== "clean" && (
      <div className="flex gap-1" role="group" aria-label="Design mode" data-testid="fit-mode">
        <button type="button" className={btn(fit === "own")} aria-pressed={fit === "own"} data-testid="fit-own" onClick={() => { setDesignFit("own"); setFit("own"); }}>Fitted to each tooth</button>
        <button type="button" className={btn(fit === "ideal")} aria-pressed={fit === "ideal"} data-testid="fit-ideal" onClick={() => { setDesignFit("ideal"); setFit("ideal"); }}>Ideal proportions</button>
      </div>
      )}
      {layer === "clean" && d && d.traced.length + d.extra.length < 6 && <p className="text-amber-200 text-sm" data-testid="few-teeth">Only {d.traced.length + d.extra.length} teeth outlined. {d.unresolved && d.unresolved.length ? `${d.unresolved.length === 1 ? "One position" : `${d.unresolved.length} positions`} (${d.unresolved.map((u) => u.fdi).join(", ")}) could not be resolved, so nothing is named there and the note below says why.` : "Check the ends of the row."} Use Trace to fix or add an outline.</p>}
      {layer === "clean" && <button type="button" className={btn(ideal)} aria-pressed={ideal} data-testid="tight-crown" onClick={() => { setCleanIdeal(!ideal); setIdeal(!ideal); }}>Idealized ovals</button>}
      {layer === "clean" && false && <label className="flex items-center gap-2 min-h-[44px] text-sm" data-testid="fullness"><span>Outline fullness</span><input type="range" min={0} max={12} step={1} value={full} onChange={(e) => { const v = Number(e.target.value); setCleanFullness(v); setFull(v); }} className="flex-1" aria-label="Outline fullness percent" /><span>{full}%</span></label>}
      {layer === "clean" && full > 6 && <p className={`${muted} text-xs`}>Display only: the outlines are drawn larger about each tooth centre. Neighbouring outlines can overlap at high values. No measurement uses this setting.</p>}
      {layer === "traced" && <label className="flex items-center gap-2 min-h-[40px] text-sm"><input type="checkbox" checked={markers} onChange={(e) => setMarkers(e.target.checked)} data-testid="show-contacts" />Show markers: contact points (cyan, from the outlines) and the estimated gum edge (pink, only where found, can sit inside the crown)</label>}
      </div>}
      <canvas ref={b} className="w-full h-auto rounded-xl" hidden={showPhoto} data-testid="design-after" />
      {d && !d.gumShown && d.teeth.some((t) => t.real) && <label className="flex items-center gap-2 min-h-[40px] text-sm" hidden={showPhoto}><input type="checkbox" checked={showReal} onChange={(e) => setShowReal(e.target.checked)} data-testid="show-real" />Show the tooth outlines as photographed (dashed)</label>}
      <canvas ref={a} className="w-full h-auto rounded-xl" hidden={!showPhoto} data-testid="design-before" />
      <p className={`${muted} text-sm`}>{layer === "clean" ? "Estimate from one photo, for you to judge. Not a result. " : layer === "map" ? "Add / reduce map: green is where the ideal outline lies outside the photographed tooth (material to add), red is where the tooth lies outside the ideal (to reduce). Outlines and widths are estimates, edges can be off at the gum or a shadow. A planning aid for you to judge, not a prescription." : layer === "traced" ? "Traced outline: each tooth's own detected outline from the photo (smoothed, small contact gaps closed), with its own axis line. This is the photographed tooth, not a design. Widths are estimates; edges can be off where the gum or a shadow blends with the tooth." : null}{layer === "clean" || layer === "traced" ? null : fit === "own" ? "Each outline follows that tooth's own detected width and position; the outline shape is idealized. A proposal, not a trace and not a result." : "An idealized proposal from ratios, not a trace and not a result."} {layer === "clean" ? null : "Widths in mm are estimates. For the dentist to review."}</p>
      <div data-testid="design-corrections" hidden={layer === "clean"}>
        <details open={corr.shown.length > 0 && corr.shown.length <= 4}><summary className="cursor-pointer min-h-[44px] flex items-center font-semibold" data-testid="corrections-summary">Corrections to reach the ideal: {corr.shown.length ? `${corr.shown.length} to check by eye` : "none above the measurement error"}{corr.refused.length ? `, ${corr.refused.length} not offered` : ""}</summary>
        {corr.shown.length > 0 && <ul className={`${muted} list-disc pl-5`}>{corr.shown.map((c) => <li key={c.text}>{c.text}</li>)}</ul>}
        {corr.refused.length > 0 && <p className="text-sm text-amber-700" data-testid="corrections-refused">{correctionRefusedText(corr.refused)}</p>}
        {(() => { const note = withheldBrowserNote(d); return note ? <p className={`${muted} text-sm`} data-testid="len-note">{note}</p> : null; })()}
        {/* The capture verdict, handed back from where the outlines exist: the capture step cannot see the gum margin, and the
            dentist is still with the patient at this point, so this is the last moment a retake is cheap. Labelled as a capture
            verdict because it is not a check the capture step made. */}
        <p className={`${muted} text-sm`} data-testid="capture-verdict">{(() => { const v = marginVerdict(d); return `Capture verdict: ${withheldBrowserNote(d) ? v.actionOnly : v.sentence}`; })()}</p>
        {d.counts && d.counts.inferred > 0 && <p className={`${muted} text-sm`} data-testid="arch-note">{d.counts.detected} teeth were detected on this photo and {d.counts.inferred} more {d.counts.inferred === 1 ? "is" : "are"} inferred from the arch model, drawn dashed and marked inferred: widths from published mean maxillary crown widths as ratios of the central, placed along the fitted incisal arc and foreshortened toward the corners by the arch angle and the head turn. Inferred outlines are not measurements and do not enter any number, any width or the core-metric coverage. Check them by eye before using them.</p>}
        {d.modification && <p className={`${muted} text-sm`} data-testid="mod-note">At the biting edge the proposed outlines sit a mean {Math.abs(d.modification.meanDxPx)} px sideways and {Math.abs(d.modification.meanDyPx)} px up or down from the photographed teeth (largest {d.modification.maxShiftPx} px across {d.modification.compared} compared teeth){d.modification.flagged > 0 ? `; ${d.modification.flagged} moved by more than the measurement error (>${Math.round(d.modification.flagPx)} px)` : ""}. A shift that is the same up or down on every tooth is the ideal crown height, not a per-tooth change. {d.overlaps === 0 ? "No proposed outline crosses the tooth beside it." : `${d.overlaps} proposed outline${d.overlaps === 1 ? "" : "s"} cross the tooth beside it: check those contacts by eye.`} These are proposals, not measurements.</p>}
        </details>
      </div>
      <details className={`${muted} text-sm`} data-testid="design-how">
        <summary className="cursor-pointer min-h-[44px] flex items-center underline">How this was made</summary>
        <ul className="list-disc pl-5 space-y-1">
          {edge && <li data-testid="design-edge-support">Edge support, measured on this frame: {Array.from(edge.entries()).sort((a, b) => a[0] - b[0]).map(([fdi, v]) => `${fdi} ${(v.frac3 * 100).toFixed(0)}% within 3 px, median ${v.median.toFixed(1)} px (${v.tier})`).join("; ")}. A contour that does not sit on the visible enamel boundary prints no width. Evidence, not proof: this cannot tell the crown from another strong edge.</li>}
          <li data-testid="design-source">{d.basis.fitted} of 6 teeth were detected; {d.basis.ratio} drawn from the ideal. {d.basis.width}. Incisal curve: {d.incBasis}. Midline: {d.basis.midline}. Plane: {d.basis.plane}.</li>
          <li>Lines: white = proposed outlines, pink dots = the measured gum margin where this frame resolved one (no gum line is drawn), green = fitted incisal curve, yellow dashed = lip-parallel ideal (Sarver 2001), blue = incisal plane, gold = midline. Numbers above the gum are tooth widths in {d.scaleTag === "calibrated" ? "mm" : "pixels"}.</li>
          <li>Norms (teaching choices, not measured on this patient): width ratio {RATIO_SETS[ratioSet].label}; central W/H 78% (75 to 80%, PMC3010027); zenith offsets from Chu 2009; our own curve points.</li>
          {d.scaleTag === "calibrated" ? <li>mm use the central width you entered ({calMm} mm).</li> : <li>No millimetre scale: size labels are pixels. Enter a measured central width for mm - no assumed iris or tooth width is used.</li>}
          <li>Repeatability, measured on test photos: with light, exposure, blur, noise or size changed, each tooth width relative to the central stays within about 0.05 (centrals) to 0.10 (laterals, canines). With a different angle or crop it can be larger, and from a mouth-only crop the mm have no real scale. Treat each width as an estimate, not an exact value.</li>
          {flags.map((f) => <li key={f}>Flag: {f}</li>)}
        </ul>
      </details>
      {crownsDrawn > 0 && <div className="flex gap-2">
        <button type="button" className="px-3 py-2 rounded-full border border-white/25 text-sm" data-testid="export-png" disabled={documentActionsClosed(input.captureRefusal)} onClick={() => { if (documentActionsClosed(input.captureRefusal)) return; const c = b.current; if (!c) return; const l = document.createElement("a"); l.download = "dsd-proposed.png"; l.href = c.toDataURL("image/png"); l.click(); }}>Save image</button>
        <button type="button" className="px-3 py-2 rounded-full border border-white/25 text-sm" data-testid="export-svg" disabled={documentActionsClosed(input.captureRefusal)} onClick={() => { if (documentActionsClosed(input.captureRefusal)) return;
          // The saved outline carries the panel's own sentence, laid out by the panel itself at the size it will be read at.
          // Sizing this export from the design's bbox alone left the honesty sentence out of the file, which is the caption
          // defect one file later.
          let band: Parameters<typeof designSvg>[3];
          try {
            const cv = document.createElement("canvas").getContext("2d")!;
            const cardEl2 = (b.current?.closest("section") as HTMLElement | null) ?? null;
            let surf: string | undefined;
            let el2: HTMLElement | null = cardEl2;
            for (let i = 0; i < 6 && el2; i++) {
              const bg = getComputedStyle(el2).backgroundColor;
              if (bg && !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(bg)) { surf = bg; break; }
              el2 = el2.parentElement;
            }
            const dispW = b.current?.clientWidth ?? 0;
            const bodyPx2 = cardEl2 ? parseFloat(getComputedStyle(cardEl2).fontSize) : 0;
            const lay = panelLayout(cv, {
              ...DEFAULT_STYLE,
              width: src.width,
              height: src.height,
              ...(dispW > 0 && bodyPx2 > 0 ? { body: { cssPx: bodyPx2, displayWidth: dispW } } : {}),
              ...(surf ? { colours: { ...DEFAULT_STYLE.colours, band: surf } } : {}),
            }, canvasSentence(drawnCrowns.current, d.scaleTag === "calibrated"));
            band = { width: lay.width, rows: lay.rows, size: lay.captionSize, lineHeight: lay.lineHeight, pad: lay.pad, tag: lay.tag ?? "provisional", tagSize: lay.tagSize, fill: surf ?? "#ffffff", ink: "#1f2937", tagFill: "#b45309", height: lay.bandHeight, wrap: (text, maxPx) => { cv.font = `${lay.captionSize}px sans-serif`; const out: string[] = []; let cur = ""; for (const w of text.split(/\s+/)) { const nx = cur ? `${cur} ${w}` : w; if (cur && cv.measureText(nx).width > maxPx) { out.push(cur); cur = w; } else cur = nx; } if (cur) out.push(cur); return out; } };
          } catch { band = undefined; }
          // The export draws the crowns the panel drew, and nothing at all when the design is withheld: designSvg returns the
          // empty string for an empty crown list, and an empty string is never written as a file.
          const svg = designSvg(drawnCrowns.current, d.mmPerPx, d.scaleTag, band, { plane: d.plane, midline: d.midline, numberStates });
          if (!svg) return;
          const l = document.createElement("a"); l.download = "dsd-outline.svg"; l.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); l.click();
        }}>Save outline (SVG)</button>
      </div>}
    </section>
  );
}

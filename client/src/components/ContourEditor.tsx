import { useEffect, useMemo, useRef, useState } from "react";
import { setManualContours, setManualAdds, setManualFdis } from "@/lib/designDraw";
import { placeManualLines, unplacedSentence } from "@/lib/manualPlacementText";
import { bandNote, lipShare } from "@/lib/proposalImport";
import { refusalText } from "@/lib/withholdText";
import { TAKE_REFUSED_WHY, buildRecord, originOf, setProvenance, takeRefusedText, type LineProvenance, type Origin } from "@/lib/contourProvenance";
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
export function ContourEditor({ src, contours, caseKey, muted, card, mouth, refusedCx, proposals, contourNames, contourFdis, contourErosion, contourFragments, refusedMasks, onProposalAccepted }: { src: HTMLCanvasElement; contours: Pt[][]; caseKey: string; muted: string; card: string; mouth?: Pt[] | null; refusedCx?: number[]; /** Imported outlines shown as PROPOSALS: shapes the dentist may correct. Never fed to setManualContours or setManualAdds on their own account, so a proposal cannot reach the design, the resolved values or the report by existing. */ proposals?: { pts: Pt[]; name: number | null }[]; /** the slot name of each outline in `contours`, where the page knows one: a taken proposal then replaces its own tooth by name */ contourNames?: (number | null)[]; /** the FDI of each outline in `contours`, where the page knows one: it travels with the line so the design attaches a line to its own tooth instead of the nearest one */ contourFdis?: (number | null)[]; /** how many photo pixels each outline's mask was eroded by before it was traced, in the same order as `contours`: carried so the provenance record can say an outline was eroded and by how much */ contourErosion?: (number | null)[]; /** what each outline's mask came in, in the same order as `contours` */ contourFragments?: (import("@/lib/autoDesign").MaskFragments | null)[]; /** teeth whose mask was there and whose outline was not traced, with the tracer's reason */ refusedMasks?: { fdi: number | null; why: string }[]; onProposalAccepted?: (r: { index: number; name: number | null; moved: boolean; tooth: number }) => void }) {
  const auto0 = useMemo(() => contours.map((c) => c.slice()).sort((a, b) => Math.min(...a.map((p) => p.x)) - Math.min(...b.map((p) => p.x))), [contours]);
  const [nL, setNL] = useState(0), [nR, setNR] = useState(0);
  const [addL, setAddL] = useState<Pt[][]>([]), [addR, setAddR] = useState<Pt[][]>([]);
  // The automatic row, plus any tooth the user split or inserted inside it (those are the user's own estimates, drawn dashed like added end teeth).
  const [row, setRow] = useState<Pt[][]>(auto0);
  /** Each row line's FDI, kept with the line and never re-derived: a line's name is what it was drawn as, not where it ended
   *  up. A line the editor creates (insert, split, a taken proposal with no tooth to land on) has no name yet, so it is null
   *  and the page says so rather than guessing one. */
  const autoFdis = useMemo(() => {
    const pairs = contours.map((c, i) => ({ c, fdi: contourFdis?.[i] ?? null }));
    pairs.sort((a, b) => Math.min(...a.c.map((p) => p.x)) - Math.min(...b.c.map((p) => p.x)));
    return pairs.map((p) => p.fdi);
  }, [contours, contourFdis]);
  const [rowFdis, setRowFdis] = useState<(number | null)[]>(autoFdis);
  /** How much each outline's mask was eroded by, kept with the line for the same reason its FDI is: it is a fact about the outline
   *  as it was traced, not something to re-derive from the shape afterwards. */
  /** What each outline's mask came in, kept with the line for the same reason as its FDI: a fact about the mask it was traced from. */
  const autoFragments = useMemo(() => {
    const pairs = contours.map((c, i) => ({ c, f: contourFragments?.[i] ?? null }));
    pairs.sort((a, b) => Math.min(...a.c.map((p) => p.x)) - Math.min(...b.c.map((p) => p.x)));
    return pairs.map((p) => p.f);
  }, [contours, contourFragments]);
  const autoErosion = useMemo(() => {
    const pairs = contours.map((c, i) => ({ c, px: contourErosion?.[i] ?? null }));
    pairs.sort((a, b) => Math.min(...a.c.map((p) => p.x)) - Math.min(...b.c.map((p) => p.x)));
    return pairs.map((p) => p.px);
  }, [contours, contourErosion]);
  const insSet = useRef(new WeakSet<Pt[]>());
  const [armed, setArmed] = useState(false);
  const auto = useMemo(() => [...addL, ...row, ...addR], [row, addL, addR]);
  /** The photograph's pixels once, for the enamel-band flag. A shape whose area reads lip gets one short sentence; it is a
   *  diagnostic, never a refusal, so nothing here can stop a take. */
  const bandSrc = useMemo(() => { try { return src.getContext("2d")?.getImageData(0, 0, src.width, src.height) ?? null; } catch { return null; } }, [src]);
  const propBand = useMemo(() => (proposals ?? []).map((q) => (bandSrc ? bandNote(lipShare(q.pts, bandSrc).share) : null)), [proposals, bandSrc]);
  const [cur, setCur] = useState<Pt[][]>(auto0);
  const [log, setLog] = useState<EditLogEntry[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [fitted, setFitted] = useState(0);
  const refineSeq = useRef(0);
  const [addMsg, setAddMsg] = useState("");
  const [dragMsg, setDragMsg] = useState("");
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ t: number; i: number; start?: Pt[] } | null>(null);
  /** A proposal point being dragged, and the shapes he has moved. A moved proposal is his own shape; an untouched one is
   *  still a proposal, and accepting it records that rather than laundering it into a measured outline. */
  const dragP = useRef<{ i: number; k: number } | null>(null);
  const [propEdits, setPropEdits] = useState<Record<number, { pts: Pt[]; moved: boolean }>>({});
  const [acceptedUnchanged, setAcceptedUnchanged] = useState<{ name: number | null; pts: Pt[]; at: number }[]>([]);
  const [proposalRefused, setProposalRefused] = useState<{ name: number | null; reason: string }[]>([]);
  /** The band note of each line he took from a proposal, by contour index: it is shown on the proposal before the take and on
   *  the line after it, and it never blocks anything. */
  const [takenNote, setTakenNote] = useState<Record<number, string>>({});
  /** Proposals he has taken. A taken proposal stops being offered: otherwise the page shows the same shape twice, once as a
   *  proposal and once as his, and a reader cannot tell which line is which. */
  const [taken, setTaken] = useState<number[]>([]);
  /** The proposal slot a line came from, by line index, set when he moves a proposal and takes it. Read by the provenance
   *  record so a line that is his edit of a suggestion says so; never derived from the shape. */
  const [propOrigin, setPropOrigin] = useState<Record<number, number | null>>({});
  /** The line each split half came from, keyed by the shape itself so a later insert or undo cannot shift it onto another
   *  line. A split half inherits its parent's origin and is marked derived; it is not a fresh app outline. */
  const splitParent = useRef(new WeakMap<Pt[], { fdi: number | null; origin: Origin }>());
  const undo = useRef<{ c: Pt[][]; r: Pt[][]; f?: (number | null)[] }[]>([]);
  useEffect(() => { setAddL([]); setAddR([]); setNL(0); setNR(0); setRow(auto0); setCur(auto0); setRowFdis(autoFdis); setLog([]); setArmed(false); setPropOrigin({}); undo.current = []; }, [auto0, caseKey]);
  // The user's control points are state: a tooth that was edited keeps them exactly (re-sampling the outline would move the dragged point).
  const ctrl = useRef(new WeakMap<Pt[], Pt[]>());
  const cpOf = (c: Pt[]) => ctrl.current.get(c) ?? controlPoints(c, K);
  const cps = useMemo(() => cur.map((c) => cpOf(c)), [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const polys = useMemo(() => cps.map((c) => toPolygon(c)), [cps]);
  const flags = useMemo(() => recheckOverlaps(polys), [polys]);
  /** A tooth whose outline the width check refused: the app's own outline for it is not confirmed, so nothing derived from it
   *  may read as a finding. One formula, used by the drawing and by the provenance record. */
  const refusedOf = (p: Pt[]) => {
    const list = refusedCx ?? [];
    const xs = p.map((q) => q.x), c = (Math.min(...xs) + Math.max(...xs)) / 2, w = Math.max(...xs) - Math.min(...xs);
    return list.some((x) => Math.abs(c - x) < w * 0.6);
  };
  /** The lines handed to the design: the ones he changed, each with the name it was drawn as. One computation, used both to
   *  hand the row over and to say what the drawing did with it, so the sentence and the drawing read the same two lists.
   *  rowFdis is indexed by the whole row, so a line's name is rowFdis[t - nL]: handing the row's names over beside a subset
   *  of the lines left the lists different lengths and every name unusable. */
  const handover = useMemo(() => {
    const idx = polys.map((_, t) => t).filter((t) => t >= nL && t < cur.length - nR && cur[t] !== auto[t] && !insSet.current.has(auto[t]));
    return log.length && idx.length ? { pts: idx.map((t) => polys[t]), fdis: idx.map((t) => rowFdis[t - nL] ?? null) } : null;
  }, [polys, log.length, nL, nR, cur, auto, rowFdis]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setManualContours(handover?.pts ?? null); setManualFdis(handover?.fdis ?? null); }, [handover]);
  useEffect(() => { setManualAdds(polys.filter((_, t) => t < nL || t >= cur.length - nR || insSet.current.has(auto[t]))); }, [polys, nL, nR, cur, auto]);
  useEffect(() => () => { setManualContours(null); setManualAdds([]); setManualFdis(null); setProvenance(null); }, [caseKey]);
  /** One entry per line on the page: what it was drawn as, where its shape came from, and the band note if one was measured.
   *  Every field is a fact recorded when the line was made; nothing here is read off the geometry. */
  const provenance = useMemo<LineProvenance[]>(() => cur.map((_, t) => {
    const added = t < nL || t >= cur.length - nR || insSet.current.has(auto[t]);
    const split = splitParent.current.get(cur[t]);
    const o = originOf({ splitFrom: split, fromMovedProposal: propOrigin[t], editedByHand: !added && cur[t] !== auto[t], added });
    return {
      fdi: added ? null : rowFdis[t - nL] ?? null,
      origin: o.origin,
      fromProposal: o.fromProposal,
      acceptedUntouched: acceptedUnchanged.find((a) => a.at === t)?.name ?? null,
      band: takenNote[t] ?? null,
      derivedBy: split ? "split" : null,
      splitFromFdi: split ? split.fdi : null,
      outlineRefused: !added && refusedOf(cur[t]),
      erosionPx: added ? null : autoErosion[t - nL] ?? null,
      maskFragments: added ? null : autoFragments[t - nL] ?? null,
    };
  }), [cur, auto, nL, nR, rowFdis, propOrigin, acceptedUnchanged, takenNote, autoErosion, autoFragments]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setProvenance(buildRecord(caseKey, provenance, proposalRefused.map((r) => r.name), refusedMasks ?? [])); }, [caseKey, provenance, proposalRefused, refusedMasks]);
  /** What the drawing will do with his lines: a line reaches its own tooth, or it does not and the page names the tooth. */
  const unplacedNote = unplacedSentence(handover ? placeManualLines(handover.fdis, autoFdis.filter((f): f is number => f !== null)).unplaced : []);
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
    // A tooth whose outline the width check refused is not drawn as a finding here: no handles, no automatic shape in the
    // normal style, a muted outline and the refusal written next to it. To use that tooth the dentist places it with Add tooth.
    const isRefused = refusedOf;
    auto.forEach((a) => { if (isRefused(a)) return; g.setLineDash([lw * 3, lw * 3]); g.strokeStyle = "rgba(148,163,184,0.7)"; g.lineWidth = lw; g.beginPath(); toPolygon(controlPoints(a, K)).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke(); });
    g.setLineDash([]);
    polys.forEach((poly, t) => {
      if (isRefused(poly)) {
        g.save(); g.setLineDash([lw * 2, lw * 2.4]); g.strokeStyle = "rgba(148,163,184,0.6)"; g.lineWidth = lw;
        g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke(); g.setLineDash([]);
        const top = poly.reduce((m, q) => (q.y < m.y ? q : m), poly[0]);
        g.font = `600 ${Math.max(10, Math.round(crop.w / 60))}px sans-serif`; g.textAlign = "center";
        const txt = refusalText("not_verified");
        const tw = g.measureText(txt).width + 10, th = Math.max(14, crop.w / 46);
        const gap = Math.max(6, Math.round(th * 0.45));
        // The label is clamped to the visible crop and pushed clear of the outline. Unclamped, a crown near the edge printed
        // half its label ("ot verified"), and at a gap of 6 px it sat on its own line. Both read as a broken page before they
        // read as a wrong measurement, which is the wrong order for the first thing a dentist sees.
        const cxL = Math.min(Math.max(top.x, crop.x + tw / 2 + 2), crop.x + crop.w - tw / 2 - 2);
        let labelY = top.y - th - gap;
        if (labelY < crop.y + 2) labelY = top.y + gap; // no room above: it goes under the crown's top edge instead of off the canvas
        g.fillStyle = "rgba(15,23,42,0.8)"; g.fillRect(cxL - tw / 2, labelY, tw, th);
        g.fillStyle = "#e2e8f0"; g.fillText(txt, cxL, labelY + th / 2 + th * 0.32);
        g.restore();
        return;
      }
      const hot = flags.some((f) => (f.a === t || f.b === t) && f.fraction > 0.15); // neighbours touching a little at a contact is normal: orange only for a real overlap
      g.strokeStyle = hot ? "#fb923c" : "#ffffff"; g.lineWidth = lw * 1.4; g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
      cps[t].forEach((p) => { g.fillStyle = "#38bdf8"; g.strokeStyle = "#0f172a"; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, hr, 0, Math.PI * 2); g.fill(); g.stroke(); });
    });
    // Imported proposals, in their own colour and with their own word, drawn after everything else so they can be seen over
    // the finder's outlines. They are NOT part of polys: they never enter the design, the resolved values or the report, and
    // the dentist corrects them by accepting them into his own row, which is a separate action.
    (proposals ?? []).forEach((pr0, pi) => {
      if (taken.includes(pi)) return;
      const pr = { pts: propEdits[pi]?.pts ?? pr0.pts, name: pr0.name };
      if (pr.pts.length < 3) return;
      g.save();
      g.setLineDash([lw * 1.6, lw * 2.4]);
      g.strokeStyle = "rgba(192,132,252,0.95)"; // violet: the editor's own handles are cyan and orange means overlap, so a proposal never wears either
      g.lineWidth = lw * 1.2;
      g.beginPath();
      pr.pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
      g.closePath(); g.stroke();
      g.setLineDash([]);
      const top = pr.pts.reduce((m, q) => (q.y < m.y ? q : m), pr.pts[0]);
      const fs2 = Math.max(10, Math.round(crop.w / 62));
      g.font = `600 ${fs2}px sans-serif`; g.textAlign = "center";
      const txt = pr.name === null ? "proposal" : `proposal ${pr.name}`;
      const note = propBand[pi] ?? null;
      // One box above the shape, the name on its first line and the band note on a smaller second line inside the same box:
      // the note then cannot land on a neighbouring label, and it reads as a note on this shape rather than as a banner.
      const fsN = note ? Math.max(9, Math.round(fs2 * 0.8)) : fs2;
      g.font = `600 ${fs2}px sans-serif`;
      const wName = g.measureText(txt).width;
      g.font = `600 ${fsN}px sans-serif`;
      const wNote = note ? g.measureText(note).width : 0;
      const bw = Math.max(wName, wNote) + 10, bh = fs2 + 6 + (note ? fsN + 5 : 0);
      const bx = Math.min(Math.max(top.x, crop.x + bw / 2 + 2), Math.min(crop.x + crop.w, c.width) - bw / 2 - 2);
      const by = Math.max(crop.y + 2, top.y - bh - 6);
      g.fillStyle = "rgba(59,7,100,0.9)"; g.fillRect(bx - bw / 2, by, bw, bh);
      g.font = `600 ${fs2}px sans-serif`; g.fillStyle = "#e9d5ff"; g.fillText(txt, bx, by + fs2 + 1);
      if (note) { g.font = `600 ${fsN}px sans-serif`; g.fillStyle = "#c9a9f7"; g.fillText(note, bx, by + fs2 + 5 + fsN); }
      // the points he can take hold of: small, violet, the same shape as his own handles but a quarter of their size, so a
      // proposal reads as something to move rather than as a finished line
      pr.pts.forEach((q) => { g.fillStyle = "rgba(233,213,255,0.95)"; g.beginPath(); g.arc(q.x, q.y, Math.max(2, hr * 0.5), 0, Math.PI * 2); g.fill(); });
      g.restore();
    });
    // Accepted with nothing moved: it is still a proposal, and it says so beside the tooth's own line. No outline of its own,
    // because a second outline on one tooth is exactly what a reader cannot tell apart from the tooth.
    acceptedUnchanged.forEach((a) => {
      const anchor = cur[a.at] && cur[a.at].length >= 3 ? cur[a.at] : a.pts;
      if (anchor.length < 3) return;
      const ax = anchor.map((q) => q.x), ay = anchor.map((q) => q.y);
      // Its shape is off the visible crop: a label drawn on the edge with no shape under it reads as a stray chip.
      // Only when the shape itself is inside the visible crop: a label whose shape is off the edge reads as a stray chip.
      if (Math.min(...ax) < crop.x || Math.max(...ax) > crop.x + crop.w || Math.min(...ay) < crop.y || Math.max(...ay) > crop.y + crop.h) return;
      const top = anchor.reduce((m, q) => (q.y < m.y ? q : m), anchor[0]);
      const fs3 = Math.max(10, Math.round(crop.w / 62));
      const note = takenNote[a.at] ?? null;
      const fsM = note ? Math.max(9, Math.round(fs3 * 0.8)) : fs3;
      g.save();
      g.font = `600 ${fs3}px sans-serif`;
      // A long label on a tooth near the edge gets clipped by the canvas, so it drops the proposal number rather than being cut.
      const full = a.name === null ? "accepted, unchanged" : `accepted, unchanged: proposal ${a.name}`;
      const txt = g.measureText(full).width > crop.w * 0.5 ? "accepted, unchanged" : full;
      const wT = g.measureText(txt).width;
      g.font = `600 ${fsM}px sans-serif`;
      const wM = note ? g.measureText(note).width : 0;
      const bw = Math.max(wT, wM) + 10, bh = fs3 + 6 + (note ? fsM + 5 : 0);
      const bx = Math.min(Math.max(top.x, crop.x + bw / 2 + 2), Math.min(crop.x + crop.w, c.width) - bw / 2 - 2);
      const by = Math.max(crop.y + 2, top.y - bh - 6);
      g.fillStyle = "rgba(59,7,100,0.9)"; g.fillRect(bx - bw / 2, by, bw, bh);
      g.font = `600 ${fs3}px sans-serif`; g.fillStyle = "#f5e9ff"; g.fillText(txt, bx, by + fs3 + 1);
      if (note) { g.font = `600 ${fsM}px sans-serif`; g.fillStyle = "#c9a9f7"; g.fillText(note, bx, by + fs3 + 5 + fsM); }
      g.restore();
    });
    Object.entries(takenNote).forEach(([k, note]) => {
      const poly = cur[+k];
      if (!poly || poly.length < 3) return;
      const top = poly.reduce((m, q) => (q.y < m.y ? q : m), poly[0]);
      const fs4 = Math.max(10, Math.round(crop.w / 62));
      g.save();
      g.font = `600 ${fs4}px sans-serif`; g.textAlign = "center";
      const w4 = g.measureText(note).width + 8, h4 = fs4 + 6;
      const x4 = Math.min(Math.max(top.x, crop.x + w4 / 2 + 2), Math.min(crop.x + crop.w, c.width) - w4 / 2 - 2);
      const y4 = Math.max(crop.y + 2, top.y - h4 - 18);
      g.fillStyle = "rgba(59,7,100,0.9)"; g.fillRect(x4 - w4 / 2, y4, w4, h4);
      g.fillStyle = "#c9a9f7"; g.fillText(note, x4, y4 + h4 - 7);
      g.restore();
    });
    c.dataset.state = JSON.stringify({ mouthPts: mouth ? mouth.length : 0, n: cur.length, flags, edits: log.length, busy: busy !== null, fitted, proposals: (proposals ?? []).length, proposalNames: (proposals ?? []).map((q) => q.name), taken, bandNotes: propBand, takenNote, proposalRefused: proposalRefused.map((r) => r.reason), proposalMoved: Object.keys(propEdits).filter((k) => propEdits[+k]?.moved).map((k) => (proposals ?? [])[+k]?.name ?? null), acceptedUnchanged: acceptedUnchanged.map((a) => a.name), crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h }, cps: cur.map((t) => { const cp = cpOf(t); return cp.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })); }) });
  }, [src, auto, polys, cps, flags, cur.length, log.length, crop, refusedCx, proposals, propEdits, acceptedUnchanged, taken, proposalRefused, propBand, takenNote]);
  const pos = (e: React.PointerEvent) => { const c = cv.current!, r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width + crop.x, y: ((e.clientY - r.top) / r.height) * c.height + crop.y }; };
  const down = (e: React.PointerEvent) => {
    const p = pos(e), rc = cv.current!.getBoundingClientRect(), tol = Math.max(10, crop.w / 60, 24 * (cv.current!.width / Math.max(1, rc.width))); let best: { t: number; i: number; d: number } | null = null;
    cps.forEach((cp, t) => cp.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < tol && (!best || d < best.d)) best = { t, i, d }; }));
    setDragMsg("");
    let bp: { i: number; k: number; d: number } | null = null;
    (proposals ?? []).forEach((pr, i) => { if (taken.includes(i)) return; (propEdits[i]?.pts ?? pr.pts).forEach((q, k) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < tol && (!bp || d < (bp as { d: number }).d)) bp = { i, k, d }; }); });
    if (bp && (!best || (bp as { d: number }).d < (best as { d: number }).d)) {
      dragP.current = { i: (bp as { i: number }).i, k: (bp as { k: number }).k };
      try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* a synthetic pointer has no capture target */ }
      return;
    }
    if (armed) { insertAt(p); return; }
    if (best) { drag.current = { t: (best as { t: number }).t, i: (best as { i: number }).i, start: cur[(best as { t: number }).t] }; undo.current.push({ c: cur, r: row }); (e.target as Element).setPointerCapture?.(e.pointerId); }
  };
  const move = (e: React.PointerEvent) => {
    const dp = dragP.current;
    if (dp) {
      const pr = (proposals ?? [])[dp.i]; if (!pr) return;
      const p = pos(e);
      const base = propEdits[dp.i]?.pts ?? pr.pts;
      const pts = base.map((q, k) => (k === dp.k ? p : q));
      setPropEdits((m) => ({ ...m, [dp.i]: { pts, moved: true } }));
      return;
    }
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
    if (dragP.current) { dragP.current = null; return; }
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
  const reset = () => { setAddL([]); setAddR([]); setNL(0); setNR(0); setRow(auto0); setArmed(false); setCur(auto0); setRowFdis(autoFdis); undo.current = []; setLog((l) => [...l]); };
  /**
   * Take a proposal. Two cases, and the difference is the honesty of the line:
   *
   *   moved    He changed at least one point, so the shape on the page is his: it enters his row through the same path a
   *            drawn tooth takes (undo, the edit log, the design), and from there it is an ordinary outline of his.
   *   unchanged He took the shape as it stood. Nothing about it is his, so it stays a proposal: it is recorded as accepted
   *            unchanged, drawn as a proposal, and the report reads it as a suggestion. Acceptance alone never turns a
   *            proposal into a measured line.
   */
  const acceptProposal = (i: number) => {
    const pr = (proposals ?? [])[i]; if (!pr) return;
    const ed = propEdits[i];
    const pts = ed?.pts ?? pr.pts;
    if (pts.length < 3) return;
    // ONE LINE PER TOOTH. A taken proposal is put on a tooth, never beside one: a tooth with two outlines is counted twice by
    // the design and by the report. Which tooth: by name where both sides have one, otherwise the single existing outline that
    // holds the proposal's centre. No outline holding it means the tooth the app missed, which is the case a proposal is worth
    // the most, so a shape he has moved may become a line there. More than one outline holding it is ambiguous: refuse, and say
    // why, rather than guess which tooth he meant.
    const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    const holds = cur.map((c, k) => (c.length >= 3 && pointInPoly({ x: cx, y: cy }, c) ? k : -1)).filter((k) => k >= 0);
    const byName = pr.name !== null && contourNames ? contourNames.findIndex((nm) => nm === pr.name) : -1;
    const target = byName >= 0 ? byName : holds.length === 1 ? holds[0] : holds.length > 1 ? -2 : -1;
    if (target === -2) {
      const why = `${holds.length} outlines of his hold this proposal's centre, so there is no single tooth to put it on`;
      setDragMsg(`Not taken: ${why}. It stays a proposal.`);
      setProposalRefused((r) => [...r, { name: pr.name, reason: why }]);
      onProposalAccepted?.({ index: i, name: pr.name, moved: false, tooth: -1 });
      return;
    }
    if (target === -1) {
      // REFUSED, NOT CAPTIONED. The app drew no tooth where this outline sits and gave it no name, so there is no tooth to put
      // it on. Taking it anyway would hand him our failure as his own work: a line in the drawing with no tooth behind it. It
      // stays a suggestion, and the page says what is missing in his terms rather than in the record's.
      const why = TAKE_REFUSED_WHY;
      setDragMsg(takeRefusedText(why));
      setProposalRefused((r) => (r.some((q) => q.name === pr.name && q.reason === why) ? r : [...r, { name: pr.name, reason: why }]));
      onProposalAccepted?.({ index: i, name: pr.name, moved: false, tooth: -1 });
      return;
    }
    if (ed?.moved) {
      // He changed the shape, so it is his: it becomes, or replaces, his line for that tooth as an ordinary edit of his.
      const shift = pts.map((q, k) => Math.hypot(q.x - pr.pts[Math.min(k, pr.pts.length - 1)].x, q.y - pr.pts[Math.min(k, pr.pts.length - 1)].y));
      const at = target;
      const entry: EditLogEntry = { tooth: at, point: -1, maxShiftPx: Math.round(Math.max(...shift) * 10) / 10, meanShiftPx: Math.round((shift.reduce((a, v) => a + v, 0) / shift.length) * 10) / 10, overlaps: [] };
      insSet.current.add(pts);
      const next = cur.map((c, k) => (k === target ? pts : c));
      undo.current.push({ c: cur, r: row, f: rowFdis });
      setCur(next);
      setRow(next);
      // A take that replaces a tooth keeps that tooth's name. A take with no tooth to land on is refused above, so no line
      // ever enters the row without a tooth behind it.
      setRowFdis(rowFdis);
      setLog((l) => [...l, entry]);
      saveEdits([entry], caseKey);
      setPropEdits((m) => { const n = { ...m }; delete n[i]; return n; });
      if (propBand[i]) setTakenNote((m) => ({ ...m, [at]: propBand[i]! }));
      setPropOrigin((m) => ({ ...m, [at]: pr.name }));
      setTaken((t) => [...t, i]);
      onProposalAccepted?.({ index: i, name: pr.name, moved: true, tooth: at });
      return;
    }
    // Taken as it stood: nothing about it is his. The tooth keeps the line it already has, and this is a record drawn beside
    // that line rather than a second outline on the tooth.
    setAcceptedUnchanged((a) => (a.some((q) => q.at === target) ? a : [...a, { name: pr.name, pts, at: target }]));
    if (propBand[i]) setTakenNote((m) => ({ ...m, [target]: propBand[i]! }));
    setTaken((t) => [...t, i]);
    onProposalAccepted?.({ index: i, name: pr.name, moved: false, tooth: target });
  };
  /** A double click inside a proposal takes it. Inside is the polygon, so a click on his own outline never lands here. */
  const acceptAt = (e: React.MouseEvent) => {
    const c = cv.current!, r = c.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * c.width + crop.x, y: ((e.clientY - r.top) / r.height) * c.height + crop.y };
    const list = proposals ?? [];
    for (let i = 0; i < list.length; i++) {
      if (taken.includes(i)) continue;
      const pts = propEdits[i]?.pts ?? list[i].pts;
      if (pts.length >= 3 && pointInPoly(p, pts)) { acceptProposal(i); return; }
    }
  };
  const undoOne = () => { const p = undo.current.pop(); if (!p) return; if (p.f) setRowFdis(p.f); if (p.r.length !== row.length) setRow(p.r); setCur(p.c); };
  const ovalIn = (nx0: number, nx1: number, ny0: number, ny1: number): Pt[] => Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * 2 * Math.PI; return { x: (nx0 + nx1) / 2 + Math.cos(a) * (nx1 - nx0) / 2, y: (ny0 + ny1) / 2 + Math.sin(a) * (ny1 - ny0) / 2 }; });
  /** One gesture: tap inside a tooth to split it there, tap in a gap to insert a tooth, tap past the end to add one. Refused with a visible reason, never squeezed in. */
  const insertAt = (p: Pt) => {
    setArmed(false);
    const wsorted = auto0.map((a0) => { const px = a0.map((q) => q.x); return Math.max(...px) - Math.min(...px); }).sort((m, n) => m - n), medW = wsorted[Math.floor(wsorted.length / 2)] || 1;
    const bb = polys.map((q) => ({ x0: Math.min(...q.map((v) => v.x)), x1: Math.max(...q.map((v) => v.x)), y0: Math.min(...q.map((v) => v.y)), y1: Math.max(...q.map((v) => v.y)) }));
    const refuse = (m: string) => { setAddMsg(m); };
    const off = nL; // row teeth sit between the added end teeth in cur
    // A line keeps the name of the row entry it came from; a line the editor creates here has none yet, so it is null.
    const fdisOf = (rowNext: Pt[][]) => rowNext.map((q) => { const i = row.indexOf(q); return i >= 0 ? rowFdis[i] ?? null : null; });
    const put = (curNext: Pt[][], rowNext: Pt[][], fresh: Pt[][]) => { undo.current.push({ c: cur, r: row, f: rowFdis }); fresh.forEach((f) => insSet.current.add(f)); setRow(rowNext); setRowFdis(fdisOf(rowNext)); setCur(curNext); setAddMsg(""); };
    if (cur.length - nL - nR !== row.length) { refuse("Insert is not available while end teeth are added with the buttons. Undo them first."); return; }
    const t = polys.findIndex((q) => pointInPoly(p, q));
    if (t >= 0) {
      const b = bb[t], lw = p.x - b.x0, rw = b.x1 - p.x;
      const tw = b.x1 - b.x0, minW = Math.max(0.3 * tw, (15 * src.width) / 1280);
      if (lw < minW || rw < minW) { refuse(`No split: it would leave a tooth ${Math.round((Math.min(lw, rw) / tw) * 100)} percent of the tooth being split (${Math.round((Math.min(lw, rw) * 1280) / src.width)} px), the minimum is 30 percent and 15 px.`); return; }
      const a = ovalIn(b.x0, p.x, b.y0, b.y1), c2 = ovalIn(p.x, b.x1, b.y0, b.y1), ri = t - off;
      if (ri < 0 || ri >= row.length) { refuse("Split is only for the teeth in the main row."); return; }
      // The two halves are derived from this line: they inherit its origin and record which tooth it was drawn as, keyed by the
      // shapes themselves so a later insert or undo cannot shift the parent onto another line.
      const parent = { fdi: rowFdis[ri] ?? null, origin: originOf({ fromMovedProposal: propOrigin[t], editedByHand: cur[t] !== auto[t] }).origin };
      splitParent.current.set(a, parent);
      splitParent.current.set(c2, parent);
      put([...cur.slice(0, t), a, c2, ...cur.slice(t + 1)], [...row.slice(0, ri), a, c2, ...row.slice(ri + 1)], [a, c2]);
      return;
    }
    const order = bb.map((b, i) => ({ i, c: (b.x0 + b.x1) / 2 })).sort((m, n) => m.c - n.c);
    const Li = [...order].reverse().find((o) => o.c < p.x), Ri = order.find((o) => o.c > p.x);
    const rx0 = Math.min(...auto0.flat().map((q) => q.x)), rx1 = Math.max(...auto0.flat().map((q) => q.x));
    let nx0 = 0, nx1 = 0, ny0 = 0, ny1 = 0, at = 0;
    if (Li && Ri) {
      const L = bb[Li.i], R = bb[Ri.i], g = R.x0 - L.x1;
      if (g < 0.6 * medW) { refuse(`No tooth inserted: the gap there is ${Math.max(0, Math.round((g / medW) * 100))} percent of a normal tooth, the minimum is 60. Tap inside a tooth to split it.`); return; }
      const nw = Math.min(Math.max((L.x1 - L.x0 + R.x1 - R.x0) / 2, 0.6 * medW), medW, g), cx = Math.min(Math.max(p.x, L.x1 + nw / 2), R.x0 - nw / 2);
      nx0 = cx - nw / 2; nx1 = cx + nw / 2; ny0 = (L.y0 + R.y0) / 2; ny1 = (L.y1 + R.y1) / 2; at = Ri.i;
    } else {
      const E = bb[(Li || Ri)!.i], w = E.x1 - E.x0, nw = Math.max(0.85 * w, 0.6 * medW), right = !!Li;
      nx0 = right ? Math.max(E.x1 - 0.1 * w, p.x - nw / 2) : p.x - nw / 2; if (!right) nx0 = Math.min(nx0, E.x0 + 0.1 * w - nw);
      nx1 = nx0 + nw; ny0 = E.y0 + 0.08 * (E.y1 - E.y0); ny1 = E.y1 - 0.05 * (E.y1 - E.y0); at = right ? cur.length : 0;
      if (nx0 < rx0 - 0.7 * medW || nx1 > rx1 + 0.7 * medW) { refuse("No tooth added: it would be more than 0.7 of a tooth width past the last tooth found, which is past the mouth."); return; }
      if (mouth && mouth.length >= 3 && !pointInPoly({ x: (nx0 + nx1) / 2, y: (ny0 + ny1) / 2 }, mouth)) { refuse("No tooth added: the next tooth would sit outside the mouth opening, on the lip."); return; }
      if (nx0 < 0 || nx1 > src.width) { refuse("No tooth added: there is no room left, the next tooth would run past the edge of the photo."); return; }
    }
    const poly = ovalIn(nx0, nx1, ny0, ny1);
    const ri = at - off;
    if (at === cur.length || at === 0) {
      const rowNext = at === 0 ? [poly, ...row] : [...row, poly], curNext = at === 0 ? [poly, ...cur] : [...cur, poly];
      if (nL || nR) { refuse("Insert is not available while end teeth are added with the buttons. Undo them first."); return; }
      put(curNext, rowNext, [poly]); return;
    }
    put([...cur.slice(0, at), poly, ...cur.slice(at)], [...row.slice(0, ri), poly, ...row.slice(ri)], [poly]);
  };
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
    // Mouth room: with the face's inner-lip polygon, a new tooth must have its centre inside the mouth opening; without one (a mouth-only crop) it may sit at most 0.7 of a tooth width past the last tooth found (the largest gap between the found row and a marked contact on the dev plates is 0.59).
    if (mouth && mouth.length >= 3) { if (!pointInPoly({ x: (nx0 + nx1) / 2, y: (ny0 + ny1) / 2 }, mouth)) { setAddMsg(`No tooth added: the next tooth would sit outside the mouth opening, on the lip.`); return; } }
    else if (nx0 < rx0 - 0.7 * medW || nx1 > rx1 + 0.7 * medW) { setAddMsg(`No tooth added: the next tooth would be more than 0.7 of a tooth width past the last tooth found, which is past the mouth.`); return; }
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
      <p className={`${muted} text-sm`}>Missed an end tooth? Add one, then drag its points to fit. A tooth you add is drawn dashed white: that one is your estimate, not a finding. The dashed grey line is the finder's own outline of the tooth, not your estimate. A tooth whose outline the width check refused is shown muted and labelled outline not confirmed, with no handles: to use that tooth, place it yourself with Add tooth. Drag a blue point to correct an outline. An orange outline overlaps its neighbour; the overlap is reported, not removed.</p>
      <canvas ref={cv} className="w-full h-auto rounded-xl touch-none" data-testid="contour-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={acceptAt} />
      {/* One control per suggested outline, in his words: a double click on the canvas is not a gesture anyone finds. The button
          goes through the same take as the double click, so a suggestion the app could not place is refused the same way. */}
      {(proposals ?? []).some((_, i) => !taken.includes(i)) && (
        <div className="flex flex-wrap gap-2 items-center text-sm" data-testid="proposal-controls">
          <span className={muted}>Suggested outlines:</span>
          {(proposals ?? []).map((pr, i) => taken.includes(i) ? null : (
            <button key={i} type="button" className="underline min-h-[44px]" onClick={() => acceptProposal(i)} data-testid={`contour-take-${i}`}>
              {pr.name === null ? "Use this outline" : `Use outline ${pr.name}`}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <button type="button" className="underline min-h-[44px]" onClick={undoOne} data-testid="contour-undo">Undo</button>
        <button type="button" className={`underline min-h-[44px] ${armed ? "font-semibold" : ""}`} onClick={() => setArmed((a) => !a)} data-testid="contour-insert">{armed ? "Tap the photo where the tooth goes" : "Insert or split a tooth"}</button>
        <button type="button" className="underline min-h-[44px]" onClick={() => addEnd("L")} data-testid="contour-add-left">Add tooth on left</button>
        <button type="button" className="underline min-h-[44px]" onClick={() => addEnd("R")} data-testid="contour-add-right">Add tooth on right</button>
        <button type="button" className="underline min-h-[44px]" onClick={reset} data-testid="contour-reset">Back to automatic</button>
        {log.length > 0 && <button type="button" className="underline min-h-[44px]" onClick={exportEdits} data-testid="contour-export">Save my corrections</button>}
      </div>
      {/* One sentence per row: a refusal is long, and drawn on the same row as the edit count the two ran over each other. */}
      <div className="flex flex-col gap-1 text-sm">
        {dragMsg && <p data-testid="contour-drag-reason" className="text-amber-500">{dragMsg}</p>}
        {addMsg && <p data-testid="contour-add-reason" className="text-amber-500">{addMsg}</p>}
        {busy !== null && <p data-testid="contour-refining">Refining this tooth to the visible edge…</p>}
        {busy === null && fitted > 0 && <p data-testid="contour-fitted">Fitted {fitted} tooth{fitted > 1 ? "s" : ""} to the visible edge. Still your edit.</p>}
        {log.length > 0 && <p data-testid="contour-adjusted">Adjusted by hand: {log.length} edit{log.length > 1 ? "s" : ""}, largest shift {worst} px</p>}
        {/* A fact about the drawing, in the page's own colour: not a warning, and it names the tooth. Silent when every line landed. */}
        {unplacedNote && <p data-testid="manual-unplaced">{unplacedNote}</p>}
        {flags.some((f) => f.fraction > 0.15) && <p data-testid="contour-overlap">Overlap between {flags.filter((f) => f.fraction > 0.15).map((f) => `teeth ${f.a + 1} and ${f.b + 1} (${Math.round(f.fraction * 100)}%)`).join(", ")}</p>}
      </div>
    </div>
  );
}

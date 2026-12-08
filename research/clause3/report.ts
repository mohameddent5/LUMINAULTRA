/** The printer: both columns, per tooth, with the caveat attached to the output itself. */
import type { ContourClaim, Frame, FrameTooth, Pt } from "./types";
import { BOUNDARY_NAMES, STANDING_CAVEAT } from "./types";
import type { ExistingRow } from "./existing";

const pad = (s: string, n: number): string => (s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length));
const padR = (s: string, n: number): string => (s.length >= n ? s.slice(0, n) : " ".repeat(n - s.length) + s);

/** width and height of the exact geometry, measured along the tooth's own row axis */
export function gtMeasure(t: FrameTooth, rowAngleDeg: number | null): { widthPx: number; heightPx: number } | null {
  if (!t.gt?.mesial || !t.gt?.distal || !t.gt?.incisal || !t.gt?.cervical) return null;
  const th = ((rowAngleDeg ?? 0) * Math.PI) / 180;
  const u = (p: Pt): number => p.x * Math.cos(th) + p.y * Math.sin(th);
  const v = (p: Pt): number => -p.x * Math.sin(th) + p.y * Math.cos(th);
  const m = t.gt.mesial;
  const d = t.gt.distal;
  const n = Math.min(m.length, d.length);
  let width = 0;
  for (let i = 0; i < n; i++) width = Math.max(width, Math.abs(u(d[i]) - u(m[i])));
  const inc = t.gt.incisal;
  const cer = t.gt.cervical;
  const k = Math.min(inc.length, cer.length);
  let height = 0;
  for (let i = 0; i < k; i++) height += Math.abs(v(inc[i]) - v(cer[i]));
  return { widthPx: width, heightPx: height / Math.max(1, k) };
}

export function header(frame: Frame, rows: number, detectorNote: string): string[] {
  const prov = frame.provenance === "clinical" ? "CLINICAL" : "synthetic";
  const out = [
    `frame ${frame.id}  [${prov}]  ${frame.w}x${frame.h}  pxPerMm ${frame.pxPerMm ? frame.pxPerMm.toFixed(2) : "n/a"}  rowAngle ${(frame.rowAngleDeg ?? 0).toFixed(1)} deg`,
    `  boxes: ${rows} from ${frame.boxSource}${detectorNote ? `  (${detectorNote})` : ""}`,
  ];
  out.push("  spaces: box = canvas px, from the box source above");
  out.push("          A number = canvas px, the box's own width and height (a prior, not a traced boundary)");
  out.push("          B number = canvas px, a contour found in the pixels; the rectified patch is a rotation only, no rescale");
  if (frame.provenance === "synthetic") {
    out.push("          truth = canvas px, the generator's drawn geometry (drawn, not photographed, not a clinician's marks)");
  }
  return out;
}

export function toothTable(frame: Frame, existing: ExistingRow[], claims: ContourClaim[]): string[] {
  const out: string[] = [];
  out.push(
    "  " +
      pad("FDI", 4) +
      pad("box x,y w x h", 20) +
      pad("A: w x h (box)", 16) +
      pad("A poly", 8) +
      pad("B M D I C", 12) +
      pad("B: w x h (+-1sd)", 22) +
      pad("status", 22) +
      "vs synthetic geometry",
  );
  frame.teeth.forEach((t, i) => {
    const ex = existing[i];
    const c = claims[i];
    const flags = BOUNDARY_NAMES.map((n) => (c.boundaries[n].status === "found" ? "+" : "-")).join(" ");
    const meas =
      c.widthPx !== null && c.heightPx !== null
        ? `${c.widthPx.toFixed(1)}+-${(c.widthSigmaPx ?? 0).toFixed(1)} x ${c.heightPx.toFixed(1)}+-${(c.heightSigmaPx ?? 0).toFixed(1)}`
        : "-";
    const gt = gtMeasure(t, frame.rowAngleDeg);
    const err =
      gt && c.widthPx !== null
        ? `B ${(c.widthPx - gt.widthPx).toFixed(1)}/${(c.heightPx! - gt.heightPx).toFixed(1)}  A ${(ex.widthPx - gt.widthPx).toFixed(1)}/${(ex.heightPx - gt.heightPx).toFixed(1)}`
        : gt
          ? `A ${(ex.widthPx - gt.widthPx).toFixed(1)}/${(ex.heightPx - gt.heightPx).toFixed(1)}  B -`
          : "";
    out.push(
      "  " +
        pad(String(t.fdi), 4) +
        pad(`${Math.round(t.box.x)},${Math.round(t.box.y)} ${Math.round(t.box.w)}x${Math.round(t.box.h)}`, 20) +
        pad(`${ex.widthPx.toFixed(1)} x ${ex.heightPx.toFixed(1)}`, 16) +
        pad(ex.polygonSrc, 8) +
        pad(flags, 12) +
        pad(meas, 22) +
        pad(c.status, 22) +
        err,
    );
  });
  return out;
}

export function refusalBlock(claims: ContourClaim[]): string[] {
  const refused = claims.filter((c) => c.status !== "contoured");
  if (!refused.length) return [];
  const out = ["  refused (clause 5 sentence, verbatim, then the named cause):"];
  for (const c of refused) {
    out.push(`    ${c.fdi}: ${c.refusal ?? "(no sentence)"}`);
    out.push(`        cause: ${c.cause ?? "(none named)"}`);
  }
  return out;
}

export interface FrameStats {
  boxed: number;
  aMeasured: number;
  bContoured: number;
  bRefused: number;
  causes: Array<{ cause: string; count: number }>;
  aNumberWithoutBoundary: number;
  contactGapMedianPx: number | null;
}

export function frameStats(existing: ExistingRow[], claims: ContourClaim[], gaps: Array<{ gapPx: number }>): FrameStats {
  const causes = new Map<string, number>();
  for (const c of claims) {
    if (c.status === "contoured") continue;
    const key = (c.cause ?? "unnamed").replace(/\(.*\)/, "").trim();
    causes.set(key, (causes.get(key) ?? 0) + 1);
  }
  const aNumberWithoutBoundary = claims.filter(
    (c) => c.status !== "contoured" && existing.some((e) => e.fdi === c.fdi),
  ).length;
  const sorted = gaps.map((g) => g.gapPx).sort((a, b) => a - b);
  return {
    boxed: claims.length,
    aMeasured: existing.length,
    bContoured: claims.filter((c) => c.status === "contoured").length,
    bRefused: claims.filter((c) => c.status !== "contoured").length,
    causes: [...causes.entries()].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count),
    aNumberWithoutBoundary,
    contactGapMedianPx: sorted.length ? sorted[sorted.length >> 1] : null,
  };
}

export function frameSummary(s: FrameStats): string[] {
  const out = [
    `  summary: boxed ${s.boxed} | A measured ${s.aMeasured} | B contoured ${s.bContoured} | B refused ${s.bRefused}`,
  ];
  if (s.causes.length) out.push(`  refused by cause: ${s.causes.map((c) => `${c.count} x ${c.cause}`).join("; ")}`);
  out.push(`  A prints a number where B found no contour: ${s.aNumberWithoutBoundary}`);
  if (s.contactGapMedianPx !== null) out.push(`  contact agreement (distal of one tooth vs mesial of the next): median ${s.contactGapMedianPx.toFixed(1)} px`);
  return out;
}

export interface CorpusStats {
  frames: number;
  clinicalFrames: number;
  teeth: number;
  aMeasured: number;
  bContoured: number;
  bRefused: number;
  causes: Array<{ cause: string; count: number }>;
  aNumberWithoutBoundary: number;
  widthErrB: number | null;
  heightErrB: number | null;
  widthErrA: number | null;
  heightErrA: number | null;
  nWidthB: number;
}

export function corpusReport(s: CorpusStats): string[] {
  const f = (v: number | null): string => (v === null ? "n/a" : v.toFixed(1));
  const out = [
    "",
    "=".repeat(118),
    STANDING_CAVEAT,
    "=".repeat(118),
    `frames ${s.frames} (clinical ${s.clinicalFrames}) | teeth boxed ${s.teeth}`,
    `A (box width/height, the application's current claim): measured ${s.aMeasured}/${s.teeth}`,
    `B (contour from image evidence): contoured ${s.bContoured}/${s.teeth}, refused ${s.bRefused}`,
  ];
  if (s.causes.length) out.push(`refused by cause: ${s.causes.map((c) => `${c.count} x ${c.cause}`).join("; ")}`);
  out.push(`teeth where A prints a number and B found no contour: ${s.aNumberWithoutBoundary}`);
  out.push(
    `median absolute boundary error on synthetic geometry, canvas px, B from its contour and A from its box: B width ${f(s.widthErrB)} (n=${s.nWidthB}), B height ${f(s.heightErrB)} | A width ${f(s.widthErrA)}, A height ${f(s.heightErrA)}`,
  );
  out.push(
    "coverage: 15 drawn conditions, one frame each. One frame per condition is a limit, not coverage: no condition has a repeat, so nothing here is a frame-to-frame stability claim.",
  );
  out.push("These errors are against geometry this repository drew, not against a patient and not against a clinician's marks.");
  return out;
}

export function noComparison(frame: Frame): string[] {
  return [`frame ${frame.id}: no comparison possible, the detector returned no boxes for this frame`];
}

export { pad, padR };

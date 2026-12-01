/**
 * Intra-rater agreement (A3.3 substitute). Same person labels the same photos twice, the second time blind
 * (the first-pass marks are not shown) and after a delay. This measures how consistent the rater is with
 * themselves. It is NOT inter-annotator agreement: one person's habits repeat, so it can overstate how well
 * a second, independent annotator would agree. Labelled as a substitute everywhere it is shown.
 */
export type LPt = { name: string; x: number; y: number; refused?: string };
export type LDoc = { file: string; width: number; height: number; points: LPt[]; teeth?: [number, number][][] };

export const TOL_PX = 14; // same tolerance as the border gate, at 1280 px image width
export interface PointAgree { name: string; distPx: number }
export interface DocAgree {
  file: string;
  matched: number; onlyFirst: number; onlySecond: number; refusalDisagree: number;
  medianPx: number | null; p90Px: number | null; withinTol: number; tolPx: number;
  teethIoU: number | null; teethFirst: number; teethSecond: number;
  points: PointAgree[];
}
const q = (a: number[], p: number) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

function inside(poly: [number, number][], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** IoU of the union of all tooth outlines of two passes on a coarse grid (about 200 cells across). */
export function outlineIoU(a: [number, number][][], b: [number, number][][], w: number, h: number): number | null {
  if (!a.length || !b.length) return null;
  const step = Math.max(1, Math.round(w / 200));
  let inter = 0, uni = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const ia = a.some((p) => inside(p, x, y)), ib = b.some((p) => inside(p, x, y));
    if (ia && ib) inter++;
    if (ia || ib) uni++;
  }
  return uni ? inter / uni : null;
}

export function compareDocs(first: LDoc, second: LDoc): DocAgree {
  const scale = 1280 / Math.max(1, first.width), tol = TOL_PX / scale; // tolerance in this image's own pixels
  const m2 = new Map(second.points.map((p) => [p.name, p]));
  const pts: PointAgree[] = []; let onlyFirst = 0, dis = 0;
  for (const p of first.points) {
    const o = m2.get(p.name);
    if (!o) { onlyFirst++; continue; }
    if (!!p.refused !== !!o.refused) { dis++; continue; }
    if (p.refused) continue;
    pts.push({ name: p.name, distPx: Math.hypot(p.x - o.x, p.y - o.y) });
  }
  const names1 = new Set(first.points.map((p) => p.name));
  const onlySecond = second.points.filter((p) => !names1.has(p.name)).length;
  const d = pts.map((p) => p.distPx);
  return {
    file: first.file, matched: pts.length, onlyFirst, onlySecond, refusalDisagree: dis,
    medianPx: q(d, 0.5), p90Px: q(d, 0.9), withinTol: d.filter((x) => x <= tol).length, tolPx: Math.round(tol),
    teethIoU: outlineIoU(first.teeth ?? [], second.teeth ?? [], first.width, first.height),
    teethFirst: first.teeth?.length ?? 0, teethSecond: second.teeth?.length ?? 0, points: pts,
  };
}

export function compareSets(first: LDoc[], second: LDoc[]): DocAgree[] {
  const m = new Map(second.map((d) => [d.file, d]));
  return first.filter((d) => m.has(d.file)).map((d) => compareDocs(d, m.get(d.file)!));
}

export function summaryText(rs: DocAgree[]): string {
  if (!rs.length) return "No photo appears in both passes (matched by file name).";
  const all = rs.flatMap((r) => r.points.map((p) => p.distPx));
  const tol = rs.reduce((s, r) => s + r.withinTol, 0), n = all.length;
  const ious = rs.map((r) => r.teethIoU).filter((x): x is number => x !== null);
  return `Intra-rater agreement over ${rs.length} photo${rs.length === 1 ? "" : "s"}, ${n} matched point${n === 1 ? "" : "s"}: median shift ${q(all, 0.5) === null ? "n/a" : Math.round(q(all, 0.5)! * 10) / 10} px, 90th percentile ${q(all, 0.9) === null ? "n/a" : Math.round(q(all, 0.9)! * 10) / 10} px, ${n ? Math.round((tol / n) * 100) : 0}% within the ${TOL_PX} px border tolerance (at 1280 px width)${ious.length ? `; tooth outline overlap (IoU) median ${Math.round(q(ious, 0.5)! * 100) / 100} over ${ious.length} photo${ious.length === 1 ? "" : "s"}` : ""}. This is the same person labelling twice, not two independent annotators, so it shows how consistent the labels are, not how an independent annotator would agree, and it cannot show bias.`;
}

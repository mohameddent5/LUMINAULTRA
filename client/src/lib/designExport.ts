import { crownIsDrawn, type Crown } from "./panelRender";
import type { P2 } from "./screening";

/** Closed Catmull-Rom spline through the polygon points, as cubic Bezier segments. Same curve for the canvas and the SVG. */
export function smoothSegments(poly: P2[], tension = 0.5): { c1: P2; c2: P2; to: P2 }[] {
  const n = poly.length, k = tension / 3 * 2;
  const out: { c1: P2; c2: P2; to: P2 }[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = poly[(i - 1 + n) % n], p1 = poly[i], p2 = poly[(i + 1) % n], p3 = poly[(i + 2) % n];
    out.push({ c1: { x: p1.x + (p2.x - p0.x) * k / 2 * 1.0, y: p1.y + (p2.y - p0.y) * k / 2 }, c2: { x: p2.x - (p3.x - p1.x) * k / 2, y: p2.y - (p3.y - p1.y) * k / 2 }, to: p2 });
  }
  return out;
}

export function smoothPathD(poly: P2[]): string {
  const f = (v: number) => v.toFixed(1);
  const segs = smoothSegments(poly);
  return `M${f(poly[0].x)} ${f(poly[0].y)}` + segs.map((s) => `C${f(s.c1.x)} ${f(s.c1.y)} ${f(s.c2.x)} ${f(s.c2.y)} ${f(s.to.x)} ${f(s.to.y)}`).join("") + "Z";
}

/** Open Catmull-Rom spline through points (the gum scallop). */
export function openSegments(pts: P2[]): { c1: P2; c2: P2; to: P2 }[] {
  const out: { c1: P2; c2: P2; to: P2 }[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    out.push({ c1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }, to: p2 });
  }
  return out;
}
export function openPathD(pts: P2[]): string {
  const f = (v: number) => v.toFixed(1);
  return `M${f(pts[0].x)} ${f(pts[0].y)}` + openSegments(pts).map((s) => `C${f(s.c1.x)} ${f(s.c1.y)} ${f(s.c2.x)} ${f(s.c2.y)} ${f(s.to.x)} ${f(s.to.y)}`).join("");
}

/** Simple outline SVG: no photo, no tooth library. Units are source-photo pixels unless mmPerPx is given (then a scale bar of 10 mm is added). */
/**
 * The band the panel carries below the frame, as data: the caption rows the panel laid out, their size and the tag. Passed in
 * rather than recomputed, so the saved outline carries the same sentence the drawing does. An export that drops the honesty
 * sentence is the same defect as a caption drawn over the crowns, one file later.
 */
export type ExportBand = {
  /** the panel's own output width: the caption rows were wrapped to it, so the band is drawn at that width or the sentence overflows */
  width: number;
  rows: string[];
  size: number;
  lineHeight: number;
  pad: number;
  tag: string | null;
  tagSize: number;
  fill: string;
  ink: string;
  tagFill: string;
  height: number;
  /** wraps one paragraph to a pixel width at the band's own size; the SVG is cropped to its drawing, so the sentence rewraps to more rows */
  wrap: (text: string, maxPx: number) => string[];
};

/**
 * The outline SVG: the crowns the panel actually draws, in the panel's own geometry.
 *
 * It reads the crowns the renderer placed (Crown.ring) and never a design tooth's raw .poly. The raw polygon is the ideal
 * form, so an export that strokes it puts a crown into a file that the panel never showed - 12 came out 1.31 times the traced
 * width and 1.66 times its height on the clinical sample. A withheld design produces no file at all: with no drawable crown
 * the function returns the empty string, and the caller writes nothing. That check is here, in the function, so no caller can
 * turn a refusal into a partial document by forgetting a flag.
 */
export function designSvg(
  crowns: Crown[],
  mmPerPx?: number | null,
  scaleTag?: string,
  band?: ExportBand,
  axes?: {
    plane?: [P2, P2] | null;
    midline?: [P2, P2] | null;
    /**
     * Whether a number may be printed for each crown, decided by the row state the caller resolved (numberStateOf). A crown
     * whose row state refuses keeps its form in this file and loses its number: the title says a form is proposed and the
     * width is withheld, with the row state's own reason. The edge tier decides whether a form is drawn and never gets a vote
     * on a number, so this map is the only thing that can take a number out of a title that was otherwise going to print one.
     */
    numberStates?: Map<number, { ok: boolean; reason: string | null }>;
  },
): string {
  // The panel's own condition, not a copy of it: crownIsDrawn is what the renderer asks before it strokes anything, so the
  // file carries exactly the crowns the screen carries. The first version of this fix filtered on !refused alone and drew
  // four crowns the panel had suppressed, which is the same defect as before in a new place.
  const drawn = crowns.filter((c) => crownIsDrawn(c) && c.ring.length >= 3);
  if (!drawn.length) return "";
  const pad = 20;
  const dp = drawn.flatMap((c) => c.ring);
  const b = { x0: Math.min(...dp.map((p) => p.x)), y0: Math.min(...dp.map((p) => p.y)), x1: Math.max(...dp.map((p) => p.x)), y1: Math.max(...dp.map((p) => p.y)) };
  // Wide enough that the sentence stays readable in rows, narrow enough that there is nothing to crop away: cropping is what
  // would remove the band.
  const MIN_W = 720;
  const W = Math.max(b.x1 - b.x0 + 2 * pad, MIN_W);
  const strip = 26; // reserved below the geometry for the scale bar, so nothing is drawn where a label or bar sits
  const H = b.y1 - b.y0 + 2 * pad + strip;
  const ox = b.x0 - pad, oy = b.y0 - pad;
  const tr = (p: P2): P2 => ({ x: p.x - ox, y: p.y - oy });
  const line = (a: P2, c: P2, col: string, dash = "") => { const p = tr(a), q = tr(c); return `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="${col}" stroke-width="1.5"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`; };
  const calib = scaleTag === "calibrated";
  // A MILLIMETRE FIGURE NEEDS A DECLARED ANCHOR AND MUST NAME IT. The assumed scale is the 8.5 mm central prior divided by
  // the traced central width, which is a design assumption about this frame and not a measurement of it. Dividing pixels by
  // that number printed a 3891 mm crown in a file whose own band said millimetres were absent, and the band and the file
  // contradicted each other on the surface a dentist reads. So mm is printed only where the caliper is the anchor, and the
  // unit names it; everywhere else the number is pixels, which is what was actually measured.
  const hasMm = calib && !!(mmPerPx && mmPerPx > 0);
  // The numbers in a title are read by a dentist, so each one is the crown the panel drew, in the unit the frame supports.
  const sz = (v: number) => (hasMm ? (v * (mmPerPx as number)).toFixed(1) : `${Math.round(v)}`);
  const unit = hasMm ? "mm (caliper calibrated)" : "px (no millimetre scale)";
  const teeth = drawn
    .map((c) => {
      const form = c.proposed ? "proposed form fitted to the traced outline" : "drawn from this frame's own traced outline";
      const ns = axes?.numberStates?.get(c.fdi);
      // A WITHHELD NUMBER IS NOT A SMALLER NUMBER. Where the row state refuses this tooth, the form stays in the file and the
      // size goes: the title says what is proposed and what is withheld, in the row state's own words, rather than printing a
      // width the table beside it refuses.
      const title = ns && !ns.ok
        ? `#${c.fdi}: a form is proposed and its width is withheld: ${ns.reason ?? "outline not confirmed"}. ${form}`
        : `#${c.fdi}: ${sz(c.width)} x ${sz(c.height)} ${unit}, ${form}`;
      return `<path d="${smoothPathD(c.ring.map(tr))}" fill="none" stroke="#111" stroke-width="1.5"><title>${title}</title></path>`;
    })
    .join("");
  // The bar and its sentence are computed together, so the words cannot describe a length the drawing does not have. A 10 mm
  // bar is drawn only when the caliper supplies the anchor; on an assumed scale the bar is 100 px, because a bar in a unit the
  // frame does not have is the same claim as a millimetre title.
  const barMm: number | null = hasMm ? 10 : null;
  const barLen = barMm !== null ? barMm / (mmPerPx as number) : 100;
  const bar = `<line x1="${pad}" y1="${H - 8}" x2="${(pad + barLen).toFixed(1)}" y2="${H - 8}" stroke="#111" stroke-width="2"/>`;
  const barWords =
    barMm !== null
      ? `Bar: ${barMm} mm (caliper calibrated).`
      : "Bar: 100 px, no millimetre scale (not caliper calibrated).";
  // Every label this drawing carries is a row in the band, at the band's own type size: the drawing area holds geometry only.
  const extra = band ? [
    "Estimated outline from ratios, not a simulated result. Dentist must verify.",
        "The long sloping line is the incisal plane and the near-vertical line is the midline.",
    barWords,
  ] : [];
  const wrapW = W - 2 * (band ? band.pad : 0);
  const allRows = band ? [...band.wrap(band.rows.join(" "), wrapW), ...extra.flatMap((e) => band.wrap(e, wrapW))] : [];
  const bandH = band ? band.pad * 2 + allRows.length * band.lineHeight + (band.tag ? band.tagSize + band.pad : 0) : 0; // the tag row is reserved, never assumed to be in band.height
  const totalH = H + bandH;
  const bandSvg = band
    ? `<rect x="0" y="${H.toFixed(1)}" width="${W.toFixed(1)}" height="${bandH.toFixed(1)}" fill="${band.fill}"/>` +
      allRows
        .map(
          (row, i) =>
            `<text x="${band.pad}" y="${(H + band.pad + band.size + i * band.lineHeight).toFixed(1)}" font-size="${band.size}" font-family="sans-serif" fill="${band.ink}">${row.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`,
        )
        .join("") +
      (band.tag
        ? `<text x="${(W - band.pad).toFixed(1)}" y="${(H + band.pad + allRows.length * band.lineHeight + band.tagSize).toFixed(1)}" text-anchor="end" font-size="${band.tagSize}" font-family="sans-serif" fill="${band.tagFill}">${band.tag}</text>`
        : "")
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(0)}" height="${totalH.toFixed(0)}" viewBox="0 0 ${W.toFixed(1)} ${totalH.toFixed(1)}"><rect width="100%" height="100%" fill="#fff"/>${teeth}${axes?.plane ? line(axes.plane[0], axes.plane[1], "#0284c7") : ""}${axes?.midline ? line(axes.midline[0], axes.midline[1], "#d97706") : ""}${bar}${bandSvg}</svg>`;
}

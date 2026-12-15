import { autoLines, scaleOf, type P2, type ScreenInput } from "./screening";
import { gingivalTop, cervicalLine } from "./gingival";
import { identifyAnterior, type IdentityStatus, type ToothPosition } from "./toothIdentity";
import { gumLineCheck } from "./gumLine";
import { PHYSIO_BOUNDS } from "./physioBounds";
import { traceTooth, type Image as TraceImage, type Pt as TracePt } from "./toothtrace/toothTrace";
import { CERVICAL_BIAS_POS } from "./proposedOutline";

/**
 * Idealized proposal for the upper anterior six, generated from norms and a few robust anchors. It is not a trace of the photo.
 * Anchors: facial (else dental) midline, incisal plane (parallel to the eye line, else the detected slope), smile width (span of the detected teeth),
 * lower lip curve (for the incisal curve). Everything else is symmetric and fixed by teaching norms:
 * widths RED 75% (central 1, lateral 0.75, canine 0.5625), central W/H 0.78, centrals and canines at the same gingival level, laterals 1 mm more incisal,
 * incisal curve following the lower lip, fixed papilla depth, template tooth shapes.
 * The measured tracing is compared against it in `corrections` (width and crown length per tooth, with the scale error stated).
 */
export type ToothOutlineState = { status: "traced"; outline: P2[] } | { status: "approximate"; outline: P2[]; reason: string } | { status: "unresolved"; reason: string };
export interface DesignTooth { /** reliable toothTrace boundary from the actual tooth mask */ real?: P2[]; /** A bounded mask outline for an identified tooth whose photo trace was refused. Never treated as measured or used to infer contacts. */ approximate?: { outline: P2[]; reason: string }; outlineState?: ToothOutlineState; /** the only source row allowed to treat this outline as measured */ trace?: import("./toothtrace/toothTrace").Trace; /** M16: distance at the biting edge between the proposed outline and the traced tooth, px */ modShiftPx?: number; /** M16: the same distance sideways (+ = proposal sits image-right of the traced tooth), px */ modDxPx?: number; /** M16: the same distance up/down (+ = proposal sits lower in the image), px */ modDyPx?: number; /** M16: bbox width change of the proposed outline vs the traced tooth, % */ modWidthPct?: number; name: string; fdi: number; side: "R" | "L"; poly: P2[]; /** the outline actually drawn: the traced tooth edge when it is usable, else the parametric shape */ draw?: P2[]; /** where the cervical edge of the drawn crown came from: the gum margin measured on the photo, or the measured bias applied to the mask top */ marginFrom?: CervicalSource; /** how far the cervical edge was moved down, px; 0 when it already sat on the margin */ marginShiftPx?: number; /** the y the cervical edge was placed at, photo px: the clean layer maps its own contour top onto it */ cervicalTopY?: number; /** why this tooth is drawn from the parametric shape instead of its traced edge */ drawWhy?: string; zenith: P2; edge: P2; widthRel: number; wh: number; source: "fit" | "ratio"; wMm: number; hMm: number; heightFrom: "ideal (width / 0.78)" | "traced gum line" | "traced outline"; /** what the drawn crown height actually is, when it is not a measurement */ heightNote?: string; /** the traced crown height against the proportional one, and whether they were close enough to adopt */ traceVsProportion?: { prop_h_px: number; trace_h_px: number; delta_pct: number; state: "agreed" | "disagree_kept_proportion" }; /** set when this tooth's biting tip was left out of the incisal plane */ tipRejected?: string; gumReal?: P2; /** a validated tooth beside the anterior six, drawn from its own mask outline; never part of a ratio, midline or correction */ extra?: boolean; gumDeltaMm?: number; /** this tooth's own measured width in photo px, and the ladder width it is compared with */ wPx?: number; idealWPx?: number; /** ideal minus measured, px: + means the ideal is wider than the tooth */ idealDeltaPx?: number; /** which width drew the primary outline */ widthFrom?: "own" | "ladder"; /** the ideal-width ghost, built only where it is drawn: above the measurement tolerance and inside the planning limit */ idealPoly?: P2[]; /** why the ideal ghost is NOT drawn for this tooth */ idealNotDrawn?: string; /** which rule decided the ghost: drawn, withheld for planning, or inside the measurement tolerance */ idealLayer?: "drawn" | "withheld" | "within_tolerance"; /** the tooth's outline rests on a mask that reads clipped: its width and height are less certain than the rest */ lowConfidence?: string; /** where this crown's biting edge came from: its own traced contour, or the incisal plane because the trace was not smooth */ incisalTrace?: { state: "traced" | "plane-fallback"; note?: string } }
import { endSides } from "./spacingGeometry";

/**
 * TUNED constants vs STRUCTURAL constants - keep the two lists apart.
 *
 * TUNED (taste or this dataset; safe to retune when better data or a trained model arrives):
 *   - RATIO_SETS: the RED ladder proportions, i.e. each tooth's width as a share of the central's
 *   - crown height = width / 0.78, the ratio that produces the "ideal" height
 *   - the fixed tilts and the forced 2 px contact gap between neighbours
 *   - the mask plausibility cuts: 0.9 solidity, 2.2x the median area, 1.3 width/height
 *
 * STRUCTURAL (physiological or safety bounds and refusals; never loosen one to make a design appear):
 *   - PHYSIO_BOUNDS in physioBounds.ts
 *   - the identity gate (six upper anteriors, one each of 11/12/13/21/22/23) and the three-and-three rule
 *   - the photo-quality gate (sharpness, exposure) and every refusal path
 *   - ARCH_RATIO_MIN / ARCH_RATIO_MAX, the arch-fit bound that keeps a row inside a human arch
 *   - the crown width/height plausibility window 0.5 to 1.15 that rejects a misread gum step
 *
 * Changing a TUNED value changes how the design looks. Changing a STRUCTURAL value changes whether the app is
 * allowed to draw at all. Do not move one into the other list without saying so in the commit message.
 */

export interface AutoDesign {
  teeth: DesignTooth[];
  gum: P2[]; // zeniths left to right
  /** smooth scalloped gum line through the zeniths, fixed papilla depth (22% of a central height) */
  gumCurve: P2[];
  /** teeth whose gum margin was not visible, so the drawn line interpolates across them: an estimate, named per tooth */
  gumInterpolated: { fdi: number; note: string }[];
  /** central pairs levelled to the shorter of the two visible tops because one mask was clipped: an estimate, named per tooth */
  heightLevelled: { fdi: number; note: string }[];
  /** the one smooth incisal curve, left to right, and how it was made */
  edgeCurve: P2[]; incBasis: string;
  /** teeth whose biting tip was left out of the incisal plane, with the reason, so the panel can say so per tooth */
  incisalRejects: { fdi: number; reason: string }[];
  /** lip-parallel ideal incisal curve (dashed), null without lip points */
  idealCurve: P2[] | null;
  mmPerPx: number; scaleTag: string; scaleErrPct: number;
  angle: number; origin: P2;
  /** incisal plane through the detected edges (only when it can differ from the reference line) */
  tracedPlane: [P2, P2] | null;
  plane: [P2, P2];
  midline: [P2, P2];
  /** proposed changes from the measured tracing to the ideal, in mm; empty when the tracing is within the measurement error */
  corrections: string[];
  /** the real gum margin was found on at least 4 teeth, so the pink gum line and zeniths are drawn; otherwise the lip covers it and they are hidden */
  gumShown: boolean;
  /** teeth whose crown height was not measurable (implausible width/height), so no length correction is listed */
  lenSkipped: number;
  identity: {status: IdentityStatus; reason: string};
  identityDiagnostics: {position:ToothPosition;fdi:number;traceOk:boolean;traceReasons:string[]}[];
  /** per detected tooth, as traced (not idealized). axisDeg: long axis vs the facial-midline direction after roll correction (+ = incisal end leans toward the image right); null when the mask is too round to tell. */
  traced: { fdi: number; position: ToothPosition; name: string; outlineStatus: "traced" | "approximate" | "unresolved"; outlineReason?: string; traceOk: boolean; traceReasons: string[]; wMm: number; hMm: number | null; wh: number | null; axisDeg: number | null; axisSpreadDeg?: number; axisHow?: string }[];
  basis: { midline: string; plane: string; span: string; nUsed: number; fitted: number; ratio: number; arc: string; width: string };
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** which ends of the row lack visible detail (labelled in the drawing; no tooth is added) */
  endSides: import("./spacingGeometry").EndSides;
  /** outlines of further detected upper teeth (premolars and others beyond the front six), drawn only in the Clean view; each is a detected tooth, none is invented */
  extra: P2[][];
  /** M16: how far the proposed outlines moved from the traced teeth. The preview proposes; it never measures. null when no traced tooth could be compared. */
  modification: { compared: number; meanShiftPx: number; maxShiftPx: number; meanDxPx: number; meanDyPx: number; maxWidthPct: number; flagged: number; flagPx: number } | null;
  /** adjacent proposed outlines that overlap, counted by sampling one outline's points against its neighbour; 0 means no crossing */
  overlaps: number;
  /**
   * Arch model for the teeth beyond the front six, design layer only. Widths come from published mean maxillary
   * widths as ratios of the central, the position continues the fitted incisal arc, and the width is foreshortened
   * toward the corners by the arch angle plus the head yaw. A tooth is only DRAWN from this model when the finder did
   * not detect one there, and it is drawn dashed and labelled. Nothing from this model enters any measurement.
   */
  arch: { fdi: number; side: "R" | "L"; name: string; widthPx: number; widthRel: number; angleDeg: number; centerPx: number; edgeB: number; poly: P2[]; drawn: boolean; detectedPx?: number; detectedCenterPx?: number; nearestDetPx?: number }[];
  /** how many of the drawn outlines follow the traced tooth edge rather than the parametric shape */
  edgeDrawn: number;
  /** how many outlines are detected teeth and how many are inferred from the arch model */
  counts: { detected: number; inferred: number; heightKeptAtProportion?: number };
  /**
   * The arch fit behind the two curves: the six width/height ratios it measured, and whether it was used or why it was
   * not. Absent when no band could be built from the masks at all (no masks, too few columns), which is the case where
   * nothing about this design changed.
   */
  archFit?: { used: boolean; s: number; cols: number; ratios: { fdi: number; ratio: number }[]; reason?: string };
}

/** The tooth's filled mask minus any pixel that a neighbour owns outright: neighbours then share an edge instead of overlapping (the convex fill is what ran into the next tooth). */
export function exclusiveFull(t: { bx: number; by: number; bw: number; bh: number; full?: ImageData; own?: ImageData }, all: { bx: number; by: number; bw: number; bh: number; own?: ImageData }[]): ImageData | undefined {
  if (!t.full) return undefined;
  const out = { data: new Uint8ClampedArray(t.full.data), width: t.full.width, height: t.full.height } as unknown as ImageData;
  for (const o of all) {
    if (o === t || !o.own) continue;
    const ix0 = Math.max(t.bx, o.bx), ix1 = Math.min(t.bx + t.bw, o.bx + o.bw), iy0 = Math.max(t.by, o.by), iy1 = Math.min(t.by + t.bh, o.by + o.bh);
    if (ix1 <= ix0 || iy1 <= iy0) continue;
    for (let y = iy0; y < iy1; y++) for (let x = ix0; x < ix1; x++) {
      if (o.own.data[((y - o.by) * o.own.width + (x - o.bx)) * 4 + 3] > 127 && !(t.own && t.own.data[((y - t.by) * t.own.width + (x - t.bx)) * 4 + 3] > 127)) out.data[((y - t.by) * out.width + (x - t.bx)) * 4 + 3] = 0;
    }
  }
  return out;
}

/** Mask used for the outline: the tooth's own pixels when they cover most of the filled shape (tighter to the crown), else the filled shape minus neighbours' pixels. */
export function tightMask(t: { bx: number; by: number; bw: number; bh: number; full?: ImageData; own?: ImageData }, all: { bx: number; by: number; bw: number; bh: number; own?: ImageData }[]): ImageData | undefined {
  const ex = exclusiveFull(t, all);
  if (!t.own || !t.full) return ex;
  let a = 0, b = 0;
  for (let i = 3; i < t.own.data.length; i += 4) if (t.own.data[i] > 127) a++;
  for (let i = 3; i < t.full.data.length; i += 4) if (t.full.data[i] > 127) b++;
  return b > 0 && a / b >= 0.9 ? t.own : ex;
}

/** Map a bbox-local alpha mask into a full-photo binary mask. Coordinates are in the source photo's pixel grid. */
export function bboxMaskToPhotoMask(
  bbox: { data: ArrayLike<number>; width: number; height: number },
  bx: number, by: number, regionX: number, regionY: number,
  photoWidth: number, photoHeight: number,
): Uint8Array {
  const out = new Uint8Array(photoWidth * photoHeight);
  const ox = Math.round(regionX + bx), oy = Math.round(regionY + by);
  for (let y = 0; y < bbox.height; y++) for (let x = 0; x < bbox.width; x++) {
    const X = ox + x, Y = oy + y;
    if (X >= 0 && Y >= 0 && X < photoWidth && Y < photoHeight && bbox.data[(y * bbox.width + x) * 4 + 3] > 127) out[Y * photoWidth + X] = 1;
  }
  return out;
}

/** Put a full-photo outline into the crop/scale transform used by the renderer. */
export function photoToRenderedTransform(crop: { sx: number; sy: number; sw: number; sh: number }, scale: number): [number, number, number, number, number, number] {
  return [scale, 0, 0, scale, -crop.sx * scale, -crop.sy * scale];
}

export function photoPointToRendered(
  p: P2, crop: { sx: number; sy: number; sw: number; sh: number }, scale: number,
): P2 {
  const [a, b, c, d, e, f] = photoToRenderedTransform(crop, scale);
  return { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f };
}

/** Inverse transform from rendered crop pixels to the source photo pixel grid. */
export function renderedPointToPhoto(
  p: P2, crop: { sx: number; sy: number; sw: number; sh: number }, scale: number,
): P2 {
  return { x: p.x / scale + crop.sx, y: p.y / scale + crop.sy };
}

/**
 * Outline of one detected tooth from its mask: farthest mask pixel along 48 rays from the centroid, smoothed over 3 neighbours.
 * Star-shaped, so a ragged mask gives a clean closed contour that still follows the real incisal edge and the real side borders.
 */
export function maskContour(img: { data: Uint8ClampedArray | number[]; width: number; height: number } | undefined | null, ox: number, oy: number): P2[] | null {
  if (!img || !img.width || !img.height) return null;
  const { width: w, height: h, data } = img;
  // 1 px zero border so the trace never leaves the grid
  const W = w + 2, H = h + 2, m = new Uint8Array(W * H);
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 40) { m[(y + 1) * W + x + 1] = 1; n++; }
  if (n < 40) return null;
  // start at the first mask pixel in reading order and trace the outer boundary (Moore neighbourhood, Jacob stopping rule)
  let sx = -1, sy = -1;
  outer: for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (m[y * W + x]) { sx = x; sy = y; break outer; }
  if (sx < 0) return null;
  const dx = [1, 1, 0, -1, -1, -1, 0, 1], dy = [0, 1, 1, 1, 0, -1, -1, -1];
  const path: P2[] = [];
  let cx = sx, cy = sy, d = 6, guard = 0;
  do {
    path.push({ x: cx - 1, y: cy - 1 });
    let found = false;
    for (let k = 0; k < 8; k++) {
      const nd = (d + 6 + k) % 8; // start just past the direction we came from
      const nx = cx + dx[nd], ny = cy + dy[nd];
      if (m[ny * W + nx]) { cx = nx; cy = ny; d = nd; found = true; break; }
    }
    if (!found) break;
  } while ((cx !== sx || cy !== sy) && ++guard < W * H * 2);
  if (path.length < 12) return null;
  // thin to about one point per 2 px, then two rounds of corner-keeping smoothing (Chaikin cuts 25 % off each corner, so real corners stay close)
  let pts = path.filter((_, i) => i % 2 === 0);
  const rdp = (a: P2[], eps: number): P2[] => {
    if (a.length < 3) return a;
    const p = a[0], q = a[a.length - 1], L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    let mx = 0, mi = 0;
    for (let i = 1; i < a.length - 1; i++) { const dd = Math.abs((q.y - p.y) * a[i].x - (q.x - p.x) * a[i].y + q.x * p.y - q.y * p.x) / L; if (dd > mx) { mx = dd; mi = i; } }
    if (mx <= eps) return [p, q];
    return [...rdp(a.slice(0, mi + 1), eps).slice(0, -1), ...rdp(a.slice(mi), eps)];
  };
  const half = Math.floor(pts.length / 2);
  pts = [...rdp(pts.slice(0, half + 1), 1.2).slice(0, -1), ...rdp([...pts.slice(half), pts[0]], 1.2).slice(0, -1)];
  for (let it = 0; it < 2; it++) {
    const o: P2[] = [];
    for (let i = 0; i < pts.length; i++) { const a2 = pts[i], b2 = pts[(i + 1) % pts.length]; o.push({ x: 0.75 * a2.x + 0.25 * b2.x, y: 0.75 * a2.y + 0.25 * b2.y }, { x: 0.25 * a2.x + 0.75 * b2.x, y: 0.25 * a2.y + 0.75 * b2.y }); }
    pts = o;
  }
  return pts.length >= 8 ? pts.map((q) => ({ x: ox + q.x, y: oy + q.y })) : null;
}

/** Clip a detected mask contour to the supported gingival margin and the fitted incisal curve. The mask supplies only
 * the side shape; these two bounds replace its unsupported top and biting edge. This is an approximate drawing, not a
 * trace, and must never be used for widths, contacts, or other measurements. */
export function boundedApproximateOutline(
  contour: P2[] | null | undefined,
  toPlane: (p: P2) => { a: number; b: number },
  fromPlane: (a: number, b: number) => P2,
  gumB: number | null | undefined,
  edgeAt: (a: number) => number,
  traceReasons: string[],
): { outline: P2[]; reason: string } | null {
  if (!contour || contour.length < 8 || !Number.isFinite(gumB)) return null;
  let poly = contour.map(toPlane);
  const clip = (inside: (p: { a: number; b: number }) => number) => {
    const out: { a: number; b: number }[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      const fa = inside(a), fb = inside(b), ina = fa >= -1e-6, inb = fb >= -1e-6;
      if (ina) out.push(a);
      if (ina !== inb) {
        const den = fa - fb;
        if (Math.abs(den) > 1e-9) { const t = fa / den; out.push({ a: a.a + (b.a - a.a) * t, b: a.b + (b.b - a.b) * t }); }
      }
    }
    poly = out;
  };
  clip((p) => p.b - gumB!);
  clip((p) => edgeAt(p.a) - p.b);
  if (poly.length < 6 || poly.some((p) => !Number.isFinite(p.a) || !Number.isFinite(p.b))) return null;
  const area = Math.abs(poly.reduce((sum, p, i) => { const q = poly[(i + 1) % poly.length]!; return sum + p.a * q.b - q.a * p.b; }, 0)) / 2;
  if (!(area >= 8)) return null;
  const reasons = traceReasons.length ? traceReasons.join(", ") : "photo trace was refused";
  return { outline: poly.map((p) => fromPlane(p.a, p.b)), reason: `approximate: trace refused (${reasons}); bounded by supported gum margin and fitted incisal curve` };
}

/** RED proportion 75%: each tooth is 75% of the apparent width of the one nearer the midline (canine, lateral, central). A teaching choice, not a measured norm. */
const GOLD = [0.5625, 0.75, 1];
/** PLANNING LIMIT, not a clinical rule: how much width a proposal may add per side before the ideal ghost is withheld.
 * Above this a composite or a veneer cannot credibly close the gap, so the app says so instead of drawing it. */
/** How far the traced crown top may sit from the proportional top before the two are called a disagreement, in per cent of
 *  the proportional height. Chosen from the two measurements we have: on his own exports the traced crown reads 3.6 to 7.1
 *  per cent ABOVE the proposal and that difference is worth adopting; on the img2 sample the traced top sits 16 to 29 per
 *  cent BELOW it and adopting that would have shortened three crowns on nothing but trust in a low trace. Ten per cent is
 *  inside the first band and well outside the second, so a real disagreement is never silently reshaped either way. */
export const TRACE_AGREE_PCT = 10;
export const IDEAL_MAX_ADD_MM = 1;

/** Why the ideal-width ghost is drawn or withheld for one tooth. Pure, so the rule can be tested without a photo: the
 * threshold is the width's own measurement error (half a millimetre when the photo is calibrated, five per cent of the
 * tooth's width when it is not), and the planning limit withholds the ghost rather than drawing a gap nothing can close. */
export function idealGhostPlan(measuredPx: number, idealPx: number, mmPerPx: number, calibrated: boolean):
  { layer: "drawn" | "withheld" | "within_tolerance"; note?: string; deltaPx: number; perSideMm: number } {
  const deltaPx = idealPx - measuredPx; // + = the ideal is wider than this tooth
  const perSideMm = (Math.abs(deltaPx) / 2) * mmPerPx;
  const tolPx = calibrated ? Math.max(2, 0.5 / mmPerPx) : Math.max(2, 0.05 * idealPx);
  if (Math.abs(deltaPx) <= tolPx) return { layer: "within_tolerance", note: "within the measurement tolerance of the ideal width, so no ghost is drawn", deltaPx, perSideMm };
  if (perSideMm > IDEAL_MAX_ADD_MM) {
    // the same limit either way, but the sentence must say which way: adding width is a restorative question, removing it is
    // a different one, and a sentence about veneers over a tooth that needs reduction would be wrong
    const note = deltaPx > 0
      ? `needs restorative or ortho planning: closing the gap to the ideal width takes about ${perSideMm.toFixed(1)} mm a side, more than a composite or a veneer can credibly cover`
      : `needs planning: this tooth is about ${perSideMm.toFixed(1)} mm a side WIDER than the ideal, so closing the gap means reducing it, which is a different decision from adding material`;
    return { layer: "withheld", note, deltaPx, perSideMm };
  }
  return { layer: "drawn", deltaPx, perSideMm };
}
/** One tooth's crown bottom, read from its own traced contour, in plane columns.
 * THE DEFECT IT FIXES: the traced outline is a pixel contour, so the lowest point in a column can be a single ragged pixel
 * or a dip at the interproximal contact. Taking that point as the biting edge turned it into a notch in the drawn crown.
 * The sampler takes the lowest point per column, then measures the CURVATURE of the column series: a column that sits
 * further from the straight line between its two neighbours than the smoothness budget is a ragged pixel, not a biting
 * edge, and takes that line instead. A median would have flattened a genuine cusp as well, which is why the test is
 * curvature rather than rank. A column that still disagrees with its wider neighbourhood (median of five) by more than
 * the budget goes back to the incisal plane.
 * Where more than a quarter of the columns fall back, the trace is not a contour for this tooth at all and the whole edge is
 * the plane. Every fallback carries a note: the app says which edge it drew rather than smoothing a bad trace into a
 * plausible one.
 */
export interface IncisalSample {
  /** one value per column across the crown, left to right */
  curve: { a: number; b: number }[];
  /** how many columns took the plane because the trace stepped away from the contour there */
  planeCols: number;
  /** false when nothing usable was left and the caller must draw the plane */
  used: boolean;
  /** plain words for the panel and the export; present whenever the plane was used anywhere */
  note?: string;
}

export function sampleIncisalContour(
  near: { a: number; b: number }[],
  opts: { lo: number; hi: number; cols?: number; budgetPx: number; planeAt: (a: number) => number },
): IncisalSample {
  const cols = opts.cols ?? 13, lo = opts.lo, hi = opts.hi, span = hi - lo;
  if (!(span > 0)) return { curve: [], planeCols: cols, used: false, note: "the crown has no width to sample, so its biting edge is the plane" };
  const bins: number[][] = Array.from({ length: cols }, () => []);
  for (const q of near) {
    if (q.a < lo || q.a > hi) continue;
    const k = Math.min(cols - 1, Math.max(0, Math.floor(((q.a - lo) / span) * cols)));
    bins[k]!.push(q.b);
  }
  const raw: (number | null)[] = bins.map((v) => (v.length ? Math.max(...v) : null));
  const have = raw.filter((v): v is number => v !== null).length;
  if (have < 4) return { curve: [], planeCols: cols, used: false, note: `the traced edge reaches only ${have} of the ${cols} columns across the crown, too few to read a contour from, so its biting edge is the plane` };
  const v: number[] = raw.map((x) => x as number);
  for (let k = 0; k < cols; k++) {
    if (raw[k] !== null) continue;
    let l = k - 1; while (l >= 0 && raw[l] === null) l--;
    let r = k + 1; while (r < cols && raw[r] === null) r++;
    v[k] = l >= 0 && r < cols ? raw[l]! + (raw[r]! - raw[l]!) * ((k - l) / (r - l)) : l >= 0 ? raw[l]! : raw[r]!;
  }
  const med = (xs: number[]) => xs.slice().sort((p, q) => p - q)[Math.floor((xs.length - 1) / 2)]!;
  // curvature, not rank: a ragged column sits far from the line between its neighbours, a cusp does not
  const corr = v.map((b, k) => {
    const l = v[Math.max(0, k - 1)]!, r = v[Math.min(cols - 1, k + 1)]!, line = (l + r) / 2;
    return Math.abs(b - line) > opts.budgetPx ? line : b;
  });
  const ragged = corr.filter((b, k) => b !== v[k]).length;
  if (ragged > Math.floor(cols / 4)) return { curve: [], planeCols: cols, used: false, note: `the traced edge is ragged in ${ragged} of ${cols} columns, which is not a biting edge, so this crown bottom follows the incisal plane` };
  const m5 = corr.map((_, k) => med([0, 1, 2, 3, 4].map((d) => corr[Math.min(cols - 1, Math.max(0, k - 2 + d))]!)));
  const planeCol = corr.map((b, k) => Math.abs(b - m5[k]!) > opts.budgetPx);
  const nPlane = planeCol.filter(Boolean).length;
  if (nPlane > Math.floor(cols / 4)) return { curve: [], planeCols: cols, used: false, note: `the traced edge steps by more than ${Math.round(opts.budgetPx)} px across ${nPlane} of ${cols} columns, which is not a biting edge, so this crown bottom follows the incisal plane` };
  const curve = corr.map((b, k) => { const a = lo + ((k + 0.5) / cols) * span; return { a, b: planeCol[k] ? opts.planeAt(a) : b }; });
  if (nPlane === 0) return { curve, planeCols: 0, used: true };
  return { curve, planeCols: nPlane, used: true, note: `${nPlane} of ${cols} columns of the traced edge stepped away from the contour and follow the incisal plane instead` };
}

/** Selectable width-ratio sets (canine, lateral, central, each relative to the central). Default stays RED 75%. */
/**
 * The incisal curve through the tips of the teeth the app trusts. He specified the shape himself: "its not line 2d it's a
 * plane touching the tip incicsal of every tooth". This interpolates between the accepted tips sorted along the plane, so
 * every tip lies on the curve by construction - which is the property a least-squares fit does not have, and the reason the
 * canines sat 10.9 and 9.7 px off the line on a row with an uneven incisal plane. Outside the outermost tips the curve is
 * flat rather than extrapolated, because there is no evidence past the last tooth.
 *
 * Returns null when fewer than four tips survive: four is the same minimum the quadratic fit uses, and below it the
 * lip-based arc is the honest source.
 */
/**
 * Drop the tips that are not part of the row's plane, before the curve is drawn through them. A clipped mask, a shadow or a
 * tooth whose trace was refused can leave a lowest pixel far below its neighbours; if that tip is used, the plane dips at
 * that tooth and every crown around it is drawn to the dip. The test is the median and the median absolute deviation, with a
 * floor of 4 px so a row of six nearly level teeth does not reject one for a millimetre of noise, and the rejected teeth are
 * named rather than dropped silently. Under four survivors the tips are used as they are: a fit to a thinner set would be
 * worse than a plane with one bad tip in it.
 */
export function rejectOutlierTips<T extends { b: number }>(tips: T[], floorPx = 4): { kept: T[]; rejected: T[] } {
  if (tips.length < 4) return { kept: tips, rejected: [] };
  const bs = tips.map((p) => p.b).sort((x, y) => x - y);
  const med = bs[Math.floor(bs.length / 2)];
  const mad = bs.map((b) => Math.abs(b - med)).sort((x, y) => x - y)[Math.floor(bs.length / 2)] ?? 0;
  const limit = Math.max(floorPx, 3 * mad);
  const kept = tips.filter((p) => Math.abs(p.b - med) <= limit);
  const rejected = tips.filter((p) => Math.abs(p.b - med) > limit);
  return kept.length >= 4 ? { kept, rejected } : { kept: tips, rejected: [] };
}

export function incisalCurveThroughTips(tips: { a: number; b: number }[]): ((a: number) => number) | null {
  const t = tips.filter((p) => Number.isFinite(p.a) && Number.isFinite(p.b)).sort((p, q) => p.a - q.a);
  if (t.length < 4) return null;
  return (a: number) => {
    if (a <= t[0].a) return t[0].b;
    if (a >= t[t.length - 1].a) return t[t.length - 1].b;
    for (let i = 0; i < t.length - 1; i++) {
      if (a >= t[i].a && a <= t[i + 1].a) {
        const k = (a - t[i].a) / ((t[i + 1].a - t[i].a) || 1);
        return t[i].b + k * (t[i + 1].b - t[i].b);
      }
    }
    return t[t.length - 1].b;
  };
}

export type RatioSetId = "red75" | "red80" | "photo70";
export const RATIO_SETS: Record<RatioSetId, { label: string; r: [number, number, number]; basis: string }> = {
  red75: { label: "RED 75% (default)", r: [0.5625, 0.75, 1], basis: "Teaching norm: each tooth is 75% of the apparent width of the one nearer the midline. Not met by measured teeth in 384 subjects (Sci Rep 2019, https://www.nature.com/articles/s41598-018-36770-w)." },
  red80: { label: "RED 80%", r: [0.64, 0.8, 1], basis: "Teaching norm, wider side teeth. Compared with 70% and golden in a Thai photo study of 140 adults, where satisfaction did not differ (P=0.054; https://pmc.ncbi.nlm.nih.gov/articles/PMC6797460/)." },
  photo70: { label: "Photo-measured about 0.70 / 0.75", r: [0.525, 0.7, 1], basis: "Perceived frontal widths: lateral to central 0.67 in men and 0.70 in women, canine to lateral 0.74 and 0.71 (South Indian, n=240, https://pmc.ncbi.nlm.nih.gov/articles/PMC4589712/); lateral to central 0.72 and canine to lateral 0.80 (Thai, n=140, PMC6797460). Our own rounding: lateral 0.70, canine 0.75 of the lateral, so 0.525 of the central. Populations differ; Egyptian norms not found." },
};
const NAMES = ["Canine", "Lateral", "Central"];
/** The FDI and the identity position of each slot the drawing loop places, indexed by slot 0 = central, 1 = lateral, 2 = canine. Used only where a slot has no detection behind it, so no identity assignment exists to read. */
const SLOT_FDI: Record<"R" | "L", [number, number, number]> = { R: [11, 12, 13], L: [21, 22, 23] };
const SLOT_POSITION: Record<"R" | "L", ToothPosition[]> = { R: ["UR central", "UR lateral", "UR canine"], L: ["UL central", "UL lateral", "UL canine"] };

// THE VISIBLE TOOTH WINS BY DEFAULT. This used to default to the ideal ladder, so unless someone had switched the setting the
// outline was drawn from published proportions and could stand outside the tooth it sits on - the thing the dentist circles
// fastest. "own" uses each tooth's own detected width where it is plausible, and falls back to the ladder where the mask is
// clearly merged or broken; the per-tooth sentence and the export say which was used.
let curFit: "own" | "ideal" = (() => { try { return localStorage.getItem("designFit") === "ideal" ? "ideal" : "own"; } catch { return "own"; } })();
/** Design mode: "own" draws each tooth at its own detected width and position (shape still idealized); "ideal" uses the ratio ladder (papers) with a pull toward the real tooth. */
export function getDesignFit(): "own" | "ideal" { return curFit; }
export function setDesignFit(f: "own" | "ideal"): void { curFit = f; try { localStorage.setItem("designFit", f); } catch { /* private mode */ } }
/** Scale from a ruler tapped on the photo, in pixels of the photo the design is computed on. Null when none. Valid only at the ruler's own depth. */
let rulerPxPerMm: number | null = null;
export function getRulerScale(): number | null { return rulerPxPerMm; }
export function setRulerScale(v: number | null): void { rulerPxPerMm = v !== null && Number.isFinite(v) && v > 1 && v < 400 ? v : null; }
/** Mean brightness inside a tooth mask, 0-255: enamel reads bright, gum, lip and shadow read dark. */
export function maskLuma(t: { full?: ImageData }): number | null {
  if (!t.full) return null;
  const d = t.full.data; let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; }
  return n ? s / n : null;
}

let lastRefusal = "";
export function getDesignRefusal(): string { return lastRefusal; }

/**
 * Arch fit: one smooth gum curve and one smooth incisal curve, least squares against the measured tooth band.
 *
 * Why this block exists
 * ---------------------
 * The two curves the proposal draws used to come from a template plus a few anchors: a quadratic through the six traced
 * incisal edges with its curvature clamped to a template range, and a half-cosine scallop with a fixed papilla depth
 * through the gum zeniths. On a photo whose band really is six crowns on one arch that reads well. On a photo where the
 * band is short, tall, shifted, or spans both arches, a template still produces a tidy arch, because a template cannot
 * fail: the nearest template is drawn and the measurement error behind it never reaches the reader.
 *
 * So the two curves are fitted to the band itself. One arch model with ten free numbers: the midline m, the central
 * width s, a gum curve a0 + a1 t + a2 t^2 + a3 t^4 and an incisal curve b0 + b1 t + b2 t^2 + b3 t^4, with t = (a - m) / s
 * and a, b in the roll-corrected plane frame (a along the incisal plane, b downward). The tooth boundaries are not free:
 * contacts sit at m +/- k s with k = {1.000, 1.765, 2.659}, the cumulative widths of central, lateral and canine from
 * Preston's proportions (8.5 : 6.5 : 7.6 mm). So the model can only describe six crowns that share one midline, one
 * scale and two curves, which is what makes the six width/height ratios it reports worth gating on.
 *
 * The maths is a port of arch_measure/fit_arch.py (scipy least_squares, loss soft_l1, f_scale 15, residuals clipped at
 * +/-400 px). scipy is not available here and a general optimiser is not needed for ten parameters on a few hundred
 * columns: an analytic Jacobian and a damped Gauss-Newton step with the soft_l1 IRLS weight converge in 8 to 15
 * iterations, measured at 8 ms for a whole design on a 300-column band and 17 ms for the fit alone on a real
 * 640-column band. It is deterministic (fixed start, fixed iteration cap, no randomness), so one frame always draws the
 * same curves.
 *
 * Two decisions come out of it, and both are made on the numbers below rather than by feel:
 *   - the caller keeps the template curves when the fit is not credible (no band, too few columns, scale pinned, a band
 *     that does not cover the row, or a ratio outside the band);
 *   - the caller refuses, with the reason, when the fit is good enough to report six ratios that no human being can have.
 */

/** Cumulative tooth boundaries from the midline, in units of the central width (Preston: central 8.5, lateral 6.5, canine 7.6 mm). */
const PRESTON_K: readonly number[] = [1.0, 1.765, 2.659];
/** soft_l1 scale in px: residuals under this are near-quadratic, over it near-linear (fit_arch.py f_scale 15). */
const ARCH_F_SCALE = 15;
/** Residual clip in px. Without it every residual saturates on a large error, all gradients vanish, and the fit stops wherever it happens to be. */
const ARCH_RESID_CLIP = 400;
/**
 * Central width as a share of the band width. The optimiser may search span/9 to span/2.5; the gate accepts a narrower
 * window (span/9 to span/3.5, as arch_measure/final_fit.py did) and rejects a reading sitting ON the optimiser's lower
 * bound, because a value pinned at a bound is the bound and not a fit. arch_measure/NOTES.md records that failure four
 * times, each time as a term silently contributing nothing.
 */
const ARCH_S_LO = 1 / 9, ARCH_S_HI = 1 / 2.5, ARCH_GATE_S_LO = (1 / 9) * 1.02, ARCH_GATE_S_HI = 1 / 3.5;
/** Iteration cap: the deterministic backstop. Convergence takes 8 to 15 iterations on a 300-column band. */
const ARCH_MAX_ITERS = 30;
/** Columns the fit actually reads. A 600-column band subsampled by 2 still fits a smooth quartic to within a pixel, at half the cost. */
const ARCH_MAX_COLS = 240;
/**
 * A crown's width/height has to sit inside the repo's own physiological bound for it, not a number invented here:
 * physioBounds.ts central_wl_ratio is 50 to 110 %, which is the 0.50 to 1.05 first pass in arch_measure widened to the
 * bound this repo already asserts.
 */
export const ARCH_RATIO_MIN = PHYSIO_BOUNDS.central_wl_ratio.min / 100;
export const ARCH_RATIO_MAX = PHYSIO_BOUNDS.central_wl_ratio.max / 100;

export interface ArchBand {
  /** one entry per column of the measured band, in the plane frame: a along the incisal plane, b downward */
  cols: { a: number; top: number; bot: number }[];
  /** contact candidates: columns where the crown height dips between two teeth, in the same a */
  valleys: number[];
}

export interface ArchFitTooth { fdi: number; w: number; h: number; ratio: number }

export interface ArchFitResult {
  /** midline, in the plane frame's a */
  m: number;
  /** central width, in the band's own units (px) */
  s: number;
  /** b of the gingival margin at a */
  gum: (a: number) => number;
  /** b of the biting edge at a */
  inc: (a: number) => number;
  /** the six teeth the fit resolves, by FDI, with the width/height ratio it implies */
  teeth: ArchFitTooth[];
  /** sum of the soft_l1 losses at the solution (twice scipy's cost, which halves it) */
  cost: number;
  cols: number;
  span: number;
}

const archClip = (v: number, lim: number) => (v < -lim ? -lim : v > lim ? lim : v);
const softL1 = (r: number, f: number) => 2 * f * f * (Math.sqrt(1 + (r / f) * (r / f)) - 1);
const archMedian = (v: readonly number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((p, q) => p - q);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
const ARCH_ZERO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/** One curve of the fit at a, from the parameter vector [m, s, a0..a3, b0..b3]. */
const archCurveAt = (p: readonly number[], a: number, which: "gum" | "inc") => {
  const m = p[0]!, s = Math.max(p[1]!, 6), t = (a - m) / s, t2 = t * t, t4 = t2 * t2;
  const o = which === "gum" ? 2 : 6;
  return p[o]! + p[o + 1]! * t + p[o + 2]! * t2 + p[o + 3]! * t4;
};

/**
 * The six teeth the fitted arch resolves, exactly as fit_arch.py reads them: widths from the Preston boundaries at the
 * fitted scale, heights from the two curves at each tooth's centre, and the two anatomical floors applied afterwards
 * (canine crown at least 0.95 of the central, lateral at least 0.85) because without them a fitted canine comes out flat.
 */
function archTeeth(p: readonly number[]): ArchFitTooth[] {
  const s = Math.max(p[1]!, 6);
  const out: ArchFitTooth[] = [];
  for (const [sgn, base] of [[-1, 11], [1, 21]] as const) {
    const hs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t = (sgn * (PRESTON_K[i]! + (i === 0 ? 0 : PRESTON_K[i - 1]!))) / 2;
      hs.push(archCurveAt(p, p[0]! + t * s, "inc") - archCurveAt(p, p[0]! + t * s, "gum"));
    }
    if (hs[0]! > 5) { hs[2] = Math.max(hs[2]!, 0.95 * hs[0]!); hs[1] = Math.max(hs[1]!, 0.85 * hs[0]!); }
    for (let i = 0; i < 3; i++) {
      const h = hs[i]!, w = (PRESTON_K[i]! - (i === 0 ? 0 : PRESTON_K[i - 1]!)) * s;
      if (!(h >= 5)) continue;
      out.push({ fdi: base + i, w, h, ratio: w / h });
    }
  }
  return out.sort((a, b) => a.fdi - b.fdi);
}

/** Gaussian elimination with partial pivoting on the 10x10 normal equations; null when the system is singular. */
function solveNormal(A: readonly number[][], b: readonly number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    if (Math.abs(M[piv]![c]!) < 1e-12) return null;
    if (piv !== c) { const tmp = M[piv]!; M[piv] = M[c]!; M[c] = tmp; }
    const d = M[c]![c]!;
    for (let r = c + 1; r < n; r++) {
      const k = M[r]![c]! / d;
      if (!k) continue;
      for (let j = c; j <= n; j++) M[r]![j]! -= k * M[c]![j]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r]![n]!;
    for (let j = r + 1; j < n; j++) sum -= M[r]![j]! * x[j]!;
    x[r] = sum / M[r]![r]!;
  }
  return x.every((v) => Number.isFinite(v)) ? x : null;
}

/**
 * Least-squares arch fit to one measured band. Returns null when the band cannot carry a fit at all (fewer than 40
 * columns), never a best-effort answer: the caller falls back to the template curves in that case.
 */
export function fitArch(band: ArchBand): ArchFitResult | null {
  if (band.cols.length < 40) return null;
  // a band can be a thousand columns wide; the model has ten numbers, so reading every second or third column changes
  // nothing measurable and keeps the fit inside a frame's budget
  const strideCols = Math.max(1, Math.ceil(band.cols.length / ARCH_MAX_COLS));
  const cols = strideCols > 1 ? band.cols.filter((_, i) => i % strideCols === 0) : band.cols;
  if (cols.length < 40) return null;
  const amin = cols[0]!.a, amax = cols[cols.length - 1]!.a;
  const span = amax - amin + 1;
  if (!(span > 0) || !Number.isFinite(span)) return null;
  const bMin = Math.min(...cols.map((c) => c.top)), bMax = Math.max(...cols.map((c) => c.bot));
  if (!Number.isFinite(bMin) || !Number.isFinite(bMax)) return null;
  const medTop = archMedian(cols.map((c) => c.top)), medBot = archMedian(cols.map((c) => c.bot));
  const m0 = 0.5 * (amin + amax);
  const valleys = band.valleys.filter((v) => Number.isFinite(v) && v >= amin - 0.1 * span && v <= amax + 0.1 * span);
  const PARAMS = 10;
  const jac = new Float64Array((2 * cols.length + 8) * PARAMS);

  /** Residuals at p, with their analytic Jacobian written into the shared buffer. */
  const evaluate = (p: readonly number[]) => {
    const m = p[0]!, s = Math.max(p[1]!, 6);
    const g0 = p[2]!, g1 = p[3]!, g2 = p[4]!, g3 = p[5]!;
    const i0 = p[6]!, i1 = p[7]!, i2 = p[8]!, i3 = p[9]!;
    const r: number[] = [];
    const put = (res: number, d: readonly number[]) => {
      const o = r.length * PARAMS;
      for (let i = 0; i < PARAMS; i++) jac[o + i] = d[i]!;
      r.push(res);
    };
    for (let c = 0; c < cols.length; c++) {
      const col = cols[c]!;
      const t = (col.a - m) / s, t2 = t * t, t4 = t2 * t2;
      const dg = g1 + 2 * g2 * t + 4 * g3 * t2 * t; // d(gum)/dt, so d/dm = -dg/s and d/ds = -dg*t/s
      const di = i1 + 2 * i2 * t + 4 * i3 * t2 * t;
      const rg = g0 + g1 * t + g2 * t2 + g3 * t4 - col.top;
      const ri = i0 + i1 * t + i2 * t2 + i3 * t4 - col.bot;
      put(archClip(rg, ARCH_RESID_CLIP), Math.abs(rg) > ARCH_RESID_CLIP ? ARCH_ZERO : [-dg / s, (-dg * t) / s, 1, t, t2, t4, 0, 0, 0, 0]);
      put(archClip(ri, ARCH_RESID_CLIP), Math.abs(ri) > ARCH_RESID_CLIP ? ARCH_ZERO : [-di / s, (-di * t) / s, 0, 0, 0, 0, 1, t, t2, t4]);
    }
    // contacts should sit on observed valleys; a clip at 40 px leaves a constant residual with no gradient, as in the Python
    for (const sgn of [-1, 1]) for (const k of PRESTON_K) {
      const c0 = m + sgn * k * s;
      if (c0 < amin - 0.1 * span || c0 > amax + 0.1 * span) continue;
      if (!valleys.length) { put(30, ARCH_ZERO); continue; }
      let near = Infinity, at = c0;
      for (const v of valleys) { const d = Math.abs(v - c0); if (d < near) { near = d; at = v; } }
      if (near >= 40) { put(40 * 0.9, ARCH_ZERO); continue; }
      const slope = -Math.sign(at - c0) * 0.9; // d(residual)/d(contact position)
      put(near * 0.9, [slope, slope * sgn * k, 0, 0, 0, 0, 0, 0, 0, 0]);
    }
    // the two anatomical floors, as soft residuals: a fitted canine and lateral may not come out flat against the central
    for (const sgn of [-1, 1]) {
      const h: number[] = [], dh: number[][] = [];
      for (let i = 0; i < 3; i++) {
        const t = (sgn * (PRESTON_K[i]! + (i === 0 ? 0 : PRESTON_K[i - 1]!))) / 2, t2 = t * t, t4 = t2 * t2;
        h.push(i0 + i1 * t + i2 * t2 + i3 * t4 - (g0 + g1 * t + g2 * t2 + g3 * t4));
        dh.push([0, 0, -1, -t, -t2, -t4, 1, t, t2, t4]);
      }
      if (!(h[0]! > 5)) continue;
      const canine = 0.95 * h[0]! - h[2]!, lateral = 0.85 * h[0]! - h[1]!;
      put(Math.max(0, canine) * 3, canine > 0 ? dh[0]!.map((v, i) => 3 * (0.95 * v - dh[2]![i]!)) : ARCH_ZERO);
      put(Math.max(0, lateral) * 3, lateral > 0 ? dh[0]!.map((v, i) => 3 * (0.85 * v - dh[1]![i]!)) : ARCH_ZERO);
    }
    return { r, n: r.length };
  };
  const costOf = (r: readonly number[]) => r.reduce((s2, v) => s2 + softL1(v, ARCH_F_SCALE), 0);

  const solve = (p0: readonly number[], lo: readonly number[], hi: readonly number[]) => {
    let p = p0.map((v, i) => Math.min(hi[i]!, Math.max(lo[i]!, v)));
    let ev = evaluate(p);
    let cost = costOf(ev.r);
    if (!Number.isFinite(cost)) return null;
    let lambda = 1e-3;
    for (let iter = 0; iter < ARCH_MAX_ITERS; iter++) {
      const A: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0));
      const g = new Array<number>(10).fill(0);
      for (let k = 0; k < ev.n; k++) {
        const rk = ev.r[k]!, w = 1 / Math.sqrt(1 + (rk / ARCH_F_SCALE) ** 2);
        if (!w) continue;
        const o = k * PARAMS;
        for (let i = 0; i < 10; i++) {
          const ji = jac[o + i]!;
          if (!ji) continue;
          g[i]! += w * ji * rk;
          for (let j = i; j < 10; j++) A[i]![j]! += w * ji * jac[o + j]!;
        }
      }
      for (let i = 0; i < 10; i++) for (let j = 0; j < i; j++) A[i]![j] = A[j]![i]!;
      for (let i = 0; i < 10; i++) A[i]![i] = A[i]![i]! * (1 + lambda) + 1e-12;
      const step = solveNormal(A, g.map((v) => -v));
      if (!step) break;
      const before = cost;
      // scale the step to the box first: a step the bounds clamp away is rejected for the wrong reason and costs a
      // residual evaluation every time, which is what made a pinned fit slow as well as wrong
      let feasible = 1;
      for (let i = 0; i < 10; i++) {
        const d = step[i]!;
        if (d > 0 && p[i]! + d > hi[i]!) feasible = Math.min(feasible, (hi[i]! - p[i]!) / d);
        if (d < 0 && p[i]! + d < lo[i]!) feasible = Math.min(feasible, (lo[i]! - p[i]!) / d);
      }
      let scale = Math.max(1e-6, feasible), accepted = false;
      for (let tries = 0; tries < 4; tries++) {
        const q = p.map((v, i) => Math.min(hi[i]!, Math.max(lo[i]!, v + scale * step[i]!)));
        const cand = evaluate(q);
        const c2 = costOf(cand.r);
        if (Number.isFinite(c2) && c2 < cost) { p = q; ev = cand; cost = c2; accepted = true; break; }
        scale *= 0.5;
      }
      if (accepted) lambda = Math.max(1e-7, lambda / 3);
      else {
        lambda *= 10;
        if (lambda > 1e7) break;
        // the shared Jacobian buffer still holds the rejected trial, and the next normal equations must not mix the two
        ev = evaluate(p);
        continue;
      }
      // converged when the step stops moving or the cost stops falling
      if (Math.max(...step.map((v) => Math.abs(v))) * scale < 1e-4) break;
      if (before - cost < 1e-6 * before) break;
    }
    return { p, cost };
  };

  const lo0 = [amin - 0.25 * span, span * ARCH_S_LO, bMin - 60, -400, -900, -6000, bMin - 60, -400, -900, -6000];
  const hi0 = [amax + 0.25 * span, span * ARCH_S_HI, bMax + 60, 400, 900, 6000, bMax + 60, 400, 900, 6000];
  const starts: { p0: number[]; lo: number[]; hi: number[] }[] = [
    { p0: [m0, span / (2 * PRESTON_K[2]!), medTop, 0, 0, 0, medBot, 0, 0, 0], lo: lo0, hi: hi0 },
  ];
  // the median gap between contact valleys is a tooth width, and 1.13 of it is a central: the mean of central, lateral
  // and canine is 7.53 mm against a central's 8.5 mm. A second start, bounded to 0.72 to 1.35 of that reading.
  const gaps: number[] = [];
  for (let i = 1; i < valleys.length; i++) { const d = valleys[i]! - valleys[i - 1]!; if (d > 0.03 * span && d < 0.35 * span) gaps.push(d); }
  if (gaps.length >= 3) {
    const s0 = 1.13 * archMedian(gaps), lo = [...lo0], hi = [...hi0];
    lo[1] = Math.max(span * ARCH_S_LO, 0.72 * s0);
    hi[1] = Math.min(span * ARCH_S_HI, 1.35 * s0);
    if (hi[1]! > lo[1]!) starts.push({ p0: [m0, Math.min(Math.max(s0, lo[1]!), hi[1]!), medTop, 0, 0, 0, medBot, 0, 0, 0], lo, hi });
  }

  let best: { p: number[]; cost: number; teeth: ArchFitTooth[] } | null = null, bestScore = -Infinity;
  for (const start of starts) {
    const sol = solve(start.p0, start.lo, start.hi);
    if (!sol || !sol.p.every((v) => Number.isFinite(v))) continue;
    const teeth = archTeeth(sol.p);
    if (teeth.length < 6) continue; // a fit that lost a tooth is not a reading of six teeth; the gate needs all six
    const plausible = teeth.filter((t) => t.ratio >= 0.55 && t.ratio <= 1.0).length;
    const score = plausible - (0.0004 * sol.cost) / 6;
    if (score > bestScore) { bestScore = score; best = { p: sol.p, cost: sol.cost, teeth }; }
    // a start that already lands six ratios inside the band needs no second opinion; this is what keeps the fit at a
    // few milliseconds per frame instead of running every start on every frame
    if (archRatioGate(teeth).ok) break;
  }
  if (!best) return null;
  const picked = best;
  return {
    m: picked.p[0]!,
    s: Math.max(picked.p[1]!, 6),
    gum: (a: number) => archCurveAt(picked.p, a, "gum"),
    inc: (a: number) => archCurveAt(picked.p, a, "inc"),
    teeth: picked.teeth,
    cost: picked.cost,
    cols: cols.length,
    span,
  };
}

/**
 * The refusal: six fitted width/height ratios, all of which have to sit inside the physiological band. Shaped like
 * plausibility() in plausibility.ts, which returns ok:false with the value, the bound and the cause rather than a
 * corrected number.
 */
export function archRatioGate(teeth: readonly ArchFitTooth[]): { ok: boolean; reason?: string } {
  if (teeth.length < 6) return { ok: false, reason: "the arch fit resolved fewer than six teeth, so their six width/height ratios cannot be checked" };
  const bad = teeth.filter((t) => !(t.ratio >= ARCH_RATIO_MIN && t.ratio <= ARCH_RATIO_MAX));
  if (!bad.length) return { ok: true };
  const vals = teeth.map((t) => t.ratio);
  const spread = Math.max(...vals) / Math.max(1e-6, Math.min(...vals));
  const oneFactor = bad.length === teeth.length && spread < 1.4;
  const list = bad.map((t) => `${t.fdi} at ${t.ratio.toFixed(2)}`).join(", ");
  const cause = oneFactor
    ? "All six came out at the same fraction, which is what a crop that spans both arches, or a lip covering the neck of every tooth, looks like - not six crowns on one arch."
    : "The readings are scattered rather than all wrong by the same factor, so this is not one arch measured at the wrong scale.";
  return {
    ok: false,
    reason:
      `The crown outlines measured in this photo are outside the physiological range for a crown's width against height ` +
      `(${ARCH_RATIO_MIN.toFixed(2)} to ${ARCH_RATIO_MAX.toFixed(2)}): ${list}. ` +
      `${cause} No design is drawn: the nearest template would be a guess presented as a proposal.`,
  };
}

/** Linear interpolation across the columns where the mask gave nothing, so the median filter has no holes to smear over. */
function fillGaps(v: Float64Array): Float64Array {
  const n = v.length, out = Float64Array.from(v);
  let first = -1;
  for (let i = 0; i < n; i++) if (Number.isFinite(v[i]!)) { first = i; break; }
  if (first < 0) return out;
  for (let i = 0; i < first; i++) out[i] = v[first]!;
  for (let i = first + 1; i < n; i++) {
    if (Number.isFinite(v[i]!)) continue;
    let j = i;
    while (j < n && !Number.isFinite(v[j]!)) j++;
    const from = out[i - 1]!, to = j < n ? v[j]! : from, steps = j - i + 1;
    for (let k = i; k < j; k++) out[k] = from + ((to - from) * (k - i + 1)) / steps;
    i = j;
  }
  return out;
}

/** Median filter at the width reg8.py settled on (10 % of the span, odd): the raw edge traces each crown's own shoulder and is jagged at every interproximal. */
function medianFilter(v: Float64Array, w: number): Float64Array {
  const n = v.length, out = new Float64Array(n), half = w >> 1, buf: number[] = [];
  for (let i = 0; i < n; i++) {
    buf.length = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) buf.push(v[k]!);
    buf.sort((p, q) => p - q);
    out[i] = buf[buf.length >> 1]!;
  }
  return out;
}

/** 5-point moving mean, edges held, as in reg8.py. */
function smooth5(v: Float64Array): Float64Array {
  const n = v.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = i - 2; k <= i + 2; k++) { if (k < 0 || k >= n) continue; s += v[k]!; c++; }
    out[i] = s / c;
  }
  return out;
}

/** Contact candidates: columns where the crown height dips and stays under 92 % of the local peak (reg8.py valleys_of). */
function bandValleys(bot: Float64Array, top: Float64Array, aLo: number): number[] {
  const n = bot.length;
  if (n < 40) return [];
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = bot[i]! - top[i]!;
  const w = Math.max(7, Math.round(0.06 * n) | 1), wMax = Math.max(7, Math.round(0.35 * n) | 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let mn = Infinity, mx = -Infinity;
    for (let k = Math.max(0, i - (w >> 1)); k <= Math.min(n - 1, i + (w >> 1)); k++) mn = Math.min(mn, h[k]!);
    for (let k = Math.max(0, i - (wMax >> 1)); k <= Math.min(n - 1, i + (wMax >> 1)); k++) mx = Math.max(mx, h[k]!);
    if (h[i] !== mn || !(h[i]! < 0.92 * mx)) continue;
    const c = aLo + i;
    if (out.every((o) => Math.abs(c - o) > 0.05 * n)) out.push(c);
  }
  return out;
}

/** Moving average around a closed outline: removes the pixel staircase a mask trace leaves behind without moving an edge. */
function smoothClosed(pts: P2[], k: number): P2[] {
  const n = pts.length;
  if (n < 8 || k < 1) return pts;
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    let sx = 0, sy = 0, c = 0;
    for (let d = -k; d <= k; d++) { const q = pts[(i + d + n) % n]; sx += q.x; sy += q.y; c++; }
    out.push({ x: sx / c, y: sy / c });
  }
  return out;
}
/** Douglas-Peucker on a closed outline: keeps the corners the edge actually has and drops the pixel steps between them. */
function simplifyClosed(pts: P2[], tol: number): P2[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = 1; keep[pts.length - 1] = 1;
  const dist = (p: P2, a: P2, b: P2) => {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    if (L < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L; t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let d = 0, k = -1;
    for (let m = i + 1; m < j; m++) { const dd = dist(pts[m], pts[i], pts[j]); if (dd > d) { d = dd; k = m; } }
    if (k > 0 && d > tol) { keep[k] = 1; stack.push([i, k], [k, j]); }
  }
  const out: P2[] = [];
  for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}
/**
 * The outline to draw for a tooth whose edge was traced. A trace is only drawn when it is the same tooth as the box it
 * came from: a mask that leaked into a neighbour or up onto the gum produces a plausible-looking outline that is not
 * this crown, and drawing it would put a wrong shape on the photo in place of a right-but-idealised one. Every refusal
 * names the measurement that refused it, so the report can say why a tooth is still drawn as a shape.
 */
/**
 * The cervical (gum) edge of a drawn crown. The SAM mask top sits above the anatomical gum line: his own hand-drawn cervical
 * lines on ex18-21, ex26 and ex27 put the mask top 5% (central), 9.5% (lateral) and 14% (canine) of the crown height above it
 * (CERVICAL_BIAS_POS in proposedOutline.ts). The drawn outline used to keep the mask top, which put every margin in the gum:
 * measured on image-6a3328bb, all six crowns started 16 to 37 px above the first gum-to-tooth step, 9 to 20% of crown height.
 *
 * Three sources, in this order, and the sentence says which one was used:
 *  - measured: the gum margin measured on the photo for this tooth (gingival.ts cervicalLine), when it is inside this crown and
 *    does not contradict the traced points by more than 12% of the crown;
 *  - estimated: the row's other teeth have a margin but this one's columns did not agree, so the per-position bias is applied;
 *  - unmeasured: no margin anywhere on the row. Nothing is moved. A refusal has to cost nothing, so the failure mode of this
 *    feature is "no change", never "wrong change" (image-3ec59bb9: the mask top was already the margin, and the bias shortened
 *    three crowns into the tooth).
 * Whatever the source, a correction that would take the crown outside the width/height range the arch fit already enforces
 * (PHYSIO_BOUNDS.central_wl_ratio) is refused and the traced top is kept. slot: 0 canine, 1 lateral, 2 central.
 */
export type CervicalSource = "measured" | "estimated" | "unmeasured";
export function placeCervicalEdge(draw: P2[], gingival: readonly P2[] | null, slot: number, measuredY?: number | null, rowMarginY?: number | null, crownWidthPx?: number): { draw: P2[]; from: CervicalSource; shiftPx: number } {
  const slotBias = [CERVICAL_BIAS_POS[2], CERVICAL_BIAS_POS[1], CERVICAL_BIAS_POS[0]];
  const bias = slotBias[Math.max(0, Math.min(2, slot))] ?? 0.095;
  if (draw.length < 8) return { draw, from: "unmeasured", shiftPx: 0 };
  const yInc = Math.max(...draw.map((p) => p.y));
  const yTop = Math.min(...draw.map((p) => p.y));
  const crownH = yInc - yTop;
  if (!(crownH > 8)) return { draw, from: "unmeasured", shiftPx: 0 };
  // the crown width the guard measures against is the design's own width for this tooth, not the contour's bounding box: a mask
  // merged with a neighbour makes the box far wider than the crown, and the guard would then refuse every correction
  const w = crownWidthPx && crownWidthPx > 0 ? crownWidthPx : Math.max(...draw.map((p) => p.x)) - Math.min(...draw.map((p) => p.x));
  // a margin only counts when it sits inside this crown: at the mask top already, or deeper than 45% of the crown, is not a margin
  const okMargin = (m: number | null | undefined): m is number => m != null && Number.isFinite(m) && m - yTop >= 0.02 * crownH && m - yTop <= 0.45 * crownH;
  const tracedY = gingival && gingival.length >= 3 ? (() => { const ys = gingival.map((p) => p.y).sort((a, b) => a - b); return ys[Math.floor(ys.length / 2)]; })() : null;
  // the traced "gingival" points are the contour points with gum above them, which on a mask that runs into the gum is the mask
  // top itself, so they corroborate and never set the margin on their own
  let yMargin: number | null = null;
  let from: CervicalSource = "unmeasured";
  if (okMargin(measuredY) && (!okMargin(tracedY) || Math.abs(measuredY - tracedY) <= 0.12 * crownH)) { yMargin = measuredY; from = "measured"; }
  // the traced cervical points are a photo measurement too: on image-6a3328bb they sat 17 px below the mask top, which is where the
  // gum step is. They are only used when the colour detector had nothing for this tooth, and never as a substitute for it.
  else if (okMargin(tracedY)) { yMargin = tracedY; from = "measured"; }
  // the bias only where the row's own measured margins show this mask running high: if this tooth's top is already at or below the
  // line the row's margins form, the mask is not high and there is nothing to correct (image-3ec59bb9, where the bias shortened
  // three crowns into the tooth by 13 px)
  else if (rowMarginY != null && Number.isFinite(rowMarginY) && yTop < rowMarginY - 0.03 * crownH) { yMargin = yTop + bias * crownH; from = "estimated"; }
  if (yMargin === null) return { draw, from, shiftPx: 0 };
  const k = (yInc - yMargin) / crownH;
  if (Math.abs(1 - k) < 0.005) return { draw, from, shiftPx: 0 };
  if (k < 0.6 || k > 1.25) return { draw, from: "unmeasured", shiftPx: 0 };
  // never shorten or lengthen a crown out of the width/height range the arch fit trusts (PHYSIO_BOUNDS.central_wl_ratio). A crown
  // that is already outside it may only be moved toward the range, never further out.
  const inside = (r: number) => r >= ARCH_RATIO_MIN && r <= ARCH_RATIO_MAX;
  const dist = (r: number) => (r < ARCH_RATIO_MIN ? ARCH_RATIO_MIN - r : r > ARCH_RATIO_MAX ? r - ARCH_RATIO_MAX : 0);
  const ratio0 = w > 0 ? w / crownH : 0, ratio1 = w > 0 ? w / (crownH * k) : 0;
  if (w > 0 && inside(ratio0) && !inside(ratio1)) return { draw, from: "unmeasured", shiftPx: 0 };
  if (w > 0 && !inside(ratio0) && dist(ratio1) > dist(ratio0)) return { draw, from: "unmeasured", shiftPx: 0 };
  return { draw: draw.map((p) => ({ x: p.x, y: yInc - (yInc - p.y) * k })), from, shiftPx: Math.round(crownH * (1 - k) * 10) / 10 };
}

/**
 * One plain sentence for the dentist, per tooth: what the outline is, and where its gum edge came from. The sentence is the
 * point of the change - an outline the dentist cannot account for is not trustworthy even when it is right.
 */
export function outlineSentence(t: Pick<DesignTooth, "draw" | "marginFrom" | "marginShiftPx" | "heightNote" | "tipRejected" | "lowConfidence" | "incisalTrace">): string {
  const base = t.draw ? "outline from this tooth in the photo" : "outline from the proportions, not this tooth";
  const tipNote = t.tipRejected ? `; ${t.tipRejected}` : "";
  // a tooth resting on a clipped mask says so, every time it is described, rather than being presented as a clean proposal
  const lowNote = t.lowConfidence ? `; low confidence, ${t.lowConfidence}` : "";
  // where the traced edge was too rough to draw, the tooth says the biting edge came from the plane instead
  const incNote = t.incisalTrace?.note ? `; biting edge, ${t.incisalTrace.note}` : "";
  if (t.marginFrom === "measured") return `${base}; gum margin measured on the photo${tipNote}${lowNote}${incNote}`;
  if (t.marginFrom === "estimated") {
    const px = t.marginShiftPx ?? 0;
    if (Math.abs(px) >= 1) return `${base}; gum margin estimated, edge moved ${Math.round(Math.abs(px))} px ${px > 0 ? "down" : "up"}${tipNote}${lowNote}${incNote}`;
    return `${base}; gum margin estimated${tipNote}${lowNote}${incNote}`;
  }
  return `${base}; gum margin not measurable on this photo, ${t.heightNote ?? "crown height taken from the visible tooth"}${tipNote}${lowNote}${incNote}`;
}

function edgeOutline(outline: P2[], detectedW: number, detectedH: number, detCx: number, detCy: number): { draw?: P2[]; why?: string } {
  const n = outline.length;
  if (n < 12) return { why: `the traced edge has ${n} points` };
  const xs = outline.map((q) => q.x), ys = outline.map((q) => q.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (!(w >= 8 && h >= 8)) return { why: `the traced edge is ${w.toFixed(0)} by ${h.toFixed(0)} px` };
  const wr = w / Math.max(1, detectedW), hr = h / Math.max(1, detectedH);
  if (wr < 0.6 || wr > 1.45) return { why: `the traced edge is ${(wr * 100).toFixed(0)}% of the detected width` };
  if (hr < 0.5 || hr > 1.9) return { why: `the traced edge is ${(hr * 100).toFixed(0)}% of the detected height` };
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const off = Math.hypot(cx - detCx, cy - detCy) / Math.max(1, detectedW);
  if (off > 0.35) return { why: `the traced edge sits ${(off * 100).toFixed(0)}% of a tooth width off the detected tooth` };
  const smooth = smoothClosed(outline, Math.max(1, Math.round(n * 0.012)));
  let tol = Math.max(0.6, 0.02 * w), simp = simplifyClosed(smooth, tol);
  for (let i = 0; i < 4 && simp.length > 34; i++) { tol *= 1.6; simp = simplifyClosed(smooth, tol); }
  if (simp.length < 8) return { why: "the traced edge has too few corners to draw" };
  return { draw: simp };
}
/** The design the case export writes: exactly the one the Design view drew, built from the parameters that view recorded.
 *  A stale export is worse than no export: the file would carry a proposal the dentist never saw. */
export function designForExport(
  inp: ScreenInput,
  photo: HTMLCanvasElement | null,
  params: { calMm?: number | null; ratioSet?: string | null; fit?: "own" | "ideal" | null },
): AutoDesign | null {
  try {
    return autoDesign(
      inp,
      photo,
      params.calMm ?? undefined,
      (params.ratioSet as RatioSetId | null) ?? undefined,
      (params.fit ?? undefined) as "own" | "ideal" | undefined,
    );
  } catch {
    return null;
  }
}

export function autoDesign(inp: ScreenInput, photo?: HTMLCanvasElement | null, calMm?: number, ratioSet: RatioSetId = "red75", fit: "own" | "ideal" = curFit): AutoDesign | null {
  const GOLD = RATIO_SETS[ratioSet].r;
  const traceImage: TraceImage | null = photo ? { width: photo.width, height: photo.height, data: photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height).data } : null;
  const traceLips: TracePt[] = inp.face?.lipRing?.length ? inp.face.lipRing : [{x:0,y:0},{x:photo?.width ?? 1,y:0},{x:photo?.width ?? 1,y:photo?.height ?? 1},{x:0,y:photo?.height ?? 1}];
  const rawUp = inp.teeth.filter((t) => t.incisalDown).sort((a,b)=>a.cx-b.cx);
  const identity = identifyAnterior(rawUp);
  if (identity.status !== "established") { lastRefusal = `Tooth identity failed: ${identity.reason}. Per-tooth FDI rows are withheld.`; return null; }
  const anterior = identity.selected.map(q=>q.tooth);
  inp = {...inp,teeth:inp.teeth.filter(t=>!t.incisalDown||anterior.includes(t))};
  const up = inp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  lastRefusal = "";
  const { lines: lines0 } = autoLines(inp);
  const lines = rulerPxPerMm ? { ...lines0, pxPerMm: rulerPxPerMm } : calMm && lines0.cw && calMm > 3 && calMm < 15 ? { ...lines0, pxPerMm: lines0.cw / calMm } : lines0;
  const x0 = inp.region.x0, y0 = inp.region.y0;
  const cxAll = up.reduce((s, t) => s + t.cx, 0) / up.length;
  const bottoms = up.map((t) => y0 + t.by + t.bh);
  const meanBot = bottoms.reduce((a, b) => a + b, 0) / bottoms.length;
  let midX: number, midBasis: string;
  const fm = lines.mid;
  if (fm) {
    const t = (meanBot - fm[0].y) / ((fm[1].y - fm[0].y) || 1);
    midX = fm[0].x + t * (fm[1].x - fm[0].x); midBasis = "facial midline (face mesh)";
  } else if (lines.dmid) { midX = lines.dmid[0].x; midBasis = "detected dental midline (no face in frame)"; }
  else { midX = x0 + cxAll; midBasis = "centre of the detected teeth (no face, row not symmetric)"; }
  const sel = up;
  // A SAM mask can clip one tooth short: on image-6a3328bb the two centrals are 164 and 169 px wide but 106 and 198 px tall, so one
  // mask lost half its crown. Drawn from that mask the crown would be two thirds the height of its mirror neighbour, on the tooth
  // that matters most. A mask whose height is far below its mirror partner's is treated as clipped and never sets a crown top.
  // Cervical margin per detected tooth, from the photo's own gum colour (gingival.ts cervicalLine). Precomputed so a margin that
  // disagrees with the teeth beside it can be refused before anything is drawn: the columns inside a tooth have to agree with
  // each other (that is cervicalLine's own refusal) AND the tooth has to agree with the line the row's margins form.
  const cervical = new Map<object, number | null>();
  let cervicalRowMedian: number | null = null;
  const accepted: number[] = [];
  if (photo) {
    const raw = up.map((t) => ({ t, m: cervicalLine(photo, x0 + t.bx, t.bw, y0 + t.by, t.bh) }));
    const found = raw.filter((q) => q.m !== null);
    const row = gumLineCheck(found.map((q) => ({ cx: x0 + q.t.cx, yTop: q.m as number, bh: q.t.bh })));
    for (const q of raw) {
      if (q.m === null) { cervical.set(q.t, null); continue; }
      if (row && !row.ok) {
        // the row's margins do not form a line: keep only the teeth whose margin sits near the row's own fitted line
        const near = found.map((z) => z.m as number).sort((a, b) => a - b);
        const med = near[Math.floor(near.length / 2)];
        if (Math.abs((q.m as number) - med) > 0.25 * q.t.bh) { cervical.set(q.t, null); continue; }
      }
      cervical.set(q.t, q.m as number);
      accepted.push(q.m as number);
    }
    if (accepted.length) { accepted.sort((a, b) => a - b); cervicalRowMedian = accepted[Math.floor(accepted.length / 2)]; }
  }
  const clippedTooths = new Set<object>();
  for (const a of up) {
    const mirror = 2 * midX - (x0 + a.cx);
    let bestT: (typeof up)[number] | null = null, bestD = Infinity;
    for (const b of up) { if (b === a) continue; const d = Math.abs(x0 + b.cx - mirror); if (d < bestD) { bestD = d; bestT = b; } }
    if (bestT && bestD <= 0.4 * a.bw && Math.abs(bestT.bw - a.bw) <= 0.2 * a.bw && a.bh < 0.75 * bestT.bh) clippedTooths.add(a);
  }
  // The drawing loop places one canine, one lateral and one central on each side of the midline, so the six
  // identified teeth have to sit three and three about it. When they do not - a facial midline that lands inside
  // the row away from the central contact - the ladder would draw a tooth where nothing was found and label a real
  // central as the other side's central: a labelled crown on the wrong tooth. Refuse instead of drawing that. This
  // is also the shape that used to throw "TypeError: reading 'fdi' of undefined" in the loop below.
  const nRight = sel.filter((t) => x0 + t.cx < midX).length;
  if (nRight !== 3 || sel.length - nRight !== 3) {
    lastRefusal = `The six teeth found do not sit three on each side of the detected midline (${nRight} on the patient's right, ${sel.length - nRight} on the left), so a design would draw a crown outline on the wrong tooth. No design is drawn.`;
    return null;
  }
  const span = sel[sel.length - 1].bx + sel[sel.length - 1].bw - sel[0].bx;
  const S = sel.length >= 6 ? span : (span * 6) / sel.length;
  const spanBasis = sel.length >= 6 ? "width of the 6 detected front teeth" : `estimated from ${sel.length} detected teeth, scaled to 6`;
  const u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]));
  // ANCHOR, AND WHY IT IS ABOUT TO CHANGE - read this before tuning it.
  // The whole ladder is scaled by ONE width: the mean of the two detected centrals when they are plausible against the
  // smile-width estimate, else a width taken from the smile width. Every crown height derives from it (Hc = cW / 0.78),
  // so an error here is an error in every crown in the row. Measured tonight across five case exports, that single-width
  // anchor sat 0 to 44% away from the row's median measured width, and it moves whenever the row changes - dropping or
  // refusing one tooth can change which tooth supplies the scale and re-scale the entire arch. That is what made two
  // teeth 21 and 33 px too tall on image-0645286b.
  // The replacement, agreed and not yet built: estimate the ladder SCALE from every accepted tooth at once - the ladder
  // shares are fixed (1, 0.75, 0.5625, 0.5625, 0.75, 1 of the central), so fit width_i = scale * share_i robustly in the
  // log domain, reject an accepted tooth that disagrees with the fit by more than a set fraction, report the residual,
  // and refuse the row when the accepted widths do not fit a ladder at all. That is one parameter from five or six
  // measurements instead of one parameter from one tooth.
  // Until that exists: do not tune the numbers below to make one photo look right. They are a placeholder for the fit.
  // The ladder is one scale times fixed shares, so estimate the scale from EVERY accepted tooth instead of reading it off
  // the central: the model is width_i = scale * share_i, fitted in the log domain (so a large tooth does not dominate and
  // the fit is a mean of ratios), with an accepted tooth dropped when it disagrees with the fit by more than a quarter of
  // its width. Measured before this change, a single-width anchor sat 0 to 44% away from the row's median and moved
  // whenever one tooth was dropped or refused; a fit over five or six teeth moves a few per cent for the same change.
  const cenDet = identity.centralPair!;
  const cMeas = (cenDet[0].bw + cenDet[1].bw) / 2;
  const shareOf = (fdi: number) => (fdi % 10 === 1 ? GOLD[2] : fdi % 10 === 2 ? GOLD[1] : fdi % 10 === 3 ? GOLD[0] : 0);
  const fitPts = identity.selected
    .map((q) => ({ fdi: q.fdi ?? 0, share: shareOf(q.fdi ?? 0), w: q.tooth.bw }))
    .filter((m) => m.share > 0 && m.w > 0);
  const logScaleOf = (pts: { share: number; w: number }[]) => pts.reduce((a, m) => a + Math.log(m.w / m.share), 0) / Math.max(1, pts.length);
  let fitKept = fitPts, ladderScale = logScaleOf(fitPts), fitResidual = 0;
  if (fitPts.length >= 4) {
    // one rejection pass: a mask that merged two teeth, or a tooth the identity step placed wrongly, must not drag the scale
    const dev = fitPts.map((m) => Math.abs(Math.log(m.w / m.share) - ladderScale));
    fitKept = fitPts.filter((_, i) => dev[i] <= Math.log(1.25));
    if (fitKept.length >= 4) ladderScale = logScaleOf(fitKept);
    else fitKept = fitPts;
    fitResidual = Math.max(...fitKept.map((m) => Math.abs(Math.log(m.w / m.share) - ladderScale)));
  }
  const fittedCentral = Math.exp(ladderScale);
  // the smile width stays as a sanity bound, not as the anchor: a fitted scale far outside it means the row was not read
  const cAnch = fittedCentral >= 0.75 * u && fittedCentral <= 1.35 * u ? fittedCentral : u;
  const W = [GOLD[0] * cAnch, GOLD[1] * cAnch, GOLD[2] * cAnch]; // canine, lateral, central
  const cW = W[2];
  const widthBasis = cAnch === u
    ? "central width from the smile width"
    : `central width fitted to ${fitKept.length} accepted teeth (residual ${(fitResidual * 100).toFixed(0)}%)`;
  let ang = 0, planeBasis = "level (no face, no slope)";
  if (lines.ipl) { ang = Math.atan2(lines.ipl[1].y - lines.ipl[0].y, lines.ipl[1].x - lines.ipl[0].x); planeBasis = "parallel to the eye line"; }
  else if (lines.inc) { ang = Math.atan2(lines.inc[1].y - lines.inc[0].y, lines.inc[1].x - lines.inc[0].x); planeBasis = "detected incisal slope"; }
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const cB = sel.slice(Math.max(0, Math.floor(sel.length / 2) - 1), Math.ceil(sel.length / 2) + 1);
  const edgeY = (cB.length ? cB : sel).reduce((s, t) => s + y0 + t.by + t.bh, 0) / (cB.length ? cB.length : sel.length);
  const origin: P2 = { x: midX, y: edgeY };
  const to = (a: number, b: number): P2 => ({ x: midX + a * cs - b * sn, y: edgeY + a * sn + b * cs });
  const sc = scaleOf(lines.cw ? lines : { ...lines, cw: cW });
  const mmPerPx = 1 / sc.ppm;
  const calibMm = sc.tag === "calibrated"; // presented mm only with caliper calibration (Supplement M11); otherwise present px
  const Hc = cW / 0.78;
  // incisal curve: follows the lower lip curve (consonant arc) when the face mesh gave it, else a fixed gentle curve
  const xk = W[2] + W[1] + W[0] / 2;
  let sag = 0.06 * Hc, arcBasis = "fixed gentle curve (no lip points)";
  const lip = inp.face?.lowerLip;
  if (lip && lip.length >= 5) {
    const loc = lip.map((p) => ({ a: (p.x - midX) * cs + (p.y - edgeY) * sn, b: -(p.x - midX) * sn + (p.y - edgeY) * cs })).sort((p, q) => p.a - q.a);
    const at = (a: number) => { for (let i = 0; i < loc.length - 1; i++) if (a >= loc[i].a && a <= loc[i + 1].a) { const k = (a - loc[i].a) / ((loc[i + 1].a - loc[i].a) || 1); return loc[i].b + k * (loc[i + 1].b - loc[i].b); } return NaN; };
    const mid = at(0), side = (at(-xk) + at(xk)) / 2;
    if (Number.isFinite(mid) && Number.isFinite(side)) { sag = Math.max(0.03 * Hc, Math.min(0.1 * Hc, mid - side)); arcBasis = "follows the lower lip curve (clamped to 3 to 10% of a central height)"; }
  }
  // THE TRACE PASS RUNS HERE, BEFORE THE CURVE, because the curve has to be drawn through the tips of the teeth the app
  // trusts and the tips only exist once each tooth's edge has been traced. The result is cached per detected tooth and the
  // per-tooth loop below reuses it, so nothing is traced twice.
  const traceCache = new Map<unknown, import("./toothtrace/toothTrace").Trace>();
  if (photo && traceImage) {
    for (const q of identity.selected) {
      const det = q.tooth as unknown as { bx: number; by: number; cx: number };
      const bbox = tightMask(q.tooth as never, inp.teeth as never);
      if (!bbox) continue;
      const mask = bboxMaskToPhotoMask(bbox, det.bx, det.by, x0, y0, photo.width, photo.height);
      traceCache.set(q.tooth, traceTooth(traceImage, { fdi: q.fdi ?? 0, mask }, traceLips, ang));
    }
  }
  // The biting tip of each accepted tooth, in the plane frame: the point of its traced outline furthest down. Its height
  // (b) is used, but its position along the plane is the TOOTH'S CENTRE, not the tip's own x: the crown bottom is evaluated
  // at the tooth's centre, so a tip that sits off-centre would otherwise put the curve at a different height than the tip it
  // came from, and the crown would be drawn to that neighbouring height instead of to its own biting edge.
  const tipPts = identity.selected
    .map((q) => ({ fdi: q.fdi ?? 0, tooth: q.tooth as unknown as { cx: number; by: number; bh: number }, trace: traceCache.get(q.tooth) }))
    .filter((r) => r.trace && r.trace.ok && r.trace.outline.length > 6)
    .map(({ fdi, tooth, trace }) => {
      let b = -Infinity;
      for (const p of trace!.outline) {
        const pb = -(p.x - midX) * sn + (p.y - edgeY) * cs;
        if (pb > b) b = pb;
      }
      const a = (x0 + tooth.cx - midX) * cs + (y0 + tooth.by + tooth.bh - edgeY) * sn;
      return { a, b, fdi };
    });
  const tipFit = rejectOutlierTips(tipPts);
  const tipRejects = tipFit.rejected.map((p) => ({ fdi: p.fdi, reason: `biting tip ${Math.round(Math.abs(p.b - tipFit.kept.reduce((a, q) => a + q.b, 0) / Math.max(1, tipFit.kept.length)))} px off the plane through the other teeth, so it was left out of the incisal plane` }));
  const tipsCurve = incisalCurveThroughTips(tipFit.kept);

  // One smooth incisal curve b(a) = c0 + c1 a + c2 a^2 (a along the incisal plane, b down). Least-squares through the traced incisal edges of the detected teeth (needs 4+),
  // curvature clamped to 1 to 12% of a central height at the canine distance, so it stays a consonant-style arc, not a zigzag. Fewer teeth: the lip-based sag arc.
  const c2Lo = -0.12 * Hc / (xk * xk), c2Hi = -0.01 * Hc / (xk * xk);
  const pts = sel.map((t) => { const dx = x0 + t.cx - midX, dy = y0 + t.by + t.bh - edgeY; return { a: dx * cs + dy * sn, b: -dx * sn + dy * cs }; });
  let cf = { c0: 0, c1: 0, c2: -sag / (xk * xk) }, incBasis = "lip-based arc (fewer than 4 teeth traced)";
  if (pts.length >= 4) {
    // normal equations for [1 a a^2]
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (const p of pts) { const r = [1, p.a, p.a * p.a]; for (let i = 0; i < 3; i++) { v[i] += r[i] * p.b; for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; } }
    const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det3(M);
    if (Math.abs(D) > 1e-9) {
      const sol = [0, 1, 2].map((c) => det3(M.map((row, i) => row.map((x, j) => (j === c ? v[i] : x)))) / D);
      cf = { c0: sol[0], c1: sol[1], c2: Math.max(c2Lo, Math.min(c2Hi, sol[2])) };
      incBasis = "smooth curve fitted through the traced incisal edges";
    }
  }
  if (tipsCurve) incBasis = `curve through the incisal tips of ${tipPts.length} accepted teeth`;
  // ---- the measured tooth band, and the arch fit of the two curves to it ----
  // The band is the per-column top and bottom of the detected masks, in the plane frame: the same signal the Python
  // pipeline read from its colour mask (arch_measure/reg8.py), taken here from the masks the finder already produced.
  const archBand: ArchBand | null = (() => {
    type Mask = { data: Uint8ClampedArray; width: number; height: number };
    const bins = new Map<number, { top: number; bot: number }>();
    for (const t of sel) {
      const masks = t as unknown as { own?: Mask; full?: Mask };
      const mk = masks.own ?? masks.full;
      if (!mk || !mk.data || !mk.width || !mk.height) continue;
      for (let y = 0; y < mk.height; y++) {
        for (let x = 0; x < mk.width; x++) {
          if (mk.data[(y * mk.width + x) * 4 + 3]! <= 40) continue;
          const px = x0 + t.bx + x, py = y0 + t.by + y;
          const a = Math.round((px - midX) * cs + (py - edgeY) * sn);
          const b = -(px - midX) * sn + (py - edgeY) * cs;
          const cell = bins.get(a);
          if (!cell) bins.set(a, { top: b, bot: b });
          else { if (b < cell.top) cell.top = b; if (b > cell.bot) cell.bot = b; }
        }
      }
    }
    if (bins.size < 40) return null;
    const keys = Array.from(bins.keys()).sort((p, q) => p - q);
    const aLo = keys[0]!, aHi = keys[keys.length - 1]!, width = aHi - aLo + 1;
    let widestGap = 0;
    for (let i = 1; i < keys.length; i++) widestGap = Math.max(widestGap, keys[i]! - keys[i - 1]!);
    if (widestGap > 0.3 * width) return null; // the band left the teeth and came back: not one arch
    const rawTop = new Float64Array(width).fill(NaN), rawBot = new Float64Array(width).fill(NaN);
    for (const a of keys) { const c = bins.get(a)!; rawTop[a - aLo] = c.top; rawBot[a - aLo] = c.bot; }
    const mw = Math.max(9, Math.round(0.10 * width) | 1);
    const top = smooth5(medianFilter(fillGaps(rawTop), mw)), bot = smooth5(medianFilter(fillGaps(rawBot), mw));
    const cols: ArchBand["cols"] = [];
    for (let i = 0; i < width; i++) {
      const t2 = top[i]!, b2 = bot[i]!;
      if (Number.isFinite(t2) && Number.isFinite(b2) && b2 > t2 + 3) cols.push({ a: aLo + i, top: t2, bot: b2 });
    }
    if (cols.length < 40) return null;
    // Contact candidates: where the crown height dips (reg8.py valleys_of), and where the finder's own neighbouring boxes
    // meet. The second source is free information the Python did not have, and it matters: the scale s is pinned by the
    // contacts, and on a smoothed band the height dips can flatten out, which leaves s pinned by nothing and every crown
    // 1.5 times too tall. A missing pin is exactly the failure arch_measure/NOTES.md records four times.
    const fromHeight = bandValleys(bot, top, aLo);
    const byBox: number[] = [];
    const ordered = [...sel].sort((p, q) => p.cx - q.cx);
    for (let i = 1; i < ordered.length; i++) {
      const left = ordered[i - 1]!, right = ordered[i]!;
      const px = (x0 + left.bx + left.bw + (x0 + right.bx)) / 2;
      const py = (y0 + left.by + left.bh + (y0 + right.by + right.bh)) / 2;
      byBox.push((px - midX) * cs + (py - edgeY) * sn);
    }
    const valleys = [...byBox, ...fromHeight]
      .sort((p, q) => p - q)
      .filter((v, i, arr) => i === 0 || v - arr[i - 1]! > 0.02 * width);
    return { cols, valleys };
  })();
  const archFitRes = archBand ? fitArch(archBand) : null;
  const archRatios = archFitRes ? archRatioGate(archFitRes.teeth) : null;
  const archScaleOk = !!archFitRes && archFitRes.s >= archFitRes.span * ARCH_GATE_S_LO && archFitRes.s <= archFitRes.span * ARCH_GATE_S_HI;
  // the fit is only used where it has data: band within reach of both canines, not a short middle stretch of the row
  const archCoversRow = !!archBand && archBand.cols[0]!.a <= -0.85 * xk && archBand.cols[archBand.cols.length - 1]!.a >= 0.85 * xk;
  // The fit is a measurement of the six crowns only when its scale is inside the gate's window and its band covers the
  // row. Short of that it is a fit to part of a row, and the design keeps the template curves and draws as it always did:
  // refusing there would withhold a design over a band that was never asked to describe six crowns.
  const archMeasured = !!(archFitRes && archScaleOk && archCoversRow);
  const useArchFit = archMeasured && !!archRatios?.ok;
  const archRefusal = archMeasured && archRatios && !archRatios.ok ? archRatios.reason ?? "" : "";
  const edgeAtQuad = (a: number) => cf.c0 + cf.c1 * a + cf.c2 * a * a;
  // the fitted incisal curve replaces the template one where it is credible; everything that reads the incisal curve
  // (the tooth outlines, the drawn arc, the premolar predictions) follows from this one substitution
  // tips first: an interpolating curve through the teeth the app accepted is a measurement of where the biting edges are,
  // where the quadratic averages them and the arch fit smooths a band. The other two stay as fallbacks for a photo with
  // fewer than four accepted tips.
  const edgeAt = tipsCurve ?? (useArchFit && archFitRes ? (a: number) => archFitRes.inc(a) : edgeAtQuad);
  if (useArchFit) {
    // only when the tips curve is not the one in use: the basis string has to name the curve that actually drew the line,
    // and this used to overwrite it unconditionally, so the export said "arch fit" while the tips curve drew the line.
    if (!tipsCurve) incBasis = "smooth incisal curve least-squares fitted to the measured tooth band (arch fit)";
    arcBasis = tipsCurve ? "the incisal plane through the traced tips (not the lip arc)" : "the arch fit's own incisal curve (not the lip arc)";
  }
  // The drawn incisal line is sampled over the span it was fitted on. Sampling it across the wider row span put the flat
  // extension of the plane past the outermost tips on screen, and on a tilted row that reads as a straight line running off
  // the biting edges and down across the lower teeth - the shape in the 9:42 screenshot. Inside the tips' own span the curve
  // passes through every tip, so nothing is lost.
  const tipSpan = tipsCurve && tipFit.kept.length >= 2
    ? { lo: Math.min(...tipFit.kept.map((p) => p.a)), hi: Math.max(...tipFit.kept.map((p) => p.a)) }
    : null;
  const edgeCurve: P2[] = [];
  for (let j = 0; j <= 40; j++) {
    const a = tipSpan ? tipSpan.lo + ((tipSpan.hi - tipSpan.lo) * j) / 40 : -(xk + W[0] / 2) * 1.0 + (j / 40) * 2 * (xk + W[0] / 2);
    edgeCurve.push(to(a, edgeAt(a)));
  }
  // lip-parallel ideal (Sarver 2001): the lower-lip curve (quadratic fit in plane coordinates, within the six-tooth span) moved so it passes the fitted incisal edge at the midline
  let idealCurve: P2[] | null = null;
  if (lip && lip.length >= 5) {
    const lp = lip.map((p) => ({ a: (p.x - midX) * cs + (p.y - edgeY) * sn, b: -(p.x - midX) * sn + (p.y - edgeY) * cs })).filter((p) => Math.abs(p.a) <= xk + W[0] / 2);
    if (lp.length >= 5) {
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
      for (const p of lp) { const r = [1, p.a, p.a * p.a]; for (let i = 0; i < 3; i++) { v[i] += r[i] * p.b; for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; } }
      const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const D = det3(M);
      if (Math.abs(D) > 1e-9) {
        const q = [0, 1, 2].map((c) => det3(M.map((row, i) => row.map((x, j) => (j === c ? v[i] : x)))) / D);
        const off = edgeAt(0) - q[0];
        idealCurve = [];
        for (let j = 0; j <= 40; j++) { const a = -(xk + W[0] / 2) + (j / 40) * 2 * (xk + W[0] / 2); idealCurve.push(to(a, q[0] + q[1] * a + q[2] * a * a + off)); }
      }
    }
  }
  const zenLat = Math.min(1 / mmPerPx, 0.12 * Hc); // 1 mm more incisal, capped
  const teeth: DesignTooth[] = [];
  const corrections: string[] = [];
  const lenCorr: string[] = []; // crown-length lines are kept only when the real gum margin was found on at least 4 teeth
  const traced: AutoDesign["traced"] = [];
  const tolMm = Math.max(0.5, (sc.errPct / 100) * 8.5 * 0.5); // do not list a change smaller than half the scale error of a central width
  let fitted = 0, nGumFound = 0, nLenSkipped = 0, nEdgeDrawn = 0, nHeightRefused = 0, nTraceDisagreed = 0;
  const heightLevelled: { fdi: number; note: string }[] = [];
  // THE CENTRAL PAIR IS LEVELLED, THE LATERALS AND CANINES ARE NOT. Two centrals are near-always level, so when one mask is
  // clipped (its height under 75% of its mirror partner's, see clippedTooths) the pair takes the shorter of the two visible
  // tops: a better estimate than either the ideal proportion or an uncapped short side. It is still an estimate, so both
  // teeth carry the sentence and the clipped one is named in the export. It is deliberately not extended to laterals or
  // canines, where a height difference between the two sides is normal and levelling would invent one.
  const centralPairCap = (() => {
    if (!photo) return null;
    const tops: { side: "R" | "L"; b: number; clipped: boolean }[] = [];
    for (const side of ["R", "L"] as const) {
      const mine = sel.filter((t) => (side === "R" ? x0 + t.cx < midX : x0 + t.cx >= midX)).sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX));
      const det = mine[0];
      if (!det) return null;
      tops.push({ side, b: -(x0 + det.cx - midX) * sn + (y0 + det.by - edgeY) * cs, clipped: clippedTooths.has(det) });
    }
    if (!tops.some((t) => t.clipped)) return null;
    const clipped = tops.find((t) => t.clipped)!;
    return { b: Math.max(tops[0].b, tops[1].b), clippedSide: clipped.side }; // larger b = lower in the image = the shorter crown
  })();
  for (const side of ["R", "L"] as const) {
    const sgn = side === "R" ? -1 : 1; // patient's right is image left
    let off = 0, lastOut = 0;
    const mine = sel.filter((t) => (side === "R" ? x0 + t.cx < midX : x0 + t.cx >= midX)).sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX));
    for (let i = 2; i >= 0; i--) {
      const slot = 2 - i; // 0 central, 1 lateral, 2 canine
      const det = mine[slot];
      // Own fit: this tooth's own detected width replaces the ladder width when it is plausible (within 40% of the ladder width, else a merged or failed mask and the ladder width is used), and the tooth sits where its own mask is.
      const ownW = fit === "own" && det && Math.abs(det.bw - W[i]) / W[i] <= 0.55 ? det.bw : null;
      const w = ownW ?? W[i];
      let a0 = off, a1 = off + w;
      if (ownW && det) { const dxo = x0 + det.cx - midX, dyo = y0 + det.by + det.bh - edgeY; const cReal = Math.abs(dxo * cs + dyo * sn); a0 = Math.max(off, cReal - w / 2); a1 = a0 + w; }
      off = a1;
      let m = ((a0 + a1) / 2) * sgn;
      // Adaptive placement: the ideal width ladder sets the width, but the tooth is centred where the real tooth is (pulled 60% of the way, at most a quarter width), so the outline sits on the patient's own arch, tilt and asymmetry instead of a fixed template. Neighbours may not overlap.
      if (det && !ownW) {
        const dxr = x0 + det.cx - midX, dyr = y0 + det.by + det.bh - edgeY, mReal = dxr * cs + dyr * sn;
        const shift = Math.max(-0.25 * w, Math.min(0.25 * w, 0.6 * (mReal - m)));
        m += shift;
      }
      {
        const out = Math.abs(m) + w / 2;
        const minM = lastOut + w / 2 + 2; // M2: no overlap by default - a 2 px contact gap between neighbours
        if (Math.abs(m) < minM) m = sgn * minM;
        lastOut = Math.abs(m) + w / 2;
      }
      const edgeB = edgeAt(m);
      let topB = i === 1 ? -Hc + zenLat : -Hc; let fitGum = false; let realGum: { p: P2; b: number } | null = null; let heightNote: string | undefined; let pairNote: string | null = null; let traceVsProportion: DesignTooth["traceVsProportion"] = undefined;
      if (det && photo) {
        const gy0 = gingivalTop(photo, x0 + det.bx, det.bw, y0 + det.by, det.bh);
        if (gy0 !== null && gy0 >= y0 + det.by - 0.02 * det.bh && gy0 <= y0 + det.by + 0.4 * det.bh) {
          const dx = x0 + det.cx - midX, bb0 = -dx * sn + (gy0 - edgeY) * cs; // real gum level in plane coordinates
          const hh = edgeB - bb0;
          if (hh >= 0.6 * Hc && hh <= 1.15 * Hc) { fitGum = true; realGum = { p: { x: x0 + det.cx, y: gy0 }, b: bb0 }; }
        }
      }
      // The visible tooth wins over the ideal, always. The crown top starts at the ideal height (width / 0.78) or at a gum
      // line read from the photo, and is then capped at the top of the tooth the app can actually see. This used to run
      // only when NO gum line was found, so a gum reading that landed inside the gum left the crown at the ideal height:
      // measured on image-0645286b the two central proposals came out 53 and 44 px taller than the tooth, their tops 53
      // and 45 px up in the gum, while the other four teeth sat within a few pixels. Where the gum is unknown the app
      // must use the tooth it can see, not substitute a rule for it.
      // The cap applies while the resulting crown is a plausible height. A mask top that would leave a crown shorter than
      // 60% of the ideal is a leaked or broken mask, and then the height is refused rather than invented: the tooth keeps
      // its outline at the ideal top and its height is reported as not measurable.
      if (det && photo) {
        // the top of the tooth as the PHOTO shows it: the highest point of the traced edge when the trace was accepted, and
        // the mask box top only when it was not. The box top sits above the tooth itself wherever the mask runs up into the
        // gum, and capping to the box then still left the crown above the tooth: measured on image-0645286b, fdi 21's crown
        // top was 14 px above the traced top with the cap in place, because the cap was measuring against the box.
        const tr = traceCache.get(det);
        const traceTop = tr && tr.ok && tr.outline.length > 6
          ? Math.min(...tr.outline.map((p) => -(p.x - midX) * sn + (p.y - edgeY) * cs))
          : null;
        const dxv = x0 + det.cx - midX;
        const vTop = traceTop ?? (-dxv * sn + (y0 + det.by - edgeY) * cs);
        // THE TRACED TOP IS ADOPTED ONLY WHEN IT AGREES WITH THE PROPORTION. Two measurements disagree: his own exports put
        // the traced crown 3.6 to 7.1 per cent above the proportional one, while the img2 sample puts it 16 to 29 per cent
        // below, so a blanket "top at the traced top" would shorten crowns on the strength of a trace that is visibly low.
        // Inside TRACE_AGREE_PCT the traced top is the height; outside it the proportion stands and the tooth is FLAGGED,
        // in the review and in the export, rather than quietly reshaped in either direction.
        if (!clippedTooths.has(det) && traceTop !== null) {
          const propH = edgeB - topB, traceH = edgeB - traceTop;
          const deltaPct = propH > 0.5 ? ((traceH - propH) / propH) * 100 : 0;
          traceVsProportion = {
            prop_h_px: Math.round(propH * 10) / 10,
            trace_h_px: Math.round(traceH * 10) / 10,
            delta_pct: Math.round(deltaPct * 10) / 10,
            state: Math.abs(deltaPct) <= TRACE_AGREE_PCT ? "agreed" : "disagree_kept_proportion",
          };
          if (traceVsProportion.state === "agreed") {
            topB = traceTop;
            const shortCrown = traceTop > edgeB - 0.6 * Hc;
            heightNote = shortCrown
              ? "crown height taken from the visible tooth, which reads shorter than a full crown, so treat it as a lower bound"
              : "crown height taken from the visible tooth";
            if (shortCrown) nHeightRefused++;
          } else {
            const way = deltaPct > 0 ? "below" : "above";
            heightNote = `crown height kept at the proportion: the traced top sits ${Math.abs(traceVsProportion.delta_pct)} per cent ${way} it, too far to adopt either way`;
            nTraceDisagreed++;
          }
        } else if (!clippedTooths.has(det) && vTop > topB) {
          // The visible tooth wins, always - including when the cap would leave a crown shorter than 60% of the ideal. That
          // case used to fall back to the ideal height, which is the invented height this whole change exists to stop: on
          // image-0645286b it left the canine and the lateral 22 and 35 px too tall while their own sentences said the
          // height was not a measurement. A short crown from a short mask is at least what the photo shows; a standard
          // proportion is not.
          topB = vTop;
          heightNote = vTop <= edgeB - 0.6 * Hc
            ? "crown height taken from the visible tooth"
            : "crown height taken from the visible tooth, which reads shorter than a full crown, so treat it as a lower bound";
          if (vTop > edgeB - 0.6 * Hc) nHeightRefused++;
        } else if (!fitGum) {
          // no cap was needed or possible: the crown top stayed at the standard proportion, so say that rather than leaving
          // the tooth with no statement at all about where its height came from
          heightNote = "crown shown at the standard proportion, its height is not a measurement";
        }
      }
      // the central pair, levelled (see centralPairCap). Applied before the outline is built, so the gum line, the
      // corrections and the drawn crown all read the levelled height rather than the ideal one.
      if (i === 2 && centralPairCap && centralPairCap.b > topB) {
        topB = centralPairCap.b;
        const other = centralPairCap.clippedSide === "R" ? "right" : "left";
        pairNote = `crown height levelled to the central beside it: the mask on the ${other} central reads clipped (under three quarters of the height of its partner), so the height of this pair is an estimate, not a measurement`;
        heightNote = pairNote;
      }
      if (!heightNote) heightNote = det
        ? "crown shown at the standard proportion, its height is not a measurement"
        : "crown drawn from the proportions because no tooth of its own was detected here";
      if (fitGum) nGumFound++;
      const zen = ((i === 0 ? 0 : i === 1 ? 0.4 : 1.1) / mmPerPx) * sgn; /* i: 0 canine, 1 lateral, 2 central. Was reversed (central 0, canine 1.1), which hooked the canine apex to its outer corner. */ // Chu 2009: mean distal offset 1.1 mm central, 0.4 mm lateral, 0 canine
      let zenithPt = to(m + zen, topB);
      const poly = toothShape(NAMES[i] === "Canine" ? "canine" : i === 1 ? "lateral" : "central", m, w, edgeB, topB, Math.abs(zen), sgn, to, edgeAt);
      // Axis tilt: the crown tip leans toward the midline, more from central to canine. The proposal used to take its
      // lean from the principal axis of the detected mask (half strength, capped at 7 deg), which let mask noise on a
      // small or soft tooth draw 7-25 deg leans into the design: on one clean photo the six proposed outlines came out
      // -8.1, -11.0, -6.9, +11.7, +7.7, +3.3 deg, neighbours leaning opposite ways. The proposal now follows the
      // anatomical tilt for the tooth type and nothing else; the measured tilt of the traced tooth is reported
      // separately (axisDeg) and never bends the drawing.
      const tiltMag = i === 0 ? 6 : i === 1 ? 3.5 : 1.5; // canine, lateral, central: our own teaching-norm choice, not measured
      const leanDeg = -sgn * tiltMag; // sgn +1 = image right, whose midline lies toward -a
      if (leanDeg) {
        const c0 = to(m, edgeB), r = leanDeg * Math.PI / 180, cr = Math.cos(r), sr = Math.sin(r);
        const rot = (p: P2): P2 => ({ x: c0.x + (p.x - c0.x) * cr - (p.y - c0.y) * sr, y: c0.y + (p.x - c0.x) * sr + (p.y - c0.y) * cr });
        for (let k = 0; k < poly.length; k++) poly[k] = rot(poly[k]);
        zenithPt = rot(zenithPt);
      }
      // THE IDEAL WIDTH IS A SECOND, OPTIONAL LAYER, never the main outline. The primary outline keeps the measured width,
      // because an outline that floats off the tooth stops being trusted. The gap to the published width is real clinical
      // information, so it is drawn as a thin ghost above a threshold and stated as a number; where closing it would take
      // more than IDEAL_MAX_ADD_MM a side the ghost is withheld and the tooth is flagged for planning instead.
      let idealPoly: P2[] | undefined;
      let idealNotDrawn: string | undefined;
      const idealDeltaPx = W[i] - w; // + = the ideal is wider than this tooth
      const ghost = idealGhostPlan(w, W[i], mmPerPx, sc.tag === "calibrated");
      if (ghost.layer !== "drawn") idealNotDrawn = ghost.note;
      else {
        const ip = toothShape(NAMES[i] === "Canine" ? "canine" : i === 1 ? "lateral" : "central", m, W[i], edgeB, topB, Math.abs(zen), sgn, to, edgeAt);
        if (leanDeg) {
          const c0 = to(m, edgeB), r = leanDeg * Math.PI / 180, cr = Math.cos(r), sr = Math.sin(r);
          for (let k = 0; k < ip.length; k++) { const q = ip[k]; ip[k] = { x: c0.x + (q.x - c0.x) * cr - (q.y - c0.y) * sr, y: c0.y + (q.x - c0.x) * sr + (q.y - c0.y) * cr }; }
        }
        idealPoly = ip;
      }
      // det is undefined when this slot has no detection behind it. That is the only case where the identity has no
      // assignment for the tooth, so the lookup is never dereferenced: the slot's own FDI and position stand in for
      // it, which is the tooth the ladder draws there. (Dereferencing it was the live TypeError on image-f0805b96.)
      const item = det ? identity.selected.find((q) => q.tooth === det) : undefined;
      const fdi = item?.fdi ?? SLOT_FDI[side][slot];
      const position = item?.position ?? SLOT_POSITION[side][slot];
      if (pairNote) heightLevelled.push({ fdi, note: pairNote });
      const h = edgeB - topB, hIdeal = edgeB - (i === 1 ? -Hc + zenLat : -Hc);
      let realPoly: P2[] | null = null;
      let approximate: { outline: P2[]; reason: string } | undefined;
      let toothTrace: import("./toothtrace/toothTrace").Trace | undefined;
      if (det && traceImage) {
        const bbox = tightMask(det as never, inp.teeth as never);
        if (bbox) {
          const mask = bboxMaskToPhotoMask(bbox, det.bx, det.by, x0, y0, photo!.width, photo!.height);
          toothTrace = traceCache.get(det) ?? traceTooth(traceImage, { fdi, mask }, traceLips, ang);
          if (toothTrace.ok) realPoly = toothTrace.outline;
          else if (fitGum && realGum) {
            const maskContourPts = maskContour((bbox as unknown as { data: Uint8ClampedArray | number[]; width: number; height: number }), x0 + det.bx, y0 + det.by);
            approximate = boundedApproximateOutline(maskContourPts,
              (p) => ({ a: (p.x - midX) * cs + (p.y - edgeY) * sn, b: -(p.x - midX) * sn + (p.y - edgeY) * cs }),
              (a, b) => to(a, b), realGum.b, edgeAt, toothTrace.reasons) ?? undefined;
            if (approximate) { toothTrace.state = "approximate"; toothTrace.reason = approximate.reason; }
          }
        }
      }
      // M10: long axis vs the facial-midline direction, in the roll-corrected plane frame.
      // THE CROWN'S BOTTOM FOLLOWS THE TOOTH'S OWN INCISAL CONTOUR where the trace was accepted, anchored to the tips plane
      // at the tip. The plane says where the biting edge sits; the trace says what shape it has across the width, which is
      // measured rather than invented. Where the trace is not a contour the plane draws it, and the tooth says so.
      let incisalTrace: DesignTooth["incisalTrace"];
      if (toothTrace && toothTrace.ok && toothTrace.outline.length > 6) {
        const planeOf = (p: P2) => ({ a: (p.x - midX) * cs + (p.y - edgeY) * sn, b: -(p.x - midX) * sn + (p.y - edgeY) * cs });
        const near = toothTrace.outline.map(planeOf).filter((q) => Math.abs(q.a - m) <= (w / 2) * 1.02);
        const band = 0.03 * Math.max(4, edgeB - topB);
        const sample = sampleIncisalContour(near, { lo: m - w / 2, hi: m + w / 2, budgetPx: Math.max(2, band), planeAt: edgeAt });
        if (sample.used && sample.curve.length >= 4) {
          const cv = sample.curve;
          const at = (a: number) => {
            if (a <= cv[0]!.a) return cv[0]!.b;
            if (a >= cv[cv.length - 1]!.a) return cv[cv.length - 1]!.b;
            for (let k = 1; k < cv.length; k++) if (cv[k]!.a >= a) { const p0 = cv[k - 1]!, p1 = cv[k]!; return p0.b + (p1.b - p0.b) * ((a - p0.a) / Math.max(1e-6, p1.a - p0.a)); }
            return cv[cv.length - 1]!.b;
          };
          // the tip stays on the plane: the whole traced contour is shifted by however far it sits from the plane at the
          // crown's own centre, so the measured shape rides on the measured plane instead of replacing it
          const anchor = edgeAt(m) - at(m);
          // The band used to be a hard cut: a point just inside it jumped onto the contour while a point just outside stayed
          // on the plane, which left a hook at the wall-to-edge join. The weight now eases to zero at the band's edge, so the
          // join is continuous. Width and tip contact are untouched: only b moves, and the centre column is anchored to the
          // plane by construction.
          for (const p of poly) {
            const q = planeOf(p), d = Math.abs(q.b - edgeAt(q.a));
            if (d >= band) continue;
            const wgt = d <= band * 0.5 ? 1 : 1 - (d - band * 0.5) / (band * 0.5);
            const img = to(q.a, q.b + (at(q.a) + anchor - q.b) * wgt);
            p.x = img.x; p.y = img.y;
          }
          incisalTrace = { state: "traced", note: sample.note };
        } else if (sample.note) {
          incisalTrace = { state: "plane-fallback", note: sample.note };
        }
      }
      // Reported as the measured tilt of the traced tooth. It is only stated when the mask can carry it: a tooth a
      // few pixels across has no usable long axis. On a guided capture with 20-30 px teeth the principal axis of the
      // contour reported -25.7, -39.0, -2.0 and +17.5 deg on teeth that look upright, so a size floor and a second,
      // independent estimate are required, and a disagreement is reported as unclear instead of as a number.
      let axisDeg: number | null = null, axisSpreadDeg: number | undefined, axisHow: string | undefined;
      if (realPoly && realPoly.length > 12) {
        const n = realPoly.length, mx = realPoly.reduce((u, q) => u + q.x, 0) / n, my = realPoly.reduce((u, q) => u + q.y, 0) / n;
        const ys = realPoly.map((q) => q.y), xs = realPoly.map((q) => q.x);
        const bwR = Math.max(...xs) - Math.min(...xs), bhR = Math.max(...ys) - Math.min(...ys);
        // A 10 px tooth carries no long axis worth stating. Above that, three independent readings are taken and only
        // an agreed number is reported: the shape moments of the mask, the vector from the centroid to the incisal
        // edge, and a least-squares fit of the two side borders (sub-pixel, because each border line is fitted through
        // every row of the outline rather than read off two points). Disagreement is reported as unclear, with the
        // spread kept so the report can say how far apart the readings were.
        if (Math.min(bwR, bhR) >= 10) {
          const planeDeg = (ux: number, uy: number) => {
            const aa = ux * cs + uy * sn, ab = -ux * sn + uy * cs; // canvas -> plane frame, same as below
            return Math.atan2(aa, -ab) * 180 / Math.PI;
          };
          const est: { v: number; how: string }[] = [];
          let sxx = 0, syy = 0, sxy = 0; for (const q of realPoly) { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); }
          const common = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy), l1 = (sxx + syy) / 2 + common, l2 = (sxx + syy) / 2 - common;
          if (l2 > 0 && l1 / l2 > 1.15) {
            const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
            let ax = Math.cos(th), ay = Math.sin(th); if (ay > 0) { ax = -ax; ay = -ay; } // point up
            est.push({ v: planeDeg(ax, ay), how: "moments" });
          }
          const yMax = Math.max(...ys);
          const inc = realPoly.filter((q) => q.y >= yMax - 3);
          const vx = inc.reduce((u, q) => u + q.x, 0) / inc.length - mx, vy = inc.reduce((u, q) => u + q.y, 0) / inc.length - my;
          const vlen = Math.hypot(vx, vy);
          // the incisal edge lies below the centroid in image coordinates, so the vector is flipped to point up before
          // it is compared with the other two readings (without this, this estimate is 180 deg from the others)
          if (vlen > 0.4 * bhR) est.push({ v: planeDeg(-vx / vlen, -vy / vlen), how: "incisal" });
          // side borders: one x per row (leftmost and rightmost outline point), each fitted as x = a*y + b
          const yMin = Math.min(...ys), nRows = Math.max(1, Math.round(bhR) + 1);
          const rowL = new Float64Array(nRows).fill(NaN), rowR = new Float64Array(nRows).fill(NaN);
          for (const q of realPoly) {
            const k = Math.min(nRows - 1, Math.max(0, Math.round(q.y - yMin)));
            if (!(rowL[k] <= q.x)) rowL[k] = q.x;
            if (!(rowR[k] >= q.x)) rowR[k] = q.x;
          }
          const slope = (row: Float64Array) => {
            let N = 0, sy = 0, sx = 0, syy = 0, sxy2 = 0;
            for (let k = 0; k < nRows; k++) {
              if (Number.isNaN(row[k])) continue;
              const x = row[k], y = k; N++; sy += y; sx += x; syy += y * y; sxy2 += x * y;
            }
            const den = N * syy - sy * sy;
            return N >= 8 && Math.abs(den) > 1e-6 ? (N * sxy2 - sx * sy) / den : null;
          };
          const al = slope(rowL), ar = slope(rowR);
          if (al !== null && ar !== null) {
            const deg = (a: number) => (Math.atan(a) * 180) / Math.PI;
            if (Math.abs(deg(al) - deg(ar)) <= 25) est.push({ v: planeDeg(-(al + ar) / 2, -1), how: "borders" });
          }
          if (est.length) {
            const vs = est.map((e) => e.v).sort((p, q) => p - q);
            const med = vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2;
            const spread = vs[vs.length - 1] - vs[0];
            axisSpreadDeg = Math.round(spread * 10) / 10;
            axisHow = est.map((e) => e.how).join("+");
            if (spread <= 12 && Math.abs(med) <= 45) axisDeg = Math.round(med * 10) / 10;
          }
        }
      }
      // How far the proposed outline sits from the traced tooth, measured at the biting edge (the point a design is
      // aligned on), sideways and up/down separately. The old centroid distance read the same on every tooth (mean 37
      // px, max 37 px on one capture) because the proposed crown is drawn to the ideal height, which lifts every
      // centroid by the same amount: that is the ideal height, not a per-tooth change.
      let modShiftPx: number | undefined, modDxPx: number | undefined, modDyPx: number | undefined, modWidthPct: number | undefined;
      if (realPoly && realPoly.length > 12) {
        const bbw = (pp: P2[]) => Math.max(...pp.map((q) => q.x)) - Math.min(...pp.map((q) => q.x));
        const inc = realPoly.filter((q) => q.y >= Math.max(...realPoly.map((r) => r.y)) - 3);
        const rEx = inc.reduce((u, q) => u + q.x, 0) / inc.length, rEy = inc.reduce((u, q) => u + q.y, 0) / inc.length;
        const eP = to(m, edgeB);
        modDxPx = Math.round((rEx - eP.x) * 10) / 10;
        modDyPx = Math.round((rEy - eP.y) * 10) / 10;
        modShiftPx = Math.round(Math.hypot(rEx - eP.x, rEy - eP.y) * 10) / 10;
        modWidthPct = Math.round((bbw(poly) / Math.max(1, bbw(realPoly)) - 1) * 1000) / 10;
      }
      // The drawn outline follows the traced tooth edge where that trace is usable, so the design sits on this crown's
      // own cervical, mesial, distal and incisal borders instead of on the ideal shape scaled into a box.
      // (d) the cervical edge is never the ideal height: put the drawn top on the gum margin the photo shows, or on the measured
      // bias when it shows none (placeCervicalEdge). Only where this tooth has margin evidence; with no gum visible the top is the
      // lip and designDraw fits the visible part instead.
      let polyMarginFrom: CervicalSource | null = null, polyMarginShift = 0;
      let cervicalTopY: number | undefined;
      if (toothTrace?.gingival?.length || fitGum) {
        const mv = placeCervicalEdge(poly, toothTrace?.gingival ?? null, i, det ? cervical.get(det) ?? null : null, cervicalRowMedian, w);
        for (let k = 0; k < poly.length; k++) poly[k] = mv.draw[k];
        polyMarginFrom = mv.from; polyMarginShift = mv.shiftPx; if (cervicalTopY === undefined) cervicalTopY = Math.min(...poly.map((q) => q.y));
      }
      let marginFrom: CervicalSource | null = null, marginShiftPx = 0;
      let draw: P2[] | undefined, drawWhy: string | undefined;
      if (realPoly) {
        const eo = edgeOutline(realPoly, det ? det.bw : w, det ? det.bh : h, x0 + (det ? det.cx : m), y0 + (det ? det.by + det.bh / 2 : edgeB));
        draw = eo.draw; drawWhy = eo.why;
        // put the cervical edge on the gum margin the photo shows, or on the measured bias when it shows none
        if (draw) { const mv = placeCervicalEdge(draw, toothTrace?.gingival ?? null, i, det ? cervical.get(det) ?? null : null, cervicalRowMedian, w); draw = mv.draw; marginFrom = mv.from; marginShiftPx = mv.shiftPx; cervicalTopY = Math.min(...draw.map((q) => q.y)); }
      } else drawWhy = toothTrace ? `no traced outline (${toothTrace.reasons.join(", ") || toothTrace.state})` : "no traced outline";
      if (draw) nEdgeDrawn++;
      const outlineState: ToothOutlineState = realPoly ? { status: "traced", outline: realPoly } : approximate ? { status: "approximate", ...approximate } : { status: "unresolved", reason: toothTrace?.reasons.join(", ") || "no supported photo outline" };
      teeth.push({ real: realPoly ?? undefined, approximate, outlineState, trace: det ? toothTrace : undefined, modShiftPx, modDxPx, modDyPx, modWidthPct, name: `${NAMES[i]} ${side}`, fdi, side, poly, draw, drawWhy, marginFrom: marginFrom ?? polyMarginFrom ?? undefined, marginShiftPx: marginFrom ? marginShiftPx : polyMarginShift, cervicalTopY, zenith: zenithPt, edge: to(m, edgeB), widthRel: w / cW, wh: w / h, source: mine[slot] ? "fit" : "ratio", wMm: w * mmPerPx, hMm: h * mmPerPx, heightFrom: "ideal (width / 0.78)", heightNote, traceVsProportion, tipRejected: tipRejects.find((r) => r.fdi === fdi)?.reason, gumReal: realGum ? realGum.p : undefined, wPx: Math.round(w * 10) / 10, idealWPx: Math.round(W[i] * 10) / 10, idealDeltaPx: Math.round(idealDeltaPx * 10) / 10, widthFrom: ownW ? "own" : "ladder", idealPoly, idealNotDrawn, idealLayer: ghost.layer, lowConfidence: det && clippedTooths.has(det) ? "the mask on this tooth reads clipped (under three quarters of the height of its partner), so its width and height are less certain than the other teeth" : undefined, incisalTrace, gumDeltaMm: realGum ? (realGum.b - topB) * mmPerPx : undefined });
      if (!det) continue;
      fitted++;
      const dw = det.bw * mmPerPx;
      const tr: AutoDesign["traced"][number] = { fdi, position, outlineStatus:outlineState.status, outlineReason:outlineState.status === "approximate" ? outlineState.reason : outlineState.status === "unresolved" ? outlineState.reason : undefined, traceOk:!!toothTrace?.ok, traceReasons:toothTrace?.reasons??["no trace"], name: NAMES[i], wMm: dw, hMm: null, wh: null, axisDeg, axisSpreadDeg, axisHow };
      traced.push(tr);
      const nm = `${NAMES[i].toLowerCase()} ${fdi}`;
      if (identity.status === "established" && Math.abs(dw - W[i] * mmPerPx) >= tolMm) corrections.push(calibMm ? `${dw > W[i] * mmPerPx ? "Narrow" : "Widen"} ${nm} by about ${Math.abs(dw - W[i] * mmPerPx).toFixed(1)} mm (traced ${dw.toFixed(1)} mm, ideal ${(W[i] * mmPerPx).toFixed(1)} mm)` : `${dw > W[i] * mmPerPx ? "Narrow" : "Widen"} ${nm} by about ${Math.abs(det.bw - W[i]).toFixed(0)} px (traced ${det.bw.toFixed(0)} px, ideal ${W[i].toFixed(0)} px)`);
      if (photo && outlineState.status === "traced") {
        const gy = gingivalTop(photo, x0 + det.bx, det.bw, y0 + det.by, det.bh);
        if (gy !== null && gy >= y0 + det.by - 0.02 * det.bh && gy <= y0 + det.by + 0.4 * det.bh) {
          const hm = (y0 + det.by + det.bh - gy) * mmPerPx, hi = hIdeal * mmPerPx;
          tr.hMm = hm; tr.wh = dw / hm;
          const whm = dw / hm;
          // plausibility: a natural upper anterior crown has width/height of about 0.6 to 1.0 (papers, docs/research-2026-11.md); outside 0.5 to 1.15 (our own wider margin) the gum step was misread, so show nothing
          if (whm < 0.5 || whm > 1.15) { tr.hMm = null; tr.wh = null; nLenSkipped++; }
          else if (Math.abs(hi - hm) >= tolMm) lenCorr.push(calibMm ? `${hi > hm ? "Lengthen" : "Shorten"} ${nm} by about ${Math.abs(hi - hm).toFixed(1)} mm (traced crown ${hm.toFixed(1)} mm from the gum step, ideal ${hi.toFixed(1)} mm)` : `${hi > hm ? "Lengthen" : "Shorten"} ${nm} by about ${Math.abs(hi / mmPerPx - hm / mmPerPx).toFixed(0)} px (traced crown ${(hm / mmPerPx).toFixed(0)} px from the gum step, ideal ${(hi / mmPerPx).toFixed(0)} px)`);
        }
      }
    }
  }
  if (nGumFound >= 4) corrections.push(...lenCorr); else nLenSkipped += lenCorr.length;
  {
    // Never draw teeth that were not found: with fewer than 4 detected teeth, or none detected on one side, the other side and the midline would be invented.
    const fitR = teeth.filter((t) => t.source === "fit" && t.side === "R").length, fitL = teeth.filter((t) => t.source === "fit" && t.side === "L").length;
    if (fitted < 4 || fitR < 1 || fitL < 1) {
      lastRefusal = `Only ${fitted} upper front teeth were found${fitR === 0 || fitL === 0 ? ", all on one side of the smile" : ""}. A design would have to invent the rest, so none is drawn.`;
      return null;
    }
    // the arch fit ran and its six width/height ratios are outside the physiological band: refuse with the reason
    // instead of drawing the nearest template, which would present a failed band as a proposal
    if (archRefusal) { lastRefusal = archRefusal; return null; }
    lastRefusal = "";
  }
  teeth.sort((a, b) => a.edge.x - b.edge.x);
  // ---- Arch model for the teeth beyond the front six (design layer only) ----
  // Widths: published mean maxillary crown widths (Wheeler: central 8.5, lateral 6.5, canine 7.7, first premolar 7.1,
  // second premolar 6.7 mm) as ratios of the central. Position: continue the fitted incisal arc outward. Projected
  // width: the arch turns away from the camera with distance from the midline, by asin(a / R) with R the radius of
  // the fitted incisal arc, plus the head yaw from the landmark model's head transform. Drawn only where the finder
  // found nothing, dashed and labelled; never counted as measured.
  // The predictions are computed and recorded, but they are not DRAWN until they have been checked against teeth the
  // finder actually detected. On the dev photos the finder stops at the front six (plus an occasional seventh), so no
  // predicted premolar has a detected counterpart: there is no position or width error to report, and an unvalidated
  // outline does not go on a photo. Turn this on only when that validation exists and its error is acceptable.
  const PM_RATIO = [0.84, 0.79];
  const c2fit = (edgeCurve.length > 2 ? 0 : 0);
  void c2fit;
  const Rarch = (() => {
    // radius of the incisal arc from three points of the fitted curve (falls back to 4 x the six-tooth span)
    const A = edgeCurve[0], B = edgeCurve[Math.floor(edgeCurve.length / 2)], C = edgeCurve[edgeCurve.length - 1];
    if (!A || !B || !C) return 4 * S;
    const d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
    if (Math.abs(d) < 1e-6) return 4 * S;
    const ux = ((A.x ** 2 + A.y ** 2) * (B.y - C.y) + (B.x ** 2 + B.y ** 2) * (C.y - A.y) + (C.x ** 2 + C.y ** 2) * (A.y - B.y)) / d;
    const uy = ((A.x ** 2 + A.y ** 2) * (C.x - B.x) + (B.x ** 2 + B.y ** 2) * (A.x - C.x) + (C.x ** 2 + C.y ** 2) * (B.x - A.x)) / d;
    const r = Math.hypot(A.x - ux, A.y - uy);
    return Number.isFinite(r) && r > S * 0.3 ? r : 4 * S;
  })();
  const yawDeg = Number(inp.face?.matrixPose?.yawDeg ?? 0);
  const extraMasks = up.filter((t) => !sel.includes(t));
  const extraAll = extraMasks.map((t) => maskContour((t as unknown as { full?: ImageData }).full, x0 + t.bx, y0 + t.by)).filter((c): c is P2[] => !!c && c.length > 6);
  // A contour the finder returns well outside the detected row is not a tooth in the picture: on his photo it returns one
  // out on the cheek and one on the corner of the mouth. Drawn, they read as stray boxes on the face; counted, they make the
  // report say "further teeth" that are not there. Dropped here, so the drawing, the count and the report all agree. No
  // measurement, width, ratio or coverage number uses an extra contour, so nothing measured changes.
  const rowX0 = Math.min(...sel.map((t) => x0 + t.bx)), rowX1 = Math.max(...sel.map((t) => x0 + t.bx + t.bw));
  const wMed = sel.length ? [...sel.map((t) => t.bw)].sort((a, b) => a - b)[Math.floor(sel.length / 2)] : 0;
  // Mohamed's own test card showed the cost of drawing them: eight outlines on a six-tooth table, and the two extra ones
  // read as loose boxes beside the outer teeth. The table names six teeth and every number comes from those six, so the
  // drawing shows those six. A contour beyond them (a premolar at the edge of the picture, a fold of lip or a shadow) is
  // not drawn and not counted; the report says so in words. Nothing measured uses an extra contour either way.
  // Mohamed's references and his own annotations cover all eight to ten teeth, so a real tooth next to the row is drawn and
  // counted again. The test card showed why the plain position test was not enough: it let through a fold of lip and a
  // cheek contour that read as loose boxes. An extra contour is kept only when it looks like a tooth beside the row:
  // within about one tooth width of the row, a width between half and one and a third of the row's median tooth, and a
  // vertical centre inside the row's own crown band. Everything else (lip, cheek, shadow) stays out.
  const DRAW_EXTRA = true;
  const rowY0 = Math.min(...sel.map((t) => y0 + t.by)), rowY1 = Math.max(...sel.map((t) => y0 + t.by + t.bh));
  const hMed = sel.length ? [...sel.map((t) => t.bh)].sort((a, b) => a - b)[Math.floor(sel.length / 2)] : 0;
  const extraContours = DRAW_EXTRA ? extraAll.filter((c) => {
    if (!(wMed > 0) || !sel.length) return true;
    const xs = c.map((q) => q.x), ys = c.map((q) => q.y);
    const cx2 = (Math.min(...xs) + Math.max(...xs)) / 2, cy2 = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w2 = Math.max(...xs) - Math.min(...xs), h2 = Math.max(...ys) - Math.min(...ys);
    const nearRow = cx2 > rowX0 - 1.2 * wMed && cx2 < rowX1 + 1.2 * wMed;
    const plausibleWidth = w2 > 0.5 * wMed && w2 < 1.33 * wMed;
    const inBand = cy2 > rowY0 - 0.6 * hMed && cy2 < rowY1 + 0.6 * hMed && h2 > 0.5 * hMed;
    // and it has to sit next to the row, not out on the corner of the mouth: the gap to the nearest outer front tooth is
    // under 0.6 of a tooth, and its biting edge is close to the row's own incisal line
    const gapL = rowX0 - Math.max(...xs), gapR = Math.min(...xs) - rowX1;
    const adjacent = Math.max(gapL, gapR) < 0.6 * wMed;
    const edgeNear = Math.abs(Math.max(...ys) - rowY1) < 0.5 * hMed;
    return nearRow && plausibleWidth && inBand && adjacent && edgeNear;
  }) : [];
  // opt-in diagnostics: what each extra contour looks like, beside the row's own brightness
  if (typeof location !== "undefined" && new URLSearchParams(location.search).has("whlog")) {
    const rl = sel.map((t) => maskLuma(t as unknown as { full?: ImageData })).filter((v): v is number => v !== null).sort((a, b) => a - b);
    const rowLuma = rl.length ? rl[Math.floor(rl.length / 2)] : null;
    for (const t of extraMasks) {
      const c = maskContour((t as unknown as { full?: ImageData }).full, x0 + t.bx, y0 + t.by);
      if (!c) continue;
      const xs = c.map((q) => q.x), ys = c.map((q) => q.y);
      console.log(`EXTRA x0=${Math.min(...xs).toFixed(0)} x1=${Math.max(...xs).toFixed(0)} w=${(Math.max(...xs) - Math.min(...xs)).toFixed(0)} h=${(Math.max(...ys) - Math.min(...ys)).toFixed(0)} luma=${(maskLuma(t as unknown as { full?: ImageData }) ?? -1).toFixed(1)} rowLuma=${rowLuma === null ? "na" : rowLuma.toFixed(1)}`);
    }
  }
  // Every validated extra tooth beside the row becomes a design tooth, drawn from its own mask outline, so a plate that
  // shows eight or ten teeth is outlined to the end of what the finder actually found instead of stopping at six. The
  // anterior six stay the proportion core: an extra tooth never changes a ratio, a midline, an incisal curve or a
  // correction, and it is tagged `extra` so nothing that names six teeth can pick it up. Each one is validated on its
  // own before it is drawn: enamel brightness and low saturation close to the row's own teeth (which keeps a retractor
  // band, lip and cheek out), width and height within the neighbours' range, a biting edge that continues the arch, a
  // place beside the row rather than out on the face, and no tooth cut by the frame edge.
  if (DRAW_EXTRA && !(typeof location !== "undefined" && new URLSearchParams(location.search).has("noextra"))) {
    const mk = (t: unknown) => tightMask(t as never, inp.teeth as never);
    const lum = (t: unknown) => maskLuma({ full: mk(t) });
    const sat = (t: unknown) => {
      const f = mk(t);
      if (!f) return null;
      const d = f.data; let s2 = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] <= 127) continue;
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        if (mx > 8) { s2 += (mx - mn) / mx; n++; }
      }
      return n ? s2 / n : null;
    };
    const med = (v: (number | null)[]) => { const a = v.filter((x): x is number => x !== null).sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : null; };
    const rowLuma = med(sel.map(lum)), rowSat = med(sel.map(sat));
    const rowCy = sel.length ? sel.reduce((s2, t) => s2 + (y0 + t.by + t.bh), 0) / sel.length : 0;
    const pairs = extraMasks.map((t) => ({ t, c: maskContour(mk(t), x0 + t.bx, y0 + t.by) }))
      .filter((p): p is { t: (typeof extraMasks)[number]; c: P2[] } => !!p.c && p.c.length > 6);
    const why = ({ t, c }: { t: (typeof extraMasks)[number]; c: P2[] }): string | null => {
      const xs = c.map((q) => q.x), ys = c.map((q) => q.y);
      const w2 = Math.max(...xs) - Math.min(...xs), h2 = Math.max(...ys) - Math.min(...ys);
      if (!(wMed > 0) || !(hMed > 0)) return "norow";
      if (w2 < 0.45 * wMed || w2 > 1.5 * wMed) return `width ${w2.toFixed(0)} vs med ${wMed.toFixed(0)}`;
      if (h2 < 0.5 * hMed || h2 > 1.7 * hMed) return `height ${h2.toFixed(0)} vs med ${hMed.toFixed(0)}`;
      const gap = Math.max(rowX0 - Math.max(...xs), Math.min(...xs) - rowX1);
      if (gap > 0.7 * wMed) return `gap ${gap.toFixed(0)}`;
      if (Math.abs(Math.max(...ys) - rowY1) > 0.55 * hMed) return `edge ${(Math.max(...ys) - rowY1).toFixed(0)}`;
      const cy2 = (Math.min(...ys) + Math.max(...ys)) / 2;
      if (Math.abs(cy2 - rowCy) > 0.6 * hMed) return `cy ${(cy2 - rowCy).toFixed(0)}`;
      const l = lum(t), s2 = sat(t);
      if (rowLuma !== null && l !== null && Math.abs(l - rowLuma) > 32) return `luma ${l.toFixed(0)} vs ${rowLuma.toFixed(0)}`;
      if (rowSat !== null && s2 !== null && (s2 > 0.55 || Math.abs(s2 - rowSat) > 0.18)) return `sat ${s2 === null ? "na" : s2.toFixed(2)} vs ${rowSat.toFixed(2)}`;
      if (Math.min(...xs) <= 2 || (photo && Math.max(...xs) >= photo.width - 2)) return "clipped";
      // the outline may not leave the tooth the finder actually found: a mask that runs past the tooth's own box has bled
      // onto the neighbour or the gum, and its outer edge draws a border the patient does not have
      if (Math.min(...xs) < x0 + t.bx - 3 || Math.max(...xs) > x0 + t.bx + t.bw + 3) return `outside box ${(Math.max(...xs) - (x0 + t.bx + t.bw)).toFixed(0)}`;
      if (Math.min(...ys) < y0 + t.by - 3 || Math.max(...ys) > y0 + t.by + t.bh + 3) return "outside box y";
      return null;
    };
    const okPair = (p: { t: (typeof extraMasks)[number]; c: P2[] }) => why(p) === null;
    const okList = pairs.filter(okPair);
    for (const side of ["R", "L"] as const) {
      const near = okList.map((p) => {
        const xs = p.c.map((q) => q.x);
        return { ...p, cx2: (Math.min(...xs) + Math.max(...xs)) / 2 };
      }).filter((p) => (side === "R" ? p.cx2 < midX : p.cx2 >= midX))
        .sort((a, b) => Math.abs(a.cx2 - midX) - Math.abs(b.cx2 - midX)).slice(0, 2);
      near.forEach(({ c, t }, k) => {
        const xs = c.map((q) => q.x), ys = c.map((q) => q.y);
        const x1 = Math.min(...xs), x2 = Math.max(...xs), yt = Math.min(...ys), yb = Math.max(...ys);
        const w = x2 - x1, h = yb - yt, cxp = (x1 + x2) / 2;
        const col = c.filter((q) => Math.abs(q.x - cxp) < Math.max(2, 0.12 * w));
        const edge = col.length ? Math.max(...col.map((q) => q.y)) : yb;
        const top = col.length ? Math.min(...col.map((q) => q.y)) : yt;
        teeth.push({ real: c, name: `Premolar ${side}`, fdi: (side === "R" ? 14 : 24) + k, side, poly: c, zenith: { x: cxp, y: top }, edge: { x: cxp, y: edge }, widthRel: w / cW, wh: w / h, source: "fit", wMm: w * mmPerPx, hMm: h * mmPerPx, heightFrom: "traced outline", extra: true });
      });
    }
  }
  const arch: AutoDesign["arch"] = [];
  for (const side of ["R", "L"] as const) {
    const sgn2 = side === "R" ? -1 : 1;
    // outermost extent of what was detected on this side, in plane a
    const mineSide = up.filter((t) => (side === "R" ? x0 + t.cx < midX : x0 + t.cx >= midX));
    let outer = 0, detOuter: { w: number; c: number } | null = null;
    const detCentres: { w: number; c: number }[] = [];
    for (const t of mineSide) {
      const a = Math.abs((x0 + t.cx - midX) * cs + (y0 + t.by + t.bh - edgeY) * sn); // centre, in plane a
      detCentres.push({ w: t.bw, c: a });
      const edgeOut = a + t.bw / 2;
      if (edgeOut > outer) { outer = edgeOut; detOuter = { w: t.bw, c: a }; }
    }
    let a0 = outer;
    for (let j = 0; j < 2; j++) {
      const w0 = cW * PM_RATIO[j];
      const centerAbs = a0 + 2 + w0 / 2;
      const archDeg = Math.asin(Math.min(0.95, centerAbs / Rarch)) * 180 / Math.PI;
      const turn = (side === "L" ? yawDeg : -yawDeg) + archDeg; // this side of the arch turns away from the camera
      const scale = Math.max(0.35, Math.cos(turn * Math.PI / 180));
      const w = w0 * scale;
      const a = sgn2 * centerAbs;
      const bEdge = edgeAt(a);
      const hgt = (w0 / 0.78) * 0.92; // premolars sit slightly shorter than a central of the same width
      const top = bEdge - hgt;
      const poly: P2[] = (() => {
        const pts: P2[] = [];
        const hw2 = w / 2, c0 = to(a, bEdge);
        const corner = (da: number, db: number): P2 => ({ x: c0.x + da * cs - db * sn, y: c0.y + da * sn + db * cs });
        pts.push(corner(-hw2 + w * 0.12, 0), corner(0, 0.04 * hgt), corner(hw2 - w * 0.12, 0));
        pts.push(corner(hw2, -0.18 * hgt), corner(hw2 * 0.92, -0.75 * hgt), corner(hw2 * 0.55, -hgt));
        pts.push(corner(0, -hgt * 0.96), corner(-hw2 * 0.55, -hgt), corner(-hw2 * 0.92, -0.75 * hgt), corner(-hw2, -0.18 * hgt));
        return pts;
      })();
      // was a tooth actually detected in this slot? compare with the outermost detected tooth on this side
      // A slot counts as occupied when a detected tooth's centre sits within half a predicted width of the prediction.
      // That pair is the validation: predicted position and width against the tooth the finder actually found.
      const det = detCentres.find((d) => Math.abs(d.c - centerAbs) < Math.max(6, w0 * 0.5)) ?? null;
      // how far the nearest detected tooth of this side sits from the prediction: the validation record, and the reason
      // a slot shows no pair when the finder simply stopped at the front six
      const nearest = detCentres.length ? Math.min(...detCentres.map((d) => Math.abs(d.c - centerAbs))) : null;
      // A prediction that runs off the photo is not a design: the outline is only drawn when every point of it is on the frame.
      const onPhoto = !photo || poly.every((p) => p.x >= 0 && p.y >= 0 && p.x <= photo.width && p.y <= photo.height);
      arch.push({
        fdi: (side === "R" ? 10 : 20) + 4 + j,
        side,
        name: j === 0 ? "First premolar" : "Second premolar",
        widthPx: Math.round(w * 10) / 10,
        widthRel: w / cW,
        angleDeg: Math.round(archDeg * 10) / 10,
        centerPx: Math.round((sgn2 > 0 ? midX + centerAbs : midX - centerAbs) * 10) / 10,
        edgeB: Math.round(bEdge * 10) / 10,
        poly,
        drawn: false,
        detectedPx: det ? Math.round(det.w * 10) / 10 : undefined,
        detectedCenterPx: det ? Math.round((sgn2 > 0 ? midX + det.c : midX - det.c) * 10) / 10 : undefined,
        nearestDetPx: nearest === null ? undefined : Math.round(nearest * 10) / 10,
      });
      a0 = centerAbs + w0 / 2;
    }
  }
  // THE GUM LINE IS A MEASURED BOUNDARY; A CROWN TOP IS A DESIGN DECISION. While the line was built from the proposed
  // crown tops, every crown-height defect came out as a gum-line defect: on image-6a3328bb one central was held at the ideal
  // height by the clipped-mask rule, and the pink line rose into a spike at the midline and left the top of the panel. The
  // line now follows the margins measured on the photo and interpolates only across a tooth whose margin was not visible.
  // Every interpolated tooth is named in gumInterpolated, so a span that was never seen is never read as a measurement.
  const measuredGums = teeth.filter((t) => t.gumReal).length;
  const anchors: { x: number; y: number; measured: boolean }[] = teeth.map((t) => (t.gumReal
    ? { x: t.gumReal.x, y: t.gumReal.y, measured: true }
    : { x: t.zenith.x, y: NaN, measured: false }));
  const gumInterpolated: { fdi: number; note: string }[] = [];
  if (measuredGums >= 2) {
    for (let i = 0; i < anchors.length; i++) {
      if (anchors[i].measured) continue;
      let l = i - 1; while (l >= 0 && !anchors[l].measured) l--;
      let r = i + 1; while (r < anchors.length && !anchors[r].measured) r++;
      const x = anchors[i].x;
      const y = l >= 0 && r < anchors.length
        ? anchors[l].y + (anchors[r].y - anchors[l].y) * ((x - anchors[l].x) / Math.max(1e-6, anchors[r].x - anchors[l].x))
        : l >= 0 ? anchors[l].y : anchors[r].y;
      anchors[i] = { x, y, measured: false };
      gumInterpolated.push({ fdi: teeth[i].fdi, note: "gum margin not visible on this tooth, so the line interpolates across it: this span is an estimate, not a measurement" });
    }
  }
  // nothing measured on this photo: the line falls back to the proposed tops, and says so rather than passing for a margin
  for (let i = 0; i < anchors.length; i++) if (!Number.isFinite(anchors[i].y)) anchors[i].y = teeth[i].zenith.y;
  const gum = anchors.map((p) => ({ x: p.x, y: p.y }));
  const gumCurve: P2[] = [];
  // The arch fit stays for a photo where almost nothing was measured; the scallop otherwise runs between the anchors, and a
  // papilla is drawn only where BOTH ends were measured, so an unseen margin is never decorated with a scallop nobody saw.
  if (useArchFit && archFitRes && measuredGums < 2) {
    // the fitted gum curve, sampled over the same drawn span as the scallop it replaces
    const aOf = (p: P2) => (p.x - midX) * cs + (p.y - edgeY) * sn;
    const aL = aOf(gum[0]!), aR = aOf(gum[gum.length - 1]!);
    for (let j = 0; j <= 40; j++) { const a = aL + ((aR - aL) * j) / 40; gumCurve.push(to(a, archFitRes.gum(a))); }
  } else {
    // smooth scallop: half-cosine between neighbouring anchors, fixed papilla depth, no sharp valleys
    const depth = 0.22 * Hc;
    for (let k = 0; k < anchors.length - 1; k++) {
      const A = anchors[k], B = anchors[k + 1], n = 10;
      const papilla = A.measured && B.measured;
      for (let j = 0; j < n; j++) {
        const t = j / n, bell = papilla ? (1 - Math.cos(2 * Math.PI * t)) / 2 : 0; // 0 at the anchors, 1 halfway
        const bx = A.x + (B.x - A.x) * t, by = A.y + (B.y - A.y) * t;
        gumCurve.push({ x: bx, y: by + depth * bell });
      }
    }
    const last = anchors[anchors.length - 1];
    gumCurve.push({ x: last.x, y: last.y });
  }
  const all = teeth.flatMap((t) => t.poly);
  const bbox = { x0: Math.min(...all.map((p) => p.x)), y0: Math.min(...all.map((p) => p.y)), x1: Math.max(...all.map((p) => p.x)), y1: Math.max(...all.map((p) => p.y)) };
  const half = S * 0.62;
  // M16 aggregate: how far the proposed outlines moved from the traced teeth.
  // Flag threshold = the design's own measurement tolerance in px (tolMm), so
  // 'flagged' means 'changed by more than the measurement error', labeled as
  // our own criterion, not a clinical one.
  const flagPx = tolMm / mmPerPx;
  const mods = teeth.filter((t) => t.modShiftPx !== undefined);
  const modification = mods.length ? {
    compared: mods.length,
    meanShiftPx: Math.round(mods.reduce((a, t) => a + t.modShiftPx!, 0) / mods.length * 10) / 10,
    maxShiftPx: Math.max(...mods.map((t) => t.modShiftPx!)),
    meanDxPx: Math.round(mods.reduce((a, t) => a + (t.modDxPx ?? 0), 0) / mods.length * 10) / 10,
    meanDyPx: Math.round(mods.reduce((a, t) => a + (t.modDyPx ?? 0), 0) / mods.length * 10) / 10,
    maxWidthPct: Math.max(...mods.map((t) => Math.abs(t.modWidthPct ?? 0))),
    flagged: mods.filter((t) => t.modShiftPx! > flagPx).length,
    flagPx: Math.round(flagPx * 10) / 10,
  } : null;
  // Neighbours may not cross. Counted, not assumed: a tilted outline can rotate into the tooth beside it, so the
  // number is reported and pinned by the test suite instead of being left to look right.
  const inside = (p: P2, pp: P2[]) => {
    let c = false;
    for (let i = 0, j = pp.length - 1; i < pp.length; j = i++) {
      if ((pp[i].y > p.y) !== (pp[j].y > p.y) && p.x < ((pp[j].x - pp[i].x) * (p.y - pp[i].y)) / (pp[j].y - pp[i].y) + pp[i].x) c = !c;
    }
    return c;
  };
  let overlaps = 0;
  for (let i = 0; i + 1 < teeth.length; i++) {
    const A = teeth[i].poly, B = teeth[i + 1].poly;
    if (A.some((p) => inside(p, B)) || B.some((p) => inside(p, A))) overlaps++;
  }
  // Smile arc through the incisal midpoints of the crowns as drawn. The curve above is fitted to the traced mask bottoms,
  // which sit a few pixels away from the biting edge of the outline that is actually drawn (the crown model and the
  // width/height clamp move it). The same clamped quadratic fitted through each drawn crown's own edge point puts the arc
  // on the outlines it is meant to follow; same curvature limits, so it cannot zigzag.
  let edgeCurveDrawn: P2[] | null = null;
  let incBasisDrawn = incBasis;
  // No refit through the drawn edges when the tips curve is the line in use: the drawn crown bottoms already sit on the tips,
  // so refitting a parabola through them replaces the line the tips curve drew with an average of itself - and that parabola
  // is what ran off the biting edges and across the lower teeth in the 9:42 and 9:45 screenshots.
  if (teeth.length >= 4 && !useArchFit && !tipsCurve) {
    const pd = teeth.map((t) => { const dx = t.edge.x - midX, dy = t.edge.y - edgeY; return { a: dx * cs + dy * sn, b: -dx * sn + dy * cs }; });
    const Md = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], vd = [0, 0, 0];
    for (const p of pd) { const r = [1, p.a, p.a * p.a]; for (let i = 0; i < 3; i++) { vd[i] += r[i] * p.b; for (let j = 0; j < 3; j++) Md[i][j] += r[i] * r[j]; } }
    const det3d = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const Dd = det3d(Md);
    if (Math.abs(Dd) > 1e-9) {
      const sd = [0, 1, 2].map((c) => det3d(Md.map((row, i) => row.map((x, j) => (j === c ? vd[i] : x)))) / Dd);
      const c2d = Math.max(c2Lo, Math.min(c2Hi, sd[2]));
      const eAt = (a: number) => sd[0] + sd[1] * a + c2d * a * a;
      const out: P2[] = []; for (let j = 0; j <= 40; j++) { const a = -(xk + W[0] / 2) + (j / 40) * 2 * (xk + W[0] / 2); out.push(to(a, eAt(a))); }
      edgeCurveDrawn = out; incBasisDrawn = "smooth curve fitted through the drawn incisal edges";
    }
  }
  return {
    extra: extraContours,
    archFit: archFitRes ? {
      used: useArchFit,
      s: Math.round(archFitRes.s * 10) / 10,
      cols: archFitRes.cols,
      ratios: archFitRes.teeth.map((t) => ({ fdi: t.fdi, ratio: Math.round(t.ratio * 1000) / 1000 })),
      reason: useArchFit
        ? undefined
        : archRefusal ||
          (!archCoversRow
            ? "the band does not cover the row, so the fit is not a reading of six crowns"
            : !archScaleOk
              ? "the fitted central width sits on or outside the scale window for this band, so the fit is not a reading of six crowns"
              : "the fit did not resolve six checkable ratios"),
    } : undefined,
    teeth, identity:{status:identity.status,reason:identity.reason}, identityDiagnostics: identity.selected.map(q=>({position:q.position,fdi:q.fdi!,traceOk:!!teeth.find(t=>t.fdi===q.fdi)?.trace?.ok,traceReasons:teeth.find(t=>t.fdi===q.fdi)?.trace?.reasons??["not traced"]})), gum, gumCurve, edgeCurve: edgeCurveDrawn ?? edgeCurve, incBasis: incBasisDrawn, incisalRejects: tipRejects, idealCurve, bbox, endSides: endSides(up, inp.region, inp.face?.mouthInner ?? null), mmPerPx, scaleTag: sc.tag, scaleErrPct: sc.errPct, angle: ang, origin, corrections, gumShown: nGumFound >= 4, gumInterpolated, heightLevelled, lenSkipped: nLenSkipped, overlaps, arch, edgeDrawn: nEdgeDrawn, counts: { detected: teeth.filter((t) => t.source === "fit").length + extraContours.length, inferred: arch.filter((a) => a.drawn).length, heightKeptAtProportion: nTraceDisagreed }, traced: traced.sort((a, b) => a.fdi - b.fdi), tracedPlane: lines.inc && lines.ipl ? lines.inc : null, modification,
    plane: [to(-half, 0), to(half, 0)],
    midline: [to(0, -Hc * 1.25), to(0, Hc * 0.35)],
    basis: { midline: midBasis, plane: planeBasis, span: spanBasis, nUsed: sel.length, fitted, ratio: 6 - fitted, arc: arcBasis, width: fit === "own" ? `Fitted mode: each outline uses that tooth's own detected width and position (a tooth whose width is more than 55% off the ladder is drawn from the ladder instead); ${widthBasis}` : widthBasis },
  };
}

/**
 * Tooth templates from published crown form (all citations in docs/research-2026-11.md):
 * - the distal incisal corner is rounder than the mesial one, and the incisal embrasure grows from central to canine (Gupta et al., J Conserv Dent 2010, PMC3010027);
 * - proximal outlines converge toward the cervix, more on the distal side, so the contact area sits incisal on centrals and moves apically on the laterals and canines (same source, 50:40:30 contact rule);
 * - canine: a cusp tip with a shorter mesial and a longer distal slope (same source);
 * - zenith offset distal to the tooth axis: central 1.1 mm, lateral 0.4 mm, canine 0 mm (Chu et al., J Esthet Restor Dent 2009, https://pubmed.ncbi.nlm.nih.gov/19368601/).
 * The exact curve points are our own drawing choice. k is the slope of the incisal line (arc) at the tooth. Points run clockwise from the bottom left.
 */
function toothShape(kind: "central" | "lateral" | "canine", m: number, w: number, edgeB: number, topB: number, zen: number, sgn: number, to: (a: number, b: number) => P2, edgeAt: (a: number) => number): P2[] {
  const h = edgeB - topB, hw = w / 2;
  // sgn: +1 on the image-right (patient left): distal is toward +a. d = +1 toward distal.
  const dist = (v: number) => m + sgn * v; // v > 0 toward distal, < 0 toward mesial
  const eb = (v: number) => edgeAt(m + sgn * v); // incisal curve at offset v
   // incisal line at offset v
  const rMes = (kind === "central" ? 0.10 : kind === "lateral" ? 0.15 : 0.12) * w, rDis = (kind === "central" ? 0.22 : kind === "lateral" ? 0.30 : 0.2) * w;
  const tMes = kind === "central" ? 0.22 : kind === "lateral" ? 0.30 : 0.38, tDis = kind === "central" ? 0.34 : kind === "lateral" ? 0.42 : 0.5;
  // The taper runs across the WHOLE wall. The 1.4 power held the wall straight through the upper third and bent it only
  // near the neck, which is what made every crown read as a rectangle; the same constants, applied linearly, give the
  // proximal surfaces their real lean without adding a number nobody measured.
  const mes = (f: number) => -hw * (1 - tMes * f), dis = (f: number) => hw * (1 - tDis * f);
  const P = (v: number, f: number) => to(dist(v), eb(v) - f * (edgeB - topB));
  const pts: P2[] = [];
  if (kind === "canine") {
    const tip = -0.06 * w; // cusp tip slightly mesial of centre
    pts.push(P(-hw * 0.98, 0.14), P(-hw * 0.5, 0.045), P(tip, 0), P(hw * 0.45, 0.07), P(hw * 0.98, 0.2));
  } else {
    pts.push(P(-hw + rMes, 0.0), P(-hw * 0.4, 0), P(0, 0), P(hw * 0.4, 0), P(hw - rDis, 0.0), P(hw - 0.12 * rDis, 0.0 + (rDis * 0.3) / h), P(hw, rDis / h));
  }
  // sample the taper curve more finely: three points per wall made the drawn bezier follow a chord between them, which is
  // why the crowns read as boxes with straight sides. The curve itself is unchanged - only how many points of it are used.
  for (const f of [0.15, 0.3, 0.45, 0.6, 0.72, 0.84]) pts.push(P(dis(f), f));
  pts.push(P(zen + hw * 0.34, 0.97), P(zen, 1), P(zen - hw * 0.34, 0.97));
  for (const f of [0.84, 0.72, 0.6, 0.45, 0.3, 0.15]) pts.push(P(mes(f), f));
  if (kind === "canine") pts.push(P(-hw * 1.0, 0.3 * 0.5));
  else pts.push(P(-hw, rMes / h), P(-hw + 0.1 * rMes, 0.3 * rMes / h));
  return pts;
}

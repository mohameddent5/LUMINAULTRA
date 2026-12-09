import { scallopThrough } from "./gumScallop";
import { autoLines, scaleOf, type P2, type ScreenInput } from "./screening";
import { gingivalTop } from "./gingival";
import { countTeeth, type ToothCount } from "./toothCount";
import { nameGate, type GateNeighbour } from "./toothNameGate";
import { perfLog } from "./perfLog";

/**
 * Idealized proposal for the upper anterior six, generated from norms and a few robust anchors. It is not a trace of the photo.
 * Anchors: facial (else dental) midline, incisal plane (parallel to the eye line, else the detected slope), smile width (span of the detected teeth),
 * lower lip curve (for the incisal curve). Everything else is symmetric and fixed by teaching norms:
 * widths RED 75% (central 1, lateral 0.75, canine 0.5625), central W/H 0.78, centrals and canines at the same gingival level, laterals 1 mm more incisal,
 * incisal curve following the lower lip, fixed papilla depth, template tooth shapes.
 * The measured tracing is compared against it in `corrections` (width and crown length per tooth, with the scale error stated).
 */

/**
 * TEST DRIVE ONLY, refusal direction only. The count gate refuses a case whose own lists disagree about which teeth it has, and
 * no clean frame in hand produces that state, so the gate's surface had only ever been seen on an annotated frame. With
 * localStorage dbgCountDisagree = "1" the count is forced to disagree so the gate can be driven end to end. It can only ever add
 * a refusal; it never removes one and never prints a number.
 */
function countWithDbg<T extends { disagree?: boolean; reason?: string }>(c: T): T {
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem("dbgCountDisagree") === "1") {
      return { ...c, disagree: true, reason: "This case's own lists disagree about which teeth it has, so no row and no design is printed" };
    }
  } catch { /* private mode */ }
  return c;
}

export interface DesignTooth { /** smoothed outline of the real tooth mask in photo pixels (thin contour that follows the real incisal edge and borders); absent when no mask */ real?: P2[]; /** how many photo pixels the mask this outline was traced from was eroded by, before tracing; absent when the tooth has no traced outline. Carried so the provenance record can say an outline was eroded and by how much. */ erosionPx?: number; /** what the mask this outline came from was made of, when it came in more than one piece */ maskFragments?: MaskFragments; /** why no outline was traced from this tooth's mask, when a mask was there and the tracer refused it: carried so the record can say it instead of leaving the tooth quiet */ outlineRefusedWhy?: string; /** M16: distance at the biting edge between the proposed outline and the traced tooth, px */ modShiftPx?: number; /** M16: the same distance sideways (+ = proposal sits image-right of the traced tooth), px */ modDxPx?: number; /** M16: the same distance up/down (+ = proposal sits lower in the image), px */ modDyPx?: number; /** M16: bbox width change of the proposed outline vs the traced tooth, % */ modWidthPct?: number; name: string; fdi: number; side: "R" | "L"; poly: P2[]; zenith: P2; edge: P2; widthRel: number; wh: number; source: "fit" | "ratio"; wMm: number; hMm: number; heightFrom: "ideal (width / 0.78)" | "visible part only" | "traced gum line" | "traced outline"; gumReal?: P2; /** a validated tooth beside the anterior six, drawn from its own mask outline; never part of a ratio, midline or correction */ extra?: boolean; gumDeltaMm?: number; /** whether a detection exists for this tooth, which is what a missing outline reports: true for a ladder slot with a box and for the extra premolar, which the segmenter found and drew a box for, and false only where no box was found at all. Carried so the sentence names the state, not a cause. */ boxed: boolean }
import { endSides } from "./spacingGeometry";
export interface AutoDesign {
  teeth: DesignTooth[];
  gum: P2[]; // zeniths left to right
  /** smooth scalloped gum line through the zeniths, fixed papilla depth (22% of a central height) */
  gumCurve: P2[];
  /** the one smooth incisal curve, left to right, and how it was made */
  edgeCurve: P2[]; incBasis: string;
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
  /** the FDI each correction belongs to, in the same order, so a surface can refuse a correction for a refused tooth */
  correctionsFdi: number[];
  /** the real gum margin was found on at least 4 teeth, so the pink gum line and zeniths are drawn; otherwise the lip covers it and they are hidden */
  gumShown: boolean;
  /** papilla depth the scallop was built with, so a surface can rebuild it over the drawn crowns only */
  gumDepth: number;
  /** teeth whose crown height was not measurable (implausible width/height), so no length correction is listed */
  lenSkipped: number;
  /** per detected tooth, as traced (not idealized). axisDeg: long axis vs the facial-midline direction after roll correction (+ = incisal end leans toward the image right); null when the mask is too round to tell. */
  traced: { fdi: number; name: string; wMm: number; hMm: number | null; wh: number | null; axisDeg: number | null; axisSpreadDeg?: number; axisHow?: string;
    /** set when a crown height WAS measured and then withheld, with the reason in a dentist's terms: a rejected
     * margin is not a margin that was never found, and the two send the dentist to different places */
    heightWithheld?: string | null;
    /** true when no gum margin was placed at this tooth's neck, so no crown height exists for it */
    heightNotPlaced?: boolean;
    /** true when a margin was placed but the gum line as a whole was found on too few teeth to be trusted, so the height is not used */
    heightNoGumLine?: boolean }[];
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
  /** how many outlines are detected teeth and how many are inferred from the arch model */
  counts: { detected: number; inferred: number };
  /** THE COUNT GATE: one object, computed here from the two lists below before anything is named, that every surface reads */
  count: ToothCount;
  /**
   * Slots where a contour was found but the identity gate (toothNameGate.ts) could not confirm it as the tooth that position
   * implies. Nothing is named there and no width is taken from that contour. A tooth dropped from `traced` can no longer be
   * named by the existing list functions, so the refusal carries its own record: the report names the slot instead of leaving
   * a hole in its list, and the numbers behind the refusal travel with it so the sentence can print its own denominators.
   */
  unresolved: { fdi: number; side: "R" | "L"; name: string; code: "overlap" | "width" | "overlap_and_width"; widthPx: number; refPx: number; widthShare: number; overlapPx: number; overlapWith: number | null; overlapShare: number }[];
  /** the span of the six detected front teeth, the smile width, in pixels and in millimetres: the fallback reference's denominator */
  spanPx: number; spanMm: number;
  /** which reference anchored the central width: the two detected centrals, or the smile width when the 0.85u-1.2u band rejected them */
  widthAnchor: "central_average" | "smile_width_fallback";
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

/**
 * Lip and mucosa read redder than enamel on the score r - (g + b) / 2, but the LEVEL is not constant: on the clinical sample the
 * enamel itself scores about 90 (warm light) and the lip about 140, while on the full-face capture the enamel scores about 40. An
 * absolute cut therefore either misses the lip on a warm frame or eats the tooth on a cool one, which is what the first version of
 * this clip did: it clipped nothing on the sample, because every column read red from top to bottom.
 *
 * So the rule is relative to each column's own tooth: the median score of the column's masked rows is its enamel level, and rows
 * above that level by LIP_STEP are lip. Measured separation on the sample is about 50 score units (enamel ~90, lip ~143), so 40
 * sits inside it, above the 28-unit shading seen inside one tooth and below the lip step.
 */
export const LIP_STEP = 40;
/** A run of this many consecutive lip rows reaching the mask's bottom edge is a lip lobe, not one warm pixel. */
export const LIP_RUN_PX = 2;

const redness = (d: Uint8ClampedArray, k: number) => d[k * 4] - (d[k * 4 + 1] + d[k * 4 + 2]) / 2;

/**
 * Clip a tooth mask at its own incisal edge, where the enamel meets lip or shadow. The finder's mask can run down off the biting
 * edge onto the lower lip, and a contour traced from it puts a lobe of lip at the bottom of the tooth: the shape moments then
 * describe the lip, and the "incisal band" below is lip. Done here, at the mask, so nothing downstream can be handed the
 * unclipped version.
 *
 * Per column, the consecutive rows that read lip and reach the mask's bottom are cleared. A column with no such run, or one whose
 * run reaches the top of the mask (no enamel-to-lip edge to find there), is left alone: a guessed edge is the defect this removes.
 * The rule never consults the drawn crown, so the traced outline cannot be made to agree with the proposal by construction.
 */
export function clipIncisalLip<T extends { data: Uint8ClampedArray; width: number; height: number }>(
  mask: T,
  src?: { data: Uint8ClampedArray; width: number; height: number } | null,
  ox = 0,
  oy = 0,
): T {
  const w = mask.width, h = mask.height, data = new Uint8ClampedArray(mask.data);
  // The mask's own colour is not evidence where the mask was filled: the fill copies the nearest own pixel's colour, so a lobe of
  // lip inside the mask carries tooth-like RGB. When the photograph is supplied the score is read from the photograph at the
  // pixel's own coordinates, and only the alpha (which pixels belong to the tooth) comes from the mask.
  const at = (x: number, y: number) => {
    if (src) {
      const gx = ox + x, gy = oy + y;
      if (gx >= 0 && gy >= 0 && gx < src.width && gy < src.height) return redness(src.data, gy * src.width + gx);
    }
    return redness(data, y * w + x);
  };
  const colRed: number[] = [];
  for (let x = 0; x < w; x++) {
    let last = -1;
    colRed.length = 0;
    for (let y = 0; y < h; y++) if (data[(y * w + x) * 4 + 3] > 40) { last = y; colRed.push(at(x, y)); }
    if (last < 0 || colRed.length < 4) continue;
    const sorted = [...colRed].sort((a, b) => a - b);
    const enamel = sorted[sorted.length >> 1]; // this column's own median: the tooth's level here
    const lip = enamel + LIP_STEP;
    let run = 0, y = last;
    while (y >= 0 && data[(y * w + x) * 4 + 3] > 40 && at(x, y) > lip) { run++; y--; }
    if (run < LIP_RUN_PX) continue;
    // The run has to end at enamel inside this column, or the column has no edge to find and is left whole.
    if (y < 0 || data[(y * w + x) * 4 + 3] <= 40 || at(x, y) > lip) continue;
    for (let yy = last - run + 1; yy <= last; yy++) data[(yy * w + x) * 4 + 3] = 0;
  }
  // Built field by field, not spread: an ImageData keeps width and height on its prototype, so a spread would hand back an object
  // with no dimensions and maskContour would silently trace nothing. The unit test reproduces that shape with getters.
  return { data, width: w, height: h } as T;
}

/**
 * Erosion of each kept mask, in PHOTO pixels, applied to the mask before it is traced into an outline.
 *
 * The rule is segmentation's (86633c3 on dsd/prelabel-loop): a fixed erosion of each kept mask before tracing, which on his ten
 * annotated frames moved the share of his boundary we land within 3 px of from 0.269 to 0.893, median IoU 0.800 to 0.900,
 * median signed distance +3.94 px to +0.17 px, and usable references from 24 to 26 of which two are marginal; the known cost is
 * that four teeth end 1 to 2.6 px inside his ink, worst case 0621ea73 fdi 17.
 *
 * THE NUMBER IS 4 AT A 1280 LONG SIDE AND NOT A CONSTANT AT OTHER SIZES. The tool measured it, it did not reason it: re-running
 * the same ten frames at a 640 long side re-fits the radius at 3.0 px, which is neither the 4.0 a fixed photo-pixel bias gives
 * nor the 2.0 a fixed mask-head bias gives. Over the range tested the bias follows (long side / 1280) ^ 0.4, which reproduces
 * both points. Two points and a fitted exponent are not a law: outside 640 to 1280 this is extrapolation, so a photograph at
 * another size should be re-fitted against ink rather than trusted. maskErodePx applies that rule; the seam below uses it.
 */
export const EROSION_PX_AT_1280 = 4;

/**
 * How far INSIDE the mask boundary this tracer draws the outline, in photo pixels, measured rather than assumed.
 *
 * The tracer smooths twice with Chaikin after RDP, and Chaikin moves every vertex a quarter of the way to its neighbour, which
 * pulls a closed curve inward. Measured against an exact boundary (the unit segments between mask and background pixels, sampled
 * at 0.1 px) on the pack's 102 traceable masks, the outline sits 0.53 px inside the mask boundary before any erosion and 0.57 px
 * inside it after a 4 px erosion; on synthetic disks of radius 20, 30 and 45 px it sits 0.45, 0.69 and 0.89 px inside, and a
 * square keeps its flats and loses 0.25 to 0.38 px at its corners. So the pull is about half a pixel and it is the tracer's own,
 * not the photograph's.
 *
 * It is subtracted from the erosion, because the two add up: eroding the mask by r and then tracing moves the drawn line r + pull
 * inside the mask edge, while the tool's tracer draws on the mask edge it was given. Correcting the mask alone leaves the tracer
 * to move the result again, which is what put the app's outlines about half a pixel inside the tool's.
 */
export const TRACER_PULL_PX = 0.55;

/**
 * How much LESS erosion to apply so the DRAWN line lands where the mask bias puts it. Measured, and it is not the pull itself.
 *
 * The drawn outline does not move pixel for pixel with the radius: eroding a mask by a radius and tracing it gives, on the pack's
 * masks, an outline that sits 3.24, 3.47, 3.81 and 4.18 px inside the raw mask boundary at radii 3.0, 3.25 to 3.6, 3.7 to 3.8, and
 * 4.0. The steps are plateaus because a mask on a pixel grid only changes at certain radii, so the drawn line jumps rather than
 * slides, and no radius puts it exactly 4 px in. The nearest plateau to the 4 px the bias asks for is 3.81 px, from a radius of
 * 3.7 to 3.8, which is 0.19 px short against 0.18 px over for a radius of 4.
 *
 * The ink settles it, and agrees with the plateau: at a radius of 3.7 to 3.8 the app's outlines land at median signed distance
 * +0.18 px, median share within 3 px 0.919 and median IoU 0.905 against the tool's +0.17, 0.893 and 0.900, where a radius of 4
 * gives -0.30, 0.851 and 0.906. So the correction is 0.25 px: 4.0 minus 0.25 is inside the plateau, and subtracting the whole
 * measured pull instead (0.55, giving 3.45) overshoots to +0.72 px outside his ink, because the pull enters the drawn line
 * through that step response rather than one for one.
 */
export const EROSION_PULL_CORRECTION_PX = 0.25;

export function maskErodePx(photoLongSide: number): number {
  if (!(photoLongSide > 0)) return 0;
  const bias = EROSION_PX_AT_1280 * Math.pow(photoLongSide / 1280, 0.4);
  return Math.max(0, Math.round((bias - EROSION_PULL_CORRECTION_PX) * 20) / 20);
}

/** Exact squared Euclidean distance from each pixel to the nearest zero in a row, by the lower envelope of parabolas
 *  (Felzenszwalb-Huttenlocher). Exact rather than a chamfer approximation, so a 4 px erosion really is 4 px. */
function edt1d(f: Float64Array, n: number, v: Int32Array, z: Float64Array, out: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}

/**
 * One mask shrunk by `px` of its own pixels. The tracer reads alpha > 40, so the result carries alpha 0 or 255 and keeps RGB; a
 * pixel survives only where its exact distance to the nearest background pixel is greater than `px`. The crop's edge counts as
 * background, so a mask that runs off its own box is eroded there too (the same border a standalone erosion gets).
 */
export function erodeMaskPx<T extends { data: Uint8ClampedArray | number[]; width: number; height: number }>(img: T, px: number): T {
  const w = img.width, h = img.height;
  // Built field by field, like tightMask's result: an ImageData keeps width and height on its prototype, so a spread would hand
  // back an object with no dimensions and the tracer would silently trace nothing.
  if (!(px > 0) || !w || !h) return { data: new Uint8ClampedArray(img.data), width: w, height: h } as T;
  const W = w + 2, H = h + 2, INF = 1e12;
  const grid = new Float64Array(W * H);
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) grid[y * W + x] = img.data[((y - 1) * w + (x - 1)) * 4 + 3] > 40 ? INF : 0;
  const L = Math.max(W, H), row = new Float64Array(L), out = new Float64Array(L), z = new Float64Array(L + 1);
  const v = new Int32Array(L + 1);
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) row[x] = grid[y * W + x]; edt1d(row, W, v, z, out); for (let x = 0; x < W; x++) grid[y * W + x] = out[x]; }
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) row[y] = grid[y * W + x]; edt1d(row, H, v, z, out); for (let y = 0; y < H; y++) grid[y * W + x] = out[y]; }
  const data = new Uint8ClampedArray(img.data);
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) data[((y - 1) * w + (x - 1)) * 4 + 3] = Math.sqrt(grid[y * W + x]) > px ? 255 : 0;
  return { data, width: w, height: h } as T;
}

/** What a mask came in: how many pieces were dropped, how big they were, and whether that is more than a fragment. */
export interface MaskFragments {
  /** how many pieces besides the kept one were dropped */
  dropped: number;
  /** their total area, in mask pixels */
  droppedArea: number;
  /** the area of the piece the outline was traced from */
  keptArea: number;
  /** the dropped pieces together are more than a tenth of the kept one: the mask may be one tooth in pieces, and an outline
   *  from one piece must not read as the whole crown */
  fragmented: boolean;
}

/** A mask's connected pieces, 4-connectivity on the same alpha > 40 the tracer reads. */
function maskPieces(img: { data: Uint8ClampedArray | number[]; width: number; height: number }): { label: Int32Array; areas: number[] } {
  const w = img.width, h = img.height, label = new Int32Array(w * h).fill(-1), areas: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (label[i] >= 0 || img.data[i * 4 + 3] <= 40) continue;
    const id = areas.length;
    let area = 0;
    label[i] = id; stack.push(i);
    while (stack.length) {
      const p = stack.pop()!; area++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && label[p - 1] < 0 && img.data[(p - 1) * 4 + 3] > 40) { label[p - 1] = id; stack.push(p - 1); }
      if (x + 1 < w && label[p + 1] < 0 && img.data[(p + 1) * 4 + 3] > 40) { label[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && label[p - w] < 0 && img.data[(p - w) * 4 + 3] > 40) { label[p - w] = id; stack.push(p - w); }
      if (y + 1 < h && label[p + w] < 0 && img.data[(p + w) * 4 + 3] > 40) { label[p + w] = id; stack.push(p + w); }
    }
    areas.push(area);
  }
  return { label, areas };
}

/**
 * The mask the outline is traced from: its LARGEST piece, with the pieces that were dropped counted rather than forgotten.
 *
 * The tracer walks one boundary from one seed pixel, so it always traces exactly one piece and it used to trace whichever piece
 * happened to start first in reading order. A two-pixel speck above the tooth therefore took the trace, produced a two-point path,
 * and the whole mask was refused: a tooth with a mask and no outline, and nothing said why. That is the failure this replaces.
 *
 * One rule and no size floor: keep the largest piece by area, count the rest. Whether what was dropped matters is a second,
 * separate fact and is carried with it, because a mask that is genuinely one tooth in two halves must not hand the dentist a
 * half-outline that looks like the whole crown. The pieces are not stitched back together: that would invent a boundary.
 */
export function largestPiece(img: { data: Uint8ClampedArray | number[]; width: number; height: number }, fragments?: MaskFragments | null): { img: { data: Uint8ClampedArray | number[]; width: number; height: number }; fragments: MaskFragments | null } {
  const { label, areas } = maskPieces(img);
  if (areas.length <= 1) return { img, fragments: fragments ?? null };
  let best = 0;
  for (let i = 1; i < areas.length; i++) if (areas[i] > areas[best]) best = i;
  const kept = areas[best];
  const dropped = areas.length - 1;
  const droppedArea = areas.reduce((a, v, i) => a + (i === best ? 0 : v), 0);
  const data = new Uint8ClampedArray(img.data);
  for (let i = 0; i < label.length; i++) if (label[i] !== best) data[i * 4 + 3] = 0;
  return { img: { data, width: img.width, height: img.height }, fragments: { dropped, droppedArea, keptArea: kept, fragmented: droppedArea > 0.1 * kept } };
}

/**
 * The outline of one kept mask, traced after the mask has been eroded by `erodePx` photo pixels.
 *
 * This is the seam the rule belongs at: erosion on the mask, before tracing, so the outline that reaches the editor is the eroded
 * one and nothing downstream has to remember that a mask was shrunk. The full erosion is used when the mask survives it; when it
 * does not, the largest smaller radius that still traces is used, down to none, so a small tooth keeps an outline and its record
 * says the radius its outline really came from instead of the one that was asked for.
 *
 * It also says what it did with the mask: which pieces were dropped, and, when nothing could be traced, why - so a tooth with a
 * mask and no outline is never quiet.
 */
export function traceMask(img: { data: Uint8ClampedArray | number[]; width: number; height: number } | undefined | null, ox: number, oy: number, erodePx: number): { poly: P2[] | null; erosionPx: number; fragments: MaskFragments | null; refused: string | null } {
  if (!img || !img.width || !img.height) return { poly: null, erosionPx: 0, fragments: null, refused: "there was no mask to trace" };
  const { img: kept, fragments } = largestPiece(img);
  let lit = 0;
  for (let i = 3; i < kept.data.length; i += 4) if (kept.data[i] > 40) lit++;
  if (lit < 40) return { poly: null, erosionPx: 0, fragments, refused: `the mask has ${lit} px, under the ${40} px the tracer needs` };
  // Half-pixel steps: the radius carries the tracer's pull correction, so it is not a whole number, and a mask too small for the
  // full radius still traces at the largest radius it survives.
  const want = Math.max(0, erodePx);
  const steps = Math.floor(want / 0.5);
  for (let i = 0; i <= steps; i++) {
    const px = Math.round((want - i * 0.5) * 100) / 100;
    const poly = maskContour(erodeMaskPx(kept, px), ox, oy);
    if (poly) return { poly, erosionPx: px, fragments, refused: null };
  }
  const poly = maskContour(kept, ox, oy);
  return { poly, erosionPx: 0, fragments, refused: poly ? null : "the mask has no closed boundary the tracer can follow" };
}


/** Mask used for the outline: the tooth's own pixels when they cover most of the filled shape (tighter to the crown), else the filled shape minus neighbours' pixels. */
export function tightMask(t: { bx: number; by: number; bw: number; bh: number; full?: ImageData; own?: ImageData }, all: { bx: number; by: number; bw: number; bh: number; own?: ImageData }[], src?: { data: Uint8ClampedArray; width: number; height: number } | null, ox0 = 0, oy0 = 0): ImageData | undefined {
  const ex = exclusiveFull(t, all);
  // The mask lives in the crop frame, so the photograph is read at the crop origin plus the tooth box plus the mask pixel.
  const clip = (m: ImageData) => clipIncisalLip(m, src, ox0 + t.bx, oy0 + t.by);
  if (!t.own || !t.full) return ex ? clip(ex) : ex;
  let a = 0, b = 0;
  for (let i = 3; i < t.own.data.length; i += 4) if (t.own.data[i] > 127) a++;
  for (let i = 3; i < t.full.data.length; i += 4) if (t.full.data[i] > 127) b++;
  // The clip runs on a copy: `own` belongs to the engine and other consumers read it unclipped. One clip, at the one place the
  // outline's mask is chosen, so no downstream reader can pick up the lip.
  const chosen = b > 0 && a / b >= 0.9 ? t.own : ex;
  return chosen ? clip(chosen) : chosen;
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

/** RED proportion 75%: each tooth is 75% of the apparent width of the one nearer the midline (canine, lateral, central). A teaching choice, not a measured norm. */
const GOLD = [0.5625, 0.75, 1];
/** Selectable width-ratio sets (canine, lateral, central, each relative to the central). Default stays RED 75%. */
export type RatioSetId = "red75" | "red80" | "photo70";
export const RATIO_SETS: Record<RatioSetId, { label: string; r: [number, number, number]; basis: string }> = {
  red75: { label: "RED 75% (default)", r: [0.5625, 0.75, 1], basis: "Teaching norm: each tooth is 75% of the apparent width of the one nearer the midline. Not met by measured teeth in 384 subjects (Sci Rep 2019, https://www.nature.com/articles/s41598-018-36770-w)." },
  red80: { label: "RED 80%", r: [0.64, 0.8, 1], basis: "Teaching norm, wider side teeth. Compared with 70% and golden in a Thai photo study of 140 adults, where satisfaction did not differ (P=0.054; https://pmc.ncbi.nlm.nih.gov/articles/PMC6797460/)." },
  photo70: { label: "Photo-measured about 0.70 / 0.75", r: [0.525, 0.7, 1], basis: "Perceived frontal widths: lateral to central 0.67 in men and 0.70 in women, canine to lateral 0.74 and 0.71 (South Indian, n=240, https://pmc.ncbi.nlm.nih.gov/articles/PMC4589712/); lateral to central 0.72 and canine to lateral 0.80 (Thai, n=140, PMC6797460). Our own rounding: lateral 0.70, canine 0.75 of the lateral, so 0.525 of the central. Populations differ; Egyptian norms not found." },
};
const NAMES = ["Canine", "Lateral", "Central"];
/** Which autoDesign call a print belongs to: the panel path calls it more than once, and identical lines in a dump read as
 * one call repeated rather than several calls. */
let fateCall = 0;

let curFit: "own" | "ideal" = (() => { try { return localStorage.getItem("designFit") === "own" ? "own" : "ideal"; } catch { return "ideal"; } })();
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
export function autoDesign(inp: ScreenInput, photo?: HTMLCanvasElement | null, calMm?: number, ratioSet: RatioSetId = "red75", fit: "own" | "ideal" = curFit): AutoDesign | null {
  // One read of the photograph, in the frame the masks live in: the incisal clip measures its edge on real pixels, never on the
  // colour a filled mask carries.
  const photoPx = (() => {
    try { return photo ? photo.getContext("2d")!.getImageData(0, 0, photo.width, photo.height) : null; } catch { return null; }
  })();
  // The erosion radius for this photograph, from its own long side: one value for the whole frame, used at every mask seam below.
  const erodePx = maskErodePx(photo ? Math.max(photo.width, photo.height) : 0);
  const GOLD = RATIO_SETS[ratioSet].r;
  // What happened to each box the frame handed over, keyed by the box object and written at the branch that decides it,
  // nowhere else. `also` carries a second recorded fate when a path drew a box the ladder never slotted, so the print names
  // both instead of letting the last writer win silently.
  const fateOf = new Map<unknown, { fate: string; also?: string }>();
  const noteFate = (t: unknown, fate: string) => {
    const prev = fateOf.get(t);
    if (!prev) { fateOf.set(t, { fate }); return; }
    if (prev.fate === fate) return;
    fateOf.set(t, { fate, also: prev.fate });
  };
  const up = inp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  // the row filter is a decision, so the boxes it removes are recorded here rather than inferred from their absence later
  for (const t of inp.teeth) if (!t.incisalDown) noteFate(t, "lower row (not measured)");
  lastRefusal = "";
  if (up.length < 3) { lastRefusal = `Only ${up.length} upper teeth were found.`; return null; }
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
  const sel = [...up].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 6).sort((a, b) => a.cx - b.cx);
  const span = sel[sel.length - 1].bx + sel[sel.length - 1].bw - sel[0].bx;
  const S = sel.length >= 6 ? span : (span * 6) / sel.length;
  const spanBasis = sel.length >= 6 ? "width of the 6 detected front teeth" : `estimated from ${sel.length} detected teeth, scaled to 6`;
  const u = S / (2 * (GOLD[0] + GOLD[1] + GOLD[2]));
  // anchor the central width on the two detected centrals when both are there and plausible against the smile-width estimate; the other widths follow by ratio
  const cenDet = [...sel].sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX)).slice(0, 2);
  const cMeas = cenDet.length === 2 ? (cenDet[0].bw + cenDet[1].bw) / 2 : 0;
  const cAnch = cMeas >= 0.85 * u && cMeas <= 1.2 * u ? cMeas : u;
  const W = [GOLD[0] * cAnch, GOLD[1] * cAnch, GOLD[2] * cAnch]; // canine, lateral, central
  const cW = W[2];
  const widthBasis = cAnch === u ? "central width from the smile width" : "central width from the two detected centrals";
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
  const edgeAt = (a: number) => cf.c0 + cf.c1 * a + cf.c2 * a * a;
  const edgeCurve: P2[] = []; for (let j = 0; j <= 40; j++) { const a = -(xk + W[0] / 2) * 1.0 + (j / 40) * 2 * (xk + W[0] / 2); edgeCurve.push(to(a, edgeAt(a))); }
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
  const correctionsFdi: number[] = [];
  const lenCorr: { fdi: number; text: string }[] = []; // crown-length lines are kept only when the real gum margin was found on at least 4 teeth
  const traced: AutoDesign["traced"] = [];
  const unresolved: AutoDesign["unresolved"] = [];
  const tolMm = Math.max(0.5, (sc.errPct / 100) * 8.5 * 0.5); // do not list a change smaller than half the scale error of a central width
  let fitted = 0, nGumFound = 0, nLenSkipped = 0;
  // The detections on each side, nearest the midline first. Hoisted out of the loop because the identity gate compares a
  // contour with the contour at the neighbouring slot, including the central on the other side of the midline.
  const mineOf = (sd: "R" | "L") => sel.filter((t) => (sd === "R" ? x0 + t.cx < midX : x0 + t.cx >= midX)).sort((a, b) => Math.abs(x0 + a.cx - midX) - Math.abs(x0 + b.cx - midX));
  const mineBySide = { R: mineOf("R"), L: mineOf("L") };
  // The ladder only ever looks at the three nearest the midline on each side. That is a decision taken here, so the boxes
  // it leaves out are recorded here: a box outside that set is not examined by the ladder, and the print says so from this
  // record rather than from a box having no other fate.
  {
    const slotted = new Set<unknown>();
    for (const side of ["R", "L"] as const) mineBySide[side].slice(0, 3).forEach((t) => slotted.add(t));
    for (const t of up) if (!slotted.has(t)) noteFate(t, "no slot (not one of the three nearest the midline on its side)");
  }
  for (const side of ["R", "L"] as const) {
    const sgn = side === "R" ? -1 : 1; // patient's right is image left
    let off = 0, lastOut = 0;
    const mine = mineBySide[side];
    for (let i = 2; i >= 0; i--) {
      const slot = 2 - i; // 0 central, 1 lateral, 2 canine
      const det = mine[slot];
      // Own fit: this tooth's own detected width replaces the ladder width when it is plausible (within 40% of the ladder width, else a merged or failed mask and the ladder width is used), and the tooth sits where its own mask is.
      const ownW = fit === "own" && det && Math.abs(det.bw - W[i]) / W[i] <= 0.4 ? det.bw : null;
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
      let topB = i === 1 ? -Hc + zenLat : -Hc; let fitGum = false; let heightCapped = false; let realGum: { p: P2; b: number } | null = null;
      if (det && photo) {
        const gy0 = gingivalTop(photo, x0 + det.bx, det.bw, y0 + det.by, det.bh);
        if (gy0 !== null && gy0 >= y0 + det.by - 0.02 * det.bh && gy0 <= y0 + det.by + 0.4 * det.bh) {
          const dx = x0 + det.cx - midX, bb0 = -dx * sn + (gy0 - edgeY) * cs; // real gum level in plane coordinates
          const hh = edgeB - bb0;
          if (hh >= 0.6 * Hc && hh <= 1.15 * Hc) { fitGum = true; realGum = { p: { x: x0 + det.cx, y: gy0 }, b: bb0 }; }
        }
      }
      // No real gum line found for this tooth: the lip covers the neck, so the crown is only partly visible. Draw the visible part (top = detected top of the tooth, never above the ideal top), not a full ideal-height arch floating over lip and gum.
      // Cap at the visible top only with positive evidence of coverage: the photo was searched for a gum line and none was found.
      // With no photo there is no evidence the lip covers the neck, so keep the ideal full height (pinned anatomical proportions).
      if (det && photo && !fitGum) {
        const dxv = x0 + det.cx - midX, vTop = -dxv * sn + (y0 + det.by - edgeY) * cs;
        if (vTop > topB && vTop < edgeB - 0.25 * Hc) { topB = vTop; heightCapped = true; }
      }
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
      // THE POSITION THIS SLOT IMPLIES, which is a position and not yet a name. The contour in this slot carries this FDI only
      // when the identity gate below confirms it could be the tooth the position implies. It used to be assigned here outright,
      // which on clinical-sample named a 101 px contour "22" and printed the name while the panel refused to draw the tooth.
      // The design proposal below keeps the positional number, because the design is about positions; the traced row, its width
      // and its corrections exist only where the contour earns the name.
      const slotFdi = (side === "R" ? 10 : 20) + slot + 1;
      const h = edgeB - topB, hIdeal = edgeB - (i === 1 ? -Hc + zenLat : -Hc);
      // THE EROSION HAPPENS HERE, on the mask and before it is traced, so the outline that reaches the editor is the eroded one.
      // traceMask reports the radius it actually used, which is what the tooth carries.
      const realTrace = det ? traceMask(tightMask(det as never, inp.teeth as never, photoPx, x0, y0), x0 + det.bx, y0 + det.by, erodePx) : null;
      const realPoly = realTrace?.poly ?? null;
      // M10: long axis vs the facial-midline direction, in the roll-corrected plane frame.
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
          // THE SIGN THE DENTIST READS, and it is the OPPOSITE of the angle of the up-pointing axis. planeDeg is given the
          // direction from the centroid toward the cervical end (the estimators below all flip the axis to point up), and
          // atan2(aa, -ab) is positive when that up end leans image-right, which is the incisal end leaning image-LEFT. Both
          // the doc on the traced row and the sentence the studio prints say positive = the biting edge leans image right, so
          // the angle of the up axis is negated here. The drawing keeps the un-negated rotation (crownShape.ts tiltDeg), which
          // is why a crown drawn leaning right and this number must not be compared without that negation in mind.
          const planeDeg = (ux: number, uy: number) => {
            const aa = ux * cs + uy * sn, ab = -ux * sn + uy * cs; // canvas -> plane frame, same as below
            return -Math.atan2(aa, -ab) * 180 / Math.PI;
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
      // ---- THE IDENTITY GATE. Two tests, both from what is already in scope here: the contour may not share more than the
      // contact tolerance of the narrower crown's span with a neighbour, and its own measured width must be plausible for this
      // slot against the reference ratios. It is a refusal on a name, never a new measurement: no number on the page moves.
      // CLAUSE 5, IN TWO PARTS. The number that can reach a page is the component's own extent (det.mw) and nothing else: det.bw
      // carries about three pixels of crop margin per side because the same box is the crop for the convex fill (smileEngine.ts),
      // so it is not a measurement of a crown, and a detection with no extent has no width to print.
      const measuredPx = det?.mw ?? 0;
      // The identity gate is not a measurement and is not printed as one: it asks whether two BOXES collide (a share, in which
      // the crop margin cancels) and whether a span is plausible for the slot. It keeps reading the span it was given.
      const gateSpanPx = det ? (det.mw ?? det.bw) : 0;
      // No component extent means no width: a zero would print as a measurement of nothing, and the gate cannot judge a span it
      // was not given. The crop box is never the fallback.
      const gate = det
        ? nameGate({
            slotFdi,
            widthPx: gateSpanPx,
            refPx: W[i],
            span: { x0: det.bx, x1: det.bx + det.bw },
            neighbours: (() => {
              const out: GateNeighbour[] = [];
              const add = (t: typeof det, fdi: number) => { if (t) out.push({ slotFdi: fdi, span: { x0: t.bx, x1: t.bx + t.bw } }); };
              if (slot > 0) add(mine[slot - 1], slotFdi - 1);
              if (slot < 2) add(mine[slot + 1], slotFdi + 1);
              if (slot === 0) add(mineBySide[side === "R" ? "L" : "R"][0], (side === "R" ? 20 : 10) + 1);
              return out;
            })(),
          })
        : null;
      if (gate && !gate.ok) {
        unresolved.push({ fdi: slotFdi, side, name: `${NAMES[i]} ${side}`, code: gate.code, widthPx: gateSpanPx, refPx: W[i], widthShare: gate.widthShare, overlapPx: gate.overlapPx, overlapWith: gate.overlapWith, overlapShare: gate.overlapShare });
        noteFate(det, `dropped: ${gate.code}`);
      }
      teeth.push({ boxed: !!det, real: realPoly ?? undefined, erosionPx: realTrace?.erosionPx, maskFragments: realTrace?.fragments ?? undefined, outlineRefusedWhy: realTrace?.refused ?? undefined, modShiftPx, modDxPx, modDyPx, modWidthPct, name: `${NAMES[i]} ${side}`, fdi: slotFdi, side, poly, zenith: zenithPt, edge: to(m, edgeB), widthRel: w / cW, wh: w / h, source: mine[slot] ? "fit" : "ratio", wMm: w * mmPerPx, hMm: h * mmPerPx, heightFrom: heightCapped ? "visible part only" : "ideal (width / 0.78)", gumReal: realGum ? realGum.p : undefined, gumDeltaMm: realGum ? (realGum.b - topB) * mmPerPx : undefined });
      if (!det) continue;
      fitted++;
      // The measured width, not the crop box: det.bw carries three pixels of crop margin on each side because the same box
      // is the crop for the convex fill (smileEngine.ts). det.mw is the component's own extent. Falling back to bw keeps a
      // caller that predates the field working, and that fallback is the only path where the margin is still in the number.
      // Read above as well, because the identity gate has to see the same number this row prints.
      const dwPx = measuredPx;
      if (gate && !gate.ok) continue; // the contour is not this tooth: no name, no width, no correction from it
      // A traced row IS a measurement, so it needs a contour. This row was pushed for every detection that passed the name
      // gate, with no test of realPoly, so a tooth whose outline never traced still printed a width taken from its box.
      if (!(measuredPx > 0) || !realPoly || realPoly.length < 3) continue;
      const fdi = slotFdi;
      const dw = dwPx * mmPerPx;
      const tr: AutoDesign["traced"][number] = { fdi, name: NAMES[i], wMm: dw, hMm: null, wh: null, axisDeg, axisSpreadDeg, axisHow };
      traced.push(tr);
      noteFate(det, `named ${fdi}`);
      const nm = `${NAMES[i].toLowerCase()} ${fdi}`;
      if (Math.abs(dw - W[i] * mmPerPx) >= tolMm) { correctionsFdi.push(fdi); corrections.push(calibMm ? `${dw > W[i] * mmPerPx ? "Narrow" : "Widen"} ${nm} by about ${Math.abs(dw - W[i] * mmPerPx).toFixed(1)} mm (traced ${dw.toFixed(1)} mm, ideal ${(W[i] * mmPerPx).toFixed(1)} mm)` : `${dw > W[i] * mmPerPx ? "Narrow" : "Widen"} ${nm} by about ${Math.abs(dwPx - W[i]).toFixed(0)} px (traced ${dwPx.toFixed(0)} px, ideal ${W[i].toFixed(0)} px)`); }
      if (photo) {
        const gy = gingivalTop(photo, x0 + det.bx, det.bw, y0 + det.by, det.bh);
        if (gy !== null && gy >= y0 + det.by - 0.02 * det.bh && gy <= y0 + det.by + 0.4 * det.bh) {
          const hm = (y0 + det.by + det.bh - gy) * mmPerPx, hi = hIdeal * mmPerPx;
          tr.hMm = hm; tr.wh = dw / hm;
          const whm = dw / hm;
          // plausibility: a natural upper anterior crown has width/height of about 0.6 to 1.0 (papers, docs/research-2026-11.md).
          // Outside 0.5 to 1.15 the height and the ratio are withheld. A ratio outside the band is equally consistent
          // with a misread gum edge, a misread incisal edge or a wrong width, so the row says one of the two edges was
          // read on the wrong structure and does NOT claim which: the app cannot know that, and a stated cause would
          // send the dentist to the gum when the incisal edge is what moved.
          if (whm < 0.5 || whm > 1.15) {
            tr.hMm = null;
            tr.wh = null;
            tr.heightWithheld =
              `the gum margin at this tooth's neck was found, but the height it gives is out of proportion to the width of the same crown ` +
              `(width over height ${whm.toFixed(2)}, outside 0.5 to 1.15), which means one of the two edges bounding it was read on the wrong structure`;
            nLenSkipped++;
          }
          else if (Math.abs(hi - hm) >= tolMm) lenCorr.push({ fdi, text: calibMm ? `${hi > hm ? "Lengthen" : "Shorten"} ${nm} by about ${Math.abs(hi - hm).toFixed(1)} mm (traced crown ${hm.toFixed(1)} mm from the gum step, ideal ${hi.toFixed(1)} mm)` : `${hi > hm ? "Lengthen" : "Shorten"} ${nm} by about ${Math.abs(hi / mmPerPx - hm / mmPerPx).toFixed(0)} px (traced crown ${(hm / mmPerPx).toFixed(0)} px from the gum step, ideal ${(hi / mmPerPx).toFixed(0)} px)` });
        } else tr.heightNotPlaced = true;
      }
    }
  }
  if (nGumFound >= 4) for (const c of lenCorr) { corrections.push(c.text); correctionsFdi.push(c.fdi); } else {
    nLenSkipped += lenCorr.length;
    for (const c of lenCorr) { const tr = traced.find((q) => q.fdi === c.fdi); if (tr) tr.heightNoGumLine = true; }
  }
  {
    // Never draw teeth that were not found: with fewer than 4 detected teeth, or none detected on one side, the other side and the midline would be invented.
    const fitR = teeth.filter((t) => t.source === "fit" && t.side === "R").length, fitL = teeth.filter((t) => t.source === "fit" && t.side === "L").length;
    if (fitted < 4 || fitR < 1 || fitL < 1) {
      lastRefusal = `Only ${fitted} upper front teeth were found${fitR === 0 || fitL === 0 ? ", all on one side of the smile" : ""}. A design would have to invent the rest, so none is drawn.`;
      return null;
    }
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
  const ARCH_DRAW_VALIDATED = false;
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
  const extraAll = extraMasks.map((t) => traceMask((t as unknown as { full?: ImageData }).full, x0 + t.bx, y0 + t.by, erodePx).poly).filter((c): c is P2[] => !!c && c.length > 6);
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
      const c = traceMask((t as unknown as { full?: ImageData }).full, x0 + t.bx, y0 + t.by, erodePx).poly;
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
    const pairs = extraMasks.map((t) => { const r = traceMask(mk(t), x0 + t.bx, y0 + t.by, erodePx); return { t, c: r.poly, erosionPx: r.erosionPx, fragments: r.fragments, refused: r.refused }; })
      .filter((p): p is { t: (typeof extraMasks)[number]; c: P2[]; erosionPx: number; fragments: MaskFragments | null; refused: string | null } => !!p.c && p.c.length > 6);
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
      near.forEach(({ c, t, erosionPx, fragments }, k) => {
        const xs = c.map((q) => q.x), ys = c.map((q) => q.y);
        const x1 = Math.min(...xs), x2 = Math.max(...xs), yt = Math.min(...ys), yb = Math.max(...ys);
        const w = x2 - x1, h = yb - yt, cxp = (x1 + x2) / 2;
        const col = c.filter((q) => Math.abs(q.x - cxp) < Math.max(2, 0.12 * w));
        const edge = col.length ? Math.max(...col.map((q) => q.y)) : yb;
        const top = col.length ? Math.min(...col.map((q) => q.y)) : yt;
        noteFate(t, `extra Premolar ${side} ${(side === "R" ? 14 : 24) + k}`);
        teeth.push({ boxed: true, real: c, erosionPx, maskFragments: fragments ?? undefined, name: `Premolar ${side}`, fdi: (side === "R" ? 14 : 24) + k, side, poly: c, zenith: { x: cxp, y: top }, edge: { x: cxp, y: edge }, widthRel: w / cW, wh: w / h, source: "fit", wMm: w * mmPerPx, hMm: h * mmPerPx, heightFrom: "traced outline", extra: true });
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
        drawn: ARCH_DRAW_VALIDATED && onPhoto && !det && (j === 0 ? true : arch[arch.length - 1]?.drawn === true),
        detectedPx: det ? Math.round(det.w * 10) / 10 : undefined,
        detectedCenterPx: det ? Math.round((sgn2 > 0 ? midX + det.c : midX - det.c) * 10) / 10 : undefined,
        nearestDetPx: nearest === null ? undefined : Math.round(nearest * 10) / 10,
      });
      a0 = centerAbs + w0 / 2;
    }
  }
  const gum = teeth.map((t) => t.zenith);
  // smooth scallop: half-cosine between neighbouring zeniths, fixed papilla depth, no sharp valleys
  const depth = 0.22 * Hc;
  // the curve over every proposed tooth is kept for the old consumers; no surface that draws it uses it: they build their own from the drawn crowns (gumScallop.ts)
  const gumCurve: P2[] = scallopThrough(teeth.map((t) => t.zenith), depth);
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
  if (teeth.length >= 4) {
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
  // Box fate. Both this line and the samTeeth provenance line key each box by its ordinal in x (#1 is the leftmost box of
  // the row), because the two lines describe the same boxes with different extents: the provenance line prints the pass's
  // component box, this line prints the crop box the design is handed, so on the clinical frame #1 is x173-228 there and
  // x170-233 here, and the ordinal joins them only when both lines report the same count, which this line prints.
  // Coordinates here are canvas px (region offset added); the provenance line is canvas px as well.
  // Pass 2's boxes are NOT covered by this line: they reach the design by a separate path that prints no fate, so this line
  // is not the whole frame's accounting and must not be read as one.
  // "0 lower excluded" is not evidence that the row filter works: on a frame whose boxes are all upper row it prints 0
  // because it had nothing to exclude. A two-row frame, or a fixture with lower incisalDown boxes, is what tests that branch.
  // The per-box tally is bookkeeping and adds up by construction. The only things printed as FAILURE here are the two states
  // the code does not expect: a box arriving with no recorded fate, and a fate string no bucket recognises. Neither is
  // reachable today, and neither is allowed to be silent - a box that vanishes without a stated reason is the defect this
  // whole line exists to catch, so if the pre-pass ever changes it must shout rather than drop the box.
  {
    const ord = new Map<unknown, number>();
    up.forEach((t, i) => ord.set(t, i + 1));
    const bucket = (f: string) => (f.startsWith("named") ? "named" : f.startsWith("dropped") ? "dropped" : f.startsWith("extra") ? "extra" : f.startsWith("no slot") ? "noSlot" : f.startsWith("lower") ? "lower" : "bad");
    const cnt: Record<string, number> = { named: 0, dropped: 0, extra: 0, noSlot: 0, lower: 0 };
    const rows: string[] = [], fails: string[] = [];
    for (const t of inp.teeth) {
      const head = `#${ord.get(t) ?? "-"} x${Math.round(x0 + t.bx)}-${Math.round(x0 + t.bx + t.bw)} y${Math.round(y0 + t.by)}-${Math.round(y0 + t.by + t.bh)}`;
      // Every box in inp.teeth is recorded before the ladder runs (the lower row at the filter, everything else at the
      // candidate set), so neither branch below is reachable. They shout rather than drop the box, because a box that
      // vanishes without a stated reason is the defect this line exists to catch.
      const f = fateOf.get(t);
      if (!f) { fails.push(`${head} arrived with no recorded fate`); continue; }
      const b = bucket(f.fate);
      if (b === "bad") { fails.push(`${head} carries a fate no bucket recognises: "${f.fate}"`); continue; }
      cnt[b]++;
      rows.push(`${head} ${f.fate}${f.also ? ` (also recorded: ${f.also})` : ""}`);
    }
    // Invariants, not checks: named is written in the same iteration as the traced row, dropped in the same iteration as the
    // unresolved entry, so both equalities hold by construction. Printed because they document what the code guarantees and
    // let a reader see the counts agree, not because they can fail.
    const inv = `invariants: named ${cnt.named} = traced ${traced.length}, dropped ${cnt.dropped} = unresolved ${unresolved.length}`;
    fateCall++;
    perfLog(`box fate [call ${fateCall}]: ${inp.teeth.length} in (${up.length} upper measured, ${inp.teeth.length - up.length} lower excluded), ${cnt.named} named, ${cnt.dropped} dropped, ${cnt.extra} extra, ${cnt.noSlot} no slot, ${cnt.lower} lower row: ${inv}${fails.length ? `, ${fails.length} FAILURE` : ""}; ${rows.concat(fails.map((f) => `FAILURE: ${f}`)).join(" | ")}`);
  }
  return {
    extra: extraContours, spanPx: span, spanMm: span * mmPerPx, widthAnchor: cAnch === u ? "smile_width_fallback" : "central_average",
    teeth, gum, gumCurve, gumDepth: depth, edgeCurve: edgeCurveDrawn ?? edgeCurve, incBasis: incBasisDrawn, idealCurve, bbox, endSides: endSides(up, inp.region, inp.face?.mouthInner ?? null), mmPerPx, scaleTag: sc.tag, scaleErrPct: sc.errPct, angle: ang, origin, corrections, correctionsFdi, gumShown: nGumFound >= 4, lenSkipped: nLenSkipped, overlaps, arch, unresolved, counts: { detected: teeth.filter((t) => t.source === "fit").length + extraContours.length, inferred: arch.filter((a) => a.drawn).length }, count: countWithDbg(countTeeth({ teeth, traced, unresolved })), traced: traced.sort((a, b) => a.fdi - b.fdi), tracedPlane: lines.inc && lines.ipl ? lines.inc : null, modification,
    plane: [to(-half, 0), to(half, 0)],
    midline: [to(0, -Hc * 1.25), to(0, Hc * 0.35)],
    basis: { midline: midBasis, plane: planeBasis, span: spanBasis, nUsed: sel.length, fitted, ratio: 6 - fitted, arc: arcBasis, width: fit === "own" ? `Fitted mode: each outline uses that tooth's own detected width and position (a tooth whose width is more than 40% off the ladder is drawn from the ladder instead); ${widthBasis}` : widthBasis },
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
  const mes = (f: number) => -hw * (1 - tMes * Math.pow(f, 1.4)), dis = (f: number) => hw * (1 - tDis * Math.pow(f, 1.4));
  const P = (v: number, f: number) => to(dist(v), eb(v) - f * (edgeB - topB));
  const pts: P2[] = [];
  if (kind === "canine") {
    const tip = -0.06 * w; // cusp tip slightly mesial of centre
    pts.push(P(-hw * 0.98, 0.14), P(-hw * 0.5, 0.045), P(tip, 0), P(hw * 0.45, 0.07), P(hw * 0.98, 0.2));
  } else {
    pts.push(P(-hw + rMes, 0.0), P(-hw * 0.4, 0), P(0, 0), P(hw * 0.4, 0), P(hw - rDis, 0.0), P(hw - 0.12 * rDis, 0.0 + (rDis * 0.3) / h), P(hw, rDis / h));
  }
  for (const f of [0.3, 0.55, 0.78]) pts.push(P(dis(f), f));
  pts.push(P(zen + hw * 0.34, 0.97), P(zen, 1), P(zen - hw * 0.34, 0.97));
  for (const f of [0.78, 0.55, 0.3]) pts.push(P(mes(f), f));
  if (kind === "canine") pts.push(P(-hw * 1.0, 0.3 * 0.5));
  else pts.push(P(-hw, rMes / h), P(-hw + 0.1 * rMes, 0.3 * rMes / h));
  return pts;
}

/**
 * dsdReader.ts — where the two photo layers meet, at the landmark.
 *
 * The dentist's dsdPhoto.ts reads the photograph: contacts (M, D), the incisal edge (I), and a zenith (Z)
 * that on a real frame runs up through the face, because the top of a tooth-coloured region is not a gum
 * line. Our dsdMargin.ts measures the gingival margin in a* across the tooth's own columns and says how far
 * that row moves column to column.
 *
 * So this module takes M, D and I from his reader and Z from ours, and returns ONE record per tooth in
 * which every landmark carries its own sigma and its own evidence. His zenith is used only as a search
 * anchor for our margin, never as an answer: it is not a gum line and we do not print it as one.
 *
 * The gates stay gates. A landmark that passes carries how well it was measured; a landmark that fails is
 * absent, with the reason attached, rather than present with a plausible number.
 */
import type { ToothId, Observation, FaceObs, Scale } from "./dsdRules";
import { readPhoto, toLab, type Rgba, type PhotoReading, type PhotoOpts } from "./dsdPhoto";
import { measureMargin, measureIncisalEdge, type MarginMeasurement, type AStarSampler, type LSampler, type ToothWindow } from "./dsdMargin";
import { TOOTH_ORDER } from "./dsd3D";
import { checkCentralPair, measureTooth } from "./measurementGuards";
import { scaleFromAssumedCentral } from "./dsdRules";

export interface LandmarkReading {
  x: number;
  y: number;
  /** How far this landmark moves under plausible changes to the method, in px. Measured, never assumed. */
  sigmaPx: number;
  evidence: string;
  /** Which layer produced it: the photo reader's contact/edge work, or our a* margin measurement. */
  source: "PHOTO" | "MARGIN";
}

export interface MergedTooth {
  id: ToothId;
  M: LandmarkReading;
  D: LandmarkReading;
  /** null = the photograph does not establish the incisal edge, and the reason is in edgeNotes. */
  I: LandmarkReading | null;
  /** null = our margin gate refused this tooth, and the reason is in zRefusal. */
  Z: LandmarkReading | null;
  zRefusal?: string;
  widthPx: number;
  edgeCandidates: { y: number; strength: number; share: number }[];
  edgeNotes: string[];
  /** Which instrument placed this edge, and what the other one said. */
  edge: EdgeVerdict;
  /**
   * The lip and coverage test (measurementGuards.measureTooth). Absent means it could not run for want of the
   * mask rows, and the drawing must not claim it passed.
   */
  coverage?: { ok: boolean; reason?: string };
  margin: MarginMeasurement;
}

/**
 * The contact cross-check. His partition and our independent per-pair contact are two methods; where they
 * disagree beyond this amount the drawing says so instead of quietly picking one. Declared, not tuned: a
 * contact that moves by more than 5% of the tooth's width, or by more than 4 px on a small tooth.
 */
export const CROSS_CHECK = { maxFraction: 0.05, maxPx: 4 };

/**
 * Two independent measurements of the same edge. Declared agreement limit; beyond it the tooth is refused,
 * because the disagreement IS the finding and choosing between them would discard the only cross-check.
 *
 * The three cases, and they are different things:
 *   both measure and agree    -> draw, and print that two methods agreed, with the delta;
 *   both measure and disagree -> refuse the tooth, both numbers named;
 *   one measures, one refuses -> use the one that measured, name it, carry the other's refusal beside it.
 * That last case is NOT the banned fallback: a fallback to an inference is banned, a fallback between two
 * measurements is required, and the page says which instrument spoke.
 */
export const EDGE_AGREEMENT = { maxPx: 6 };

export interface EdgeVerdict {
  source: "BOTH_AGREE" | "PHOTO_ONLY" | "MARGIN_LAYER_ONLY" | "REFUSED_DISAGREE" | "NEITHER";
  y?: number;
  hisY?: number;
  ourY?: number;
  deltaPx?: number;
  note: string;
}

export interface CrossCheck {
  tooth: ToothId;
  hisPx: number;
  oursPx: number;
  deltaPx: number;
  limitPx: number;
  beyond: boolean;
}

export interface FrameReading {
  teeth: Partial<Record<ToothId, MergedTooth>>;
  photo: PhotoReading | null;
  warnings: string[];
  /** Set when the frame cannot be read at all. A refusal here is a result, not a fallback. */
  refused?: string;
  crossCheck: CrossCheck[];
}

/**
 * Read one photograph. `img` is the raw sRGB image the caller already has; nothing is decoded here.
 */
export function readFrame(
  img: Rgba,
  o: PhotoOpts & {
    /** Our detector's mask top per tooth, when the caller has it. Preferred over the frame band: our margin
     *  gate was calibrated on windows built from the mask, and a band-derived window is not the same window. */
    maskTops?: Partial<Record<ToothId, number>>;
    /** Our detector's mask bottom per tooth, same reason as maskTops. */
    maskBottoms?: Partial<Record<ToothId, number>>;
    /** Our own independent per-pair contact widths, for the cross-check. */
    ourWidths?: Partial<Record<ToothId, number | null>>;
    /**
     * The detector's mask spans per tooth ([y, xMin, xMax] per row), when the caller has them. Needed for the
     * lip and coverage refusals: without the actual mask rows there is no way to tell whether the lip covers
     * an end of the tooth, and this reader will not claim that test passed when it could not run.
     */
    maskSpans?: Partial<Record<ToothId, [number, number, number][]>>;
  } = {}
): FrameReading {
  // NO SILENT FALLBACK. Without a region known to contain the arch this reader would threshold the whole
  // photograph, which on the four wide frames of the five locks onto the beard and the lip. Refused by name.
  if (!o.region)
    return {
      teeth: {}, photo: null, crossCheck: [], warnings: [],
      refused:
        "no mask prior: this reader needs the detector's tooth masks to bound its search region, and without " +
        "them a whole-image threshold would find a tooth-coloured region that is not the arch. The frame is " +
        "refused rather than read on a guess.",
    };
  const photo = readPhoto(img, o);
  const lab = toLab(img);
  const w = img.w, h = img.h;
  const aStar: AStarSampler = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? undefined : lab.A[y * w + x]);
  const warnings = [...photo.warnings];
  // One frame-level tooth mask, rasterised from the detector's own spans, and the mouth region as the union
  // rectangle of those spans. Both declared: the region is the detector's mouth, not a guess.
  let mask: { w: number; h: number; data: Uint8Array } | undefined;
  let mouthRoi: { x: number; y: number }[] = [];
  if (o.maskSpans) {
    const data = new Uint8Array(w * h);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const id of TOOTH_ORDER) {
      const spans = o.maskSpans[id];
      if (!spans) continue;
      for (const [y, a, b] of spans) {
        if (y < 0 || y >= h) continue;
        for (let x = Math.max(0, a); x <= Math.min(w - 1, b); x++) data[y * w + x] = 1;
        x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
    if (Number.isFinite(x0)) {
      mask = { w, h, data };
      mouthRoi = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    }
  }
  const teeth: FrameReading["teeth"] = {};

  for (const id of TOOTH_ORDER) {
    const t = photo.teeth[id];
    if (!t) continue;
    const xFrom = Math.round(Math.min(t.M.x, t.D.x)) + 1;
    const xTo = Math.round(Math.max(t.M.x, t.D.x)) - 1;
    // The window: x from the two contacts (his, and good), y from the reader's frame-level tooth BAND and
    // the tooth's own incisal edge or lowest tooth pixel. His per-tooth zenith is NOT used as the anchor:
    // on a real frame it runs up through the face, and anchoring our search on it made our own gate fail on
    // teeth where it measures perfectly well from the band.
    const topY = Math.round(o.maskTops?.[id] ?? photo.diag.band[0]);
    const bottomY = Math.round(
      Math.min(h - 1, o.maskBottoms?.[id] ?? Math.max(t.lowestToothY, (t.I?.y ?? t.Z.y) + 4))
    );
    const win: ToothWindow = { topY, bottomY, xFrom, xTo, imageHeight: h, maskWidth: Math.max(1, xTo - xFrom + 1) };
    const margin = measureMargin(aStar, id, win);
    // Our own incisal edge, measured independently of his, so the two can be compared rather than merged.
    // OUR INCISAL GATE IS CALIBRATED IN THE 0-255 L SPACE (minContrast 25 L units), not on the 0-100 CIE
    // lightness that toLab returns. Feeding it 0-100 refuses every edge on every frame with a separation of
    // 12-24 "against a floor of 25". The conversion is here, once, and named.
    const L255 = 255 / 100;
    const lum: LSampler = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? undefined : lab.L[y * w + x] * L255);
    const inc = measureIncisalEdge(lum, id, { topY: bottomY, bottomY, xFrom, xTo, imageHeight: h });
    const hisEdgeY = t.I ? t.I.y : undefined;
    const ourEdgeY = inc.edgeY;
    let edge: EdgeVerdict;
    if (hisEdgeY !== undefined && ourEdgeY !== undefined) {
      const delta = hisEdgeY - ourEdgeY;
      edge = Math.abs(delta) <= EDGE_AGREEMENT.maxPx
        ? {
            source: "BOTH_AGREE", y: ourEdgeY, hisY: hisEdgeY, ourY: ourEdgeY, deltaPx: delta,
            note: `two independent methods agree within ${EDGE_AGREEMENT.maxPx} px: the photo reader at ${hisEdgeY.toFixed(1)} and our L-step at ${ourEdgeY.toFixed(1)}, a difference of ${delta.toFixed(1)} px`,
          }
        : {
            source: "REFUSED_DISAGREE", hisY: hisEdgeY, ourY: ourEdgeY, deltaPx: delta,
            note: `the two methods disagree beyond the declared ${EDGE_AGREEMENT.maxPx} px: the photo reader says ${hisEdgeY.toFixed(1)} and our L-step says ${ourEdgeY.toFixed(1)}, a difference of ${delta.toFixed(1)} px, so no edge is placed for this tooth`,
          };
    } else if (hisEdgeY !== undefined) {
      edge = {
        source: "PHOTO_ONLY", y: hisEdgeY, hisY: hisEdgeY,
        note: `placed by the photo reader at ${hisEdgeY.toFixed(1)}; our L-step refused this tooth (${inc.failure ?? "no edge"}: ${inc.detail})`,
      };
    } else if (ourEdgeY !== undefined) {
      edge = {
        source: "MARGIN_LAYER_ONLY", y: ourEdgeY, ourY: ourEdgeY,
        note: `placed by our L-step at ${ourEdgeY.toFixed(1)}; the photo reader refused this tooth (${t.edgeNotes[0] ?? "edge not established"})`,
      };
    } else {
      edge = {
        source: "NEITHER",
        note: `neither method established this edge: the photo reader says "${t.edgeNotes[0] ?? "not established"}" and our L-step says ${inc.failure ?? "no edge"} (${inc.detail})`,
      };
    }

    const M: LandmarkReading = { x: t.M.x, y: t.M.y, sigmaPx: t.M.sigmaPx, evidence: t.M.evidence, source: "PHOTO" };
    const D: LandmarkReading = { x: t.D.x, y: t.D.y, sigmaPx: t.D.sigmaPx, evidence: t.D.evidence, source: "PHOTO" };
    const I: LandmarkReading | null = t.I
      ? { x: t.I.x, y: t.I.y, sigmaPx: t.I.sigmaPx, evidence: t.I.evidence, source: "PHOTO" }
      : null;
    let Z: LandmarkReading | null = null;
    let zRefusal: string | undefined;
    if (margin.marginY === undefined || margin.failure) {
      zRefusal = margin.failure
        ? `the gingival margin is refused [${margin.failure}]: ${margin.detail}`
        : `the gingival margin has no row on this tooth: ${margin.detail}`;
    } else {
      Z = {
        x: (t.M.x + t.D.x) / 2,
        y: margin.marginY,
        sigmaPx: margin.sigmaY ?? NaN,
        evidence:
          `a* margin: ${margin.crossedColumns} of ${margin.testedColumns} columns crossed, plateaus ` +
          `${(margin.plateauGingivaA ?? NaN).toFixed(1)} / ${(margin.plateauEnamelA ?? NaN).toFixed(1)} a*, ` +
          `separation ${(margin.separation ?? NaN).toFixed(1)}, ${margin.anchoredPasses ?? 0} anchored passes, ` +
          `ramp ${(margin.rampRows ?? NaN).toFixed(0)} rows`,
        source: "MARGIN",
      };
    }
    // The lip and coverage test. Our measured margin is ALWAYS passed and the quantile fallback is never used
    // on this path: a mask top standing in for a gum line is the mask-box defect this tree removed.
    let coverage: { ok: boolean; reason?: string } | undefined;
    if (mask && Z && margin.marginY !== undefined) {
      const cov = measureTooth({
        mask, mouthRoi,
        leftContactX: Math.min(t.M.x, t.D.x), rightContactX: Math.max(t.M.x, t.D.x),
        marginY: margin.marginY,
      });
      coverage = cov.ok ? { ok: true } : { ok: false, reason: cov.reason };
    }
    teeth[id] = {
      id, M, D, I, Z,
      ...(coverage ? { coverage } : {}),
      ...(zRefusal ? { zRefusal } : {}),
      widthPx: Math.abs(D.x - M.x),
      edgeCandidates: t.edgeCandidates,
      edgeNotes: t.edgeNotes,
      edge,
      margin,
    };
  }
  // The cross-check: his exhaustive partition against our independent per-pair contacts.
  const crossCheck: CrossCheck[] = [];
  for (const id of TOOTH_ORDER) {
    const his = photo.teeth[id];
    const ours = o.ourWidths?.[id];
    if (!his || ours === null || ours === undefined) continue;
    const hisPx = Math.abs(his.D.x - his.M.x);
    const limitPx = Math.max(CROSS_CHECK.maxPx, CROSS_CHECK.maxFraction * ours);
    const deltaPx = hisPx - ours;
    crossCheck.push({ tooth: id, hisPx, oursPx: ours, deltaPx, limitPx, beyond: Math.abs(deltaPx) > limitPx });
  }
  const disagree = crossCheck.filter(c => c.beyond);
  if (disagree.length)
    warnings.push(
      `${disagree.length} contact width(s) disagree between the two methods beyond the declared limit: ` +
      disagree.map(c => `${c.tooth} his ${c.hisPx.toFixed(0)} vs ours ${c.oursPx.toFixed(0)} px, ` +
        `${c.deltaPx >= 0 ? "+" : ""}${c.deltaPx.toFixed(0)} against a limit of ${c.limitPx.toFixed(0)}`).join("; ")
    );
  return { teeth, photo, warnings, crossCheck };
}

/**
 * The bridge to the rule engine: one Observation from the merged reading, with the same field meanings the
 * fixture bridge uses. The width is his partition's contact-to-contact distance; the length is his edge to
 * OUR margin; a landmark that either layer refused is absent, so the engine's own gates see the absence
 * rather than a plausible number.
 */
export function observationFromReading(
  r: FrameReading,
  face: FaceObs,
  scale: Scale
): { observation: Observation; notes: string[] } {
  const teeth: Observation["teeth"] = {};
  const notes: string[] = [];
  for (const id of TOOTH_ORDER) {
    const t = r.teeth[id];
    if (!t) continue;
    // The tooth is kept even when a landmark is missing: the engine's own gates must see the absence and
    // name it ("the gum line above this tooth could not be found"), not be told the tooth is not visible.
    if (t.coverage && !t.coverage.ok) { notes.push(`${id}: ${t.coverage.reason}`); continue; }
    if (!t.Z) notes.push(`${id}: no margin, so no length`);
    if (t.edge.y === undefined) notes.push(`${id}: ${t.edge.note}`);
    teeth[id] = {
      id,
      visible: true,
      widthPx: t.widthPx,
      widthBasis: "PROJECTED",
      lengthPx: t.edge.y !== undefined && t.Z ? t.edge.y - t.Z.y : NaN,
      incisalY: t.edge.y ?? NaN,
      zenithY: t.Z ? t.Z.y : NaN,
      centerX: (t.M.x + t.D.x) / 2,
      lengthSource: "IMAGE_MARGIN",
      incisalSource: "IMAGE_EDGE",
      incisal: t.edge.y !== undefined
        ? { tooth: id, edgeY: t.edge.y, testedColumns: 0, crossedColumns: 0, multiCrossingColumns: 0, detail: t.edge.note }
        : {
            tooth: id, testedColumns: 0, crossedColumns: 0, multiCrossingColumns: 0,
            failure: "NO_EDGE" as const, detail: t.edge.note,
          },
      margin: t.margin,
    };
  }
  // The central-pair test, in his words: a left/right difference in W/L is head yaw, an off-axis mouth, a mask
  // running onto the neighbour, or a margin off the papilla. A centred lens distorts both centrals about
  // equally, so it cannot produce this difference and is never the explanation printed here.
  const c1 = teeth["t11"], c2 = teeth["t21"];
  if (c1 && c2 && Number.isFinite(c1.lengthPx) && Number.isFinite(c2.lengthPx) && c1.lengthPx > 0 && c2.lengthPx > 0) {
    const pair = checkCentralPair(
      { widthPx: c1.widthPx, lengthPx: c1.lengthPx, gumY: c1.zenithY, edgeY: c1.incisalY, ratio: c1.widthPx / c1.lengthPx },
      { widthPx: c2.widthPx, lengthPx: c2.lengthPx, gumY: c2.zenithY, edgeY: c2.incisalY, ratio: c2.widthPx / c2.lengthPx },
    );
    if (!pair.ok) notes.push(`central pair: ${pair.reason}`);
  }
  return { observation: { teeth, face, scale, landmarkNoisePx: Math.max(1, r.photo?.noisePx ?? NaN) }, notes };
}

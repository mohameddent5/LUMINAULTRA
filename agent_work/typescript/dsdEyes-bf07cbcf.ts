/**
 * dsdEyes.ts — the "eyes". Turns pixels into the Observation that dsdRules consumes.
 *
 * Three sources, in order of how much to trust them:
 *   1. Face  : MediaPipe Face Landmarker (browser, 478 points + head transform).
 *   2. Teeth : a labelled tooth mask (from your dentalkb / segmentation model), OR
 *              manual clicks. This file does NOT detect teeth by itself. Detection needs
 *              a trained segmentation model; faking it here would hide errors.
 *   3. Scale : never measured from a webcam. Anchored on an ASSUMED central width.
 */
import type { FaceObs, Observation, Scale, ToothId, ToothObs } from "./dsdRules";
import { scaleFromAssumedCentral } from "./dsdRules";

// ───────────── face ─────────────

export interface Pt { x: number; y: number }

/** MediaPipe Face Landmarker indices (478-point model with iris). [VERIFY against your version] */
export const MP = {
  irisRight: 468,   // subject's right eye (image left)
  irisLeft: 473,
  nasion: 168,
  chin: 152,
  lipInnerUpper: 13,
  lipInnerLower: 14,
  mouthCornerRight: 61,
  mouthCornerLeft: 291,
} as const;

/** Head yaw (degrees) from a column-major 4x4 facial transformation matrix. Sign is irrelevant; the engine uses |yaw|. */
export function yawFromMatrix(m: ArrayLike<number>): number {
  return (Math.atan2(m[8], m[10]) * 180) / Math.PI;
}

export function faceFromLandmarks(
  lm: ArrayLike<Pt>,          // landmarks already in IMAGE PIXELS (multiply normalized x,y by width,height)
  transform: ArrayLike<number>,
  dentalMidlineX: number
): FaceObs {
  const r = lm[MP.irisRight], l = lm[MP.irisLeft];
  const angle = (Math.atan2(l.y - r.y, l.x - r.x) * 180) / Math.PI;
  // facial midline: line through nasion and chin, evaluated at lip height
  const n = lm[MP.nasion], c = lm[MP.chin];
  const lipY = (lm[MP.lipInnerUpper].y + lm[MP.lipInnerLower].y) / 2;
  const t = (lipY - n.y) / (c.y - n.y || 1);
  const facialMidlineX = n.x + t * (c.x - n.x);
  return {
    interpupillaryAngleDeg: angle,
    eyeLineProvenance: "MEASURED",
    facialMidlineX,
    dentalMidlineX,
    headYawDeg: yawFromMatrix(transform),
  };
}

// ───────────── teeth: from a labelled mask ─────────────

export interface ToothMask {
  width: number;
  height: number;
  /** One label per pixel. 0 = background. Otherwise index into `labels`. */
  data: Uint8Array;
  labels: Partial<Record<number, ToothId>>;
}

/**
 * Upper anterior teeth: incisal edge = lowest mask pixel, zenith = highest mask pixel.
 * Uses 2nd/98th percentile rows so a stray pixel does not move a landmark.
 * Limitation: a rotated or tilted tooth makes the bounding width larger than the true width.
 */
export function teethFromMask(mask: ToothMask, minAreaPx = 400): Partial<Record<ToothId, ToothObs>> {
  const rows: Record<number, number[]> = {};
  const cols: Record<number, number[]> = {};
  for (let y = 0; y < mask.height; y++)
    for (let x = 0; x < mask.width; x++) {
      const k = mask.data[y * mask.width + x];
      if (!k) continue;
      (rows[k] ??= []).push(y);
      (cols[k] ??= []).push(x);
    }
  const pct = (a: number[], p: number) => {
    const s = [...a].sort((u, v) => u - v);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
  };
  const out: Partial<Record<ToothId, ToothObs>> = {};
  for (const [k, id] of Object.entries(mask.labels)) {
    const key = Number(k);
    const ys = rows[key], xs = cols[key];
    if (!id || !ys || ys.length < minAreaPx) continue;
    const top = pct(ys, 0.02), bottom = pct(ys, 0.98);
    const left = pct(xs, 0.02), right = pct(xs, 0.98);
    out[id] = {
      id, visible: true,
      widthPx: right - left,
      lengthPx: bottom - top,
      incisalY: bottom,
      zenithY: top,
      centerX: (left + right) / 2,
    };
  }
  return out;
}

// ───────────── teeth: from separate detections, one identity per mask ─────────────

/** One detector output: a tooth id and its own mask, still separate from every other detection. */
export interface ToothDetection {
  tooth: ToothId;
  /** One byte per pixel, nonzero = this detection's pixel. Same width and height as the frame. */
  mask: Uint8Array;
  /** Recorded for the record only. It is never what decides which identity survives. */
  confidence?: number;
}

/** A detection that was not allowed to become a second measurement of the same pixels. */
export interface IdentityRefusal {
  tooth: ToothId;
  duplicateOf: ToothId;
  ownPixels: number;
  sharedPixels: number;
  sharedFraction: number;
}

/**
 * When a detection is the same tooth as one already accepted. More than half of its own pixels
 * already claimed by a different tooth means it is that tooth: half is the midpoint of the only
 * split that means anything, and two real adjacent teeth overlap only at the contact, which is a
 * few percent of either mask, not most of one.
 */
export const SAME_MASK_SHARED_FRACTION = 0.5;

/**
 * Turn separate detections into one labelled mask, refusing a second identity on the same pixels.
 *
 * On the real stills the detector returns one tooth under two classes (a lateral also returned as a
 * central, a canine also returned as a first premolar), and both labels then read the same pixels.
 * Merged into one label image first, that is invisible: a label image cannot tell one mask under two
 * labels from two teeth that touch. So the refusal happens here, where the masks are still separate.
 *
 * Order is by own pixel count, largest first, ties by tooth id. Confidence is deliberately NOT the
 * tiebreak: a higher-confidence label is not evidence that it is the right tooth, and keeping it
 * quietly is how one mask becomes two measurements.
 */
export function teethFromDetections(
  width: number, height: number, dets: ToothDetection[], minAreaPx = 400
): { teeth: Partial<Record<ToothId, ToothObs>>; mask: ToothMask; refused: IdentityRefusal[] } {
  const n = width * height;
  const owner = new Uint8Array(n);          // 0 = unclaimed, otherwise 1-based index into `accepted`
  const labels: Partial<Record<number, ToothId>> = {};
  const accepted: ToothId[] = [];
  const refused: IdentityRefusal[] = [];

  const sized = dets.map(d => {
    let own = 0;
    for (let i = 0; i < n; i++) if (d.mask[i]) own++;
    return { d, own };
  });
  sized.sort((a, b) => b.own - a.own || (a.d.tooth < b.d.tooth ? -1 : a.d.tooth > b.d.tooth ? 1 : 0));

  for (const { d, own } of sized) {
    if (!own) continue;
    let shared = 0, firstShared = -1;
    for (let i = 0; i < n; i++) if (d.mask[i] && owner[i]) { shared++; if (firstShared < 0) firstShared = i; }
    const frac = shared / own;
    if (frac > SAME_MASK_SHARED_FRACTION) {
      refused.push({ tooth: d.tooth, duplicateOf: accepted[owner[firstShared] - 1], ownPixels: own, sharedPixels: shared, sharedFraction: frac });
      continue;
    }
    const idx = accepted.length + 1;
    for (let i = 0; i < n; i++) if (d.mask[i] && !owner[i]) owner[i] = idx;
    accepted.push(d.tooth);
    labels[idx] = d.tooth;
  }

  const mask: ToothMask = { width, height, data: owner, labels };
  // One producer for the extents: the same teethFromMask the single-mask path uses.
  return { teeth: teethFromMask(mask, minAreaPx), mask, refused };
}

// ───────────── teeth: manual clicks (the honest fallback) ─────────────

export interface ManualTooth { id: ToothId; left: Pt; right: Pt; incisal: Pt; zenith: Pt }

export function teethFromClicks(clicks: ManualTooth[]): Partial<Record<ToothId, ToothObs>> {
  const out: Partial<Record<ToothId, ToothObs>> = {};
  for (const c of clicks)
    out[c.id] = {
      id: c.id, visible: true,
      widthPx: Math.abs(c.right.x - c.left.x),
      lengthPx: Math.abs(c.incisal.y - c.zenith.y),
      incisalY: c.incisal.y,
      zenithY: c.zenith.y,
      centerX: (c.left.x + c.right.x) / 2,
    };
  return out;
}

// ───────────── assemble ─────────────

/** Landmark noise grows when the image is small or the detector is unsure. */
export function estimateNoisePx(imageWidthPx: number, detectorConfidence = 0.8): number {
  const base = imageWidthPx * 0.002;                 // ~0.2% of image width
  return Math.max(1.5, base / Math.max(0.3, detectorConfidence));
}

export function buildObservation(args: {
  teeth: Partial<Record<ToothId, ToothObs>>;
  face: FaceObs;
  imageWidthPx: number;
  detectorConfidence?: number;
  measuredScale?: Scale;           // pass only if you truly have one (ruler, calibrated intraoral scan)
}): Observation {
  const { teeth, face, imageWidthPx, detectorConfidence, measuredScale } = args;
  const anchor = teeth.t11 ?? teeth.t21;
  if (!measuredScale && !anchor) throw new Error("No scale: need a central incisor or a measured scale");
  return {
    teeth,
    face,
    scale: measuredScale ?? scaleFromAssumedCentral(anchor!.widthPx),
    landmarkNoisePx: estimateNoisePx(imageWidthPx, detectorConfidence),
  };
}

// ───────────── tier registry entries (merge into confidenceTiers.ts) ─────────────

export const DSD_METRIC_TIERS = {
  incisalPlane: "A",
  centralsLevel: "A",
  centralWL: "B",
  lateralEdgeOffset: "B",
  gingivalZenith: "B",
  midlineDeviation: "B",
  restIncisalDisplay: "C",
  anyMmValueFromAssumedScale: "C",
} as const;

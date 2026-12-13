/**
 * dsdRules.ts — a rule engine that encodes how a dentist designs a smile (DSD),
 * so the software proposes the drawing instead of waiting for a person to place lines.
 *
 * DESIGN PRINCIPLES (carried over from the drawing that prompted this file)
 *  1. Every target is DECLARED and CITED in RULES. Nothing is fitted to the patient's own teeth.
 *  2. Every number carries provenance: MEASURED | INFERRED | ASSUMED | UNKNOWN.
 *  3. A difference smaller than the measurement noise is treated as zero, never "corrected".
 *  4. A tooth the photo cannot support gets NOT_PROPOSED, not a quiet line.
 *  5. The engine outputs a PROPOSAL. It never outputs a treatment plan. A licensed
 *     clinician signs it. That is not a limitation of the code; it is the product's legal
 *     and ethical boundary. `signedOffBy` stays null until a human fills it.
 *
 * Citations marked [VERIFY] are commonly taught values. Confirm each against the
 * primary source before shipping; the engine prints the citation string on the drawing.
 */

// ───────────────────────────── types ─────────────────────────────

export type Provenance = "MEASURED" | "INFERRED" | "ASSUMED" | "UNKNOWN";
export type Tier = "A" | "B" | "C";

export type ToothId =
  | "t13" | "t12" | "t11" | "t21" | "t22" | "t23"; // upper anterior, FDI

export interface Valued {
  value: number;
  provenance: Provenance;
  note?: string;
}

export interface ToothObs {
  id: ToothId;
  visible: boolean;
  widthPx: number;
  lengthPx: number;          // incisal edge to gingival zenith, in the image plane
  incisalY: number;          // image y of the incisal edge (down = larger)
  zenithY: number;           // image y of the gingival zenith
  centerX: number;
  /**
   * How widthPx was obtained. PROJECTED = measured in this view, so it shrinks with the cosine of the
   * tooth's angle to the camera. THREE_D = a 3D width from dsd3D, where that cosine was measured and
   * removed. Absent means PROJECTED: an unstated basis is a projected one.
   */
  widthBasis?: "PROJECTED" | "THREE_D";
}

export interface FaceObs {
  interpupillaryAngleDeg: number;   // tilt of the eye line vs image horizontal
  facialMidlineX: number;
  dentalMidlineX: number;
  headYawDeg: number;               // 0 = frontal
  lowerLipCurveRadiusPx?: number;   // for smile arc; undefined = not measurable
  restIncisalDisplayPx?: number;    // only valid from a REST photo
}

export interface Scale {
  mmPerPx: number;
  provenance: Provenance;           // ASSUMED if anchored on an assumed central width
  anchorNote: string;
}

export interface Observation {
  teeth: Partial<Record<ToothId, ToothObs>>;
  face: FaceObs;
  scale: Scale;
  /** 1-sigma error of a landmark in px (from detector confidence / image resolution). */
  landmarkNoisePx: number;
}

export type LineStatus = "PROPOSED" | "NOT_PROPOSED" | "INSUFFICIENT_VISUAL_EVIDENCE";

export interface ToothProposal {
  tooth: ToothId;
  status: LineStatus;
  reason: string;
  targetIncisalY?: number;
  targetWidthPx?: number;
  deltaWidthMm?: Valued;
  deltaLengthMm?: Valued;
  /** Width/length the drawn edge actually produces (may differ from target when levelling governs). */
  resultingWL?: number;
  rulesApplied: string[];
}

export interface Finding {
  rule: string;
  tier: Tier;
  text: string;
  actionable: boolean;     // false = observation only (e.g. surgical margin issues)
}

export interface DsdProposal {
  kind: "PROPOSAL";                       // never "PLAN"
  teeth: ToothProposal[];
  findings: Finding[];
  citations: string[];
  assumptions: string[];
  signedOffBy: string | null;             // clinician fills this; engine never does
}

// ───────────────────────────── declared rules ─────────────────────────────

export const RULES = {
  centralWL: {
    id: "centralWL",
    /** A DECLARED clinician choice. It is not read off any source. */
    target: 0.8,
    declared: true,
    commonRange: [0.75, 0.85] as const,
    tier: "B" as Tier,
    source:
      "DECLARED choice, not taken from a source. Context: Wang et al 2021, J Esthet Restor Dent 33:351-363 " +
      "(doi:10.1111/jerd.12606), a meta-analysis whose abstract reports that ethnicity and gender influence central-incisor W/L, " +
      "so no single universal target is supported. Its pooled values were not verified against the full text.",
  },
  assumedCentralWidthMm: {
    id: "assumedCentralWidthMm",
    value: 8.5,
    tier: "C" as Tier,
    source: "ASSUMPTION used only to set units. Replace with a measured value when available.",
  },
  incisalPlaneParallelToEyeLine: {
    id: "incisalPlane",
    tier: "A" as Tier,
    source: "Standard DSD reference-line protocol (Coachman) [VERIFY]",
  },
  centralsLevel: {
    id: "centralsLevel",
    tier: "A" as Tier,
    source: "Central incisal edges lie on a common horizontal plane [VERIFY]",
  },
  lateralShorterThanCentralMm: {
    id: "lateralShorter",
    min: 0.5,
    max: 1.0,
    tier: "B" as Tier,
    source: "Commonly taught lateral incisal edge ~0.5-1 mm above central plane [VERIFY]",
  },
  gingivalZenith: {
    id: "zenith",
    pattern: "high-low-high" as const,
    lateralBelowCentralMm: [0.5, 1.0] as const,
    tier: "B" as Tier,
    source: "Canine and central zeniths level; lateral 0.5-1 mm more incisal [VERIFY]",
  },
  midlineToleranceMm: {
    id: "midline",
    value: 2.0,
    tier: "B" as Tier,
    source: "Dental midline deviation up to ~2 mm commonly tolerated [VERIFY]",
  },
  restDisplayMm: {
    id: "restDisplay",
    range: [1, 3] as const,
    tier: "C" as Tier,
    source: "Maxillary central display at rest, age dependent [VERIFY]",
  },
  /** Gate: beyond this yaw, widths of non-central teeth are not trustworthy. */
  maxYawForCentralsDeg: 10,
  maxYawForPosteriorAnteriorsDeg: 4,
  minMarginSignalToNoise: 2,
} as const;

// ───────────────────────────── helpers ─────────────────────────────

const mm = (px: number, s: Scale): Valued => ({
  value: px * s.mmPerPx,
  provenance: s.provenance,
  note: s.provenance === "MEASURED" ? undefined : s.anchorNote,
});

/** True only if a and b differ by more than `k` times the noise. */
export const differsBeyondNoise = (a: number, b: number, noisePx: number, k = 2) =>
  Math.abs(a - b) > k * noisePx * Math.SQRT2;

export function scaleFromAssumedCentral(widthPx: number, widthMm = RULES.assumedCentralWidthMm.value): Scale {
  return {
    mmPerPx: widthMm / widthPx,
    provenance: "ASSUMED",
    anchorNote: `central width ASSUMED ${widthMm} mm; sets units only`,
  };
}

// ───────────────────────────── the engine ─────────────────────────────

export interface Gates { maxYawCentralsDeg: number; maxYawLateralsDeg: number }
export const DEFAULT_GATES: Gates = {
  maxYawCentralsDeg: RULES.maxYawForCentralsDeg,
  maxYawLateralsDeg: RULES.maxYawForPosteriorAnteriorsDeg,
};

/** A number that leaves this engine has to be finite; `undefined` arrives at runtime where the type says number. */
const num = (v: number | undefined): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

export function proposeDsd(obs: Observation, gates: Gates = DEFAULT_GATES): DsdProposal {
  const { teeth, face, scale, landmarkNoisePx: noise } = obs;
  const findings: Finding[] = [];
  const out: ToothProposal[] = [];
  const assumptions: string[] = [];

  // Absent is withheld, never zero. A missing head turn or eye line used to arrive as NaN: the gate
  // comparisons silently failed and the proportion printed as NaN. Both are now named, and an absent
  // input closes the gate it governs instead of opening it.
  const yawDeg = num(face.headYawDeg);
  const yaw = yawDeg === undefined ? Infinity : Math.abs(yawDeg);
  const yawBlocked = yawDeg === undefined
    ? "head turn is not in this input, so no width can be trusted to be unforshortened"
    : `head yaw ${yaw.toFixed(1)}° exceeds ${gates.maxYawCentralsDeg}°`;
  const ipdDeg = num(face.interpupillaryAngleDeg);

  // Rule: incisal plane is parallel to the interpupillary line. A retracted close-up has no eyes, so
  // the line is absent in every frame this product actually gets. Withholding the whole design on the
  // default capture would make the product draw nothing, so the plane falls back to horizontal as a
  // DECLARED assumption and the assumption is priced in width/length on the face of the proposal.
  const planeDeclared = ipdDeg === undefined;
  const planeSlope = Math.tan(((ipdDeg ?? 0) * Math.PI) / 180);
  const t11 = teeth.t11, t21 = teeth.t21;

  const centralsUsable =
    !!t11 && !!t21 && t11.visible && t21.visible && yaw <= gates.maxYawCentralsDeg;

  // Reference plane: the level that best satisfies BOTH centrals' W/L targets at once.
  // Each tooth's W/L-derived edge is projected onto the eye-line slope, then averaged.
  let planeY = 0;
  let planeX = 0;
  const slope = planeSlope ?? 0;
  if (centralsUsable) {
    planeX = (t11!.centerX + t21!.centerX) / 2;
    const wlEdgeAtPlaneX = (t: ToothObs) =>
      t.zenithY + t.widthPx / RULES.centralWL.target - slope * (t.centerX - planeX);
    planeY = (wlEdgeAtPlaneX(t11!) + wlEdgeAtPlaneX(t21!)) / 2;
  }
  const yOnPlane = (x: number) => planeY + slope * (x - planeX);

  // What the reference line is worth in the one number the drawing prints. A tilt rotates the plane,
  // and the proportion moves with it. Computed from this frame's own two centrals, not quoted.
  const wlAtTilt = (deg: number): number[] => {
    const s2 = Math.tan(((ipdDeg ?? 0) + deg) * (Math.PI / 180));
    const e = (t: ToothObs) => t.zenithY + t.widthPx / RULES.centralWL.target - s2 * (t.centerX - planeX);
    const py = (e(t11!) + e(t21!)) / 2;
    return [t11!, t21!].map(t => t.widthPx / (py + s2 * (t.centerX - planeX) - t.zenithY));
  };

  // ── Centrals: width/length to target, edges to one plane ──
  for (const id of ["t11", "t21"] as const) {
    const t = teeth[id];
    const rules: string[] = [];
    if (!t || !t.visible) {
      out.push({ tooth: id, status: "INSUFFICIENT_VISUAL_EVIDENCE", reason: "tooth not visible", rulesApplied: [] });
      continue;
    }
    if (!centralsUsable) {
      const why = yawDeg === undefined
        ? yawBlocked
        : `${yawBlocked} or partner central missing`;
      out.push({ tooth: id, status: "INSUFFICIENT_VISUAL_EVIDENCE", reason: why, rulesApplied: [] });
      continue;
    }

    const edgeDiffers = differsBeyondNoise(t11!.incisalY, t21!.incisalY, noise, RULES.minMarginSignalToNoise);
    const finalEdgeY = yOnPlane(t.centerX);
    const currentWL = t.widthPx / t.lengthPx;
    const resultingWL = t.widthPx / (finalEdgeY - t.zenithY);
    // The proposal boundary: nothing non-finite leaves here. A NaN proportion on a clinician's screen
    // is worse than a withheld tooth, because it reads as a number.
    if (!Number.isFinite(finalEdgeY) || !Number.isFinite(resultingWL) || !Number.isFinite(currentWL)) {
      out.push({
        tooth: id,
        status: "INSUFFICIENT_VISUAL_EVIDENCE",
        reason: "the target edge did not come out as a finite number on this input, so nothing is drawn for this tooth",
        rulesApplied: rules,
      });
      continue;
    }
    rules.push(RULES.centralsLevel.id, RULES.incisalPlaneParallelToEyeLine.id, RULES.centralWL.id);
    if (!edgeDiffers) rules.push("edgeDifferenceBelowNoise");

    const missed = Math.abs(resultingWL - RULES.centralWL.target) > 0.01;
    out.push({
      tooth: id,
      status: "PROPOSED",
      reason: `apparent W/L ${currentWL.toFixed(2)} -> ${resultingWL.toFixed(2)}` +
        (missed ? ` (target ${RULES.centralWL.target.toFixed(2)}; common plane compromise)` : ""),
      targetIncisalY: finalEdgeY,
      targetWidthPx: t.widthPx,
      resultingWL,
      deltaLengthMm: mm(finalEdgeY - t.incisalY, scale),
      deltaWidthMm: { value: 0, provenance: "INFERRED", note: "width held; only length proposed" },
      rulesApplied: rules,
    });
  }

  // ── Laterals and canines: foreshortened in a frontal photo ──
  for (const id of ["t12", "t22", "t13", "t23"] as const) {
    const t = teeth[id];
    if (!t || !t.visible) {
      out.push({ tooth: id, status: "INSUFFICIENT_VISUAL_EVIDENCE", reason: "tooth not visible", rulesApplied: [] });
      continue;
    }
    // Widths of teeth away from the midline shrink with the cosine of their angle to the camera.
    // A frontal 2D photo cannot undo that. A 3D width can: dsd3D measures the cosine, so the EDGE of a
    // side tooth may be placed even where the yaw gate would otherwise refuse it. No width target is
    // offered either way, because no rule in this file declares one for a lateral or a canine.
    const threeD = t.widthBasis === "THREE_D";
    const canProposeEdge = centralsUsable && (threeD || yaw <= gates.maxYawLateralsDeg);
    if (!canProposeEdge) {
      // Two different causes, two different reasons: a turned view, or no central plane to place the
      // edge against. One sentence for both sent the clinician looking for the wrong capture.
      out.push({
        tooth: id,
        status: "NOT_PROPOSED",
        reason: !centralsUsable
          ? "no level to place this edge against: the centrals could not be established from this input"
          : "width foreshortened in this view, which inflates apparent excess",
        rulesApplied: ["foreshorteningGate"],
      });
      continue;
    }
    const isLateral = id === "t12" || id === "t22";
    const offsetMm = isLateral ? (RULES.lateralShorterThanCentralMm.min + RULES.lateralShorterThanCentralMm.max) / 2 : 0;
    const offsetPx = offsetMm / scale.mmPerPx;
    const edgeY = yOnPlane(t.centerX) - offsetPx;
    if (!Number.isFinite(edgeY)) {
      out.push({
        tooth: id,
        status: "INSUFFICIENT_VISUAL_EVIDENCE",
        reason: "the target edge did not come out as a finite number on this input, so nothing is drawn for this tooth",
        rulesApplied: ["edgeOnlyNoWidth"],
      });
      continue;
    }
    out.push({
      tooth: id,
      status: "PROPOSED",
      reason: (isLateral ? "edge only: slightly above central plane" : "edge only: on central plane") +
        (threeD ? ", width measured in 3D" : ""),
      targetIncisalY: edgeY,
      deltaLengthMm: mm(edgeY - t.incisalY, scale),
      rulesApplied: [RULES.lateralShorterThanCentralMm.id, "edgeOnlyNoWidth", ...(threeD ? ["widthBasis3D"] : [])],
    });
  }

  // ── Observations that are NOT edits ──

  // Gingival zenith high-low-high (surgical territory: observe, never draw).
  const z = (id: ToothId) => teeth[id]?.visible ? teeth[id]!.zenithY : undefined;
  const [zc, zl] = [z("t11"), z("t12")];
  if (zc !== undefined && zl !== undefined && yaw <= gates.maxYawLateralsDeg) {
    const lateralBelowMm = (zl - zc) * scale.mmPerPx; // positive = lateral zenith more incisal (y down)
    const [lo, hi] = RULES.gingivalZenith.lateralBelowCentralMm;
    if (differsBeyondNoise(zl, zc + lo / scale.mmPerPx, noise) && (lateralBelowMm < lo - 0.5 || lateralBelowMm > hi + 0.5)) {
      findings.push({
        rule: RULES.gingivalZenith.id,
        tier: RULES.gingivalZenith.tier,
        text: `Lateral zenith sits ${lateralBelowMm.toFixed(1)} mm from the central's (ASSUMED scale). Pattern high-low-high expects ${lo}-${hi} mm. Observation only.`,
        actionable: false,
      });
    }
  }

  // Midline.
  const midMm = Math.abs(face.dentalMidlineX - face.facialMidlineX) * scale.mmPerPx;
  if (midMm > RULES.midlineToleranceMm.value) {
    findings.push({
      rule: RULES.midlineToleranceMm.id,
      tier: RULES.midlineToleranceMm.tier,
      text: `Dental midline deviates ~${midMm.toFixed(1)} mm from facial midline (scale ${scale.provenance}).`,
      actionable: false,
    });
  }

  // Rest display is only defined on a rest photograph.
  if (face.restIncisalDisplayPx !== undefined) {
    const d = face.restIncisalDisplayPx * scale.mmPerPx;
    const [lo, hi] = RULES.restDisplayMm.range;
    if (d < lo || d > hi) {
      findings.push({
        rule: RULES.restDisplayMm.id,
        tier: RULES.restDisplayMm.tier,
        text: `Incisal display at rest ~${d.toFixed(1)} mm vs ${lo}-${hi} mm typical. Age and lip length matter; not auto-corrected.`,
        actionable: false,
      });
    }
  }

  // F: the reference line is stated with what it is worth, not only that it is an assumption.
  if (centralsUsable) {
    const base = wlAtTilt(0), tilted = wlAtTilt(3);
    const worth = Math.max(...base.map((b, i) => Math.abs(tilted[i] - b)));
    const gap = Math.max(...base.map(b => Math.abs(b - RULES.centralWL.target)));
    assumptions.push(
      (planeDeclared
        ? `Eye line: NOT in this photograph, so the incisal plane is drawn HORIZONTAL by assumption, not measured. `
        : `Eye line: the incisal plane is drawn parallel to it (${ipdDeg!.toFixed(1)}°). `) +
      `A 3° error in that line is worth ${worth.toFixed(3)} in width/length on this frame ` +
      `(t11 ${base[0].toFixed(3)} -> ${tilted[0].toFixed(3)}, t21 ${base[1].toFixed(3)} -> ${tilted[1].toFixed(3)}), ` +
      `which is ${worth > gap ? "more" : "less"} than the ${gap.toFixed(3)} between the drawn values and the target.`
    );
  }
  if (scale.provenance !== "MEASURED") assumptions.push(`Scale: ${scale.anchorNote}`);

  return {
    kind: "PROPOSAL",
    teeth: out,
    findings,
    citations: [
      RULES.centralWL.source,
      RULES.incisalPlaneParallelToEyeLine.source,
      RULES.centralsLevel.source,
      RULES.lateralShorterThanCentralMm.source,
      RULES.gingivalZenith.source,
    ],
    assumptions,
    signedOffBy: null,
  };
}

// ───────────────────────────── self-test ─────────────────────────────

export function selfTest(): void {
  const scale = scaleFromAssumedCentral(200);
  const base: Observation = {
    scale,
    landmarkNoisePx: 3,
    face: {
      interpupillaryAngleDeg: 0,
      facialMidlineX: 500,
      dentalMidlineX: 503,
      headYawDeg: 2,
    },
    teeth: {
      t11: { id: "t11", visible: true, widthPx: 200, lengthPx: 274, incisalY: 400, zenithY: 126, centerX: 450 },
      t21: { id: "t21", visible: true, widthPx: 200, lengthPx: 286, incisalY: 402, zenithY: 116, centerX: 650 },
      t12: { id: "t12", visible: true, widthPx: 140, lengthPx: 230, incisalY: 395, zenithY: 165, centerX: 280 },
    },
  };
  const a = proposeDsd(base);
  console.assert(a.kind === "PROPOSAL" && a.signedOffBy === null, "must stay a proposal");
  console.assert(a.teeth.find(t => t.tooth === "t11")?.status === "PROPOSED", "t11 proposed when frontal");

  const yawed = proposeDsd({ ...base, face: { ...base.face, headYawDeg: 12 } });
  console.assert(
    yawed.teeth.every(t => t.status !== "PROPOSED"),
    "no line at all when yaw exceeds the central gate"
  );

  const mid = proposeDsd({ ...base, face: { ...base.face, headYawDeg: 6 } });
  console.assert(
    mid.teeth.find(t => t.tooth === "t12")?.status === "NOT_PROPOSED",
    "laterals refused at moderate yaw"
  );
  console.log("dsdRules selfTest passed");
}

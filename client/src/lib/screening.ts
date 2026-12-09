/**
 * Screening measurements for the dentist, computed from landmarks the app already finds
 * (eye line, facial midline and mouth corners from the face mesh, upper tooth boxes from the tooth finder).
 * Every value comes from one 2D photo: no scale, no depth. Camera roll and head roll cannot be told apart.
 * Thresholds are the usual DSD expectations (reference lines parallel, midlines coincident); the cut-offs
 * between "ok", "note" and "check" are NEITHER-sourced and not clinically validated. A prompt to look, not a finding.
 */
import { buildInventory, inventoryFinding, type FdiInventory } from "./fdiInventory";
import { geometryLevel } from "./geometryFamilies";
import { gapRows } from "./evidenceGaps";

export type P2 = { x: number; y: number };
export interface ScreenTooth { cx: number; cy: number; bx: number; by: number; bw: number; bh: number; /** the component's own extent with no crop margin; when absent the width falls back to bw, which carries three pixels of crop margin on each side because that box is also the fill's crop */ mw?: number; incisalDown: boolean; /** mask solidity when the finder provides it; the FDI inventory marks ragged outlines indistinct */ solidity?: number; /** the tooth's own mask pixels, when the finder provides them (M8.2 hardware check reads them) */ own?: { data: Uint8ClampedArray; width: number; height: number } }
import { endSides, endSideText, type EndSide } from "./spacingGeometry";
import { hardwareInTeeth } from "./bracesCheck";
import { poseFromMatrixEstimate } from "./poseDepth";
export interface ScreenInput {
  face?: { irisPx?: number; lowerLip?: P2[]; mouthInner?: [P2, P2]; ipl: [P2, P2]; mid: [P2, P2]; com: [P2, P2]; marks?: { glabella: P2; subnasale: P2; stomion: P2; menton: P2; upperLip?: P2 }; pose?: { yawDeg: number; pitchDeg: number; rollDeg: number; reliability: number; measurementGrade: boolean }; matrixPose?: { yawDeg: number; pitchDeg: number; rollDeg: number } | null } | null;
  /** tooth boxes in region coordinates; region.x0 and y0 convert them to canvas pixels */
  teeth: ScreenTooth[];
  region: { x0: number; y0: number };
  /** M16: how far the SAM refinement moved the classical tooth outlines, when both reads ran */
  refineShift?: import("./refineShift").RefineShift;
  /**
   * Canvas x of the teeth the width check refused, when the caller knows them. The incisal edge line and the incisal plane
   * are fitted through the verified teeth only: a tooth whose outline the table refuses cannot contribute an edge point or
   * a cant, and it cannot be named as the worst tooth in a row a reader will take as a measurement of that tooth.
   */
  refusedCx?: number[];
  /**
   * FAIL CLOSED. The capture verdict's refusal sentence, computed once by the page that holds the capture quality, or
   * null when no verdict exists or it passed. The design panel draws nothing while this is set, so the design step's
   * head line and the panel print one sentence from one place. Absent (the printed report, the panel fixtures) is not
   * a failure: those paths have no capture verdict and keep drawing.
   */
  captureRefusal?: string | null;
}
export type Level = "ok" | "note" | "check";
export interface ScreenFinding {
  id: string;
  label: string;
  /** measured value with unit, or "n/a" */
  value: string;
  /** short uncalibrated range, e.g. "range 4.4 to 4.8 mm"; the basis is shown once in the Report */
  range?: string;
  level: Level;
  /** set when the number is not trustworthy on this photo: the reason. Show "not reliable, check by eye" instead of the value. */
  unreliable?: string;
  /** what it means and how sure we are */
  note: string;
  /** the number behind the value, in mm, for consensus across frames (midline: signed toward the patient's left; gum-show: mm) */
  num?: number;
}

/** assumed width of an upper central incisor, only used to turn a ratio into an approximate mm figure */
export const CENTRAL_WIDTH_MM = 8.5;
/** horizontal visible iris diameter used as the scale: 12.2 mm, the constant of Sci Rep 2023 (https://www.nature.com/articles/s41598-023-40839-6; 94 subjects, mean absolute error 2.9% horizontal and 4.3% vertical on facial distances, not teeth). Corneal diameter studies give SD about 0.4 to 0.5 mm (about 4%). */
export const IRIS_MM = 12.2;

/** Scale for mm: only the dentist's caliper entry. Otherwise tag "assumed" is internal only and every mm output is gated off (Supplement M11: no assumed iris or central width). */
export function scaleOf(L: RefLines): { ppm: number; tag: "calibrated" | "assumed"; errPct: number; text: string } {
  if (L.pxPerMm) return { ppm: L.pxPerMm, tag: "calibrated", errPct: 5, text: "calibrated on the entered central width" };
  return { ppm: (L.cw || 1) / CENTRAL_WIDTH_MM, tag: "assumed", errPct: 20, text: "no caliper calibration: millimetres are not shown (ratios and pixels only)" };
}

const ang = (a: P2, b: P2) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const r1 = (v: number) => Math.round(v * 10) / 10;
const side = (dx: number) => (dx > 0 ? "patient's left" : "patient's right");

export interface RefLines {
  /** facial thirds landmarks (face mesh) */
  marks?: { glabella: P2; subnasale: P2; stomion: P2; menton: P2; upperLip?: P2 };
  /** iris diameter in pixels (face mesh), the automatic scale */
  irisPx?: number;
  ipl?: [P2, P2];
  mid?: [P2, P2];
  com?: [P2, P2];
  /** dental midline */
  dmid?: [P2, P2];
  /** incisal plane */
  inc?: [P2, P2];
  /**
   * Per-tooth fit of the incisal edge line through the front upper teeth: how far the worst edge sits from a fitted
   * quadratic, as a share of a central width, and how many of the teeth sit within the read's own error.
   */
  incEdge?: { n: number; worstRank: number; worstPct: number; rmsPct: number; within: number; tolPct: number; fromMask: boolean; refusedOut?: number };
  /** set when the cant may not print: the resolved table withheld it, or too few verified teeth were left to fit it */
  cantWithheld?: string;
  /** how many teeth the plane fit left out because their outline was refused */
  planeRefusedOut?: number;
  /**
   * FDI of the central teeth whose outline the resolved table refused. The gum-show row is the top of the two central boxes
   * and the dental midline is the gap between them, so a refused central withholds both: a millimetre value built on an
   * unverified box is exactly what the ruler rules forbid, and on 20261207_134811 this row printed 1.8 mm while 21 was not
   * verified. Set by the caller, which holds the resolved table and the FDI with it.
   */
  centralRefusedFdi?: number[];
  /** width of a central incisor in pixels, the scale for percent and mm values */
  cw?: number;
  /** image y of the top of the two central tooth boxes (about the gingival margin) */
  ctop?: number;
  /** pixels per mm once the dentist has calibrated on a tooth; absent means the 8.5 mm assumption is used */
  pxPerMm?: number;
  /** head pose estimate from the face mesh (heuristic, not validated) */
  pose?: { yawDeg: number; pitchDeg: number; rollDeg: number; reliability: number; measurementGrade: boolean };
  /** which estimate `pose` holds: the landmark model's head transform (zero-centred) or mesh geometry (per-person pitch anchor) */
  poseSource?: "matrix" | "mesh";
  /** the mesh-geometry estimate, kept only as a cross-check when the matrix is the reading used */
  poseMesh?: { yawDeg: number; pitchDeg: number; rollDeg: number; reliability: number; measurementGrade: boolean } | null;
}

/**
 * M11.2: rows whose number is projected geometry that a head turn distorts.
 * Roll-based rows (eye line, mouth-corner line) are not here: roll is handled
 * by subtracting the eye line, and it does not shrink widths the way yaw does.
 */
export const POSE_WITHHELD_IDS = new Set([
  "midline",
  "midline-angle",
  "incisal-plane",
  "incisal-asym",
  "incisal-edge-fit",
  "gum-show",
  "buccal",
  "thirds",
  "lower-third",
  "smile-arc",
]);

const wrap90 = (a: number) => { while (a > 90) a -= 180; while (a < -90) a += 180; return a; };

/** Findings from a set of reference lines. Used for the automatic lines and again after the dentist drags them. */
export function measureLines(L: RefLines): ScreenFinding[] {
  const out: ScreenFinding[] = [];
  const pose = L.pose;
  if (pose && pose.reliability >= 0.5) {
    const over = Math.abs(pose.yawDeg) > 10 || Math.abs(pose.pitchDeg) > 10;
    const fromMatrix = L.poseSource === "matrix";
    // Cross-check: the mesh-geometry estimate stays visible when it disagrees, so the two readings never contradict
    // each other silently. Its pitch carries a per-person anchor (fixed nose position between eye line and chin), so
    // a disagreement is reported and the transform is the reading used.
    const g = L.poseMesh;
    const gap = g && fromMatrix ? Math.max(Math.abs(g.yawDeg - pose.yawDeg), Math.abs(g.pitchDeg - pose.pitchDeg)) : 0;
    const cross = g && fromMatrix && gap > 6
      ? ` The face-mesh geometry estimate reads ${r1(Math.abs(g.yawDeg))}° sideways and ${r1(Math.abs(g.pitchDeg))}° up or down on the same photo; its pitch assumes one fixed nose position between the eye line and the chin, so it carries a per-person offset. The model's head transform is the reading used here.`
      : "";
    out.push({
      id: "head-pose",
      label: fromMatrix ? "Head pose (landmark model head transform)" : "Head pose (estimate from the face mesh)",
      value: `turned ${r1(Math.abs(pose.yawDeg))}° sideways, ${r1(Math.abs(pose.pitchDeg))}° up or down`,
      // the band is in geometryFamilies.ts, with the rest of the rows': one place decides what a level means
      level: geometryLevel("head-pose", Math.max(Math.abs(pose.yawDeg), Math.abs(pose.pitchDeg))),
      note: (over
        ? "Over 10° from square-on: widths and width ratios shrink on the turned side and are not reliable. Retake the photo facing the camera square-on."
        : "Small head turn. Widths foreshorten on the turned side roughly by the cosine of the angle, so under about 10° the effect is small.")
        + (fromMatrix
          ? " From the landmark model's own 4x4 face-to-camera transform: a rigid rotation against its canonical face, so it is zero-centred and has no per-person offset. Same source as the capture guide, so this row and the guide cannot disagree."
          : " Heuristic estimate from the face-mesh geometry, not a validated pose measurement; its pitch assumes one fixed nose position and carries a per-person offset.")
        + cross,
    });
  }
  const ipl = L.ipl ? wrap90(ang(L.ipl[0], L.ipl[1])) : null;
  if (L.ipl && ipl !== null) {
    const a = Math.abs(ipl);
    out.push({
      id: "eye-line", label: "Eye line vs image horizontal", value: `${r1(ipl)}°`, level: geometryLevel("eye-line", a),
      note: "Head roll or camera roll: one photo cannot tell which. Above about 2° the other angles below are less reliable; retake level if it matters.",
    });
    if (L.com) {
      const c = wrap90(ang(L.com[0], L.com[1]) - ang(L.ipl[0], L.ipl[1]));
      const ac = Math.abs(c);
      out.push({
        id: "commissure", label: "Mouth-corner line vs eye line", value: `${r1(c)}°`, level: geometryLevel("commissure", ac),
        note: "DSD expects the two roughly parallel. Mouth corners come from the face mesh and move with the expression (about 1 to 2° error).",
      });
    }
  } else {
    out.push({ id: "no-face", label: "Facial references", value: "n/a", level: "note", note: "No whole face in the frame, so eye line, facial midline and mouth-corner line were not measured. Teeth angles below are against the image horizontal only and include any camera tilt." });
  }
  if (L.marks && L.mid) {
    const m = L.marks;
    // distances along the facial midline direction
    const d = Math.hypot(L.mid[1].x - L.mid[0].x, L.mid[1].y - L.mid[0].y) || 1;
    const ux = (L.mid[1].x - L.mid[0].x) / d, uy = (L.mid[1].y - L.mid[0].y) / d;
    const al = (a: P2, b: P2) => (b.x - a.x) * ux + (b.y - a.y) * uy;
    const mid = al(m.glabella, m.subnasale), low = al(m.subnasale, m.menton), up = al(m.subnasale, m.stomion);
    if (mid > 0 && low > 0) {
      const r = low / mid;
      out.push({ id: "thirds", label: "Facial thirds: lower vs middle third", value: `${r1(r * 100)}% (subnasale to menton as a share of glabella to subnasale)`, level: geometryLevel("thirds", r), note: "Glabella, subnasale and menton come from the face mesh and the hair line is not measured, so only middle vs lower is compared (ideal about 100%). Expression and head pitch move these points; about 5 to 10% error." });
      if (up > 0) out.push({ id: "lower-third", label: "Lower third split: subnasale to lips vs lips to menton", value: `1 : ${r1((low - up) / up)}`, level: geometryLevel("lower-third", (low - up) / up), note: "Ideal is about 1 : 2. The lip point is the middle of the lip opening, so a wide smile shifts it." });
    }
  }
  if (L.centralRefusedFdi?.length) {
    const nm = L.centralRefusedFdi.join(" and ");
    out.push({
      id: "midline", label: "Dental midline vs facial midline", value: "not measured", level: "note",
      note: `No midline shift is printed: the dental midline is the gap found between the two central teeth boxes, and ${nm} ${L.centralRefusedFdi.length === 1 ? "has" : "have"} an outline that is not confirmed. A shift in millimetres from an unconfirmed box is not a measurement.`,
    });
  } else if (L.mid && L.dmid && L.cw) {
    const [p, q] = L.mid;
    const my = (L.dmid[0].y + L.dmid[1].y) / 2, mx = (L.dmid[0].x + L.dmid[1].x) / 2;
    const t = q.y === p.y ? 0 : (my - p.y) / (q.y - p.y);
    const dx = mx - (p.x + t * (q.x - p.x));
    const ratio = Math.abs(dx) / Math.max(1, L.cw);
    const sc = scaleOf(L);
    const calibrated = sc.tag === "calibrated";
    const mm = Math.abs(dx) / sc.ppm;
    out.push({
      num: (dx > 0 ? 1 : -1) * (calibrated ? mm : ratio * 100),
      id: "midline", label: "Dental midline vs facial midline",
      value: calibrated ? `${r1(mm)} mm (${r1(ratio * 100)}% of central width) toward ${side(dx)}` : `${r1(ratio * 100)}% of central width toward ${side(dx)}`,
      level: geometryLevel("midline", ratio),
      note: "Tolerance rule (teaching norm, PMC3010027 and PMC6112329): a shift of more than about 2 mm is tolerated when the dental midline is parallel to the facial midline and perpendicular to the eye line, so the shift alone is not a fault; the direction of the dental midline is not measured by this row (the line on the drawing is vertical); the two central outlines' own axes are reported in the traced table and their mean is the best estimate of that direction, so check the tilt by eye before acting on this row. Dental midline is the gap found between the two central teeth boxes; facial midline is the nose-bridge to chin line. Box edges are rough (about 5 to 10% of a central width). Measured in percent of a central width; millimetres only after caliper calibration, never from an assumed iris or tooth width.",
    });
    if (L.dmid) {
      const tilt = wrap90(ang(L.dmid[0], L.dmid[1]) - 90);
      const fm = L.mid ? wrap90(ang(L.mid[0], L.mid[1]) - 90) : 0;
      const d = tilt - fm;
      out.push({ id: "midline-angle", label: "Dental midline angle vs facial midline", value: `${r1(d)}°`, level: geometryLevel("midline-angle", d), note: "Cant is noticed by over 90% of raters at about 4° (evidence, PMC3668882), so 4° is the check threshold; 2° for a note is our own screening choice, not a published norm. Both midlines should be about parallel. The dental midline is vertical unless the dentist drags it, so this is not a measured tilt." });
    }
  }
  if (L.incEdge) {
    const e = L.incEdge;
    const dir = e.worstPct > 0 ? "lower in the photo (a longer crown shows)" : "higher in the photo (a shorter crown shows)";
    const level = geometryLevel("incisal-edge-fit", Math.abs(e.worstPct) / 100);
    out.push({
      id: "incisal-edge-fit",
      label: "Incisal edge line (fitted through the front teeth)",
      value: `${e.within} of ${e.n} biting edges within ${e.tolPct}% of a central width of the fitted curve; the furthest is the ${e.worstRank === 1 ? "first" : e.worstRank === 2 ? "second" : e.worstRank === 3 ? "third" : `${e.worstRank}th`} tooth from the left of the row, at ${r1(Math.abs(e.worstPct))}% ${dir} (fit residual ${e.rmsPct}%)`,
      level,
      note: `A quadratic fitted through the biting edge of each front tooth. The edge is the bottom of the tooth's own mask where the finder kept one${e.fromMask ? " (used here)" : " (none was kept on this photo, so the bottom of each box was used, which is rough to about 5% of a central width)"}, so a difference smaller than ${e.tolPct}% of a central width is inside the read's own error and is not a real step.${e.refusedOut ? ` ${e.refusedOut} ${e.refusedOut === 1 ? "tooth" : "teeth"} whose outline the width check refused ${e.refusedOut === 1 ? "is" : "are"} not in this fit and not counted in the ${e.n}; the row counts verified teeth only.` : ""} This describes the photo, not the bite: an edge that sits high in the photo can be a short crown, wear, or a tilted head, and the same tooth can look different at another angle.`,
    });
  } else if (L.planeRefusedOut) {
    out.push({ id: "incisal-edge-fit", label: "Incisal edge line (fitted through the front teeth)", value: "not measured: too few verified teeth", level: "note", note: `The fit needs at least 4 verified biting edges. ${L.planeRefusedOut} of the front teeth had their outline refused by the width check, and what was left was not enough, so nothing is fitted and no tooth is named.` });
  }
  if (L.cantWithheld || !L.inc) {
    out.push({
      id: "incisal-plane",
      label: ipl === null ? "Incisal plane vs image horizontal" : "Incisal plane cant vs eye line",
      value: "not measured",
      level: "note",
      note: L.cantWithheld
        ? `No cant is printed: ${L.cantWithheld}. The line on the photo is drawn dashed because it is provisional, and it is not a measurement until the outlines it rests on are verified.`
        : `No cant is printed: the fit needs at least 4 verified biting edges and ${L.planeRefusedOut ?? 0} of the front teeth had their outline refused, so nothing was fitted.`,
    });
  }
  if (L.inc && !L.cantWithheld) {
    const rel = wrap90(ang(L.inc[0], L.inc[1]) - (ipl ?? 0));
    const a = Math.abs(rel);
    out.push({
      id: "incisal-plane", label: ipl === null ? "Incisal plane vs image horizontal" : "Incisal plane cant vs eye line", value: `${r1(rel)}° (${rel > 0 ? "patient's left side lower" : "patient's right side lower"})`,
      num: rel, // degrees; + = patient's left side lower
      level: geometryLevel("incisal-plane", rel),
      note: "Line through the incisal edge points of the front upper teeth. Edge points come from the tooth boxes and a curved arch tilts the fit a little, so about 2 to 3° error. The occlusal plane itself needs a profile or an intraoral view.",
    });
  }
  if (L.centralRefusedFdi?.length) {
    const nm = L.centralRefusedFdi.join(" and ");
    out.push({
      id: "gum-show", label: "Gum show at this smile (upper lip edge to top of the central teeth)", value: "not measured", level: "note",
      note: `No gum show is printed: the row is measured from the top of the two central tooth boxes, and ${nm} ${L.centralRefusedFdi.length === 1 ? "has" : "have"} an outline that is not confirmed. A millimetre value built on an unconfirmed box is not a measurement.`,
    });
  } else if (L.marks?.upperLip && L.ctop !== undefined && L.cw) {
    const sc = scaleOf(L);
    const gumPx = L.ctop - L.marks.upperLip.y;
    const goal = "Goal: 0 to 2 mm ok, 2 to 3 mm borderline, above 3 mm gummy. Sources disagree on the limit (about 1 to 2 mm is normal, \"excessive\" is above 2 mm for some authors and 3 to 4 mm for others, and one video study found tolerance differs by sex, up to about 3 mm for female and 1.5 mm for male smiles), so read the band as a guide. Only valid if the photo is a natural posed smile. The top of the tooth box stands in for the gingival margin; on the one photo with hand-marked cervical margins it sat 7 to 21% of the box height above them (median 16%, 7 teeth), so this number is probably too high by 1 to 2 mm, and the lip edge comes from the face mesh";
    if (sc.tag === "calibrated") {
      const gum = gumPx / sc.ppm;
      out.push({
        num: gum,
        id: "gum-show", label: "Gum show at this smile (upper lip edge to top of the central teeth)", value: gum <= 0 ? `none (lip covers about ${r1(-gum)} mm of crown)` : `${r1(gum)} mm`,
        level: geometryLevel("gum-show", gum),
        note: `${goal}; ${sc.text}.`,
      });
    } else {
      const pct = (gumPx / Math.max(1, L.cw)) * 100;
      out.push({
        num: pct,
        id: "gum-show", label: "Gum show at this smile (upper lip edge to top of the central teeth)", value: gumPx <= 0 ? `none (lip covers about ${r1(-pct)}% of a central width of crown)` : `about ${r1(pct)}% of a central width`,
        level: "note",
        note: `${goal}. Measured as a share of a central incisor's width, so the mm band cannot be applied: millimetres only after caliper calibration (enter a measured central width), never from an assumed iris or tooth width.`,
      });
    }
  }
  // M11.2: past +/-10 deg of yaw or pitch the projected geometry behind these
  // numbers is not trustworthy, so the number is withheld and the row says why.
  // The value text and the raw num both go, so nothing downstream can quote it;
  // the row keeps its note and the head-pose row asks for a square-on re-shoot.
  if (pose && pose.reliability >= 0.5 && (Math.abs(pose.yawDeg) > 10 || Math.abs(pose.pitchDeg) > 10)) {
    const why = `head turned ${r1(Math.abs(pose.yawDeg))}° sideways and ${r1(Math.abs(pose.pitchDeg))}° up or down, over the 10° limit this number needs; re-shoot facing the camera square-on`;
    for (const f of out) {
      if (!POSE_WITHHELD_IDS.has(f.id)) continue;
      f.unreliable = f.unreliable ? `${f.unreliable}; ${why}` : why;
      delete f.num;
    }
  }
  // cross-checks between independent estimates: a number that fails one is shown as not reliable
  if (L.marks && L.mid && L.cw) {
    const m = L.marks;
    const gx = m.glabella.x, gy = m.glabella.y, sx = m.subnasale.x, sy = m.subnasale.y;
    const y = m.stomion.y;
    const altX = sy !== gy ? gx + ((y - gy) / (sy - gy)) * (sx - gx) : sx;
    const t = (y - L.mid[0].y) / ((L.mid[1].y - L.mid[0].y) || 1);
    const mainX = L.mid[0].x + t * (L.mid[1].x - L.mid[0].x);
    const d = Math.abs(altX - mainX) / L.cw;
    if (d > 0.5) for (const f of out) if (f.id === "midline" || f.id === "midline-angle") f.unreliable = `two facial midline estimates (glabella to subnasale vs bridge to chin) differ by ${r1(d * 100)}% of a central width at the mouth (face turned or asymmetric)`;
  }
  return out;
}

/** Automatic reference lines from the landmarks, plus whether the dental midline can be trusted. */
export function autoLines(inp: ScreenInput): { lines: RefLines; trusted: boolean; asym: ScreenFinding | null; enough: boolean; centrals?: ScreenTooth[] } {
  const f = inp.face || null;
  const L: RefLines = {};
  if (f) { L.ipl = f.ipl; L.mid = f.mid; L.com = f.com; L.marks = f.marks; L.irisPx = f.irisPx; L.pose = f.pose; L.poseSource = "mesh"; L.poseMesh = f.pose ?? null;
    // One pose source for the whole report. The model's head transform is zero-centred, so it is the reading used
    // whenever the landmarker gives one; the mesh-geometry estimate (whose pitch has a per-person anchor) is kept
    // only as the cross-check below and as the fallback when there is no transform.
    const mp = f.matrixPose ? poseFromMatrixEstimate(f.matrixPose) : null;
    if (mp) { L.pose = mp; L.poseSource = "matrix"; }
  }
  const up = inp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  if (up.length < 4) return { lines: L, trusted: false, asym: null, enough: false };
  const med = up.reduce((s, t) => s + t.cx, 0) / up.length;
  let best = 0;
  for (let i = 0; i < up.length - 1; i++) if (Math.abs((up[i].cx + up[i + 1].cx) / 2 - med) < Math.abs((up[best].cx + up[best + 1].cx) / 2 - med)) best = i;
  const A = up[best], B = up[best + 1];
  const midX = inp.region.x0 + (A.bx + A.bw + B.bx) / 2;
  const top = inp.region.y0 + Math.min(A.by, B.by), bot = inp.region.y0 + Math.max(A.by + A.bh, B.by + B.bh);
  L.cw = (A.bw + B.bw) / 2;
  L.ctop = inp.region.y0 + (A.by + B.by) / 2;
  // the dental midline is only trusted when 3 teeth sit each side and the two sides have similar width (same rule as the design)
  const nl = best + 1, nr = up.length - best - 1;
  const first = up[Math.max(0, best - 2)], last = up[Math.min(up.length - 1, best + 3)];
  const spanL = A.bx + A.bw - first.bx, spanR = last.bx + last.bw - B.bx;
  const trusted = nl >= 3 && nr >= 3 && Math.abs(spanL - spanR) / Math.max(spanL, spanR) <= 0.3;
  if (trusted) L.dmid = [{ x: midX, y: top }, { x: midX, y: bot }];
  const lo = Math.max(0, best - 2), hi = Math.min(up.length - 1, best + 3);
  // A refused tooth contributes no edge point and no cant. Its centre comes from the resolved table, so this test is the
  // table's own verdict rather than a second opinion about the box.
  const refusedCx = inp.refusedCx ?? [];
  const isRefused = (t: ScreenTooth) => refusedCx.some((x) => Math.abs(inp.region.x0 + t.bx + t.bw / 2 - x) < t.bw * 0.6);
  const rowAll = up.slice(lo, hi + 1);
  const rowKept = rowAll.filter((t) => !isRefused(t));
  L.planeRefusedOut = rowAll.length - rowKept.length;
  const pts = rowKept.map((t) => ({ x: inp.region.x0 + t.bx + t.bw / 2, y: inp.region.y0 + t.by + t.bh }));
  if (pts.length >= 4) {
    const mx = pts.reduce((s, q) => s + q.x, 0) / pts.length, my = pts.reduce((s, q) => s + q.y, 0) / pts.length;
    let sxx = 0, sxy = 0;
    for (const q of pts) { sxx += (q.x - mx) ** 2; sxy += (q.x - mx) * (q.y - my); }
    const k = sxx ? sxy / sxx : 0;
    const x0 = Math.min(...pts.map((q) => q.x)), x1 = Math.max(...pts.map((q) => q.x));
    L.inc = [{ x: x0, y: my + k * (x0 - mx) }, { x: x1, y: my + k * (x1 - mx) }];
  }
  // Incisal edge line: a quadratic through the biting edge of each front tooth, and each tooth's distance from it.
  // The edge is the bottom of the tooth's own mask when the finder kept one (a traced edge), otherwise the bottom of
  // its box (rough, about 5% of a central width). A deviation smaller than that error is not reported as a deviation.
  const cwPx = L.cw;
  if (pts.length >= 4 && cwPx) {
    const edgeOf = (t: ScreenTooth): { x: number; y: number; fromMask: boolean } => {
      const own = t.own;
      if (own && own.width > 4 && own.height > 4) {
        const stride = Math.max(1, Math.round(own.data.length / (own.width * own.height)));
        const ch = stride >= 4 ? 3 : 0;
        const x0 = Math.floor(own.width * 0.2), x1 = Math.ceil(own.width * 0.8);
        for (let y = own.height - 1; y >= 0; y--) {
          let n = 0;
          for (let x = x0; x < x1; x++) if (own.data[(y * own.width + x) * stride + ch] > 0) n++;
          if (n >= 3) return { x: inp.region.x0 + t.bx + t.bw / 2, y: inp.region.y0 + t.by + y, fromMask: true };
        }
      }
      return { x: inp.region.x0 + t.bx + t.bw / 2, y: inp.region.y0 + t.by + t.bh, fromMask: false };
    };
    const row = rowKept;
    const e = row.map(edgeOf);
    const n = e.length;
    const mx = e.reduce((s2, q) => s2 + q.x, 0) / n;
    const xs = e.map((q) => q.x - mx), ys = e.map((q) => q.y);
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (let k = 0; k < n; k++) { const rr = [1, xs[k], xs[k] * xs[k]]; for (let i = 0; i < 3; i++) { v[i] += rr[i] * ys[k]; for (let j = 0; j < 3; j++) M[i][j] += rr[i] * rr[j]; } }
    const det3 = (mm: number[][]) => mm[0][0] * (mm[1][1] * mm[2][2] - mm[1][2] * mm[2][1]) - mm[0][1] * (mm[1][0] * mm[2][2] - mm[1][2] * mm[2][0]) + mm[0][2] * (mm[1][0] * mm[2][1] - mm[1][1] * mm[2][0]);
    const D = det3(M);
    if (Math.abs(D) > 1e-9) {
      const sol = [0, 1, 2].map((cc) => det3(M.map((r2, i) => r2.map((x2, j) => (j === cc ? v[i] : x2)))) / D);
      const dev = ys.map((y, k) => y - (sol[0] + sol[1] * xs[k] + sol[2] * xs[k] * xs[k]));
      let worst = 0;
      for (let k = 1; k < n; k++) if (Math.abs(dev[k]) > Math.abs(dev[worst])) worst = k;
      const rms = Math.sqrt(dev.reduce((s2, d) => s2 + d * d, 0) / n);
      const tolPct = 6; // the box-bottom read is good to about 5% of a central width, so nothing under this is a deviation
      L.incEdge = {
        n,
        worstRank: worst + 1,
        worstPct: Math.round((dev[worst] / cwPx) * 1000) / 10,
        rmsPct: Math.round((rms / cwPx) * 1000) / 10,
        within: dev.filter((d) => Math.abs(d / cwPx) * 100 <= tolPct).length,
        tolPct,
        fromMask: e.some((q) => q.fromMask),
        refusedOut: L.planeRefusedOut,
      };
    }
  }
  let asym: ScreenFinding | null = null;
  if (trusted) {
    const dh = ((B.by + B.bh) - (A.by + A.bh)) / Math.max(1, (A.bh + B.bh) / 2);
    asym = {
      id: "incisal-asym", label: "Central incisal edges, height difference", value: `${r1(Math.abs(dh) * 100)}% of central length (${dh > 0 ? "patient's left lower" : "patient's right lower"})`,
      level: Math.abs(dh) > 0.12 ? "check" : Math.abs(dh) > 0.06 ? "note" : "ok",
      note: "From the bottom of the two central tooth boxes. Includes any plane cant, and box bottoms are rough (about 5%).",
    };
  }
  return { lines: L, trusted, asym, enough: true, centrals: [A, B] };
}

/** M7 inventory for this photo: the midline reference is the facial midline when a face was found, else the mean tooth centre (labeled tentative inside the inventory). */
export function inventoryOf(inp: ScreenInput): FdiInventory {
  const up = inp.teeth.filter((t) => t.incisalDown);
  const refX = inp.face?.mid
    ? (inp.face.mid[0].x + inp.face.mid[1].x) / 2 - inp.region.x0
    : up.length
      ? up.reduce((s, t) => s + t.cx, 0) / up.length
      : 0;
  return buildInventory(inp.teeth, refX);
}

export function screen(inp: ScreenInput): ScreenFinding[] {
  const { lines, trusted, asym, enough } = autoLines(inp);
  const out = measureLines(lines);
  const inv = inventoryOf(inp);
  const invRow = inventoryFinding(inv);
  out.push({ id: "fdi-inventory", label: "Slots visible in this photo", value: invRow.value, level: invRow.level, note: invRow.note });
  if (!enough) {
    out.push({ id: "no-teeth", label: "Upper teeth", value: "n/a", level: "note", note: "Fewer than 4 upper teeth were found, so no dental measurements were made." });
    return out;
  }
  if (!trusted && !lines.centralRefusedFdi?.length) out.push({ id: "midline-unreliable", label: "Dental midline and central edges", value: "n/a", level: "note", note: "The row found is not symmetric enough (fewer than 3 teeth on a side, or the two sides differ by more than 30% in width, e.g. a missing, broken or merged tooth), so the dental midline and the central edge heights were not measured. Mark them by eye." });
  if (asym) out.push(asym);
  out.push(...smileArcFindings(inp));
  out.push(...endSideFindings(inp));
  // M8.2 (partial): orthodontic hardware sits INSIDE the tooth masks, so the edges and the numbers built from them can
  // be off. Masking the brackets out of the masks needs labelled bracket photos, which the set does not have; the rows
  // are marked unreliable instead, so a hardware photo never reads as a clean measurement.
  if (hardwareInTeeth(inp.teeth)) {
    const hwText = "appliance hardware (brackets, wires or elastics) may sit on the incisal edges";
    for (const row of out) if (row.id === "incisal-plane" || row.id === "incisal-asym" || row.id === "smile-arc") row.unreliable = hwText;
    out.push({
      id: "appliance", label: "Appliance hardware inside the tooth outlines", value: "braces or other hardware suspected", level: "note",
      note: `Sharp edges or a blue cast inside most tooth masks read like brackets, wires or elastics. This is a guess from colour and edges, not a trained detector: on the M9 check it caught 2 of 3 braces photos and raised 1 false alarm on a mouth with no braces. The hardware stays inside the masks, so the incisal plane, the central edge difference and the smile arc are marked unreliable here. Masking it out of the outlines needs labelled bracket photos, which we do not have. Check those rows by eye.`,
    });
  }
  // Item 4: a row a gap took off the page leaves a name instead of a hole. `present` is the ids actually built above, so a gap
  // row can never appear beside the row it says is missing, and a gap that costs nothing prints nothing.
  out.push(...gapRows(inp, new Set(out.map((r) => r.id)), { pxPerMm: lines.pxPerMm }));
  return out;
}

/** Outer-side visibility: a side where the row stops short of the mouth corner or ends in a sliver is labelled, never shown as a confident gap. */
export function endSideFindings(inp: ScreenInput): ScreenFinding[] {
  const up = inp.teeth.filter((t) => t.incisalDown);
  const es = endSides(up, inp.region, inp.face?.mouthInner ?? null);
  const text = endSideText(es);
  if (!text) return [];
  const reach = (x: EndSide) => (x.reachTeeth === null ? "" : ` (the row ends about ${r1(x.reachTeeth)} tooth widths from the mouth corner)`);
  return [{
    id: "end-sides", label: "Outer teeth at the ends of the row", value: text, level: "note",
    note: `${es.left.low ? `Left side${reach(es.left)}. ` : ""}${es.right.low ? `Right side${reach(es.right)}. ` : ""}The outer teeth there are too thin, too dark or not found, so no gap, missing tooth or buccal corridor is claimed at that side and no tooth is added. A gap is only reported between two teeth whose boundaries are both visible. Check that side by eye.`,
  }];
}

/** Smile arc class and buccal corridor from the face mesh lip points and the tooth boxes. Informational: no published cut-offs are used,
 * the classes below are our own screening choice and tooth box bottoms are rough, so every row says check by eye. */
export function smileArcFindings(inp: ScreenInput): ScreenFinding[] {
  const f = inp.face;
  const up = inp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  if (!f || !f.lowerLip || f.lowerLip.length < 5 || up.length < 5) return [];
  const mid = up.reduce((s, t) => s + t.cx, 0) / up.length;
  const six = [...up].sort((a, b) => Math.abs(a.cx - mid) - Math.abs(b.cx - mid)).slice(0, 6).sort((a, b) => a.cx - b.cx);
  if (six.length < 5) return [];
  const th = Math.atan2(f.ipl[1].y - f.ipl[0].y, f.ipl[1].x - f.ipl[0].x), c = Math.cos(-th), s_ = Math.sin(-th);
  const rot = (p: P2): P2 => ({ x: p.x * c - p.y * s_, y: p.x * s_ + p.y * c });
  const x0 = inp.region.x0, y0 = inp.region.y0;
  const edge = (t: ScreenTooth) => rot({ x: x0 + t.cx, y: y0 + t.by + t.bh });
  const e = six.map(edge);
  const n = e.length;
  const outer = (e[0].y + e[n - 1].y) / 2;
  const cen = n === 6 ? (e[2].y + e[3].y) / 2 : e[Math.floor(n / 2)].y;
  const cw = (six[Math.floor(n / 2)].bw + six[Math.floor(n / 2) - 1].bw) / 2 || 1;
  const si = cen - outer;
  const lip = f.lowerLip.map(rot).sort((a, b) => a.x - b.x);
  const at = (x: number) => { for (let i = 0; i < lip.length - 1; i++) if (x >= lip[i].x && x <= lip[i + 1].x) { const k = (x - lip[i].x) / ((lip[i + 1].x - lip[i].x) || 1); return lip[i].y + k * (lip[i + 1].y - lip[i].y); } return NaN; };
  const lm = lip[Math.floor(lip.length / 2)].y;
  const lo = (at(e[0].x) + at(e[n - 1].x)) / 2;
  const sl = lm - lo;
  const out: ScreenFinding[] = [];
  // M4: quadratic fit through the incisal edge points (roll-corrected), RMS residual as a share of a central width.
  // Large residual = the edges do not form a smooth arc at all (broken/worn edges or a rough read), so the class means less.
  let residPct: number | null = null;
  if (n >= 4) {
    const mx = e.reduce((a2, p) => a2 + p.x, 0) / n;
    const xs = e.map((p) => p.x - mx), ys = e.map((p) => p.y);
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (let k = 0; k < n; k++) { const rr = [1, xs[k], xs[k] * xs[k]]; for (let i = 0; i < 3; i++) { v[i] += rr[i] * ys[k]; for (let j = 0; j < 3; j++) M[i][j] += rr[i] * rr[j]; } }
    const det3 = (mm: number[][]) => mm[0][0] * (mm[1][1] * mm[2][2] - mm[1][2] * mm[2][1]) - mm[0][1] * (mm[1][0] * mm[2][2] - mm[1][2] * mm[2][0]) + mm[0][2] * (mm[1][0] * mm[2][1] - mm[1][1] * mm[2][0]);
    const D = det3(M);
    if (Math.abs(D) > 1e-9) {
      const sol = [0, 1, 2].map((cc) => det3(M.map((row2, i) => row2.map((x2, j) => (j === cc ? v[i] : x2)))) / D);
      let se = 0;
      for (let k = 0; k < n; k++) { const dd = ys[k] - (sol[0] + sol[1] * xs[k] + sol[2] * xs[k] * xs[k]); se += dd * dd; }
      residPct = Math.round(Math.sqrt(se / n) / cw * 1000) / 10;
    }
  }
  if (Number.isFinite(sl)) {
    const flatTol = 0.04 * cw;
    let cls: string, why = "";
    if (si < -flatTol) cls = "reverse";
    else if (Math.abs(si) <= flatTol || (sl > flatTol && si / sl < 0.5)) cls = "flat";
    else cls = "consonant";
    why = `incisal curve sag ${r1((si / cw) * 100)}% of a central width, lower lip curve sag ${r1((sl / cw) * 100)}%${residPct !== null ? `, quadratic fit residual ${residPct}%` : ""}`;
    out.push({ id: "smile-arc", label: "Smile arc (estimated class)", value: `${cls} (${why})`, level: cls === "consonant" ? "ok" : "note", note: `Consonant = incisal edges follow the lower lip curve, flat = less curved than the lip, reverse = centrals higher than the canines (concept: PMC8279119). The class boundaries (flat when the curve sags under 4% of a central width or under half of the lip curve) are our own screening choice, not published cut-offs.${residPct !== null ? ` The residual is the RMS distance of the edge points from a fitted quadratic as a share of a central width: under about 5% the edges form a smooth arc, above that the class rests on jagged edges or a rough read.` : ""} Tooth box bottoms are rough, so confirm by eye.` });
  }
  if (f.mouthInner) {
    const mw = Math.abs(rot(f.mouthInner[1]).x - rot(f.mouthInner[0]).x);
    const tw = Math.abs(rot({ x: x0 + six[n - 1].bx + six[n - 1].bw, y: 0 }).x - rot({ x: x0 + six[0].bx, y: 0 }).x);
    const lowText = endSideText(endSides(up, inp.region, f.mouthInner));
    if (mw > 0 && tw < mw) out.push({ ...(lowText ? { unreliable: lowText } : {}), id: "buccal", label: "Buccal corridor (informational)", value: `${r1(((mw - tw) / mw) * 100)}% of the smile width (both sides together; ${n} teeth used)`, level: "ok", note: "Dark space beside the last visible tooth. Evidence on whether it affects attractiveness is mixed (PMC8926359), so there is no goal and this never raises a flag. It depends on how many teeth were detected." });
  }
  return out;
}

/** Maxillary incisor display at rest: from the lower edge of the upper lip (inner lip, face mesh) to the lower edge of the two central tooth boxes,
 * measured on a separate relaxed-lip photo. Millimetres only with a caliper calibration (pxPerMm); otherwise pixels (Supplement M11:
 * no assumed iris or tooth width as a scale reference). The iris is still used for dimensionless lip-gap ratios only.
 * Informational: average 1.91 mm in men and 3.40 mm in women, falling with age (Vig and Brundo, summarised at
 * https://www.jco-online.com/archive/2005/03/155-overview-the-eight-components-of-a-balanced-smile/). No flag is raised. */
export function restDisplay(inp: ScreenInput, pxPerMm?: number): { mm: number | null; px: number; errPct: number; text: string } | null {
  const f = inp.face;
  const up = inp.teeth.filter((t) => t.incisalDown).sort((a, b) => a.cx - b.cx);
  if (!f || !f.marks?.upperLip) return null;
  if (up.length < 2) {
    // no teeth found: say "not visible" only when the mesh shows the lips shut (inner gap under 15% of an iris, about 1.7 mm)
    const lo = f.lowerLip && f.lowerLip.length > 5 ? f.lowerLip[5] : null;
    const gap = lo && f.irisPx ? Math.hypot(lo.x - f.marks.upperLip.x, lo.y - f.marks.upperLip.y) / f.irisPx : null;
    if (gap !== null && gap < 0.15) return { mm: 0, px: 0, errPct: 0, text: "Lips closed and no upper teeth found below the upper lip, so no incisor is visible at rest (0 mm, not a measurement of the tooth position)" };
    return { mm: null, px: 0, errPct: 0, text: "No upper front teeth were found, so the display at rest could not be measured" };
  }
  const mid = up.reduce((s, t) => s + t.cx, 0) / up.length;
  const cen = [...up].sort((a, b) => Math.abs(a.cx - mid) - Math.abs(b.cx - mid)).slice(0, 2);
  const th = Math.atan2(f.ipl[1].y - f.ipl[0].y, f.ipl[1].x - f.ipl[0].x), c = Math.cos(-th), s = Math.sin(-th);
  const ry = (p: P2) => p.x * s + p.y * c;
  const lipY = ry(f.marks.upperLip);
  const edgeY = cen.reduce((a, t) => a + ry({ x: inp.region.x0 + t.cx, y: inp.region.y0 + t.by + t.bh }), 0) / cen.length;
  const px = edgeY - lipY;
  // geometry: a tooth seen at rest lies inside the lip opening, so a box edge below the lower inner lip means the box holds more than the visible tooth
  const lo = f.lowerLip && f.lowerLip.length > 5 && f.irisPx ? f.lowerLip[5] : null;
  if (lo && f.irisPx) {
    const gapPx = ry(lo) - lipY;
    if (px > gapPx + 0.1 * f.irisPx) return { mm: null, px, errPct: 0, text: `The tooth box reaches below the lower lip, so it includes more than the visible tooth. The incisor display can be at most the lip opening, about ${pxPerMm ? `${Math.max(0, gapPx / pxPerMm).toFixed(1)} mm` : `${Math.max(0, Math.round(gapPx))} px`} here; not measured` };
  }
  if (!pxPerMm) return { mm: null, px, errPct: 0, text: `${Math.max(0, Math.round(px))} px; millimetres need caliper calibration (enter a measured central width)` };
  const mm = px / pxPerMm;
  return { mm: Math.max(0, mm), px, errPct: 15, text: mm <= 0 ? "central edges are not below the upper lip" : mm > 8 ? "Over 8 mm is more than a relaxed lip shows, so this photo is probably a smile, not a rest photo. Retake with the lips relaxed" : "" };
}

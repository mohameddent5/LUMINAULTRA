/**
 * Head pose for the capture guide, from two independent sources.
 *
 * 1. The face landmarker can return a 4x4 facial transformation matrix: the rigid transform that places a canonical
 *    face model in the camera. Decomposed, that is a true head rotation, zero-centred on its own (no per-person anchor),
 *    which is what a "head straight" gate needs.
 * 2. The landmark geometry (cheek asymmetry, cheek depth, eye line) gives a second, independent estimate. It is
 *    zero-centred for yaw and roll but needs the frame aspect ratio for roll, and its pitch has a per-person anchor,
 *    so pitch is taken from the matrix only.
 *
 * The guide uses the matrix as the primary reading and the landmark estimate as a cross-check: when the two disagree
 * the gate refuses instead of picking one. Both numbers are shown in the debug readout.
 */
const DEG = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export interface MatrixPose { yawDeg: number; pitchDeg: number; rollDeg: number }

/** Euler angles (pitch about X, yaw about Y, roll about Z) from the landmarker's 4x4 matrix, column-major. */
export function poseFromMatrix(m: ArrayLike<number> | null | undefined): MatrixPose | null {
  if (!m || m.length < 16) return null;
  const R = (r: number, c: number) => Number(m[c * 4 + r]);
  const r00 = R(0, 0), r10 = R(1, 0), r20 = R(2, 0), r21 = R(2, 1), r22 = R(2, 2);
  if (![r00, r10, r20, r21, r22].every(Number.isFinite)) return null;
  const sy = Math.hypot(r00, r10);
  const pitch = sy > 1e-6 ? Math.atan2(r21, r22) : Math.atan2(-R(1, 2), R(1, 1));
  const yaw = Math.atan2(-r20, sy);
  const roll = sy > 1e-6 ? Math.atan2(r10, r00) : 0;
  if (![pitch, yaw, roll].every(Number.isFinite)) return null;
  return { pitchDeg: pitch * DEG, yawDeg: yaw * DEG, rollDeg: roll * DEG };
}

export type P3 = { x: number; y: number };
/**
 * Roll from the outer eye corners, with the frame aspect ratio applied. Normalised landmark coordinates are divided by
 * the frame width and height separately, so an uncorrected atan2 of them reports a roll that depends on the video
 * shape (a 3:4 portrait frame reads several degrees off a level head). `aspect` is width / height.
 */
export function rollFromEyeLine(points: readonly P3[], aspect: number): number | null {
  const a = points[33], b = points[263];
  if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(b.x)) return null;
  const dx = b.x - a.x, dy = (b.y - a.y) * (Number.isFinite(aspect) && aspect > 0 ? aspect : 1);
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return null;
  return Math.atan2(dy, dx) * DEG;
}

export interface HeadStraightInput {
  matrix: MatrixPose | null;
  /** Landmark-based yaw (cheek asymmetry and cheek depth), degrees. */
  landmarkYawDeg: number | null;
  /** Landmark-based roll with the aspect ratio applied, degrees. */
  landmarkRollDeg: number | null;
  limits: { yawDeg: number; pitchDeg: number; rollDeg: number; agreementDeg: number };
  /** Session mode: the head turn this shot is meant to be taken at. Yaw is judged against it, not against zero. */
  targetYawDeg?: number | null;
}
export interface HeadStraight {
  pass: boolean;
  yawDeg: number; pitchDeg: number; rollDeg: number;
  /** Where the numbers came from. */
  source: "matrix" | "landmarks";
  /** Largest disagreement between the two yaw/roll readings, degrees, or null when there is only one reading. */
  disagreementDeg: number | null;
  reason: string;
  value: string;
}
export function headStraight(i: HeadStraightInput): HeadStraight {
  const L = i.limits;
  const m = i.matrix;
  const yawDeg = m ? m.yawDeg : i.landmarkYawDeg ?? NaN;
  const pitchDeg = m ? m.pitchDeg : NaN;
  const rollDeg = m ? m.rollDeg : i.landmarkRollDeg ?? NaN;
  const source: "matrix" | "landmarks" = m ? "matrix" : "landmarks";
  let disagreementDeg: number | null = null;
  if (m && i.landmarkYawDeg !== null) disagreementDeg = Math.abs(m.yawDeg - i.landmarkYawDeg);
  if (m && i.landmarkRollDeg !== null) disagreementDeg = Math.max(disagreementDeg ?? 0, Math.abs(m.rollDeg - i.landmarkRollDeg));
  const f = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "n/a");
  // A bigger head turn makes the two estimates diverge by nature (the mesh yaw is a projection approximation), so the
  // allowance grows with the angle instead of being one number that would block every turned shot.
  const allowance = L.agreementDeg + 0.6 * Math.abs(Number.isFinite(yawDeg) ? yawDeg : 0);
  const value = m
    ? `yaw ${f(yawDeg)}/${L.yawDeg} deg, pitch ${f(pitchDeg)}/${L.pitchDeg}, roll ${f(rollDeg)}/${L.rollDeg}${disagreementDeg !== null ? `, mesh vs landmark gap ${f(disagreementDeg)}/${allowance.toFixed(1)}` : ""}`
    : `mesh pose unavailable, landmark yaw ${f(yawDeg)}/${L.yawDeg} deg, landmark roll ${f(rollDeg)}/${L.rollDeg}`;
  if (!Number.isFinite(yawDeg) || !Number.isFinite(rollDeg)) return { pass: false, yawDeg, pitchDeg, rollDeg, source, disagreementDeg, reason: "no pose", value };
  if (m && disagreementDeg !== null && disagreementDeg > allowance) {
    return { pass: false, yawDeg, pitchDeg, rollDeg, source, disagreementDeg, reason: "the two pose readings disagree", value };
  }
  const bad: string[] = [];
  const target = i.targetYawDeg ?? null;
  const yawErr = target === null ? yawDeg : yawDeg - target;
  if (Math.abs(yawErr) > L.yawDeg) bad.push("yaw");
  if (m && Math.abs(pitchDeg) > L.pitchDeg) bad.push("pitch");
  if (Math.abs(rollDeg) > L.rollDeg) bad.push("roll");
  return { pass: bad.length === 0, yawDeg, pitchDeg, rollDeg, source, disagreementDeg, reason: bad.length ? bad.join(", ") : "ok", value };
}

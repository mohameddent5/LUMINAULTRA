// dsdCalibration.ts
// Turns the "needs outside information" refusals into measured values.
// Every function refuses (returns status != "OK") rather than guessing.

export type Result<T> = ({ status: "OK" } & T) | { status: string; reason: string };

// ---------- 1. Scale (item 6): reference object or one calipered tooth ----------
export function scaleFromReference(refPx: number, refMm: number, refPxSd = 0.5, refMmSd = 0.1): Result<{ mmPerPx: number; mmPerPxSd: number; refMmSd: number }> {
  if (!(refPx > 20)) return { status: "REF_TOO_SMALL", reason: `reference spans ${refPx}px, need > 20` };
  if (!(refMm > 0)) return { status: "REF_BAD_SIZE", reason: "reference size must be > 0 mm" };
  const mmPerPx = refMm / refPx;
  // The reference's DECLARED size is an input with its own error. Leaving it out understates every millimetre
  // in the frame, and it is usually the larger term: 0.1 mm on an 8.5 mm reference beats 0.5 px on 100 px.
  return { status: "OK", mmPerPx, mmPerPxSd: mmPerPx * Math.hypot(refPxSd / refPx, refMmSd / refMm), refMmSd };
}

// ---------- 2. Camera pitch (items 1, 2): flat card held at the incisal plane ----------
// A card of known W x H mm, held facing the lens, appears foreshortened vertically
// by cos(pitch). Ratio of vertical to horizontal px-per-mm gives cos(pitch).
export function pitchFromCard(
  cardWpx: number, cardHpx: number, cardWmm: number, cardHmm: number
): Result<{ pitchDeg: number; verticalScale: number; note: string }> {
  const ratio = (cardHpx / cardHmm) / (cardWpx / cardWmm);
  if (!isFinite(ratio) || ratio <= 0) return { status: "CARD_BAD", reason: "card measurements invalid" };
  if (ratio > 1.03) return { status: "CARD_INCONSISTENT", reason: `vertical scale ${ratio.toFixed(2)} > 1: card is tilted or mismeasured` };
  const v = Math.min(ratio, 1);
  // The ratio measures cos(pitch)/cos(yaw) COMBINED. It equals cos(pitch) alone only if yaw is 0, so the name
  // pitchDeg is a special case, not a reading. Same declaration dsdRuler makes with its plane argument.
  return { status: "OK", pitchDeg: (Math.acos(v) * 180) / Math.PI, verticalScale: v,
           note: "verticalScale is cos(pitch)/cos(yaw) combined; equals cos(pitch) only if the camera yaw is 0" };
}
// Only allow length/proportion edits when pitch is known and small enough to trust.
export function correctLengthPx(lengthPx: number, verticalScale: number, maxPitchDeg = 15): Result<{ lengthPx: number }> {
  const pitch = (Math.acos(verticalScale) * 180) / Math.PI;
  if (pitch > maxPitchDeg) return { status: "PITCH_TOO_LARGE", reason: `${pitch.toFixed(1)} deg > ${maxPitchDeg}; retake` };
  return { status: "OK", lengthPx: lengthPx / verticalScale };
}

// ---------- 3. Targets from your own cases (items 5, 7) ----------
export interface Case { widthMm: number; lengthMm: number; }
const CITED_TARGET = { ratio: 0.8, source: "literature, NOT your population" };

export function learnTarget(cases: Case[], minN = 30) {
  const r = cases.filter(c => c.widthMm > 0 && c.lengthMm > 0).map(c => c.widthMm / c.lengthMm).sort((a, b) => a - b);
  if (r.length < minN)
    return { status: "INSUFFICIENT_CASES", n: r.length, needed: minN, fallback: CITED_TARGET };
  const q = (p: number) => r[Math.min(r.length - 1, Math.floor(p * r.length))];
  return { status: "OK", n: r.length, median: q(0.5), band: [q(0.1), q(0.9)] as [number, number], source: "your cases" };
}

// ---------- 4. "Two instruments disagree" is a finding, not a refusal (item 9) ----------
export interface Cand { y: number; gradient: number; }
export function reconcileEdge(a: Cand, b: Cand, tolPx: number, dominance = 1.5) {
  const spread = Math.abs(a.y - b.y);
  if (spread <= tolPx) return { status: "AGREE", y: (a.y + b.y) / 2, uncertaintyPx: spread / 2 };
  const [hi, lo] = a.gradient >= b.gradient ? [a, b] : [b, a];
  if (hi.gradient >= dominance * lo.gradient) return { status: "RESOLVED_BY_SHARPNESS", y: hi.y, uncertaintyPx: spread / 2 };
  // Report both so the page can draw both candidates and say what it cannot tell apart.
  return { status: "TWO_CANDIDATES", candidates: [a.y, b.y], spreadPx: spread };
}

// ---------- 5. Colour-robust enamel mask (blue object, frame 045504) ----------
// Instead of refusing the frame, exclude strongly blue pixels (CIELAB b* very negative)
// and measure on what is left, but refuse only if too little enamel survives.
export function enamelMask(lab: { L: number; a: number; b: number }[], minKeep = 0.6) {
  // NOTE: this is a SECOND definition of "blue" in the module set. dsdRuler.blueMask uses HSV hue 170-230,
  // S > 0.35, V > 0.24. A pixel can be excluded from enamel here and not detected as the ruler there. One
  // definition has to win, or the ruler gets measured on pixels this function already called an artifact.
  const keep = lab.map(p => !(p.b < -15) && p.L > 40);
  const frac = keep.filter(Boolean).length / lab.length;
  return frac >= minKeep
    ? { status: "OK", keep, keptFraction: frac }
    : { status: "TOO_LITTLE_ENAMEL", reason: `only ${(frac * 100).toFixed(0)}% of pixels usable after excluding blue`, keptFraction: frac };
}

// ---------- 6. Self-tests (item 8): run with `npx tsx dsdCalibration.ts` ----------
function eq(a: unknown, b: unknown, m: string) { if (a !== b) throw new Error(`FAIL ${m}: ${a} !== ${b}`); }
function ok(c: boolean, m: string) { if (!c) throw new Error(`FAIL ${m}`); }
function near(a: number, b: number, t: number, m: string) { if (Math.abs(a - b) > t) throw new Error(`FAIL ${m}: ${a} vs ${b}`); }
export function selfTest() {
  const s = scaleFromReference(100, 8.5) as any; near(s.mmPerPx, 0.085, 1e-9, "scale");
  const p = pitchFromCard(200, 100, 85.6, 53.98) as any; eq(p.status, "OK", "pitch ok");
  const flat = pitchFromCard(200, 126.3, 85.6, 53.98) as any; near(flat.pitchDeg, 0, 1, "flat card ~0 deg");
  eq((pitchFromCard(200, 300, 85.6, 53.98) as any).status, "CARD_INCONSISTENT", "tilted card");
  eq(learnTarget([{ widthMm: 8, lengthMm: 10 }]).status, "INSUFFICIENT_CASES", "few cases");
  const many = Array.from({ length: 30 }, (_, i) => ({ widthMm: 8 + i * 0.02, lengthMm: 10 }));
  eq(learnTarget(many).status, "OK", "30 cases");
  eq(reconcileEdge({ y: 100, gradient: 5 }, { y: 101, gradient: 5 }, 3).status, "AGREE", "agree");
  eq(reconcileEdge({ y: 100, gradient: 9 }, { y: 140, gradient: 5 }, 3).status, "RESOLVED_BY_SHARPNESS", "sharp");
  eq(reconcileEdge({ y: 100, gradient: 5 }, { y: 140, gradient: 5 }, 3).status, "TWO_CANDIDATES", "two");
  eq(enamelMask([{ L: 80, a: 2, b: 10 }, { L: 50, a: 0, b: -30 }], 0.6).status, "TOO_LITTLE_ENAMEL", "blue");
  // REGRESSION: the reference's declared size must be in the scale's error, not only the pixel edges
  const r0 = scaleFromReference(100, 8.5, 0.5, 0) as any, r1 = scaleFromReference(100, 8.5, 0.5, 0.1) as any;
  ok(r1.mmPerPxSd > 1.5 * r0.mmPerPxSd, `a 0.1 mm reference must widen the scale sd: ${r0.mmPerPxSd} -> ${r1.mmPerPxSd}`);
  ok(typeof (pitchFromCard(200, 100, 85.6, 53.98) as any).note === "string", "the card's combined factor is declared");
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1] ? /dsdCalibration(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false) console.log(selfTest());

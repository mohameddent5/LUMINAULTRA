// dsdRobust.ts
// PRINCIPLE: decide only when the answer is the same for every plausible capture condition.
// Two kinds of function live here, and the difference matters:
//  (A) SAME-PHOTO COMPARISONS (centralLengthRatio, levelFromTwoEdges): both numbers come from one
//      photograph, so a bias shared by both (scale, pitch foreshortening) cancels in the comparison.
//      That cancellation is why they need no camera angle. It does NOT cancel everything: see roll below.
//  (B) ABSOLUTE CLAIMS (decideProportion): a shared bias does not cancel, so the verdict is only valid
//      inside DECLARED bounds on pitch and yaw. Outside them it is void, and the output says so.

export interface Bounds { maxPitchDeg: number; maxYawDeg: number; maxRollDeg: number; }
export const DEFAULT_BOUNDS: Bounds = { maxPitchDeg: 20, maxYawDeg: 10, maxRollDeg: 5 };
const rad = (d: number) => (d * Math.PI) / 180;

// (A1) Left/right central length ratio. Length = edge minus gingival margin per tooth, so roll
// shifts both ends of each tooth together; pitch scales both teeth equally. Second-order error only
// (the two teeth sit at slightly different depths).
export function centralLengthRatio(lenL: number, lenR: number, sdL: number, sdR: number) {
  const r = lenL / lenR;
  const sd = r * Math.hypot(sdL / lenL, sdR / lenR);
  return { ratio: r, sd, differs: Math.abs(r - 1) > 2 * sd };
}

// (A2) Incisal level offset between two edges. Pitch scales the offset but cannot flip its sign or
// create one, so pitch is safe. ROLL is not: a rolled head tilts the incisal line by width*sin(roll)
// with no real asymmetry. So we subtract the largest offset roll alone could explain.
export function levelFromTwoEdges(yL: number, yR: number, sdL: number, sdR: number,
                                  interEdgeDistPx: number, maxRollDeg = DEFAULT_BOUNDS.maxRollDeg) {
  const d = yR - yL, sd = Math.hypot(sdL, sdR);
  const rollAllowance = interEdgeDistPx * Math.sin(rad(maxRollDeg));
  const beyondRoll = Math.max(0, Math.abs(d) - rollAllowance);
  return { offsetPx: d, sd, rollAllowancePx: rollAllowance,
           significant: beyondRoll > 2 * sd,
           validWithinRollDeg: maxRollDeg };
}

// (B) Proportion verdict valid ONLY within the stated bounds.
// apparent length = true * cos(pitch)  ->  true length = apparent / cos(pitch)
// apparent width  = true * cos(yaw)    ->  true width  = apparent / cos(yaw)
// true ratio = apparent ratio * cos(pitch) / cos(yaw), so it lies in
// [ r*cos(maxPitch) , r / cos(maxYaw) ].
export function decideProportion(widthPx: number, apparentLenPx: number, band: [number, number],
                                 b: Bounds = DEFAULT_BOUNDS) {
  const r = widthPx / apparentLenPx;
  const lo = r * Math.cos(rad(b.maxPitchDeg));
  const hi = r / Math.cos(rad(b.maxYawDeg));
  const scope = { pitchDeg: b.maxPitchDeg, yawDeg: b.maxYawDeg };
  const caveat = `Valid only if real pitch <= ${b.maxPitchDeg} deg and yaw <= ${b.maxYawDeg} deg. Beyond that this verdict is void.`;
  if (lo >= band[0] && hi <= band[1]) return { status: "INSIDE_BAND", trueRatioRange: [lo, hi], validWithin: scope, caveat };
  if (lo > band[1]) return { status: "TOO_WIDE", moveLenPct: (lo / band[1] - 1) * 100, trueRatioRange: [lo, hi], validWithin: scope, caveat };
  if (hi < band[0]) return { status: "TOO_NARROW", moveLenPct: (1 - hi / band[0]) * 100, trueRatioRange: [lo, hi], validWithin: scope, caveat };
  return { status: "ANGLE_DEPENDENT", trueRatioRange: [lo, hi], reason: "interval straddles the band; the answer changes with the camera angle" };
}

// Scale from a population prior: an ESTIMATE, never a measurement.
export function scaleFromPrior(centralWidthPx: number, priorMm = 8.5, priorSdMm = 0.6) {
  return { status: "ESTIMATE", mmPerPx: priorMm / centralWidthPx,
           interval: [(priorMm - 2 * priorSdMm) / centralWidthPx, (priorMm + 2 * priorSdMm) / centralWidthPx],
           label: "assumed average central width; replace with calipers or a reference object" };
}

// Seeded PRNG (mulberry32): same seed, same run, failures reproducible.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Synthetic ground truth: known edge, random blur and noise. Returns the exact failing cases.
export function syntheticTest(findEdge: (img: number[][]) => number, seed = 1, trials = 200, tolPx = 2.5) {
  const rand = rng(seed), failures: { trial: number; edge: number; blur: number; found: number }[] = [];
  for (let t = 0; t < trials; t++) {
    const edge = 40 + Math.floor(rand() * 20), blur = 1 + rand() * 4;
    const img = Array.from({ length: 100 }, (_, y) =>
      Array.from({ length: 20 }, () => 200 / (1 + Math.exp((y - edge) / blur)) + 40 + (rand() - 0.5) * 20));
    const found = findEdge(img);
    if (!(Math.abs(found - edge) <= tolPx)) failures.push({ trial: t, edge, blur, found }); // NaN counts as failure
  }
  return { seed, trials, failures, passRate: 1 - failures.length / trials };
}

// Property checks that need no photograph. Run: npx tsx dsdRobust.ts
export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  const band: [number, number] = [0.75, 0.85];
  // widening the bounds can only turn a decisive verdict into ANGLE_DEPENDENT, never flip it
  for (let w = 60; w <= 100; w += 2) {
    const tight = decideProportion(w, 100, band, { maxPitchDeg: 5, maxYawDeg: 3, maxRollDeg: 5 }).status;
    const wide = decideProportion(w, 100, band, { maxPitchDeg: 30, maxYawDeg: 15, maxRollDeg: 5 }).status;
    ok(wide === tight || wide === "ANGLE_DEPENDENT" || tight === "ANGLE_DEPENDENT", `monotone at w=${w}`);
    ok(!(tight === "TOO_WIDE" && wide === "TOO_NARROW") && !(tight === "TOO_NARROW" && wide === "TOO_WIDE"), `no flip at w=${w}`);
  }
  ok(decideProportion(80, 100, band).status === "INSIDE_BAND" || decideProportion(80, 100, band).status === "ANGLE_DEPENDENT", "centre case");
  ok(levelFromTwoEdges(100, 106, 1, 1, 400).significant === false, "6px over 400px is within 5deg roll");
  ok(levelFromTwoEdges(100, 140, 1, 1, 400).significant === true, "40px is beyond roll");
  const a = syntheticTest(() => 50, 7), b = syntheticTest(() => 50, 7);
  ok(JSON.stringify(a) === JSON.stringify(b), "seeded run reproducible");
  // yaw matters: r=0.74 is TOO_NARROW only if yaw is ignored; with 10 deg of allowed yaw the true ratio can reach 0.7514 >= 0.75
  ok(decideProportion(74, 100, band).status === "ANGLE_DEPENDENT", "yaw widens the interval");
  // a central pair only differs when beyond 2 sd
  ok(centralLengthRatio(100, 101, 2, 2).differs === false && centralLengthRatio(100, 130, 2, 2).differs === true, "central difference needs > 2 sd");
  return "all passed";
}
if (typeof process !== "undefined" && process.argv[1]?.endsWith("dsdRobust.ts")) console.log(selfTest());

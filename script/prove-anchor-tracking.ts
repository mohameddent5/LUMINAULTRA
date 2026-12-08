/**
 * Prove the drawing follows its anchors. NOT a proof of the live overlay: there is no webcam here and no face in the
 * loop. What it proves is the part that can be proved offscreen - that the design is a closed-form function of the mouth
 * landmarks, so when the mouth rolls, turns or drifts the outlines go with it and keep their own geometry, and that a
 * pixel of landmark noise moves them by about a pixel rather than sliding or jittering.
 *
 * The landmarks are moved by hand, through the same `mouthRefs` the overlay calls, so this is the overlay's own path.
 *
 *   npx tsx script/prove-anchor-tracking.ts     # writes /tmp/tracking.json
 */
import { writeFileSync } from "node:fs";
import { designFromRefs, mouthRefs, type Pt } from "../client/src/lib/anchorOutline";

const W = 1200;
const H = 700;
const midX = W / 2;

// A mouth at rest: corners, an inner lower lip, a midline point at the mouth's height.
const base = {
  cornerR: { x: midX - 250, y: 470 },
  cornerL: { x: midX + 250, y: 470 },
  lowerLip: Array.from({ length: 11 }, (_, i) => {
    const x = midX - 250 + (500 * i) / 10;
    return { x, y: 520 - 26 * (1 - Math.pow((x - midX) / 250, 2)) };
  }),
  midline: { x: midX, y: 470 },
  opening: 40,
  smileHalfPx: 480,
};

type Pose = { name: string; turn: number; rollDeg: number; dx: number; dy: number; noise: number };

// A deterministic pseudo-random, so the run is the same every time.
let seed = 7;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648 - 0.5;
};

function moved(p: Pose): typeof base {
  const th = (p.rollDeg * Math.PI) / 180;
  const cs = Math.cos(th);
  const sn = Math.sin(th);
  const rot = (q: Pt): Pt => {
    const dx = q.x - midX;
    const dy = q.y - 470;
    // turn: a yaw compresses the mouth across, more on the far side than the near one
    const k = 1 - p.turn * ((q.x - midX) / 500 + 0.5);
    return { x: midX + dx * k * cs - dy * sn + p.dx + rnd() * p.noise, y: 470 + dx * k * sn + dy * cs + p.dy + rnd() * p.noise };
  };
  return {
    ...base,
    cornerR: rot(base.cornerR),
    cornerL: rot(base.cornerL),
    lowerLip: base.lowerLip.map(rot),
    midline: rot(base.midline),
  };
}

const poses: Pose[] = [
  { name: "rest", turn: 0, rollDeg: 0, dx: 0, dy: 0, noise: 0 },
  { name: "roll +4", turn: 0, rollDeg: 4, dx: 0, dy: 0, noise: 0 },
  { name: "roll -4", turn: 0, rollDeg: -4, dx: 0, dy: 0, noise: 0 },
  { name: "turn 0.15", turn: 0.15, rollDeg: 0, dx: 0, dy: 0, noise: 0 },
  { name: "drift -8,+12", turn: 0, rollDeg: 0, dx: -8, dy: 12, noise: 0 },
  { name: "roll +4, 1px noise", turn: 0, rollDeg: 4, dx: 0, dy: 0, noise: 1 },
  { name: "roll -4, 1px noise", turn: 0, rollDeg: -4, dx: 0, dy: 0, noise: 1 },
];

const out: any[] = [];
for (const p of poses) {
  seed = 7;
  const m = moved(p);
  const frame = mouthRefs(m);
  const d = designFromRefs(frame.refs, "propose");
  const cornerDist = Math.hypot(m.cornerL.x - m.cornerR.x, m.cornerL.y - m.cornerR.y);
  // The design is computed in the mouth's own frame - x along the corner line - so an axis is already relative to the
  // mouth line and a roll must leave it unchanged. Subtracting the frame angle as well was a mistake: it double-counted
  // the roll and made the fan look like it moved by exactly the roll angle.
  const rel = d.teeth.map((t) => (t.axisRad * 180) / Math.PI);
  // the incisal anchor's height above the lower lip, along the mouth's own frame: constant by construction, so any drift
  // here would be a bug in the derivation
  const lipGap = d.teeth.map((t) => {
    const lip = frame.lowerLipLocal;
    let y = lip[lip.length - 1].y;
    for (let i = 1; i < lip.length; i++) {
      if (t.incisal.x <= lip[i].x) {
        const k = (t.incisal.x - lip[i - 1].x) / (lip[i].x - lip[i - 1].x || 1);
        y = lip[i - 1].y + k * (lip[i].y - lip[i - 1].y);
        break;
      }
    }
    return t.incisal.y - y;
  });
  out.push({
    name: p.name,
    cornerDist,
    centralPx: d.teeth[2].widthPx,
    ratio: d.teeth[2].widthPx / cornerDist,
    relAxes: rel,
    lipGap,
    teeth: d.teeth.map((t) => ({
      outline: t.outline.map((q) => frame.toCanvas(q)),
      zenith: frame.toCanvas(t.zenith),
      incisal: frame.toCanvas(t.incisal),
      widthMm: t.widthMm,
    })),
    curve: d.curve ? { a: d.curve.a, b: d.curve.b, c: d.curve.c, mx: d.curve.mx } : null,
    // The coefficients above are in the mouth's OWN frame. A drawing works in canvas coordinates, so the curve is also
    // sampled here through the same toCanvas the outlines went through: handing a renderer local coefficients to plot in
    // canvas space put the curve a couple of hundred pixels above the teeth, which is exactly the kind of silent
    // space-mix a picture hides and a number does not.
    curvePts: (() => {
      if (!d.curve || !d.curveFrom || !d.curveTo) return null;
      const out2: Pt[] = [];
      for (let n = 0; n <= 48; n++) {
        const x = d.curveFrom.x + ((d.curveTo.x - d.curveFrom.x) * n) / 48;
        out2.push(frame.toCanvas({ x, y: d.curve.at(x) }));
      }
      return out2;
    })(),
    from: d.curveFrom ? frame.toCanvas(d.curveFrom) : null,
    to: d.curveTo ? frame.toCanvas(d.curveTo) : null,
    curveIsLocal: true,
    landmarks: { cornerR: m.cornerR, cornerL: m.cornerL, lowerLip: m.lowerLip, midline: m.midline },
  });
}

// jitter: the same pose with and without 1 px of landmark noise, compared point by point
const clean = poses.findIndex((p) => p.name === "roll +4");
const noisy = poses.findIndex((p) => p.name === "roll +4, 1px noise");
let worst = 0;
for (let i = 0; i < 6; i++) {
  const a = out[clean].teeth[i].outline;
  const b = out[noisy].teeth[i].outline;
  for (let k = 0; k < a.length; k++) worst = Math.max(worst, Math.hypot(a[k].x - b[k].x, a[k].y - b[k].y));
}
writeFileSync("/tmp/tracking.json", JSON.stringify({ W, H, poses: out, jitterPx: worst }));
const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
// Roll and drift must not change the design's own geometry at all. A turn is a different question and is reported apart:
// a yaw projects the arch into a shorter, more curved curve, so the axes genuinely fan differently and that is a
// measurement of the projection, not a wobble.
const rigid = out.filter((o) => !o.name.startsWith("turn"));
const turn = out.find((o) => o.name.startsWith("turn"))!;
// The range of ONE slot's value across the poses, which is what "does it move when the head moves" means. The spread
// within a single pose is the fan itself, not a wobble, and measuring that was a mistake worth keeping this comment for.
const acrossSlot = (rows: any[], key: string) => {
  const slots = rows[0][key].length;
  let worst = 0;
  for (let i = 0; i < slots; i++) worst = Math.max(worst, spread(rows.map((o) => o[key][i])));
  return worst;
};
console.log(`poses ${out.length}; central width / corner distance: ${[...new Set(out.map((o) => o.ratio.toFixed(4)))].join(" / ")} across every pose`);
console.log(`roll and drift: axes against the mouth's own line move by at most ${acrossSlot(rigid, "relAxes").toFixed(3)} deg, incisal anchors above the lower lip by at most ${acrossSlot(rigid, "lipGap").toFixed(3)} px`);
// How far ONE slot's axis moved between rest and the turn, which is the question. Measuring the spread of
// (each slot's turned axis minus the first slot's rest axis) put the fan itself into the answer and printed 20.31 deg for a
// mouth whose worst tooth moved 0.98 deg: the fan widening under projection is not a tooth moving.
const perSlot = (row: any, ref: any, key: string) => {
  let worst = 0;
  let at = 0;
  for (let i = 0; i < ref[key].length; i++) {
    const d = Math.abs(row[key][i] - ref[key][i]);
    if (d > worst) {
      worst = d;
      at = i;
    }
  }
  return { worst, at };
};
const fanOf = (row: any) => Math.max(...row.relAxes) - Math.min(...row.relAxes);
const turnMove = perSlot(turn, out[0], "relAxes");
console.log(
  `turn 0.15: no tooth's axis moves more than ${turnMove.worst.toFixed(2)} deg against rest (slot ${turnMove.at}, a canine); ` +
    `the fan itself widens from ${fanOf(out[0]).toFixed(2)} to ${fanOf(turn).toFixed(2)} deg, which is the projection of a turned arch, not jitter`,
);
console.log(`1 px of landmark noise moves the outlines by at most ${worst.toFixed(2)} px (same pose, with and without noise)`);

import type { P2 } from "./screening";

/**
 * STATUS: NO SURFACE CALLS THIS TODAY. The canvas and the SVG export used to draw a gum line; both were removed because no app layer
 * reached the canvas code, so the line was unexercised and could be drawn through crowns the file refuses to draw. What stays is the
 * knowledge: the construction and its extent check, which encode two real bugs (a scallop over refused crowns, and zeniths taken from
 * the visible tooth top where no gum margin was found). script/check-scallop.mjs now runs on fixtures only. A gum line comes back
 * only with a surface that exercises it and runs this check.
 */

/**
 * The proposed gum line: a half-cosine scallop between the gum-side zeniths of the crowns that are DRAWN, and nothing else.
 *
 * A line built from the zeniths of crowns the surface refuses to draw is unverified geometry on a refusal surface, so every
 * surface builds it here from the drawn set, and it starts at the first drawn zenith and stops at the last. The check below
 * is what keeps that true on the next frame with a refused crown: the curve's bounding box must sit inside the union bounding
 * box of the drawn outlines, and a curve that does not is dropped, never drawn.
 *
 * LIMITS OF WHAT IS PROVEN (script/check-scallop.mjs): the extent check is shown to bite (a point 40 px outside fails the run). The
 * arc count is NOT proven: arcs = crowns with a real gum margin minus one is the construction, and it has been seen only as one arc
 * from two crowns. The case of three arcs from four real margins is untested, because no frame in hand has four. The canvas
 * surface is not exercised: no layer of the app reaches drawDesignOverlay's gum block, so only the SVG export has run this check.
 */
export function scallopThrough(zeniths: P2[], depth: number): P2[] {
  const z = [...zeniths].sort((a, b) => a.x - b.x);
  if (z.length < 2) return [];
  const out: P2[] = [];
  for (let k = 0; k < z.length - 1; k++) {
    const A = z[k], B = z[k + 1], n = 10;
    for (let j = 0; j < n; j++) {
      const t = j / n, bell = (1 - Math.cos(2 * Math.PI * t)) / 2; // 0 at the zeniths, 1 halfway
      out.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t + depth * bell });
    }
  }
  out.push(z[z.length - 1]);
  return out;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (pts: P2[]): Box => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });

export type ScallopCheck = { ok: boolean; curve: Box | null; drawn: Box | null; outsidePx: number };

/** the curve's box inside the union box of the drawn outlines; outsidePx is the largest overshoot on any side */
export function scallopInsideDrawn(curve: P2[], drawnPolys: P2[][]): ScallopCheck {
  const all = drawnPolys.flat();
  if (!curve.length || !all.length) return { ok: curve.length === 0, curve: curve.length ? boxOf(curve) : null, drawn: all.length ? boxOf(all) : null, outsidePx: 0 };
  const c = boxOf(curve), d = boxOf(all);
  const out = Math.max(0, d.x0 - c.x0, d.y0 - c.y0, c.x1 - d.x1, c.y1 - d.y1);
  return { ok: out <= 0.5, curve: c, drawn: d, outsidePx: out };
}

export type ScallopResult = { curve: P2[]; zeniths: P2[]; check: ScallopCheck };

/** Harness only: pushes the last point this many px past the drawn extent, so the check can be shown to bite. */
export function scallopInjectPx(): number {
  const v = (globalThis as { __scallopInject?: number }).__scallopInject;
  return typeof v === "number" && v > 0 ? v : 0;
}

/** Harness only: draw the gum line even where the frame found no real gum margin, so the check and the arc count can be run on a frame that would hide it. */
export function scallopForced(): boolean {
  return !!(globalThis as { __scallopForce?: boolean }).__scallopForce || scallopInjectPx() > 0;
}

/** The curve for one surface. A curve that fails the check is returned empty: no line, and the check says why. */
export function scallopForDrawn(teeth: { poly: P2[]; zenith: P2; gumReal?: P2 }[], depth: number): ScallopResult {
  // A zenith is a gum point only where the frame showed that tooth's real gum margin (gumReal). Where the lip covers the neck the
  // crown's top is the top of the visible tooth, not a gum, and a line through it is not a gum line. Those crowns are still
  // drawn, and still bound the extent the check measures against.
  const zeniths = teeth.filter((t) => t.gumReal).map((t) => t.zenith);
  let curve = scallopThrough(zeniths, depth);
  const inj = scallopInjectPx();
  if (inj && curve.length) { const l = curve[curve.length - 1]; curve = [...curve.slice(0, -1), { x: boxOf(teeth.flatMap((t) => t.poly)).x1 + inj, y: l.y }]; }
  const check = scallopInsideDrawn(curve, teeth.map((t) => t.poly));
  (globalThis as { __scallopLast?: ScallopCheck }).__scallopLast = check;
  return { curve: check.ok ? curve : [], zeniths, check };
}

/**
 * dsdDesign.ts — his design.js, but the target comes from OUR profile and the plan refuses rather than
 * quietly drawing a tooth that misses it.
 *
 *  1. ONE TARGET. His design carried 0.85 hard-coded, clamped to 0.75-0.90, with laterals capped at 0.8 of the
 *     central and canines at 0.85, while the engine carried 0.80 from a profile. Two targets in one product,
 *     neither printed. The plan takes the engine's Profile, uses its central W/L target, its lateral/canine
 *     ratios where it declares any, and every line the page prints names the profile and the ratio.
 *
 *  2. NO SILENT CLAMP. His design clamps both ends (the drawn edge may not sit above the measured edge, the
 *     drawn gum line may not sit above the measured gum line), so a tooth that cannot reach the target is still
 *     emitted at whatever length the clamp allowed. That is drawing what we aimed at rather than what we drew.
 *     If the target cannot be reached inside the clamps, the plan says so and emits no tooth for it.
 *
 *  3. THE PLAN IS A RENDERER. Our engine owns the gates and the numbers; this file paints filled teeth over a
 *     frame inside the lip polygon and decides nothing about whether a tooth is valid.
 */

import type { Profile } from "./dsdProfiles";
import type { Pt, ToothPoints } from "./dsdLive";

export type DesignType = "central" | "lateral" | "canine";

export interface PlannedTooth {
  fdi: string;
  type: DesignType;
  side: -1 | 1;
  mesial: number;
  width: number;
  length: number;
  edge: number;
  /** Width / length this tooth actually got. */
  drawnRatio: number;
  /** Width / length the design asked of THIS tooth (a lateral is asked a different ratio from a central). */
  targetRatio: number;
}

export interface RefusedTooth {
  fdi: string;
  type: DesignType;
  targetRatio: number;
  achievableRatio: number;
  reason: string;
}

export interface DesignPlan {
  ratio: number;
  profileId: string;
  profileStatus: Profile["status"];
  midline: number;
  teeth: PlannedTooth[];
  refused: RefusedTooth[];
  notes: string[];
}

export interface DesignOpts {
  proportions?: { lateralLength: number; lateralLift: number; canineLength: number; canineLift: number };
  fallbackRatios?: { lateral: number; canine: number };
  tolerancePx?: number;
}

const DEFAULTS = {
  proportions: { lateralLength: 0.86, lateralLift: -0.07, canineLength: 1.0, canineLift: -0.01 },
  fallbackRatios: { lateral: 0.8, canine: 0.85 },
  tolerancePx: 0.5,
};

const mid = (b: { lo: number; hi: number }) => (b.lo + b.hi) / 2;

export function planDesign(teeth: Record<string, ToothPoints>, profile: Profile, opts: DesignOpts = {}): DesignPlan | null {
  const need = ["11", "21", "12", "22"];
  if (!need.every(k => teeth[k])) return null;
  const ratio = profile.centralWL;
  const prop = opts.proportions ?? DEFAULTS.proportions;
  const fb = opts.fallbackRatios ?? DEFAULTS.fallbackRatios;
  const tol = opts.tolerancePx ?? DEFAULTS.tolerancePx;
  const w = (k: string) => Math.abs(teeth[k][3].x - teeth[k][2].x);
  const midline = (teeth["11"][2].x + teeth["21"][2].x) / 2;
  const Wc = (w("11") + w("21")) / 2, Lc = Wc / ratio;
  const edge = (teeth["11"][1].y + teeth["21"][1].y) / 2;

  const notes: string[] = [];
  const lateralRatio = profile.lateralToCentral ? mid(profile.lateralToCentral) : fb.lateral;
  const canineRatio = profile.canineToCentral ? mid(profile.canineToCentral) : fb.canine;
  if (!profile.lateralToCentral) notes.push(`lateral width: profile ${profile.id} declares no lateral/central ratio, so his cap of ${fb.lateral} of the central is used and named here.`);
  if (!profile.canineToCentral) notes.push(`canine width: profile ${profile.id} declares no canine/central ratio, so his cap of ${fb.canine} of the central is used and named here.`);
  const Wl = Math.min((w("12") + w("22")) / 2, lateralRatio * Wc);
  const Wk = teeth["13"] && teeth["23"] ? Math.min((w("13") + w("23")) / 2, canineRatio * Wc) : canineRatio * Wc;

  const spec: [DesignType, number, number, number][] = [
    ["central", Wc, Lc, 0],
    ["lateral", Wl, prop.lateralLength * Lc, prop.lateralLift * Lc],
    ["canine", Wk, prop.canineLength * Lc, prop.canineLift * Lc],
  ];
  const out: PlannedTooth[] = [];
  const refused: RefusedTooth[] = [];
  for (const [side, names] of [[-1, ["11", "12", "13"]], [1, ["21", "22", "23"]]] as [-1 | 1, string[]][]) {
    let x = midline;
    spec.forEach(([type, width, length, lift], i) => {
      const fdi = names[i];
      const old = teeth[fdi];
      if (type === "canine" && !old) return;
      const wantedEdge = edge + lift;
      // His two clamps: y grows downward, so "above" is a smaller y. The drawn edge may not sit above the
      // measured edge, and the drawn gum line may not sit above the measured gum line.
      const low = Math.max(wantedEdge, old[1].y);
      const high = Math.min(wantedEdge - length, old[0].y);
      const drawnLength = low - high;
      const targetRatio = width / length;
      const achievableRatio = drawnLength > 0 ? width / drawnLength : Infinity;
      if (!(drawnLength > 0) || Math.abs(drawnLength - length) > tol) {
        refused.push({
          fdi, type, targetRatio, achievableRatio,
          reason: `the target ${targetRatio.toFixed(2)} needs this tooth ${length.toFixed(1)} px long, and the clamps allow ` +
            `${drawnLength > 0 ? drawnLength.toFixed(1) : "no"} px (a drawn edge may not sit above the measured edge, nor a drawn gum line above the measured gum line), ` +
            `so what it would draw is at ${Number.isFinite(achievableRatio) ? achievableRatio.toFixed(2) : "no ratio"}. Not drawn.`,
        });
        x += side * width;
        return;
      }
      out.push({ fdi, type, side, mesial: x, width, length: drawnLength, edge: low, drawnRatio: width / drawnLength, targetRatio });
      x += side * width;
    });
  }
  return { ratio, profileId: profile.id, profileStatus: profile.status, midline, teeth: out, refused, notes };
}

/** The page lines for a plan: which profile, which ratio, and for each tooth what it was drawn at or why not. */
export function designLines(plan: DesignPlan): string[] {
  const L: string[] = [];
  L.push(`Design target ${plan.ratio.toFixed(2)} width/length from profile ${plan.profileId} (${plan.profileStatus}), the engine's own profile, not a number chosen for the drawing.`);
  for (const t of plan.teeth)
    L.push(`Drawn ${t.fdi} (${t.type}) at ${t.drawnRatio.toFixed(2)} width/length, its own target ${t.targetRatio.toFixed(2)}` +
      `${t.type === "central" ? "" : ` (a ${t.type}'s target follows the declared length proportion, not the central's ${plan.ratio.toFixed(2)})`}` +
      `: ${t.width.toFixed(1)} px wide, ${t.length.toFixed(1)} px long.`);
  for (const r of plan.refused) L.push(`NOT drawn ${r.fdi} (${r.type}): ${r.reason}`);
  for (const n of plan.notes) L.push(n);
  return L;
}

/** The 2D context surface drawDesign needs. Typed so a test can record every call without a canvas. */
export interface Canvas2D {
  save(): void; restore(): void; beginPath(): void; closePath(): void; clip(): void;
  moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void;
  fill(): void; fillRect(x: number, y: number, w: number, h: number): void;
  translate(x: number, y: number): void; scale(x: number, y: number): void;
  arc(x: number, y: number, r: number, from: number, to: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(o: number, c: string): void };
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(o: number, c: string): void };
  fillStyle: unknown; shadowColor: string; shadowBlur: number;
}

function toothPath(ctx: Canvas2D, t: PlannedTooth): void {
  const { side, mesial: m, width: w, length: L, edge: e, type } = t;
  const X = (u: number) => m + side * u * w, Y = (v: number) => e - v * L;
  const B = (a: number, b: number, c: number, d: number, f: number, g: number) => ctx.bezierCurveTo(X(a), Y(b), X(c), Y(d), X(f), Y(g));
  ctx.beginPath(); ctx.moveTo(X(0.0), Y(0.16));
  B(-0.01, 0.45, 0.01, 0.74, 0.10, 0.87);
  B(0.22, 0.99, 0.42, 1.015, 0.56, 1.01);
  B(0.74, 1.00, 0.92, 0.92, 0.97, 0.76);
  B(1.01, 0.55, 1.02, 0.34, 1.0, 0.18);
  if (type === "canine") { B(0.99, 0.04, 0.70, 0.01, 0.46, -0.015); B(0.28, 0.0, 0.02, 0.03, 0.0, 0.16); }
  else {
    const round = type === "lateral" ? 0.07 : 0.03;
    B(1.0, 0.03, 0.94, 0.0, 0.78, 0.0);
    B(0.55, -0.008, 0.35, -0.008, 0.18, 0.004);
    B(0.05, 0.0, 0.0, round, 0.0, 0.16);
  }
  ctx.closePath();
}

/** Paint the plan over a frame, clipped inside the lip polygon, as filled teeth. His renderer, ported. */
export function drawDesign(ctx: Canvas2D, plan: DesignPlan | null, lip: Pt[] | null, opts: { shade?: [number, number, number] } = {}): boolean {
  if (!plan) return false;
  const [r, g, b] = opts.shade ?? [233, 226, 208];
  const tone = (k: number, a = 1) => `rgba(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0},${a})`;
  ctx.save();
  if (lip && lip.length) {
    ctx.beginPath();
    lip.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.clip();
  }
  for (const t of [...plan.teeth].sort((a, b) => Number(b.fdi[1]) - Number(a.fdi[1]))) {
    const top = t.edge - t.length, cx = t.mesial + (t.side * t.width) / 2;
    const dim = ({ central: 1, lateral: 0.965, canine: 0.93 } as const)[t.type];
    ctx.save();
    toothPath(ctx, t);
    ctx.shadowColor = "rgba(40,10,12,0.45)"; ctx.shadowBlur = t.width * 0.07;
    const v = ctx.createLinearGradient(0, top, 0, t.edge);
    v.addColorStop(0, `rgba(${(r * 0.97 * dim) | 0},${(g * 0.93 * dim) | 0},${(b * 0.84 * dim) | 0},1)`);
    v.addColorStop(0.3, tone(1.0 * dim)); v.addColorStop(0.7, tone(1.04 * dim));
    v.addColorStop(0.92, tone(0.97 * dim));
    v.addColorStop(1, `rgba(${(r * 0.82) | 0},${(g * 0.86) | 0},${(b * 0.92) | 0},1)`);
    ctx.fillStyle = v; ctx.fill(); ctx.shadowColor = "transparent"; ctx.clip();
    const h = ctx.createLinearGradient(cx - t.width / 2, 0, cx + t.width / 2, 0);
    h.addColorStop(0, "rgba(90,55,25,0.20)"); h.addColorStop(0.18, "rgba(60,35,20,0)"); h.addColorStop(0.82, "rgba(60,35,20,0)"); h.addColorStop(1, "rgba(90,55,25,0.20)");
    ctx.fillStyle = h; ctx.fillRect(cx - t.width, top - 5, 2 * t.width, t.length + 10);
    for (const [dx, dy, rx, ry, a] of [[-0.14, 0.50, 0.16, 0.34, 0.30], [0.20, 0.58, 0.08, 0.24, 0.16]] as const) {
      ctx.save(); ctx.translate(cx + dx * t.width, top + dy * t.length); ctx.scale(rx * t.width, ry * t.length);
      const s = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      s.addColorStop(0, `rgba(255,255,255,${a})`); s.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = s; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  if (lip && lip.length) {
    const ys = lip.map(p => p.y), y0 = Math.min(...ys), hgt = Math.max(...ys) - y0, xs = lip.map(p => p.x);
    const s = ctx.createLinearGradient(0, y0, 0, y0 + 0.22 * hgt);
    s.addColorStop(0, "rgba(30,5,8,0.35)"); s.addColorStop(1, "rgba(30,5,8,0)");
    ctx.fillStyle = s; ctx.fillRect(Math.min(...xs), y0, Math.max(...xs) - Math.min(...xs), 0.22 * hgt);
  }
  ctx.restore();
  return true;
}

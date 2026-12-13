// What may be drawn as a trace and printed as a number. Table and headline both read buildReport().
import type { Pt, Trace } from './toothTrace';

export type Source = 'contour' | 'box' | 'ideal';
export type Tooth = {
  fdi: number; source: Source; ok: boolean; reason?: string;
  outline: Pt[];
  widthPx: number;
  incisalY: number | null;       // roll-corrected
  gumShowPx: number | null;      // gum above a traced margin, never above a box top
  crownHeightPx: number | null;
  edgeSigmaPx?: number | null;
};
export type Value =
  | { status: 'measured'; value: number; unit: 'px' | '%'; basis?: string }
  | { status: 'refused'; reason: string };

export const fromTrace = (t: Trace): Tooth => ({
  fdi: t.fdi, source: 'contour', ok: t.ok, reason: t.reasons.join('; ') || undefined,
  outline: t.outline, widthPx: t.widthPx,
  incisalY: Number.isFinite(t.incisalY) ? t.incisalY : null,
  gumShowPx: t.gumShowPx, crownHeightPx: t.crownHeightPx,
});

const refused = (reason: string): Value => ({ status: 'refused', reason });

// NaN fails every comparison, so finiteness is checked explicitly before any range test.
const positive = (v: unknown): v is number => Number.isFinite(v) && (v as number) > 0;
// Plausibility bounds: loose, chosen by judgement, not measured.
const CROWN_TO_WIDTH = [0.5, 2.5] as const;  // crown height / width
const MAX_EDGE_DIFF = 0.25;                  // central edge difference / mean width
const measured = (value: number, unit: 'px' | '%', basis?: string): Value => ({ status: 'measured', value, unit, basis });

function usable(t: Tooth | undefined, fdi: number): string | null {
  if (!t) return `${fdi}: not traced`;
  if (t.source !== 'contour') return `${fdi}: ${t.source} geometry is not a measurement`;
  if (!t.ok) return `${fdi}: ${t.reason ?? 'trace rejected'}`;
  if (t.outline.length < 3) return `${fdi}: empty outline`;
  if (!t.outline.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return `${fdi}: invalid outline`;
  if (!positive(t.widthPx)) return `${fdi}: invalid width`;
  if (!Number.isFinite(t.incisalY)) return `${fdi}: incisal edge not traced`;
  return null;
}

// about 95%: 2 x the error of a difference between two independent edges
const noiseLimit = (sigma: number | null) => (positive(sigma) ? 2 * Math.SQRT2 * sigma : null);

// Gum show of one tooth as % of its crown height. Assumes margin error is like incisal error.
function toothGum(t: Tooth, limit: number | null): Value {
  if (t.gumShowPx === null || t.crownHeightPx === null) return refused(`${t.fdi}: no gum margin`);
  if (!positive(t.gumShowPx) || !positive(t.crownHeightPx)) return refused(`${t.fdi}: invalid gum or crown measurement`);
  const ratio = t.crownHeightPx / t.widthPx;
  if (ratio < CROWN_TO_WIDTH[0] || ratio > CROWN_TO_WIDTH[1]) return refused(`${t.fdi}: implausible crown height`);
  if (t.gumShowPx >= t.crownHeightPx) return refused(`${t.fdi}: implausible: gum show not below crown height`);
  if (limit === null) return refused('edge error not measured');
  const px = `${t.gumShowPx.toFixed(1)} px`;
  if (t.gumShowPx < limit) return refused(`${t.fdi}: below resolution: ${px}, noise limit ${limit.toFixed(1)} px`);
  return measured((100 * t.gumShowPx) / t.crownHeightPx, '%', `${px} of ${t.crownHeightPx.toFixed(1)} px crown`);
}

// edgeSigmaPx: RMS error of one tooth's incisalY against hand marks, at this photo resolution.
// Pass null until it has been measured. There is deliberately no default.
export function buildReport(teeth: Tooth[], edgeSigmaPx: number | null) {
  const get = (f: number) => teeth.find(t => t.fdi === f);
  const limit = noiseLimit(edgeSigmaPx ?? teeth.find(t => t.edgeSigmaPx != null)?.edgeSigmaPx ?? null);

  const rows = teeth.map(t => {
    const why = usable(t, t.fdi);
    const gum: Value = why ? refused(why) : toothGum(t, limit);
    return { fdi: t.fdi, outline: why ? null : t.outline, gum, note: why };
  });

  const r = get(11), l = get(21);
  const why = usable(r, 11) ?? usable(l, 21);

  let gumShow: Value;
  if (why) gumShow = refused(why);
  else {
    const a = toothGum(r!, limit), b = toothGum(l!, limit);
    if (a.status === 'refused') gumShow = a;
    else if (b.status === 'refused') gumShow = b;
    else gumShow = measured((a.value + b.value) / 2, '%');
  }

  let centralEdge: Value;
  if (why) centralEdge = refused(why);
  else {
    const diff = Math.abs(r!.incisalY! - l!.incisalY!);
    const width = (r!.widthPx + l!.widthPx) / 2;
    if (limit === null) centralEdge = refused('edge error not measured');
    else if (diff > MAX_EDGE_DIFF * width) centralEdge = refused(`implausible edge difference: ${diff.toFixed(1)} px`);
    else {
      const px = `${diff.toFixed(1)} px, noise limit ${limit.toFixed(1)} px`;
      centralEdge = diff < limit
        ? refused(`below resolution: ${px}`)
        : measured((100 * diff) / width, '%', px);
    }
  }
  return { rows, gumShow, centralEdge };
}

export const print = (v: Value) =>
  v.status === 'measured'
    ? `${v.value.toFixed(1)}${v.unit === '%' ? '%' : ' px'}${v.basis ? ` (${v.basis})` : ''}`
    : `not measured (${v.reason})`;

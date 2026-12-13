// JSON export of what the tracer produced, and scoring of hand marks against it.
import { inPolygon, type Pt, type Trace, type Truth } from './toothTrace';

export type ExportInput = {
  width: number; height: number; rollRad?: number; lips: Pt[]; traces: Trace[];
  depth?: ArrayLike<number>;   // optional, width*height, raw monocular depth (e.g. Depth Anything V2)
  surfaceStepPx?: number;
};

const median = (a: number[]) => {
  const s = [...a].sort((p, q) => p - q), m = s.length >> 1;
  return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const rotY = (p: Pt, roll: number) => p.x * Math.sin(-roll) + p.y * Math.cos(-roll);

export function exportTrace(o: ExportInput) {
  const { width, height, lips, traces, depth, rollRad = 0, surfaceStepPx = 4 } = o;
  if (depth && depth.length !== width * height) throw new Error('depth map size does not match the image');
  const z = (p: Pt) => {
    if (!depth) return null;
    const x = Math.min(width - 1, Math.max(0, Math.floor(p.x)));
    const y = Math.min(height - 1, Math.max(0, Math.floor(p.y)));
    return depth[y * width + x];
  };

  const teeth = traces.map(t => ({
    fdi: t.fdi,
    refused: !t.ok,
    refusedReasons: t.reasons,
    outline: t.outline.map(p => ({ x: p.x, y: p.y, z: z(p) })),
    incisalY: Number.isFinite(t.incisalY) ? t.incisalY : null,
    gingivalY: t.gingival ? median(t.gingival.map(p => rotY(p, rollRad))) : null,
    widthPx: t.widthPx || null,
    crownHeightPx: t.crownHeightPx,
    gumShowPx: t.gumShowPx,
    refusedFields: t.gingival ? [] : ['gingivalY', 'crownHeightPx', 'gumShowPx'],
  }));

  // Visible surfaces inside the lips only. One view: nothing behind them is represented.
  let surface: { x: number; y: number; z: number; fdi: number | null }[] | null = null;
  if (depth) {
    surface = [];
    for (let y = 0; y < height; y += surfaceStepPx) for (let x = 0; x < width; x += surfaceStepPx) {
      const c = { x: x + 0.5, y: y + 0.5 };
      if (!inPolygon(c.x, c.y, lips)) continue;
      const hit = traces.find(t => t.ok && inPolygon(c.x, c.y, t.outline));
      surface.push({ x: c.x, y: c.y, z: z(c)!, fdi: hit ? hit.fdi : null });
    }
  }

  return {
    version: 1,
    image: { width, height },
    coordinates: 'x, y: original image pixels, origin top left. incisalY, gingivalY: after roll correction.',
    rollRad,
    depth: depth
      ? { units: 'relative model output, not millimetres', coverage: 'visible surfaces from one view' }
      : null,
    lips, teeth, surface,
  };
}
export type TraceExport = ReturnType<typeof exportTrace>;

// Same edge definition as the tracer: median over the central 70% of the tooth's width.
function markedEdges(poly: Pt[], roll: number) {
  const xs = poly.map(p => p.x), x0 = Math.min(...xs), w = Math.max(...xs) - x0;
  const top: number[] = [], bottom: number[] = [];
  for (let x = x0 + 0.15 * w; x <= x0 + 0.85 * w; x += 1) {
    const ys: number[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      if ((a.x > x) !== (b.x > x)) ys.push(a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x));
    });
    if (!ys.length) continue;
    top.push(rotY({ x, y: Math.min(...ys) }, roll));
    bottom.push(rotY({ x, y: Math.max(...ys) }, roll));
  }
  return { incisalY: median(bottom), gingivalY: median(top) };
}

export function scoreExport(ex: TraceExport, marks: Truth[]) {
  const rms = (a: number[]) => (a.length ? Math.sqrt(a.reduce((s, e) => s + e * e, 0) / a.length) : null);
  const rows = marks.map(m => {
    const t = ex.teeth.find(q => q.fdi === m.fdi);
    if (!t || t.refused) return { fdi: m.fdi, scored: false, incisalDiffPx: null, gingivalDiffPx: null, iou: null, widthRatio: null };
    const g = markedEdges(m.polygon, ex.rollRad);
    const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
    let inter = 0, union = 0;
    for (let y = 0; y < ex.image.height; y++) for (let x = 0; x < ex.image.width; x++) {
      const a = inPolygon(x + 0.5, y + 0.5, t.outline), b = inPolygon(x + 0.5, y + 0.5, m.polygon);
      if (a && b) inter++;
      if (a || b) union++;
    }
    const tracedWidth = t.widthPx ?? (Math.max(...t.outline.map(p => p.x)) - Math.min(...t.outline.map(p => p.x)));
    const markedWidth = Math.max(...m.polygon.map(p => p.x)) - Math.min(...m.polygon.map(p => p.x));
    return { fdi: m.fdi, scored: true, incisalDiffPx: diff(t.incisalY, g.incisalY), gingivalDiffPx: diff(t.gingivalY, g.gingivalY), iou: union ? inter / union : 0, widthRatio: markedWidth > 0 ? tracedWidth / markedWidth : null };
  });
  const take = (k: 'incisalDiffPx' | 'gingivalDiffPx') => rows.map(r => r[k]).filter((v): v is number => v !== null);
  const shapeRows = rows.filter(r => r.scored && r.iou !== null && r.widthRatio !== null);
  return {
    rows,
    teethMarked: marks.length,
    teethScored: rows.filter(r => r.scored).length,
    incisalSigmaPx: rms(take('incisalDiffPx')),
    gingivalSigmaPx: rms(take('gingivalDiffPx')),
    meanIou: shapeRows.length ? shapeRows.reduce((s,r) => s + r.iou!, 0) / shapeRows.length : null,
    meanWidthRatio: shapeRows.length ? shapeRows.reduce((s,r) => s + r.widthRatio!, 0) / shapeRows.length : null,
  };
}

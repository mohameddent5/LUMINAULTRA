// Upper anterior tooth tracing. One boundary per tooth; every overlay and metric reads from it.
export type Pt = { x: number; y: number };
export type Image = { width: number; height: number; data: Uint8ClampedArray }; // RGBA
export type ToothInput = { fdi: number; mask: Uint8Array };                      // SAM mask, 0/1

export type Trace = {
  state: "traced" | "approximate" | "refused";
  reason?: string;
  fdi: number;
  ok: boolean;
  reasons: string[];
  outline: Pt[];
  incisal: Pt[];             // subset of outline, never traced separately
  gingival: Pt[] | null;     // null = no visible gum margin
  widthPx: number;
  crownHeightPx: number | null;
  incisalY: number;          // roll-corrected
  gumShowPx: number | null;
  incisalSupport: number;    // share of edge columns sitting on a real image edge
  edgeSigmaPx?: number | null;
};

export const DEFAULTS = {
  searchRadius: 10,     // px along the contour normal; scale with photo resolution
  minGradient: 12,     // luma step that counts as an edge
  minSupport: 0.6,
  minGumShare: 0.6,
};
type Cfg = typeof DEFAULTS;

const luma = (im: Image, x: number, y: number) => {
  const i = (y * im.width + x) * 4;
  return 0.299 * im.data[i] + 0.587 * im.data[i + 1] + 0.114 * im.data[i + 2];
};
const isGum = (im: Image, x: number, y: number) => {
  const i = (y * im.width + x) * 4;
  const r = im.data[i], g = im.data[i + 1], b = im.data[i + 2];
  return r > 80 && r > g * 1.3 && r > b * 1.15;
};
const median = (a: number[]) => {
  const s = [...a].sort((p, q) => p - q), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function inPolygon(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function largestComponent(m: Uint8Array, w: number): Uint8Array {
  const seen = new Uint8Array(m.length);
  let best: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const comp = [s]; seen[s] = 1;
    for (let k = 0; k < comp.length; k++) {
      const p = comp[k], x = p % w;
      for (const n of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (n >= 0 && n < m.length && m[n] && !seen[n]) { seen[n] = 1; comp.push(n); }
      }
    }
    if (comp.length > best.length) best = comp;
  }
  const out = new Uint8Array(m.length);
  for (const p of best) out[p] = 1;
  return out;
}

// Lips clip, largest blob, holes filled. Nothing is removed for being dark: stain is still tooth.
function cleanMask(im: Image, mask: Uint8Array, lips: Pt[]): Uint8Array {
  const w = im.width;
  const inLips = mask.map((v, p) => (v && inPolygon((p % w) + 0.5, Math.floor(p / w) + 0.5, lips) ? 1 : 0));
  const blob = largestComponent(inLips, w);
  // flood the background from the border; whatever it cannot reach is a hole
  const outside = new Uint8Array(blob.length), q: number[] = [];
  const push = (p: number) => { if (!blob[p] && !outside[p]) { outside[p] = 1; q.push(p); } };
  for (let p = 0; p < blob.length; p++) {
    const x = p % w, y = Math.floor(p / w);
    if (x === 0 || x === w - 1 || y === 0 || y === im.height - 1) push(p);
  }
  for (let k = 0; k < q.length; k++) {
    const p = q[k], x = p % w;
    if (p >= w) push(p - w);
    if (p + w < blob.length) push(p + w);
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
  }
  return outside.map(v => (v ? 0 : 1));
}

// Moore neighbour tracing: follows the real boundary, any shape, in order.
function contour(m: Uint8Array, w: number, h: number): Pt[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
  const start = m.indexOf(1);
  if (start < 0) return [];
  const sx = start % w, sy = Math.floor(start / w);
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const out: Pt[] = [];
  let x = sx, y = sy, from = 4, first = -1;
  for (let n = 0; n < 4 * m.length; n++) {
    let d = -1;
    for (let k = 1; k <= 8; k++) {
      const c = (from + k) % 8;
      if (on(x + dirs[c][0], y + dirs[c][1])) { d = c; break; }
    }
    if (d < 0) break;
    if (x === sx && y === sy) { if (first < 0) first = d; else if (d === first) break; }
    out.push({ x: x + 0.5, y: y + 0.5 });
    x += dirs[d][0]; y += dirs[d][1];
    from = (d + 4) % 8;
  }
  return out;
}

const sample = (im: Image, x: number, y: number) => {
  const fx = Math.min(im.width - 1.001, Math.max(0, x - 0.5)), fy = Math.min(im.height - 1.001, Math.max(0, y - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
  return (luma(im, x0, y0) * (1 - ax) + luma(im, x0 + 1, y0) * ax) * (1 - ay)
       + (luma(im, x0, y0 + 1) * (1 - ax) + luma(im, x0 + 1, y0 + 1) * ax) * ay;
};

// Nearest edge (not the strongest) where the tooth side is brighter than the outside.
function nearestEdge(im: Image, p: Pt, n: Pt, cfg: Cfg): number | null {
  const R = cfg.searchRadius;
  const drop = (d: number, h: number) =>
    sample(im, p.x + n.x * (d - h), p.y + n.y * (d - h)) - sample(im, p.x + n.x * (d + h), p.y + n.y * (d + h));
  // two spans, so a sharp edge has one peak on the edge instead of a flat top
  const step = (d: number) => (drop(d, 1) + drop(d, 0.5)) / 2;
  let found: number | null = null;
  for (let d = -R; d <= R; d += 0.5) {
    const g = step(d);
    if (g >= cfg.minGradient && g >= step(d - 0.5) && g >= step(d + 0.5) && (found === null || Math.abs(d) < Math.abs(found))) found = d;
  }
  return found;
}

export function traceTooth(
  im: Image, tooth: ToothInput, lips: Pt[], rollRad = 0, cfg: Cfg = DEFAULTS,
): Trace {
  const fail = (r: string): Trace => ({
    state: "refused", fdi: tooth.fdi, ok: false, reasons: [r], outline: [], incisal: [], gingival: null,
    widthPx: 0, crownHeightPx: null, incisalY: NaN, gumShowPx: null, incisalSupport: 0,
  });
  const m = cleanMask(im, tooth.mask, lips);
  const raw = contour(m, im.width, im.height);
  if (raw.length < 24) return fail('mask empty or too small');
  const N = raw.length, at = (i: number) => raw[(i + N) % N];

  const normals = raw.map((p, i) => {
    const a = at(i - 4), b = at(i + 4), len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
    const qx = Math.floor(p.x + 2 * n.x), qy = Math.floor(p.y + 2 * n.y);
    if (qx >= 0 && qy >= 0 && qx < im.width && qy < im.height && m[qy * im.width + qx]) n = { x: -n.x, y: -n.y };
    return n;
  });
  const hits = raw.map((p, i) => nearestEdge(im, p, normals[i], cfg));
  // median of the neighbours that found an edge; with none, stay on the mask
  const off = hits.map((_, i) => {
    const near: number[] = [];
    for (let k = -4; k <= 4; k++) { const h = hits[(i + k + N) % N]; if (h !== null) near.push(h); }
    return near.length >= 3 ? median(near) : 0;
  });
  const outline = raw.map((p, i) => ({ x: p.x + normals[i].x * off[i], y: p.y + normals[i].y * off[i] }));

  const xs = outline.map(p => p.x), x0 = Math.min(...xs), widthPx = Math.max(...xs) - x0;
  const central = (p: Pt) => p.x >= x0 + 0.15 * widthPx && p.x <= x0 + 0.85 * widthPx;
  const inc = outline.map((_, i) => i).filter(i => normals[i].y > 0.5 && central(outline[i]));
  const ging = outline.map((_, i) => i).filter(i => normals[i].y < -0.5 && central(outline[i]));
  if (!inc.length) return fail('no incisal boundary found');
  const support = inc.filter(i => hits[i] !== null).length / inc.length;
  const incisal = inc.map(i => outline[i]).sort((a, b) => a.x - b.x);

  const gumRuns: number[] = [];
  for (const i of ging) {
    const x = Math.floor(outline[i].x);
    let n = 0;
    for (let y = Math.floor(outline[i].y) - 1; y >= 0; y--) {
      if (!inPolygon(x + 0.5, y + 0.5, lips) || !isGum(im, x, y)) break;
      n++;
    }
    if (n >= 2) gumRuns.push(n);
  }
  const hasMargin = ging.length > 0 && gumRuns.length / ging.length >= cfg.minGumShare;

  const c = Math.cos(-rollRad), s = Math.sin(-rollRad);
  const rotY = (p: Pt) => p.x * s + p.y * c;
  const incisalY = median(incisal.map(rotY));
  const gingival = hasMargin ? ging.map(i => outline[i]).sort((a, b) => a.x - b.x) : null;

  const reasons: string[] = [];
  if (support < cfg.minSupport) reasons.push(`only ${Math.round(support * 100)}% of incisal edge is on an image edge`);
  // The outline itself has to be a crown edge. A mask that is a specular strip or a sliver split off the crown face still
  // has part of its incisal edge on a real image edge, so it used to come back ok:true and was then drawn as a closed
  // contour lying across the tooth instead of around it. Measured on the outline, not on the detected box: a crown is
  // roughly as wide as it is tall (0.45 to 1.3) and fills its own bounding box; a strip does neither.
  const oys = outline.map(p => p.y), oy0 = Math.min(...oys), oH = Math.max(...oys) - oy0;
  const oAspect = oH > 0.5 ? widthPx / oH : Infinity;
  let twiceArea = 0;
  for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; twiceArea += a.x * b.y - b.x * a.y; }
  const fill = widthPx > 0.5 && oH > 0.5 ? Math.abs(twiceArea / 2) / (widthPx * oH) : 0;
  if (oAspect > 1.3 || oAspect < 0.45) reasons.push(`the traced outline is ${oAspect.toFixed(2)} times as wide as it is tall, which is not a crown`);
  // Two tests, two different failures, neither a substitute for the other: the aspect test catches a mask that merged a
  // tooth with its neighbour (wide, short), and the fill test catches a thin diagonal strip, whose bounding box can look
  // crown-shaped (measured artefacts: aspect 1.19 and 0.84, fill 0.272 and 0.105). Real crowns here fill 0.70 to 0.84,
  // so 0.55 keeps every one of them with room and fails a strip by a wide margin.
  if (fill < 0.55) reasons.push(`the traced outline fills only ${Math.round(fill * 100)}% of its own box, so it is a strip rather than a crown edge`);

  return {
    state: reasons.length === 0 ? "traced" : "refused", fdi: tooth.fdi, ok: reasons.length === 0, reasons, outline, incisal, gingival, widthPx,
    crownHeightPx: gingival ? incisalY - median(gingival.map(rotY)) : null,
    incisalY,
    gumShowPx: hasMargin ? median(gumRuns) : null,
    incisalSupport: support,
    edgeSigmaPx: null,
  };
}

export function traceArch(im: Image, teeth: ToothInput[], lips: Pt[], rollRad = 0, cfg: Cfg = DEFAULTS) {
  const traces = teeth.map(t => traceTooth(im, t, lips, rollRad, cfg));

  // Catch a mask dropped in the wrong place: implausibly narrow for the arch.
  const widths = traces.filter(t => t.ok).map(t => t.widthPx);
  if (widths.length >= 3) {
    const med = median(widths);
    for (const t of traces) if (t.ok && (t.widthPx < med * 0.4 || t.widthPx > med * 1.8)) {
      t.ok = false; t.reasons.push('width implausible against neighbouring teeth');
    }
  }

  const get = (f: number) => traces.find(t => t.fdi === f && t.ok);
  const r = get(11), l = get(21);
  let centralEdge: { diffPx: number; percentOfWidth: number; belowResolution: boolean } | null = null;
  if (r && l) {
    const diffPx = Math.abs(r.incisalY - l.incisalY);
    centralEdge = {
      diffPx,
      percentOfWidth: (100 * diffPx) / ((r.widthPx + l.widthPx) / 2),
      belowResolution: diffPx < 1, // print "< 1 px", never "0%"
    };
  }
  // Gum show as % of crown height; needs a margin on both centrals.
  const gumShowPercent = r?.gumShowPx != null && l?.gumShowPx != null && r.crownHeightPx && l.crownHeightPx
    ? (50 * r.gumShowPx) / r.crownHeightPx + (50 * l.gumShowPx) / l.crownHeightPx
    : null;

  return { traces, centralEdge, gumShowPercent };
}

// ---- Scoring against hand-marked teeth ----
export type Truth = { fdi: number; polygon: Pt[] };

/** Risk-only cross-check graph. Its valid bits are compared with reportGate; the graph is not a report source because it encodes invalid outputs as zero and has no reason codes. */
export async function runDsdCrossCheck(modelBytes: ArrayBuffer, input: { width: number[]; incisal_y: number[]; crown_height: number[]; midline_x: number[]; edge_sigma: number[] }) {
  const ort = await import("onnxruntime-web/wasm");
  const session = await ort.InferenceSession.create(new Uint8Array(modelBytes), { executionProviders: ["wasm"] });
  const dims: Record<string, number[]> = { width: [6], incisal_y: [6], crown_height: [2], midline_x: [2], edge_sigma: [1] };
  const feeds = Object.fromEntries(Object.entries(input).map(([name, data]) => [name, new ort.Tensor("float32", Float32Array.from(data), dims[name] || [data.length])]));
  const out = await session.run(feeds);
  const metrics = Object.values(out).find((x) => x.data.length === 10);
  const valid = Object.values(out).find((x) => x.data.length === 10 && x !== metrics);
  if (!metrics || !valid) throw new Error("dsd model must return two ten-value outputs");
  return { metrics: Float32Array.from(metrics.data as Float32Array), valid: Uint8Array.from(valid.data as Float32Array) };
}

export function score(traces: Trace[], truth: Truth[], width: number, height: number) {
  return truth.map(g => {
    const t = traces.find(q => q.fdi === g.fdi && q.ok);
    if (!t) return { fdi: g.fdi, traced: false as const };
    let inter = 0, union = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const a = inPolygon(x + 0.5, y + 0.5, t.outline), b = inPolygon(x + 0.5, y + 0.5, g.polygon);
      if (a && b) inter++;
      if (a || b) union++;
    }
    const errs: number[] = [];
    for (const p of t.incisal) {
      // lowest point of the hand-marked polygon in this column
      let low = -Infinity;
      const x = p.x;
      g.polygon.forEach((a, i) => {
        const b = g.polygon[(i + 1) % g.polygon.length];
        if ((a.x > x) !== (b.x > x)) low = Math.max(low, a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x));
      });
      if (low > -Infinity) errs.push(Math.abs(p.y - low));
    }
    return {
      fdi: g.fdi, traced: true as const,
      iou: union ? inter / union : 0,
      incisalErrPx: errs.length ? errs.reduce((s, e) => s + e, 0) / errs.length : null,
    };
  });
}

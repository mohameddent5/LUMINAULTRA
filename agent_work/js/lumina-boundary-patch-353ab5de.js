// Lumina Ultra: boundary patch
// Fixes: (1) drawn strokes can be skipped, (2) fills compete equally with drawn strokes,
// (3) midline is not forced. Replaces Cy() on the main thread and w()/A() in the worker.
// Reading order: A) main-thread candidates, B) worker search, C) glue changes.

// ---------------------------------------------------------------
// A) MAIN THREAD: replaces Cy(p). Needs Ry, Ds, hh from the bundle.
// Candidates are now objects {x, drawn}. drawn = came from a stroke you drew.
// ---------------------------------------------------------------
function mergeTagged(items, gap) {
  if (!items.length) return [];
  const s = [...items].sort((a, b) => a.x - b.x);
  const groups = [[s[0]]];
  for (let i = 1; i < s.length; i++) {
    const g = groups[groups.length - 1];
    if (s[i].x - g[g.length - 1].x <= gap) g.push(s[i]);
    else groups.push([s[i]]);
  }
  return groups.map((g) => {
    const drawn = g.filter((o) => o.drawn);
    const pool = drawn.length ? drawn : g;
    return { x: pool.reduce((a, o) => a + o.x, 0) / pool.length, drawn: drawn.length > 0 };
  });
}

function buildCandidates(p) {
  const { width: N, height: E } = p;
  const f = new Uint8Array(N * E);
  for (let z = 0; z < f.length; z++) f[z] = p.blue[z] | p.pen[z];
  const cols = Ry(f, N, E); // columns that contain a drawn stroke
  const gaps = [];
  for (let z = 1; z < cols.length; z++) {
    const d = cols[z] - cols[z - 1];
    if (d > 1 && d <= 200) gaps.push(d);
  }
  const base = gaps.length ? Math.min(...gaps) : 8;
  const gapPx = Math.max(4, 1.5 * base);

  // drawn strokes, merged among themselves only
  const drawn = mergeTagged(cols.map((x) => ({ x, drawn: true })), gapPx);

  // fill candidates from the red incisal / cyan gum strokes (second-class)
  const edgeFills = [...hh(Ds(p.red, N, E)), ...hh(Ds(p.cyan, N, E))];
  const fills = [];
  if (drawn.length >= 2) {
    const sp = [];
    for (let i = 1; i < drawn.length; i++) sp.push(drawn[i].x - drawn[i - 1].x);
    sp.sort((a, b) => a - b);
    const med = sp[sp.length >> 1];
    let added = 0;
    for (let i = 1; i < drawn.length && added < 2; i++) {
      const a = drawn[i - 1].x, b = drawn[i].x;
      if (b - a <= 1.8 * med) continue; // gap too small to hide a tooth
      const inside = edgeFills.filter((x) => x > a + 20 && x < b - 20);
      if (!inside.length) continue;
      const mid = (a + b) / 2;
      fills.push({ x: inside.reduce((m, x) => (Math.abs(x - mid) < Math.abs(m - mid) ? x : m), inside[0]), drawn: false });
      added++;
    }
  }
  // final merge: a fill that lands on a drawn stroke is absorbed by it
  const candidates = mergeTagged([...drawn, ...fills], gapPx);
  return { candidates, contactClusters: drawn.length, fillsAdded: fills.length, gapPx };
}

// ---------------------------------------------------------------
// B) WORKER: replaces w(), A(), and the onmessage handler.
// Keep d, k, M, _, R, g, W, x, P as they are, but P gets xs (numbers).
// ---------------------------------------------------------------
const FILL_COST = 0.3;   // mm-equivalent penalty per fill boundary used
const SKIP_COST = 0.5;   // mm-equivalent penalty per drawn stroke skipped (relaxed mode only)

function A(widths) {
  const n = widths.map((l, r) => Math.abs(l - d[r]));
  const t = Math.sqrt(n.reduce((l, r) => l + r * r, 0) / n.length);
  const a = [...n].sort((l, r) => l - r).slice(0, 5);
  const u = Math.sqrt(a.reduce((l, r) => l + r * r, 0) / a.length);
  const o = W(widths);
  const s = Math.sqrt(o.reduce((l, r) => l + r * r, 0) / o.length);
  const sym = (Math.abs(widths[0] - widths[5]) + Math.abs(widths[1] - widths[4]) + Math.abs(widths[2] - widths[3])) / 3;
  return { plain: t + M * sym, trim1: u + M * sym, loo: s + M * sym, rms: t, looRms: s, sym };
}

// c = [{x, drawn}], opts = { strict, midlineIdx }
function enumerate(c, frameW, stats, opts) {
  const xs = c.map((o) => o.x);
  const a = g(frameW);
  const minSpan = k * a[0];
  const n = xs.length;
  const out = [];
  const idx = new Array(7);
  const dd = d.reduce((p, b) => p + b * b, 0);

  const rec = (from, depth) => {
    if (stats) stats.branches++;
    if (depth === 7) {
      if (stats) stats.leaves++;
      // midline: boundary 3 (between the two centrals) must be the chosen stroke
      if (opts.midlineIdx != null && idx[3] !== opts.midlineIdx) return;

      // drawn strokes inside the span that this arrangement ignores
      let skipped = 0;
      for (let j = idx[0] + 1; j < idx[6]; j++) {
        if (c[j].drawn && !idx.includes(j)) skipped++;
      }
      if (opts.strict && skipped > 0) return;

      const mm = new Array(6);
      let s = 0;
      for (let m = 0; m < 6; m++) { mm[m] = xs[idx[m + 1]] - xs[idx[m]]; s += mm[m] * d[m]; }
      const kk = s / dd;
      if (kk < a[0] || kk > a[1]) return;
      const w = mm.map((m) => m / kk);
      if (Math.min(...w) < k) return;

      const fillsUsed = idx.filter((j) => !c[j].drawn).length;
      const pen = FILL_COST * fillsUsed + (opts.strict ? 0 : SKIP_COST * skipped);
      const sc = A(w);
      out.push({
        boundaries: idx.map((j) => xs[j]), k: kk, mm: w, ...sc,
        plain: sc.plain + pen, trim1: sc.trim1 + pen, loo: sc.loo + pen,
        skipped, fillsUsed,
      });
      return;
    }
    for (let j = from; j <= n - (7 - depth); j++) {
      if (depth > 0 && xs[j] - xs[idx[depth - 1]] < minSpan) continue;
      idx[depth] = j;
      rec(j + 1, depth + 1);
    }
  };
  rec(0, 0);
  return out;
}

// guess: the drawn stroke closest to the middle of the drawn span. Override from the UI if wrong.
function guessMidline(c) {
  const dr = c.map((o, i) => ({ i, x: o.x })).filter((_, i) => c[i].drawn);
  if (dr.length < 3) return null;
  const mid = (dr[0].x + dr[dr.length - 1].x) / 2;
  return dr.reduce((m, o) => (Math.abs(o.x - mid) < Math.abs(m.x - mid) ? o : m)).i;
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg || typeof msg.id !== "number" || !Array.isArray(msg.candidates)) return;
  const t0 = performance.now();
  const stats = { branches: 0, leaves: 0 };
  try {
    const c = msg.candidates;                  // [{x, drawn}]
    if (c.length < 7) {
      const part = P(c.map((o) => o.x), msg.frameWidthPx);   // P unchanged, takes numbers
      self.postMessage({ id: msg.id, subsets: 0, best: null, byCriterion: { plain: null, trim1: null, loo: null }, partial: part, stats, ms: performance.now() - t0 });
      return;
    }
    const midlineIdx = msg.midlineIdx !== undefined ? msg.midlineIdx : guessMidline(c);
    let all = enumerate(c, msg.frameWidthPx, stats, { strict: true, midlineIdx });
    let relaxed = false;
    if (!all.length) { all = enumerate(c, msg.frameWidthPx, stats, { strict: false, midlineIdx }); relaxed = true; }
    if (!all.length && midlineIdx != null) {            // last resort: drop the midline rule
      all = enumerate(c, msg.frameWidthPx, stats, { strict: false, midlineIdx: null }); relaxed = true;
    }
    const pick = (key) => x(all, key);
    const by = { plain: pick("plain"), trim1: pick("trim1"), loo: pick("loo") };
    self.postMessage({ id: msg.id, subsets: all.length, best: by.plain, byCriterion: by, partial: null, stats, relaxed, midlineIdx, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ id: msg.id, subsets: 0, best: null, byCriterion: { plain: null, trim1: null, loo: null }, partial: null, stats, ms: performance.now() - t0, error: String(err && err.message ? err.message : err) });
  }
};

// ---------------------------------------------------------------
// C) GLUE changes in the main bundle
// ---------------------------------------------------------------
// 1. In the file handler, replace `const xt = Cy(Ct)` with `const xt = buildCandidates(Ct)`.
//    xt.candidates is now [{x, drawn}], so:
//      candidates: xt.candidates   // keep objects
//    and for display counts use xt.candidates.length (unchanged).
// 2. postMessage to the worker is unchanged: { id, candidates: xt.candidates, frameWidthPx: G }.
// 3. Wherever the page prints "N boundary candidates", also print how many are drawn:
//      xt.candidates.filter(c => c.drawn).length
// 4. If reply.relaxed is true, show a warning above the table:
//      "No arrangement used every stroke you drew. This one skipped at least one, so treat it as unreliable."
// 5. Show reply.midlineIdx's x as a vertical line on the frame preview ("assumed midline") so you can
//    see if the guess is wrong. Later: let the user tap a stroke to set msg.midlineIdx.

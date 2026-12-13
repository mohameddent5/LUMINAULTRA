// Lumina Ultra: choose the front six from auto-detected edges.
// Replaces "found 6 crowns, took six as the front six" and the crown-height span gate.
//
// Input: every edge x the detector found (green AND amber), in px.
// Output: the best seven boundaries by profile fit, plus the runner-ups.

const PROFILE = [8, 7, 9, 9, 7, 8];       // canine L .. canine R, mm (published)
const MIN_MM = 5.0, MAX_MM = 12.5;         // fitted width outside this is not a tooth
const SKIP_COST = 0.2;                     // per detected edge left inside the span
const SPLIT_COST = 0.3;                    // per crown split to reach seven edges

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Six widths in px -> scale and fit. No crown heights involved.
function fitSix(ws) {
  let sw = 0, sd = 0;
  for (let i = 0; i < 6; i++) { sw += ws[i] * PROFILE[i]; sd += PROFILE[i] * PROFILE[i]; }
  const k = sw / sd;                                   // px per mm
  const mm = ws.map((w) => w / k);
  const rms = Math.sqrt(mm.reduce((a, m, i) => a + (m - PROFILE[i]) ** 2, 0) / 6);
  const sym = (Math.abs(mm[0] - mm[5]) + Math.abs(mm[1] - mm[4]) + Math.abs(mm[2] - mm[3])) / 3;
  return { k, mm, rms, sym, score: rms + 0.5 * sym };
}

// Pick 7 of N edges. opts.midX (px, optional): where the midline is, if known.
function selectFrontSix(edges, opts = {}) {
  const e = [...edges].sort((a, b) => a - b);
  const n = e.length;
  if (n < 7) return { ok: false, reason: "fewer than seven edges", n };
  const med = median(e.slice(1).map((x, i) => x - e[i]));
  const res = [];
  const idx = new Array(7);

  (function rec(from, depth) {
    if (depth === 7) {
      const ws = [];
      for (let m = 0; m < 6; m++) ws.push(e[idx[m + 1]] - e[idx[m]]);
      const f = fitSix(ws);
      if (Math.min(...f.mm) < MIN_MM || Math.max(...f.mm) > MAX_MM) return;   // kills 3 mm "canines" and slivers
      const skipped = idx[6] - idx[0] - 6;                                    // edges inside the span left unused
      let score = f.score + SKIP_COST * skipped;
      if (opts.midX != null) score += Math.abs(e[idx[3]] - opts.midX) / med; // midline should sit at boundary 4
      res.push({ edges: idx.map((j) => e[j]), skipped, ...f, score });
      return;
    }
    for (let j = from; j <= n - (7 - depth); j++) { idx[depth] = j; rec(j + 1, depth + 1); }
  })(0, 0);

  if (!res.length) return { ok: false, reason: "no arrangement gives six plausible widths", n };
  res.sort((a, b) => a.score - b.score);
  const best = res[0], second = res[1] || null;
  return {
    ok: true, best, runnerUps: res.slice(1, 3),
    ambiguous: !!second && second.score - best.score < 0.15,  // say so on the page, do not print one answer
    // per-tooth range across every arrangement within 20% of the best score
    range: PROFILE.map((_, i) => {
      const near = res.filter((r) => r.score <= best.score * 1.2).map((r) => r.mm[i]);
      return { min: Math.min(...near), max: Math.max(...near) };
    }),
  };
}

// Fewer than seven edges: try splitting ONE unusually wide crown, keep the split only if the fit clearly improves.
function splitWideCrown(edges, opts = {}) {
  const e = [...edges].sort((a, b) => a - b);
  const ws = e.slice(1).map((x, i) => x - e[i]);
  const med = median(ws);
  let bestRes = null;
  ws.forEach((w, j) => {
    if (w < 1.35 * med) return;                                  // not wide enough to hide two teeth
    const cuts = [(e[j] + e[j + 1]) / 2];
    if (opts.midX != null && opts.midX > e[j] + 0.25 * w && opts.midX < e[j + 1] - 0.25 * w) cuts.push(opts.midX);
    cuts.forEach((c) => {
      const r = selectFrontSix([...e, c], opts);
      if (r.ok) {
        const score = r.best.score + SPLIT_COST;
        if (!bestRes || score < bestRes.best.score) bestRes = { ...r, best: { ...r.best, score }, split: { crown: j, at: c } };
      }
    });
  });
  return bestRes || { ok: false, reason: "no single wide crown explains the missing edge" };
}

// Refusal: what to print instead of numbers.
function plausible(r) {
  if (!r || !r.ok) return false;
  const b = r.best;
  return b.rms <= 1.2 && Math.abs(b.mm[2] - b.mm[3]) <= 1.5;   // centrals must roughly agree
}

// Usage:
//   const all = detector.edges;                       // green + amber x values
//   let r = all.length >= 7 ? selectFrontSix(all, { midX }) : splitWideCrown(all, { midX });
//   if (!plausible(r)) show "not measurable on this frame" + the reason, print no widths
//   else if (r.ambiguous) show r.range per tooth instead of r.best.mm
//   DELETE the check "spanning N crown heights where the papers span M".

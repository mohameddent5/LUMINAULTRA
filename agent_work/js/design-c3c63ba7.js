// DSD proposal from supervised points. planDesign() returns null unless both centrals and laterals exist.
// drawDesign(ctx, plan, lipPolygon) paints it over the video frame, clipped inside the lips.
function planDesign(teeth, opts = {}) {
  const ratio = Math.min(0.9, Math.max(0.75, opts.ratio ?? 0.85));
  if (!["11", "21", "12", "22"].every(k => teeth[k])) return null;
  const w = k => Math.abs(teeth[k][3].x - teeth[k][2].x);
  const midline = (teeth["11"][2].x + teeth["21"][2].x) / 2;
  const Wc = (w("11") + w("21")) / 2, Lc = Wc / ratio;
  const edge = (teeth["11"][1].y + teeth["21"][1].y) / 2; // keep the existing incisal level
  const Wl = Math.min((w("12") + w("22")) / 2, 0.8 * Wc);
  const Wk = teeth["13"] && teeth["23"] ? (w("13") + w("23")) / 2 : 0.85 * Wc;
  const spec = [["central", Wc, Lc, 0], ["lateral", Wl, 0.86 * Lc, -0.07 * Lc], ["canine", Wk, 1.0 * Lc, -0.01 * Lc]];
  const out = [];
  for (const [side, names] of [[-1, ["11", "12", "13"]], [1, ["21", "22", "23"]]]) {
    let x = midline;
    spec.forEach(([type, width, length, lift], i) => {
      if (type === "canine" && !teeth[names[i]]) return;
      const old = teeth[names[i]], low = Math.max(edge + lift, old[1].y);
      const high = Math.min(edge + lift - length, old[0].y);
      out.push({ fdi: names[i], type, side, mesial: x, width, length: low - high, edge: low });
      x += side * width;
    });
  }
  return { ratio, midline, teeth: out };
}

function toothPath(ctx, t) {
  const { side, mesial: m, width: w, length: L, edge: e, type } = t;
  const X = u => m + side * u * w, Y = v => e - v * L; // u: mesial 0 to distal 1, v: edge 0 to gum 1
  const B = (a, b, c, d, f, g) => ctx.bezierCurveTo(X(a), Y(b), X(c), Y(d), X(f), Y(g));
  ctx.beginPath(); ctx.moveTo(X(0.0), Y(0.16));
  B(-0.01, 0.45, 0.01, 0.74, 0.10, 0.87);      // mesial wall
  B(0.22, 0.99, 0.42, 1.015, 0.56, 1.01);      // zenith, slightly distal
  B(0.74, 1.00, 0.92, 0.92, 0.97, 0.76);
  B(1.01, 0.55, 1.02, 0.34, 1.0, 0.18);        // distal wall
  if (type === "canine") { B(0.99, 0.04, 0.70, 0.01, 0.46, -0.015); B(0.28, 0.0, 0.02, 0.03, 0.0, 0.16); }
  else {
    const round = type === "lateral" ? 0.07 : 0.03;
    B(1.0, 0.03, 0.94, 0.0, 0.78, 0.0);
    B(0.55, -0.008, 0.35, -0.008, 0.18, 0.004);
    B(0.05, 0.0, 0.0, round, 0.0, 0.16);
  }
  ctx.closePath();
}

function drawDesign(ctx, plan, lip, opts = {}) {
  if (!plan) return false;
  const [r, g, b] = opts.shade ?? [233, 226, 208];
  const tone = (k, a = 1) => `rgba(${Math.min(255, r * k) | 0},${Math.min(255, g * k) | 0},${Math.min(255, b * k) | 0},${a})`;
  ctx.save();
  if (lip?.length) { ctx.beginPath(); lip.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.clip(); }
  // Back to front, so each tooth overlaps the one behind it.
  for (const t of [...plan.teeth].sort((a, b) => b.fdi[1] - a.fdi[1])) {
    const top = t.edge - t.length, cx = t.mesial + t.side * t.width / 2;
    const dim = { central: 1, lateral: 0.965, canine: 0.93 }[t.type];
    ctx.save();
    toothPath(ctx, t);
    ctx.shadowColor = "rgba(40,10,12,0.45)"; ctx.shadowBlur = t.width * 0.07;
    const v = ctx.createLinearGradient(0, top, 0, t.edge);
    v.addColorStop(0, `rgba(${r * 0.97 * dim | 0},${g * 0.93 * dim | 0},${b * 0.84 * dim | 0},1)`); v.addColorStop(0.3, tone(1.0 * dim)); v.addColorStop(0.7, tone(1.04 * dim));
    v.addColorStop(0.92, tone(0.97 * dim)); v.addColorStop(1, `rgba(${r * 0.82 | 0},${g * 0.86 | 0},${b * 0.92 | 0},1)`);
    ctx.fillStyle = v; ctx.fill(); ctx.shadowColor = "transparent"; ctx.clip();
    const h = ctx.createLinearGradient(cx - t.width / 2, 0, cx + t.width / 2, 0); // curved surface
    h.addColorStop(0, "rgba(90,55,25,0.20)"); h.addColorStop(0.18, "rgba(60,35,20,0)"); h.addColorStop(0.82, "rgba(60,35,20,0)"); h.addColorStop(1, "rgba(90,55,25,0.20)");
    ctx.fillStyle = h; ctx.fillRect(cx - t.width, top - 5, 2 * t.width, t.length + 10);
    for (const [dx, dy, rx, ry, a] of [[-0.14, 0.50, 0.16, 0.34, 0.30], [0.20, 0.58, 0.08, 0.24, 0.16]]) { // highlights
      ctx.save(); ctx.translate(cx + dx * t.width, top + dy * t.length); ctx.scale(rx * t.width, ry * t.length);
      const s = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); s.addColorStop(0, `rgba(255,255,255,${a})`); s.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = s; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  // Shade from the upper lip.
  if (lip?.length) {
    const ys = lip.map(p => p.y), y0 = Math.min(...ys), hgt = Math.max(...ys) - y0, xs = lip.map(p => p.x);
    const s = ctx.createLinearGradient(0, y0, 0, y0 + 0.22 * hgt);
    s.addColorStop(0, "rgba(30,5,8,0.35)"); s.addColorStop(1, "rgba(30,5,8,0)");
    ctx.fillStyle = s; ctx.fillRect(Math.min(...xs), y0, Math.max(...xs) - Math.min(...xs), 0.22 * hgt);
  }
  ctx.restore();
  return true;
}
if (typeof module !== "undefined") module.exports = { planDesign, drawDesign };

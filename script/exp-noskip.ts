/**
 * EXPERIMENT, NOT THE PAGE. Tests one rule from an outside patch: a search arrangement may not skip a drawn stroke that
 * lies inside its span. No costs, no midline guess, the same scoring and the same floor. Run in a browser because the
 * frame has to be decoded there; see script/run-noskip.mjs.
 */
import { candidateBoundaries, incisalProfile, strokeMasks } from "../client/src/lib/frameStrokes";
import {
  bestSubset,
  enumerateSubsetsPruned,
  inPublishedRange,
  proportionsToCentral,
  RANGES,
  type Subset,
} from "../client/src/lib/shapeSelect";

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
}

(window as unknown as { runNoSkip: unknown }).runNoSkip = async (dataUrl: string, wantPng: boolean) => {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const masks = strokeMasks(data, c.width, c.height);
  const res = candidateBoundaries(masks);
  const incisal = incisalProfile(masks);

  // a candidate is drawn when its column holds a contact stroke; fills were added only where none exists
  const drawn = res.candidates.map((x) => {
    const col = Math.round(x);
    for (let y = 0; y < c.height; y++) {
      const i = y * c.width + col;
      if (masks.blue[i] | masks.pen[i]) return true;
    }
    return false;
  });

  const stats = { branches: 0, leaves: 0 };
  const subs = enumerateSubsetsPruned(res.candidates, c.width, stats);

  const insideSpan = (s: Subset) =>
    res.candidates.map((x, j) => ({ x, j })).filter(({ x }) => x > s.boundaries[0] && x < s.boundaries[6]);

  const kept: Subset[] = [];
  let rejectedSkip = 0;
  let rejectedImpossible = 0;
  for (const s of subs) {
    const within = insideSpan(s);
    const missingDrawn = within.filter(({ x, j }) => drawn[j] && !s.boundaries.some((b) => Math.abs(b - x) < 0.5));
    if (!missingDrawn.length) {
      kept.push(s);
      continue;
    }
    rejectedSkip++;
    // impossible when every drawn column inside the span cannot fit: more than seven columns in all
    if (within.filter(({ j }) => drawn[j]).length + 1 > 7) rejectedImpossible++;
  }

  const spacings = res.candidates.slice(1).map((x, i) => x - res.candidates[i]);
  const best = bestSubset(kept, "plain");
  const out: Record<string, unknown> = {
    width: c.width,
    height: c.height,
    candidates: res.candidates,
    drawn,
    fills: res.fillsAdded,
    scoredByCurrentSearch: subs.length,
    keptUnderNoSkip: kept.length,
    rejectedSkip,
    rejectedImpossible,
    branches: stats.branches,
    spacings,
    minSpacing: spacings.length ? Math.min(...spacings) : null,
  };
  if (best) {
    const props = proportionsToCentral(
      best.mm.map((mm, i) => ({ name: `${SIX[i]} ${i < 3 ? "L" : "R"}`, width_mm: mm, lower_bound: false })),
    );
    out.best = {
      boundaries: best.boundaries,
      k: best.k,
      rms: best.rms,
      mm: best.mm,
      insideBand: best.mm.map((mm, i) => inPublishedRange(`${SIX[i]} ${i < 3 ? "L" : "R"}`, mm)),
      bands: best.mm.map((_, i) => RANGES[SIX[i]]),
      ratios: props.map((p) => ({ name: p.name, ratio: p.ratio, sdThai: p.sdDistance, sdKorean: p.koreanSdDistance })),
    };
    if (wantPng) {
      const H = c.height;
      const boxH = H * 0.10;
      const yAt = (x0: number, x1: number) => {
        const v: number[] = [];
        for (let x = Math.max(0, Math.round(x0)); x <= Math.min(c.width - 1, Math.round(x1)); x++) {
          if (Number.isFinite(incisal[x])) v.push(incisal[x]);
        }
        v.sort((a, b) => a - b);
        return v.length ? v[Math.floor(v.length / 2)] : H * 0.42;
      };
      for (let i = 0; i < 6; i++) {
        const x0 = best.boundaries[i];
        const x1 = best.boundaries[i + 1];
        const y = yAt(x0, x1);
        const inside = inPublishedRange(`${SIX[i]} ${i < 3 ? "L" : "R"}`, best.mm[i]);
        const colour = inside ? "#22c55e" : "#f59e0b";
        ctx.fillStyle = inside ? "rgba(34,197,94,0.18)" : "rgba(245,158,11,0.20)";
        ctx.fillRect(x0, y - boxH, x1 - x0, boxH);
        ctx.strokeStyle = colour;
        ctx.lineWidth = 2;
        ctx.strokeRect(x0, y - boxH, x1 - x0, boxH);
        const cx = (x0 + x1) / 2;
        const up = i % 2 === 0;
        const ly = up ? y - boxH - 34 : y + 34;
        ctx.beginPath();
        ctx.moveTo(cx, up ? y - boxH : y);
        ctx.lineTo(cx, ly);
        ctx.stroke();
        const lines = [`${SIX[i]} ${i < 3 ? "L" : "R"}`, `${best.mm[i].toFixed(2)} mm`];
        ctx.font = "700 17px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 10;
        const h = lines.length * 20 + 7;
        ctx.fillStyle = "rgba(0,0,0,0.62)";
        ctx.fillRect(cx - w / 2, ly - h / 2, w, h);
        ctx.strokeStyle = colour;
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - w / 2, ly - h / 2, w, h);
        ctx.fillStyle = "#fff";
        lines.forEach((l, k) => ctx.fillText(l, cx, ly - h / 2 + 10 + k * 20));
      }
      out.png = c.toDataURL("image/png");
    }
  } else if (wantPng) {
    const H = c.height;
    res.candidates.forEach((x, i) => {
      let y = H * 0.42;
      const v: number[] = [];
      for (let k = Math.max(0, Math.round(x) - 6); k <= Math.min(c.width - 1, Math.round(x) + 6); k++) {
        if (Number.isFinite(incisal[k])) v.push(incisal[k]);
      }
      if (v.length) {
        v.sort((a, b) => a - b);
        y = v[Math.floor(v.length / 2)];
      }
      const up = i % 2 === 0;
      const chipY = up ? y - H * 0.19 : y + H * 0.035;
      ctx.strokeStyle = "rgba(56,189,248,0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y - H * 0.14);
      ctx.lineTo(x, y + H * 0.02);
      ctx.moveTo(x, up ? y - H * 0.14 : y + H * 0.02);
      ctx.lineTo(x, chipY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, chipY, 15, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(2,132,199,0.96)";
      ctx.fill();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 17px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), x, chipY + 1);
    });
    const banner = "strict no-skip: 0 arrangements survive";
    ctx.font = "700 26px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(banner).width + 28;
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.fillRect(16, 16, w, 52);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, w, 52);
    ctx.fillStyle = "#f59e0b";
    ctx.fillText(banner, 30, 43);
    out.png = c.toDataURL("image/png");
  }
  return out;
};

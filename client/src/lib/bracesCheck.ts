import type { TeethEngine } from "./smileEngine";

/**
 * Braces / brackets guess. Orthodontic hardware (metal brackets, wires, coloured elastics) sits inside the tooth
 * masks as sharp edges or blue-ish pixels, which sound enamel does not have. Per tooth we count the share of
 * interior pixels with a strong local luminance step or a blue cast. If most teeth carry it, we say braces.
 * NEITHER literature nor his labels: thresholds tuned by eye on a handful of photos, one braces example.
 */
export function tooth_hardware(t: TeethEngine["teeth"][number], m?: number): number {
  const { data, width: w, height: h } = t.own;
  const lum = (i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  // Margin from the mask edge, in pixels: masks leak into the dark gap beside a tooth and the incisal shadow is a
  // hard luminance step, so neither is hardware. The margin has to scale with the tooth. Measured on one clean
  // photo at two sizes: with a fixed 1 px margin the same teeth read 0.08-0.16 hardware share at 25 px per tooth
  // (which called braces on a mouth with none) and 0.02-0.04 at 85 px; with a 3 px margin both read 0.00-0.01.
  // The whole signal at small sizes was boundary leakage, not hardware.
  const mg = m ?? Math.max(1, Math.round(0.12 * Math.min(w, h)));
  let n = 0;
  let hw = 0;
  for (let y = mg; y < h - mg; y++) {
    for (let x = mg; x < w - mg; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] === 0 || data[i + 3 + 4 * mg] === 0 || data[i + 3 - 4 * mg] === 0 || data[i + 3 + w * 4 * mg] === 0 || data[i + 3 - w * 4 * mg] === 0) continue;
      n++;
      const step = Math.abs(lum(i) - lum(i + 4)) + Math.abs(lum(i) - lum(i + w * 4));
      const R = data[i], G = data[i + 1], B = data[i + 2];
      if (step > 70 || (B > R + 30 && B > G + 10)) hw++;
    }
  }
  // Too few interior pixels to judge: report no evidence rather than a share of a handful of pixels.
  return n < Math.max(60, 0.08 * w * h) ? 0 : hw / n;
}

/** Blue-cast share of the non-mask pixels inside a tooth's box (elastics and brackets show up as holes in the mask). */
export function box_blue(e: TeethEngine, t: TeethEngine["teeth"][number]): number {
  const er = e.erased;
  let n = 0;
  let b = 0;
  for (let y = 0; y < t.bh; y++) {
    for (let x = 0; x < t.bw; x++) {
      if (t.own.data[(y * t.bw + x) * 4 + 3] > 0) continue;
      const X = t.bx + x, Y = t.by + y;
      if (X < 0 || Y < 0 || X >= er.width || Y >= er.height) continue;
      const i = (Y * er.width + X) * 4;
      n++;
      if (er.data[i + 2] > er.data[i] + 30 && er.data[i + 2] > er.data[i + 1] + 10) b++;
    }
  }
  return n < 80 ? 0 : b / n;
}

/**
 * The hardware-share half of bracesSuspected, on a plain tooth list (no engine, no erased bitmap needed), so the
 * report rows can carry the same caveat as the studio flags. Teeth without their own mask pixels count as clean.
 */
export function hardwareInTeeth(teeth: { own?: { data: Uint8ClampedArray; width: number; height: number } }[]): boolean {
  if (teeth.length < 3) return false;
  const shares = teeth.map((t) => (t.own ? tooth_hardware(t as TeethEngine["teeth"][number]) : 0));
  const hit = shares.filter((s) => s >= 0.12).length;
  return (hit >= 3 && hit / shares.length >= 0.4) || (shares.length > 0 && Math.max(...shares) >= 0.3);}

export function bracesSuspected(e: TeethEngine | null): boolean {
  if (!e || e.teeth.length < 3) return false;
  if (hardwareInTeeth(e.teeth)) return true;
  // `map(tooth_hardware)` passed the array index as the margin, so every tooth was read at a different margin
  // (tooth 8 at 8 px, tooth 0 at 0 px, where the mask edge counts as hardware). Call each tooth explicitly.
  const measurable = e.teeth.filter((t) => t.own && t.own.width >= 12 && t.own.height >= 12);
  if (measurable.length < 4) return false;
  const shares = measurable.map((t) => tooth_hardware(t));
  const blue = measurable.map((t) => box_blue(e, t)).filter((x) => x >= 0.07).length;
  const hit = shares.filter((s) => s >= 0.12).length;
  const peak = shares.length ? Math.max(...shares) : 0;
  // Cut-offs re-derived after the margin started scaling with the tooth, because the old ones were reading leakage.
  // Measured on the dev photos at both sizes (25 px and 85 px per tooth): clean mouths peak at 0.156 on one tooth of
  // one photo and stay under 0.08 everywhere else; the one braces photo puts a single tooth at 0.359. So either
  // widespread hardware (3+ teeth) or one tooth clearly full of it counts. Our own cut-offs, not validated.
  return (blue >= 3 && blue / shares.length >= 0.4) || (hit >= 3 && hit / shares.length >= 0.4) || peak >= 0.3;
}

/** Diagnostic: per-tooth hardware share at edge margins 1 and 3, the size-scaled margin, and blue shares. */
export function bracesDiag(e: TeethEngine): { m1: number[]; m3: number[]; auto: number[]; blue: number[] } {
  return { m1: e.teeth.map((t) => tooth_hardware(t, 1)), m3: e.teeth.map((t) => tooth_hardware(t, 3)), auto: e.teeth.map((t) => tooth_hardware(t)), blue: e.teeth.map((t) => box_blue(e, t)) };
}

/**
 * M8 bracket PROXY. Not a bracket detector and not validated localization. Per tooth it looks for one compact blob of
 * "hardware-like" pixels (strong local luminance step, or a blue cast, or a bright low-saturation metal glint) in the
 * middle band of the tooth box, and reports its centre. A smoke test on four braces photos only checked that centres
 * mostly land on visible brackets by eye. It can fire on specular enamel, restorations and wire shadows, and it
 * misses brackets the tooth mask cut away. Only used when braces are already suspected; never feeds a measurement.
 */
export type BracketProxy = { id: number; x: number; y: number; area: number };
export function bracketProxy(e: TeethEngine | null): BracketProxy[] {
  if (!e || !bracesSuspected(e)) return [];
  const er = e.erased;
  const out: BracketProxy[] = [];
  for (const t of e.teeth) {
    const W = t.bw, H = t.bh;
    if (W < 12 || H < 12) continue;
    // middle band: brackets sit mid-crown, away from the incisal edge and the gum
    const x0 = Math.floor(W * 0.15), x1 = Math.ceil(W * 0.85), y0 = Math.floor(H * 0.25), y1 = Math.ceil(H * 0.8);
    const w = x1 - x0, h = y1 - y0;
    const lum = new Float32Array(w * h), mask = new Uint8Array(w * h);
    // tooth pixels come from the tooth's own mask crop, the rest from the erased frame (the mask cuts brackets out)
    const px = (X: number, Y: number) => {
      const lx = X - t.bx, ly = Y - t.by;
      if (lx >= 0 && ly >= 0 && lx < W && ly < H) {
        const k = (ly * W + lx) * 4;
        if (t.own.data[k + 3] > 0) return [t.own.data[k], t.own.data[k + 1], t.own.data[k + 2]] as const;
      }
      if (X < 0 || Y < 0 || X >= er.width || Y >= er.height) return null;
      const i = (Y * er.width + X) * 4;
      return [er.data[i], er.data[i + 1], er.data[i + 2]] as const;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = px(t.bx + x0 + x, t.by + y0 + y);
      lum[y * w + x] = p ? 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] : 0;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = px(t.bx + x0 + x, t.by + y0 + y);
      if (!p) continue;
      const step = Math.abs(lum[y * w + x] - lum[y * w + x + 1]) + Math.abs(lum[y * w + x] - lum[(y + 1) * w + x]);
      const mx = Math.max(...p), mn = Math.min(...p), sat = mx ? (mx - mn) / mx : 0;
      const metal = sat < 0.15 && (lum[y * w + x] > 215 || lum[y * w + x] < 70) && step > 25;
      if (step > 70 || (p[2] > p[0] + 30 && p[2] > p[1] + 10) || metal) mask[y * w + x] = 1;
    }
    // largest 4-connected blob
    const seen = new Uint8Array(w * h);
    let best: { n: number; sx: number; sy: number } | null = null;
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || seen[s]) continue;
      const stack = [s]; seen[s] = 1;
      let n = 0, sx = 0, sy = 0;
      while (stack.length) {
        const c = stack.pop()!, cx = c % w, cy = (c - cx) / w;
        n++; sx += cx; sy += cy;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (mask[ni] && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
        }
      }
      if (!best || n > best.n) best = { n, sx, sy };
    }
    const frac = best ? best.n / (w * h) : 0;
    // compact blob only: too small is noise, too large is a wire run or a dark gap
    if (best && frac >= 0.02 && frac <= 0.3) out.push({ id: t.id, x: t.bx + x0 + best.sx / best.n, y: t.by + y0 + best.sy / best.n, area: best.n });
  }
  return out;
}

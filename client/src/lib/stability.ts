/**
 * M14 stability check. Re-reads the photo under four small photometric changes (darker, brighter,
 * blurred, noisy) and compares the upper-tooth COUNT with the original read. If the count moves
 * under changes this small, the read is not stable and the numbers built on it deserve a manual look.
 * It measures consistency, not correctness: a stable count can still be wrong.
 * The 4-of-5 agreement bar comes from the M12 dev variants (16 photos); it is a labeled working
 * threshold, not validated.
 */
export type StabilityVariant = "dark" | "bright" | "blur" | "noise";
export const STABILITY_VARIANTS: StabilityVariant[] = ["dark", "bright", "blur", "noise"];
export const STABLE_SHARE = 0.8;

export type StabilityResult = {
  counts: (number | null)[]; // original first, then variants in STABILITY_VARIANTS order; null = refused
  majority: number | null;
  agree: number;
  of: number;
  stable: boolean;
  originalIsMajority: boolean;
  spread: number;
  /** incisal-plane cant per read (same order as counts), when the reader supplied it */
  cants?: (number | null)[];
};

export function summarizeStability(counts: (number | null)[]): StabilityResult {
  const valid = counts.filter((c): c is number => c !== null);
  const tally = new Map<number, number>();
  for (const c of valid) tally.set(c, (tally.get(c) || 0) + 1);
  let majority: number | null = null, best = 0;
  // ties resolve to the larger count only for determinism; a tie is reported as unstable anyway
  for (const [k, v] of Array.from(tally.entries()).sort((a, b) => a[0] - b[0])) if (v >= best) { best = v; majority = k; }
  const of = counts.length;
  const refused = counts.length - valid.length;
  const spread = valid.length ? Math.max(...valid) - Math.min(...valid) : 0;
  const stable = valid.length === of && of > 0 && best / of >= STABLE_SHARE && refused === 0;
  return { counts, majority, agree: best, of, stable, originalIsMajority: counts[0] !== null && counts[0] === majority, spread };
}

export function variantCanvas(src: HTMLCanvasElement, kind: StabilityVariant): HTMLCanvasElement {
  const k = Math.min(1, 1280 / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * k));
  c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext("2d")!;
  if (kind === "dark") g.filter = "brightness(0.6)";
  else if (kind === "bright") g.filter = "brightness(1.45)";
  else if (kind === "blur") g.filter = "blur(2px)";
  g.drawImage(src, 0, 0, c.width, c.height);
  g.filter = "none";
  if (kind === "noise") {
    let s = 12345; // deterministic noise so the same photo gives the same check
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const nz = (rnd() + rnd() + rnd() - 1.5) * 16; d[i] += nz; d[i + 1] += nz; d[i + 2] += nz; }
    g.putImageData(im, 0, 0);
  }
  return c;
}

/** read(canvas) returns the upper-tooth count of a full read (or null when the app refuses), optionally with the incisal-plane cant in degrees. */
export type StabilityRead = number | null | { n: number; cant: number | null };
export async function runStability(
  src: HTMLCanvasElement,
  originalCount: number | null,
  read: (c: HTMLCanvasElement) => Promise<StabilityRead>,
  onProgress?: (done: number, total: number) => void,
  originalCant?: number | null,
): Promise<StabilityResult> {
  const counts: (number | null)[] = [originalCount];
  const cants: (number | null)[] = [originalCant ?? null];
  let i = 0, any = originalCant !== undefined && originalCant !== null;
  for (const v of STABILITY_VARIANTS) {
    let n: number | null = null, c: number | null = null;
    try { const r = await read(variantCanvas(src, v)); if (r !== null && typeof r === "object") { n = r.n; c = r.cant; if (c !== null) any = true; } else n = r; } catch { n = null; }
    counts.push(n); cants.push(c);
    onProgress?.(++i, STABILITY_VARIANTS.length);
  }
  const res = summarizeStability(counts);
  return any ? { ...res, cants } : res;
}

export function stabilityNote(r: StabilityResult): string {
  const shown = r.counts.map((c) => (c === null ? "refused" : String(c))).join(", ");
  if (r.stable) return `Stable: ${r.agree} of ${r.of} reads found ${r.majority} upper teeth (${shown}). This measures agreement between re-reads, not accuracy: a stable count can still be wrong.`;
  return `Unstable: only ${r.agree} of ${r.of} reads agree${r.majority !== null ? ` on ${r.majority} upper teeth` : ""} (reads: ${shown}). The re-reads disagree, so the tooth count is not stable under small photo changes. This is agreement between reads, not accuracy. Check the outlines and numbers by eye. The 4-of-5 bar is a working threshold from 16 dev photos, not validated.`;
}

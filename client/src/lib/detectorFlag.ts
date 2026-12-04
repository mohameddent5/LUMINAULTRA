/** Detector stage flag, default off: ?detector=1 in the URL or globalThis.__detector = 1. Kept apart so the finder never loads the detector module without it. */
export function detectorEnabled(): boolean {
  const g = globalThis as { __detector?: number; location?: { search?: string } };
  return g.__detector === 1 || /[?&]detector=1\b/.test(g.location?.search ?? "");
}

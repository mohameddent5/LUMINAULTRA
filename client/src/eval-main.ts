/**
 * Eval-only entry (client/eval.html, vite.eval.config.ts): exposes the tooth
 * finder as window.__sam(canvas, roi) so tools/eval/regress_browser.mjs can
 * run the frozen dev-set regression against the real MobileSAM pipeline in a
 * browser. Never imported by the shipped app.
 */
import { samTeethRobust, type SamBox, type SamTeeth } from "./lib/samTeeth";
import { gradeFrame, refineWithSam } from "./pages/studio";
import { autoLines, measureLines } from "./lib/screening";

(globalThis as { __sam?: (c: HTMLCanvasElement, roi: SamBox | null) => Promise<SamTeeth | null> }).__sam = (
  canvas: HTMLCanvasElement,
  roi: SamBox | null,
) => samTeethRobust(canvas, roi);

/**
 * The full still-photo metric path, mirrored from the studio flow
 * (gradeFrame then SAM refinement, then the screening rows). Returns the
 * rows' ids, values and numbers so the M12 reproducibility harness can
 * compare metric spreads across photometric variants of one photo.
 */
(globalThis as { __metrics?: (c: HTMLCanvasElement) => Promise<unknown> }).__metrics = async (canvas: HTMLCanvasElement) => {
  const g0 = await gradeFrame(canvas);
  const g = await refineWithSam(g0);
  if (!g.engine || !g.region) return null;
  const inp = { face: g.analysis.face || null, teeth: g.engine.teeth, region: g.region };
  const a = autoLines(inp);
  const rows = measureLines(a.lines);
  return {
    nUp: g.engine.teeth.filter((t) => t.incisalDown).length,
    trusted: a.trusted,
    enough: a.enough,
    rows: rows.map((r) => ({ id: r.id, value: r.value, num: r.num ?? null, level: r.level, unreliable: r.unreliable ?? null })),
  };
};

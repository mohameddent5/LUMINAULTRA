/**
 * Eval-only entry (client/eval.html, vite.eval.config.ts): exposes the tooth
 * finder as window.__sam(canvas, roi) so tools/eval/regress_browser.mjs can
 * run the frozen dev-set regression against the real MobileSAM pipeline in a
 * browser. Never imported by the shipped app.
 */
import { samTeethRobust, type SamBox, type SamTeeth } from "./lib/samTeeth";

(globalThis as { __sam?: (c: HTMLCanvasElement, roi: SamBox | null) => Promise<SamTeeth | null> }).__sam = (
  canvas: HTMLCanvasElement,
  roi: SamBox | null,
) => samTeethRobust(canvas, roi);

/**
 * plan.ts — the one producer of a drawing's content.
 *
 * Reads an Observation as JSON on stdin, runs the rule engine, and writes the render plan as JSON:
 * every tooth's status and proposed row, the footer lines exactly as dsdRender builds them, and the
 * label for the proposed edge. A drawing tool may choose colours, fonts, crop and line breaks; it may
 * not write a sentence. That is the whole point: the face of the drawing is computed once, here.
 */
// Minimal Node surface, declared here so the set compiles with no @types/node dependency.
declare const process: {
  stdin: {
    setEncoding(enc: string): void;
    on(ev: "data", cb: (d: string) => void): void;
    on(ev: "end", cb: () => void): void;
  };
  stdout: { write(s: string): void };
};

import type { Observation } from "./dsdRules";
import { proposeDsd } from "./dsdRules";
import type { DrawingTransform } from "./dsdRender";
import { footerLines } from "./dsdRender";

/** The observation plus the drawing's own crop and zoom, which the footer must declare. */
type PlanInput = Observation & { drawing?: DrawingTransform };

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d: string) => (raw += d));
process.stdin.on("end", () => {
  const input: PlanInput = JSON.parse(raw);
  if (!input.drawing) {
    throw new Error(
      "plan: input.drawing is required. The drawing's crop and zoom decide which pixel space every row figure " +
        "in the footer is in, so the plan cannot be produced without it."
    );
  }
  const drawing: DrawingTransform = input.drawing;
  const obs: Observation = input;
  const p = proposeDsd(obs);
  const footer = footerLines(p, obs, drawing);

  const proposed = p.teeth.filter(t => t.status === "PROPOSED" && t.targetIncisalY !== undefined);
  const distinctRows = new Set(proposed.map(t => (t.targetIncisalY as number).toFixed(3)));
  const centrals = proposed.filter(t => t.tooth === "t11" || t.tooth === "t21");
  // The word "levelled" is a claim about the drawing, so it is only printed when the engine actually
  // put the centrals on one row.
  const edgeLabel =
    centrals.length === 2 && distinctRows.size === 1
      ? "proposed edge, both centrals, levelled"
      : proposed.length > 0
        ? "proposed edge"
        : "";

  process.stdout.write(
    JSON.stringify({
      kind: p.kind,
      signedOffBy: p.signedOffBy,
      teeth: p.teeth,
      footer,
      drawing,
      edgeLabel,
      assumptions: p.assumptions,
      findings: p.findings,
      landmarkNoisePx: obs.landmarkNoisePx,
    })
  );
});

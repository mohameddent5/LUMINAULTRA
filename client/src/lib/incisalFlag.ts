/**
 * The drawing's incisal flag: what a dentist reads when an outline does not reach the tooth's incisal edge.
 *
 * The verdicts come from the acceptance check and from nothing else (script/check-incisal-clip.py, which reads the
 * incisal line from the PHOTOGRAPH in the tooth's own columns and measures the outline's bottom against it). This
 * module does not measure anything, so it cannot disagree with the check about a tooth: it turns the check's verdicts
 * into one sentence, and it prints no row numbers, because a row count on a drawing is a number a reader will take for
 * a clinical size. The numbers stay in the check's own diagnostic.
 */

export type IncisalVerdict = "pass" | "short" | "over" | "no-line";

export type IncisalRow = {
  /** FDI number of the drawn tooth */
  fdi: number;
  verdict: IncisalVerdict;
};

export type IncisalFlag = {
  /** teeth whose outline stops above their own incisal line */
  short: number[];
  /** teeth whose outline runs past it onto the tooth below */
  over: number[];
  /** teeth the check could not measure, because it found no incisal line in their own columns */
  unmeasured: number[];
  /** the sentence for the drawing, or null when every tooth passed */
  text: string | null;
};

const list = (fdis: number[]): string => {
  const n = fdis.map(String);
  if (n.length <= 1) return n[0] ?? "";
  return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
};

export function incisalFlag(rows: IncisalRow[]): IncisalFlag {
  const short = rows.filter((r) => r.verdict === "short").map((r) => r.fdi).sort((a, b) => a - b);
  const over = rows.filter((r) => r.verdict === "over").map((r) => r.fdi).sort((a, b) => a - b);
  const unmeasured = rows.filter((r) => r.verdict === "no-line").map((r) => r.fdi).sort((a, b) => a - b);
  const parts: string[] = [];
  if (short.length) {
    parts.push(
      `${list(short)}: the outline stops short of the incisal edge, so the tip is missing. ` +
        `Redraw ${short.length > 1 ? "those tips" : "that tip"}.`,
    );
  }
  if (over.length) {
    parts.push(
      `${list(over)}: the outline runs past the incisal edge onto the tooth below. ` +
        `Redraw ${over.length > 1 ? "those edges" : "that edge"}.`,
    );
  }
  if (unmeasured.length) {
    parts.push(
      `${list(unmeasured)}: no incisal edge was found in ${unmeasured.length > 1 ? "their" : "its"} own columns, ` +
        `so ${unmeasured.length > 1 ? "these outlines could not be checked" : "this outline could not be checked"}.`,
    );
  }
  return { short, over, unmeasured, text: parts.length ? parts.join(" ") : null };
}

/**
 * A frame-level refusal: the check could not measure ANY tooth on this photograph. That is a normal outcome, not a failed
 * run, and it needs its own sentence because the tooth-level ones would each be a lie about a tooth.
 *
 * The colour case is load-bearing rather than an edge case: without the colour lip test the incisal line moves onto the
 * lip's own edge (13's line goes from rows 384-390 to 424-427 on clinical-sample, so -34 becomes -71) and a tooth with no
 * edge at all starts passing. So a frame whose lip and enamel are close in colour has nothing for the ruler to stand on,
 * and saying so is the honest report. No threshold, no colour value, no row count: a dentist cannot act on any of those.
 */
export type FrameRefusal = "colour" | "small" | "unknown";

export function incisalFrameFlag(reason: FrameRefusal): string {
  if (reason === "colour") {
    return (
      "This frame could not be checked: the lip and the enamel are too close in colour here to tell the tooth edge from " +
      "the lip. A frame with the lip clear of the teeth and even light can be checked."
    );
  }
  if (reason === "small") {
    return (
      "This frame could not be checked: the teeth are too small in it to read a tooth edge row by row. " +
      "A frame taken closer to the teeth can be checked."
    );
  }
  return "This frame could not be checked. A frame with the teeth and the lip both clearly visible, in even light, can be checked.";
}

/**
 * The bridge from the check's own output to the flag's input, so the flag reads the check and nothing else.
 *
 * One tooth per printed line: the FDI number, the incisal line it was measured against (or "no line"), the outline's
 * bottom, the rows it is off by, and the verdict. A frame the check refused prints one NOT RUN line with its reason and
 * no teeth, which is a frame-level outcome, not a set of tooth verdicts.
 */
export function parseCheckOutput(text: string): { rows: IncisalRow[]; refusal: FrameRefusal | null } {
  const rows: IncisalRow[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s+(\d{2})\s+(?:no line|\d+-\d+)\s+(\d+)\s+([+-]?\d+|n\/a)\s+.*\s(pass|FAIL)\s*$/);
    if (!m) continue;
    const [, fdi, , off, verdict] = m;
    if (verdict === "pass") { rows.push({ fdi: Number(fdi), verdict: "pass" }); continue; }
    if (off === "n/a") { rows.push({ fdi: Number(fdi), verdict: "no-line" }); continue; }
    rows.push({ fdi: Number(fdi), verdict: Number(off) < 0 ? "short" : "over" });
  }
  if (rows.length) return { rows, refusal: null };
  if (/NOT RUN \(lip and enamel/.test(text)) return { rows, refusal: "colour" };
  if (/too short for a row-by-row reading|teeth are \d+ px tall/.test(text)) return { rows, refusal: "small" };
  if (/NOT RUN/.test(text)) return { rows, refusal: "unknown" };
  return { rows, refusal: null };
}

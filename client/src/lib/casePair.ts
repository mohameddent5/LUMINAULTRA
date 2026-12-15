/**
 * The case pair: for each case he designs, the source photo and the rendered design of the same frame, at the same pixel
 * dimensions, plus a sidecar that says what the design was and where each tooth's outline and gum margin came from.
 *
 * Why it exists: there are no usable before/after pairs anywhere in his folder, because most "designs" are outlines drawn on the
 * photo rather than a rendered result. Every case he designs from now on becomes a training pair - his patients, his camera, his
 * style - without asking him to do anything but use the app.
 *
 * It writes locally and nothing uploads. The photo is patient data, so the files go to his own device and the case record keeps
 * only the filenames and the sidecar.
 */
import type { AutoDesign } from "./autoDesign";
import { outlineSentence } from "./autoDesign";

export const CASE_PAIR_SCHEMA = 1;

export interface CaseSidecar {
  schema_version: number;
  kind: "lumina-case-pair";
  case_id: string;
  at: string;
  frame: { w: number; h: number };
  files: { photo: string; design: string };
  grade: string | null;
  design: { drawn: number; traced: number; from_proportions: number; margins_measured: number; margins_unmeasured: number } | null;
  teeth: { fdi: number; name: string; side: string; outline: "traced" | "proportions"; margin: string; margin_shift_px: number; sentence: string }[];
}

export function caseId(at: Date, salt: string): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `case-${stamp}-${salt}`;
}

export function buildCaseSidecar(id: string, at: Date, frame: { w: number; h: number }, grade: string | null, d: AutoDesign | null): CaseSidecar {
  const teeth = (d?.teeth ?? []).filter((t) => !t.extra).map((t) => ({
    fdi: t.fdi,
    name: t.name,
    side: t.side,
    outline: (t.draw ? "traced" : "proportions") as "traced" | "proportions",
    margin: t.marginFrom ?? "unmeasured",
    margin_shift_px: Math.round(t.marginShiftPx ?? 0),
    sentence: outlineSentence(t),
  }));
  return {
    schema_version: CASE_PAIR_SCHEMA,
    kind: "lumina-case-pair",
    case_id: id,
    at: at.toISOString(),
    frame,
    files: { photo: `${id}-photo.jpg`, design: `${id}-design.jpg` },
    grade: grade ?? null,
    design: d ? {
      drawn: teeth.length,
      traced: teeth.filter((t) => t.outline === "traced").length,
      from_proportions: teeth.filter((t) => t.outline === "proportions").length,
      margins_measured: teeth.filter((t) => t.margin === "measured").length,
      margins_unmeasured: teeth.filter((t) => t.margin === "unmeasured").length,
    } : null,
    teeth,
  };
}

/** Draw `src` into a canvas of exactly `w` by `h`, padding with black rather than stretching, so a pair is never mismatched. */
export function fitToFrame(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const g = out.getContext("2d")!;
  g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
  const k = Math.min(w / src.width, h / src.height);
  const dw = Math.round(src.width * k), dh = Math.round(src.height * k);
  g.drawImage(src, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
  return out;
}

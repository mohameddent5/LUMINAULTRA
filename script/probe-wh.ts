// Prints what the W/H path returns for three teeth: (a) capped, no traced ratio; (b) uncapped ratio tooth, no traced ratio; (c) real traced ratio.
// Both surfaces (studio's saved entry, RefLinesEditor's label) call whSurface, the same function this calls.
import { resolveFromDesign, whSurface } from "../client/src/lib/resolvedValues";
const rect = (l: number, r: number, t: number, b: number) => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const mk = (fdi: number, l: number, extra: object) => ({ fdi, real: rect(l, l + 30, 0, 40), poly: rect(l, l + 30, 0, 40), widthRel: 1, wh: 1.28, wMm: 8.5, ...extra });
const rv = resolveFromDesign({ design: {
  teeth: [mk(11, 0, { heightFrom: "visible part only (lip covers the neck)" }), mk(21, 40, { heightFrom: "ideal (width / 0.78)" }), mk(12, 80, { heightFrom: "ideal (width / 0.78)" })],
  traced: [{ fdi: 11, wMm: 8.5, wh: null, axisDeg: 2 }, { fdi: 21, wMm: 8.5, wh: null, axisDeg: 2 }, { fdi: 12, wMm: 8.5, wh: 0.84, axisDeg: 2 }],
  widthAnchor: "central_average",
} as never });
const name: Record<number, string> = { 11: "(a) capped, no traced ratio", 21: "(b) uncapped ratio tooth, no traced ratio", 12: "(c) real traced ratio 0.84" };
for (const t of rv.teeth) {
  const w = whSurface(t.wh);
  console.log(`${t.fdi} ${name[t.fdi]}\n   resolver wh: ${JSON.stringify(t.wh)}\n   studio entry: ${w.entry === null ? "no entry written" : `measured["${t.fdi} width / crown height"] = ${w.entry}`}\n   label: ${w.entry === null ? "no ratio, no number to judge" : `ratio ${w.entry}, ${w.colour}${w.checkByEye ? ", check by eye" : ""}`}`);
}

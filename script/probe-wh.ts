// Prints what the W/H path returns for three teeth: (a) capped, no traced ratio; (b) uncapped ratio tooth, no traced ratio; (c) real traced ratio.
// The two consumers are COPIES of their inline code (studio.tsx ~1789 "measured" entries; RefLinesEditor.tsx ~184-188 label), not calls: both are inline in components.
import { resolveFromDesign } from "../client/src/lib/resolvedValues";
const rect = (l: number, r: number, t: number, b: number) => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const mk = (fdi: number, l: number, extra: object) => ({ fdi, real: rect(l, l + 30, 0, 40), poly: rect(l, l + 30, 0, 40), widthRel: 1, wh: 1.28, wMm: 8.5, ...extra });
const rv = resolveFromDesign({ design: {
  teeth: [mk(11, 0, { heightFrom: "visible part only (lip covers the neck)" }), mk(21, 40, { heightFrom: "ideal (width / 0.78)" }), mk(12, 80, { heightFrom: "ideal (width / 0.78)" })],
  traced: [{ fdi: 11, wMm: 8.5, wh: null, axisDeg: 2 }, { fdi: 21, wMm: 8.5, wh: null, axisDeg: 2 }, { fdi: 12, wMm: 8.5, wh: 0.84, axisDeg: 2 }],
  widthAnchor: "central_average",
} as never });
const val = (r: unknown) => (r && typeof r === "object" && "value" in r ? (r as { value: unknown }).value : undefined);
const name: Record<number, string> = { 11: "(a) capped, no traced ratio", 21: "(b) uncapped ratio tooth, no traced ratio", 12: "(c) real traced ratio 0.84" };
for (const t of rv.teeth) {
  const wh = val(t.wh);
  const entry = typeof wh === "number" && Number.isFinite(wh) ? `measured["${t.fdi} width / crown height"] = ${wh}` : "no entry written";
  const whv = "value" in t.wh ? (t.wh as { value: number }).value : null;
  const colour = whv !== null && Math.abs(whv - 0.75) > 0.12 ? "amber #fcd34d" : "slate #e2e8f0";
  const odd = whv !== null && (whv < 0.5 || whv > 1.15);
  console.log(`${t.fdi} ${name[t.fdi]}\n   resolver wh: ${JSON.stringify(t.wh)}\n   studio entry: ${entry}\n   label: ${whv === null ? "no ratio, colour " + colour + " (no number to judge)" : "ratio " + whv + ", colour " + colour + (odd ? ", 'check by eye' shown" : "")}`);
}

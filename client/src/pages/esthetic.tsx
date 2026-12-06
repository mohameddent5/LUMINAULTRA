/**
 * Esthetic analysis workspace.
 *
 * The panel renders from measured spans passed in the query string, so a case can
 * be shown without any patient data being written into the repository:
 *   #/esthetic?w=228,281,282,244&t=152,165,171,94&b=464,485,482,408
 * where w is each tooth's width in pixels left to right, t the measured cervical
 * line and b the measured incisal edge. Without parameters the panel shows a
 * worked example so the layout can be reviewed on its own.
 */
import { useMemo } from "react";
import EstheticPanel, { buildPanel } from "@/components/EstheticPanel";

const EXAMPLE = {
  w: [228, 281, 282, 244],
  t: [152, 165, 171, 94],
  b: [464, 485, 482, 408],
};

function parseList(value: string | null): number[] | null {
  if (!value) return null;
  const parts = value.split(",").map((v) => Number(v.trim()));
  return parts.length && parts.every((v) => Number.isFinite(v)) ? parts : null;
}

export default function Esthetic() {
  const data = useMemo(() => {
    const fromHash = window.location.hash.split("?")[1];
    const params = new URLSearchParams(fromHash ?? window.location.search.replace(/^\?/, ""));
    const w = parseList(params.get("w")) ?? EXAMPLE.w;
    const t = parseList(params.get("t")) ?? EXAMPLE.t;
    const b = parseList(params.get("b")) ?? EXAMPLE.b;
    // The synthetic layout keeps every span clear of the frame border, so the
    // geometric frame cut never fires on a row that was not cut by a photograph.
    // fw= sets the real image width when the caller wants the cut to apply.
    const BASE = 1000;
    // x= carries the real pixel spans ("40:252,252:597,..."), which keeps the
    // distance from the frame border and therefore the geometric cut identical to
    // the standalone render. Without it the synthetic layout is used.
    const real = (params.get("x") ?? "")
      .split(",")
      .map((pair) => pair.split(":").map((v) => Number(v.trim())))
      .filter((pair) => pair.length === 2 && pair.every((v) => Number.isFinite(v)));
    const spans = real.length
      ? real.map(([x0, x1]) => ({ x0, x1 }))
      : w.map((width, i) => ({ x0: BASE + i * 1000, x1: BASE + i * 1000 + width }));
    const syntheticWidth = BASE + (w.length - 1) * 1000 + w[w.length - 1] + BASE;
    const fw = Number(params.get("fw") ?? "");
    const frameWidth = Number.isFinite(fw) && fw > 0 ? fw : syntheticWidth;
    // h=withheld carries a plate whose enamel mask merged, so the panel can say
    // "heights withheld" in words instead of printing a number or a bare n/a.
    const withheld = params.get("h") === "withheld" ? "the enamel mask spans the whole row, so no crown height is printed" : null;
    return buildPanel(spans, t, b, { frameWidth, heightsWithheld: withheld });
  }, []);

  return (
    <div className="min-h-[70vh] w-full bg-[#0f1317] px-6 py-10">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div>
          <h1 style={{ fontSize: 18, fontWeight: 600, color: "#ffffff", background: "transparent" }}>Esthetic analysis</h1>
          <p style={{ marginTop: 6, maxWidth: 640, fontSize: 13, lineHeight: 1.4, color: "rgba(255,255,255,0.55)" }}>
            Every value below is measured from the row, and every millimetre carries the calibration that
            produced it. A row whose input is missing reads n/a with the reason instead of a plausible number.
          </p>
        </div>
        <EstheticPanel data={data} />
      </div>
    </div>
  );
}

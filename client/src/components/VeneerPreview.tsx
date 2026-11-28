import { useEffect, useMemo, useRef, useState } from "react";
import { autoDesign } from "@/lib/autoDesign";
import type { ScreenInput } from "@/lib/screening";
import { SHADES, renderVeneer, cropOf } from "@/lib/veneerSim";

/** Illustrative simulation of the proposed design with a chosen shade. Not a treatment promise. */
export function VeneerPreview({ calMm, src, input, muted, card }: { calMm?: number; src: HTMLCanvasElement; input: ScreenInput; muted: string; card: string }) {
  const d = useMemo(() => autoDesign(input, src, calMm), [input.teeth, input.face, input.region.x0, input.region.y0, src, calMm]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shade, setShade] = useState("a2");
  const [pos, setPos] = useState(50);
  const [reshape, setReshape] = useState(true);
  const before = useRef<HTMLCanvasElement>(null), after = useRef<HTMLCanvasElement>(null);
  const rgb = SHADES.find((s) => s.id === shade)!.rgb;
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    if (!d || !before.current || !after.current) return;
    const t0 = performance.now();
    const { sx, sy, sw, sh, scale } = cropOf(d, src);
    const b = before.current; b.width = Math.round(sw * scale); b.height = Math.round(sh * scale);
    b.getContext("2d")!.drawImage(src, sx, sy, sw, sh, 0, 0, b.width, b.height);
    renderVeneer(after.current, src, d, rgb, 0.7, reshape);
    setMs(Math.round(performance.now() - t0));
  }, [d, src, rgb, reshape]);
  if (!d) return <section className={card} data-testid="veneer-preview"><h3 className="text-xl font-semibold">Preview (illustrative)</h3><p className={muted}>Fewer than 3 upper teeth were found, so no preview was drawn.</p></section>;
  const exportPng = () => {
    const a = before.current, b = after.current; if (!a || !b) return;
    const cap = Math.max(26, Math.round(a.width / 18)), foot = Math.round(cap * 1.7);
    const c = document.createElement("canvas"); c.width = a.width * 2 + 12; c.height = a.height + cap + foot;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(a, 0, cap); g.drawImage(b, a.width + 12, cap);
    g.fillStyle = "#0f172a"; g.font = `600 ${Math.round(cap * 0.6)}px sans-serif`; g.textAlign = "center";
    g.fillText("Before", a.width / 2, cap * 0.7); g.fillText(`Illustrative simulation (shade ${SHADES.find((s) => s.id === shade)!.name})`, a.width + 12 + a.width / 2, cap * 0.7);
    g.font = `${Math.round(cap * 0.5)}px sans-serif`;
    g.fillText("Illustrative simulation, not a treatment promise. Real results depend on the clinical plan and materials.", c.width / 2, cap + a.height + cap * 0.85);
    g.fillText("Shade colours are approximate on-screen colours, not a calibrated shade match.", c.width / 2, cap + a.height + cap * 1.5);
    const l = document.createElement("a"); l.download = "smile-preview.png"; l.href = c.toDataURL("image/png"); l.click();
  };
  return (
    <section className={card} data-testid="veneer-preview">
      <h3 className="text-xl font-semibold">Preview (illustrative simulation)</h3>
      <p className="text-base font-semibold" data-testid="veneer-label">Illustrative simulation, not a treatment promise.</p>
      <p className={`${muted} text-sm`}>The visible teeth inside the proposed design are recoloured with the chosen shade; the light and shadow of the photo are kept. {reshape ? "Shape trial: where the proposed outline is wider or longer than the visible tooth, the tooth is extended into the dark mouth only. The edge near the gum is lengthened by at most about 1.5 mm with a soft feathered blend (the mm is an estimate); lip is never redrawn. " : "Colour only: tooth length and width are not changed. "}Drag the slider to compare.</p>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Shade">
        {SHADES.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={shade === s.id} data-testid={`shade-${s.id}`} onClick={() => setShade(s.id)}
            className={`min-h-[44px] px-3 rounded-full border text-base flex items-center gap-2 ${shade === s.id ? "border-sky-400 bg-sky-900/40" : "border-white/30"}`}>
            <span className="inline-block w-5 h-5 rounded-full border border-white/40" style={{ background: `rgb(${s.rgb.join(",")})` }} />{s.name}
          </button>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap" role="radiogroup" aria-label="Preview type">
        {([[false, "Colour only"], [true, "Colour and shape (trial)"]] as const).map(([v, l]) => (
          <button key={l} type="button" role="radio" aria-checked={reshape === v} data-testid={reshape === v ? "mode-active" : "mode-other"} onClick={() => setReshape(v)}
            className={`min-h-[44px] px-3 rounded-full border text-base ${reshape === v ? "border-sky-400 bg-sky-900/40" : "border-white/30"}`}>{l}</button>
        ))}
      </div>
      <div className="relative mt-2 max-w-full select-none" data-testid="veneer-compare">
        <canvas ref={before} className="w-full h-auto rounded block" />
        <canvas ref={after} className="w-full h-auto rounded block absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} data-testid="veneer-after" />
        <div className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none" style={{ left: `${pos}%` }} />
        <span className="absolute left-2 top-2 text-xs px-2 py-0.5 rounded bg-black/60 text-white">Before</span>
        <span className="absolute right-2 top-2 text-xs px-2 py-0.5 rounded bg-black/60 text-white">Illustrative</span>
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} className="w-full min-h-[44px]" aria-label="Before and after slider" data-testid="veneer-slider" />
      <div className="flex gap-2 items-center flex-wrap">
        <button type="button" className="px-3 py-1 rounded border min-h-[44px]" data-testid="veneer-png" onClick={exportPng}>Save before and after (PNG)</button>
        <span className={`${muted} text-sm`}>{ms !== null ? `Drawn in ${ms} ms.` : ""} Shade colours are approximate on-screen colours, not a calibrated shade match. {reshape ? "Shape changes are capped: into the mouth opening, and at most about 1.5 mm (estimated) over the gum edge, feathered." : "Only colour changes; shape, gum and lip are as photographed."}</span>
      </div>
    </section>
  );
}

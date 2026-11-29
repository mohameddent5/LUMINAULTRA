import { useEffect, useMemo, useRef } from "react";
import { autoDesign, RATIO_SETS, type RatioSetId } from "@/lib/autoDesign";
import type { ScreenInput } from "@/lib/screening";
import { drawDesignOverlay } from "@/lib/designDraw";
import { designSvg } from "@/lib/designExport";

/** Automatic proposed design next to the untouched photo. Estimated from ratios; not a finished treatment plan. */
export function ProposedDesign({ ratioSet = "red75", calMm, src, input, flags, muted, card }: { ratioSet?: RatioSetId; calMm?: number; src: HTMLCanvasElement; input: ScreenInput; flags: string[]; muted: string; card: string }) {
  const d = useMemo(() => autoDesign(input, src, calMm, ratioSet), [input.teeth, input.face, input.region.x0, input.region.y0, src, calMm, ratioSet]); // eslint-disable-line react-hooks/exhaustive-deps
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!d || !a.current || !b.current) return;
    const bb = d.bbox, w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
    const padX = w * 0.35, padY = h * 0.6;
    const sx = Math.max(0, bb.x0 - padX), sy = Math.max(0, bb.y0 - padY);
    const sw = Math.min(src.width - sx, w + 2 * padX), sh = Math.min(src.height - sy, h + 2 * padY);
    const scale = Math.min(2.2, 560 / sw);
    for (const [c, after] of [[a.current, false], [b.current, true]] as const) {
      c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
      const g = c.getContext("2d")!;
      g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
      if (!after) continue;
      g.save(); g.scale(scale, scale); g.translate(-sx, -sy);
      drawDesignOverlay(g, d, sw, sh, Math.max(1.1, sw / 360));
      g.restore();
    }
  }, [d, src]);
  if (!d) return <section className={card} data-testid="proposed-design"><h3 className="text-xl font-semibold">Proposed design (automatic)</h3><p className={muted}>Fewer than 3 upper teeth were found, so no design was drawn. Retake with the upper front teeth in frame.</p></section>;
  return (
    <section className={card} data-testid="proposed-design">
      <h3 className="text-xl font-semibold">Proposed design (automatic, for the dentist)</h3>
      <p className={muted}>Left: the photo as taken. Right: an idealized proposal built from a few anchors, not a trace and not a simulated result. Ratios first; every mm is an estimate.</p>
      <details className={`${muted} text-sm`} data-testid="design-how">
        <summary className="cursor-pointer min-h-[44px] flex items-center underline">How this was made and its limits</summary>
        <p className="mt-1">Left: the photo as taken. Right: an idealized proposal, not a trace. It is generated from a few anchors (midline, incisal plane, smile width, lower lip curve) and teaching norms: symmetric teeth, central width 1 : lateral {RATIO_SETS[ratioSet].r[1]} : canine {RATIO_SETS[ratioSet].r[0]}, central W/H 78%, centrals and canines at the same gingival level, laterals about 1 mm more incisal, incisal curve following the lower lip, fixed gum scallop. Labels on each tooth: crown height mm, width mm, width relative to the central. {d.scaleTag === "calibrated" ? `mm values use the central width you entered (${calMm} mm) and are only as good as that number and the rough tooth boxes (about 15%). ` : <>All mm values are estimated and uncalibrated: they use the {d.scaleTag} scale (literature estimate about plus or minus {d.scaleErrPct}%, from facial dimensions on standardized frontal photos, not tooth or gum length from a phone). Read the ratios (width to height, proportions to the central) first; mm is secondary. Enter a caliper width above to calibrate (known-size calibration is the validated route, PMC8122989). </>}Side-tooth (lateral and canine) mm in the tracing are likely underestimated by arch curvature; the design widths here come from the proportion rule, not from those measurements. Measured values are in the Tracing and Report tabs; the list below compares the tracing with this ideal.</p>
      </details>
      <div className="grid gap-3 mt-2 md:grid-cols-2">
        <figure><canvas ref={a} className="w-full h-auto rounded" data-testid="design-before" /><figcaption className={muted}>Before (photo)</figcaption></figure>
        <figure><canvas ref={b} className="w-full h-auto rounded" data-testid="design-after" /><figcaption className={muted}>Proposed (estimated outlines, not a simulated result). Numbers above the gum line are tooth widths in mm (estimated). White = proposed outlines, pink = proposed gum line, green = fitted real incisal curve, yellow dashed = lip-parallel ideal (Sarver 2001). Width ratio to the central: lateral {RATIO_SETS[ratioSet].r[1]}, canine {RATIO_SETS[ratioSet].r[0]} ({RATIO_SETS[ratioSet].label}).</figcaption></figure>
      </div>
      <div className="mt-2" data-testid="design-corrections">
        <details open={d.corrections.length > 0 && d.corrections.length <= 4}><summary className="cursor-pointer min-h-[44px] flex items-center font-semibold" data-testid="corrections-summary">Proposed corrections (tracing to ideal): {d.corrections.length ? `${d.corrections.length} listed, each within the rough-box error, confirm by eye` : "none above the measurement error"}</summary>
        {d.corrections.length ? <ul className={`${muted} list-disc pl-5`}>{d.corrections.map((c) => <li key={c}>{c}</li>)}</ul> : <p className={muted}>No width or crown length differs from the ideal by more than the measurement error, or no gum margin was found to compare lengths.</p>}
        <p className={muted}>Only differences above half the scale error are listed. Each comes from a rough tooth box (about plus or minus 15%) and the gum colour step, so confirm each by eye before acting.{d.scaleTag === "assumed" ? " The scale here is assumed (a central incisor of 8.5 mm), so every mm figure is the traced ratio to the central width, not a measured length. A large length change usually means short visible crowns (gum covering them) or a gum step the finder placed wrongly; it is a prompt to look, not a plan." : ""}</p>
      </details>
      </div>
      <div className="flex gap-2 mt-2">
        <button type="button" className="px-3 py-1 rounded border" data-testid="export-png" onClick={() => { const c = b.current; if (!c) return; const l = document.createElement("a"); l.download = "dsd-proposed.png"; l.href = c.toDataURL("image/png"); l.click(); }}>Save PNG (proposed)</button>
        <button type="button" className="px-3 py-1 rounded border" data-testid="export-svg" onClick={() => { const l = document.createElement("a"); l.download = "dsd-outline.svg"; l.href = URL.createObjectURL(new Blob([designSvg(d, d.mmPerPx, d.scaleTag)], { type: "image/svg+xml" })); l.click(); }}>Save outline (SVG)</button>
      </div>
      <ul className={`${muted} list-disc pl-5 mt-2`}>
        <li data-testid="design-source">{d.basis.fitted} of 6 teeth were detected and compared with the ideal; {d.basis.ratio} were not found (ideal drawn anyway). Anchor: {d.basis.width}. Incisal curve: {d.basis.arc}.</li>
                <li>Midline: {d.basis.midline}. Incisal plane: {d.basis.plane}. Size: {d.basis.span} ({d.basis.nUsed} teeth used).</li>
        <li>Norms used (teaching choices, not measured on this patient): widths: {RATIO_SETS[ratioSet].label}. Basis: {RATIO_SETS[ratioSet].basis} Central W/H 78% (goal range 75 to 80%, PMC3010027), laterals 1 mm more incisal than the centrals and canines, gum scallop depth fixed at 22% of a central height. Detected tooth boxes are rough (plus or minus 15%).</li>
        {flags.map((f) => <li key={f}>Flag: {f}</li>)}
      </ul>
    </section>
  );
}

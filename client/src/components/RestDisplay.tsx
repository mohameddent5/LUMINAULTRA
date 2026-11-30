import { useState } from "react";
import { restDisplay, type ScreenInput } from "@/lib/screening";

/** Optional second photo: lips relaxed, teeth just visible. Gives incisor display at rest in mm. Informational only. Not tested on a live camera. */
export function RestDisplay({ analyze, muted, card }: { analyze: (f: File) => Promise<ScreenInput | null>; muted: string; card: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const [res, setRes] = useState<ReturnType<typeof restDisplay>>(null);
  return (
    <section className={card} data-testid="rest-display">
      <h3 className="text-xl font-semibold">Incisor display at rest (optional second photo)</h3>
      <p className={muted}>Take a second photo with the lips relaxed and the teeth just parted. Photo only, no camera needed. Shown in pixels; millimetres need a caliper calibration on a smile photo first.</p>
      <input type="file" accept="image/*" data-testid="rest-input" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
        setState("busy");
        try { const inp = await analyze(f); const r = inp ? restDisplay(inp) : null; setRes(r); setState(r ? "done" : "fail"); } catch { setState("fail"); }
      }} />
      {state === "busy" && <p className={muted}>Reading the photo...</p>}
      {state === "fail" && <p className={muted} role="alert">Could not read a face and upper front teeth in that photo. Retake with the whole face and the teeth just showing.</p>}
      {state === "done" && res && (
        <div data-testid="rest-result">
          <p className="text-lg">{res.mm === null ? (res.text || "Not measurable") : res.mm === 0 && res.errPct === 0 ? "No incisor visible (0)" : `${res.mm.toFixed(1)} mm`} <span className={muted}>{res.mm === null || res.errPct === 0 ? "" : `(estimated, plus or minus ${res.errPct}% scale error plus box error)`}</span></p>
          {res.mm !== null && res.text ? <p className={muted}>{res.text}.</p> : null}
          <p className={muted}>Reference only, no flag: averages are 1.9 mm in men and 3.4 mm in women, and the display falls with age (Vig and Brundo, summarised in JCO 2005, https://www.jco-online.com/archive/2005/03/155-overview-the-eight-components-of-a-balanced-smile/). The lower edge of the central boxes can include shadow, so confirm by eye. Not tested on a live camera.</p>
        </div>
      )}
    </section>
  );
}

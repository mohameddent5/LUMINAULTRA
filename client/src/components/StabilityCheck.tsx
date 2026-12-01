import { useEffect, useState } from "react";
import { runStability, stabilityNote, type StabilityResult, type StabilityRead } from "@/lib/stability";
import { spreadVerdict, rangeOf, budgetLines } from "@/lib/repeatBudget";

/** Optional, slower check: re-reads the photo under four small changes and says whether the tooth count holds. */
export function StabilityCheck({ src, originalCount, read, originalCant, caseKey, muted, onResult }: { src: HTMLCanvasElement | null; originalCount: number; read: (c: HTMLCanvasElement) => Promise<StabilityRead>; originalCant?: number | null; caseKey: string; muted: string; onResult?: (r: StabilityResult | null) => void }) {
  const [res, setRes] = useState<StabilityResult | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => { setRes(null); setBusy(null); onResult?.(null); }, [caseKey]);
  const go = async () => {
    if (!src || busy) return;
    setBusy({ done: 0, total: 4 });
    try { const r = await runStability(src, originalCount, read, (done, total) => setBusy({ done, total }), originalCant); setRes(r); onResult?.(r); }
    finally { setBusy(null); }
  };
  return (
    <div className="space-y-1" data-testid="stability">
      <button type="button" className="underline text-base min-h-[44px] disabled:opacity-50" onClick={go} disabled={!src || !!busy} data-testid="stability-run">
        {busy ? `Checking stability ${busy.done} of ${busy.total}...` : "Check agreement between re-reads (slower, 4 extra reads)"}
      </button>
      {res && (
        <p className={`text-base ${res.stable ? muted : "text-amber-600"}`} data-testid="stability-result">{stabilityNote(res)}</p>
      )}
      {res && res.cants && (() => { const v = spreadVerdict("cant", rangeOf(res.cants!)); return <p className={`text-base ${v.ok ? muted : "text-amber-600"}`} data-testid="stability-cant">{v.text}</p>; })()}
      <details className={`${muted} text-base`} data-testid="repeat-budget">
        <summary className="cursor-pointer min-h-[44px] flex items-center underline">Repeatability budget per metric (measured on the dev photos)</summary>
        <ul className="list-disc pl-5 space-y-1">{budgetLines().map((l) => <li key={l}>{l}</li>)}
          <li>Measured by re-reading the same photo under brightness, blur and noise changes only. Other phones, head poses and accuracy were not tested.</li></ul>
      </details>
    </div>
  );
}

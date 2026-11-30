import { useEffect, useState } from "react";
import { runStability, stabilityNote, type StabilityResult } from "@/lib/stability";

/** Optional, slower check: re-reads the photo under four small changes and says whether the tooth count holds. */
export function StabilityCheck({ src, originalCount, read, caseKey, muted }: { src: HTMLCanvasElement | null; originalCount: number; read: (c: HTMLCanvasElement) => Promise<number | null>; caseKey: string; muted: string }) {
  const [res, setRes] = useState<StabilityResult | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => { setRes(null); setBusy(null); }, [caseKey]);
  const go = async () => {
    if (!src || busy) return;
    setBusy({ done: 0, total: 4 });
    try { setRes(await runStability(src, originalCount, read, (done, total) => setBusy({ done, total }))); }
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
    </div>
  );
}

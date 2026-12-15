/**
 * The dentist's review of the proposal, on the Design step. Four explicit verdicts per tooth, and one "accept all" that
 * names the teeth it covers. Nothing here infers a verdict: an untouched tooth stays unreviewed, and a tooth the design
 * did not display can only be marked cannot_judge by hand.
 */
import { useState } from "react";
import { approveAll, approveAllPlan, markCannotJudge, REVIEW_REGIONS, DATA_ORIGINS, type ReviewMap, type ReviewRegion, type DataOrigin } from "@/lib/review";

export interface ReviewPanelTooth { fdi: number; label: string; displayed: boolean; lowConfidence?: string; /** why this tooth has no ideal outline drawn, when it has none */ idealNote?: string; /** fingerprint of the outline on screen now, so an acceptance binds to the outline he actually saw */ sig?: string; /** the traced top and the proportional top disagree too far to adopt either: the tooth says so here */ traceNote?: string }

const VERDICTS = [
  { id: "accept_unchanged", label: "Accept as is" },
  { id: "minor_touchup", label: "Minor touch-up" },
  { id: "redraw", label: "Redraw" },
  { id: "cannot_judge", label: "Can't judge" },
] as const;

export function ReviewPanel(props: {
  teeth: ReviewPanelTooth[];
  reviews: ReviewMap;
  onChange: (next: ReviewMap) => void;
  target: string;
  muted: string;
  card: string;
  dataOrigin: DataOrigin;
  onDataOrigin: (v: DataOrigin) => void;
  proposalChanged?: boolean;
  /** verdicts kept on this device under another design's identity: shown, never applied here */
  keptElsewhere?: number;
  /** verdicts saved before designs were fingerprinted: kept, never applied to any design */
  unattached?: number;
  onClear?: () => void;
}) {
  const { teeth, reviews, onChange, target, muted, card, dataOrigin, onDataOrigin, proposalChanged, keptElsewhere, unattached, onClear } = props;
  // removing local work takes two clicks: the first arms it and says what will go, the second removes it
  const [clearArmed, setClearArmed] = useState(false);
  const at = () => new Date().toISOString();
  const plan = approveAllPlan(teeth.map((t) => ({ fdi: t.fdi, displayed: t.displayed, lowConfidence: !!t.lowConfidence, excludedReason: "the design did not display this tooth" })));
  const set = (fdi: number, verdict: (typeof VERDICTS)[number]["id"]) => {
    const cur = reviews[fdi];
    const tooth = teeth.find((x) => x.fdi === fdi);
    onChange({ ...reviews, [fdi]: { verdict, target, regions: verdict === "minor_touchup" || verdict === "redraw" ? (cur?.regions ?? []) : [], effort: { edit_actions: cur?.effort.edit_actions ?? 0 }, at: at(), ...(verdict === "accept_unchanged" && tooth?.sig ? { accepted_sig: tooth.sig } : {}) } });
  };
  const toggleRegion = (fdi: number, region: ReviewRegion) => {
    const cur = reviews[fdi];
    if (!cur) return;
    const regions = cur.regions.includes(region) ? cur.regions.filter((r) => r !== region) : [...cur.regions, region];
    onChange({ ...reviews, [fdi]: { ...cur, regions, at: at() } });
  };
  const reviewed = Object.keys(reviews).length;
  return (
    <section className={`${card} space-y-3`} data-testid="review-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-semibold">Your review</h3>
        <span className={`text-sm ${muted}`} data-testid="review-count">{reviewed} of {teeth.length} reviewed</span>
      </div>
      <p className={`text-sm ${muted}`}>
        This is what the record keeps: what you decided, per tooth. A tooth you leave alone is recorded as not reviewed, never as approved.
      </p>
      <p className={`text-xs ${muted}`} data-testid="review-persistence-note">
        Kept in this browser with this case until you clear it here: leaving the step and coming back brings your review back, and after a reload you select the same photo again to get it. Clearing removes every design saved for this case in this browser, not only the one on screen, and it removes nothing from another patient's case. It does not delete any case file you have already exported. It is not saved to an account, and another browser or device starts empty.
      </p>
      <label className={`flex flex-wrap items-center gap-2 text-xs ${muted}`} data-testid="data-origin">
        This case is:
        <select value={dataOrigin} onChange={(e) => onDataOrigin(e.target.value as DataOrigin)} className="rounded border border-white/30 bg-transparent px-2 py-1 text-xs" data-testid="data-origin-select">
          {DATA_ORIGINS.map((o) => (
            <option key={o} value={o} className="text-black">
              {o === "unspecified" ? "not stated (default)" : o === "clinical" ? "a patient (clinical)" : "a test fixture, not a patient"}
            </option>
          ))}
        </select>
        <span data-testid="data-origin-note">Only you can say this. The app never decides from the photo.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {onClear && (
          <button
            type="button"
            data-testid="review-clear"
            className={`rounded-lg border px-3 py-2 text-sm ${clearArmed ? "border-red-400 bg-red-500/20 font-semibold" : "border-white/30"}`}
            onClick={() => {
              if (!clearArmed) { setClearArmed(true); return; }
              setClearArmed(false);
              onClear();
            }}
          >
            {clearArmed ? "Click again to remove every saved review and retrace for this case from this browser. Exported files are not touched" : "Clear every saved review and retrace for this case on this device"}
          </button>
        )}
        <button type="button" data-testid="review-accept-all" className="rounded-lg border border-white/30 px-3 py-2 text-sm"
          onClick={() => onChange(approveAll(reviews, plan, at(), target))}>
          Accept all {plan.covered.length} eligible {plan.covered.length === 1 ? "tooth" : "teeth"}
        </button>
        {plan.excluded.length > 0 && (
          <span className={`text-sm ${muted}`} data-testid="review-excluded">
            {plan.excluded.length} left out ({plan.excluded.map((x) => x.fdi).join(", ")}): {plan.excluded.some((x) => /low confidence/.test(x.reason)) ? "low confidence or not displayed" : "not displayed"}. They stay unreviewed unless you choose a verdict
          </span>
        )}
      </div>
      {proposalChanged && (
        <p className="rounded-lg border border-amber-300 bg-amber-100 p-2 text-xs text-black" data-testid="review-proposal-changed">
          This is a different design from the one a review was saved against. {keptElsewhere ? `${keptElsewhere} earlier ${keptElsewhere === 1 ? "verdict" : "verdicts"} and the retrace are` : "The earlier verdicts and retrace are"} kept on this device, are not applied to this design, and are not exported with it. They come back if this case returns to that design.
        </p>
      )}
      {!proposalChanged && !!keptElsewhere && (
        <p className={`text-xs ${muted}`} data-testid="review-kept-elsewhere">
          {keptElsewhere} {keptElsewhere === 1 ? "verdict is" : "verdicts are"} saved on this device against a different design of this case. They are not applied here and not exported with this design; they come back if that design is on screen again.
        </p>
      )}
      {!!unattached && (
        <p className="rounded-lg border border-amber-300 bg-amber-100 p-2 text-xs text-black" data-testid="review-unattached">
          A review saved before designs were fingerprinted is kept on this device and is not applied to this design.
        </p>
      )}
      <ul className="space-y-2">
        {teeth.map((t) => {
          const r = reviews[t.fdi];
          return (
            <li key={t.fdi} className="rounded-lg border border-white/15 p-2" data-testid={`review-row-${t.fdi}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{t.label}</span>
                {!t.displayed && <span className={`text-xs ${muted}`}>not displayed</span>}
                {t.lowConfidence && <span className="text-xs rounded bg-amber-200/80 px-2 py-0.5 text-black" data-testid={`review-low-${t.fdi}`}>app: low confidence</span>}
                <span className="grow" />
                {VERDICTS.map((v) => (
                  <button key={v.id} type="button" data-testid={`review-${v.id}-${t.fdi}`}
                    aria-pressed={r?.verdict === v.id}
                    className={`rounded-md px-2 py-1 text-sm border-2 ${r?.verdict === v.id ? "bg-emerald-400 text-black border-emerald-200 font-semibold" : "border-white/30"}`}
                    onClick={() => (v.id === "cannot_judge" ? onChange(markCannotJudge(reviews, t.fdi, at(), target)) : set(t.fdi, v.id))}>
                    {v.label}
                  </button>
                ))}
              </div>
              {t.idealNote && <p className={`mt-1 text-xs ${muted}`} data-testid={`review-ideal-${t.fdi}`}>{t.idealNote}</p>}
              {/* Neither number wins when the trace and the proportion disagree: the height stays at the proportion and the
                  tooth says so, here and in the export, rather than being reshaped on trust in a trace that sits low. */}
              {t.traceNote && <p className="mt-1 text-xs text-amber-300" data-testid={`review-trace-${t.fdi}`}>{t.traceNote}</p>}
              {/* An acceptance binds to the outline he saw. If the design moved under it, he is told here, in the review,
                  and the accept button is there to confirm the new outline. The verdict is never silently dropped. */}
              {t.sig && r?.verdict === "accept_unchanged" && r.accepted_sig && r.accepted_sig !== t.sig && (
                <p className="mt-1 text-xs text-amber-400" data-testid={`review-stale-${t.fdi}`}>The outline changed after you accepted it: accept it again.</p>
              )}
              {r && (r.verdict === "minor_touchup" || r.verdict === "redraw") && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className={`text-xs ${muted}`}>What needed correcting:</span>
                  {REVIEW_REGIONS.map((g) => (
                    <label key={g} className="flex items-center gap-1 text-xs">
                      <input type="checkbox" checked={r.regions.includes(g)} onChange={() => toggleRegion(t.fdi, g)} data-testid={`review-region-${g}-${t.fdi}`} />
                      {g.replace("_", " ")}
                    </label>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

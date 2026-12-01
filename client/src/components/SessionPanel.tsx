import { useState } from "react";
import { shotPlan, shotInstruction, reportLines, toCsv, subjectCode, DEFAULT_LIGHTS, type Shot, type ShotSpec, type ShotReading } from "@/lib/sessionReport";

/**
 * Guided capture session (M12.1 workaround). The plan is the clinic protocol's shot list: each phone, each light,
 * each head turn. Every shot goes through the locked guided camera, so the conditions are held as close as the
 * guide can hold them, and the reading is recorded against the shot it was taken for. At the end the panel shows
 * the repeatability report for this one mouth and offers the CSV for script/agreement-stats.mjs.
 *
 * It reports spread, never accuracy, and one mouth gives within-subject repeatability only.
 */
export function SessionPanel({ reading, onShoot, onClose }: {
  /** The reading of the photo currently on the results screen, or null when there is none. */
  reading: ShotReading | null;
  /** Tell the studio which shot the camera is being opened for, or null to close it. */
  onShoot: (spec: ShotSpec | null, subject: string) => void;
  onClose: () => void;
}) {
  const [subject, setSubject] = useState(subjectCode(1));
  const [phones, setPhones] = useState("Phone A");
  const [lights, setLights] = useState(DEFAULT_LIGHTS.join(", "));
  const [plan, setPlan] = useState<ShotSpec[] | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const next = plan?.find((p) => !shots.some((s) => s.id === p.id && s.reading));

  const start = () => {
    const p = shotPlan(subject.trim() || subjectCode(1), phones.split(",").map((x) => x.trim()).filter(Boolean), lights.split(",").map((x) => x.trim()).filter(Boolean));
    setPlan(p); setShots(p.map((s) => ({ ...s, reading: null }))); setAwaiting(null); setDone(false);
  };
  const record = () => {
    if (!awaiting || !reading) return;
    setShots((ss) => ss.map((s) => (s.id === awaiting ? { ...s, reading } : s)));
    setAwaiting(null);
    onShoot(null, subject);
  };
  const csv = () => {
    const text = toCsv(subject.trim() || "S01", shots);
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${(subject.trim() || "S01").replace(/[^A-Za-z0-9_-]/g, "")}_repeatability.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="session-panel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Guided session</h2>
          <p className="text-sm text-white/60">Shoot the same mouth under a planned set of conditions. Every shot goes through the locked camera, and the report says how much each measurement moved for this mouth.</p>
        </div>
        <button type="button" className="rounded-full border border-white/20 px-3 py-1.5 text-sm" onClick={() => { onShoot(null, subject); onClose(); }}>Close</button>
      </div>

      {!plan && (
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-sm">Subject code<input className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-600 px-2 py-1.5" value={subject} onChange={(e) => setSubject(e.target.value)} data-testid="session-subject" /></label>
          <label className="text-sm">Phones (comma separated)<input className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-600 px-2 py-1.5" value={phones} onChange={(e) => setPhones(e.target.value)} data-testid="session-phones" /></label>
          <label className="text-sm">Lights (comma separated)<input className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-600 px-2 py-1.5" value={lights} onChange={(e) => setLights(e.target.value)} data-testid="session-lights" /></label>
          <button type="button" className="sm:col-span-3 rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-black" onClick={start} data-testid="session-start">Start the session</button>
          <p className="sm:col-span-3 text-xs text-white/45">Each shot is one phone, one light and one head turn (straight on, about 10 degrees left, about 10 degrees right). The head turns are what let the report tell a real difference from a change of angle.</p>
        </div>
      )}

      {plan && !done && (
        <>
          <p className="text-sm text-white/70" data-testid="session-progress">
            {shots.filter((s) => s.reading).length} of {shots.length} shots recorded.
          </p>
          {next ? (
            <div className="rounded-xl bg-white/5 p-3 space-y-2">
              <p className="text-sm font-semibold" data-testid="session-next">Next: {next.name}</p>
              <p className="text-sm text-white/70">{shotInstruction(next)}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded-xl bg-cyan-400 px-4 py-2.5 font-semibold text-black" onClick={() => { setAwaiting(next.id); onShoot(next, subject); }} data-testid="session-shoot">Open the guided camera for this shot</button>
                {awaiting === next.id && reading && (
                  <button type="button" className="rounded-xl border border-cyan-300 px-4 py-2.5 font-semibold" onClick={record} data-testid="session-record">Record this reading for {next.name}</button>
                )}
                {awaiting === next.id && !reading && <span className="self-center text-sm text-white/50">Take the photo, then record the reading here.</span>}
              </div>
            </div>
          ) : (
            <button type="button" className="rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-black" onClick={() => { setDone(true); onShoot(null, subject); }} data-testid="session-finish">Finish and show the report</button>
          )}
          <div className="max-h-48 overflow-auto text-xs">
            {shots.map((s) => (
              <div key={s.id} className="flex justify-between gap-3 border-b border-white/5 py-1">
                <span className="text-white/60">{s.name}</span>
                <span className={s.reading ? "text-emerald-300" : "text-white/35"}>{s.reading ? (s.reading.refused ? "refused" : `count ${s.reading.count ?? "-"}, cant ${s.reading.cant ?? "-"}, midline ${s.reading.midline ?? "-"}`) : "not shot"}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {plan && done && (
        <div className="space-y-2" data-testid="session-report">
          <ul className="space-y-1 text-sm">
            {reportLines(shots).map((l, i) => <li key={i} className="text-white/80">{l}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm" onClick={csv} data-testid="session-csv">Download the CSV</button>
            <button type="button" className="rounded-xl border border-white/20 px-4 py-2.5 text-sm" onClick={() => { setPlan(null); setShots([]); setDone(false); }}>New session</button>
          </div>
          <p className="text-xs text-white/45">One mouth gives within-subject repeatability only: how much the same measurement moved when the phone, the light or the head turn changed. It says nothing about accuracy, and a clinical repeatability figure needs 3 or more subjects in the CSV.</p>
        </div>
      )}
    </div>
  );
}

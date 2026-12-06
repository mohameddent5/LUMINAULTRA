import { useEffect, useMemo, useRef, useState } from "react";
import specRaw from "../../../shared/design-page-wide-frame.json?raw";
import { candidateBoundaries, incisalPresence, strokeMasks } from "../lib/frameStrokes";
import { inPublishedRange, proposesChange, PROFILE, type Subset } from "../lib/shapeSelect";
import type { ShapeReply } from "../lib/shapeWorker";

/**
 * The design page, read only. It renders the numbers a measurement run produced from the clinician's own boundary
 * strokes and states the two limits of the method beside them. It draws no photograph: the frame is patient data
 * and never enters the repository, so this view carries the measurement and not the image.
 *
 * The legend is one line with the detail behind a tap, because this is read on a phone.
 */

type Tooth = {
  name: string;
  width_mm: number;
  papers_mm: number;
  delta_mm: number | null;
  lower_bound: boolean;
  in_papers_range: boolean;
  increment_mm: number | null;
  increment_flagged: boolean;
  proposed_mm: number | null;
};

type Spec = {
  frame_label: string;
  k_px_per_mm: number;
  profile_mm: number[];
  teeth: Tooth[];
  photo_stored: boolean;
  limits: { title: string; body: string }[];
  proposal: { profile_mm: number[]; rule: string; n_proposed: number; note: string };
  source: string;
  fixture_note: string;
  provisional: { fit_residual_mm: number; threshold_set: boolean; note: string; basis: string; what_to_do: string };
};

const spec = JSON.parse(specRaw) as Spec;

function widthLabel(t: Tooth): string {
  return t.lower_bound ? `${t.width_mm.toFixed(1)} or more` : t.width_mm.toFixed(1);
}

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;

/** What the browser read off a frame the user loaded: numbers only, the pixels are discarded with the canvas. */
type LoadedFrame = {
  label: string;
  width: number;
  height: number;
  candidates: number[];
  contactClusters: number;
  fillsAdded: number;
  gapPx: number;
  incisal: boolean[];
};

type Search = { busy: boolean; reply: ShapeReply | null; error: string | null };

function incrementLabel(t: Tooth): string {
  if (t.increment_mm === null) return "not readable";
  return `${t.increment_mm > 0 ? "+" : ""}${t.increment_mm.toFixed(1)} mm${t.increment_flagged ? "*" : ""}`;
}

/**
 * Measure a frame the user loads, in the browser. The photograph is decoded into a canvas in this tab, read for the
 * clinician's strokes, and dropped: no upload, no server, no stored image. The search runs in a worker because the
 * pruned walk on a wide frame is millions of branches.
 *
 * The four states are distinct on purpose. No strokes found is not the same as too few boundaries, which is not the
 * same as no arrangement fitting the papers' table, and none of them is a measurement.
 */
function FramePanel() {
  const [frame, setFrame] = useState<LoadedFrame | null>(null);
  const [search, setSearch] = useState<Search>({ busy: false, reply: null, error: null });
  const worker = useRef<Worker | null>(null);
  const reqId = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  async function onFile(file: File) {
    setSearch({ busy: false, reply: null, error: null });
    setFrame(null);
    try {
      const bmp = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("this browser gave no 2D canvas");
      ctx.drawImage(bmp, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, bmp.width, bmp.height);
      bmp.close?.();
      const masks = strokeMasks(data, width, height);
      const res = candidateBoundaries(masks);
      const loaded: LoadedFrame = {
        label: file.name,
        width,
        height,
        candidates: res.candidates,
        contactClusters: res.contactClusters,
        fillsAdded: res.fillsAdded,
        gapPx: res.gapPx,
        incisal: incisalPresence(masks),
      };
      setFrame(loaded);
      canvas.width = 0;
      canvas.height = 0; // the pixels are gone once the numbers exist
      if (res.candidates.length < 7) return;
      if (!worker.current) {
        worker.current = new Worker(new URL("../lib/shapeWorker.ts", import.meta.url), { type: "module" });
      }
      const id = ++reqId.current;
      setSearch({ busy: true, reply: null, error: null });
      worker.current.onmessage = (e: MessageEvent) => {
        const r = e.data as ShapeReply & { error?: string };
        if (r.id !== id) return;
        setSearch({ busy: false, reply: r, error: r.error ?? null });
      };
      worker.current.postMessage({ id, candidates: res.candidates, frameWidthPx: width });
    } catch (err) {
      setSearch({ busy: false, reply: null, error: `Could not read that image: ${String((err as Error)?.message ?? err)}` });
    }
  }

  const best = search.reply?.best ?? null;
  const lower = useMemo(() => {
    if (!best || !frame) return [] as boolean[];
    const marked = (v: number) => {
      const lo = Math.max(0, Math.round(v) - 15);
      const hi = Math.min(frame.incisal.length - 1, Math.round(v) + 15);
      for (let k = lo; k <= hi; k++) if (!frame.incisal[k]) return false;
      return true;
    };
    return best.boundaries.slice(0, 6).map((x, i) => marked(x) || marked(best.boundaries[i + 1]));
  }, [best, frame]);

  const measurableIdx = best ? best.mm.map((_, i) => i).filter((i) => !lower[i]) : [];
  const inRange = best ? measurableIdx.filter((i) => inPublishedRange(SIX[i], best.mm[i])).length : 0;

  return (
    <section className="mb-6 rounded border border-white/15 p-3">
      <h2 className="text-sm font-semibold text-white/80">Measure a frame</h2>
      <p className="mt-1 text-xs text-white/50">
        The photograph is read in this tab and dropped. Nothing is uploaded and nothing is stored.
      </p>
      <label className="mt-2 inline-block cursor-pointer rounded border border-white/25 px-2 py-1 text-xs text-white/80">
        Load a frame
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onFile(f);
          }}
        />
      </label>

      {search.error ? <p className="mt-2 text-sm text-amber-300">{search.error}</p> : null}

      {frame ? (
        <p className="mt-2 text-xs text-white/50">
          {frame.label}, {frame.width} by {frame.height} px: {frame.candidates.length} boundary candidates from{" "}
          {frame.contactClusters} contact clusters, {frame.fillsAdded} filled from the incisal or gum stroke. Black
          strokes are not read in this path, so a frame marked in black only shows fewer boundaries here than it holds.
        </p>
      ) : null}

      {frame && frame.candidates.length === 0 ? (
        <div className="mt-3 rounded border border-amber-400/40 bg-amber-400/5 p-3">
          <p className="text-sm font-semibold text-amber-300">No boundary strokes found on this frame</p>
          <p className="mt-1 text-sm text-white/70">
            Nothing is measured, because the measurement is read from the clinician&apos;s contact strokes and this
            frame carries none this path can see.
          </p>
          <p className="mt-1 text-sm text-white/70">
            Coverage and precision are separate failures with separate fixes: a fit can place two centrals to 0.05 mm
            and still be blind to four teeth, so a mark where a stroke is missing buys coverage, and a tighter fit on
            the marks already there buys precision.
          </p>
        </div>
      ) : null}

      {frame && frame.candidates.length > 0 && frame.candidates.length < 7 ? (
        <div className="mt-3 rounded border border-amber-400/40 bg-amber-400/5 p-3">
          <p className="text-sm font-semibold text-amber-300">Not enough boundaries for six teeth</p>
          <p className="mt-1 text-sm text-white/70">
            The strokes define {frame.candidates.length} boundar{frame.candidates.length === 1 ? "y" : "ies"}; six
            anterior teeth need seven. Nothing is measured.
          </p>
        </div>
      ) : null}

      {search.busy ? (
        <p className="mt-3 text-sm text-white/60">
          Searching {frame?.candidates.length} boundaries in a worker...
        </p>
      ) : null}

      {search.reply && search.reply.subsets === 0 ? (
        <div className="mt-3 rounded border border-amber-400/40 bg-amber-400/5 p-3">
          <p className="text-sm font-semibold text-amber-300">No arrangement of these boundaries fits the table</p>
          <p className="mt-1 text-sm text-white/70">
            {search.reply.stats.branches.toLocaleString()} branches walked in {search.reply.ms.toFixed(0)} ms and no
            seven boundaries gave six widths inside the papers&apos; ranges at a scale this frame allows. Nothing is
            measured.
          </p>
        </div>
      ) : null}

      {best ? (
        <>
          <p className="mt-3 text-lg font-semibold">
            {inRange} of {measurableIdx.length} measurable widths inside the published ranges
            {lower.some(Boolean)
              ? `, ${lower.filter(Boolean).length} printed as a minimum (${lower
                  .map((lb, i) => (lb ? SIX[i] : null))
                  .filter(Boolean)
                  .join(", ")})`
              : ""}
          </p>
          <p className="text-xs text-white/50">
            k {best.k.toFixed(2)} px/mm, fit residual {best.rms.toFixed(2)} mm, {search.reply?.subsets.toLocaleString()}{" "}
            arrangements scored, {search.reply?.stats.branches.toLocaleString()} branches in{" "}
            {search.reply?.ms.toFixed(0)} ms. The threshold for refusing a fit is not set yet.
          </p>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-white/50">
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Tooth</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Measured</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Papers</th>
                <th className="border-b border-white/15 py-1 font-medium">Change</th>
              </tr>
            </thead>
            <tbody>
              {best.mm.map((mm, i) => {
                const lb = lower[i];
                const delta = mm - PROFILE[i];
                const change = proposesChange(SIX[i], mm, lb);
                return (
                  <tr key={`${SIX[i]}-${i}`} className="align-top">
                    <td className="border-b border-white/10 py-1 pr-2">{SIX[i]}</td>
                    <td className="border-b border-white/10 py-1 pr-2">
                      {mm.toFixed(1)}
                      {lb ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 text-white/60">{PROFILE[i].toFixed(1)}</td>
                    <td className="border-b border-white/10 py-1">
                      {lb ? (
                        <span className="text-xs text-amber-300">no change measurable</span>
                      ) : change ? (
                        `${delta > 0 ? "+" : ""}${delta.toFixed(1)}`
                      ) : (
                        <span className="text-white/40">none</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

export default function DesignPage() {
  const [open, setOpen] = useState(false);
  const measurable = useMemo(() => spec.teeth.filter((t) => !t.lower_bound), []);
  const inRange = measurable.filter((t) => t.in_papers_range).length;
  const lowerBounds = spec.teeth.filter((t) => t.lower_bound);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 text-white/90">
      <FramePanel />
      <header className="mb-4">
        {/* the result first, in the largest type: the measurement is the finding, the caveats follow it */}
        <p className="text-2xl font-semibold leading-tight">
          {inRange} of {measurable.length} measurable widths inside the published ranges
          {lowerBounds.length
            ? `, ${lowerBounds.length} printed as a minimum (${lowerBounds.map((t) => t.name).join(", ")})`
            : ""}
        </p>
        <p className="mt-1 text-sm text-white/60">{spec.frame_label}</p>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-2 rounded border border-white/20 px-2 py-1 text-xs text-white/70"
          aria-expanded={open}
        >
          {open ? "Hide legend" : "Legend"}
        </button>
        {open ? (
          <ul className="mt-2 space-y-1 text-xs text-white/60">
            <li>Widths are millimetres, measured between the clinician's own contact strokes at k {spec.k_px_per_mm} px/mm.</li>
            <li>A lower bound means the tooth continues past the visible arch, so the measured width is a minimum.</li>
            <li>Increments are gingival zenith positions against the printed datum. "Not readable" means his stroke's peak does not sit over the crown.</li>
            <li>* marks a reading that is far out on this frame's own distribution: shown, and not a design target.</li>
            <li>No height is reported. The photograph cannot supply one; see the limits below.</li>
          </ul>
        ) : null}
      </header>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-white/50">
            <th className="border-b border-white/15 py-1 pr-2 font-medium">Tooth</th>
            <th className="border-b border-white/15 py-1 pr-2 font-medium">Measured</th>
            <th className="border-b border-white/15 py-1 pr-2 font-medium">Papers</th>
            <th className="border-b border-white/15 py-1 pr-2 font-medium">Change</th>
            <th className="border-b border-white/15 py-1 font-medium">Increment</th>
          </tr>
        </thead>
        <tbody>
          {spec.teeth.map((t) => (
            <tr key={t.name} className="align-top">
              <td className="border-b border-white/10 py-1 pr-2">{t.name}</td>
              <td className="border-b border-white/10 py-1 pr-2">
                {widthLabel(t)}
                {t.lower_bound ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
              </td>
              <td className="border-b border-white/10 py-1 pr-2 text-white/60">{t.papers_mm.toFixed(1)}</td>
              <td className="border-b border-white/10 py-1 pr-2">
                {t.lower_bound ? (
                  <span className="text-xs text-amber-300">no change measurable</span>
                ) : (
                  `${(t.delta_mm ?? 0) > 0 ? "+" : ""}${(t.delta_mm ?? 0).toFixed(1)}`
                )}
              </td>
              <td className="border-b border-white/10 py-1">
                {incrementLabel(t)}
                {t.increment_flagged ? <span className="ml-1 text-xs text-amber-300">not a target</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-6 space-y-1 rounded border border-amber-400/40 bg-amber-400/5 p-3">
        <h2 className="text-sm font-semibold text-amber-300">
          Provisional: the refusal threshold is not set
        </h2>
        <p className="text-sm">
          Fit residual on this frame: {spec.provisional.fit_residual_mm.toFixed(2)} mm.
        </p>
        <p className="text-sm text-white/70">{spec.provisional.note}</p>
        <p className="text-xs text-white/50">{spec.provisional.basis}</p>
        <p className="text-sm text-white/70">{spec.provisional.what_to_do}</p>
      </section>

      <section className="mt-6 space-y-3">
        <h2 className="text-sm font-semibold text-white/80">Limits of the method</h2>
        {spec.limits.map((l) => (
          <div key={l.title}>
            <p className="text-sm font-medium">{l.title}</p>
            <p className="text-sm text-white/60">{l.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-semibold text-white/80">
          {spec.proposal.n_proposed === 0 ? "Proposal: none" : `Proposal: ${spec.proposal.n_proposed} tooth`}
        </h2>
        <p className="text-sm text-white/60">{spec.proposal.note}</p>
        <p className="mt-1 text-xs text-white/40">{spec.proposal.rule}</p>
        {spec.proposal.n_proposed > 0 ? (
          <p className="mt-2 text-sm">
            {spec.teeth
              .filter((t) => t.proposed_mm !== null)
              .map((t) => (
                <span key={t.name} className="mr-3 inline-block">
                  {t.name}: {t.width_mm.toFixed(1)} to {(t.proposed_mm ?? 0).toFixed(1)}
                </span>
              ))}
          </p>
        ) : null}
      </section>

      <p className="mt-6 text-xs text-white/40">{spec.source}</p>
      <p className="mt-1 text-xs text-white/40">{spec.fixture_note}</p>
    </div>
  );
}

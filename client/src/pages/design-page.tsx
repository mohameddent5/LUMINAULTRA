import { useMemo, useState } from "react";
import specRaw from "../../../shared/design-page-wide-frame.json?raw";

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
  return t.lower_bound ? `at least ${t.width_mm.toFixed(1)}` : t.width_mm.toFixed(1);
}

function incrementLabel(t: Tooth): string {
  if (t.increment_mm === null) return "not readable";
  return `${t.increment_mm > 0 ? "+" : ""}${t.increment_mm.toFixed(1)} mm${t.increment_flagged ? "*" : ""}`;
}

export default function DesignPage() {
  const [open, setOpen] = useState(false);
  const measurable = useMemo(() => spec.teeth.filter((t) => !t.lower_bound), []);
  const inRange = measurable.filter((t) => t.in_papers_range).length;
  const lowerBounds = spec.teeth.filter((t) => t.lower_bound);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 text-white/90">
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

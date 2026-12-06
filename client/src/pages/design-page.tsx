import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import specRaw from "../../../shared/design-page-wide-frame.json?raw";
import supportRaw from "../../../shared/fixtures/silhouette-support.json?raw";
import { candidateBoundaries, edgeLowerBound, incisalProfile, strokeMasks } from "../lib/frameStrokes";
import {
  inPublishedRange,
  marginMm,
  proportionsToCentral,
  PROFILE,
  type Proportion,
  type Subset,
} from "../lib/shapeSelect";
import type { ShapeReply } from "../lib/shapeWorker";

/**
 * The design page, read only. It renders the numbers a measurement run produced from the clinician's own boundary
 * strokes and states the two limits of the method beside them. It draws no photograph: the frame is patient data
 * and never enters the repository, so this view carries the measurement and not the image.
 *
 * The legend is one line with the detail behind a tap, because this is read on a phone.
 */

/** how far a stroke of each class sits from the nearest luminance minimum, on the one frame whose six labels hold */
const support = JSON.parse(supportRaw) as {
  canine: { n: number; median_mm: number; min_mm: number; max_mm: number };
  lateral: { n: number; median_mm: number; min_mm: number; max_mm: number };
  rows: Record<string, { boundary: string; dist_mm: number; dist_px: number }>;
  scope: string;
  pooled_withdrawn: string;
};

/**
 * One ratio per row, two lines each: the pair and the ratio, then the published band and both SD distances under it.
 * Four columns of numbers do not fit at 390 px, and a reader needs to know which band each distance is against.
 */
function ProportionList({ items, curated = true }: { items: Proportion[]; curated?: boolean }) {
  return (
    <div className="mt-2">
      {items.map((p) => {
        const canine = p.name.startsWith("canine");
        // this row's own distal boundary on this frame, never the class median: a group median in a row reads as a fact
        // about the row
        const row = support.rows[p.name];
        const sd = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(1)}`;
        return (
          <div key={p.name} className="border-b border-white/10 py-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{p.name}</span>
              <span className="tabular-nums">
                {p.ratio.toFixed(2)}
                {p.lowerBound ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
              </span>
            </div>
            <div className="text-xs text-white/50">
              published {p.mean.toFixed(2)} &plusmn; {p.sd.toFixed(2)} &middot; {sd(p.sdDistance)} SD Thai &middot;{" "}
              {sd(p.koreanSdDistance)} SD Korean
              {curated && row ? ` \u00b7 distal stroke ${row.dist_mm.toFixed(2)} mm from the nearest edge` : ""}
              {curated && canine ? " \u00b7 check clinically" : ""}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Tooth = {
  name: string;
  width_mm: number;
  papers_mm: number;
  papers_range: [number, number];
  lower_bound: boolean;
  /** signed distance to the nearest published bound in mm: positive inside, negative outside, null for a minimum */
  margin_mm: number | null;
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
  return t.lower_bound ? `${t.width_mm.toFixed(2)} or more` : t.width_mm.toFixed(2);
}

/** true only in the loader-free build (script/build-design-single.mjs --no-loader) */
declare const __CURATED_ONLY__: boolean | undefined;
const CURATED_ONLY = typeof __CURATED_ONLY__ !== "undefined" && __CURATED_ONLY__ === true;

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
  incisal: Float64Array;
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
function FramePanel({ onState }: { onState?: (frame: LoadedFrame | null, search: Search) => void }) {
  const [frame, setFrame] = useState<LoadedFrame | null>(null);
  const [search, setSearch] = useState<Search>({ busy: false, reply: null, error: null });
  // one source for the two panels: the protocol panel reads the same frame and the same worker reply
  useEffect(() => {
    onState?.(frame, search);
  }, [frame, search, onState]);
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
        incisal: incisalProfile(masks),
      };
      setFrame(loaded);
      canvas.width = 0;
      canvas.height = 0; // the pixels are gone once the numbers exist
      if (res.candidates.length < 3) return; // fewer than three boundaries cannot bound a single tooth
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
  // only the two outermost boundaries can be a lower bound, and each is tested on its outer side: the arch ends there
  const lower = useMemo(() => {
    if (!best || !frame) return [] as boolean[];
    const out = new Array<boolean>(6).fill(false);
    out[0] = edgeLowerBound(frame.incisal, best.boundaries[0], "left");
    out[5] = edgeLowerBound(frame.incisal, best.boundaries[6], "right");
    return out;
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

      {frame && frame.candidates.length > 0 && frame.candidates.length < 3 ? (
        <div className="mt-3 rounded border border-amber-400/40 bg-amber-400/5 p-3">
          <p className="text-sm font-semibold text-amber-300">Nothing measurable on this frame</p>
          <p className="mt-1 text-sm text-white/70">
            The strokes define {frame.candidates.length} boundar{frame.candidates.length === 1 ? "y" : "ies"}, and a
            tooth needs two. Nothing is measured.
          </p>
        </div>
      ) : null}

      {search.reply?.partial ? (
        <div className="mt-3">
          <p className="text-lg font-semibold">
            {search.reply.partial.measured} width{search.reply.partial.measured === 1 ? "" : "s"} measured,{" "}
            {6 - search.reply.partial.measured} not visible
          </p>
          <p className="text-xs text-white/50">
            k {search.reply.partial.k.toFixed(2)} px/mm, fit residual {search.reply.partial.rms.toFixed(2)} mm on the{" "}
            {search.reply.partial.measured} tooth{search.reply.partial.measured === 1 ? "" : "s"} this frame bounds.
          </p>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-white/50">
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Tooth</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Measured</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Papers</th>
                <th className="border-b border-white/15 py-1 font-medium">Margin</th>
              </tr>
            </thead>
            <tbody>
              {search.reply.partial.mm.map((mm, j) => {
                const i = search.reply!.partial!.profileFrom + j;
                const margin = marginMm(SIX[i], mm);
                return (
                  <tr key={`p-${i}`} className="align-top">
                    <td className="border-b border-white/10 py-1 pr-2">{SIX[i]}</td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums">{mm.toFixed(2)}</td>
                    <td className="border-b border-white/10 py-1 pr-2 text-white/60">{PROFILE[i].toFixed(2)}</td>
                    <td className="border-b border-white/10 py-1 tabular-nums">
                      {margin === null ? (
                        <span className="text-white/40">none</span>
                      ) : (
                        `${margin > 0 ? "+" : margin < 0 ? "-" : ""}${Math.abs(margin).toFixed(2)}`
                      )}
                    </td>
                  </tr>
                );
              })}
              {Array.from({ length: 6 - search.reply.partial.measured }).map((_, j) => {
                const idx = Array.from({ length: 6 }, (_, i) => i).filter(
                  (i) => i < search.reply!.partial!.profileFrom || i >= search.reply!.partial!.profileFrom + search.reply!.partial!.measured,
                )[j];
                if (idx === undefined) return null;
                return (
                  <tr key={`nv-${idx}`} className="align-top text-white/30">
                    <td className="border-b border-white/10 py-1 pr-2">{SIX[idx]}</td>
                    <td className="border-b border-white/10 py-1 pr-2">not visible</td>
                    <td className="border-b border-white/10 py-1 pr-2">{PROFILE[idx].toFixed(1)}</td>
                    <td className="border-b border-white/10 py-1">nothing estimated</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {search.reply.partial.measured < 6 ? (
            <p className="mt-2 text-sm font-medium text-amber-300">
              The frame does not contain canine to canine. Retake it with the full front six in view.
            </p>
          ) : null}
          <p className="mt-1 text-sm text-white/70">
            Nothing is estimated for the teeth that are not visible. Coverage and precision are separate failures with
            separate fixes: a fit can be tight on the two teeth a frame shows and still be blind to the other four.
          </p>
        </div>
      ) : null}

      {search.busy ? (
        <p className="mt-3 text-sm text-white/60">
          Searching {frame?.candidates.length} boundaries in a worker...
        </p>
      ) : null}

      {/* a partial run and "no arrangement" are answers to different questions and read as a contradiction side by
          side; when the frame gave a partial run, the partial table and its retake line carry the state on their own */}
      {search.reply && search.reply.subsets === 0 && !search.reply.partial ? (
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
          {/* The arrangement is the headline, not a footnote: with the scale free, several assignments fit the
              published profile on one frame, so the ratios below are one candidate and not a finding. */}
          <p className="mt-2 text-sm text-white/80">
            {search.reply?.subsets.toLocaleString()} arrangements of these candidates fit the published profile for this
            frame at its own scale, so the assignment is not unique: the ratios below are one of them, not a finding.
          </p>
          {/* the same scale-free check the fixture view leads with, computed from this frame's own selection. The stroke
              distances and the clinical tag stay off these rows: both are curated evidence about one specific frame. */}
          <ProportionList
            curated={false}
            items={proportionsToCentral(
              best.mm.map((mm, i) => ({ name: `${SIX[i]} ${i < 3 ? "L" : "R"}`, width_mm: mm, lower_bound: lower[i] })),
            )}
          />
          <p className="mt-1 text-xs text-white/60">
            Ratios to the central on the same side, so the scale cancels and nothing here is fitted.
          </p>
          <p className="mt-2 text-xs text-white/50">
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
                <th className="border-b border-white/15 py-1 font-medium">Margin</th>
              </tr>
            </thead>
            <tbody>
              {best.mm.map((mm, i) => {
                const lb = lower[i];
                const margin = marginMm(SIX[i], mm);
                return (
                  <tr key={`${SIX[i]}-${i}`} className="align-top">
                    <td className="border-b border-white/10 py-1 pr-2">{SIX[i]}</td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums">
                      {mm.toFixed(2)}
                      {lb ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 text-white/60">{PROFILE[i].toFixed(2)}</td>
                    <td className="border-b border-white/10 py-1 tabular-nums">
                      {lb || margin === null ? (
                        <span className="text-white/40">none</span>
                      ) : (
                        `${margin > 0 ? "+" : margin < 0 ? "-" : ""}${Math.abs(margin).toFixed(2)}`
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 border-t border-white/10 pt-2 text-xs text-white/50">
            The example below is a curated seven-column assignment for one specific frame. What you loaded here is a
            search over this frame&apos;s own candidates, and the two can disagree on the same photograph. That is not a
            bug: it is why the ratio section leads the page.
          </p>
        </>
      ) : null}
    </section>
  );
}

/**
 * Coverage: does this frame carry all six upper anteriors with BOTH canine boundaries inside it?
 *
 * This is the rule docs/capture-guide.md states, and it is deliberately a question about coverage rather than about
 * closeness. A complete six-tooth assignment means seven boundary columns are in the frame. A partial run of the
 * profile means the frame holds some of the arch and the run tells us which teeth, because the fit reports which part
 * of the profile it matched. Neither state is a measurement of the whole smile.
 */
type Coverage = {
  state: "none" | "complete" | "partial" | "failed";
  present: number[];
  columns: number | null;
  frameWidth: number | null;
  candidates: number;
};

function coverageOf(frame: LoadedFrame | null, reply: ShapeReply | null): Coverage {
  if (!frame) return { state: "none", present: [], columns: null, frameWidth: null, candidates: 0 };
  const candidates = frame.candidates.length;
  if (reply?.best) {
    return { state: "complete", present: [0, 1, 2, 3, 4, 5], columns: reply.best.boundaries.length, frameWidth: frame.width, candidates };
  }
  const part = reply?.partial;
  if (part && part.measured > 0) {
    const present: number[] = [];
    for (let i = 0; i < part.measured; i++) present.push(part.profileFrom + i);
    return { state: "partial", present, columns: part.boundaries.length, frameWidth: frame.width, candidates };
  }
  return { state: "failed", present: [], columns: null, frameWidth: frame.width, candidates };
}

function toothName(i: number): string {
  return `${SIX[i]} ${i < 3 ? "L" : "R"}`;
}

/** the frames a case needs, in the order they are taken, each with the one thing that makes it usable */
const SEQUENCE = [
  {
    n: 1,
    frame: "Full face, wide smile",
    usable: "eyes to chin in frame, camera level with the mouth",
    job: "facial reference lines, midline and smile line; not where widths are measured",
  },
  {
    n: 2,
    frame: "Full face, at rest",
    usable: "same distance and angle as frame 1, so the two can be compared",
    job: "rest position and incisal display",
  },
  {
    n: 3,
    frame: "Retracted frontal, teeth slightly parted",
    usable: "all six upper anteriors with both canine boundaries inside the frame",
    job: "canine mesiodistal width is defined here; the ratios are measured from the smile frame",
  },
];

function CaptureProtocol({ frame, search }: { frame: LoadedFrame | null; search: Search }) {
  const cov = coverageOf(frame, search.reply);
  const complete = cov.state === "complete";
  const missing = [0, 1, 2, 3, 4, 5].filter((i) => !cov.present.includes(i));
  return (
    <section className="mb-6 rounded border border-white/15 p-3">
      <h2 className="text-sm font-semibold text-white/80">Capture protocol: does this frame carry all six?</h2>

      {cov.state === "none" ? (
        <p className="mt-1 text-xs text-white/60">
          Load a frame above and this panel says whether it carries all six upper anteriors with both canine boundaries
          inside it. Coverage, not closeness: a frame can be sharp, well lit and still be missing a canine.
        </p>
      ) : null}

      {complete ? (
        <div className="mt-1">
          <p className="text-sm font-semibold text-emerald-300">Coverage: complete</p>
          <p className="mt-1 text-xs text-white/70">
            Seven boundary columns in the frame, six teeth between them: {cov.present.map(toothName).join(", ")}. Both
            canine boundaries are inside the frame, so the canine width is bounded on both sides on this frame.
          </p>
          <p className="mt-1 text-xs text-white/50">
            {cov.candidates} candidate columns were read from the strokes; the assignment used seven of them. Coverage
            says the teeth are in the frame. It does not say the assignment is unique - the search above found several
            that fit.
          </p>
        </div>
      ) : null}

      {cov.state === "partial" ? (
        <div className="mt-1">
          <p className="text-sm font-semibold text-amber-300">Coverage: incomplete</p>
          <p className="mt-1 text-xs text-white/70">
            This frame carries {cov.present.length} of the six upper anteriors: {cov.present.map(toothName).join(", ")}.
            Missing: {missing.map(toothName).join(", ")}.
          </p>
          <ul className="mt-1 list-disc pl-5 text-xs text-white/60">
            {missing.map((i) => {
              const adjacentToRun = cov.present.includes(i + 1) || cov.present.includes(i - 1);
              return (
                <li key={i}>
                  {toothName(i)}:{" "}
                  {adjacentToRun
                    ? "one contact is in the frame, the contact on its far side is outside it"
                    : "both of its contacts are outside the frame"}
                  .
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-sm text-amber-200">
            A frame that does not carry all six does not get a six-tooth width table. Move back, or take the frame again
            with the whole smile inside it, until both canine boundaries are in view.
          </p>
        </div>
      ) : null}

      {cov.state === "failed" ? (
        <div className="mt-1">
          <p className="text-sm font-semibold text-amber-300">Coverage: failed</p>
          <p className="mt-1 text-xs text-white/70">
            {cov.candidates} candidate columns were read from the strokes and no run of them matched the published
            profile at a scale this frame allows, so the app cannot say which teeth are present. Nothing here is a
            measurement.
          </p>
          <p className="mt-2 text-sm text-amber-200">
            Check that the frame has all six upper anteriors with both canine boundaries inside it, that the strokes are
            in the colour this page reads, and that the camera was square to the mouth. Then load it again.
          </p>
        </div>
      ) : null}

      <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-white/50">
        The frames a case needs, in order
      </h3>
      <ol className="mt-1 space-y-2">
        {SEQUENCE.map((f) => (
          <li key={f.n} className="border-l border-white/15 pl-2">
            <p className="text-sm text-white/85">
              {f.n}. {f.frame}
            </p>
            <p className="text-xs text-white/60">Usable when: {f.usable}.</p>
            <p className="text-xs text-white/45">{f.job}.</p>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-white/50">
        The canines come from frame 3. The ratios come from frame 1. Canine mesiodistal width is defined on a retracted
        view; on a frontal smile photograph it is an estimate, and no published error band exists for that estimate.
      </p>
    </section>
  );
}

function sign(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}`;
}

export default function DesignPage() {
  const [open, setOpen] = useState(false);
  const [liveFrame, setLiveFrame] = useState<LoadedFrame | null>(null);
  const [liveSearch, setLiveSearch] = useState<Search>({ busy: false, reply: null, error: null });
  const onFrameState = useCallback((f: LoadedFrame | null, s: Search) => {
    setLiveFrame(f);
    setLiveSearch(s);
  }, []);
  const measurable = useMemo(() => spec.teeth.filter((t) => !t.lower_bound), []);
  const withMargin = measurable.filter((t) => (t.margin_mm ?? 0) >= 0);
  const over = measurable.filter((t) => (t.margin_mm ?? 0) < 0);
  const lowerBounds = spec.teeth.filter((t) => t.lower_bound);
  const proportions = useMemo(() => proportionsToCentral(spec.teeth), []);
  // two views of the same strokes can disagree; when they do, say so rather than picking one
  const proportionNote = useMemo(() => {
    if (!proportions.length) return "";
    const fmt = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(1)}`;
    const laterals = proportions.filter((p) => p.name.startsWith("lateral"));
    const canines = proportions.filter((p) => p.name.startsWith("canine"));
    if (!laterals.length || !canines.length) return "";
    return (
      `The two laterals sit ${laterals.map((p) => fmt(p.sdDistance)).join(" and ")} SD from the published mean and the ` +
      `two canines sit ${canines.map((p) => fmt(p.sdDistance)).join(" and ")} SD above it. Both canines sit above both ` +
      `laterals, and the ordering is the same against the second band. Whether the canine ratios reflect the teeth or the ` +
      `annotation is the open question above.`
    );
  }, [proportions]);

  const canineSd = proportions
    .filter((p) => p.name.startsWith("canine"))
    .map((p) => Math.abs(p.sdDistance).toFixed(1))
    .join(" and ");

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 text-white/90">
      {CURATED_ONLY ? null : (
        <>
          <FramePanel onState={onFrameState} />
          <CaptureProtocol frame={liveFrame} search={liveSearch} />
        </>
      )}
      <header className="mb-4">
        {/* the result first, in the largest type: the measurement is the finding, the caveats follow it */}
        <p className="text-2xl font-semibold leading-tight">
          {measurable.length} widths measured, {withMargin.length} consistent with the profile
        </p>
        <p className="mt-1 text-sm text-white/70">
          {[
            ...over.map((t) => `${t.name} is ${Math.abs(t.margin_mm ?? 0).toFixed(2)} mm over its upper published bound`),
            ...lowerBounds.map((t) => `${t.name} is a minimum`),
          ].join("; ")}
          . A margin, not a verdict: our own frames agree to 0.25 to 1.07 mm on the same mouth.
        </p>
        <p className="mt-1 text-sm text-white/60">{spec.frame_label}</p>
        {/* the millimetres have to be labelled where the numbers are, not only in the limits: the scale is fitted to the
            profile, so these are model estimates and not an independent measurement */}
        <p className="mt-2 text-sm text-white/80">
          The scale is fitted to the reference profile, so these millimetres are model estimates from a fitted scale, not
          independently calibrated measurements. Nothing in the photograph carries a known dimension.
        </p>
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
            <li>
              The margin is the signed distance in millimetres to the nearest published bound: positive inside, negative
              outside. A minimum carries no margin, because a minimum is not a width.
            </li>
            <li>A lower bound means the tooth continues past the visible arch, so the measured width is a minimum.</li>
            <li>Increments are gingival zenith positions against the printed datum. "Not readable" means his stroke's peak does not sit over the crown.</li>
            <li>* marks a reading that is far out on this frame's own distribution: shown, and not a design target.</li>
            <li>No height is reported. The photograph cannot supply one; see the limits below.</li>
            <li className="pt-1 font-medium text-amber-300">Why the refusal threshold is not set</li>
            <li>{spec.provisional.note}</li>
            <li>{spec.provisional.basis}</li>
            <li>{spec.provisional.what_to_do}</li>
          </ul>
        ) : null}
      </header>

      {/* Proportions first: a ratio of two widths on the same frame cancels the scale, so this is the only number on the
          page the fit did not choose. The millimetres stay below it, labelled. */}
      <section className="mb-6">
        <h2 className="text-sm font-semibold text-white/80">Proportions, which need no scale</h2>
        <p className="mt-1 text-sm text-white/70">
          Each width against the central on its own side, so the scale cancels: these do not depend on camera distance or
          on the assumed profile, and they are the only numbers here the fit did not choose.
        </p>
        <ProportionList items={proportions} />
        <p className="mt-1 text-xs text-white/50">
          The scale here is fitted, and a fitted scale absorbs a mislabelled boundary: the width fit passed on a frame whose
          boundaries were shifted by a whole tooth. Only a ratio catches that, which is why this section leads the page.
        </p>
        <p className="mt-2 text-sm text-white/80">
          The canine ratio sits above the published band on both sides, {canineSd} SD from the mean. We have not been able
          to establish an independent canine boundary from these photographs - four routes failed and each failed for a
          reason about the photograph - so we cannot yet say whether that ratio reflects the tooth or the annotation. Treat
          it as a question to check clinically, not as a finding.
        </p>
        <p className="mt-1 text-xs text-white/60">
          Stroke distance on this frame: the canine-related boundaries sit {support.canine.min_mm.toFixed(2)} to{" "}
          {support.canine.max_mm.toFixed(2)} mm from the nearest luminance minimum (n {support.canine.n}) and the
          lateral-related ones {support.lateral.min_mm.toFixed(2)} to {support.lateral.max_mm.toFixed(2)} mm (n{" "}
          {support.lateral.n}). That distance does not separate the two classes here, so it is printed per row as a
          measurement and is not used as evidence about the teeth. The published marking tolerance is 0.5 mm.
        </p>
        <p className="mt-1 text-xs text-white/60">
          Published band: natural dentition photographed frontally at 30 cm, n 140, both sides. Second band, printed so the
          claim can be checked against another population: Korean, n 60, retracted frontal at 40 cm, lateral/central 0.72
          &plusmn; 0.058 and canine/lateral 0.83 &plusmn; 0.092. Neither band is averaged with the other.
        </p>
        {proportionNote ? <p className="mt-1 text-sm text-white/80">{proportionNote}</p> : null}
        <p className="mt-1 text-xs text-white/50">
          Canine L carries the minimum from the width table: a lower bound on a width is a lower bound on its ratio too, so
          its true value is higher than printed and its SD distance is an underestimate.
        </p>
      </section>

      {/* one row per tooth, two lines each: the name and the measured width, then the reference values under it. Six rows
          have to read at a glance on a phone, and five columns of prose at 390 px do not. */}
      <section>
        {spec.teeth.map((t) => (
          <div key={t.name} className="border-b border-white/10 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{t.name}</span>
              <span className="tabular-nums">
                {widthLabel(t)}
                {t.lower_bound ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-white/50">
              papers {t.papers_range[0].toFixed(1)} to {t.papers_range[1].toFixed(1)} mm
              {" · "}
              {t.margin_mm === null ? "no margin" : `margin ${sign(t.margin_mm)} mm`}
              {" · "}
              increment {incrementLabel(t)}
              {t.increment_flagged ? " (not a target)" : ""}
            </p>
          </div>
        ))}
      </section>

      <section className="mt-6 rounded border border-amber-400/40 bg-amber-400/5 p-3">
        <h2 className="text-sm font-semibold text-amber-300">Provisional: the refusal threshold is not set</h2>
        <p className="text-sm">Fit residual on this frame: {spec.provisional.fit_residual_mm.toFixed(2)} mm.</p>
        <p className="text-xs text-white/50">Why, and what the number means for the photograph: see Legend.</p>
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

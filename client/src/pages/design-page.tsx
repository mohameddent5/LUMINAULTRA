import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DETECT_STEP_PX, contactFractions, detectBoundaries, type Detect } from "../lib/detectEdges";
import { measuredCrownHeight, paperBandFor } from "../lib/crownHeight";
import { chooseCrownPartition, sixToothStructure, type CrownPartition } from "../lib/shapeSelect";
import { CLAMP_VERDICTS } from "../lib/clampVerdicts.data";
import { findNeutralPatch, applyPatch, type Patch } from "../lib/neutralPatch";
import specRaw from "../../../shared/design-page-wide-frame.json?raw";
import supportRaw from "../../../shared/fixtures/silhouette-support.json?raw";
import { candidateBoundaries, edgeLowerBound, incisalProfile, strokeMasks } from "../lib/frameStrokes";
import {
  AGREEMENT_MAX_MM,
  fitResidualLimitMm,
  inPublishedRange,
  marginMm,
  proportionsToCentral,
  proposalText,
  PROFILE,
  withholdReason,
  RANGES,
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
/** the live path must name the side: two rows reading "canine" cannot be told apart */
const toothLabel = (i: number) => `${SIX[i]} ${i < 3 ? "L" : "R"}`;
/**
 * When the frame's six teeth are not identified, a row is a position and says so. A class label there would claim an
 * identity the fit does not have, and the height beside it would then look like that class's height.
 */
const positionLabel = (i: number) => `position ${i + 1} ${i < 3 ? "L" : "R"}`;
/**
 * How much of a crown's height a line has to be darker than the surfaces either side of it to count as a contact. A
 * contact is a shadow line running down the embrasure; a shading streak inside a crown is darker for a few rows at most.
 * On the retracted panel the three real contacts measure 0.29, 0.26 and 0.18 and the two streaks the width fit accepted
 * measure 0.00 and 0.03, so one row in seven (0.15) sits in the middle of a gap two orders of magnitude wide.
 */
const CONTACT_FRAC_MIN = 0.15;
const sentenceCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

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
  /** what the page found on the frame's own pixels, with no strokes from the clinician */
  detect: Detect;
  /**
   * Per detected boundary, how much of a crown's height that line is darker than the surfaces either side of it. A
   * contact is a shadow line; a shading streak inside a crown is not, and this is what tells them apart on a frame whose
   * six-tooth fit turns out to be fragments.
   */
  contactFrac: number[];
  /** which set the search is running on: the detected contacts, or his strokes when detection could not place seven */
  fromDetect: boolean;
  /** the neutral reference found in the frame, if there was one: the frame was balanced to it before anything was read */
  patch: Patch | null;
};

type Search = { busy: boolean; reply: ShapeReply | null; error: string | null };

function incrementLabel(t: Tooth): string {
  if (t.increment_mm === null) return "not readable";
  return `${t.increment_mm > 0 ? "+" : ""}${t.increment_mm.toFixed(1)} mm${t.increment_flagged ? "*" : ""}`;
}

/** The exclusion set as he would say it: "1, 6, 7, 9", in column order. */
function setSpoken(removed: number[]): string {
  return removed
    .slice()
    .sort((a, b) => a - b)
    .map((i) => i + 1)
    .join(", ");
}

/** The same set as one short token he can paste into a message: "1,6,7,9". */
function setCompact(removed: number[]): string {
  return removed
    .slice()
    .sort((a, b) => a - b)
    .map((i) => i + 1)
    .join(",");
}

/**
 * Measure a frame the user loads, in the browser. The photograph is decoded into a canvas in this tab, read for the
 * clinician's strokes, and dropped: no upload, no server, no stored image. The search runs in a worker because the
 * pruned walk on a wide frame is millions of branches.
 *
 * The four states are distinct on purpose. No strokes found is not the same as too few boundaries, which is not the
 * same as no arrangement fitting the papers' table, and none of them is a measurement.
 */
/** The two outermost boundaries are the only ones that can be a lower bound, each tested on its outer side: the arch ends there. */
function lowerBoundsOf(frame: LoadedFrame | null, best: { boundaries: number[] } | null): boolean[] {
  if (!best || !frame) return [];
  const out = new Array<boolean>(6).fill(false);
  out[0] = edgeLowerBound(frame.incisal, best.boundaries[0], "left");
  out[5] = edgeLowerBound(frame.incisal, best.boundaries[6], "right");
  return out;
}

/**
 * The capture guide: four lines in his words and one drawn frame, sized to be read at 390 px without scrolling
 * sideways. It appears above the loader, and again beside a partial answer so that a blank tooth's reason is in the
 * same view. Both copies carry the same four lines and the same diagram, with nothing added to either.
 */
function CaptureGuide() {
  return (
    <div className="rounded border border-white/20 bg-black/30 p-3">
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 260 132" className="h-[112px] w-[220px] shrink-0" role="img" aria-label="A frame with the six teeth across at least half its width and the two canines inside it">
        <rect x="10" y="4" width="240" height="108" rx="4" fill="none" stroke="rgba(255,255,255,0.45)" strokeDasharray="6 5" />
        <text x="130" y="16" textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.55)">the frame</text>
        {[
          { x: 64, w: 22, canine: true },
          { x: 86, w: 18 },
          { x: 104, w: 26 },
          { x: 130, w: 26 },
          { x: 156, w: 18 },
          { x: 174, w: 22, canine: true },
        ].map((t, i) => (
          <rect
            key={i}
            x={t.x}
            y={38}
            width={t.w}
            height={42}
            rx={2}
            fill={t.canine ? "rgba(251,191,36,0.22)" : "rgba(255,255,255,0.14)"}
            stroke={t.canine ? "rgba(251,191,36,0.95)" : "rgba(255,255,255,0.5)"}
            strokeWidth={t.canine ? 1.6 : 1}
          />
        ))}
        <path d="M62 80 Q130 96 198 80" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
        <path d="M66 34 Q130 22 194 34" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
        {/* half the frame's width, marked under the teeth: the six of them must reach across this much */}
        <line x1="70" y1="106" x2="190" y2="106" stroke="rgba(56,189,248,0.9)" strokeWidth="1.2" />
        <line x1="70" y1="101" x2="70" y2="111" stroke="rgba(56,189,248,0.9)" strokeWidth="1.2" />
        <line x1="190" y1="101" x2="190" y2="111" stroke="rgba(56,189,248,0.9)" strokeWidth="1.2" />
        <text x="130" y="126" textAnchor="middle" fontSize="8.5" fill="rgba(56,189,248,0.95)">at least half the width</text>
      </svg>
      <ol className="min-w-[180px] flex-1 space-y-1 text-sm font-medium leading-snug text-white/90">
        <li>One frame, at mouth height.</li>
        <li>Both canines inside the frame.</li>
        <li>Teeth slightly parted.</li>
        <li>Six teeth across at least half the picture.</li>
      </ol>
    </div>
    <p className="mt-2 text-xs text-white/60">
      Amber is the two canines: both must be inside the frame. The blue line is half the picture&apos;s width.
    </p>
    <p className="mt-1 text-sm font-semibold text-white/90">Send the original file, not a resized copy.</p>
  </div>
  );
}

function FramePanel({
  onState,
}: {
  onState?: (frame: LoadedFrame | null, search: Search, removed: number[]) => void;
}) {
  const [frame, setFrame] = useState<LoadedFrame | null>(null);
  const [search, setSearch] = useState<Search>({ busy: false, reply: null, error: null });
  // his photograph, drawn in this tab only: an object URL to the file he picked, revoked when another is loaded
  const [preview, setPreview] = useState<string | null>(null);
  // the columns he has excluded, by index into frame.candidates. He decides which strokes are contacts; nothing here scores
  const [removed, setRemoved] = useState<number[]>([]);
  // Columns with no gum or lip above their enamel top are not drawn: display only, so no measurement can move. A column
  // the fit chose is always drawn, because it carries a printed width.
  // The span the fit already decided: the outermost two of the seven chosen boundaries. A column outside it is beard,
  // shirt or cheek by the fit's own arrangement, so it is not drawn. Display only - the search and every number keep the
  // column, and a column the fit chose is always drawn because it carries a printed width.
  const sixSpan: [number, number] | null =
    frame && frame.fromDetect && frame.detect.six.length === 7 ? [frame.detect.six[0], frame.detect.six[6]] : null;
  const outsideSix = (x: number): boolean =>
    (sixSpan != null && (x < sixSpan[0] || x > sixSpan[1])) ||
    (frame != null && frame.fromDetect && ((frame.detect as { unbounded?: number[] }).unbounded ?? []).includes(x));
  const hiddenCols = frame && frame.fromDetect ? frame.candidates.filter((x) => outsideSix(x) && !frame.detect.six.includes(x)) : [];
  const hiddenCount = hiddenCols.length;
  const drawnCount = frame ? frame.candidates.length - hiddenCount : 0;
  const [history, setHistory] = useState<number[][]>([]);
  // the copy button says "Copied" only until the set changes, so it never claims a stale copy
  const [copied, setCopied] = useState(false);
  // The user's own scale, in millimetres, when the frame cannot supply one: the caliper width of the central incisor.
  const [calTxt, setCalTxt] = useState("");
  // Which crown the caliper width belongs to, by position in the crown partition. The scale is that crown's width in
  // millimetres over its own pixels, so a merged pair anywhere else on the frame cannot move it. Null until he picks.
  const [calTooth, setCalTooth] = useState<number | null>(null);
  const setField = useRef<HTMLInputElement | null>(null);
  // one source for the two panels: the protocol panel reads the same frame and the same worker reply
  useEffect(() => {
    onState?.(frame, search, removed);
  }, [frame, search, removed, onState]);
  const worker = useRef<Worker | null>(null);
  const reqId = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  /** One path for every search: the frame as loaded, and the frame with his exclusions applied. */
  const startSearch = useCallback((candidates: number[], frameWidthPx: number) => {
    if (candidates.length < 3) {
      // fewer than three boundaries cannot bound a single tooth
      setSearch({ busy: false, reply: null, error: null });
      return;
    }
    if (!worker.current) {
      worker.current = new Worker(new URL("../lib/shapeWorker.ts", import.meta.url), { type: "module" });
    }
    const id = ++reqId.current;
    setSearch({ busy: true, reply: null, error: null });
    worker.current.onmessage = (e: MessageEvent) => {
      const r = e.data as ShapeReply & { error?: string };
      if (r.id !== id) return;
      // the search's own answer, so a probe can read the arrangement the page actually scored instead of the table
      (globalThis as any).__lumLastReply = r;
      setSearch({ busy: false, reply: r, error: r.error ?? null });
    };
    worker.current.postMessage({ id, candidates, frameWidthPx, frontal: (globalThis as { __lumFrontalProportions?: number }).__lumFrontalProportions ? 1 : 0 });
  }, []);

  /** Tap a column to leave it out of the search, or tap it again to put it back. */
  const toggleColumn = useCallback(
    (i: number) => {
      if (!frame) return;
      const next = removed.includes(i) ? removed.filter((v) => v !== i) : [...removed, i];
      setHistory((h) => [...h, removed]);
      setRemoved(next);
      startSearch(
        frame.candidates.filter((_, j) => !next.includes(j)),
        frame.width,
      );
    },
    [frame, removed, startSearch],
  );

  const undoRemoval = useCallback(() => {
    if (!frame || !history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setRemoved(prev);
    startSearch(
      frame.candidates.filter((_, j) => !prev.includes(j)),
      frame.width,
    );
  }, [frame, history, startSearch]);

  useEffect(() => setCopied(false), [removed]);

  /**
   * The exclusion set as one short token, so he can paste it into a message instead of typing numbers.
   * A local file is not always a secure context, so the field is selected when the clipboard refuses.
   */
  const copySet = useCallback(async () => {
    if (!frame) return;
    const text = removed.length ? setCompact(removed) : "none";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      return;
    } catch {
      // fall through to the field
    }
    const field = setField.current;
    if (!field) return;
    field.focus();
    field.select();
    try {
      if (document.execCommand("copy")) setCopied(true);
    } catch {
      // the field is on screen and selected either way
    }
  }, [frame, removed]);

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
      // A neutral reference in the frame is used before anything else reads the pixels: strokes, mask and contacts all
      // see the balanced frame. With no reference found nothing is changed and the page says so.
      const patchLook = findNeutralPatch(data, width, height);
      if (patchLook.patch) applyPatch(data, patchLook.patch);
      const masks = strokeMasks(data, width, height);
      const res = candidateBoundaries(masks);
      // Detection runs first and is the default: his strokes are read where they exist, but the page no longer needs
      // them to find the teeth. Seven detected contacts go straight into the width search.
      const det = detectBoundaries(data, width, height);
      const contactFrac = contactFractions(data, width, height, det.boundaries);
      const fromDetect = det.boundaries.length >= 7;
      const loaded: LoadedFrame = {
        label: file.name,
        width,
        height,
        detect: det,
        contactFrac,
        fromDetect,
        patch: patchLook.patch,
        candidates: fromDetect ? det.boundaries : res.candidates,
        contactClusters: res.contactClusters,
        fillsAdded: res.fillsAdded,
        gapPx: res.gapPx,
        incisal: incisalProfile(masks),
      };
      // the page's own state, so a test can read exactly what the page read instead of rebuilding the pipeline beside it
      (globalThis as any).__lumLastFrame = loaded;
      setFrame(loaded);
      setRemoved([]);
      setHistory([]);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(file);
      });
      canvas.width = 0;
      canvas.height = 0; // the pixels are gone once the numbers exist
      startSearch(fromDetect ? det.boundaries : res.candidates, width);
    } catch (err) {
      setSearch({ busy: false, reply: null, error: `Could not read that image: ${String((err as Error)?.message ?? err)}` });
    }
  }

  const best = search.reply?.best ?? null;
  // the seven the width fit chose, so the panel can show the rejected candidates as rejected
  const chosen = best?.boundaries ?? [];
  // the ends of the enamel row are where the teeth pass under the lip: a fit that rests on one is not placeable
  const unplaceable = frame?.fromDetect ? frame.detect.unplaceable : [];
  const blocked = best ? best.boundaries.filter((b) => unplaceable.includes(b)) : [];
  // a tooth is unknown when either of the two contacts that bound it is unplaceable: no width, no range, no proposal
  const unknownIdx = best
    ? best.mm.map((_, i) => i).filter((i) => unplaceable.includes(best.boundaries[i]) || unplaceable.includes(best.boundaries[i + 1]))
    : [];
  // the same scored arrangements, read across instead of picked: no second search and no re-scoring
  const spread = search.reply?.spread ?? null;
  const unpinned = best && spread && spread.n ? spread.span.map((v, i) => (v > AGREEMENT_MAX_MM ? i : -1)).filter((i) => i >= 0) : [];
  // only the two outermost boundaries can be a lower bound, and each is tested on its outer side: the arch ends there
  const lower = useMemo(() => lowerBoundsOf(frame, best), [best, frame]);

  // a tooth whose bounding contact is under the lip has no width at all, so it is not measurable and not a minimum
  const lowerIdx = best ? best.mm.map((_, i) => i).filter((i) => lower[i] && !unknownIdx.includes(i)) : [];
  const measurableIdx = best ? best.mm.map((_, i) => i).filter((i) => !lower[i] && !unknownIdx.includes(i)) : [];
  // A contact cannot be placed more finely than the cell the mask is read on, and a width sits between two contacts, so
  // a width carries twice that in millimetres at this frame's own scale. It is printed beside the table because a margin
  // smaller than it is not a difference the photograph can resolve.
  const contactUncMm = best ? (2 * DETECT_STEP_PX) / best.k : NaN;
  // A row that misses the published profile by more than this frame can resolve is not a width table, it is a refusal:
  // the limit is the frame's own contact placement, so it moves with the photograph and is not a chosen constant.
  const fitLimitMm = best ? fitResidualLimitMm(best.k, DETECT_STEP_PX) : NaN;
  // Two questions, two answers. Is this six teeth? That is structural and the gate: an ordering no dentition produces, a
  // width far outside its published range, or two sides of one mouth that cannot be the same tooth. How far is this mouth
  // from the published profile? That is a measurement, reported as a deviation, and never a reason to refuse: no real
  // patient matches a population mean to the frame's own noise floor.
  const structure = best ? sixToothStructure(best.mm) : null;
  const fitRefused = structure ? !structure.ok : false;
  const profileDeviationMm = best ? best.rms : NaN;
  /**
   * Per-tooth height, and where the cervical end came from. The cervical end is the enamel's own top in that tooth's
   * own columns; a tooth that did not measure borrows its partner across the midline and the row says so; when neither
   * measured, or the seven contacts were chosen out of more than seven candidates so the teeth are not identified, the
   * height is refused in the row with the reason. No height is ever filled from the paper value.
   */
  const ROW_CLASS = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;
  const calMm = Number(calTxt.replace(",", "."));
  const calOk = Number.isFinite(calMm) && calMm > 3 && calMm < 15;
  // A six-tooth fit is only a scale when it identified six teeth. Two checks, both anatomical rather than chosen: the fit
  // must be inside this frame's own contact placement, and it must not put a lateral wider than the central on its side,
  // which no projection does. A frame with five crowns fails the second (9.50 lateral against a 7.66 central), and then
  // its widths refuse too: a plausible-looking row of six labels is worse than no row.
  const widthPxOf = best ? best.boundaries.slice(1).map((b, i) => b - best.boundaries[i]) : [];
  // The same merge guard on the assumed-average path: the six-tooth row's widths come from the table's proportions
  // rather than a caliper, so a merged interval there divides an assumed average across two teeth just as silently.
  const rowMerged = (() => {
    if (!best || best.mm.length < 2) return false;
    const ws = [...best.mm].sort((x, y) => y - x);
    return ws[0] > ws[1] * 1.35;
  })();
  const verdict = widthVerdict(search.reply);
  const lateralWiderThanCentral = verdict.lateralWider;
  const widthsUntrusted = verdict.untrusted || rowMerged;
  const widestPx = widthPxOf.length ? Math.max(...widthPxOf) : NaN;
  // A width in millimetres is the interval in pixels times the scale, and neither the fit nor a tooth's identity enters
  // that multiplication. So with the caliper set, the widths print even when the six-tooth fit is refused, and only the
  // comparison to published values is withheld: same two gates as the heights, one column over.
  // The caliper is bound to a NAMED tooth, not to the widest interval: the widest interval is the caliper by
  // construction, so it can never be wrong and every other width inherits its error. Position 3 is the default because
  // on a front six that is a central incisor, which is the tooth a clinician measures.
  const calPickSix = calTooth != null && calTooth >= 0 && calTooth < widthPxOf.length ? calTooth : widthPxOf.length >= 3 ? 2 : null;
  const calToothPx = calPickSix != null ? widthPxOf[calPickSix] : NaN;
  const widthRowsPrint = widthsUntrusted && calOk && Number.isFinite(calToothPx) && calToothPx > 0;
  // The scale: the user's caliper width first, because it is a measurement they made; the six-tooth fit only when it
  // identified six teeth. With neither there is no scale, and the row says exactly that.
  const mmPerPx = calOk && Number.isFinite(calToothPx) && calToothPx > 0
    ? calMm / calToothPx
    : !widthsUntrusted && best
      ? 1 / best.k
      : null;
  // A scale taken from the six-tooth fit is NOT independent of the six teeth it then scores: the fit picks the
  // arrangement whose widths best match the published profile, so its widths land near paper by construction and its
  // margins are residuals of that fit, not validation of the measurement. Only a caliper width, measured by a person on
  // the tooth, is an outside scale. The page must never read the six-tooth route's margins as agreement with the papers.
  const scaleSource = calOk && mmPerPx != null
    ? `scale from your caliper width (${calMm} mm, on position ${(calPickSix ?? 0) + 1})`
    : mmPerPx != null
      ? "scale from the six-tooth fit"
      : null;
  const rowTeeth = frame && frame.fromDetect && frame.detect.boundaries.length === 7 && frame.detect.teeth.length === 6 ? frame.detect.teeth : null;
  // Identity does not enter the height multiplication: the height in millimetres is the enamel run in pixels times a
  // scale, and the scale comes from the user's caliper. So when the caliper is set and the identity gate has failed, the
  // millimetres still print and only the comparison to published values is withheld. What a label cannot be dropped for
  // is the anatomical bound: no published crown height lies outside the union of the three classes, so a read outside it
  // is not one crown whatever tooth it is, and that check survives an unknown label.
  const clampCrownRows = ["maxillary_central", "maxillary_lateral", "maxillary_canine"]
    .map((t) => CLAMP_VERDICTS.find((r) => r.landmark === "clinical_crown_height" && r.tooth === t))
    .filter((r): r is NonNullable<typeof r> => r != null && r.low != null && r.high != null);
  const unionCrown = clampCrownRows.length
    ? { low: Math.min(...clampCrownRows.map((r) => r.low!)), high: Math.max(...clampCrownRows.map((r) => r.high!)) }
    : { low: 5.7, high: 11.9 };
  // One width per tooth, on one scale. When the caliper is set, that is the interval in pixels times the caliper's own
  // scale; the fit's scale is only used when there is no caliper at all. A table that printed its widths at the fit's
  // scale and its heights at the caliper's would be two measurements wearing one column heading.
  const widthMmAt = (i: number): number =>
    best ? (calOk && mmPerPx != null ? (best.boundaries[i + 1] - best.boundaries[i]) * mmPerPx : best.mm[i]) : NaN;
  // Left against right, reported and never gated. The published data (Cao 2023, 100 Han adults with normal occlusion,
  // intraoral scans) puts the largest homologous anterior difference at 0.11 mm, but no study reports the standard
  // deviation of a within-mouth left-minus-right difference, so no paper says how far apart one person's two centrals may
  // legitimately be. Per-side SDs are 0.52 to 1.14 mm and published photo repeatability is about 0.5 mm, so a difference
  // under about 1 mm is ordinary anatomy and cannot be separated from our own error. Above that the page asks for a look
  // at the patient; it does not call the patient asymmetric and it never refuses an arrangement for symmetry.
  // The range across readings, when more than one reading produced a structurally valid six on this frame. It is the
  // only honest error bar available per tooth: the readings measure the same teeth from different properties of the same
  // pixels, so where they disagree, that is what this frame can and cannot resolve.
  const readSpread = frame?.fromDetect
    ? ((frame.detect.debug as { spread?: { readings: number; low: number[]; high: number[] } }).spread ?? null)
    : null;
  const symmetryPairs = best
    ? ([[2, 3, "central"], [1, 4, "lateral"], [0, 5, "canine"]] as const)
        .map(([a, b, name]) => {
          const wa = widthMmAt(a);
          const wb = widthMmAt(b);
          return Number.isFinite(wa) && Number.isFinite(wb) ? { name, wa, wb, diff: Math.abs(wa - wb) } : null;
        })
        .filter((row): row is { name: "central" | "lateral" | "canine"; wa: number; wb: number; diff: number } => row !== null)
    : [];
  const heights = best
    ? best.mm.map((mm, i) => {
        const cls = ROW_CLASS[i] as Parameters<typeof measuredCrownHeight>[0]["toothClass"];
        const own = rowTeeth?.[i];
        const partner = rowTeeth?.[5 - i];
        // The run read: the tooth's longest unbroken enamel run in its own columns, at the picture's own resolution. On a
        // retracted frame that is the incisal edge to the free gingival margin, so the height comes off gum that is in
        // the pixels. The band's first-to-last extent is not a crown on either kind of frame.
        let cervicalY: number | null = own && Number.isFinite(own.y0r) ? own.y0r : null;
        let incisalY: number | null = own && Number.isFinite(own.y1r) ? own.y1r : null;
        let source = "read in this tooth's own columns";
        if (cervicalY == null && partner && Number.isFinite(partner.y0r)) {
          cervicalY = partner.y0r;
          if (incisalY == null && Number.isFinite(partner.y1r)) incisalY = partner.y1r;
          source = "mirrored from the partner across the midline";
        }
        if (!rowTeeth) source = "no per-tooth read: the seven were chosen from more than seven candidates";
        if (scaleSource) source = `${source} · ${scaleSource}`;
        const h = measuredCrownHeight({
          cervicalY,
          incisalY,
          widthPx: best.boundaries[i + 1] - best.boundaries[i],
          toothClass: cls,
          mmPerPx,
        });
        const band = paperBandFor(cls);
        const paperRatio = (band.low + band.high) / 2;
        const paperH = paperRatio > 0 ? (Number.isFinite(widthMmAt(i)) ? widthMmAt(i) / paperRatio : null) : null;
        // A height is printed only when the vertical read is one crown. The enamel band is read from the top of the
        // enamel to the bottom of it in the tooth's own columns, and on a smile frame that span crosses both arches:
        // 20 mm on the sample frame, which is two crowns and not a measurement of either. The paper band is the gate -
        // a width/height outside twice the published band means this read is not a crown - and the row refuses with
        // that reason instead of printing a number that looks possible.
        // The published clinical crown height is the gate a ratio cannot be: the canine and lateral ratio bands are wide
        // enough to admit a 20 mm span, and 20 mm is two arches. So a height must also sit inside the literature's own
        // crown-height clamp for that tooth, which is the one hard anatomical bound in the clamp layer.
        const clampTooth = cls === "central" ? "maxillary_central" : cls === "lateral" ? "maxillary_lateral" : "maxillary_canine";
        const clampRow = CLAMP_VERDICTS.find((r) => r.landmark === "clinical_crown_height" && r.tooth === clampTooth);
        const clamp = clampRow && clampRow.low != null && clampRow.high != null ? { low: clampRow.low, high: clampRow.high } : null;
        const outsideClamp = clamp != null && h.heightMm != null && (h.heightMm < clamp.low || h.heightMm > clamp.high);
        const outsideUnion = h.heightMm != null && (h.heightMm < unionCrown.low || h.heightMm > unionCrown.high);
        // Two gates, not one. The scale gate decides whether a millimetre exists at all; the identity gate decides whether
        // the row may be compared to published values. With the caliper set and the six teeth unidentified, the height
        // prints and Paper H, Diff and Margin stay blank.
        const ok = mmPerPx != null && h.heightMm != null && (widthsUntrusted ? !outsideUnion : h.state !== "flag" && !outsideClamp);
        const outside = widthsUntrusted
          ? outsideUnion && h.heightMm != null
            ? (h.heightMm > unionCrown.high ? "high" : "low")
            : null
          : outsideClamp && h.heightMm != null && clamp
            ? (h.heightMm > clamp.high ? "high" : "low")
            : null;
        // The module's own reason says the ratio was "printed and flagged"; here the row refuses instead, so the row
        // carries the numbers that made it refuse and nothing else.
        const why = mmPerPx == null
          ? widthsUntrusted
            ? "the six teeth were not identified on this frame and there is no calibration, so there is no scale: enter the central incisor's width in millimetres and this height prints"
            : "no six-tooth fit on this frame and no calibration, so there is no scale: enter the central incisor's width in millimetres and this height prints"
          : widthsUntrusted
            ? outsideUnion
              ? `the read spans ${h.heightMm!.toFixed(1)} mm; no published crown height falls outside ${unionCrown.low}-${unionCrown.high} mm (lateral 5.7-10.6, canine 6.8-11.5, central 7.4-11.9), so this span is not one crown and no height is printed`
              : h.reason
            : outsideClamp && clamp
              ? `the read spans ${h.heightMm!.toFixed(1)} mm; the published crown height for a ${cls} is ${clamp.low}-${clamp.high} mm, so this span is not one crown and no height is printed`
              : h.heightMm != null && h.state === "flag" && h.window && h.ratio != null && h.widthMm != null
                ? `the read spans ${h.heightMm.toFixed(1)} mm on a ${h.widthMm.toFixed(2)} mm width, a width/height of ${h.ratio.toFixed(2)}; twice the paper band is ${h.window[0].toFixed(2)}-${h.window[1].toFixed(2)}, so that span is not one crown and no height is printed`
                : h.reason;
        // Paper H is the height the paper's width/height implies at the measured width, so with the width refused it is
        // arithmetic on a disowned number and is not printed.
        const shownPaperH = widthsUntrusted ? null : paperH;
        // Paper H is arithmetic on this row's measured width, not a published crown height: it is the height the paper's
        // width/height implies at that width. So it can only be as good as the width's identity, and when it lands outside
        // the published crown height for this row's label the width in the row is not that tooth's width. The value is
        // kept and daggered, because that contradiction is the useful thing on the row.
        const paperOut = clamp != null && shownPaperH != null && (shownPaperH < clamp.low || shownPaperH > clamp.high);
        return { h, source, paperH: shownPaperH, paperOut, clamp, ok, why, outside, diff: ok && shownPaperH != null ? h.heightMm! - shownPaperH : null };
      })
    : [];
  // Every row whose read sits outside its own width-over-height band, named on the page rather than only in a refusal
  // reason: a tooth outside the band its own papers give is the one thing on the table that is a contradiction, not a
  // precision question.
  const outsideBandIdx = heights.map((r, i) => (r && r.outside ? i : -1)).filter((i) => i >= 0);
  // Teeth whose own-column read inside their row's band came back empty. That is not a missing measurement to be left as
  // a blank row: it means the crown is not in the arch the row is centred on, so the page says which ones and why.
  const notInArchIdx = rowTeeth
    ? rowTeeth.map((t: any, i: number) => (Number.isFinite(t?.y0r) && Number.isFinite(t?.y1r) ? -1 : i)).filter((i: number) => i >= 0)
    : [];
  // Six independent bad reads do not all fail on the same side. When they do, the common factor is the scale the six
  // widths set, and the row has to say that instead of blaming the gum: a 15.9 mm "crown" from a 415 px run is a scale
  // error, and giving the read as the reason would be the wrong explanation of a right refusal.
  const outsideDirs = heights.map((r) => r.outside).filter((d): d is "high" | "low" => d != null);
  // Too tall on every tooth is one scale that is too small; too short on every tooth is a visible crown cut short by the
  // lip or by the cervical third, which is a different fault with a different sentence.
  const allOutside = heights.length >= 4 && outsideDirs.length === heights.length && new Set(outsideDirs).size === 1;
  const scaleSuspect = allOutside && outsideDirs[0] === "high";
  const cutShort = allOutside && outsideDirs[0] === "low";
  const spanMm = (() => {
    const v = heights.map((r) => r.h.heightMm).filter((x): x is number => x != null);
    return v.length ? `${Math.min(...v).toFixed(1)}-${Math.max(...v).toFixed(1)} mm` : "";
  })();
  if (scaleSuspect || cutShort) {
    for (const r of heights) {
      r.ok = false;
      r.diff = null;
      r.why = scaleSuspect
        ? `the read is one crown's two ends, but at this frame's scale it comes out ${r.h.heightMm!.toFixed(1)} mm; all six come out ${spanMm}, which is one scale error rather than six reads, and the six-tooth fit that sets the scale is what is wrong here`
        : `the read is ${r.h.heightMm!.toFixed(1)} mm; all six come out ${spanMm}, shorter than a published crown, so what is read here is the crown that is visible and not the whole crown: the lip or the gum is over it`;
    }
  }
  // The shared sentence is for a frame where nothing prints. When the identity gate fails but the caliper gives a scale,
  // heights do print, so each refused row carries its own reason (the anatomical bound) and the note says why there is
  // no paper comparison.
  const sharedWhy = scaleSuspect || cutShort || (widthsUntrusted && heights.length > 0 && heights.every((r) => !r.ok));
  const inRange = best ? measurableIdx.filter((i) => inPublishedRange(SIX[i], best.mm[i])).length : 0;

  // A frame that carries fewer than six crowns cannot be fitted to the six-tooth profile, and forcing it produces
  // fragments rather than a table: on the retracted panel the fit's six intervals ran at 1.9 to 2.4 times their own width
  // in height, where a crown is 0.95 to 1.67 (the papers' own sanity bounds, inverted). So when the fit cannot place at
  // least four of its six widths inside the published ranges, the frame is read as crowns instead of as a front six:
  // the boundaries that pass the shadow-line test are kept, and the partition is the one whose every interval is a crown
  // by that same ratio. Two crowns on a frame that carries two is the answer, not a failure.
  const crownPartition: CrownPartition | null = (() => {
    if (!frame) return null;
    const det = frame.detect;
    const b = det.boundaries;
    if (b.length < 3) return null;
    const keep: number[] = [];
    b.forEach((x, i) => {
      const isEnd = i === 0 || i === b.length - 1;
      const frac = frame.contactFrac[i];
      if (isEnd || (Number.isFinite(frac) && frac >= CONTACT_FRAC_MIN)) keep.push(x);
    });
    if (keep.length < 3) return null;
    const runs: { y0: number; y1: number }[] = [];
    for (let k = 0; k + 1 < keep.length; k++) {
      let num = 0;
      let den = 0;
      for (const t of det.teeth) {
        if (t.x0 >= keep[k] - 1 && t.x1 <= keep[k + 1] + 1 && Number.isFinite(t.y0r) && t.y1r > t.y0r) {
          const w = t.x1 - t.x0;
          num += (t.y1r - t.y0r) * w;
          den += w;
        }
      }
      runs.push({ y0: 0, y1: den > 0 ? num / den : NaN });
    }
    return chooseCrownPartition(keep, runs);
  })();
  // A crown is complete on this frame when both of the lines that bound it are contacts the shadow-line test accepted.
  // A partition that keeps the band's own ends has two crowns cut by the frame edge, and their widths are fragments of
  // themselves, so only their heights are given.
  const bandEnds = frame ? [frame.detect.boundaries[0], frame.detect.boundaries[frame.detect.boundaries.length - 1]] : [];
  const isComplete = (x0: number, x1: number) =>
    !bandEnds.some((e) => Math.abs(e - x0) < 1 || Math.abs(e - x1) < 1);
  // The crown table is only shown when the frame really is a crown frame: a partition has to exist. Without one the page
  // keeps the six-tooth refusal path, which still says what it could not read, rather than going silent.
  // A partition that calls one interval much wider than the next has merged two teeth: the split rule elsewhere on the
  // frame treats 1.35 of a neighbour as two teeth in one block, so the same ratio is what makes a partition unusable.
  // A merged interval is not just a wrong row - it is a wrong SCALE, and the scale is what every other width inherits.
  const crownMergeGuard = (() => {
    if (!crownPartition) return false;
    const ws = crownPartition.intervals.map((iv) => iv.widthPx).sort((x, y) => y - x);
    return ws.length >= 2 && ws[0] > ws[1] * 1.35;
  })();
  const crownShown = crownMergeGuard ? null : crownPartition;

  const crownMode = frame != null && (best == null || inRange < 4) && crownShown != null;
  // Structures the frame carries but the table cannot: the ones the frame edge cuts, outside the partition's own span.
  const crownDropped = (() => {
    if (!crownPartition || !frame) return 0;
    const a = crownPartition.boundaries[0];
    const b = crownPartition.boundaries[crownPartition.boundaries.length - 1];
    return frame.detect.teeth.filter((t) => t.x1 <= a + 1 || t.x0 >= b - 1).length;
  })();
  const crownWidest = crownPartition
    ? Math.max(0, ...crownPartition.intervals.filter((iv) => isComplete(iv.x0, iv.x1)).map((iv) => iv.widthPx))
    : 0;
  // Default to the third position, which on a partition of five or six is a central incisor - the tooth a clinician
  // measures. He can move it with the picker; without a default the page would print nothing until he found the picker,
  // and a page that prints nothing is not a measurement either.
  const calPick =
    crownShown && calTooth != null && calTooth >= 0 && calTooth < crownShown.intervals.length
      ? calTooth
      : crownShown && crownShown.intervals.length >= 3
        ? 2
        : null;
  const calToothIv = calPick != null && crownShown ? crownShown.intervals[calPick] : null;
  const crownScale =
    calToothIv && calOk && isComplete(calToothIv.x0, calToothIv.x1) && calToothIv.widthPx > 0
      ? calMm / calToothIv.widthPx
      : null;
  // A crown whose own-column read inside its row's band came back empty is not in that row's arch: the band search found
  // nothing that is one crown in its columns. That is a fact about where the crown sits, not a missing measurement, and
  // the page says it rather than leaving a blank row to be read as a failed measurement.
  const crownNotInArch = crownShown
    ? crownShown.intervals.filter((iv) => !Number.isFinite(iv.heightPx)).length
    : 0;
  const crownRows = crownShown
    ? crownShown.intervals.map((iv, i) => ({
        // Left to right, no side: a frame that carries two crowns has no midline to name a side from.
        label: `position ${i + 1}`,
        complete: isComplete(iv.x0, iv.x1),
        widthMm: crownScale != null && isComplete(iv.x0, iv.x1) ? iv.widthPx * crownScale : null,
        heightMm: crownScale != null && Number.isFinite(iv.heightPx) ? iv.heightPx * crownScale : null,
        heightPx: iv.heightPx,
        ratio: iv.ratio,
      }))
    : [];

  return (
    <section className="mb-6 rounded border border-white/15 p-3">
      <h2 className="text-sm font-semibold text-white/80">Measure a frame</h2>
      <p className="mt-1 text-xs text-white/50">
        The photograph is read in this tab and dropped. Nothing is uploaded and nothing is stored.
      </p>
      {frame ? (
        <p className="mt-1 text-xs text-white/50">
          {frame.patch
            ? `A neutral reference was found in this frame, covering ${(frame.patch.areaFrac * 100).toFixed(1)} percent of it, and the frame was balanced to it before anything was read: exposure and colour come from that reference and not from a guess.`
            : "No neutral reference is in this frame, so exposure and white balance are uncorrected and the reading carries that."}
        </p>
      ) : null}
      <div className="mt-3">
        <CaptureGuide />
      </div>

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

      {frame && preview ? (
        <div className="mt-3">
          <p className="text-sm font-medium text-white/85">
            {frame.fromDetect ? "Which lines are contacts?" : "Which strokes are contacts?"}
          </p>
          <p className="mt-1 text-xs text-white/60">
            Tap a column to leave it out of the search, and tap it again to put it back. Your photograph stays in this
            tab: it is drawn here, never uploaded and never stored.
          </p>
          <div className="relative mt-2 overflow-hidden rounded border border-white/15">
            <img src={preview} alt="" className="block w-full" />
            {frame.candidates.map((x, i) => {
              // A column with no gum or lip above its enamel top is not on the arch: it is not drawn here, so the picture
              // does not show a clinician sixteen lines across a beard. Display only - the column stays in the search and
              // in every number, and a column the fit chose is always drawn, because it carries a measurement.
              if (frame.fromDetect && outsideSix(x) && !frame.detect.six.includes(x)) return null;
              const gap = (frame.candidates[i + 1] ?? frame.width) - x;
              const bandPx = Math.max(18, Math.min(gap, 52));
              const left = ((x - bandPx / 2) / frame.width) * 100;
              const width = (bandPx / frame.width) * 100;
              const out = removed.includes(i);
              return (
                <button
                  key={`${x}-${i}`}
                  type="button"
                  onClick={() => toggleColumn(i)}
                  aria-pressed={out}
                  aria-label={`column ${i + 1}`}
                  className="absolute top-0 h-full"
                  style={{ left: `${left}%`, width: `${width}%` }}
                >
                  <span
                    className={`absolute left-1/2 -translate-x-1/2 rounded-full px-[3px] text-[9px] font-bold leading-[13px] ${
                      i % 2 === 0 ? "top-1" : "top-5"
                    } ${out ? "bg-red-600 text-white line-through" : "bg-sky-600 text-white"}`}
                  >
                    {i + 1}
                  </span>
                  <span
                    className={`absolute left-1/2 top-0 h-full w-[2px] -translate-x-1/2 ${out ? "bg-red-500/60" : "bg-sky-400/55"}`}
                  />
                </button>
              );
            })}
          </div>
          {/* His exclusion set, in the largest type on this panel: it has to survive a screenshot at half size. */}
          <div className="mt-2 rounded border border-white/20 bg-black/40 px-3 py-2">
            <p className="text-lg font-bold leading-tight text-white">
              {removed.length
                ? `Left out: ${setSpoken(removed)} of ${drawnCount} columns.`
                : `Left out: none of ${drawnCount} columns.`}
              {hiddenCount
                ? ` ${hiddenCount} ${hiddenCount === 1 ? "column" : "columns"} outside the front six ${hiddenCount === 1 ? "is" : "are"} not drawn.`
                : ""}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                ref={setField}
                readOnly
                value={removed.length ? setCompact(removed) : "none"}
                aria-label="exclusion set"
                className="w-32 rounded border border-white/25 bg-black/40 px-2 py-1 font-mono text-sm text-white"
              />
              <button
                type="button"
                onClick={() => void copySet()}
                className="rounded border border-white/30 px-2 py-1 text-xs text-white/80"
              >
                {copied ? "Copied" : "Copy set"}
              </button>
              <button
                type="button"
                onClick={undoRemoval}
                disabled={!history.length}
                className="rounded border border-white/25 px-2 py-1 text-xs text-white/70 disabled:opacity-40"
              >
                Undo
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {frame && preview && frame.detect.teeth.length ? (
        <div className="mt-3 rounded border border-white/15 p-2" data-chosen={(search.reply?.best?.boundaries ?? []).join(",")}>
          <p className="text-sm font-medium text-white/85">What I found without your strokes</p>
          <p className="mt-1 text-xs text-white/70">{frame.detect.note}</p>
          <div className="relative mt-2 overflow-hidden rounded border border-white/15">
            <img src={preview} alt="" className="block w-full" />
            {frame.detect.boundaries.filter((x) => !(((frame.detect as { unbounded?: number[] }).unbounded ?? [])).includes(x) || chosen.includes(x)).map((x, i) => {
              // drawn over the crowns only, not across the whole photograph
              const top = Math.max(0, Math.min(...frame.detect.teeth.map((t) => t.y0)) * 0.9);
              const bot = Math.min(frame.height, Math.max(...frame.detect.teeth.map((t) => t.y1)) * 1.06);
              return (
                <span
                  key={`d-${x}-${i}`}
                  className={`absolute ${
                    frame.detect.unplaceable.includes(x)
                      ? "w-0 border-l-2 border-dashed border-yellow-400"
                      : `w-[2px] ${frame.detect.weak.includes(x) ? "bg-rose-400" : chosen.includes(x) ? "bg-emerald-400" : "bg-white/25"}`
                  }`}
                  style={{
                    left: `${(x / frame.width) * 100}%`,
                    top: `${(top / frame.height) * 100}%`,
                    height: `${((bot - top) / frame.height) * 100}%`,
                  }}
                />
              );
            })}
          </div>
          <p className="mt-1 text-xs text-white/50">
            {(() => {
              const hidden = frame.detect.boundaries.filter(
                (x) => (((frame.detect as { unbounded?: number[] }).unbounded ?? [])).includes(x) && !chosen.includes(x),
              ).length;
              const drawn = frame.detect.boundaries.length - hidden;
              return `${drawn} candidate contacts drawn${hidden ? `, and ${hidden} not drawn because there is no gum or lip above them` : ""}. Green are the seven the width fit chose for the front six; grey are the ones it rejected; red is a contact the page put in itself, by splitting one block of enamel that held two teeth.`;
            })()}{" "}
            {frame.detect.unplaceable.length
              ? `${frame.detect.unplaceable.length === 1 ? "The dashed yellow line is" : "The two dashed yellow lines are"} where the enamel tapers away under the lip: ${frame.detect.unplaceable.length === 1 ? "that is not a contact" : "those are not contacts"} I can place.`
              : "No line here is under the lip."}{" "}
            The check reads the visible height of the outermost crown on each side, so where bright lip runs into the
            enamel an end that is under the lip can read as placeable. The photograph is read in this tab and dropped.
          </p>
        </div>
      ) : null}

      {frame ? (
        <p className="mt-2 text-xs text-white/50">
          {frame.fromDetect
            ? `${frame.label}, ${frame.width} by ${frame.height} px: ${frame.candidates.length} candidate contacts read from the frame's own pixels, with no strokes needed. Tap a line to leave it out.`
            : `${frame.label}, ${frame.width} by ${frame.height} px: ${frame.candidates.length} boundary candidates from ${frame.contactClusters} contact clusters, ${frame.fillsAdded} filled from the incisal or gum stroke. Detection could not place seven contacts on this frame, so these are his strokes.`}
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
            {search.reply.partial.measured} {search.reply.partial.measured === 1 ? "tooth" : "teeth"} this frame bounds.
          </p>
          <table className={"mt-2 w-full border-collapse text-sm" + (fitRefused ? " hidden" : "")}>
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
                    <td className="whitespace-nowrap border-b border-white/10 py-1 pr-2">
                      {widthsUntrusted ? positionLabel(i) : toothLabel(i)}
                      {!widthsUntrusted && SIX[i] === "canine" ? <span className="text-white/50"> §</span> : null}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums">{mm.toFixed(2)}</td>
                    <td className="border-b border-white/10 py-1 pr-2 text-white/60">
                      {widthsUntrusted ? "-" : PROFILE[i].toFixed(2)}
                    </td>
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
                    <td className="border-b border-white/10 py-1 pr-2">{toothLabel(idx)}</td>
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
          <p className="mt-1 text-sm text-amber-200">
            No range across arrangements is printed on this frame. A range says how far the search could move a tooth
            between complete assignments, and this frame does not carry all six, so there is no such set to read.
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
            measured.{" "}
            There is no range across arrangements either: nothing was scored to read one from.
          </p>
          {/* two failures, two fixes: missing columns is a coverage problem, columns present and no fit is an
              annotation problem, and telling him to retake the photograph sends him to fix the wrong thing */}
          {frame && removed.length ? (
            <p className="mt-2 text-sm text-amber-200">
              {removed.length} of {frame.candidates.length} columns are left out by you, so the search ran on{" "}
              {frame.candidates.length - removed.length}. Put one back with Undo to see what it changes; if the frame fits
              only with a column you believe is not a contact, that is the disagreement worth looking at.
            </p>
          ) : frame && frame.fromDetect ? (
            <p className="mt-2 text-sm text-amber-200">
              The seven contacts I found on the frame&apos;s own pixels do not form the published profile at any scale
              this frame allows: the widths they leave are not the six anteriors&apos; proportions. That is a statement
              about the shape, not a measurement. If one of my lines is on the wrong edge, tap it to leave it out; if a
              contact is missing between two teeth I merged, say which pair and I will split it.
            </p>
          ) : frame && frame.candidates.length >= 7 ? (
            <p className="mt-2 text-sm text-amber-200">
              Your strokes are all there: {frame.candidates.length} candidate columns were read, more than the seven a
              complete frame needs, so this is not a missing boundary. What failed is the shape. No seven of them form the
              published profile at any scale this frame allows. Check the contacts your strokes mark - which column you
              meant as a canine edge, and which two you meant as one tooth&apos;s contacts - before taking the photograph
              again.
            </p>
          ) : null}
        </div>
      ) : null}

      {crownMode && crownRows.length ? (
        <div className="mt-3 rounded border border-white/15 p-3" data-testid="crown-table">
          <p className="text-lg font-semibold">
            {crownRows.length} crowns on this frame, not six
          </p>
          <p className="mt-1 text-sm leading-relaxed text-white/70">
            The six-tooth fit put two of its lines on shading inside a crown, so its six intervals were fragments: they run
            at 1.9 to 2.4 times their own width in height, where a crown is 0.95 to 1.67 by the papers&apos; own sanity
            bounds. What is printed here is the crowns themselves, on the lines that run darker than the crown either side
            of them over a real stretch of the crown&apos;s height, and on the partition in which every interval is a crown
            by that same ratio. Each height is the run in the crown&apos;s own columns from the incisal edge to the free
            gingival margin, read on the pixels - the gum line taken from the frame&apos;s own gum colour, not from the
            enamel mask, which stops short of it - times the scale.
          </p>
          <div className="mt-2 rounded border border-white/15 p-2">
            <label className="flex flex-wrap items-center gap-2 text-xs text-white/70">
              Central incisor width in mm (caliper)
              <input
                inputMode="decimal"
                value={calTxt}
                onChange={(e) => setCalTxt(e.target.value)}
                data-testid="design-cal-mm"
                className="w-16 rounded bg-white/10 px-2 py-1 text-sm text-white/90 outline-none"
                placeholder="8.5"
              />
              <span className="text-white/45">
                {crownScale != null
                  ? `Widths and heights use your ${calMm} mm as the scale, on position ${(calPick ?? 0) + 1}${calTooth == null ? " (the default: a central incisor - change it below if you measured a different tooth)" : ""}.`
                  : "The app needs one real measurement from you to turn pixels into millimetres: measure one front tooth's width with a caliper and type it here, then pick which crown you measured."}
              </span>
              {calOk && crownShown ? (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="text-white/45">I measured</span>
                  {crownShown.intervals.map((iv, i) => (
                    <button
                      key={`cal-${i}`}
                      type="button"
                      onClick={() => setCalTooth(i)}
                      disabled={!isComplete(iv.x0, iv.x1)}
                      className={
                        "rounded px-1.5 py-0.5 text-xs " +
                        (calTooth === i ? "bg-white/25 text-white" : "bg-white/10 text-white/70")
                      }
                    >
                      position {i + 1}
                    </button>
                  ))}
                </span>
              ) : null}
            </label>
          </div>
          <div className="mt-2 divide-y divide-white/10">
            {crownRows.map((r) => (
              <div key={r.label} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                <span className="text-sm font-medium text-white/80">{r.label}</span>
                <span className="text-sm tabular-nums text-white/70">
                  {r.widthMm != null ? `${r.widthMm.toFixed(2)} mm wide` : "width: cut by the frame"}
                  {r.heightMm != null ? (
                    <span className="text-white/85"> · {r.heightMm.toFixed(2)} mm tall</span>
                  ) : (
                    <span className="text-amber-300/90"> · no height: no scale</span>
                  )}
                  {Number.isFinite(r.ratio) ? <span className="text-white/45"> · h/w {r.ratio.toFixed(2)}</span> : null}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/60">
            {crownScale != null
              ? `Scale from your caliper width (${calMm} mm, on position ${(calPick ?? 0) + 1}, ${Math.round(calToothIv?.widthPx ?? 0)} px).`
              : "No scale on this frame: there is no six-tooth fit to take one from, so enter the central incisor's width in millimetres and the heights print."}{" "}
            {crownRows.some((r) => !r.complete)
              ? "A crown cut by the frame edge has no width on this frame, so only its height is given. "
              : ""}
            {crownDropped > 0
              ? `${crownDropped} further ${crownDropped === 1 ? "structure was" : "structures were"} dropped from this table: the frame edge cuts ${crownDropped === 1 ? "it" : "them"}, so ${crownDropped === 1 ? "its" : "their"} width on this picture is a fragment of ${crownDropped === 1 ? "itself" : "themselves"} and no height is printed from ${crownDropped === 1 ? "it" : "them"}. This frame carries ${crownRows.length + crownDropped} structures, of which ${crownRows.length} ${crownRows.length === 1 ? "is a crown" : "are crowns"} it can measure. `
              : ""}
            Nothing here is compared to the published widths, because a frame that carries fewer than six crowns is not a
            front six and the labels would be positions, not teeth.
            {crownNotInArch > 0
              ? ` ${crownNotInArch} of the ${crownRows.length} crowns on this frame are not found in their own arch: the read inside their own row's band came back empty for ${crownNotInArch === 1 ? "it" : "them"}, so ${crownNotInArch === 1 ? "it carries" : "they carry"} no height rather than a number taken from the arch above.`
              : ""}
          </p>
        </div>
      ) : null}

      {best && !crownMode ? (
        <>
          {/* What it measured, then what it could not, in that order: a partial answer, never a failure heading. */}
          {fitRefused && !widthRowsPrint ? (
            <div className="mt-3 rounded border border-amber-400/40 p-3">
              <p className="text-lg font-semibold">
                These six are not a front six: {structure && structure.reasons.length ? structure.reasons.join("; ") : "the row does not hold as six teeth"}.
              </p>
              <p className="mt-1 text-sm text-white/70">
                This is a statement about the shape, not about how far the mouth sits from the published average: a mouth
                that is merely unusual passes this test, and its deviation from the profile is printed beside the table.
                What fails here is the ordering itself - a lateral wider than the tooth beside it, a width far outside
                every published range for that position, or two sides that cannot be the same mouth. Nothing is printed
                and nothing is proposed. If one of my lines is on the wrong edge, tap it to leave it out; if a contact is
                missing between two teeth I merged, say which pair and I will split it.
              </p>
              {heights.some((r) => r.h.heightPx != null) ? (
                <p className="mt-2 text-sm text-white/70">
                  The crowns&apos; own two ends are read on this frame, incisal edge to free gingival margin:{" "}
                  <span className="text-white/85">
                    {heights.map((r) => (r.h.heightPx != null ? Math.round(r.h.heightPx) : "-")).join(", ")} px
                  </span>{" "}
                  across the six. No millimetre height is printed, because the scale on this frame is not trustworthy:
                  the six-tooth fit is what turns pixels into millimetres here, and it is refused. A number taken off a
                  refused scale is not a crown height, it is arithmetic.
                </p>
              ) : null}
            </div>
          ) : null}
          {fitRefused ? null : (
          <p className="mt-3 text-lg font-semibold">
            {unknownIdx.length
              ? `Measured ${6 - unknownIdx.length} of 6 teeth on this frame. ${unknownIdx
                  .map((i) => sentenceCase(toothLabel(i)))
                  .join(" and ")} cannot be placed: the contact that bounds ${unknownIdx.length === 1 ? "it sits" : "them sits"} under the lip. `
              : ""}
            {(() => {
              const parts = [
                `${inRange} of ${measurableIdx.length} ${unknownIdx.length ? "measured" : "measurable"} widths sit inside the published ranges`,
              ];
              if (lowerIdx.length)
                parts.push(
                  `${lowerIdx.length === 1 ? "One more" : `${lowerIdx.length} more`} (${lowerIdx
                    .map((i) => toothLabel(i))
                    .join(", ")}) ${lowerIdx.length === 1 ? "prints" : "print"} as a minimum, not as a measurement, and ${lowerIdx.length === 1 ? "is" : "are"} not counted above`,
                );
              // The outer widths can be bounded on the outside by the band's extent edge - the column where the enamel
              // reading stops - rather than by a contact the fit found. Measured on the gate: that is true of the panel
              // frame and of the phone frame alike (the two-pass read cannot replace either edge), so it is said here
              // rather than hidden: a number bounded by where the reading stops is not a measurement of that tooth.
              const bb = best?.boundaries;
              const mouth = (frame?.detect.debug as { mouth?: [number, number, number, number] } | undefined)?.mouth;
              if (bb && bb.length === 7 && mouth) {
                const leftEdge = bb[0] === mouth[0];
                const rightEdge = bb[6] === mouth[2];
                if (leftEdge || rightEdge) {
                  const both = leftEdge && rightEdge;
                  parts.push(
                    `The ${both ? "outer two widths are" : leftEdge ? "first width is" : "last width is"} bounded on the outside by where the enamel reading stops on this photograph, not by a contact the fit found, so ${both ? "they are" : "it is"} not a measurement of ${both ? "those two teeth" : "that tooth"}'s width`,
                  );
                }
              }
              return `${parts.join(". ")}.`;
            })()}
          </p>
          )}
          {unknownIdx.length ? (
            <div className="mt-3">
              <CaptureGuide />
            </div>
          ) : null}
          {/* The arrangement is the headline, not a footnote: with the scale free, several assignments fit the
              published profile on one frame, so the ratios below are one candidate and not a finding. */}
          <p className="mt-2 text-sm text-white/80">
            {(search.reply?.subsets ?? 0).toLocaleString()}{" "}
            {(search.reply?.subsets ?? 0) === 1 ? "arrangement" : "arrangements"} of these candidates fit the published
            profile for this frame at its own scale
            {(search.reply?.subsets ?? 0) === 1
              ? ". One arrangement fitting is not the same as that arrangement being right: the ratios below rest on it alone."
              : ", so the assignment is not unique: the ratios below are one of them, not a finding."}
          </p>
          {/* the same scale-free check the fixture view leads with, computed from this frame's own selection. The stroke
              distances and the clinical tag stay off these rows: both are curated evidence about one specific frame. */}
          <ProportionList
            curated={false}
            items={proportionsToCentral(
              best.mm
                .map((mm, i) => ({ name: toothLabel(i), width_mm: mm, lower_bound: lower[i] ?? false, unknown: unknownIdx.includes(i) }))
                .filter((t) => !t.unknown),
            )}
          />
          <p className="mt-1 text-xs text-white/60">
            Ratios to the central on the same side, so the scale cancels and nothing here is fitted.
          </p>
          <p className="mt-1 text-xs text-white/60">
            Both published bands are measured on frontal photographs, and on a frontal photograph the canine reads narrow:
            in the Thai study its own mean widths are canine 4.91 mm, lateral 5.91 mm, central 8.13 mm. The Papers column
            above is the mesiodistal width (canine 8.00 mm), which is a different measurement of the same tooth. So a
            canine/lateral ratio near 1.1 here is the frontal width of the canine, not a contradiction of the width table,
            and the SD distances below are against a frontal ratio while the widths above are against mesiodistal means.
          </p>
          {unknownIdx.length ? (
            <p className="mt-1 text-xs text-amber-200">
              The ratio for {unknownIdx.map((i) => toothLabel(i)).join(" and ")} is not printed: it rests on
              a contact under the lip, so there is no width to divide.
            </p>
          ) : null}
          <p className="mt-2 text-xs text-white/50">
            k {best.k.toFixed(2)} px/mm, {search.reply?.subsets.toLocaleString()} arrangements scored,{" "}
            {search.reply?.stats.branches.toLocaleString()} branches in {search.reply?.ms.toFixed(0)} ms.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/60">
            <span className="text-white/80">Deviation from the published profile: {profileDeviationMm.toFixed(2)} mm.</span>{" "}
            That is the rms distance of these six widths from the papers&apos; mean proportions at this frame&apos;s own
            scale, and it is a measurement of this mouth, not a fault in it: no patient matches a population mean. The
            published profile is the one this page compares against - canine 8.0, lateral 7.0, central 9.0 mm. The six
            rows are refused only when the ordering itself is not a front six, never for being unusual. This frame can
            resolve {Number.isFinite(fitLimitMm) ? fitLimitMm.toFixed(2) : "?"} mm (twice its {DETECT_STEP_PX} px contact
            grid), so a deviation smaller than that is this picture&apos;s noise rather than the mouth&apos;s shape.
          </p>
          {symmetryPairs.length ? (
            <div className="mt-2">
              <p className="text-sm font-semibold text-white/90">Left against right</p>
              <ul className="mt-1 text-sm text-white/70">
                {symmetryPairs.map((row) => (
                  <li key={row.name}>
                    {row.name === "central" ? "Centrals" : row.name === "lateral" ? "Laterals" : "Canines"}: L{" "}
                    {row.wa.toFixed(2)} mm, R {row.wb.toFixed(2)} mm,{" "}
                    {row.diff < (Number.isFinite(fitLimitMm) ? fitLimitMm : 0)
                      ? `the same on this frame's grid (which cannot resolve less than ${Number.isFinite(fitLimitMm) ? fitLimitMm.toFixed(2) : "?"} mm)`
                      : `${row.diff.toFixed(2)} mm apart`}
                    {row.diff > 1 ? " · check this" : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-sm text-white/60">
                A left-right difference under about 1 mm is ordinary anatomy and cannot be separated from this
                method&apos;s own error; above about 1 mm it is worth looking at on the patient. It is a difference to
                check, not a finding of asymmetry: no published study reports how far apart one person&apos;s two
                homologous teeth may legitimately be.
              </p>
            </div>
          ) : null}
          <div className="mt-2">
            <p className="text-sm font-semibold text-white/90">Across readings</p>
            {readSpread ? (
              <>
                <ul className="mt-1 text-sm text-white/70">
                  {readSpread.low.map((low, i) => {
                    const high = readSpread.high[i];
                    const spreadMm = high - low;
                    const width = widthMmAt(i);
                    if (!Number.isFinite(width)) return null;
                    return (
                      <li key={i}>
                        {toothLabel(i)}: {low.toFixed(2)} to {high.toFixed(2)} mm across {readSpread.readings} readings
                        {spreadMm > 1 ? " · check this" : ""}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1 text-sm text-white/60">
                  Each reading measures the same six teeth from a different property of the same pixels - brightness
                  against its surroundings, the frame&apos;s own luminance split, and red-minus-green, which is what enamel
                  has and gum and lip do not. Where they disagree, that disagreement is this frame&apos;s error on that
                  tooth, measured here rather than assumed from a published spread. A tooth whose readings span more than
                  about 1 mm is worth checking on the patient: the disagreement is between readings, not a finding about
                  the tooth. It is also a lower bound on the uncertainty, not an upper one: a reading that produced
                  nothing usable has no vote, so the true spread can only be wider than this.
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-white/60">
                One reading yields a structurally valid front six on this frame, so the spread across readings is unknown
                here. A single number above is one measurement, not a settled one.
              </p>
            )}
          </div>
          <div className="mt-2 rounded border border-white/15 p-2">
            <label className="flex flex-wrap items-center gap-2 text-xs text-white/70">
              Central incisor width in mm (caliper, optional)
              <input
                inputMode="decimal"
                value={calTxt}
                onChange={(e) => setCalTxt(e.target.value)}
                data-testid="design-cal-mm"
                className="w-16 rounded bg-white/10 px-2 py-1 text-sm text-white/90 outline-none"
                placeholder="8.5"
              />
              <span className="text-white/45">
                {calOk
                  ? `Widths and heights use your ${calMm} mm as the scale, on position ${(calPickSix ?? 0) + 1}${calTooth == null ? " (the default: a central incisor - change it below if you measured a different tooth)" : ""}. The tooth you name reproduces by construction, so read the other five as the measurements.`
                  : "Empty: with no caliper, a millimetre prints only when the six-tooth fit identified six teeth, and then at its own scale. That scale is fitted to the published profile, so it is only right when the six widths happen to be the profile's: on a frame whose geometry is known to the pixel, this fit read 4.3 per cent low. Read it as an estimate, not a calibration."}
              </span>
              {calOk && widthPxOf.length ? (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="text-white/45">I measured</span>
                  {widthPxOf.map((_, i) => (
                    <button
                      key={`sixcal-${i}`}
                      type="button"
                      onClick={() => setCalTooth(i)}
                      className={
                        "rounded px-1.5 py-0.5 text-xs " +
                        (calPickSix === i ? "bg-white/25 text-white" : "bg-white/10 text-white/70")
                      }
                    >
                      position {i + 1}
                    </button>
                  ))}
                </span>
              ) : null}
            </label>
            {widthsUntrusted ? (
              <p className="mt-1 text-xs text-amber-300/90">
                {calOk
                  ? "The six-tooth fit could not place these six intervals inside the published widths, so nothing here is compared to published values: no Papers, Paper H, Diff or Margin. The widths below are each interval in pixels times your caliper's scale, and no tooth's identity enters that multiplication. "
                  : "The six-tooth fit could not place these six intervals inside the published widths and there is no caliper, so there is no scale either: a width prints when one of the two exists, and neither does here. "}
                {lateralWiderThanCentral
                  ? "The fit put a wider tooth where the lateral is than where the central is, on the same side, and no projection makes a lateral wider than its central: this is not the front six."
                  : "The fit misses the published profile by more than this frame's own contact placement can resolve."}
              </p>
            ) : null}
          </div>
          <div className="mt-2 hidden md:block">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-white/50">
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Tooth</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Measured</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Papers</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Height</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Where the height came from</th>
                <th className="whitespace-nowrap border-b border-white/15 py-1 pr-2 font-medium">Paper H</th>
                <th className="border-b border-white/15 py-1 pr-2 font-medium">Diff</th>
                <th className="border-b border-white/15 py-1 font-medium">Margin</th>
              </tr>
            </thead>
            <tbody>
              {best.mm.map((mm, i) => {
                const lb = lower[i];
                const pxw = best.boundaries[i + 1] - best.boundaries[i];
                const wPrint = mmPerPx != null ? widthMmAt(i) : widthsUntrusted ? null : mm;
                const margin = marginMm(SIX[i], wPrint ?? mm);
                return (
                  <tr key={`${SIX[i]}-${i}`} className="align-top">
                    <td className="whitespace-nowrap border-b border-white/10 py-1 pr-2">
                      {widthsUntrusted ? positionLabel(i) : toothLabel(i)}
                      {!widthsUntrusted && SIX[i] === "canine" ? <span className="text-white/50"> §</span> : null}
                    </td>
                    <td className="whitespace-nowrap border-b border-white/10 py-1 pr-2 tabular-nums">
                      {wPrint != null ? (
                        unknownIdx.includes(i) && !widthsUntrusted ? (
                          <span className="text-white/40">unknown</span>
                        ) : (
                          <span>
                            {wPrint.toFixed(2)}
                          </span>
                        )
                      ) : (
                        <span className="text-amber-300/90">refused</span>
                      )}
                      {lb && !widthsUntrusted && !unknownIdx.includes(i) ? <span className="ml-1 text-xs text-amber-300">{"\u00A0minimum"}</span> : null}
                      {spread && spread.n && spread.min[i] !== undefined && !widthsUntrusted && !unknownIdx.includes(i) ? (
                        <span className="block text-xs text-white/45">
                          {spread.min[i].toFixed(2)} to {spread.max[i].toFixed(2)}
                          {spread.span[i] > AGREEMENT_MAX_MM ? <span className="text-amber-300"> cannot pin</span> : null}
                        </span>
                      ) : null}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 text-white/60">
                      {widthsUntrusted ? "-" : PROFILE[i].toFixed(2)}
                    </td>
                    <td className="whitespace-nowrap border-b border-white/10 py-1 pr-2 tabular-nums">
                      {heights[i]?.ok ? (
                        <>
                          {heights[i].h.heightMm!.toFixed(2)}
                        </>
                      ) : (
                        <span className="text-amber-300/90">
                          refused{heights[i]?.outside ? <span className="text-white/80"> ‡</span> : null}
                        </span>
                      )}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 text-[11px] leading-snug text-white/60">
                      {heights[i]?.source ?? "-"}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums text-white/60">
                      {heights[i]?.paperH != null ? heights[i].paperH!.toFixed(2) : "-"}
                      {heights[i]?.paperOut ? <span className="text-amber-300"> †</span> : null}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums">
                      {heights[i]?.diff != null ? `${heights[i].diff! > 0 ? "+" : ""}${heights[i].diff!.toFixed(2)}` : "-"}
                    </td>
                    <td className="border-b border-white/10 py-1 pr-2 tabular-nums">
                      {widthsUntrusted ? (
                        <span className="text-white/40">-</span>
                      ) : unknownIdx.includes(i) ? (
                        <span className="text-white/40">under the lip</span>
                      ) : lb || margin === null ? (
                        <span className="text-white/40">none</span>
                      ) : (
                        <>
                          <span className={Math.abs(margin) < contactUncMm ? "text-white/30" : undefined}>
                            {`${margin > 0 ? "+" : margin < 0 ? "-" : ""}${Math.abs(margin).toFixed(2)}`}
                          </span>

                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          {/* A phone gets one block per tooth. A six-column table at 430 px is a squeezed row, and the provenance is
              the column that collapses first, which is the column this table exists for. */}
          <div className="mt-2 md:hidden">
            {best.mm.map((mm, i) => {
              const lb = lower[i];
              const h = heights[i];
              const pxw = best.boundaries[i + 1] - best.boundaries[i];
              const wPrint = mmPerPx != null ? widthMmAt(i) : widthsUntrusted ? null : mm;
              const margin = marginMm(SIX[i], wPrint ?? mm);
              return (
                <div key={`card-${SIX[i]}-${i}`} className="border-b border-white/10 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-white/80">
                      {widthsUntrusted ? positionLabel(i) : toothLabel(i)}
                      {!widthsUntrusted && SIX[i] === "canine" ? <span className="text-white/50"> §</span> : null}
                    </span>
                    <span className="text-sm tabular-nums">
                      {wPrint != null ? (
                        unknownIdx.includes(i) && !widthsUntrusted ? (
                          <span className="text-white/40">unknown</span>
                        ) : (
                          `${wPrint.toFixed(2)} mm`
                        )
                      ) : (
                        <span className="text-amber-300/90">width refused</span>
                      )}
                      {lb && !widthsUntrusted && !unknownIdx.includes(i) ? <span className="ml-1 text-xs text-amber-300">minimum</span> : null}
                    </span>
                  </div>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px] leading-snug">
                    <dt className="text-white/45">Papers</dt>
                    <dd className="text-right tabular-nums text-white/60">
                      {widthsUntrusted ? "-" : `${PROFILE[i].toFixed(2)} mm`}
                    </dd>
                    <dt className="text-white/45">Height</dt>
                    <dd className="text-right tabular-nums">
                      {h?.ok ? (
                        <span className="text-white/80">
                          {h.h.heightMm!.toFixed(2)} mm
                        </span>
                      ) : (
                        <span className="text-amber-300/90">refused</span>
                      )}
                    </dd>

                    <dt className="text-white/45">Paper H</dt>
                    <dd className="text-right tabular-nums text-white/60">
                      {h?.paperH != null ? `${h.paperH!.toFixed(2)} mm` : "-"}
                      {h?.paperOut ? <span className="text-amber-300"> †</span> : null}
                    </dd>
                    <dt className="text-white/45">Diff</dt>
                    <dd className="text-right tabular-nums">
                      {h?.diff != null ? `${h.diff! > 0 ? "+" : ""}${h.diff!.toFixed(2)} mm` : "-"}
                    </dd>
                    <dt className="text-white/45">Margin</dt>
                    <dd className="text-right tabular-nums">
                      {widthsUntrusted ? (
                        <span className="text-white/40">-</span>
                      ) : unknownIdx.includes(i) ? (
                        <span className="text-white/40">under the lip</span>
                      ) : lb || margin === null ? (
                        <span className="text-white/40">none</span>
                      ) : (
                        <span className={Math.abs(margin) < contactUncMm ? "text-white/30" : undefined}>
                          {`${margin > 0 ? "+" : margin < 0 ? "-" : ""}${Math.abs(margin).toFixed(2)} mm`}
                        </span>
                      )}
                    </dd>
                  </dl>
                  <p className="mt-1 break-words text-[11px] leading-snug text-white/50">
                    <span className="text-white/40">Where from: </span>
                    {h?.source ?? "-"}
                  </p>
                  {!h?.ok && !sharedWhy && h?.why ? (
                    <p className="mt-0.5 break-words text-[11px] leading-snug text-amber-300/80">{h.why}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
          {widthsUntrusted && mmPerPx != null ? (
            <p className="mt-2 text-xs leading-relaxed text-white/60">
              Each width here is the interval between two of the seven lines the app placed on this picture, in pixels,
              times your caliper&apos;s scale. The rows are positions left to right, not named teeth. What that
              multiplication does not carry is whether each line is a contact: the app places a line where a dark
              vertical shadow runs down the enamel, and on a smile photograph the shadow at the corner of the mouth is a
              dark vertical line too. Where one of the two lines bounding a row sits on the lip or at the corner of the
              mouth instead of between two teeth, that row&apos;s number is the distance between two lines and not a
              tooth&apos;s width, and nothing on this page tells the two apart. Read the two end rows of this table that
              way first.
            </p>
          ) : null}
          {heights.some((r) => r.paperOut) ? (
            <p className="mt-1 text-xs leading-relaxed text-white/60">
              <span className="text-amber-300">†</span> Paper H is the height the paper&apos;s width/height implies at that
              row&apos;s measured width, not a published crown height. A dagger marks a row where that implied height falls
              outside the published crown height for the tooth the row is labelled (central 7.4-11.9, lateral 5.7-10.6,
              canine 6.8-11.5 mm), so the width in that row is not that tooth&apos;s width.
            </p>
          ) : null}
          {heights.length ? (
            <p className="mt-2 text-xs leading-relaxed text-white/60">
              {widthsUntrusted && heights.some((r) => r.ok) ? (
                <>
                  The six teeth could not be identified on this frame, so nothing here is compared to published values: no
                  Papers, Paper H, Diff or Margin is shown, and the rows are positions left to right rather than named
                  teeth. The widths and the heights are both the pixel distance times your caliper&apos;s scale. The heights themselves are the enamel run in pixels times your caliper&apos;s scale, and a
                  tooth&apos;s identity does not enter that multiplication, so the millimetres stand on their own. The
                  scale divides your caliper width by the width in pixels of the position you named (position{" "}
                  {(calPickSix ?? 0) + 1} by default), so it does not assume which interval is the central: it is the
                  tooth you measured. That tooth reproduces your number by construction and is not a measurement of
                  itself; the other five are.
                </>
              ) : widthsUntrusted && heights.length ? (
                <>
                  {calOk
                    ? "The widths above stand on your caliper alone. The heights do not: "
                    : "No height is printed on this frame either: the width check refused the six teeth it was given, so the assignment is not the front six, and a height is not printed on a tooth the width fit has disowned. "}
                  The crown&apos;s own two ends are read on every one of them (incisal edge to free gingival margin), and
                  a height that falls outside the published crown height for every tooth class is not one crown, whatever
                  tooth it is, so no millimetre height is printed from that read.
                </>
              ) : scaleSuspect ? (
                <>
                  No height is printed on this frame, and the scale is the reason, not the read: the crowns&apos; own two
                  ends are read on it (incisal edge to free gingival margin), but at the scale this frame&apos;s six
                  widths set, all six come out {spanMm} against a published crown height of 7.4-11.9 mm (central),
                  5.7-10.6 (lateral) and 6.8-11.5 (canine). Six reads do not fail on the same side; one scale does.
                </>
              ) : cutShort ? (
                <>
                  No height is printed on this frame, and it is not the gum that is missing: the crowns&apos; visible
                  height is read on it (incisal edge to the edge of the enamel), but all six come out {spanMm} against a
                  published crown height of 7.4-11.9 mm (central), 5.7-10.6 (lateral) and 6.8-11.5 (canine). A visible
                  crown that short means the lip or the gum is over it, so what is measured is a visible height and not a
                  crown height, and that is what the row says.
                </>
              ) : heights.filter((r) => r.ok).length === 0 ? (
                <>
                  No height is printed on this frame: the vertical read spans {(() => {
                    const spans = heights.map((r) => r.h.heightMm).filter((v): v is number => v != null);
                    return spans.length ? `${Math.min(...spans).toFixed(1)}-${Math.max(...spans).toFixed(1)} mm` : "more than one crown";
                  })()}{" "}
                  because a smile frame carries both arches, against a published crown height of 7.4-11.9 mm (central),
                  5.7-10.6 (lateral) and 6.8-11.5 (canine), so it is not one crown.
                </>
              ) : (
                <>
                  {heights.filter((r) => r.ok).length} of {heights.length} heights printed at {scaleSource}; the rest
                  refuse because at that scale the read on them is outside the published crown height for the tooth, so
                  the read or the scale is wrong on those and neither number is printed.
                </>
              )}
            </p>
          ) : null}
          {heights.length ? (
            <p className="mt-1 text-xs leading-relaxed text-white/45">
              Where from is the vertical read that was used: that tooth&apos;s own columns, or its partner across the
              midline. Paper H is the height the paper&apos;s width/height implies at the measured width, printed to
              compare against and never the measured height. Margin is how far that row&apos;s measured width sits inside
              the published width range for the tooth the row is labelled (canine 7.5-8.5, lateral 6.5-7.5, central
              8.5-9.5 mm), to the nearer end, so it is not the difference from Papers, which is the paper&apos;s mean
              width: 8.00 against 7.86 is 0.14 by the mean and 0.36 by the range, and the two answer different
              questions. Margin is blank wherever the row has no identity to measure against.
            </p>
          ) : null}
          {/* One accuracy statement, in his words, and nothing on a row that can be read as a finer claim. The
              picture's own contact-placement limit is a statement about the file, not about the tooth, so it is in the
              method note below and not beside a measurement. */}
          {notInArchIdx.length ? (
            <p className="mt-2 text-xs leading-relaxed text-white/70">
              {notInArchIdx.length === 1 ? "One crown here is" : `${notInArchIdx.length} of the six crowns here are`} not
              found in {notInArchIdx.length === 1 ? "its" : "their"} own arch: the read inside the row&apos;s own band came
              back empty in {notInArchIdx.length === 1 ? "its" : "their"} columns, so {notInArchIdx.length === 1 ? "it carries" : "they carry"} no
              height.{" "}
              {notInArchIdx.length === 1 ? "It sits at" : "They sit at"}{" "}
              {notInArchIdx.map((i) => `position ${i + 1}`).join(", ")}. A crown read off the other arch would be a
              number from the wrong tooth, so none is printed.
            </p>
          ) : null}
          {/* His sentence, once, and no per-row claim: a plus-or-minus on a row reads as an error bar for that measurement
              and we do not have one. The Papers column stays, and this is what says what it is. */}
          <p className="mt-2 text-xs leading-relaxed text-white/70">
            Published adult reference ranges are shown for context. Photo estimates are not clinical measurements.
          </p>
          {Number.isFinite(contactUncMm) ? (
            <p className="mt-1 text-xs leading-relaxed text-white/45">
              <span className="text-white/60">Method note.</span> A contact on this frame is placed to within about{" "}
              {DETECT_STEP_PX} px, which is {(contactUncMm / 2).toFixed(2)} mm at this frame&apos;s own scale, so a width
              between two contacts is placed to within {contactUncMm.toFixed(2)} mm. That is how finely this file places a
              line; it is not an accuracy figure for the tooth, and it is not printed on a row. A margin smaller than it
              is shown in grey, because on this frame it is not a difference the picture can resolve.{" "}
              {(() => {
                const short = frame ? Math.min(frame.width, frame.height) : 0;
                const full = best && short > 0 ? (best.k * 3024) / short : NaN;
                if (contactUncMm <= 0.5 || !Number.isFinite(full) || short >= 3024) {
                  return "Where the picture is the limit, the fix is a better photograph, not a better number.";
                }
                const uFull = (2 * DETECT_STEP_PX) / full;
                return (
                  <>
                    This frame is {frame?.width} by {frame?.height} pixels, which is {best.k.toFixed(2)} px/mm: at that
                    size the picture is the limit, not the fit. The same photograph at a phone&apos;s full resolution (a
                    short side of 3,024 px) would be about {full.toFixed(0)} px/mm and {uFull.toFixed(2)} mm, so send the
                    original file before taking a new photograph.
                  </>
                );
              })()}{" "}
              On the two published frames this was measured on, simple changes to the same photograph moved a width by up
              to about 4 mm, so read one frame on its own terms and do not compare widths across frames.
            </p>
          ) : null}
          {!widthsUntrusted && SIX.some((t) => t === "canine") ? (
            <p className="mt-1 text-xs leading-relaxed text-white/60">
              <span className="text-white/80">§</span> A canine reads short on a photograph and the papers say by how
              much: on 30 patients photographed and then scanned intraorally, the central incisor landed on the physical
              tooth with 0.00 mm bias, the lateral read 0.64 mm short and the canine 2.33 mm short (Ortensi 2022, n 30,
              CC BY). That is the canine curving away from the lens. Nothing has been added to the canine rows: a
              corrected number is not printed, because one population&apos;s mean bias is not this patient&apos;s
              correction. Read a canine here as short by about that much.
            </p>
          ) : null}
          {spread && spread.n ? (
            <p className="mt-2 text-xs text-white/60">
              The second line in each measured cell is the low and high width for that tooth across the{" "}
              {spread.n.toLocaleString()} {spread.n === 1 ? "arrangement" : "arrangements"} this search scored, next to
              the one arrangement above. Nothing here was searched again or re-scored: it is the same scored set, read
              across instead of picked.{" "}
              {spread.n === 1
                ? "Only one arrangement was scored, so every span is zero by construction: that says nothing about whether this frame pins a tooth, and the page does not claim it does."
                : unpinned.length
                  ? `${unpinned.length} of 6 cannot be pinned by this frame: ${unpinned
                      .map((i) => `${toothLabel(i)} moves ${spread.span[i].toFixed(2)} mm`)
                      .join(", ")}, each above the ${AGREEMENT_MAX_MM} mm our own frames agree to.`
                  : `All six move by less than the ${AGREEMENT_MAX_MM} mm our own frames agree to, so this frame pins them.`}{" "}
              A spread across arrangements is the frame's inability to choose between assignments. It is not a
              confidence interval and it is not a published tolerance.
            </p>
          ) : null}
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
  state: "none" | "complete" | "partial" | "failed" | "refused";
  present: number[];
  columns: number | null;
  frameWidth: number | null;
  candidates: number;
};

function coverageOf(frame: LoadedFrame | null, reply: ShapeReply | null, widthsTrusted: boolean): Coverage {
  if (!frame) return { state: "none", present: [], columns: null, frameWidth: null, candidates: 0 };
  const candidates = frame.candidates.length;
  if (reply?.best) {
    // One decision, not two: the same gate that refuses the widths refuses the names. A frame cannot be called
    // "canine L, lateral L, central L, central R, lateral R, canine R" and have the widths computed from those same
    // columns refused as anatomically impossible in the same breath.
    if (!widthsTrusted) {
      return { state: "refused", present: [], columns: reply.best.boundaries.length, frameWidth: frame.width, candidates };
    }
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

function CaptureProtocol({
  frame,
  search,
  removed,
  widthsTrusted,
}: {
  frame: LoadedFrame | null;
  search: Search;
  removed: number[];
  widthsTrusted: boolean;
}) {
  const cov = coverageOf(frame, search.reply, widthsTrusted);
  const searched = cov.candidates - removed.length;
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
            {cov.candidates} candidate columns were read from the strokes
            {removed.length ? `, ${removed.length} left out by you, ${searched} searched` : ""}; the assignment used
            seven of them. Coverage says the teeth are in the frame. It does not say the assignment is unique: the search
            above scored{" "}
            {(search.reply?.subsets ?? 0).toLocaleString()}{" "}
            {(search.reply?.subsets ?? 0) === 1 ? "arrangement" : "arrangements"} on this frame
            {(search.reply?.subsets ?? 0) === 1 ? ", and one is not a choice." : "."}
          </p>
        </div>
      ) : null}

      {cov.state === "refused" ? (
        <div className="mt-1">
          <p className="text-sm font-semibold text-amber-300">Coverage: {cov.columns} columns, no six-tooth assignment</p>
          <p className="mt-1 text-xs text-white/70">
            {cov.columns} boundary columns are in the frame, which is what a front six needs, but the widths computed
            from them do not hold as six teeth: the row misses the published proportions by more than this frame can
            resolve. So these columns are positions left to right, not canine, lateral and central, and nothing on this
            page names them as teeth until a row fits. Coverage is a question about the photograph; this is a question
            about the columns, and the photograph can be perfect while the columns are not.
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
            {removed.length
              ? `${removed.length} of ${cov.candidates} columns are left out by you, so the search ran on ${searched}. Put one back with Undo above to see what it changes; if the frame fits only with a column you believe is not a contact, that is the disagreement worth looking at.`
              : cov.candidates < 7
                ? "Check that the frame has all six upper anteriors with both canine boundaries inside it, that the strokes are in the colour this page reads, and that the camera was square to the mouth. Then load it again."
                : `${cov.candidates} candidate columns were read, more than the seven a complete frame needs, so nothing is missing: the strokes are there and they do not form the published shape at any scale on this frame. Check the contacts they mark - which column is meant as a canine edge, and which two as one tooth's contacts - before taking the photograph again.`}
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
      <p className="mt-2 text-xs text-white/50">
        Lock the camera&apos;s exposure and white balance for the whole series, and do not change them between frames:
        nothing on this page corrects for either, and the reading moves with both.
      </p>
      <p className="mt-2 text-xs text-white/50">
        If two frames are going to be compared, put the same grey card beside the teeth in both, on the same side. The app
        finds a grey card and balances the frame to it before anything is read; it refuses a white card, because
        brightness cannot tell a white card from enamel, and a shade tab is a colour by design, so it is not a neutral
        reference at all.
      </p>
    </section>
  );
}


/**
 * Rules a proposal normally applies that have no published numeric basis in what was read. Each is named so that its
 * absence from the table above cannot be read as a silent recommendation, and none of them carries a number.
 */
const NO_BASIS: readonly { rule: string; why: string }[] = [
  {
    rule: "Incisal edge to the lower lip, as a tolerance",
    why: "described as parallel or not (Tjan 1984, abstract only) and rated by category (Parekh 2006, abstract only); no mm tolerance exists in either.",
  },
  {
    rule: "How far a smile arc may deviate",
    why: "flat, ideal and excessive arcs exist as categories (Parekh 2006, abstract only); no mm deviation from a fitted arc is tied to a perception outcome.",
  },
  {
    rule: "Incisal embrasure depth, central to lateral and lateral to canine",
    why: "only embrasure shape preference was read (round over rectangular, abstract only). The one paper on embrasure heights was not read, so it is not claimed silent.",
  },
  {
    rule: "Tooth shape from face or arch shape",
    why: "three studies find no relation or a weak one (full abstracts), two small ones find an association; none shows a usable prediction. This is convention.",
  },
  {
    rule: "A single ideal buccal corridor value",
    why: "measured, and the papers disagree: acceptable limits from 2 percent to 17 percent of smile width (one via a systematic review).",
  },
  {
    rule: "Zenith position of the lateral and the canine, as a design target",
    why: "the perception thresholds reached this round are secondary reporting inside a systematic review; the primary sources were not re-opened.",
  },
  {
    rule: "The papilla and contact rule, as a design target",
    why: "the measured values describe untreated dentitions, and the two preference studies disagree with each other.",
  },
  {
    rule: "Canine apparent width on a smile photograph",
    why: "no published error band exists for the smile view against the retracted view. The canine row above is that estimate and nothing more.",
  },
  {
    rule: "Central dominance as a width ratio target from smile photographs",
    why: "the ratios exist and are printed, but no study validates them as a design target against an esthetic outcome.",
  },
  {
    rule: "The lateral incisor edge 1.2 mm above the central",
    why: "reached only through a systematic review; the originals behind it were not opened, and the reported range is 1.1 to 2.0 mm.",
  },
];

/**
 * The design proposal. Additive: it reads the same frame and the same worker reply as the panels above and proposes
 * only where a published range exists. A rule with no published numeric basis is listed as not proposed, never
 * printed as a number, and golden proportion is not a target anywhere on this page.
 */
function DesignProposal({
  frame,
  search,
  widthsTrusted,
}: {
  frame: LoadedFrame | null;
  search: Search;
  widthsTrusted: boolean;
}) {
  const cov = coverageOf(frame, search.reply, widthsTrusted);
  const best = search.reply?.best ?? null;
  // the seven the width fit chose, so the panel can show the rejected candidates as rejected
  const chosen = best?.boundaries ?? [];
  // the ends of the enamel row are where the teeth pass under the lip: a fit that rests on one is not placeable
  const unplaceable = frame?.fromDetect ? frame.detect.unplaceable : [];
  const blocked = best ? best.boundaries.filter((b) => unplaceable.includes(b)) : [];
  // a tooth is unknown when either of the two contacts that bound it is unplaceable: no width, no range, no proposal
  const unknownIdx = best
    ? best.mm.map((_, i) => i).filter((i) => unplaceable.includes(best.boundaries[i]) || unplaceable.includes(best.boundaries[i + 1]))
    : [];
  const lower = useMemo(() => lowerBoundsOf(frame, best), [frame, best]);

  // the ratios on the same frame, so a width proposal can be checked against the scale-free number beside it
  const props = useMemo(
    () =>
      best
        ? proportionsToCentral(best.mm.map((mm, i) => ({ name: `${SIX[i]} ${i < 3 ? "L" : "R"}`, width_mm: mm, lower_bound: lower[i] ?? false })))
        : [],
    [best, lower],
  );
  const nArr = search.reply?.subsets ?? 0;

  const rows = best
    ? SIX.map((cls, i) => {
        const isUnknown = unknownIdx.includes(i);
        const gate = isUnknown ? "unknown" : withholdReason(i, props, nArr);
        const band = RANGES[cls];
        const width = isUnknown ? "unknown" : proposalText(best.mm[i], band, lower[i] ?? false);
        // the gates withhold a PROPOSAL: a tooth with nothing to propose keeps its own sentence, and the ratio above
        // already flags the disagreement
        const wouldPropose = width.startsWith("narrow") || width.startsWith("widen");
        const held = wouldPropose ? gate : null;
        const text =
          isUnknown
            ? "unknown: the contact that bounds this tooth is under the lip, so no width and no proposal"
            : held === "ratio"
            ? "no proposal: the width and the ratio on this side disagree, a boundary may be misassigned"
            : held === "single"
              ? "no proposal: a single arrangement gives nothing to compare against"
              : width;
        return {
          name: `${cls} ${i < 3 ? "L" : "R"}`,
          cls,
          measured: isUnknown ? null : best.mm[i],
          lower: isUnknown ? false : lower[i] ?? false,
          band,
          text,
          gate: held,
          widthWouldHaveBeen: width,
        };
      })
    : [];
  const withheldRatio = rows.filter((r) => r.gate === "ratio");
  const withheldSingle = rows.filter((r) => r.gate === "single");

  const nProposed = rows.filter((r) => r.text.startsWith("narrow") || r.text.startsWith("widen")).length;
  const nMinimum = rows.filter((r) => r.lower).length;
  const nInside = rows.filter((r) => !r.lower && r.widthWouldHaveBeen === "no change proposed").length;

  return (
    <section className="mb-6 rounded border border-white/15 p-3">
      <h2 className="text-sm font-semibold text-white/80">Design proposal: what the papers allow, and what they do not</h2>

      {cov.state === "none" ? (
        <p className="mt-1 text-xs text-white/60">
          Load a frame above. This panel proposes a change only where a published range exists for that tooth, and only on
          a frame that carries all six upper anteriors. Everything it cannot hold to a number is named at the bottom.
        </p>
      ) : null}

      {cov.state === "partial" || cov.state === "failed" ? (
        <div className="mt-1">
          <p className="text-sm font-semibold text-amber-300">No proposal on this frame</p>
          <p className="mt-1 text-xs text-white/70">
            {cov.state === "partial"
              ? `This frame carries ${cov.present.length} of the six upper anteriors, so there is no six-tooth width table to propose from.`
              : "No run of the candidate columns matched the published profile at a scale this frame allows, so the app cannot say which teeth are present."}{" "}
            A proposal drawn from a partial run would name a change to a tooth the frame does not carry.
          </p>
          <p className="mt-2 text-sm text-amber-200">
            The same rule as above: a frame that does not carry all six does not get a proposal. Move back, or take the
            frame again with both canine boundaries inside it.
          </p>
        </div>
      ) : null}

      {cov.state === "complete" && best ? (
        <div className="mt-1">
          <p className="text-sm text-white/85">
            {nProposed === 0
              ? "No tooth is proposed for change."
              : `${nProposed} ${nProposed === 1 ? "tooth is" : "teeth are"} proposed for change.`}{" "}
            {nInside} of {rows.filter((r) => r.measured !== null).length} measured widths sit inside their published band
            {nMinimum ? `, and ${nMinimum} is a minimum` : ""}.
            {unknownIdx.length
              ? ` ${unknownIdx.length} of 6 cannot be placed: the contact that bounds ${unknownIdx.length === 1 ? "it sits" : "them sits"} under the lip, so ${unknownIdx.length === 1 ? "that tooth gets" : "those teeth get"} no width and no proposal.`
              : ""}
            {nArr <= 1
              ? " No proposal is made anywhere on this frame: one arrangement was scored, so there is nothing to compare the widths against."
              : ""}
          </p>

          <table className="mt-2 w-full text-xs">
            <thead>
              <tr className="text-left text-white/45">
                <th className="py-1 pr-2 font-medium">Tooth</th>
                <th className="py-1 pr-2 font-medium">Measured</th>
                <th className="py-1 pr-2 font-medium">Published band</th>
                <th className="py-1 font-medium">Proposal</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="border-b border-white/10 py-1 pr-2">{r.name}</td>
                  <td className="border-b border-white/10 py-1 pr-2">
                    {r.measured === null ? <span className="text-white/40">unknown</span> : r.measured.toFixed(2)}
                    {r.lower ? <span className="ml-1 text-amber-300">or more</span> : null}
                  </td>
                  <td className="border-b border-white/10 py-1 pr-2 text-white/60">
                    {r.band[0].toFixed(1)} to {r.band[1].toFixed(1)}
                  </td>
                  <td
                    className={`border-b border-white/10 py-1 ${
                      r.text.startsWith("unknown")
                        ? "text-amber-200"
                        : r.text.startsWith("no proposal")
                          ? "text-amber-300"
                          : r.text === "no change proposed"
                            ? "text-white/55"
                            : "text-emerald-200"
                    }`}
                  >
                    {r.text}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="mt-2 text-xs text-white/60">
            A change is proposed only where the measured width falls outside the published band by more than the{" "}
            {AGREEMENT_MAX_MM} mm our own frames agree to on the same mouth. Inside the band there is nothing to propose:
            the published mean is a reference, not a target. A proposal that moves every tooth carries no judgement.

          </p>
          {withheldRatio.length ? (
            <p className="mt-1 text-sm text-amber-200">
              Withheld here: {withheldRatio.map((r) => r.name).join(", ")}. The width on {withheldRatio.length === 1 ? "that tooth" : "those teeth"} says
              one thing and the ratio on the same side another, so a width proposal would contradict the ratio printed
              above it. A boundary may be misassigned, and the ratio is the number the fit did not choose.
            </p>
          ) : null}

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-white/50">
            Where each printed number comes from
          </h3>
          <ul className="mt-1 space-y-1 text-xs text-white/60">
            <li>
              <span className="text-white/80">The per-tooth bands</span> (central 8.5 to 9.5, lateral 6.5 to 7.5, canine
              7.5 to 8.5 mm) are the papers&apos; mesiodistal ranges. Status: read in full in an earlier round. The two
              papers behind the adjacent height-over-width ratios disagree by about 4 percent on the central, which is the
              scale of disagreement to expect inside one source.
            </li>
            <li>
              <span className="text-white/80">The ratios, printed because they need no scale:</span> Thai, n 140, frontal
              photographs at 30 cm, lateral to central 0.72 &plusmn; 0.06 and canine to lateral 0.80 &plusmn; 0.13 (read in
              full earlier); Korean, n 60, retracted frontal at 40 cm, 0.72 &plusmn; 0.058 and 0.83 &plusmn; 0.092 (read in
              full earlier). Neither band is averaged with the other.
            </li>
            <li>
              <span className="text-white/80">Golden proportion is not a target.</span> It held between central and lateral
              in 31.3 percent of men and 27.1 percent of women in 376 dental-student smiles (abstract only), it was not
              found in an esthetic-smile sample (full abstract), nor on casts (abstract only), and a 52-study review found
              no consistent golden proportion (abstract only). No golden-proportion number appears anywhere on this page.
            </li>
          </ul>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-white/50">
            Not proposed: no published basis
          </h3>
          <p className="mt-1 text-xs text-white/55">
            Ten rules a design proposal normally applies, none of which has a measured value with a study behind it in what
            was read this round. They are named so that their absence above cannot be read as a silent recommendation.
            None of them carries a number here, and absence from this list would not mean a rule is well supported.
          </p>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-xs text-white/60">
            {NO_BASIS.map((g) => (
              <li key={g.rule}>
                <span className="text-white/75">{g.rule}:</span> {g.why}
              </li>
            ))}
          </ol>

          <p className="mt-3 text-xs text-white/55">
            A proposal here is a width, and only a width. No height is proposed: the cyan stroke is the free gingival
            margin, so no height measured off it is a crown height. The millimetres come from a scale fitted to the
            profile, so this compares a model estimate against a published band. It is not a measurement of the tooth, and
            it is not a treatment plan.
          </p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * One decision about the six widths, read by everything that needs it: the width table, the heights, the coverage claim
 * and the design proposal. The fit is refused when its residual is larger than this frame's own contact placement can
 * resolve, and the row is not a front six when it puts a lateral wider than the central on the same side. Either way the
 * columns are positions, not teeth, and every panel says the same thing about them.
 */
function widthVerdict(reply: ShapeReply | null): { untrusted: boolean; fitRefused: boolean; lateralWider: boolean } {
  const best = reply?.best ?? null;
  if (!best) return { untrusted: true, fitRefused: false, lateralWider: false };
  const w = best.boundaries.slice(1).map((b, i) => b - best.boundaries[i]);
  const lateralWider = w.length === 6 && (w[1] >= w[2] || w[4] >= w[3]);
  const structure = sixToothStructure(best.mm);
  const fitRefused = !structure.ok;
  return { untrusted: fitRefused || lateralWider, fitRefused, lateralWider };
}

function sign(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}`;
}

export default function DesignPage() {
  const [open, setOpen] = useState(false);
  const [liveFrame, setLiveFrame] = useState<LoadedFrame | null>(null);
  const [liveSearch, setLiveSearch] = useState<Search>({ busy: false, reply: null, error: null });
  const [liveRemoved, setLiveRemoved] = useState<number[]>([]);
  const onFrameState = useCallback((f: LoadedFrame | null, s: Search, r: number[]) => {
    setLiveFrame(f);
    setLiveSearch(s);
    setLiveRemoved(r);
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
          <CaptureProtocol
            frame={liveFrame}
            search={liveSearch}
            removed={liveRemoved}
            widthsTrusted={!widthVerdict(liveSearch.reply).untrusted}
          />
          <DesignProposal frame={liveFrame} search={liveSearch} widthsTrusted={!widthVerdict(liveSearch.reply).untrusted} />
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

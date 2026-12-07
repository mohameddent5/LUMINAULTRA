/**
 * Scoring contacts against landmark v1, by the rule fixed on 7 Dec 2026 before any number was seen.
 *
 * The rule, as written in docs/open-items.md and not adjustable after the fact:
 *  - unit: pixels and per cent of the frame's pitch, per contact;
 *  - per frame: the median over contacts and the worst contact, both printed, the median as the headline;
 *  - a contact flagged "closed" by either side is scored in the closed set and never pooled with the open ones;
 *  - a contact the marker flagged "not visible" is excluded from the error statistics and reported as a count and a rate;
 *  - contacts that exist on one side only are listed, never silently dropped;
 *  - nothing is averaged across frames without the frame count beside it;
 *  - a frame whose trace-validity gate is not certified true contributes nothing to any error number.
 *
 * Matching is by FDI pair, because that is the one thing both sides can state independently of where they clicked. There
 * is no positional fallback: two contacts that cannot be matched by pair are reported as unmatched, not paired up by order.
 */

import { pairKey, type ContactExport, type ExportContact } from "./contactExport";

export interface MatchedContact {
  key: string;
  ref: { x: number; y: number };
  cand: { x: number; y: number };
  /** Euclidean distance between the two points, px */
  errPx: number;
  /** the same error as a share of the frame's pitch, % */
  errPctPitch: number | null;
  closed: boolean;
}

export interface SetStats {
  n: number;
  medianPx: number | null;
  worstPx: number | null;
  medianPct: number | null;
  worstPct: number | null;
}

/**
 * The scoring pitch, by the rule the owner fixed on 7 Dec 2026: where a contact is flagged not visible, its gaps are not used,
 * so the pitch comes from the median of the gaps between VISIBLE neighbours. Fewer than two such gaps and the frame is
 * refused rather than scored against a pitch the data cannot supply.
 */
export function scoringPitch(reference: ContactExport): { px: number | null; basis: string; gaps: number } {
  const vis = reference.contacts.filter((c) => c.visible).sort((a, b) => a.x - b.x);
  const gaps: number[] = [];
  for (let i = 1; i < vis.length; i++) gaps.push(vis[i].x - vis[i - 1].x);
  if (gaps.length < 2) {
    return {
      px: null,
      basis: `refused: ${gaps.length} gap${gaps.length === 1 ? "" : "s"} between visible neighbours (two are needed)`,
      gaps: gaps.length,
    };
  }
  return { px: median(gaps), basis: `median of ${gaps.length} gaps between visible neighbours`, gaps: gaps.length };
}

export interface FrameScore {
  frameId: string;
  landmarkVersion: string;
  landmarkDate: string;
  pitchPx: number | null;
  /** how the scoring pitch was obtained, so a refused or thin pitch is visible on the line */
  pitchBasis: string;
  /** false when a gate is not certified true; the frame then contributes nothing */
  included: boolean;
  excludedReason: string | null;
  nRefContacts: number;
  nCandContacts: number;
  notVisible: { n: number; rate: number | null };
  unmatched: { refOnly: string[]; candOnly: string[] };
  open: SetStats;
  closed: SetStats;
  line: string;
}

export interface SetScore {
  frames: FrameScore[];
  framesSeen: number;
  framesIncluded: number;
  framesExcluded: { frameId: string; reason: string }[];
  contactsScored: number;
  /** median across frames of each frame's median error, with the frame count beside it */
  acrossFrames: { medianOfMediansPx: number | null; medianOfMediansPct: number | null; frames: number };
  worstOfAll: { px: number | null; frameId: string | null };
  line: string;
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((p, q) => p - q);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stats(errs: { px: number; pct: number | null }[]): SetStats {
  const px = errs.map((e) => e.px);
  const pct = errs.map((e) => e.pct).filter((v): v is number => v !== null);
  return {
    n: errs.length,
    medianPx: median(px),
    worstPx: px.length ? Math.max(...px) : null,
    medianPct: median(pct),
    worstPct: pct.length ? Math.max(...pct) : null,
  };
}

function r1(v: number | null): string {
  return v === null ? "n/a" : (Math.round(v * 10) / 10).toFixed(1);
}

/**
 * Scores one frame. `reference` is the marker's document (its points and its pitch), `candidate` is whatever is being
 * tested. The reference's pitch is the unit, so an error is never expressed in a unit the candidate defined.
 */
export function scoreFrame(reference: ContactExport, candidate: ContactExport): FrameScore {
  // The trace-validity gate is a property of a trace. A marker's document carries no trace, so it is checked only on documents
  // whose producer is the pipeline. Two marker passes are still comparable: their scatter involves no trace at all.
  const gateProblems: string[] = [];
  if (reference.producer.kind === "model" && reference.gates.traceValid !== true)
    gateProblems.push(`reference frame's trace-validity gate is ${String(reference.gates.traceValid)}`);
  if (candidate.producer.kind === "model" && candidate.gates.traceValid !== true)
    gateProblems.push(`candidate frame's trace-validity gate is ${String(candidate.gates.traceValid)}`);
  const pitch = scoringPitch(reference);
  const base = {
    frameId: reference.frame.id,
    landmarkVersion: reference.landmark.version,
    landmarkDate: reference.landmark.date,
    pitchPx: pitch.px,
    pitchBasis: pitch.basis,
    nRefContacts: reference.contacts.length,
    nCandContacts: candidate.contacts.length,
  };
  if (pitch.px === null) gateProblems.push(`no scoring pitch - ${pitch.basis}`);
  if (gateProblems.length) {
    const reason = `excluded: ${gateProblems.join("; ")}`;
    return {
      ...base,
      included: false,
      excludedReason: reason,
      notVisible: { n: 0, rate: null },
      unmatched: { refOnly: [], candOnly: [] },
      open: stats([]),
      closed: stats([]),
      line: `${base.frameId} | ${base.landmarkVersion} | ${reason} | no number printed`,
    };
  }

  const visibleRef = reference.contacts.filter((c) => c.visible);
  const notVisibleN = reference.contacts.length - visibleRef.length;
  const notVisibleRate = reference.contacts.length ? notVisibleN / reference.contacts.length : null;

  const candByKey = new Map<string, ExportContact>();
  for (const c of candidate.contacts) candByKey.set(pairKey(c.a, c.b), c);
  const usedCand = new Set<string>();
  const refKeys = new Set<string>();

  const open: { px: number; pct: number | null }[] = [];
  const closed: { px: number; pct: number | null }[] = [];
  const refOnly: string[] = [];

  for (const r of visibleRef) {
    const key = pairKey(r.a, r.b);
    refKeys.add(key);
    const c = candByKey.get(key);
    if (!c) {
      refOnly.push(key);
      continue;
    }
    usedCand.add(key);
    const px = Math.hypot(c.x - r.x, c.y - r.y);
    const pct = pitch.px ? (px / pitch.px) * 100 : null;
    const bucket = r.closed || c.closed ? closed : open;
    bucket.push({ px, pct });
  }
  const candOnly = candidate.contacts.map((c) => pairKey(c.a, c.b)).filter((k) => !usedCand.has(k) && !refKeys.has(k));

  const o = stats(open);
  const cl = stats(closed);
  const parts = [
    `${base.frameId}`,
    `${base.landmarkVersion} (${base.landmarkDate})`,
    `pitch ${r1(base.pitchPx)} px (${base.pitchBasis})`,
    `open contacts ${o.n}: median ${r1(o.medianPx)} px (${r1(o.medianPct)}% of pitch), worst ${r1(o.worstPx)} px (${r1(o.worstPct)}%)`,
    `closed contacts ${cl.n}: ${cl.n ? `median ${r1(cl.medianPx)} px (${r1(cl.medianPct)}%), worst ${r1(cl.worstPx)} px (${r1(cl.worstPct)}%)` : "none"}`,
    `not visible ${notVisibleN} of ${base.nRefContacts} (${notVisibleRate === null ? "n/a" : `${Math.round(notVisibleRate * 100)}%`})`,
    `unmatched ${refOnly.length + candOnly.length}${refOnly.length + candOnly.length ? ` (reference only: ${refOnly.join(", ") || "none"}; candidate only: ${candOnly.join(", ") || "none"})` : ""}`,
  ];
  return {
    ...base,
    included: true,
    excludedReason: null,
    notVisible: { n: notVisibleN, rate: notVisibleRate },
    unmatched: { refOnly, candOnly },
    open: o,
    closed: cl,
    line: parts.join(" | "),
  };
}

/** Scores a set of frames. Every number carries the frame count it was made from. */
export function scoreSet(pairs: { reference: ContactExport; candidate: ContactExport }[]): SetScore {
  const frames = pairs.map((p) => scoreFrame(p.reference, p.candidate));
  const included = frames.filter((f) => f.included);
  const excluded = frames.filter((f) => !f.included).map((f) => ({ frameId: f.frameId, reason: f.excludedReason ?? "" }));
  const mediansPx = included.map((f) => f.open.medianPx).filter((v): v is number => v !== null);
  const mediansPct = included.map((f) => f.open.medianPct).filter((v): v is number => v !== null);
  const worst = included
    .map((f) => ({ px: f.open.worstPx, frameId: f.frameId }))
    .filter((w): w is { px: number; frameId: string } => w.px !== null)
    .sort((a, b) => b.px - a.px)[0] ?? null;
  const contactsScored = included.reduce((s, f) => s + f.open.n + f.closed.n, 0);
  const line =
    `${included.length} of ${frames.length} frames scored, ${excluded.length} excluded` +
    (excluded.length ? ` (${excluded.map((e) => e.frameId).join(", ")})` : "") +
    `; ${contactsScored} contacts; median of per-frame medians ${r1(median(mediansPx))} px` +
    ` (${r1(median(mediansPct))}% of pitch) over ${included.length} frame${included.length === 1 ? "" : "s"}; worst contact ${r1(worst ? worst.px : null)} px` +
    (worst ? ` on ${worst.frameId}` : "");
  return {
    frames,
    framesSeen: frames.length,
    framesIncluded: included.length,
    framesExcluded: excluded,
    contactsScored,
    acrossFrames: { medianOfMediansPx: median(mediansPx), medianOfMediansPct: median(mediansPct), frames: included.length },
    worstOfAll: worst ? { px: worst.px, frameId: worst.frameId } : { px: null, frameId: null },
    line,
  };
}

/**
 * Whether two documents may be scored against each other at all. A different target definition means the numbers describe
 * different landmarks, so they are never compared: that is a refusal, not a caveat.
 */
export function comparable(reference: ContactExport, candidate: ContactExport): string | null {
  if (reference.landmark.version !== candidate.landmark.version)
    return `landmark version differs: reference ${reference.landmark.version}, candidate ${candidate.landmark.version}`;
  if (reference.landmark.id !== candidate.landmark.id)
    return `landmark differs: reference ${reference.landmark.id}, candidate ${candidate.landmark.id}`;
  if (reference.frame.id !== candidate.frame.id) return `different frames: ${reference.frame.id} vs ${candidate.frame.id}`;
  return null;
}

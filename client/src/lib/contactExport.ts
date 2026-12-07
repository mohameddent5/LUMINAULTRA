/**
 * Coordinates out of the app, as numbers.
 *
 * Until now a frame left the app as a picture or a PDF, so every comparison had to be read off pixels with the app's own
 * coloured outlines burned into them. This module writes the contacts the app already computes as a small JSON document,
 * so a set can be scored against numbers instead.
 *
 * Two things are kept apart on purpose:
 *  - the TARGET definition, which is landmark v1 (the incisal embrasure apex, 7 Dec 2026) and is the same for every
 *    document whatever produced it;
 *  - the LANDMARK A PRODUCER ACTUALLY EMITS. The model today emits the row where two traced outlines come closest
 *    (`contactBetweenPolys`), which is not the incisal embrasure apex. The document says so in `producer.landmarkEmitted`
 *    instead of calling it v1. A marker emits the apex and says so.
 *
 * A frame's trace-validity gate and overlay check are carried as tri-state: true, false, or null for "not evaluated". The
 * scorer excludes anything that is not true, so a number never prints off an uncertified frame.
 */

import { rowApexes, type Pt } from "./contacts";
import type { AutoDesign } from "./autoDesign";

/** The target definition. Printed on every document and every score. Never changed in place: a change is a new version. */
export const LANDMARK_V1 = { id: "incisal-embrasure-apex", version: "landmark v1", date: "2026-12-07" } as const;

export const CONTACT_EXPORT_SCHEMA = "lumina.contacts/1";

/** What the app computes today, named as itself. */
export const MODEL_LANDMARK = "incisal-embrasure-apex";

export type Tri = boolean | null;

export interface ExportContact {
  /** position in the row, left to right, 0-based */
  i: number;
  /** FDI pair, written small first so the key is stable whichever way the row is read */
  a: number;
  b: number;
  x: number;
  y: number;
  /** horizontal gap between the two outlines at that row, px (negative when they overlap) */
  gapPx: number;
  /** rows within 1 px of the closest gap */
  bandRows: number;
  /** contact height above the biting edge as a share of the traced crown, % (from the app's own reading) */
  heightSharePct: number;
  /** true when the two outlines do not meet at that row */
  separated: boolean;
  /** v1 tie-break: the two edges meet with no open V, so this contact is scored on its own */
  closed: boolean;
  /** v1 flag: the marker could not see the edge here. Never a guess. */
  visible: boolean;
  /** free note for the marker; empty for the model */
  note: string;
}

export interface ContactExport {
  schema: string;
  landmark: { id: string; version: string; date: string };
  producer: {
    kind: "model" | "marker";
    /** who or what produced the coordinates */
    name: string;
    /** the landmark this producer actually emits, as itself */
    landmarkEmitted: string;
    /** the definition it was asked to emit; for the model this is the target it does not yet meet */
    landmarkVersion: string;
  };
  frame: { id: string; widthPx: number; heightPx: number; sha256?: string };
  pipeline: { commit: string; config: string };
  gates: { traceValid: Tri; overlayChecked: Tri };
  pitch: { px: number | null; basis: string };
  contacts: ExportContact[];
  /** pairs where no landmark could be emitted, with the reason: a refusal is stated, never a point invented */
  refusals: { a: number; b: number; reason: string }[];
}

export interface BuildInput {
  frame: { id: string; widthPx: number; heightPx: number; sha256?: string };
  /** the design the app produced for this frame; only `teeth[].real` is read */
  design: Pick<AutoDesign, "teeth">;
  producer: ContactExport["producer"];
  pipeline: ContactExport["pipeline"];
  gates: ContactExport["gates"];
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((p, q) => p - q);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * The frame's pitch: the median horizontal distance between consecutive contacts, left to right. It is a property of the
 * row, not of any model, and it is what an error in px is expressed against. With fewer than two contacts there is no
 * pitch and the field is null rather than a guess.
 */
export function pitchOf(xs: number[]): number | null {
  const s = [...xs].sort((p, q) => p - q);
  const gaps: number[] = [];
  for (let i = 1; i < s.length; i++) gaps.push(s[i] - s[i - 1]);
  return median(gaps);
}

/** Contacts as the app computes them today, from the traced outlines, as a coordinates document. */
export function buildContactExport(input: BuildInput): ContactExport {
  const outs = input.design.teeth
    .filter((t) => t.real && t.real.length >= 3)
    .map((t) => ({ fdi: t.fdi, poly: t.real as Pt[] }));
  const { apexes, refused } = rowApexes(outs);
  const pairs = apexes.sort((p, q) => p.apex.x - q.apex.x);
  const contacts: ExportContact[] = pairs.map((r, i) => ({
    i,
    a: Math.min(r.a, r.b),
    b: Math.max(r.a, r.b),
    x: Math.round(r.apex.x * 100) / 100,
    y: Math.round(r.apex.y * 100) / 100,
    gapPx: r.apex.gapPx,
    bandRows: r.apex.bandRows,
    heightSharePct: Math.round(r.apex.heightShare * 1000) / 10,
    separated: r.apex.gapPx > 0,
    closed: r.apex.closed,
    visible: true,
    note: "",
  }));
  const px = pitchOf(contacts.map((c) => c.x));
  return {
    schema: CONTACT_EXPORT_SCHEMA,
    landmark: { ...LANDMARK_V1 },
    producer: input.producer,
    frame: input.frame,
    pipeline: input.pipeline,
    gates: input.gates,
    pitch: { px, basis: "median spacing of consecutive contacts in this document, left to right" },
    contacts,
    refusals: refused,
  };
}

/** A marker's own document, from points they placed. Same schema, so the two are directly comparable. */
export function buildMarkerExport(input: {
  frame: BuildInput["frame"];
  producer: { name: string };
  pipeline: BuildInput["pipeline"];
  gates: BuildInput["gates"];
  points: { a: number; b: number; x: number; y: number; closed?: boolean; visible?: boolean; note?: string }[];
}): ContactExport {
  const pts = [...input.points].sort((p, q) => p.x - q.x);
  const contacts: ExportContact[] = pts.map((p, i) => ({
    i,
    a: Math.min(p.a, p.b),
    b: Math.max(p.a, p.b),
    x: p.x,
    y: p.y,
    gapPx: 0,
    bandRows: 0,
    heightSharePct: 0,
    separated: false,
    closed: !!p.closed,
    visible: p.visible !== false,
    note: p.note ?? "",
  }));
  return {
    schema: CONTACT_EXPORT_SCHEMA,
    landmark: { ...LANDMARK_V1 },
    producer: { kind: "marker", name: input.producer.name, landmarkEmitted: LANDMARK_V1.id, landmarkVersion: LANDMARK_V1.version },
    frame: input.frame,
    pipeline: input.pipeline,
    gates: input.gates,
    pitch: { px: pitchOf(contacts.map((c) => c.x)), basis: "median spacing of consecutive contacts in this document, left to right" },
    contacts,
    refusals: [],
  };
}

/** Reads a document back, refusing anything this schema cannot interpret. Used by the scorer so the format has one owner. */
export function parseContactExport(raw: unknown): ContactExport {
  const d = raw as Partial<ContactExport> | null;
  if (!d || typeof d !== "object") throw new Error("not a coordinates document: not an object");
  if (d.schema !== CONTACT_EXPORT_SCHEMA) throw new Error(`not a coordinates document: schema ${String(d.schema)} is not ${CONTACT_EXPORT_SCHEMA}`);
  if (!d.landmark || typeof d.landmark.version !== "string") throw new Error("coordinates document has no landmark version");
  if (!d.frame || typeof d.frame.id !== "string") throw new Error("coordinates document has no frame id");
  if (!Array.isArray(d.contacts)) throw new Error("coordinates document has no contacts array");
  for (let i = 0; i < d.contacts.length; i++) {
    const c = d.contacts[i];
    if (typeof c.x !== "number" || typeof c.y !== "number" || typeof c.a !== "number" || typeof c.b !== "number")
      throw new Error(`contact ${i} is missing a pair or a position`);
    if (typeof c.visible !== "boolean") throw new Error(`contact ${i} has no visible flag (v1 requires it)`);
    if (typeof c.closed !== "boolean") throw new Error(`contact ${i} has no closed flag (v1 requires it)`);
  }
  if (!d.gates) throw new Error("coordinates document has no gates block");
  return d as ContactExport;
}

/** The pair key used to match a contact across two documents. Fixed here so the scorer cannot match by position. */
export function pairKey(a: number, b: number): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

/**
 * The studio's own one-call serialisation: the AutoDesign the page has already computed, written out as a coordinates
 * document. The frame id is derived from a hash of the decoded pixels, so no file name, patient name, date of birth or case
 * ID can reach the document. The trace-validity gate is left unknown, which means the scorer refuses this frame until the
 * gate is actually evaluated.
 *
 * Serialisation only: it reads the design and returns a document. Nothing measured is read back from it.
 */
export async function studioContactExport(
  canvas: { width: number; height: number; getContext: (id: "2d") => CanvasRenderingContext2D | null },
  design: Pick<AutoDesign, "teeth">,
  opts: { commit?: string; config?: string; name?: string; gates?: ContactExport["gates"] } = {},
): Promise<ContactExport | null> {
  const g = canvas.getContext("2d");
  if (!g) return null;
  const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
  const dig = await crypto.subtle.digest("SHA-256", px);
  const hash = Array.from(new Uint8Array(dig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return buildContactExport({
    frame: { id: `frame-${hash.slice(0, 12)}`, widthPx: canvas.width, heightPx: canvas.height, sha256: hash },
    design,
    producer: {
      kind: "model",
      name: opts.name ?? "studio pipeline (gradeFrame + refineWithSam + autoDesign)",
      landmarkEmitted: MODEL_LANDMARK,
      landmarkVersion: LANDMARK_V1.version,
    },
    pipeline: { commit: opts.commit ?? "unknown", config: opts.config ?? `studio, ${canvas.width}x${canvas.height}, photo as loaded` },
    gates: opts.gates ?? { traceValid: null, overlayChecked: null },
  });
}

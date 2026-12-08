/** Frame loading: pixels plus the boxes both methods will see. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { decodePng } from "./png";
import type { Box, BoundaryName, Frame, FrameTooth, Pt } from "./types";

export interface FrameJson {
  frame: string;
  w: number;
  h: number;
  provenance: "synthetic" | "clinical";
  note?: string;
  pxPerMm?: number | null;
  rowAngleDeg?: number | null;
  gingivaVisible?: boolean;
  teeth: Array<{
    fdi: number;
    kind?: string;
    visibleShare?: number;
    box: { x: number; y: number; w: number; h: number } | null;
    boundaries?: Record<string, number[][]>;
  }>;
}

export function listFrames(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "manifest.json")
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
}

export function readFrameJson(dir: string, id: string): FrameJson {
  return JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as FrameJson;
}

export function loadFrame(dir: string, id: string, boxSource: string): Frame {
  const meta = readFrameJson(dir, id);
  const raster = decodePng(readFileSync(join(dir, `${id}.png`)));
  if (raster.w !== meta.w || raster.h !== meta.h) {
    throw new Error(`${id}: png is ${raster.w}x${raster.h}, json says ${meta.w}x${meta.h}`);
  }
  const n = raster.w * raster.h;
  const luma = new Float32Array(n);
  const rg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = raster.rgb[i * 3];
    const g = raster.rgb[i * 3 + 1];
    const b = raster.rgb[i * 3 + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rg[i] = r - g;
  }
  const teeth: FrameTooth[] = [];
  for (const t of meta.teeth) {
    if (!t.box) continue; // a tooth the detector did not find is a different failure, not this harness's
    const box: Box = { ...t.box, score: 1 };
    const gt: Partial<Record<BoundaryName, Pt[]>> = {};
    if (t.boundaries) {
      for (const k of ["mesial", "distal", "incisal", "cervical"] as BoundaryName[]) {
        const pts = t.boundaries[k];
        if (pts) gt[k] = pts.map(([x, y]) => ({ x, y }));
      }
    }
    teeth.push({ fdi: t.fdi, box, kind: t.kind, visibleShare: t.visibleShare, gt });
  }
  teeth.sort((a, b) => a.box.x - b.box.x);
  return {
    id,
    w: raster.w,
    h: raster.h,
    rgb: raster.rgb,
    luma,
    rg,
    provenance: meta.provenance,
    pxPerMm: meta.pxPerMm ?? null,
    rowAngleDeg: meta.rowAngleDeg ?? null,
    teeth,
    boxSource,
    note: meta.note,
  };
}

export function gingivaVisible(meta: FrameJson): boolean {
  return meta.gingivaVisible !== false;
}

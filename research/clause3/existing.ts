/**
 * Column A of the harness: what the application claims today.
 *
 * This is not my reconstruction of the existing system. The measurement is the box
 * (width = box width, height = box height), which is the claim structure clause 1 and
 * clause 5 name, and the polygon comes from the application's own proposeOutline(),
 * including the label it puts on each tooth ("traced" | "ratio").
 *
 * Note what that label means in the application: proposedOutline.ts:47 sets
 * TRACE_WIDTH_TOL = 0.25 and :101 tests |box width - ratio width| / ratio width, so a
 * tooth is called "traced" when its BOX width happens to match a ratio. No boundary
 * pixel is examined. The harness prints the label so the two meanings cannot be
 * confused in a report.
 */
import { proposeOutline } from "../../client/src/lib/proposedOutline";
import type { Tooth } from "../../client/src/lib/smileEngine";
import type { Frame, Pt } from "./types";

export interface ExistingRow {
  fdi: number;
  widthPx: number;
  heightPx: number;
  /** the application's own label for this tooth's polygon */
  polygonSrc: "traced" | "ratio" | "none";
  polygon: Pt[] | null;
  /** true: this path has no way to abstain */
  measured: true;
}

export interface ExistingResult {
  rows: ExistingRow[];
  proposalNote: string;
  /** the application refused to draw a design at all, and why */
  proposalRefused: string | null;
}

function stubTooth(t: { fdi: number; box: { x: number; y: number; w: number; h: number } }): Tooth {
  const cx = t.box.x + t.box.w / 2;
  const cy = t.box.y + t.box.h / 2;
  return {
    id: t.fdi,
    cx,
    cy,
    area: t.box.w * t.box.h,
    tilt: 0,
    incisalDown: true,
    solidity: 1,
    bx: t.box.x,
    by: t.box.y,
    bw: t.box.w,
    bh: t.box.h,
    full: null as unknown as ImageData,
    own: null as unknown as ImageData,
  };
}

export function existingClaim(frame: Frame, gumSeen: boolean): ExistingResult {
  const rows: ExistingRow[] = frame.teeth.map((t) => ({
    fdi: t.fdi,
    widthPx: t.box.w,
    heightPx: t.box.h,
    polygonSrc: "none",
    polygon: null,
    measured: true,
  }));

  const upper = frame.teeth.map(stubTooth);
  const proposal = proposeOutline(upper, { x0: 0, y0: 0 }, gumSeen, true, null, []);
  if (!proposal.ok) {
    return { rows, proposalNote: "the application drew no design", proposalRefused: proposal.reason };
  }
  for (const p of proposal.teeth) {
    const cx = p.pts.reduce((a, q) => a + q.x, 0) / Math.max(1, p.pts.length);
    let best = -1;
    let bestD = Infinity;
    rows.forEach((r, i) => {
      const d = Math.abs(frame.teeth[i].box.x + frame.teeth[i].box.w / 2 - cx);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) {
      rows[best].polygonSrc = p.src;
      rows[best].polygon = p.pts;
    }
  }
  return { rows, proposalNote: proposal.notes[0] ?? "", proposalRefused: null };
}

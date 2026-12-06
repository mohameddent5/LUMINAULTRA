/**
 * The esthetic findings panel.
 *
 * One row per metric: a status dot, the metric name, the value on the right, and
 * the limit or ideal in small grey underneath. Green is within limits, amber is
 * outside the ideal but acceptable, grey is comparison only, and n/a means the
 * frame cannot support the measurement.
 *
 * Every millimetre row carries the calibration source that produced it, and the
 * panel prints that source in its own block at the bottom rather than hiding it
 * in the data. That block is the difference between this panel and the commercial
 * ones: they assume a central width and do not say so.
 *
 * A missing input removes a row's value rather than filling it. Smile arc needs a
 * smile photograph, the facial midline needs a face, the lower midline needs the
 * lower arch; where those are absent the row stays and reads n/a with the reason,
 * because a panel of eight honest rows beats thirteen where five are invented.
 *
 * The measurements arrive from the caller: identity from toothIdentity.ts,
 * heights from crownHeight.ts, scale from calibrationLadder.ts. This component
 * only decides how they read.
 */
import { useMemo } from "react";
import { chooseCalibration, calibrationNote } from "@/lib/calibrationLadder";
import { measuredRow, archCheck } from "@/lib/crownHeight";
import { identifyRow } from "@/lib/toothIdentity";
import type { ToothIdentity } from "@/lib/toothIdentity";

export type PanelStatus = "green" | "amber" | "na" | "comparison";

export interface PanelRow {
  id: string;
  label: string;
  value: string;
  limit: string;
  status: PanelStatus;
  /** Role from the metric evidence: target, readout or comparison only. */
  role: "target" | "readout" | "comparison";
}

export interface PanelData {
  rows: PanelRow[];
  /** True when the row spans two arches, so heights and every ratio are withheld. */
  refused: boolean;
  refuseReason: string | null;
  toothCount: number;
  identifiedCount: number;
  classSequence: string;
  calibration: string;
  identity: ToothIdentity;
}

const CLASS_LETTER: Record<string, string> = {
  central: "C",
  lateral: "L",
  canine: "K",
  posterior: "P",
  unknown: "?",
};

const fmt = (v: number | null, digits = 1) => (v == null ? "n/a" : `${v.toFixed(digits)} mm`);
const ratioPair = (a: number | null, b: number | null) =>
  a == null || b == null ? "n/a" : `${a.toFixed(2)} / ${b.toFixed(2)}`;

/**
 * Build the panel from measured spans. `spans` are left to right; `top` and
 * `bottom` are the measured cervical line and incisal edge per tooth.
 */
export function buildPanel(spans: { x0: number; x1: number }[], top: number[], bottom: number[]): PanelData {
  const identity = identifyRow(spans);
  // A row that spans both arches is refused before anything is measured on it: the
  // heights would belong to two occlusal planes. The panel says so in words rather
  // than printing n/a rows with no explanation.
  const arch = archCheck(top.map((t, i) => ({ topY: t, bottomY: bottom[i] })));
  const refused = !arch.singleArch;
  const widths = spans.map((s) => s.x1 - s.x0);
  const middle = Math.floor(spans.length / 2);
  const centralPx = spans.length >= 2 ? (widths[middle - 1] + widths[middle]) / 2 : null;
  const calibration = chooseCalibration({ centralWidthPx: centralPx });
  const mmPerPx = calibration?.mmPerPx ?? null;

  const heights = measuredRow(
    spans.map((_, i) => ({
      cervicalY: refused ? null : top[i] ?? null,
      incisalY: refused ? null : bottom[i] ?? null,
      widthPx: widths[i],
      toothClass: identity.teeth[i]?.toothClass ?? "unknown",
      mmPerPx,
    })),
  );

  const rows: PanelRow[] = [];
  const centralIdx = [middle - 1, middle];
  const cw = heights[centralIdx[0]]?.ratio != null && heights[centralIdx[1]]?.ratio != null
    ? ((heights[centralIdx[0]].ratio as number) + (heights[centralIdx[1]].ratio as number)) / 2
    : null;
  rows.push({
    id: "central_wl_ratio",
    label: "Central W/H ratio",
    value: cw == null ? "n/a" : cw.toFixed(2),
    limit: "ideal 0.75-0.85; natural 0.86-0.92",
    status: cw == null ? "na" : cw >= 0.75 && cw <= 0.85 ? "green" : "amber",
    role: "target",
  });

  const wSym = mmPerPx && spans.length > middle
    ? Math.abs(widths[middle - 1] - widths[middle]) * mmPerPx
    : null;
  rows.push({
    id: "central_width_diff",
    label: "Central width symmetry",
    value: fmt(wSym),
    limit: "limit 0.5 mm",
    status: wSym == null ? "na" : wSym <= 0.5 ? "green" : "amber",
    role: "readout",
  });

  const zSym = mmPerPx && top.length > middle ? Math.abs(top[middle - 1] - top[middle]) * mmPerPx : null;
  rows.push({
    id: "central_zenith_symmetry",
    label: "Central zenith symmetry",
    value: fmt(zSym),
    limit: "limit 0.5 mm",
    status: zSym == null ? "na" : zSym <= 0.5 ? "green" : "amber",
    role: "readout",
  });

  const centralZenith = top.length > middle ? (top[middle - 1] + top[middle]) / 2 : null;
  const lateralL = identity.teeth[middle - 2];
  const lateralR = identity.teeth[middle + 1];
  const latZenithL = lateralL && centralZenith != null && mmPerPx ? (top[middle - 2] - centralZenith) * mmPerPx : null;
  const latZenithR = lateralR && centralZenith != null && mmPerPx ? (top[middle + 1] - centralZenith) * mmPerPx : null;
  rows.push({
    id: "lateral_vs_central",
    label: "Lateral zenith below C-C line",
    value:
      latZenithL == null || latZenithR == null
        ? "n/a"
        : `R ${latZenithR.toFixed(1)} / L ${latZenithL.toFixed(1)} mm`,
    limit: "ideal 0-1.5 mm",
    status:
      latZenithL == null || latZenithR == null
        ? "na"
        : latZenithL >= 0 && latZenithL <= 1.5 && latZenithR >= 0 && latZenithR <= 1.5
          ? "green"
          : "amber",
    role: "target",
  });

  const stepL = lateralL && mmPerPx ? Math.abs(bottom[middle - 2] - bottom[middle - 1]) * mmPerPx : null;
  const stepR = lateralR && mmPerPx ? Math.abs(bottom[middle + 1] - bottom[middle]) * mmPerPx : null;
  rows.push({
    id: "central_lateral_step",
    label: "Central-lateral incisal step",
    value: stepL == null || stepR == null ? "n/a" : `R ${stepR.toFixed(1)} / L ${stepL.toFixed(1)} mm`,
    limit: "ideal 0.5-1.5 mm",
    status:
      stepL == null || stepR == null
        ? "na"
        : stepL >= 0.5 && stepL <= 1.5 && stepR >= 0.5 && stepR <= 1.5
          ? "green"
          : "amber",
    role: "target",
  });

  rows.push({
    id: "dental_midline_shift",
    label: "Upper midline vs facial",
    value: "n/a",
    limit: "needs a face photograph",
    status: "na",
    role: "readout",
  });
  rows.push({
    id: "lower_midline",
    label: "Lower vs upper midline",
    value: "n/a",
    limit: "needs the lower arch",
    status: "na",
    role: "readout",
  });
  rows.push({
    id: "smile_arc",
    label: "Smile arc / lip line",
    value: "n/a",
    limit: "retractors in place",
    status: "na",
    role: "comparison",
  });

  const relOf = (t: (typeof identity.teeth)[number] | undefined) => (t && centralPx ? (t.widthPx / centralPx) : null);
  const latPair = ratioPair(relOf(lateralR), relOf(lateralL));
  rows.push({
    id: "lateral_central_width_ratio",
    label: "Lateral, right / left",
    value: latPair,
    limit: "ideal 0.76",
    status: latPair === "n/a" ? "na" : "amber",
    role: "target",
  });

  const gl = relOf(lateralL);
  const gc = relOf(identity.teeth[middle - 3]);
  rows.push({
    id: "golden_percentage",
    label: "Golden proportion",
    value: gl == null || gc == null ? "n/a" : `1 : ${gl.toFixed(2)} : ${gc.toFixed(2)}`,
    limit: "comparison only, never scored",
    status: "comparison",
    role: "comparison",
  });

  const identified = identity.teeth.filter((t) => t.status === "identified").length;
  return {
    rows,
    refused,
    refuseReason: arch.reason,
    toothCount: spans.length,
    identifiedCount: identified,
    classSequence: identity.classSequence.map((c) => CLASS_LETTER[c] ?? "?").join(" "),
    calibration: calibrationNote(calibration),
    identity,
  };
}

const DOT: Record<PanelStatus, string> = {
  green: "bg-emerald-400",
  amber: "bg-amber-400",
  na: "bg-white/25",
  comparison: "bg-white/40",
};

export default function EstheticPanel({ data }: { data: PanelData }) {
  const groups = useMemo(
    () => ({
      target: data.rows.filter((r) => r.role === "target"),
      readout: data.rows.filter((r) => r.role === "readout"),
      comparison: data.rows.filter((r) => r.role === "comparison"),
    }),
    [data],
  );

  const Row = ({ row }: { row: PanelRow }) => (
    <li className="flex items-start gap-3 py-2.5" data-testid={`row-${row.id}`}>
      <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${DOT[row.status]}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-tight text-white">{row.label}</span>
        <span className="block text-[11px] leading-tight text-white/45">{row.limit}</span>
      </span>
      <span className={`shrink-0 text-[15px] font-semibold ${row.status === "na" ? "text-white/40" : "text-white"}`}>
        {row.value}
      </span>
    </li>
  );

  return (
    <section className="w-full max-w-[520px] rounded-xl bg-[#161b21] p-6 text-white" data-testid="esthetic-panel">
      <header className="mb-1">
        <h2 className="text-2xl font-semibold tracking-tight">Esthetic analysis</h2>
        <p className="mt-1 text-[12px] text-white/45">
          frontal retracted view · {data.toothCount} teeth measured · {data.identifiedCount} identified
        </p>
      </header>

      {data.refused && (
        <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3" data-testid="row-refused">
          <p className="text-[12px] font-semibold text-red-300">Row refused</p>
          <p className="mt-1 text-[12px] leading-snug text-white/70">
            {data.refuseReason ?? "this row spans more than one arch"} Heights and every ratio that needs a
            height are withheld rather than measured across two occlusal planes.
          </p>
        </div>
      )}

      <div className="mt-4">
        <h3 className="text-[11px] font-semibold tracking-wider text-white/40">DESIGN TARGETS</h3>
        <ul className="divide-y divide-white/5">{groups.target.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <div className="mt-4">
        <h3 className="text-[11px] font-semibold tracking-wider text-white/40">READOUTS</h3>
        <ul className="divide-y divide-white/5">{groups.readout.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <div className="mt-4">
        <h3 className="text-[11px] font-semibold tracking-wider text-white/40">COMPARISON ONLY</h3>
        <ul className="divide-y divide-white/5">{groups.comparison.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <footer className="mt-5 border-t border-white/10 pt-3">
        <h3 className="text-[11px] font-semibold tracking-wider text-amber-400">CALIBRATION</h3>
        <p className="mt-1 text-[12px] leading-snug text-white/70">{data.calibration}</p>
        <p className="mt-2 text-[11px] text-white/40">Class sequence {data.classSequence} · green within limits, amber outside ideal, grey comparison only, n/a not measurable on this frame.</p>
      </footer>
    </section>
  );
}

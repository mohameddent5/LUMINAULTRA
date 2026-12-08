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
  /** Plausibility flags in words; none of them withholds a number. */
  flagCount: number;
  flags: string[];
  classSequence: string;
  calibration: string;
  /** Where each quantity came from, printed with the panel. */
  sources: string[];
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
export function buildPanel(
  spans: { x0: number; x1: number }[],
  top: number[],
  bottom: number[],
  opts: { frameWidth?: number; heightsWithheld?: string | null } = {},
): PanelData {
  const identity = identifyRow(spans, { frameWidth: opts.frameWidth });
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

  const heightsWithheld = opts.heightsWithheld ?? null;
  const heights = measuredRow(
    spans.map((_, i) => ({
      cervicalY: refused || heightsWithheld ? null : top[i] ?? null,
      incisalY: refused || heightsWithheld ? null : bottom[i] ?? null,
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
  // A measured ratio outside the population band is printed and flagged, not
  // withheld: a crown wider relative to its height than the norm is a finding.
  // n/a is reserved for a height that did not measure, which is a different thing.
  const heightMissing = heightsWithheld
    ? `height withheld: ${heightsWithheld}`
    : heights[centralIdx[0]]?.heightPx == null || heights[centralIdx[1]]?.heightPx == null
      ? "height not measured on one central: the gingival margin was not found"
      : null;
  const cwPair = ratioPair(
    heights[centralIdx[0]]?.ratio ?? null,
    heights[centralIdx[1]]?.ratio ?? null,
  );
  rows.push({
    id: "central_wl_ratio",
    label: "Central W/H ratio, left / right",
    value: cw == null ? "n/a" : cwPair,
    limit: cw == null && heightMissing
      ? heightMissing
      : "ideal 0.75-0.85; natural 0.86-0.92 (population band, printed and flagged when outside)",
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
  // This row used to be amber whenever it had a value, which is a flag that carries no
  // information: a dentist learns in a minute to ignore it, and it is the one row whose
  // reference number is right. It can now be green, and the band it needs is stated rather
  // than invented. Reference 0.76 is the row's own figure; the published profile this app
  // compares against is lateral 7.0 mm over central 9.0 mm, which is 0.78, so the two agree
  // to 0.02. The tolerance is 0.10 because that is this app's own stated repeatability for a
  // lateral's width relative to the central (ProposedDesign, repeatability paragraph), so a
  // deviation inside it is this picture's noise rather than the mouth's shape.
  const LATERAL_REL_IDEAL = 0.76;
  const LATERAL_REL_TOL = 0.1;
  const latRels = [relOf(lateralR), relOf(lateralL)].filter((v): v is number => v != null);
  const latInBand = latRels.length > 0 && latRels.every((v) => Math.abs(v - LATERAL_REL_IDEAL) <= LATERAL_REL_TOL);
  rows.push({
    id: "lateral_central_width_ratio",
    label: "Lateral, right / left",
    value: latPair,
    limit: `ideal ${LATERAL_REL_IDEAL.toFixed(2)} of the central (published profile 7.0 / 9.0 = 0.78); green within +-${LATERAL_REL_TOL.toFixed(2)}, the stated repeatability of a lateral's relative width, so green means the measurement cannot be told apart from the reference and not that the proportion is ideal`,
    status: latRels.length === 0 ? "na" : latInBand ? "green" : "amber",
    role: "target",
  });

  const gl = relOf(lateralL) ?? relOf(lateralR);
  // A canine on either side supports the comparison; requiring the left one made
  // an available metric read n/a on rows whose class sequence plainly had a canine.
  // A canine the geometry rejected (frame cut, merged mask) still refuses it: a
  // comparison built on a partial tooth is worse than no comparison.
  const canineIdentified = identity.teeth.filter((t) => t.toothClass === "canine" && t.status === "identified");
  const gc = canineIdentified.length ? relOf(canineIdentified[0]) : null;
  rows.push({
    id: "golden_percentage",
    label: "Golden proportion",
    value: gl == null || gc == null ? "n/a" : `1 : ${gl.toFixed(2)} : ${gc.toFixed(2)}`,
    limit: "comparison only, never scored",
    status: "comparison",
    role: "comparison",
  });

  // Plausibility flags. Two bases, both labelled: the published canine-to-lateral
  // height ratio (clinical 1.12, anatomic 1.14-1.16) compared against the
  // patient's own lateral, and the software floors at mean minus two SD (canine
  // width 6.5 mm, height 6.8 mm). Width ordering is not tested here at all,
  // because a frontal photograph makes the canine look narrower than the lateral.
  const flags: string[] = identity.teeth.flatMap((t) => t.flags.map((f) => `${t.toothClass} ${t.index + 1}: ${f}`));
  for (const can of canineIdentified) {
    const lat = identity.teeth.find(
      (t) => t.side === can.side && t.slot === 2 && t.status === "identified",
    );
    const canH = heights[can.index]?.heightMm ?? null;
    const latH = lat ? heights[lat.index]?.heightMm ?? null : null;
    if (canH != null && latH != null && latH > 0 && canH / latH < 0.9) {
      flags.push(
        `canine ${can.index + 1}: measured height ${canH.toFixed(1)} mm is ${(canH / latH).toFixed(2)} of its adjacent lateral, against a published 1.12 clinical / 1.14-1.16 anatomic canine-to-lateral height ratio`,
      );
    }
    if (mmPerPx) {
      const canWmm = can.widthPx * mmPerPx;
      if (canWmm < 6.5) flags.push(`canine ${can.index + 1}: apparent width ${canWmm.toFixed(1)} mm is under the 6.5 mm software floor (mean 7.69 minus 2 SD), a convention not a paper threshold`);
      if (canH != null && canH < 6.8) flags.push(`canine ${can.index + 1}: height ${canH.toFixed(1)} mm is under the 6.8 mm software floor (mean 9.13 minus 2 SD), a convention not a paper threshold`);
    }
  }
  rows.push({
    id: "class_sequence",
    label: "Class sequence",
    value: identity.classSequence.map((c) => CLASS_LETTER[c] ?? "?").join(" "),
    limit: "slots counted from the midline; ? is unknown, and a flagged tooth keeps its class",
    status: "comparison",
    role: "comparison",
  });
  rows.push({
    id: "measured_spans",
    label: "Tooth widths / heights",
    value: mmPerPx
      ? spans.map((sp, i) => `${((sp.x1 - sp.x0) * mmPerPx).toFixed(1)}/${heights[i]?.heightMm != null ? (heights[i]!.heightMm as number).toFixed(1) : "n/a"}`).join("  ")
      : "n/a",
    limit: "mm, left to right, width/height per tooth",
    status: mmPerPx ? "comparison" : "na",
    role: "comparison",
  });
  const heightState = heightsWithheld
    ? { value: "withheld", limit: `heights withheld, merged mask: ${heightsWithheld}`, status: "na" as PanelStatus }
    : { value: "measured", limit: "gingival margin to incisal edge, validated against the operator's ink", status: "green" as PanelStatus };
  rows.push({
    id: "height_state",
    label: "Crown height source",
    value: heightState.value,
    limit: heightState.limit,
    status: heightState.status,
    role: "comparison",
  });

  rows.push({
    id: "plausibility_flags",
    label: "Plausibility flags",
    value: flags.length === 0 ? "none" : `${flags.length}`,
    limit: flags.length === 0 ? "no ordering or floor flag fired" : flags.slice(0, 2).join("; "),
    status: flags.length === 0 ? "green" : "amber",
    role: "comparison",
  });

  const identified = identity.teeth.filter((t) => t.status === "identified").length;
  return {
    rows,
    refused,
    refuseReason: arch.reason,
    toothCount: spans.length,
    identifiedCount: identified,
    flagCount: flags.length,
    flags,
    classSequence: identity.classSequence.map((c) => CLASS_LETTER[c] ?? "?").join(" "),
    calibration: calibrationNote(calibration),
    sources: [
      "widths: " + (mmPerPx ? "assumed from an 8.5 mm central, or a measured tooth when one is supplied" : "no scale"),
      "heights: " + (heightsWithheld ? "withheld, merged mask" : "measured from the gingival margin to the incisal edge"),
      "ratios: measured width over measured height, printed and flagged when outside the population band",
    ],
    identity,
  };
}

const DOT: Record<PanelStatus, string> = {
  green: "#34d399",
  amber: "#fbbf24",
  na: "rgba(255,255,255,0.25)",
  comparison: "rgba(255,255,255,0.45)",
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
      <span style={{ marginTop: 6, height: 11, width: 11, flexShrink: 0, borderRadius: 999, background: DOT[row.status] }} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span style={{ display: "block", fontSize: 15, lineHeight: 1.25, color: "#ffffff" }}>{row.label}</span>
        <span style={{ display: "block", fontSize: 11, lineHeight: 1.25, color: "rgba(255,255,255,0.45)" }}>{row.limit}</span>
      </span>
      <span style={{ flexShrink: 0, fontSize: 15, fontWeight: 600, color: row.status === "na" ? "rgba(255,255,255,0.4)" : "#ffffff" }}>
        {row.value}
      </span>
    </li>
  );

  return (
    <section style={{ width: "100%", maxWidth: 560, borderRadius: 12, background: "#161b21", padding: 24, color: "#ffffff" }} data-testid="esthetic-panel">
      <div style={{ marginBottom: 4 }}>
        <div style={{ fontSize: 24, fontWeight: 600, color: "#ffffff", margin: 0, background: "transparent", lineHeight: 1.2 }}>Esthetic analysis</div>
        <p style={{ marginTop: 4, fontSize: 12, color: "rgba(255,255,255,0.55)", background: "transparent" }}>
          frontal retracted view · {data.toothCount} teeth measured · {data.identifiedCount} identified
        </p>
      </div>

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
        <h3 style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "rgba(255,255,255,0.4)" }}>DESIGN TARGETS</h3>
        <ul className="divide-y divide-white/5">{groups.target.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <div className="mt-4">
        <h3 style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "rgba(255,255,255,0.4)" }}>READOUTS</h3>
        <ul className="divide-y divide-white/5">{groups.readout.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <div className="mt-4">
        <h3 style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "rgba(255,255,255,0.4)" }}>COMPARISON ONLY</h3>
        <ul className="divide-y divide-white/5">{groups.comparison.map((r) => <Row key={r.id} row={r} />)}</ul>
      </div>

      <div style={{ marginTop: 20, borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 12 }}>
        <h3 style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "#fbbf24" }}>CALIBRATION</h3>
        <p style={{ marginTop: 4, fontSize: 12, lineHeight: 1.35, color: "rgba(255,255,255,0.75)" }}>{data.calibration}</p>
        {data.sources.map((line) => (
          <p key={line} style={{ marginTop: 2, fontSize: 11, lineHeight: 1.35, color: "rgba(255,255,255,0.55)" }} data-testid="source-line">
            {line}
          </p>
        ))}
        <p style={{ marginTop: 8, fontSize: 11, color: "rgba(255,255,255,0.45)" }}>Class sequence {data.classSequence} · green within limits, amber outside ideal, grey comparison only, n/a not measurable on this frame.</p>
      </div>
    </section>
  );
}

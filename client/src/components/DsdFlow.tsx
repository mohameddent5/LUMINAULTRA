import { useEffect, useMemo, useState } from "react";
import { resolveFromDesign } from "@/lib/resolvedValues";
import { ContourEditor } from "@/components/ContourEditor";
import { tracedContours } from "@/lib/designDraw";
import { PROVENANCE_EVENT, getProvenance, provenanceReportLines, type ProvenanceRecord } from "@/lib/contourProvenance";
import { suggestCaptureType, lipEdgeClearanceCrowns, CAPTURE_TYPE_LABEL, type CaptureTypeId } from "@/lib/captureType";
import { autoLines, measureLines, scaleOf, type ScreenFinding, type ScreenInput } from "@/lib/screening";
import { EYE_SD_TOL_DEG, type FrameStats } from "@/lib/frameStats";
import { gingivalTop } from "@/lib/gingival";
import type { Consensus } from "@/lib/consensus";
import { smileArcFindings, endSideFindings, inventoryOf } from "@/lib/screening";
import { gapRows } from "@/lib/evidenceGaps";
import { inventoryFinding } from "@/lib/fdiInventory";
import { autoDesign, type RatioSetId } from "@/lib/autoDesign";
import { metricCoverage, metricStates } from "@/lib/metricStates";
import { RefLinesEditor } from "./RefLinesEditor";
import { ProposedDesign } from "./ProposedDesign";
import { documentActionsClosed, shareClosedLine } from "@/lib/stepGate";

export const GOAL: Record<string, string> = {
  "eye-line": "0 to 2° (level)", commissure: "parallel to eye line, within 2°", thirds: "about 100% (middle = lower third)", "lower-third": "about 1 : 2",
  midline: "dental on facial midline, under about 2 mm", "midline-angle": "parallel to facial midline, within 2°", "incisal-plane": "parallel to eye line, within 2°",
  "gum-show": "0 to 2 ok, 2 to 3 borderline, over 3 gummy (mm, needs caliper calibration)", "gum-box": "same (mm, needs caliper calibration)", "gum-colour": "same (mm, needs caliper calibration)", "incisal-asym": "under 6% of central length",
};
export const SRC: Record<string, [string, string]> = {
  "eye-line": ["teaching norm", "DSD protocol (PMID 28196157)"], commissure: ["teaching norm", "PMC3010027"], thirds: ["teaching norm", "PMC3010027"], "lower-third": ["teaching norm", "PMC3010027"],
  midline: ["teaching norm", "over 2 mm is often tolerated if parallel to the facial midline (PMC6112329)"], "midline-angle": ["evidence", "cant noticed by over 90% of raters at 4 degrees (PMC3668882); our 2 degree note is a screening choice"],
  "incisal-plane": ["evidence", "cant noticed by over 90% of raters at 4 degrees (PMC3668882); our 2 degree note is a screening choice"],
  "gum-show": ["evidence", "up to about 3 mm accepted (doi 10.1038/s41598-023-45641-y); 0 to 2 ideal is a teaching norm"], "gum-box": ["evidence", "same thresholds; box top tends to read high"], "gum-colour": ["evidence", "same gum display thresholds; estimate checked on one labelled photo only"], "incisal-asym": ["teaching norm", "PMC6112329"],
};
const VERIFY: Record<string, string> = {
  "eye-line": "Retake level or confirm head position before trusting the other angles.",
  commissure: "Compare with a full-smile clinical photo.",
  thirds: "Check on a relaxed frontal photo with the hair line visible.",
  "lower-third": "Check lip position at rest.",
  midline: "Confirm on a frontal photo with a horizontal reference.",
  "midline-angle": "Confirm with a facebow or a straight-on photo.",
  "incisal-plane": "Check the occlusal plane clinically or with a profile photo.",
  "gum-show": "Posed smile and at-rest photographs; periodontal probing if gingival findings are present.",
  "incisal-asym": "Verify on the mouth with a mirror, not from the photo box.",
};
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
function printReport(rows: ScreenFinding[], flags: string[], calibrated: boolean, scaleText: string) {
  const w = window.open("", "_blank");
  if (!w) return;
  const key = rows.filter((r) => (r.level !== "ok" || r.unreliable) && r.value !== "n/a");
  const flagged = rows.filter((r) => r.level !== "ok").length;
  const card = (r: ScreenFinding) => `<div class="card"><b>${esc(r.label)}: ${esc(r.unreliable ? "check by eye" : r.value + (r.range ? " (" + r.range + ")" : ""))}</b><div>${r.unreliable ? "Not reliable on this photo" : r.level === "check" ? "Outside the goal on this photo" : "Borderline or uncertain"} (goal: ${esc(GOAL[r.id] || "n/a")})</div><div class="v">Verify: ${esc(VERIFY[r.id] || "Check clinically.")}</div></div>`;
  const snap = rows.filter((r) => !key.includes(r)).map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.unreliable ? "Not reliable, check by eye: " + r.unreliable : r.value + (r.range ? " (" + r.range + ")" : ""))}</td><td>${esc(GOAL[r.id] || "")}${SRC[r.id] ? `<br><small>${esc(SRC[r.id][0] + ": " + SRC[r.id][1])}</small>` : ""}</td><td>${r.unreliable ? "Check by eye" : r.level === "ok" ? "Right" : r.level === "note" ? "Uncertain" : "Wrong"}</td></tr>`).join("");
  const list = ["Review key findings before the patient is seated.", "Prepare full-smile and at-rest photographs for clinical comparison.", ...(rows.some((r) => r.id === "gum-show" && r.level !== "ok") ? ["Periodontal probing is recommended: gum show is outside the goal."] : []), "Frontal clinical photograph with a horizontal reference level may be useful.", ...(flagged >= 3 ? ["Several parameters flagged: consider mounted models before consultation."] : []), ...flags.map((f) => `Flag to check clinically: ${f}`)];
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Pre-clinical DSD screening summary</title><style>@page{size:A4;margin:9mm}body{font:10.5px/1.3 system-ui,sans-serif;margin:0;color:#0f172a}h1{font-size:17px;margin:0}h2{background:#0e7490;color:#fff;padding:3px 8px;font-size:10.5px;margin:8px 0 4px}.card{border:1px solid #94a3b8;border-radius:6px;padding:4px 6px;margin:3px 0}.v{color:#475569;font-size:12px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e2e8f0;padding:2px 4px;text-align:left;vertical-align:top}.meta{display:flex;gap:24px;background:#f1f5f9;padding:6px 8px;margin-top:8px}li{margin:1px 0;list-style:none}li:before{content:"\\2610  "}small{color:#475569}</style></head><body>
<h1>Pre-clinical DSD screening summary</h1><small>Screening only. Requires clinical verification before any decision. No single score is given on purpose.</small>
<div class="meta"><span>Patient ID: ________</span><span>Date: ${esc(new Date().toLocaleString())}</span><span>Scale: ${esc(scaleText)}</span><span>Mode: single photo, no depth</span></div>
<h2>KEY FINDINGS (${key.length})</h2>${key.length ? key.map(card).join("") : "<div class='card'>No measured parameter is outside its goal on this photo. Still verify clinically.</div>"}
<h2>OTHER PARAMETERS (the rest are in the key findings above)</h2><table><tr><th>Measure</th><th>Value</th><th>Goal</th><th>Flag</th></tr>${snap}</table>
<h2>ADDITIONAL OBSERVATIONS</h2><div class="card">Heights in the design are derived (width / 0.78), not measured. Numbers come from a face mesh and rough tooth boxes (about 5 to 15% error); gum show and mm values are estimates (about 1 mm). Decay flags are investigational.</div>
<h2>PRE-SESSION CONSIDERATIONS</h2><ul style="padding:0">${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
const FLAG = { ok: ["Right", "bg-emerald-400"], note: ["Uncertain / borderline", "bg-amber-300"], check: ["Wrong (outside goal)", "bg-red-400"] } as const;

export function reportRows(input: ScreenInput, src: HTMLCanvasElement, calMm: number | undefined, agree: { c: Consensus | null; running: boolean } | null | undefined, fs: FrameStats | null | undefined, capOverride?: CaptureTypeId, shared?: { design: ReturnType<typeof autoDesign> | null; rv: ReturnType<typeof resolveFromDesign> | null }): ScreenFinding[] {
    // The cant may not print unless the resolved table allows it, and the edge line and plane are fitted through verified
    // teeth only. The design is built from the plain input: the refusal is downstream of the proposal, so feeding it back
    // into autoDesign would move the proposal and change which teeth are refused in the first place.
    // THE FLOW'S ONE OBJECT when the flow has one: the report's rows then read the same design and the same resolution as the
    // design panel and the per-tooth table, so the three cannot disagree about which tooth was refused or what its height is.
    // The fallback is the printed report's own build, which stays separate on purpose: it is produced from a stored frame and
    // must not print numbers from a design the panel never drew.
    let dd: ReturnType<typeof autoDesign> = shared ? shared.design : null;
    let rv: ReturnType<typeof resolveFromDesign> | null = shared ? shared.rv : null;
    if (!shared) { try { dd = autoDesign(input, src, calMm); rv = dd ? resolveFromDesign({ design: dd }) : null; } catch { dd = null; rv = null; } }
    const refusedCx = dd && rv ? (() => {
      const bad = new Set([...rv.unverified, ...rv.notDetected]);
      return tracedContours(dd).filter((t) => bad.has(t.fdi)).map((t) => t.pts.reduce((acc, q) => acc + q.x, 0) / t.pts.length);
    })() : [];
    const a = autoLines({ ...input, refusedCx });
    // Same rule on the report step: a refused central withholds the gum-show row and the dental midline and names the tooth.
    a.lines.centralRefusedFdi = [...(rv ? [...rv.unverified, ...rv.notDetected] : []), ...(dd?.count ? dd.count.detectedNotMeasured : [])].filter((f) => f === 11 || f === 21);
    if (calMm && a.lines.cw && calMm > 3 && calMm < 15) a.lines.pxPerMm = a.lines.cw / calMm;
    if (rv && "withheld" in rv.cant) a.lines.cantWithheld = rv.cant.reason;
    if (!rv) a.lines.cantWithheld = "the outline check did not run on this case, so no cant is printed";
    const f: ScreenFinding[] = [...measureLines(a.lines)];
    if (a.asym) f.push(a.asym);
    {
      // M7: per-FDI-slot inventory row (present / unclear outline / not visible, never "missing").
      const invRow = inventoryFinding(inventoryOf(input));
      f.push({ id: "fdi-inventory", label: "Slots visible in this photo", value: invRow.value, level: invRow.level, note: invRow.note });
    }
    {
      // M16: how far the careful (SAM) reading moved the first reading's outlines. Reported, never hidden.
      const rs = input.refineShift;
      if (rs && rs.matched > 0) {
        f.push({
          id: "refine-shift",
          label: "Tooth outline refinement (second reading)",
          // A mean equal to the max is not a suspicious coincidence here: with one matched tooth they are the same
          // number by definition, so the count is stated instead of leaving the reader to guess.
          value: rs.matched < 2
            ? `one tooth matched, moved ${rs.meanShiftPx} px (not an average)`
            : `outlines moved a mean ${rs.meanShiftPx} px, max ${rs.maxShiftPx} px (${rs.matched} teeth matched)`,
          level: rs.flagged > 0 ? "note" : "ok",
          note: `The careful second reading adjusted the first reading's tooth outlines on ${rs.matched} teeth. ${rs.flagged} tooth/teeth moved more than ${rs.flagPx} px and are treated as less certain.${rs.added || rs.removed ? ` ${rs.added} tooth/teeth appear only in the careful read, ${rs.removed} only in the first.` : ""} The ${rs.flagPx} px threshold is our own choice, not validated.`,
        });
      }
    }
    const nUp = input.teeth.filter((t) => t.incisalDown).length;
    // an odd count only makes the midline doubtful when the chosen pair is not clearly the two widest, similar teeth in the middle (centrals are wider than their neighbours and close to each other in width)
    const upS = input.teeth.filter((t) => t.incisalDown).sort((p, q) => p.cx - q.cx);
    const ia = a.centrals ? upS.indexOf(a.centrals[0]) : -1;
    const clearCentrals = (() => {
      if (ia < 0 || ia + 1 >= upS.length) return false;
      const wA = upS[ia].bw, wB = upS[ia + 1].bw, wL = ia > 0 ? upS[ia - 1].bw : 0, wR = ia + 2 < upS.length ? upS[ia + 2].bw : 0;
      return Math.abs(wA - wB) / Math.max(wA, wB) <= 0.25 && Math.min(wA, wB) >= 1.05 * Math.max(wL, wR) && (wL > 0 || wR > 0);
    })();
    if (nUp % 2 === 1 && !clearCentrals) for (const x of f) if (x.id === "midline" || x.id === "midline-angle") x.unreliable = `an odd number of upper teeth (${nUp}) was found, so the gap taken as the dental midline may be one tooth off`;
    if (!a.enough) f.push({ id: "no-teeth", label: "Upper teeth", value: "n/a", level: "note", note: "Fewer than 4 upper teeth were found, so tooth-based numbers are not available." });
    else if (!a.trusted) f.push({ id: "midline-unreliable", label: "Dental midline", value: "n/a", level: "note", note: "The row found is not symmetric enough (missing, broken or merged tooth): mark by eye." });
    if (a.centrals && a.lines.marks?.upperLip && a.lines.cw) {
      // Gum show is expressed as a share of the central incisor's width, so it depends on 11 and 21 through the same denominator
      // a width does. The reference decides whether that ruler was verified.
      // The reference the gum-show row rests on is the flow's own resolution, not a second build: this used to call autoDesign and
      // resolveFromDesign again inside the rows, which is one more object on the frame and one more chance to disagree.
      const rvGum = rv;
      const refState = rvGum?.reference.state ?? "widths_refused";
      try {
        const tops = a.centrals.map((t) => gingivalTop(src, input.region.x0 + t.bx, t.bw, input.region.y0 + t.by, t.bh)).filter((v): v is number => v !== null);
        if (tops.length === 2) {
          const sc = scaleOf(a.lines), calibrated = sc.tag === "calibrated", cw = Math.max(1, a.lines.cw);
          const conv = (px: number) => (calibrated ? px / sc.ppm : (px / cw) * 100);
          const unit = calibrated ? " mm" : "% of a central width";
          const top = (tops[0] + tops[1]) / 2, g2 = conv(top - a.lines.marks.upperLip.y);
          const box = f.find((x) => x.id === "gum-show");
          const g1 = box && a.lines.ctop !== undefined ? conv(a.lines.ctop - a.lines.marks.upperLip.y) : null;
          const tooBig = (d: number) => (calibrated ? d > 1.5 : d > 20); // 1.5 mm when calibrated; 20% of a central width otherwise (our own screening choice, not a published norm)
          const diff = g1 === null ? null : Math.abs(g1 - g2);
          const r1 = (v: number) => Math.round(v * 10) / 10;
          const ok = g1 !== null && a.centrals.every((t, k) => tops[k] >= input.region.y0 + t.by - 1 && tops[k] <= input.region.y0 + t.by + 0.4 * t.bh);
          const lvl = (g: number): "ok" | "note" | "check" => (calibrated ? (g > 3 ? "check" : g > 2 ? "note" : "ok") : "note");
          const show = (g: number) => (g <= 0 ? "none" : calibrated ? `${r1(g)} mm` : `about ${r1(g)}${unit}`);
          const scaleNote = calibrated ? sc.text : "shown as a share of a central incisor's width; millimetres only after caliper calibration";
          if (box && ok && g1 !== null) {
            f.push({ id: "gum-box", label: "Gum show, tooth-box-top estimate (cross-check)", value: show(g1), level: lvl(g1), note: "Uses the top of the tooth box as the gingival margin. On the labelled photo (ex6) this sat about 16% of the box height too high, so it tends to read high." });
            box.label = "Gum show at this smile (lip edge to gingival margin, colour-step estimate)";
            box.value = show(g2); box.level = lvl(g2);
            box.note = `Estimated. The gingival margin is where the gum colour changes to tooth down the middle of each central; on the one hand-labelled photo (ex6, 7 teeth) it was off by a median 8% of tooth height versus 16% for the box top (tuned on that same photo, no leave-one-out possible). Lip edge from the face mesh; ${scaleNote}. Box-top estimate: ${show(g1)}${diff !== null && tooBig(diff) ? `. The two differ by ${r1(diff)}${unit}: check by eye.` : "."} Valid only for a natural posed smile.`;
            if (diff !== null && tooBig(diff) && box.level === "ok") box.level = "note";
          } else {
            f.push({ id: "gum-colour", label: "Gum show, colour-step estimate (cross-check)", value: show(g2), level: lvl(g2), note: "The colour step fell outside the tooth box range, so the box-top figure stays as the headline." });
          }
          // Withheld, not printed: the share is taken against the central incisor's width, so an unverified central makes it a
          // number against a ruler the trace did not find.
          if (refState !== "central_average") {
            const reason = rvGum ? rvGum.reference.reason || "the central incisor's width is the ruler and it was not confirmed" : "no traced outline was available to verify the central incisor's width";
            for (const x of f) if (x.id === "gum-colour" || x.id === "gum-box") {
              x.value = "withheld";
              x.level = "note";
              x.note = `Withheld: ${reason}. Gum show is a share of the central incisor's width, so it is not printed against a ruler that was not confirmed.`;
            }
          }
        }
      } catch { /* pixel read failed: cross-check skipped */ }
    }
    f.push(...smileArcFindings(input));
    f.push(...endSideFindings(input));
    if (agree) {
      const c = agree.c;
      if (agree.running) f.push({ id: "agree", label: "Tooth analysis across extra frames", value: "running...", level: "note", note: "Three more frames of the same smile are being read. The numbers above come from the best frame alone until this finishes." });
      else if (!c) f.push({ id: "agree", label: "Tooth analysis across extra frames", value: "not enough frames agreed to report", level: "note", note: "Fewer than 3 frames could be read, or the upper-tooth count tied between frames. Treat the single-frame numbers with care." });
      else {
        const r1b = (v: number) => Math.round(v * 10) / 10;
        const uu = a.lines.pxPerMm ? "mm" : "% of a central width";
        f.push({ id: "agree", label: `Tooth analysis across ${c.nTotal} frames`, value: `${c.count ? `${c.count.mode} upper teeth in ${c.count.agree} of ${c.nTotal} frames` : "tooth count not agreed"}${c.mid ? `; dental midline ${r1b(c.mid.med)} ${uu} off (spread ${r1b(c.mid.mad)}, ${c.mid.n} frames)` : "; midline not agreed"}${c.gum ? `; gum show (box top) ${r1b(c.gum.med)} ${uu} (spread ${r1b(c.gum.mad)})` : ""}${c.arc ? `; smile arc ${c.arc.mode} in ${c.arc.agree} of ${c.nTotal}` : ""}`, level: c.count ? "ok" : "note", note: `Frames whose tooth count differed from the most common count were dropped (${c.nTotal - c.nUsed} of ${c.nTotal}). Plain majority and median, no tuned thresholds. On a test with one held-out photo copied 9 times (re-encoded and nudged) the single-frame midline error ranged from 0.2 to 8.3 mm and the tooth count from 6 to 7, which is why this row exists. Spread shows repeatability, not accuracy. Untested on a real camera.${c.flagged.yes > 0 && c.flagged.yes < c.flagged.of ? ` The braces or decay flag was raised in ${c.flagged.yes} of ${c.flagged.of} frames, so it is not stable.` : ""}` });
      }
    }
    if (fs && typeof fs.tiltDeg === "number") {
      f.push({ id: "phone-tilt", label: "Phone tilt during capture (sensor)", value: `${(Math.round(fs.tiltDeg * 10) / 10)}° sideways; eye line in the image ${(Math.round(fs.eye.med * 10) / 10)}°`, level: "note", note: "Head roll and camera roll cannot be told apart from the image alone. The phone's tilt sensor gives the camera roll, but its sign differs between the front and back camera and is not confirmed on a live device yet, so the two numbers are shown side by side and NOT subtracted. If the tilt is near 0, the eye line angle is mostly head roll. Untested on a live camera." });
    }
    if (fs) {
      const r1 = (v: number) => Math.round(v * 10) / 10;
      const bad = fs.eye.sd > EYE_SD_TOL_DEG || fs.com.sd > EYE_SD_TOL_DEG;
      f.push({ id: "frames", label: `Frame-to-frame consensus over ${fs.n} camera frames${fs.dropped ? ` (${fs.dropped} outlier frame${fs.dropped > 1 ? "s" : ""} dropped)` : ""}`, value: `eye line ${r1(fs.eye.med)}° ± ${r1(fs.eye.sd)}°, mouth corners ${r1(fs.com.med)}° ± ${r1(fs.com.sd)}°, mid offset ${r1(fs.mid.med)}% ± ${r1(fs.mid.sd)}%, iris size ± ${r1((fs.iris.sd / Math.max(1e-6, fs.iris.med)) * 100)}%`, level: bad ? "check" : "ok", note: "Median over the frames of the smile capture with a robust spread (MAD). Frames more than 3.5 spreads from the median on any measure are dropped first (our own screening choice, tested on synthetic frames only, not on a real camera). A large spread means the head or expression moved, so single-frame angles are not reliable. Spread shows repeatability, not accuracy against the truth." });
      if (bad) for (const x of f) if (x.id === "eye-line" || x.id === "commissure") x.unreliable = `angles vary by more than ${EYE_SD_TOL_DEG}° between frames`;
    }
    // The count itself comes from input.teeth; the design is only the gate that says a design exists, so it reads the same
    // object as everything else here instead of building a third one to ask a yes/no question.
    if (dd) {
      const w = input.teeth.filter((t) => t.incisalDown).sort((x, y) => x.cx - y.cx);
      f.push({ id: "teeth-found", label: "Upper teeth found", value: `${w.length}`, level: w.length >= 6 ? "ok" : "note", note: "Teeth the automatic outline found; design uses the 6 nearest the midline." });
    }
    const sc0 = scaleOf(a.lines);
    if (sc0.tag === "calibrated") {
      const e = sc0.errPct / 100, q = (v: number) => Math.round(v * 10) / 10;
      for (const x of f) if (x.num !== undefined && !x.unreliable && (x.id === "gum-show" || x.id === "midline")) {
        const m0 = /^(-?[\d.]+) mm/.exec(x.value); if (!m0) continue; const v = Math.abs(parseFloat(m0[1])), lo = q(v * (1 - e)), hi = q(v * (1 + e));
        x.range = `range ${lo} to ${hi} mm`;
      }
    }
    {
      // M13 observability row: every core metric is measured or explicitly not measurable, nothing imputed.
      // M7: slot occupancy from the FDI inventory demotes metrics whose slots are not occupied.
      const lo5 = input.face?.lowerLip && input.face.lowerLip.length > 5 ? input.face.lowerLip[5] : null, up0 = input.face?.marks?.upperLip;
      const clrC = lipEdgeClearanceCrowns({ lowerLip: input.face?.lowerLip, ipl: input.face?.ipl, teeth: (input.teeth || []) as any, region: input.region });
      const sug = suggestCaptureType({ hasFace: !!input.face, lipGapIris: lo5 && up0 && input.face?.irisPx ? Math.hypot(lo5.x - up0.x, lo5.y - up0.y) / input.face.irisPx : null, clearanceCrowns: clrC });
      const capT = capOverride ?? sug.type;
      f.push({ id: "capture-type", label: "Capture type", value: `${CAPTURE_TYPE_LABEL[capT]}${capOverride ? " (set by you)" : " (suggested)"}`, level: "ok", note: `Heuristic from the face mesh, not a trained classifier: ${sug.basis}. Lip-to-edge clearance ${clrC === null ? "not measurable on this frame (the mesh missed the lower lip or the centrals), so a retractor cannot be ruled out by it" : `${clrC.toFixed(2)} central crown heights`}. A retractor is also suggested when the lower lip sits more than half a central crown height below the incisal edges; when the mesh misses the lip that check cannot run, so pick Retracted yourself in that case. Either way the withholding of smile arc, gum display and lower third follows the type, and this heuristic has no accuracy figure.` });
      const states = metricStates(f, dd, capT, inventoryOf(input));
      const cov = metricCoverage(states);
      f.push({
        id: "metric-coverage",
        label: "Core metric coverage",
        value: `${cov.measuredCount} of ${cov.total} core metrics measured (${cov.observedWeightPct}% of the weighted set)${cov.compositeWithheld ? "; too much missing for any overall summary" : ""}`,
        level: cov.measuredCount < cov.total ? "note" : "ok",
        // The capture type does not move this count: a metric the app measured stays measured whatever the type, and the type
        // only adds the caveat below. Before this, a frame whose lip was lost read as MORE coverage than the same frame with
        // the lip visible, because the lost lip flipped the type and released metrics the retracted type had withheld.
        note: (cov.withheld.length ? `Not measurable on this photo: ${cov.withheld.map((w2) => `${w2.label} (${w2.reasons[0]})`).join("; ")}. ` : "") + (cov.typeCaveats.length ? `Measured, but this is a ${capT} capture and it does not show ${cov.typeCaveats.map((c) => c.label.toLowerCase()).join(", ")} in the natural smile: read those as readings of this photo, not of the smile, and do not count them as better evidence than a posed-smile frame gives. ` : "") + "Each core metric is either measured or explicitly not measurable with its reason; nothing is filled in by assumption. No single score is given on purpose. Capture type is assumed to be a posed smile (no retracted-view classifier yet).",
      });
    }
    // Item 4: a row a gap took off the page leaves a name instead of a hole. `f` is what this function actually built, so a
    // gap row cannot sit beside the row it says is missing, and a gap that costs nothing prints nothing. The same call runs
    // in screen(); this is the one the page and the printed report go through.
    f.push(...gapRows(input, new Set(f.map((r) => r.id)), { pxPerMm: a.lines.pxPerMm }));
    return f;
}

function Report({ capOverride, calMm, src, input, flags, muted, card, fs, agree, shared, caseKey }: { capOverride?: CaptureTypeId; calMm?: number; agree?: { c: Consensus | null; running: boolean } | null; src: HTMLCanvasElement; fs?: FrameStats | null; input: ScreenInput; flags: string[]; muted: string; card: string; caseKey: string; shared?: { design: ReturnType<typeof autoDesign> | null; rv: ReturnType<typeof resolveFromDesign> | null } }) {
  // What the drawing did with his lines, read from the record the editor wrote for this photo. A missing record is said out
  // loud rather than assumed to be the app's own outlines.
  const [prov, setProv] = useState<ProvenanceRecord | null>(() => getProvenance(caseKey));
  useEffect(() => {
    const read = () => setProv(getProvenance(caseKey));
    window.addEventListener(PROVENANCE_EVENT, read);
    const t = setTimeout(read, 0);
    return () => { window.removeEventListener(PROVENANCE_EVENT, read); clearTimeout(t); };
  }, [caseKey]);
  const provLines = provenanceReportLines(prov);
  const rows = useMemo(() => reportRows(input, src, calMm, agree, fs, capOverride, shared), [input.teeth, input.face, input.region.x0, input.region.y0, calMm, capOverride, shared]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showAll, setShowAll] = useState(false);
  const needLook = rows.filter((r) => (r.level !== "ok" || r.unreliable) && r.value !== "n/a");
  const shown = showAll ? rows : needLook;
  const gum = rows.find((r) => r.id === "gum-show");
  const scTag = useMemo(() => { const a = autoLines(input); if (calMm && a.lines.cw && calMm > 3 && calMm < 15) a.lines.pxPerMm = a.lines.cw / calMm; return scaleOf(a.lines); }, [input.teeth, input.face, input.region.x0, input.region.y0, calMm]); // eslint-disable-line react-hooks/exhaustive-deps
  const basis = scTag.tag === "calibrated" ? "Scale from your caliper width; the rough tooth boxes still add about 15%." : "Measured in percent of a central width or in pixels. Millimetres need one caliper entry (a measured central width); no assumed iris or tooth width is used.";
  const calibrated = !!(calMm && calMm > 3 && calMm < 15);
  return (
    <section className={`${card} w-full`} data-testid="dsd-report">
      {input.captureRefusal && (
        <p data-testid="report-refused" className="text-sm text-amber-300">{shareClosedLine(input.captureRefusal)}</p>
      )}
      <h3 className="text-xl font-semibold">Report for the dentist</h3>
      <div className="rounded-xl border border-white/20 p-3 mt-2" data-testid="report-headline">
        <div className={muted}>Headline: gum show at this smile</div>
        <div className="text-3xl font-semibold">{gum ? (gum.unreliable ? "not reliable, check by eye" : gum.value) : "not measurable"}{gum?.range && !gum.unreliable ? <span className="text-base font-normal opacity-75"> ({gum.range})</span> : null}</div>
        <div className={`${muted} text-sm`}>{basis}</div>
        <details className={`${muted} text-sm`}><summary className="cursor-pointer min-h-[44px] flex items-center underline">How this was measured</summary>{gum ? gum.note : "Needs a face in frame (lip edge) and 4 or more upper teeth. Without a calibrated central width it assumes an 8.5 mm central incisor."}</details>
      </div>
      <div className="rounded-xl border border-white/20 p-3 mt-2" data-testid="report-provenance">
        <div className={muted}>{provLines.title}</div>
        <ul className="text-sm">
          {provLines.lines.map((l, i) => <li key={i} data-testid={`provenance-line-${i}`}>{l}</li>)}
        </ul>
      </div>
      <button type="button" className="underline text-base min-h-[44px]" data-testid="report-print" disabled={documentActionsClosed(input.captureRefusal)} onClick={() => { if (documentActionsClosed(input.captureRefusal)) return; printReport(rows, flags, calibrated, scTag.tag === "calibrated" ? "Calibrated on the caliper width entered" : "No millimetre scale: percent of a central width and pixels (no assumed iris or tooth width)"); }}>Print or save the report (one page)</button>
      <ul className="mt-3 divide-y divide-white/10">
        {shown.map((r) => (
          <li key={r.id} className="py-3" data-testid={`report-${r.id}`}>
            <div className="flex items-start gap-2">
              <span className={`mt-1.5 inline-block w-3 h-3 rounded-full shrink-0 ${r.unreliable ? "bg-slate-400" : FLAG[r.level][1]}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="font-semibold break-words">{r.label}</div>
                <div className="break-words">{r.unreliable ? "Not reliable, check by eye" : <>{r.value}{r.range ? <span className={`text-sm ${muted}`}> ({r.range})</span> : null}</>} <span className={`text-sm ${muted}`}>· {r.unreliable ? "Check by eye" : FLAG[r.level][0]}</span></div>
                {GOAL[r.id] && <div className={`text-sm ${muted}`}>Goal: {GOAL[r.id]}</div>}
                <details className={`text-sm ${muted}`}><summary className="cursor-pointer underline min-h-[32px] flex items-center">Details and source</summary>
                  {r.unreliable ? <p>Why not reliable: {r.unreliable}</p> : null}
                  <p>{r.note}</p>
                  {SRC[r.id] && <p>{SRC[r.id][0]}: {SRC[r.id][1]}</p>}
                  {VERIFY[r.id] && <p>To verify: {VERIFY[r.id]}</p>}
                </details>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="underline text-base min-h-[44px]" onClick={() => setShowAll(!showAll)}>{showAll ? "Show only what needs a look" : `Show all ${rows.length} measurements (${needLook.length} need a look)`}</button>
      {flags.length > 0 && <ul className={`${muted} list-disc pl-5 mt-2`}>{flags.map((x) => <li key={x}>Flag: {x}</li>)}</ul>}
      <p className={`${muted} mt-2 text-sm`}>One 2D photo, face mesh and rough tooth boxes: expect 5 to 15% error. Screening only, verify clinically.</p>
    </section>
  );
}

export function DsdFlow({ agree, frameStats, src, input, flags, caseKey, muted, card, guided, mouth, analysisResolution }: { mouth?: { x: number; y: number }[] | null; analysisResolution?: import("@/lib/analysisResolution").AnalysisResolution | null; agree?: { c: Consensus | null; running: boolean } | null; frameStats?: FrameStats | null; src: HTMLCanvasElement; input: ScreenInput; flags: string[]; caseKey: string; muted: string; card: string; guided?: boolean }) {
  const [step, setStep] = useState<"trace" | "design" | "report">("design");
  const tabs = [["design", "Design"], ["trace", "Tracing"], ["report", "Report"]] as const;
  const [calTxt, setCalTxt] = useState("");
  const [capOv, setCapOv] = useState<CaptureTypeId | "">("");
  const ratioSet: RatioSetId = "red75"; // one default; the width-ratio selector was removed
  const cm = parseFloat(calTxt.replace(",", "."));
  const calMm = cm > 3 && cm < 15 ? cm : undefined;
  // ONE DESIGN, ONE RESOLVE, ONE RESULT. His ruling: one result feeds the verdict, the panel and the table. This is that one
  // build, and it is declared here rather than further down the component so that everything below it - the Tracing tab's
  // contours included - can read it instead of building a second one.
  const shared = useMemo(() => {
    try {
      const design = autoDesign(input, src, calMm);
      if (!design) return { design: null, rv: null };
      return { design, rv: resolveFromDesign({ design }) };
    } catch { return { design: null, rv: null }; }
  }, [input.teeth, input.face, input.region.x0, input.region.y0, src, calMm]); // eslint-disable-line react-hooks/exhaustive-deps
  // The Tracing tab's contours come off the same design the panel draws from: the tab used to call autoDesign again, so the
  // outlines a dentist edits by hand could be a second build's. The dependency set is unchanged (it is the memo's own), so
  // nothing recomputes at a different time than before; what changes is which object is read.
  const traceContours = useMemo(() => { try { return shared.design ? tracedContours(shared.design).map((t) => t.pts) : null; } catch { return null; } }, [shared]);
  // The FDI of each traced contour, in the same order as traceContours: the editor carries it with each line so the design
  // attaches a line to its own tooth. Without it a line attaches to nothing and the page says so, which is why it is passed.
  const traceFdis = useMemo(() => { try { return shared.design ? tracedContours(shared.design).map((t) => t.fdi) : null; } catch { return null; } }, [shared]);
  // How much each traced outline's mask was eroded by, in the same order: carried to the editor so the provenance record can say
  // an outline was eroded and by how much, without anyone re-deriving it from the shape.
  const traceErosion = useMemo(() => { try { return shared.design ? tracedContours(shared.design).map((t) => t.erosionPx) : null; } catch { return null; } }, [shared]);
  // What each traced outline's mask came in, in the same order, so the record can say an outline came from a mask in pieces.
  const traceFragments = useMemo(() => { try { return shared.design ? tracedContours(shared.design).map((t) => t.maskFragments) : null; } catch { return null; } }, [shared]);
  // Every tooth whose mask was there and whose outline was not traced, with the reason: a box with no outline is never silent.
  const refusedMasks = useMemo(() => {
    try {
      return (shared.design?.teeth ?? []).filter((t) => t.boxed && !t.real && t.outlineRefusedWhy).map((t) => ({ fdi: t.fdi as number | null, why: t.outlineRefusedWhy! }));
    } catch { return []; }
  }, [shared]);
  // One refusal list for the whole flow, computed from the same design call the Trace table uses, so the design step and the
  // SVG it exports withhold exactly what the table withholds. Refusal state should live in one place, not per surface.
  // ONE DESIGN, ONE RESOLVE, ONE RESULT. His ruling: one result feeds the verdict, the panel and the table. This is that one
  // build for the panel and for the withheld list it is handed: autoDesign(input, src, calMm) with the defaults the panel was
  // already passing (ratioSet "red75", the module's own fit), resolved once. The table keeps its own two designs for now,
  // because it deliberately resolves one with the refusal included and one without; collapsing those is a behaviour change
  // and is named as remaining duplication rather than made here.
  const withheldFdi = useMemo(() => (shared.rv ? Array.from(new Set([...shared.rv.unverified, ...shared.rv.notDetected])).sort((a, b) => a - b) : []), [shared]);
  const box = `rounded-2xl p-5 space-y-3 ${card}`;
  return (
    <div className="space-y-3" data-testid="dsd-flow">
      <div role="tablist" className="lu-seg sticky top-[68px] z-10 flex gap-1 p-1 rounded-full">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={step === k} data-testid={`dsd-tab-${k}`} onClick={() => setStep(k)}
            className={`min-h-[44px] px-4 rounded-full border text-base flex-1 ${step === k ? "lu-btn text-white border-transparent" : "border-transparent"}`}>{l}</button>
        ))}
      </div>
      <div hidden={step !== "trace"} className="space-y-3">{input.captureRefusal ? null : <>{guided && <p className={`text-sm ${muted}`} data-testid="trace-optional">A guided capture does not need any tracing: the design and the measurements are automatic. Open this only to change an outline by hand. Every change is logged and can be undone.</p>}<RefLinesEditor calMm={calMm} src={src} input={input} caseKey={caseKey} muted={muted} card={card} analysisResolution={analysisResolution} shared={shared} />{traceContours && traceContours.length > 1 && <ContourEditor src={src} contours={traceContours} contourFdis={traceFdis ?? undefined} contourErosion={traceErosion ?? undefined} contourFragments={traceFragments ?? undefined} refusedMasks={refusedMasks} caseKey={caseKey} muted={muted} card={card} mouth={mouth || null} refusedCx={input.refusedCx} />}</>}</div>
      <div hidden={step !== "design"}><ProposedDesign ratioSet={ratioSet} calMm={calMm} src={src} input={input} flags={flags} muted={muted} card={box} withheld={withheldFdi} shared={shared} /></div>
      <div hidden={step !== "report"}><details className={`${card} rounded-2xl p-3`}><summary className="cursor-pointer min-h-[44px] flex items-center font-semibold">Calibrate mm (optional)</summary>
      <label className={`flex flex-wrap items-center gap-2 text-base ${muted}`}>Central incisor width in mm (caliper)
        <input inputMode="decimal" value={calTxt} onChange={(e) => setCalTxt(e.target.value)} className="w-20 rounded-lg px-2 py-1 bg-slate-900 border border-slate-600" data-testid="cal-mm" />
        <span data-testid="cal-state">{calMm ? `All mm values now use ${calMm} mm (calibrated by your caliper). Exact for the central plane only: rotated centrals read narrow, and side teeth read low because the arch curves away; the tooth boxes add about 15%.` : "Empty: mm values are estimated and uncalibrated, prefer the ratios."}</span>
      </label>
      </details>
      <label className="block text-sm" data-testid="capture-type-select">Photo type <select className="ml-2 rounded bg-transparent border border-white/30 p-1 min-h-[44px]" value={capOv} onChange={(e) => setCapOv(e.target.value as CaptureTypeId | "")}><option value="">Auto (suggested)</option>{(Object.keys(CAPTURE_TYPE_LABEL) as CaptureTypeId[]).map((k) => <option key={k} value={k}>{CAPTURE_TYPE_LABEL[k]}</option>)}</select></label>
      <Report capOverride={capOv || undefined} calMm={calMm} agree={agree} src={src} fs={frameStats} input={input} flags={flags} muted={muted} card={box} caseKey={caseKey} shared={shared} /></div>
    </div>
  );
}

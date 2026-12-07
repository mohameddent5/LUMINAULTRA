import type { Finding } from "./screening";
import { refusalText } from "./withholdText";
import type { ResolvedValues } from "./resolvedValues";
import type { AutoDesign } from "./autoDesign";

export interface DentistReportInput {
  before: HTMLCanvasElement; design: HTMLCanvasElement;
  rows: Finding[]; goals: Record<string, string>; sources: Record<string, [string, string]>;
  design3: AutoDesign | null; flags: string[];
  clinic: string; patient: string; caseId: string; date: string;
  captureLine: string; scaleLine: string; consentRecorded: boolean; /** true only with caliper calibration: the mm column is then a measurement, otherwise it is the assumed 8.5 mm central */ calibrated: boolean;
  /** every reported value, resolved once: the width column, its reference and the named message all come from this object */
  resolved: ResolvedValues;
  /** default view: image first, a handful of key numbers, nothing failed or unreliable; false = every row and note */ compact?: boolean;
}

const W = 1240, M = 56;
const INK = "#0f172a", SUB = "#475569", RULE = "#cbd5e1";
const DOT: Record<string, string> = { ok: "#16a34a", note: "#d97706", check: "#dc2626" };


/** The width column reads the resolved object and nothing else: its title, its cells and its reference all come from there. */
const widthTitle = (r: ResolvedValues, calibrated: boolean) =>
  calibrated ? "Width" : r.reference.state === "smile_width_fallback" ? "Width vs smile width" : "Width vs central";

const widthCell = (r: ResolvedValues, t: { fdi: number; wMm: number }, calibrated: boolean) => {
  const rt = r.teeth.find((x) => x.fdi === t.fdi);
  if (!rt) return refusalText("not_read", "en");
  if ("withheld" in rt.identity) return refusalText(rt.identity.withheld === "not_detected" ? "not_found" : "not_verified", "en");
  if (calibrated) return `${t.wMm.toFixed(1)} mm`;
  const v = rt.widthPctMeasured;
  if ("value" in v) return `${Math.round(v.value)} %`;
  return r.widthColumnWithheld ? refusalText("no_reference", "en") : refusalText(v.withheld === "not_detected" ? "not_found" : "not_verified", "en");
};

/** Why the column says what it says: the reference, how many teeth are in its denominator, and millimetres only when calibrated. */
const widthNote = (r: ResolvedValues, calibrated: boolean) => {
  if (r.widthColumnWithheld) return `No widths: ${r.reference.reason.replace(/^no widths:\s*/i, "")}`;
  const d = r.widthDenominatorMm;
  if (!("value" in d)) return `No widths: ${d.reason}`;
  const from = d.value.from === "central_average" ? "the mean of the two traced centrals" : "the traced smile width";
  return `${r.reference.label}. Denominator: ${from}, ${d.value.n} teeth${calibrated ? `, ${d.value.mm.toFixed(1)} mm` : ""}.`;
};

function wrap(x: CanvasRenderingContext2D, text: string, px: number, y: number, maxW: number, lh: number): number {
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? line + " " + w : w;
    if (x.measureText(t).width > maxW && line) { x.fillText(line, px, y); y += lh; line = w; } else line = t;
  }
  if (line) { x.fillText(line, px, y); y += lh; }
  return y;
}
function fit(x: CanvasRenderingContext2D, im: HTMLCanvasElement, px: number, py: number, w: number, h: number) {
  // whole image, never cropped
  const k = Math.min(w / im.width, h / im.height), dw = im.width * k, dh = im.height * k;
  x.fillStyle = "#0b1220"; x.fillRect(px, py, w, h);
  x.drawImage(im, px + (w - dw) / 2, py + (h - dh) / 2, dw, dh);
}

/** Dentist-facing one-page report: measured data first, per-metric status and confidence, what could not be measured, full-smile images. English only. */
export function renderDentistReport(i: DentistReportInput): HTMLCanvasElement {
  if (i.compact !== false) return renderCompact(i);
  const c = document.createElement("canvas");
  c.width = W; c.height = 4200;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
  x.fillStyle = "#0b1220"; x.fillRect(0, 0, W, 120);
  x.fillStyle = "#fff"; x.font = "bold 40px sans-serif"; x.fillText("Smile analysis for the dentist", M, 62);
  x.font = "24px sans-serif"; x.fillStyle = "#67e8f9";
  x.fillText([i.clinic, i.date, i.patient ? "Patient: " + i.patient : "", i.caseId ? "Case " + i.caseId : ""].filter(Boolean).join("   |   "), M, 98);

  let y = 150;
  const iw = (W - 2 * M - 24) / 2, ih = Math.max(220, Math.min(520, Math.round(iw * Math.min(i.before.height / i.before.width, 0.75))));
  fit(x, i.before, M, y, iw, ih); fit(x, i.design, M + iw + 24, y, iw, ih);
  x.font = "bold 22px sans-serif"; x.fillStyle = "#fff";
  x.fillRect(M + 10, y + ih - 44, 100, 34); x.fillRect(M + iw + 34, y + ih - 44, 190, 34);
  x.fillStyle = INK; x.fillText("Photo", M + 24, y + ih - 19); x.fillText("Outline", M + iw + 44, y + ih - 19);
  y += ih + 40;

  const head = (t: string) => { x.fillStyle = INK; x.font = "bold 30px sans-serif"; x.fillText(t, M, y); y += 10; x.fillStyle = RULE; x.fillRect(M, y, W - 2 * M, 2); y += 30; };
  const usable = i.rows.filter((r) => !r.unreliable && r.value !== "n/a" && !/^(agree|frames|phone-tilt|teeth-found)$/.test(r.id));
  head(`Measured on this photo (${usable.length})`);
  x.font = "bold 20px sans-serif"; x.fillStyle = SUB;
  x.fillText("Measure", M + 30, y); x.fillText("Value", M + 500, y); x.fillText("Goal", M + 700, y); x.fillText("Basis", M + 930, y); y += 12;
  for (const r of usable) {
    y += 16;
    x.font = "22px sans-serif";
    const y0 = y + 14;
    x.fillStyle = DOT[r.level]; x.beginPath(); x.arc(M + 10, y0 - 7, 8, 0, 6.3); x.fill();
    x.fillStyle = INK;
    const lab = r.label.length > 60 ? r.label.slice(0, 58) + "..." : r.label;
    const ya = wrap(x, lab, M + 30, y0, 450, 26);
    x.font = "bold 22px sans-serif";
    const yb = wrap(x, r.value, M + 500, y0, 190, 26);
    x.font = "19px sans-serif"; x.fillStyle = SUB;
    const yc = wrap(x, i.goals[r.id] || "", M + 700, y0, 210, 24);
    const basis = r.range ? r.range : /mm/.test(r.value) ? "mm: " + i.scaleLine : "angle or ratio, no scale needed";
    const yd = wrap(x, basis, M + 930, y0, W - M - 930 - 4, 24);
    y = Math.max(ya, yb, yc, yd) - 8;
    x.fillStyle = "#e2e8f0"; x.fillRect(M, y, W - 2 * M, 1);
  }
  if (!usable.length) { x.font = "22px sans-serif"; x.fillStyle = SUB; x.fillText("No measurement was reliable on this photo.", M, y + 20); y += 40; }
  y += 14;
  x.font = "19px sans-serif"; x.fillStyle = SUB;
  x.fillText("Dot: green inside the goal, amber borderline, red outside. Goals are teaching norms, not diagnoses.", M, y + 14); y += 54;

  const d = i.design3;
  if (d && d.traced.length) {
    head("Teeth as traced (upper, photo-based)");
    x.font = "bold 20px sans-serif"; x.fillStyle = SUB;
    x.fillText("Tooth", M, y); x.fillText("Width (est.)", M + 330, y); x.fillText(widthTitle(i.resolved, i.calibrated), M + 560, y); x.fillText("W/H", M + 840, y); x.fillText("Axis tilt", M + 1020, y); y += 12;
    // The column header carries why the column says what it says, so a reader of the column sees it without hunting the page.
    x.font = "18px sans-serif"; y = wrap(x, widthNote(i.resolved, i.calibrated), M, y + 22, W - 2 * M, 22);
    // A refused tooth is not drawn as a finding here either: its width, W/H and tilt cells are blank, not caveated.
    // The refusal comes from the one resolved object this report already reads, never recomputed here.
    const refusedSet = new Set<number>([...(i.resolved?.unverified ?? []), ...(i.resolved?.notDetected ?? [])]);
    for (const t of d.traced) {
      y += 30;
      x.font = "22px sans-serif"; x.fillStyle = INK;
      x.fillText(`${t.fdi} ${t.name.toLowerCase()}`, M, y);
      // Blank, not caveated: the tooth is named in the line below the table, and the three numeric cells stay empty.
      if (refusedSet.has(t.fdi)) continue;
      x.fillText(i.calibrated ? `${t.wMm.toFixed(1)} mm` : `${t.wMm.toFixed(1)} mm (assumed)`, M + 330, y);
      x.fillText(widthCell(i.resolved, t, i.calibrated), M + 560, y);
      x.fillText(t.wh ? t.wh.toFixed(2) : "not measured", M + 840, y);
      x.fillText(t.axisDeg !== null && t.axisDeg !== undefined ? `${t.axisDeg.toFixed(1)}°` : "unclear", M + 1020, y);
    }
    if (refusedSet.size) {
      y += 32; x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      const names = Array.from(refusedSet).sort((a, b) => a - b).join(", ");
      y = wrap(x, `Not verified, no measurement printed: ${names}. The ${refusedSet.size === 1 ? "outline was" : "outlines were"} not confirmed, so the width, W/H and axis tilt are withheld rather than estimated.`, M, y, W - 2 * M, 26);
    }
    y += 36; x.font = "19px sans-serif"; x.fillStyle = SUB;
    y = wrap(x, `${widthNote(i.resolved, i.calibrated)} The design on the page may use idealized widths; this table lists the widths traced from the photo. Widths come from the traced tooth edges and the photo scale (${i.scaleLine}). ${i.calibrated ? "The mm column is a measurement against the caliper width you entered." : "The mm column is NOT a measurement: it comes from assuming a central incisor is 8.5 mm wide, so it moves with that assumption (a 10% error in the real central width is a 10% error in every mm here). Width vs central needs no scale and does not depend on that assumption."} W/H is shown only where the gum margin was found; reference band 0.5 to 1.15 is our own plausibility range, 0.75 to 0.80 is a teaching norm for frontal photos (perceived width over height, about 0.79 in one photo study); caliper studies on casts report higher ratios (about 0.87 to 0.92), so treat it as a guide, not a fault line. Axis tilt: the long axis of each traced outline against the facial-midline direction, after roll correction; three independent readings of the same outline (its shape moments, the line from its centre to its biting edge, and a fit of its two side borders) must agree within 12 degrees, otherwise the cell reads unclear rather than a number; a tooth under 10 px across is not read at all. + means the biting edge leans toward the image right.`, M, y, W - 2 * M, 26);
    y += 24;
  }

  if (d) {
    head("What each part of the outline is based on");
    x.font = "22px sans-serif"; x.fillStyle = INK;
    const b = d.basis;
    const nOut = d.traced.length + d.extra.length;
    const lines = [
      `Tooth outlines: each thin outline is the outline of one tooth detected in the photo (smoothed, small contact gaps closed, drawn 3% larger). ${nOut} upper ${nOut === 1 ? "tooth was" : "teeth were"} outlined (${d.extra.length ? `${d.traced.length} of the front six plus ${d.extra.length} further ${d.extra.length === 1 ? "tooth" : "teeth"}` : "the front six"}). A further tooth the finder returns next to the row (a premolar at the edge of the picture) is drawn and counted when its size and position fit the row; a contour that does not (a fold of lip, a cheek, a shadow) is not drawn and not counted. A tooth that was not detected has no outline; none is drawn from a template.`,
      `Midline: ${b.midline}`,
      `Incisal curve: ${d.incBasis}`,
      `Horizontal line: ${b.plane}`,
      `Widths in the table: traced from the detected tooth edges and the photo scale; the outline is an estimate, not a measurement of the tooth.`,
      d.gumShown ? "Gum line: gum margin found on at least 4 teeth." : "Gum line: not found on enough teeth, so no gum line is drawn and no crown-length change is suggested.",
    ];
    for (const t of lines) y = wrap(x, "• " + t, M, y, W - 2 * M, 30);
    y += 20;
  }

  const bad = i.rows.filter((r) => r.unreliable || r.value === "n/a");
  head("Could not be measured or not reliable");
  x.font = "22px sans-serif"; x.fillStyle = INK;
  const items: string[] = [];
  for (const r of bad) items.push(`${r.label}${r.unreliable ? " (not reliable)" : " (not measured)"}`);
  if (d && d.lenSkipped) items.push(`crown length on ${d.lenSkipped} tooth${d.lenSkipped > 1 ? "s" : ""} (gum margin not found)`);
  if (d && !d.gumShown) items.push("gum line (not visible on enough teeth)");
  for (const f of i.flags) items.push(f);
  y = wrap(x, items.length ? "Not shown because the evidence is too weak: " + items.join("; ") + ". Every other number above stands on its own." : "Nothing flagged. Everything the tool attempts was measured.", M, y, W - 2 * M, 30);
  y += 20;

  head("Capture and consistency");
  x.font = "22px sans-serif"; x.fillStyle = INK;
  y = wrap(x, i.captureLine, M, y, W - 2 * M, 30);
  for (const r of i.rows.filter((r) => /^(agree|frames|phone-tilt)$/.test(r.id))) y = wrap(x, `${r.label}: ${r.value}`, M, y, W - 2 * M, 30);
  y += 30;

  x.fillStyle = SUB; x.font = "19px sans-serif";
  y = wrap(x, `Software preview, for dentist review. One 2D photo: expect 5 to 15% error; the design is an idealized proposal, not a diagnosis. ${i.consentRecorded ? "Patient consent recorded in the case." : ""}`, M, y, W - 2 * M, 26);
  y += 30;

  const out = document.createElement("canvas");
  out.width = W; out.height = Math.max(1000, Math.ceil(y));
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}

const KEY: Array<[string, string]> = [
  ["midline", "Dental midline"], ["midline-angle", "Midline tilt"], ["incisal-plane", "Incisal plane cant"],
  ["smile-arc", "Smile arc"], ["gum-show", "Gum show"], ["incisal-asym", "Central edge height"],
];
const shortVal = (v: string) => v.replace(/\s*\(.*$/, "").replace(/ of central width/, " of a central").slice(0, 60);

/** Default view: the design image large, up to six key numbers, a small tooth table. Failed or unreliable checks are not listed here. */
function renderCompact(i: DentistReportInput): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W; c.height = 3000;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
  x.fillStyle = "#0b1220"; x.fillRect(0, 0, W, 100);
  x.fillStyle = "#fff"; x.font = "bold 38px sans-serif"; x.fillText("Smile design", M, 54);
  x.font = "22px sans-serif"; x.fillStyle = "#67e8f9";
  x.fillText([i.date, i.caseId ? "Case " + i.caseId : ""].filter(Boolean).join("   |   "), M, 86);
  let y = 124;
  const iw = W - 2 * M, ih = Math.round(Math.min(760, iw * Math.min(i.design.height / i.design.width, 0.7)));
  fit(x, i.design, M, y, iw, ih); y += ih + 36;

  const cards: Array<[string, string, string]> = [];
  for (const [id, lab] of KEY) {
    const r = i.rows.find((q) => q.id === id);
    if (r && !r.unreliable && r.value !== "n/a") cards.push([lab, shortVal(r.value), DOT[r.level]]);
  }
  const shown = cards.slice(0, 6), cw = (W - 2 * M - 24 * 2) / 3;
  shown.forEach(([lab, val, col], k) => {
    const cx = M + (k % 3) * (cw + 24), cy = y + Math.floor(k / 3) * 128;
    x.fillStyle = "#f1f5f9"; x.fillRect(cx, cy, cw, 112);
    x.fillStyle = col; x.fillRect(cx, cy, 8, 112);
    x.fillStyle = SUB; x.font = "20px sans-serif"; x.fillText(lab, cx + 22, cy + 32);
    x.fillStyle = INK; x.font = "bold 24px sans-serif"; wrap(x, val, cx + 22, cy + 68, cw - 36, 28);
  });
  y += Math.ceil(shown.length / 3) * 128 + 20;

  const d = i.design3;
  if (d && d.traced.length) {
    x.fillStyle = SUB; x.font = "bold 20px sans-serif";
    x.fillText("Tooth", M, y); x.fillText(widthTitle(i.resolved, i.calibrated), M + 300, y); x.fillText("W/H", M + 640, y); x.fillText("Axis tilt", M + 820, y); y += 10;
    x.font = "18px sans-serif"; y = wrap(x, widthNote(i.resolved, i.calibrated), M, y + 20, W - 2 * M, 22);
    // The one-page card prints no number for a refused tooth either: the three cells stay empty and the line under the
    // table names the teeth. The refusal is read from the resolved object this report already carries.
    const refusedCard = new Set<number>([...(i.resolved?.unverified ?? []), ...(i.resolved?.notDetected ?? [])]);
    for (const t of d.traced) {
      y += 32; x.font = "22px sans-serif"; x.fillStyle = INK;
      x.fillText(`${t.fdi} ${t.name.toLowerCase()}`, M, y);
      if (refusedCard.has(t.fdi)) continue;
      x.fillText(widthCell(i.resolved, t, i.calibrated), M + 300, y);
      // A bare "-" reads as "no value"; every blank now says why, so the card never withholds a number silently.
      x.fillText(t.wh ? t.wh.toFixed(2) : "no gum margin", M + 640, y);
      x.fillText(t.axisDeg !== null && t.axisDeg !== undefined ? `${t.axisDeg.toFixed(1)}°` : t.axisSpreadDeg !== undefined ? `readings ${Math.round(t.axisSpreadDeg)}° apart` : "outline too soft", M + 820, y);
    }
    y += 30;
    if (refusedCard.size) {
      x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      const names = Array.from(refusedCard).sort((a, b) => a - b).join(", ");
      y = wrap(x, `Not verified, no measurement printed: ${names}. The outline was not confirmed, so no width, W/H or axis tilt is given for ${refusedCard.size === 1 ? "that tooth" : "those teeth"}.`, M, y, W - 2 * M, 26);
      y += 16;
    }
    // An outline is drawn dashed when we do not trust it. The card used to leave the reader to guess why, so it says it:
    // one central reading much wider than the other means one of the two masks is probably merged with a neighbour or
    // clipped at its distal edge, and the wider of the two is the one drawn dashed.
    // Homologous teeth should not differ by more than the capture explains. A 2D photo carries 5 to 15%, so a pair that
    // differs by more than 20% is beyond the capture: say so instead of printing two confident widths side by side.
    {
      const pairs: [number, number][] = [[11, 21], [12, 22], [13, 23]];
      const wide: string[] = [];
      // Only verified pairs are compared. A percentage built from a width the table just refused would hand the reader the
      // number the refusal withheld, so a refused side is named and no difference is computed for that pair.
      const refusedPairs: string[] = [];
      for (const [a, b] of pairs) {
        const ta = d.traced.find((t) => t.fdi === a), tb = d.traced.find((t) => t.fdi === b);
        if (!ta || !tb) continue;
        if (refusedCard.has(a) || refusedCard.has(b)) { refusedPairs.push(`${a}/${b}`); continue; }
        const mx = Math.max(ta.wMm, tb.wMm), mn = Math.min(ta.wMm, tb.wMm);
        if (mn > 0 && mx / mn > 1.2) wide.push(`${a} and ${b} differ by ${Math.round((mx / mn - 1) * 100)}% in width`);
      }
      if (wide.length) {
        x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
        y = wrap(x, `Left and right do not match: ${wide.join("; ")}. A 2D photo explains 5 to 15%, so this is beyond what the capture explains: check both outlines in Trace before using either width.`, M, y + 6, W - 2 * M, 26);
      }
      if (refusedPairs.length) {
        x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
        y = wrap(x, `No left-right comparison for ${refusedPairs.join(", ")}: the outline of at least one side was not verified, so no width difference is computed there.`, M, y + 6, W - 2 * M, 26);
      }
    }
    const c11 = d.traced.find((t) => t.fdi === 11), c21 = d.traced.find((t) => t.fdi === 21);
    if (c11 && c21) {
      const wide = Math.max(c11.wMm, c21.wMm), narrow = Math.min(c11.wMm, c21.wMm);
      if (narrow > 0 && wide / narrow > 1.15) {
        const who = c11.wMm > c21.wMm ? "11" : "21";
        x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
        y = wrap(x, `Dashed outline: ${who} is drawn dashed because it reads ${Math.round((wide / narrow - 1) * 100)}% wider than the other central. One of the two is probably merged with its neighbour or clipped at its distal edge, so check it in Trace before using either width.`, M, y + 6, W - 2 * M, 26);
      }
    }
  }
  if (/Focus reading is low/.test(i.captureLine)) { x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif"; y = wrap(x, "Soft photo: focus reading was low. The outlines may sit loosely, and the widths, W/H and axis tilt above are low confidence: treat them as a rough read, not a measurement. A sharper capture would help.", M, y + 6, W - 2 * M, 26); }
  x.fillStyle = SUB; x.font = "19px sans-serif";
  y = wrap(x, `Software preview for dentist review, not a diagnosis. One 2D photo, expect 5 to 15% error.${i.calibrated ? "" : " Sizes are shown relative to the central incisor, no mm."} Tap "Full details" for every measure and note.`, M, y + 20, W - 2 * M, 26) + 20;
  const out = document.createElement("canvas");
  out.width = W; out.height = Math.ceil(y);
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}

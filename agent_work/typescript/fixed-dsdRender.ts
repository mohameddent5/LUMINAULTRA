/**
 * dsdRender.ts — the "hands". Draws a DsdProposal onto a canvas in the style of the
 * reference drawing: cyan proposed edge, dashed current edge, orange NOT PROPOSED tags,
 * and a footer that states the target, its source, and every assumption.
 *
 * Every number in the footer is computed from the proposal. Nothing is hard-coded,
 * so the text can never disagree with the lines.
 */
import type { DsdProposal, Observation, ToothId, ToothProposal } from "./dsdRules";
import { RULES } from "./dsdRules";

export interface RenderOptions {
  footerHeightPx?: number;
  fontPx?: number;
}

const CYAN = "#00e5ff";
const ORANGE = "#ff9f1a";
const GREY = "rgba(255,255,255,0.65)";

const ORDER: ToothId[] = ["t13", "t12", "t11", "t21", "t22", "t23"];

function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, font: number) {
  ctx.font = `bold ${font}px sans-serif`;
  const lines = text.split("\n");
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 12;
  const h = lines.length * (font + 3) + 8;
  ctx.fillStyle = "rgba(20,20,20,0.75)";
  ctx.fillRect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, x, y - h / 2 + 4 + (i + 0.5) * (font + 3)));
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function footerLines(p: DsdProposal, obs: Observation): { text: string; color: string }[] {
  const L: { text: string; color: string }[] = [];
  // Only a central with a finite edge and a finite proportion can be printed; a NaN is not a number.
  const centrals = p.teeth.filter(
    t => (t.tooth === "t11" || t.tooth === "t21") && t.status === "PROPOSED" &&
      Number.isFinite(t.targetIncisalY ?? NaN) && Number.isFinite(t.resultingWL ?? NaN)
  );
  L.push({ text: "PROPOSAL - NOT A TREATMENT PLAN", color: "#ffffff" });
  L.push({
    text: `Target proportion ${RULES.centralWL.target.toFixed(2)} width/length: DECLARED, not measured. ${RULES.centralWL.source}`,
    color: GREY,
  });
  // Each assumption carries its own framing ("Scale: ...", "Eye line: ..."). Prefixing every one with
  // "Scale:" labelled the reference-line assumption as a scale assumption.
  for (const a of p.assumptions) L.push({ text: a, color: GREY });

  if (centrals.length) {
    const apparent = centrals
      .map(c => {
        const t = obs.teeth[c.tooth]!;
        return `${c.tooth} reads ${(t.widthPx / t.lengthPx).toFixed(2)}`;
      })
      .join(",  ");
    const drawn = centrals.map(c => `${c.tooth} ${(c.resultingWL as number).toFixed(2)}`).join(",  ");
    L.push({ text: `Apparent width/length on this photograph:  ${apparent}.  As drawn (target ${RULES.centralWL.target.toFixed(2)}, one common plane):  ${drawn}.`, color: GREY });
    const deltas = centrals
      .filter(c => c.deltaLengthMm && Number.isFinite(c.deltaLengthMm.value))
      .map(c => `${c.tooth} ${c.deltaLengthMm!.value >= 0 ? "+" : ""}${c.deltaLengthMm!.value.toFixed(1)} mm`)
      .join(",  ");
    L.push({ text: `Length change (scale ASSUMED): ${deltas}.`, color: CYAN });
    const levelled = centrals.every(c => c.rulesApplied.includes("edgeDifferenceBelowNoise"));
    if (levelled)
      L.push({ text: "Central edge difference is within landmark noise, so both are drawn to one plane. That difference cannot be trusted to be real.", color: CYAN });
  }
  for (const f of p.findings)
    L.push({ text: `Observation (${f.tier}, not drawn): ${f.text}`, color: "#b8e986" });

  L.push({ text: "This is a proposal and not a trace of the current edge. The faint dashed line is the current edge.", color: GREY });
  const np = p.teeth.filter(t => t.status !== "PROPOSED");
  if (np.length)
    L.push({
      text: `${np.map(t => t.tooth).join(", ")} not proposed: ${[...new Set(np.map(t => t.reason))].join("; ")}.`,
      color: "#ffb86b",
    });
  L.push({ text: p.signedOffBy ? `Signed off by ${p.signedOffBy}.` : "UNSIGNED. Requires clinician sign-off.", color: "#ff6b6b" });
  return L;
}

export function renderProposal(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  imgW: number,
  imgH: number,
  proposal: DsdProposal,
  obs: Observation,
  opts: RenderOptions = {}
): { width: number; height: number } {
  const font = opts.fontPx ?? Math.max(12, Math.round(imgW / 70));
  const byTooth = new Map<ToothId, ToothProposal>(proposal.teeth.map(t => [t.tooth, t]));

  // measure footer first so the canvas can be sized by the caller if needed
  const maxW = imgW - 40;
  ctx.font = `bold ${font}px sans-serif`;
  const wrapped = footerLines(proposal, obs).flatMap(l =>
    wrap(ctx, l.text, maxW).map(t => ({ text: t, color: l.color }))
  );
  const footerH = opts.footerHeightPx ?? wrapped.length * (font + 6) + 28;
  const totalH = imgH + footerH;

  ctx.canvas.width = imgW;
  ctx.canvas.height = totalH;
  ctx.drawImage(image, 0, 0, imgW, imgH);

  for (const id of ORDER) {
    const t = obs.teeth[id];
    const p = byTooth.get(id);
    if (!t || !p) continue;
    const half = (p.targetWidthPx ?? t.widthPx) / 2;
    const x0 = t.centerX - half, x1 = t.centerX + half;

    if (p.status === "PROPOSED" && p.targetIncisalY !== undefined) {
      // faint dashed current edge
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x0, t.incisalY); ctx.lineTo(x1, t.incisalY); ctx.stroke();
      ctx.setLineDash([]);
      // proposed edge
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x0, p.targetIncisalY); ctx.lineTo(x1, p.targetIncisalY); ctx.stroke();
    } else {
      tag(ctx, p.status === "NOT_PROPOSED" ? "not\nproposed" : "insufficient\nevidence",
          t.centerX, (t.incisalY + t.zenithY) / 2, ORANGE, font);
    }
  }

  const anyProposed = proposal.teeth.some(t => t.status === "PROPOSED");
  if (anyProposed) {
    const c = byTooth.get("t11")?.targetIncisalY ?? byTooth.get("t21")?.targetIncisalY;
    const cx = obs.teeth.t11?.centerX ?? obs.teeth.t21?.centerX;
    if (c !== undefined && cx !== undefined) tag(ctx, "proposed edge", cx, c - font * 1.6, CYAN, font);
  }

  // footer
  ctx.fillStyle = "#101114";
  ctx.fillRect(0, imgH, imgW, footerH);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let y = imgH + 14;
  wrapped.forEach((l, i) => {
    ctx.font = `bold ${i === 0 ? font + 4 : font}px sans-serif`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, 20, y);
    y += font + 6;
  });
  return { width: imgW, height: totalH };
}

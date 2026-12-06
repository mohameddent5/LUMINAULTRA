/**
 * Label-set integrity: the defects a hand annotation set can carry, found by reading it.
 *
 * Ground truth in this project is what a human marked, transcribed into lumina-annotation-v1 (docs/label-format.md).
 * A set like that can be wrong in ways that never look wrong in an evaluation: a tooth whose span and width disagree, a
 * contour point outside the frame, a class the reader does not know, two teeth sharing the same span, and - the one that
 * actually cost us a baseline - two annotation sets for the same photograph, one of them shifted, so the border labels
 * sit 20 to 40 px off and every number computed against them is quietly wrong (open-items.md, the ex9/ex3 pair).
 *
 * This module only reports. It never edits a label, because the protocol says ground truth is never silently edited: a
 * correction is a new version with a logged reason (docs/annotation-protocol.md, rule 2). What it does is make the
 * defects countable and nameable, so the protocol's "single annotator, versioned, no silent edit" claims can be checked
 * against the files instead of trusted.
 */
export type Defect = { where: string; kind: string; detail: string };

export type LabelTooth = {
  index?: number | null;
  span_px?: [number, number] | null;
  width_px?: number | null;
  height_px?: number | null;
  contour_px?: number[][] | null;
  class?: number | null;
  h_over_w?: number | null;
};

export type LabelSet = {
  format?: string;
  source?: string;
  annotator?: string;
  teeth?: LabelTooth[] | null;
};

export const FORMAT = "lumina-annotation-v1";
/** a span and its recorded width are the same measurement twice, so they must agree to within the transcription grid */
const WIDTH_TOL_PX = 1.5;
/** height over width is recorded to three decimals in the format; two is generous */
const H_OVER_W_TOL = 0.02;
/** two sets of the same photograph are "shifted" when the displacement is bigger than a hand mark is placed */
const SHIFT_MIN_PX = 2;
/** and consistent: a real offset moves every matched tooth the same way, a redraw does not */
const SHIFT_SPREAD_FRAC = 0.35;

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function checkLabelSet(name: string, raw: unknown, frame: { w: number; h: number } | null): Defect[] {
  const out: Defect[] = [];
  const add = (kind: string, detail: string) => out.push({ where: name, kind, detail });
  if (!raw || typeof raw !== "object") {
    add("not-an-object", "the file is not a JSON object");
    return out;
  }
  const set = raw as LabelSet;
  if (set.format !== FORMAT) add("unknown-format", `format is ${JSON.stringify(set.format)}, expected "${FORMAT}"`);
  if (typeof set.source !== "string" || !set.source.trim()) add("no-source", "no source photograph is named");
  if (set.annotator !== undefined && typeof set.annotator !== "string") add("bad-annotator", "annotator is not a string");
  if (!Array.isArray(set.teeth)) {
    add("no-teeth-array", "teeth is not an array");
    return out;
  }
  const seenIndex = new Set<number>();
  const spans: { i: number; x0: number; x1: number }[] = [];
  set.teeth.forEach((t, i) => {
    const at = `tooth[${i}]`;
    if (!t || typeof t !== "object") {
      add("bad-tooth", `${at} is not an object`);
      return;
    }
    if (t.index !== null && t.index !== undefined) {
      if (!num(t.index) || !Number.isInteger(t.index) || t.index < 1 || t.index > 6) {
        add("unknown-class-index", `${at} index ${JSON.stringify(t.index)} is not a tooth position 1 to 6`);
      } else if (seenIndex.has(t.index)) {
        add("duplicate-index", `${at} repeats index ${t.index}`);
      } else seenIndex.add(t.index);
    }
    const span = t.span_px;
    if (!Array.isArray(span) || span.length !== 2 || !num(span[0]) || !num(span[1])) {
      add("bad-span", `${at} span_px is not two numbers`);
    } else {
      const [x0, x1] = span;
      if (!(x1 > x0)) add("bad-span", `${at} span runs from ${x0} to ${x1}, which is not left to right`);
      else {
        spans.push({ i, x0, x1 });
        if (num(t.width_px) && Math.abs(t.width_px - (x1 - x0)) > WIDTH_TOL_PX) {
          add(
            "span-width-disagree",
            `${at} span is ${(x1 - x0).toFixed(1)} px wide but width_px says ${t.width_px.toFixed(1)}`,
          );
        }
      }
    }
    if (num(t.width_px) && !(t.width_px > 0)) add("bad-width", `${at} width_px is ${t.width_px}`);
    if (num(t.height_px) && !(t.height_px > 0)) add("bad-height", `${at} height_px is ${t.height_px}`);
    if (num(t.height_px) && num(t.width_px) && t.width_px > 0 && num(t.h_over_w)) {
      const calc = t.height_px / t.width_px;
      if (Math.abs(calc - t.h_over_w) > H_OVER_W_TOL) {
        add("h-over-w-disagree", `${at} height/width is ${calc.toFixed(3)} but h_over_w says ${t.h_over_w.toFixed(3)}`);
      }
    }
    if (t.class !== null && t.class !== undefined && !(num(t.class) && [1, 2, 3].includes(t.class))) {
      add("unknown-class", `${at} class ${JSON.stringify(t.class)} is not 1, 2 or 3`);
    }
    const contour = t.contour_px;
    if (contour !== null && contour !== undefined) {
      if (!Array.isArray(contour) || contour.length < 3) add("bad-contour", `${at} contour has fewer than three points`);
      else {
        let outside = 0;
        for (const p of contour) {
          if (!Array.isArray(p) || p.length < 2 || !num(p[0]) || !num(p[1])) {
            add("bad-contour-point", `${at} has a contour point that is not a pair of numbers`);
            break;
          }
          if (frame && (p[0] < 0 || p[1] < 0 || p[0] > frame.w || p[1] > frame.h)) outside++;
        }
        if (outside) add("contour-outside-frame", `${at} has ${outside} contour point(s) outside the ${frame?.w} by ${frame?.h} frame`);
      }
    }
  });
  // two teeth cannot share the same interval: the teeth are the intervals between contacts
  spans.sort((a, b) => a.x0 - b.x0);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].x0 < spans[i - 1].x1) {
      add(
        "overlapping-spans",
        `tooth[${spans[i - 1].i}] ${spans[i - 1].x0}-${spans[i - 1].x1} overlaps tooth[${spans[i].i}] ${spans[i].x0}-${spans[i].x1}`,
      );
    }
  }
  if (!set.teeth.length) add("empty-set", "the file annotates no teeth at all, so it is a refusal and not a label set");
  return out;
}

const centroid = (t: LabelTooth): [number, number] | null => {
  const c = t.contour_px;
  if (!Array.isArray(c) || !c.length) {
    const s = t.span_px;
    if (Array.isArray(s) && num(s[0]) && num(s[1])) return [(s[0] + s[1]) / 2, NaN];
    return null;
  }
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const p of c) {
    if (Array.isArray(p) && num(p[0]) && num(p[1])) {
      sx += p[0];
      sy += p[1];
      n++;
    }
  }
  return n ? [sx / n, sy / n] : null;
};

/**
 * Two annotation sets for one photograph. The defect is the pair itself - the protocol wants one ground truth per
 * photograph, versioned - and the second question is whether one is the other moved, which is what the ex9/ex3 pair
 * turned out to be. A shift is reported only when every matched tooth moves the same way: a redraw is not a shift.
 */
export function compareSets(
  a: { name: string; set: LabelSet },
  b: { name: string; set: LabelSet },
): Defect[] {
  const out: Defect[] = [];
  const ta = a.set.teeth ?? [];
  const tb = b.set.teeth ?? [];
  out.push({
    where: `${a.name} / ${b.name}`,
    kind: "two-sets-one-photo",
    detail: `both name ${JSON.stringify(a.set.source)}; ground truth is one set per photograph, versioned, so which one is current has to be recorded`,
  });
  if (ta.length !== tb.length || !ta.length) return out;
  const dx: number[] = [];
  const dy: number[] = [];
  for (let i = 0; i < ta.length; i++) {
    const ca = centroid(ta[i]);
    const cb = centroid(tb[i]);
    if (!ca || !cb || !Number.isFinite(ca[1]) || !Number.isFinite(cb[1])) return out;
    dx.push(cb[0] - ca[0]);
    dy.push(cb[1] - ca[1]);
  }
  const med = (v: number[]) => {
    const s = [...v].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)];
  };
  const mad = (v: number[], m: number) => med(v.map((x) => Math.abs(x - m)));
  const mx = med(dx);
  const my = med(dy);
  const mag = Math.hypot(mx, my);
  if (mag < SHIFT_MIN_PX) return out;
  const spread = Math.max(mad(dx, mx), mad(dy, my));
  if (spread <= Math.max(1, mag * SHIFT_SPREAD_FRAC)) {
    out.push({
      where: `${a.name} / ${b.name}`,
      kind: "constant-offset",
      detail: `every matched tooth moves by about (${mx.toFixed(1)}, ${my.toFixed(1)}) px, spread ${spread.toFixed(1)} px: one set is the other shifted, not drawn again`,
    });
  }
  return out;
}

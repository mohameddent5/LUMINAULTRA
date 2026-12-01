/**
 * Guided capture session (M12.1 workaround). The user shoots one mouth under a planned set of conditions
 * (phones x lights x head yaw), the app reads every shot with the normal pipeline, and this module turns the
 * readings into a repeatability report and a CSV for script/agreement-stats.mjs.
 *
 * What it can say: how much each metric moved for the SAME mouth across the conditions actually shot.
 * What it cannot say: accuracy, clinical validity, or behaviour on other mouths. One subject gives within-subject
 * spread only; ICC and Bland-Altman need 3 or more subjects (the CSV is ready for that). Nothing here is tuned on
 * the data it reports.
 */
export type SessionMetric = "count" | "cant" | "midline" | "gum";
export const SESSION_METRICS: SessionMetric[] = ["count", "cant", "midline", "gum"];
export interface ShotSpec { id: string; phone: string; light: string; yaw: number; name: string }
export interface ShotReading { refused: boolean; count: number | null; cant: number | null; midline: number | null; gum: number | null; arc: string | null; yawEst: number | null; quality: number | null }
export interface Shot extends ShotSpec { reading: ShotReading | null; error?: string }

export const DEFAULT_LIGHTS = ["ceiling light", "window light", "warm lamp"];
export const DEFAULT_YAWS = [0, -10, 10];

const pad = (n: number) => String(n).padStart(2, "0");
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

/** Shot list in the order to shoot it: for each phone, each light, each yaw. Names follow the clinic protocol: S01_phoneA_L1_yaw0. */
export function shotPlan(subject: string, phones: string[], lights: string[], yaws: number[] = DEFAULT_YAWS): ShotSpec[] {
  const out: ShotSpec[] = [];
  phones.forEach((phone, pi) => lights.forEach((light, li) => yaws.forEach((yaw) => {
    const name = `${subject}_${slug(phone) || "phone" + (pi + 1)}_L${li + 1}_yaw${yaw}`;
    out.push({ id: `${pi}-${li}-${yaw}`, phone, light, yaw, name });
  })));
  return out;
}
export function subjectCode(n: number): string { return `S${pad(n)}`; }

/** Short instruction for one shot, shown to the user. */
export function shotInstruction(s: ShotSpec): string {
  const pose = s.yaw === 0 ? "face the camera straight on" : `turn your head about 10 degrees to your ${s.yaw < 0 ? "left" : "right"} (a line on the wall or floor helps)`;
  return `${s.phone}, ${s.light}: rear camera, about 40 cm, lens at mouth height, no beauty or HDR mode. Posed smile, teeth showing, ${pose}.`;
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sd = (a: number[]) => { if (a.length < 2) return 0; const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

export interface Targets { count: number; cant: number; ratioCvPct: number }
/** Same targets as the repeatability budget: tooth count must not move, cant range within 3.0 deg (+/-1.5), ratios within 5% CV. */
export const TARGETS: Targets = { count: 0, cant: 3, ratioCvPct: 5 };

export interface MetricSummary {
  metric: SessionMetric; n: number; median: number | null; min: number | null; max: number | null; range: number | null; sd: number | null; cvPct: number | null;
  meetsTarget: boolean | null; targetText: string;
  /** mean range inside groups that differ in only one factor (others held fixed) */
  byFactor: { phone: number | null; light: number | null; yaw: number | null };
}

function valuesOf(shots: Shot[], m: SessionMetric): number[] {
  return shots.flatMap((s) => { const v = s.reading?.[m]; return num(v) ? [v] : []; });
}
const rangeOf = (v: number[]) => (v.length >= 2 ? Math.max(...v) - Math.min(...v) : null);

function factorRange(shots: Shot[], m: SessionMetric, vary: "phone" | "light" | "yaw"): number | null {
  const keys: ("phone" | "light" | "yaw")[] = ["phone", "light", "yaw"];
  const groups = new Map<string, Shot[]>();
  for (const s of shots) { const k = keys.filter((x) => x !== vary).map((x) => String(s[x])).join("|"); groups.set(k, [...(groups.get(k) ?? []), s]); }
  const rs = Array.from(groups.values()).map((g) => rangeOf(valuesOf(g, m))).filter((x): x is number => x !== null);
  return rs.length ? rs.reduce((s, x) => s + x, 0) / rs.length : null;
}

export function summarize(shots: Shot[], t: Targets = TARGETS): MetricSummary[] {
  return SESSION_METRICS.map((metric) => {
    const v = valuesOf(shots, metric);
    const r = rangeOf(v), m = v.length ? median(v) : null, s = v.length >= 2 ? sd(v) : null;
    const cv = m !== null && s !== null && Math.abs(m) > 1e-9 ? (s / Math.abs(m)) * 100 : null;
    let meets: boolean | null = null, targetText = "";
    if (metric === "count") { meets = r === null ? null : r <= t.count; targetText = "tooth count must not change"; }
    else if (metric === "cant") { meets = r === null ? null : r <= t.cant; targetText = `range within ${t.cant} deg (+/-${t.cant / 2})`; }
    else { meets = cv === null ? null : cv <= t.ratioCvPct; targetText = `CV within ${t.ratioCvPct}%`; }
    if (v.length < 3) meets = null;
    return { metric, n: v.length, median: m, min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null, range: r, sd: s, cvPct: cv, meetsTarget: meets, targetText, byFactor: { phone: factorRange(shots, metric, "phone"), light: factorRange(shots, metric, "light"), yaw: factorRange(shots, metric, "yaw") } };
  });
}

const r2 = (x: number | null) => (x === null ? "n/a" : String(Math.round(x * 100) / 100));
const NAME: Record<SessionMetric, string> = { count: "Upper tooth count", cant: "Incisal plane cant (deg)", midline: "Dental midline offset", gum: "Gum show" };
export function reportLines(shots: Shot[]): string[] {
  const done = shots.filter((s) => s.reading && !s.reading.refused).length;
  const lines = [`${done} of ${shots.length} shots gave a reading${shots.length - done ? ` (${shots.length - done} refused or failed, listed below)` : ""}.`];
  for (const m of summarize(shots)) {
    if (m.n < 3) { lines.push(`${NAME[m.metric]}: only ${m.n} usable reading${m.n === 1 ? "" : "s"}, no verdict.`); continue; }
    const verdict = m.meetsTarget ? "within target" : "NOT within target";
    const f = m.byFactor;
    lines.push(`${NAME[m.metric]}: ${verdict} (${m.targetText}). Median ${r2(m.median)}, range ${r2(m.range)}, SD ${r2(m.sd)}${m.cvPct !== null ? `, CV ${r2(m.cvPct)}%` : ""}. Changing only the phone moved it ${r2(f.phone)}, only the light ${r2(f.light)}, only the head turn ${r2(f.yaw)} (mean range).`);
  }
  for (const s of shots) if (s.reading?.refused || s.error) lines.push(`${s.name}: ${s.error ?? "the app refused the photo (no clear mouth or too few teeth)"}.`);
  lines.push("One mouth gives within-subject repeatability only. It does not show accuracy, and ICC or Bland-Altman need 3 or more subjects (use the CSV with script/agreement-stats.mjs). Targets are our reading of the spec.");
  return lines;
}

/** CSV for script/agreement-stats.mjs: subject,condition,metric,value. One file per subject; concatenate files (one header) for several subjects. */
export function toCsv(subject: string, shots: Shot[], header = true): string {
  const rows: string[] = header ? ["subject,condition,metric,value"] : [];
  for (const s of shots) {
    const r = s.reading; if (!r || r.refused) continue;
    const cond = `${slug(s.phone)}_L${slug(s.light)}_yaw${s.yaw}`;
    for (const m of SESSION_METRICS) { const v = r[m]; if (num(v)) rows.push(`${subject},${cond},${m},${Math.round(v * 1000) / 1000}`); }
  }
  return rows.join("\n") + "\n";
}

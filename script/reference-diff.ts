// Regression diff for the reference rule: every stored fixture under both rules, so a change in a printed width can only come from
// the new rule and never from drift. The previous rule was "the width column is withheld when either central fails identity".
// The new rule is the three-state reference in docs/value-dependencies.md.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveReference } from "../client/src/lib/resolvedValues";
import { IDENTITY_IOU_FLOOR } from "../client/src/lib/contactExport";

type Fixture = { photo?: string; frameSha256?: string; iouFloor?: number; teeth: { fdi: number; iou: number }[]; recordedAtBuild?: string };

const dir = "script/fixtures";
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const rows: string[] = [];
let changed = 0, noIdentity = 0;

for (const f of files) {
  const fx = JSON.parse(readFileSync(join(dir, f), "utf8")) as Fixture;
  if (!fx.teeth || !fx.teeth.length) { noIdentity++; rows.push(`${f}: no per-tooth identity recorded, cannot be diffed`); continue; }
  const iou = new Map(fx.teeth.map((t) => [t.fdi, t.iou]));
  const verified = (fdi: number) => (iou.get(fdi) ?? 0) >= IDENTITY_IOU_FLOOR;
  const ends = [Math.max(...fx.teeth.filter((t) => t.fdi < 20).map((t) => t.fdi)), Math.max(...fx.teeth.filter((t) => t.fdi >= 20).map((t) => t.fdi))] as [number, number];
  const before = !([11, 21].some((t) => !verified(t))); // previous rule: column printed unless a central failed
  const ref = resolveReference({ verified, outermost: ends });
  const after = !ref.withheld;
  const didChange = before !== after || (before && after && ref.state !== "central_average");
  if (didChange) changed++;
  const iouLine = fx.teeth.map((t) => `${t.fdi} ${t.iou.toFixed(2)}`).join(", ");
  rows.push(`${f} (build ${fx.recordedAtBuild ?? "?"}) :: ${iouLine}\n  ends ${ends.join("/")} :: before ${before ? "widths printed, central average" : "column withheld"} :: after ${ref.state}${ref.reason ? ` (${ref.reason})` : ""} :: ${didChange ? "CHANGED" : "unchanged"}`);
}
console.log(rows.join("\n"));
console.log(`\n${files.length} stored frame(s): ${changed} changed, ${noIdentity} without recorded identity`);

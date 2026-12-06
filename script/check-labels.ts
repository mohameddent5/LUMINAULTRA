/**
 * Read a directory of hand annotation sets and name every defect in them. Nothing is edited.
 *
 *   node --import tsx script/check-labels.ts [dir]      (default /downloads/labels)
 *
 * The set itself is private and is not in this repository (docs/label-format.md). This runs wherever the set lives and
 * prints what is wrong with it: one line per defect, then counts. Exit code 1 means at least one defect, so it can be put
 * in front of an evaluation run instead of after it.
 *
 * A frame size is taken from a sibling `<stem>.json` of the shape this repo already dumps ({"w":..., "h":...}); without
 * one the outside-the-frame check is skipped and the run says so, because a missing frame is not a clean frame.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { checkLabelSet, compareSets, type Defect, type LabelSet } from "../client/src/lib/labelSet";

const dir = process.argv[2] ?? "/downloads/labels";
if (!existsSync(dir)) {
  console.log(`check-labels: no such directory ${dir} (the set is private and is not in the repo; point this at it)`);
  process.exit(0);
}
const files = readdirSync(dir).filter((n) => n.endsWith(".label.json")).sort();
if (!files.length) {
  console.log(`check-labels: no *.label.json in ${dir}`);
  process.exit(0);
}
const defects: Defect[] = [];
const sets: { name: string; set: LabelSet }[] = [];
let noFrame = 0;
for (const f of files) {
  const stem = f.replace(/\.label\.json$/, "");
  const json = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as LabelSet;
  let frame: { w: number; h: number } | null = null;
  const src = String(json.source ?? "");
  const srcStem = src.replace(/\.[a-z0-9]+$/i, "");
  for (const cand of [`${dir}/${stem}.json`, `${dir}/${srcStem}.json`]) {
    if (existsSync(cand)) {
      const m = JSON.parse(readFileSync(cand, "utf8")) as { w?: number; h?: number };
      if (typeof m.w === "number" && typeof m.h === "number") {
        frame = { w: m.w, h: m.h };
        break;
      }
    }
  }
  if (!frame) noFrame++;
  defects.push(...checkLabelSet(f, json, frame));
  sets.push({ name: f, set: json });
}
// two sets for one photograph: the defect the ex9/ex3 pair turned out to be
const bySource = new Map<string, { name: string; set: LabelSet }[]>();
for (const s of sets) {
  const key = String(s.set.source ?? "");
  if (!key) continue;
  const list = bySource.get(key) ?? [];
  list.push(s);
  bySource.set(key, list);
}
for (const [source, list] of bySource.entries()) {
  if (list.length < 2) continue;
  defects.push({
    where: list.map((s) => s.name).join(", "),
    kind: "two-sets-one-photo",
    detail: `${list.length} annotation sets name ${JSON.stringify(source)}; ground truth is one set per photograph, versioned, so which one is current has to be recorded`,
  });
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      defects.push(...compareSets(list[i], list[j]).filter((d) => d.kind !== "two-sets-one-photo"));
    }
  }
}
for (const d of defects) console.log(`  ${d.kind.padEnd(22)} ${d.where}: ${d.detail}`);
const teeth = sets.reduce((n, s) => n + (Array.isArray(s.set.teeth) ? s.set.teeth.length : 0), 0);
console.log(
  `check-labels: ${sets.length} set(s), ${teeth} tooth/teeth, ${defects.length} defect(s)` +
    (noFrame ? `, ${noFrame} set(s) checked without a frame size so their contours were not tested against it` : ""),
);
process.exit(defects.length ? 1 : 0);

/**
 * One row builder, two outputs.
 *
 * The standalone panel image and the /esthetic app page must print the same
 * rows, so neither is allowed to build its own. This script runs the component's
 * own buildPanel() over measured spans and writes the result to JSON; the image
 * renderer draws exactly those rows and fails when the counts differ.
 *
 * Usage: tsx script/dump-panel.ts <spans.json> <out.json>
 *   spans.json: { "spans": [{x0,x1},...], "top": [...], "bottom": [...] } in px
 */
import { readFileSync, writeFileSync } from "node:fs";
import { buildPanel } from "../client/src/components/EstheticPanel";

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error("usage: tsx script/dump-panel.ts <spans.json> <out.json>");
  process.exit(2);
}
const input = JSON.parse(readFileSync(inPath, "utf8")) as {
  spans: { x0: number; x1: number }[];
  top: number[];
  bottom: number[];
  frameWidth?: number;
  heightsWithheld?: string | null;
};
const data = buildPanel(input.spans, input.top, input.bottom, {
  frameWidth: input.frameWidth,
  heightsWithheld: input.heightsWithheld ?? null,
});
writeFileSync(outPath, JSON.stringify(data, null, 1));
console.log(
  `${data.toothCount} teeth, ${data.identifiedCount} identified, classes ${data.classSequence}, ${data.rows.length} rows${data.refused ? ", row refused: " + data.refuseReason : ""}`,
);

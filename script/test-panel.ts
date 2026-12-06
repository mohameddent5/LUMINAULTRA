import { buildPanel } from "../client/src/components/EstheticPanel";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };
const spans = (w: number[]) => w.map((width, i) => ({ x0: i * 1000, x1: i * 1000 + width }));

// a five-tooth row with a canine on one side only
const five = buildPanel(spans([212, 345, 335, 198, 142]), [167, 85, 113, 188, 286], [446, 494, 487, 422, 441]);
ok("the class sequence is printed", five.classSequence === "L C C L K", five.classSequence);
ok("every tooth is identified on a clean row", five.identifiedCount === five.toothCount, `${five.identifiedCount}/${five.toothCount}`);
const golden = five.rows.find((r) => r.id === "golden_percentage")!;
ok("a canine on one side is enough for the golden comparison", golden.value !== "n/a", golden.value);
ok("the golden row is comparison only", golden.status === "comparison" && golden.role === "comparison");

// a four-tooth row has no canine, so the canine row and the golden comparison are n/a
const four = buildPanel(spans([228, 281, 282, 244]), [152, 165, 171, 94], [464, 485, 482, 408]);
ok("a four-tooth row has no canine", four.classSequence === "L C C L", four.classSequence);
ok("the canine row reads n/a without a canine", four.rows.find((r) => r.id === "golden_percentage")!.value === "n/a");
ok("the laterals are available on a four-tooth row", four.rows.find((r) => r.id === "lateral_central_width_ratio")!.value !== "n/a");
ok("a clean row is not refused", four.refused === false, String(four.refused));

// a row that spans two arches is refused, and its height-derived values are withheld
const mixed = buildPanel(spans([110, 100, 240, 230, 90, 150]), [73, 180, 176, 181, 209, 217], [124, 235, 247, 249, 249, 249]);
ok("a mixed-arch row is refused", mixed.refused === true, String(mixed.refused));
ok("the refusal carries a reason", /more than one arch/.test(mixed.refuseReason ?? ""), String(mixed.refuseReason));
ok("a refused row withholds the central ratio", mixed.rows.find((r) => r.id === "central_wl_ratio")!.value === "n/a");
ok("a refused row still reports its tooth count", mixed.toothCount === 6, String(mixed.toothCount));

// every row carries a role and a limit line
ok("every row names its role", four.rows.every((r) => ["target", "readout", "comparison"].includes(r.role)));
ok("every row prints a limit or an ideal", four.rows.every((r) => r.limit.length > 0));
ok("the calibration line names the assumption", /8.5 mm/.test(four.calibration), four.calibration);

// One row builder, two outputs. The standalone image renders whatever this
// pipeline writes, so a divergence between the image and the app page is caught
// here: dump-panel.ts must emit exactly the rows buildPanel() produces.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "panel-parity-"));
const fixture = join(dir, "spans.json");
const outJson = join(dir, "rows.json");
const fw = 1280;
writeFileSync(fixture, JSON.stringify({ spans: spans([228, 281, 282, 244]), top: [152, 165, 171, 94], bottom: [464, 485, 482, 408], frameWidth: fw }));
execFileSync("npx", ["tsx", "script/dump-panel.ts", fixture, outJson], { stdio: "pipe" });
const dumped = JSON.parse(readFileSync(outJson, "utf8"));
const direct = buildPanel(spans([228, 281, 282, 244]), [152, 165, 171, 94], [464, 485, 482, 408], { frameWidth: fw });
ok("the image renderer's row count equals the component's", dumped.rows.length === direct.rows.length, `${dumped.rows.length} vs ${direct.rows.length}`);
ok("the dumped rows are the component's rows, value for value", JSON.stringify(dumped.rows) === JSON.stringify(direct.rows));
ok("the parity fixture carries the flag and calibration blocks", dumped.flagCount === direct.flagCount && dumped.calibration === direct.calibration);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

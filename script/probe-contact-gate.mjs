// Reads measure-valley.mjs output (npx tsx script/probe-contact-gate.mjs /tmp/vs.json /tmp/vf2.json) and puts every boundary's two
// walls side by side. Gate 1 is not measured yet, so it is shown twice: as `unknown` (the honest state - everything refuses) and
// assumed `tooth_to_tooth` so gates 2 and 3 are visible. Pairs are found by FDI adjacency, not by an x tolerance.
import fs from "fs";
const { contactGate, WALL_ROW_TOLERANCE_PX } = await import("../client/src/lib/contactGate");
const ADJ = new Set(["11-21", "11-12", "12-13", "21-22", "22-23"]);
const key = (a, b) => [a, b].sort((x, y) => x - y).join("-");
for (const f of process.argv.slice(2)) {
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    if (!line.startsWith("FRAME {")) continue;
    const d = JSON.parse(line.slice(6));
    const walls = d.rows.filter((r) => r.cls === "contact");
    console.log(`\n== ${d.frame} ${d.size.join("x")}  contact-class walls ${walls.length}`);
    const used = new Set();
    for (const w of walls) {
      const mate = walls.find((o) => o !== w && !used.has(o) && ADJ.has(key(w.fdi, o.fdi)) && Math.abs(o.x - w.x) <= 20);
      if (!mate || used.has(w)) { if (!used.has(w)) { console.log(`  ${w.fdi}:${w.side} x=${w.x} row=${w.valley?.y} no partner wall at this boundary`); used.add(w); } continue; }
      used.add(w); used.add(mate);
      const A = { fdi: w.fdi, row: w.valley?.y ?? null, ambiguous: !!w.valley?.ambiguous };
      const B = { fdi: mate.fdi, row: mate.valley?.y ?? null, ambiguous: !!mate.valley?.ambiguous };
      const dRow = A.row !== null && B.row !== null ? Math.abs(A.row - B.row) : null;
      const assumed = contactGate({ a: A, b: B, boundary: "tooth_to_tooth" });
      const honest = contactGate({ a: A, b: B, boundary: "unknown" });
      console.log(`  ${A.fdi}:${w.side} row ${A.row}${A.ambiguous ? " (ambiguous)" : ""}  vs  ${B.fdi}:${mate.side} row ${B.row}${B.ambiguous ? " (ambiguous)" : ""}  d=${dRow}`);
      console.log(`     gate1 unknown -> ${honest.code}   |  gate1 assumed pass -> ${assumed.print ? `prints row ${assumed.row}` : assumed.code}`);
    }
  }
}
console.log(`\nrow tolerance in force: ${WALL_ROW_TOLERANCE_PX} px`);

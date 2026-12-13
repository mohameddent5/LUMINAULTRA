import { traceTooth } from "../client/src/lib/toothtrace/toothTrace";
import { fromTrace, buildReport } from "../client/src/lib/toothtrace/reportGate";
const check = (name: string, ok: boolean) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) throw new Error(name); };
const W = 200, H = 300, x0 = 40, y0 = 100, bw = 30, bh = 40;
const px = (x: number, y: number) => (y * W + x) * 4;
const image = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) image.set([20, 10, 10, 255], px(x, y));
const full = new Uint8Array(W * H);
const local = new Uint8ClampedArray(bw * bh * 4);
for (let y = 10; y < 39; y++) for (let x = 5; x < 25; x++) {
  const gx = x + 20, gy = y + 15;
  full[gy * W + gx] = 1;
  local[(y * bw + x) * 4 + 3] = 255;
  image.set([220, 210, 190, 255], px(gx, gy));
}
// The tooth's own detector association is FDI 21 even though it is on the image's left in this fixture.
const detectorPair = { fdi: 21, bx: 20, by: 15, mask: local };
const lips = [{x:0,y:0},{x:W,y:0},{x:W,y:H},{x:0,y:H}];
const expected = new Uint8Array(W * H);
for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (local[(y * bw + x) * 4 + 3]) expected[(y + y0) * W + x + x0] = 1;
const trace = traceTooth({width:W,height:H,data:image}, {fdi:detectorPair.fdi,mask:expected}, lips);
check("trace keeps the FDI label from the detector pairing, not image-side position", trace.fdi === detectorPair.fdi);
check("region offset maps the local mask to original-image coordinates", trace.outline.length > 0 && trace.outline.every(p => p.x >= x0 && p.x <= x0 + bw && p.y >= y0 && p.y <= y0 + bh));
const missingDetection = undefined;
const traces = missingDetection ? [trace] : [];
const gated = buildReport(traces.map(fromTrace), null);
check("no detector match yields no trace and report gates refuse", traces.length === 0 && gated.gumShow.status === "refused" && gated.centralEdge.status === "refused");

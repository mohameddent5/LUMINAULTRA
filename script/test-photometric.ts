import { normalizeRgba } from "../client/src/lib/photometric";
let bad = 0; const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } };
const mk = (r: number, g: number, b: number, n = 100) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = r; a[i * 4 + 1] = g; a[i * 4 + 2] = b; a[i * 4 + 3] = 255; } return a; };
const neutral = mk(120, 120, 120); const i0 = normalizeRgba(neutral); ok(Math.abs(i0.gains[0] - i0.gains[2]) < 1e-6, "neutral gray keeps equal channel gains");
const warm = mk(160, 120, 90); normalizeRgba(warm); ok(Math.abs(warm[0] - warm[2]) < 70, "warm cast reduced (gain clamped, so not fully neutral)");
const dark = mk(30, 30, 30), bright = mk(220, 220, 220); normalizeRgba(dark); normalizeRgba(bright);
ok(dark[0] > 30 && bright[0] < 220, "exposure pulled toward target (clamped)");
console.log(bad ? `${bad} failed` : "photometric: all checks passed"); process.exit(bad ? 1 : 0);

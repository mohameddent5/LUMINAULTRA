/**
 * Arch fit and its refusal gate. Behaviour pins only, on bands built from the same arch model the fit assumes, plus the
 * two band failure classes the Python pipeline documented (a band spanning both arches, and a band cut short by the lip).
 *
 * What is pinned:
 *   - the fit recovers a midline and a scale it was not told, and its six ratios land inside the physiological band;
 *   - a credible fit replaces the template gum curve and the template incisal curve, and nothing else moves;
 *   - a fit whose six ratios are impossible is refused with the reason, never drawn from the nearest template;
 *   - no band, or a band too small to cover the row, keeps exactly the behaviour the design had before this gate;
 *   - the ratio band is the repo's own physioBounds number, not a new one.
 */
import { autoDesign, getDesignRefusal, fitArch, archRatioGate, ARCH_RATIO_MIN, ARCH_RATIO_MAX, type ArchBand } from "../client/src/lib/autoDesign";
import { PHYSIO_BOUNDS } from "../client/src/lib/physioBounds";

let fails = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); if (!ok) fails++; };
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

// ---- one smile row, built from the arch model the fit assumes ----
// Preston's boundaries in units of the central width, a gum curve and an incisal curve that share one midline, and a
// crown-height dip at each contact so the fit has valleys to place its contacts on (a real mask has that dip: the
// papilla occupies the interproximal space).
const K = [0, 1.0, 1.765, 2.659];
type Mask = { data: Uint8ClampedArray; width: number; height: number };

interface RowOpts {
  s?: number;          // central width, px
  midX?: number;
  base?: number;       // canvas y of the incisal edge at the midline
  heightFactor?: number; // 1 = a plausible arch, 2.5 = a band spanning both arches, 0.6 = a band cut short by the lip
  withMasks?: boolean;
  onlyInner?: boolean; // masks on the two centrals only: a band that cannot cover the row
}

const archRow = ({ s = 56, midX = 300, base = 200, heightFactor = 1, withMasks = true, onlyInner = false }: RowOpts = {}) => {
  const half = K[3] * s, Hc = 1.28 * s * heightFactor;
  const incY = (a: number) => base - 0.05 * Hc * (a / half) ** 2;
  const gumY = (a: number) => base - Hc + 0.10 * Hc * (a / half) ** 2;
  const teeth: any[] = [];
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const a0 = sgn * K[i]! * s, a1 = sgn * K[i + 1]! * s;
      const xa = Math.round(midX + Math.min(a0, a1)), xb = Math.round(midX + Math.max(a0, a1));
      const inner = i === 0;
      const masked = withMasks && (!onlyInner || inner);
      const w = xb - xa, cols: { top: number; bot: number }[] = [];
      for (let x = xa; x < xb; x++) {
        const a = x - midX;
        const u = (x - xa) / Math.max(1, w - 1);
        const edge = Math.max(0, 1 - Math.min(u, 1 - u) / 0.18); // 1 at the contact, 0 inside the crown
        cols.push({ top: gumY(a) + 0.15 * Hc * edge * edge, bot: incY(a) });
      }
      const topMin = Math.floor(Math.min(...cols.map((c) => c.top)));
      const botMax = Math.ceil(Math.max(...cols.map((c) => c.bot)));
      const bh = botMax - topMin + 1;
      let own: Mask | undefined;
      if (masked) {
        const data = new Uint8ClampedArray(w * bh * 4);
        for (let x = 0; x < w; x++) {
          const c = cols[x]!;
          for (let y = Math.ceil(c.top) - topMin; y <= Math.floor(c.bot) - topMin; y++) {
            if (y < 0 || y >= bh) continue;
            data[(y * w + x) * 4 + 3] = 255;
          }
        }
        own = { data, width: w, height: bh };
      }
      teeth.push({
        cx: (xa + xb) / 2, cy: (topMin + botMax) / 2, bx: xa, by: topMin, bw: w, bh, incisalDown: true,
        ...(own ? { own, full: own } : {}),
      });
    }
  }
  return teeth;
};

const face = { ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }], mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 }] };
const input = (teeth: any[]) => ({ face, teeth, region: { x0: 0, y0: 0 } }) as any;

// ---- the ratio band is the repo's own bound, not a number invented here ----
check("the ratio band comes from physioBounds central_wl_ratio", ARCH_RATIO_MIN === PHYSIO_BOUNDS.central_wl_ratio.min / 100 && ARCH_RATIO_MAX === PHYSIO_BOUNDS.central_wl_ratio.max / 100, `${ARCH_RATIO_MIN} to ${ARCH_RATIO_MAX}`);
check("the band is 0.50 to 1.10, the arch_measure 0.50-1.05 first pass widened to the repo's bound", ARCH_RATIO_MIN === 0.5 && ARCH_RATIO_MAX === 1.1);

// ---- the fit recovers a midline and a scale it was not told ----
{
  const s = 56, midX = 326; // 26 px off the facial midline: the fit has to find it
  const half = K[3]! * s, Hc = 1.28 * s;
  const cols: ArchBand["cols"] = [];
  for (let a = -149; a <= 149; a++) {
    cols.push({ a, top: -Hc + 0.10 * Hc * (a / half) ** 2, bot: -0.05 * Hc * (a / half) ** 2 });
  }
  // the contacts of this arch model: the Preston boundaries at the central width that made the band
  const contacts = (centre: number) => [1, 1.765, 2.659].flatMap((k) => [centre - k * s, centre + k * s]);
  const f = fitArch({ cols, valleys: contacts(0) });
  check("a clean band gives a fit", !!f);
  if (f) {
    check("the fitted scale is the central width that made the band", Math.abs(f.s - s) / s < 0.05, `s ${round(f.s)} of ${s}`);
    check("the fit resolves six teeth", f.teeth.length === 6, f.teeth.map((t) => `${t.fdi}:${round(t.ratio, 2)}`).join(" "));
    check("a clean band passes the ratio gate", archRatioGate(f.teeth).ok, JSON.stringify(archRatioGate(f.teeth)));
  }
  const shiftedCols = cols.map((c) => ({ a: c.a + midX, top: c.top, bot: c.bot }));
  const shifted = fitArch({ cols: shiftedCols, valleys: contacts(midX) });
  check("a row off the facial midline puts the fitted midline on the row", !!shifted && Math.abs(shifted.m - midX) < 0.06 * s, shifted ? `m ${round(shifted.m)} of ${midX}` : "null");
  check("a band of 20 columns is refused outright", fitArch({ cols: cols.slice(0, 20), valleys: [] }) === null);
  check("a band with no valleys still fits", !!fitArch({ cols, valleys: [] }));
}

// ---- a credible fit: the two curves come from the band ----
const good = autoDesign(input(archRow()));
check("a plausible row gets a design", !!good);
check("the fit is used when it is credible", good?.archFit?.used === true, JSON.stringify(good?.archFit?.ratios));
check("six ratios are reported", good?.archFit?.ratios.length === 6);
check("every fitted ratio is inside the band", (good?.archFit?.ratios ?? []).every((r) => r.ratio >= ARCH_RATIO_MIN && r.ratio <= ARCH_RATIO_MAX), (good?.archFit?.ratios ?? []).map((r) => `${r.fdi}:${r.ratio}`).join(" "));
check("the fitted central width is the row's own 56 px", Math.abs((good?.archFit?.s ?? 0) - 56) / 56 < 0.06, `${good?.archFit?.s}`);
check("the incisal curve is the fitted one", /arch fit/.test(good?.incBasis ?? ""), good?.incBasis);
check("the smile-arc basis is the fitted curve", /arch fit/.test(good?.basis.arc ?? ""), good?.basis.arc);
check("no refusal is left behind", getDesignRefusal() === "", getDesignRefusal());
{
  // the drawn incisal curve follows the mask bottoms (y 200 at the midline) and the gum curve follows the mask tops
  const mid = good!.edgeCurve[20]!;
  check("the drawn incisal curve sits on the mask's biting edges", Math.abs(mid.y - 200) < 5, `y ${round(mid.y)}`);
  const gm = good!.gumCurve[Math.floor(good!.gumCurve.length / 2)]!;
  check("the drawn gum curve sits on the mask's gum margin", Math.abs(gm.y - (200 - 1.28 * 56)) < 6, `y ${round(gm.y)} of ${round(200 - 1.28 * 56)}`);
  check("the gum curve has one point per sample and no gaps", good!.gumCurve.length === 41 && good!.gumCurve.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  // the outlines still stand on their own: six teeth, no overlap, incisal edges on the curve
  check("the design still draws six teeth", good!.teeth.filter((t) => !t.extra).length === 6, `${good!.teeth.length}`);
  check("the drawn teeth do not overlap", good!.overlaps === 0, `${good!.overlaps}`);
}

// ---- determinism and cost ----
{
  const a = autoDesign(input(archRow()))!, b = autoDesign(input(archRow()))!;
  check("the same frame draws the same curves", JSON.stringify(a.edgeCurve) === JSON.stringify(b.edgeCurve) && JSON.stringify(a.gumCurve) === JSON.stringify(b.gumCurve));
  const t0 = Date.now();
  for (let i = 0; i < 10; i++) autoDesign(input(archRow()));
  const per = (Date.now() - t0) / 10;
  check("cheap enough to run per frame (under 100 ms)", per < 100, `${round(per)} ms per design on a 300-column band`);
}

// ---- the refusal: six impossible ratios, and the reason ----
{
  const tall = autoDesign(input(archRow({ heightFactor: 2.5 }))); // both arches in one band: crowns read ~0.3
  check("a band spanning both arches gets no design", tall === null);
  const why = getDesignRefusal();
  check("the refusal carries the six ratios and the bound", /11 at 0\.\d+/.test(why) && /0\.50 to 1\.10/.test(why), why.slice(0, 140));
  check("the refusal names the cause", /both arches/.test(why));
  check("the refusal says the nearest template is not drawn", /nearest template/.test(why));
}
{
  const short = autoDesign(input(archRow({ heightFactor: 0.6 }))); // the lip covers the cervical third
  check("a band cut short by the lip gets no design", short === null);
  check("the short-band refusal is the same shape", /physiological range/.test(getDesignRefusal()), getDesignRefusal().slice(0, 120));
}
{
  // the gate itself, without the design: a scattered set is named as scattered rather than as one factor
  const g = archRatioGate([{ fdi: 11, w: 56, h: 72, ratio: 0.78 }, { fdi: 12, w: 43, h: 72, ratio: 0.6 }, { fdi: 13, w: 50, h: 30, ratio: 1.67 }, { fdi: 21, w: 56, h: 72, ratio: 0.78 }, { fdi: 22, w: 43, h: 72, ratio: 0.6 }, { fdi: 23, w: 50, h: 72, ratio: 0.69 }]);
  check("one impossible ratio refuses", !g.ok);
  check("a scattered set is named as scattered", /scattered/.test(g.reason ?? ""), (g.reason ?? "").slice(0, 120));
  check("a gate on fewer than six teeth refuses", !archRatioGate([{ fdi: 11, w: 56, h: 72, ratio: 0.78 }]).ok);
}

// ---- not credible: exactly the behaviour the design had before ----
{
  const bare = autoDesign(input(archRow({ withMasks: false })))!;
  check("no masks: no band, no fit reported", bare.archFit === undefined);
  check("no masks: the template incisal curve is still used", /smooth curve fitted through the drawn incisal edges/.test(bare.incBasis), bare.incBasis);
  const narrow = autoDesign(input(archRow({ onlyInner: true })))!;
  check("a band that cannot cover the row is not used", narrow.archFit?.used === false, JSON.stringify(narrow.archFit));
  check("a band that cannot cover the row leaves the template incisal curve alone", JSON.stringify(narrow.edgeCurve) === JSON.stringify(bare.edgeCurve));
  check("a band that cannot cover the row leaves the template gum curve alone", JSON.stringify(narrow.gumCurve) === JSON.stringify(bare.gumCurve));
  check("and it does not refuse", getDesignRefusal() === "", getDesignRefusal());
}

console.log(fails ? `archgate: ${fails} FAILED` : "archgate: all checks passed");
process.exit(fails ? 1 : 0);

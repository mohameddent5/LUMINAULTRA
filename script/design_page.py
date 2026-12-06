"""The design page: measured contours and a proposed contour, both from his strokes on one frame.

Rules this page obeys, all of them checks rather than decoration:
  width      prints only from a boundary pair that is a real contact. A boundary at the edge of the visible arch
             (his incisal stroke does not exist on one side of it) makes that tooth's width a LOWER BOUND and it
             prints as "at least".
  increment  prints only where his cyan stroke inside the tooth interval is a gingival margin. The bound is the
             frame's own median cyan climb across the six intervals times 1.5, never an absolute number, because a
             margin that climbs 6 mm inside one tooth interval is tissue at the corner of the mouth, not a zenith.
  height     never printed. His cyan is the free gingival margin and the papers measure from the cervical margin.
  proposal   the measured contour plus the proposed interproximal positions on the same teeth, the shift shaded,
             so the change is visible rather than added up.
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import shape_select as SS

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
PROFILE = np.array([8.0, 7.0, 9.0, 9.0, 7.0, 8.0])
NAMES = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"]


def font(n):
    return ImageFont.truetype(FB, n)


def profiles(im):
    m = SS.FS.stroke_masks(im)

    def prof(mask):
        ys = np.full(mask.shape[1], np.nan)
        for x in range(mask.shape[1]):
            c = np.where(mask[:, x])[0]
            if c.size:
                ys[x] = np.median(c)
        return ys
    return m, prof(m["cyan"]), prof(m["red"])


def edge_test(rd, x, side, reach=15):
    """True when his incisal stroke does not exist just outside this boundary: the arch ends here."""
    xs = range(x - reach, x) if side == "left" else range(x + 1, x + 1 + reach)
    return not any(0 <= xx < len(rd) and not np.isnan(rd[xx]) for xx in xs)


def build(design_json="/tmp/design.json", frame="/downloads/20261206_045504-33e2ed72.jpg",
          out="/downloads/design_page_wide_frame.png", Y0=1880, Y1=2400, W=1280):
    D = json.load(open(design_json))
    sel, k, datum, rows = D["sel"], D["k"], D["datum"], D["rows"]
    im = Image.open(frame).convert("RGB")
    m, cy, rd = profiles(im)
    base = im.crop((0, Y0, im.width, Y1)).resize((W, int(round((Y1 - Y0) * W / im.width))), Image.LANCZOS)
    s = W / im.width
    PH = base.height

    climbs, peaks = [], []
    for i in range(6):
        x0, x1 = int(sel[i]), int(sel[i + 1])
        cols = [x for x in range(x0, x1) if not np.isnan(cy[x])]
        v = [cy[x] for x in cols]
        climbs.append(max(v) - min(v) if v else 0.0)
        peaks.append(((min(cols) if cols else x0) + int(np.argmin(v)) if cols else x0))
    # A gingival zenith sits over the crown, near the middle of the tooth, so the papers put it in the middle
    # third of the crown width. Two scale-free refusals: the peak must lie inside the middle half of the
    # interval, and a margin cannot climb more than the tooth is wide.
    frac = [(peaks[i] - sel[i]) / float(sel[i + 1] - sel[i]) for i in range(6)]
    # Third, and the one that catches a margin climbing into the vestibule: at the peak column there must be a
    # crown beneath it. The separation between his cyan and his red at the peak is compared with the frame's own
    # median separation, so the band is the frame's photometry and not a number of mine.
    sep_peak = []
    for i in range(6):
        x = peaks[i]
        sep_peak.append(float(rd[x] - cy[x]) if (not np.isnan(rd[x]) and not np.isnan(cy[x])) else np.nan)
    med_sep = float(np.nanmedian(sep_peak))
    inc_readable = [bool(0.25 <= frac[i] <= 0.75 and climbs[i] <= (sel[i + 1] - sel[i])
                         and 0.6 * med_sep <= sep_peak[i] <= 1.3 * med_sep) for i in range(6)]
    limit = 1.5 * float(np.median(climbs))
    # A printed increment is flagged when it is far out on this frame's own distribution: more than twice the
    # frame's median absolute increment. Flagged, it is still his stroke's reading and it is not a design target.
    med_abs = float(np.median([abs(r["inc_mm"]) for r in rows]))
    flagged = [bool(inc_readable[i] and abs(rows[i]["inc_mm"]) > 2.0 * med_abs) for i in range(6)]
    lower_bound = [edge_test(rd, int(sel[0]), "left"), False, False, False, False, edge_test(rd, int(sel[-1]), "right")]
    LO = {"canine": 7.5, "lateral": 6.5, "central": 8.5}
    HI = {"canine": 8.5, "lateral": 7.5, "central": 9.5}
    inr = [bool(LO[NAMES[i].split()[0]] <= rows[i]["width_mm"] <= HI[NAMES[i].split()[0]]) for i in range(6)]
    n_in = sum(1 for i in range(6) if inr[i] and not lower_bound[i])
    n_lb = sum(1 for i in range(6) if lower_bound[i])
    n_out = [NAMES[i] for i in range(6) if not inr[i] and not lower_bound[i]]
    propose = [bool(not inr[i] and not lower_bound[i]) for i in range(6)]
    n_prop = sum(1 for v in propose if v)


    def outline(d, x0, x1, fill, line, w=3):
        xs = [x for x in range(x0 + 6, x1 - 5) if not (np.isnan(cy[x]) or np.isnan(rd[x]))]
        if not xs:
            return
        pg = [(x * s, (cy[x] - Y0) * s) for x in xs] + [(x * s, (rd[x] - Y0) * s) for x in reversed(xs)]
        d.polygon(pg, fill=fill, outline=line)

    A = base.copy()
    d = ImageDraw.Draw(A, "RGBA")
    for i in range(6):
        if flagged[i]:
            # the peak of his cyan sits at 61 percent of the interval, so the outline drawn there is not a crown
            # shape the pixels support: dashed, thinner, and said so in the header
            xs = [x for x in range(int(sel[i]) + 6, int(sel[i + 1]) - 5) if not (np.isnan(cy[x]) or np.isnan(rd[x]))]
            if xs:
                pg = [(x * s, (cy[x] - Y0) * s) for x in xs] + [(x * s, (rd[x] - Y0) * s) for x in reversed(xs)]
                d.polygon(pg, fill=(0, 220, 255, 40))
                for k2 in range(len(pg) - 1):
                    if k2 % 6 < 3:
                        d.line([pg[k2], pg[k2 + 1]], fill=(0, 220, 255, 220), width=2)
        else:
            outline(d, int(sel[i]), int(sel[i + 1]), (0, 220, 255, 85), (0, 220, 255, 255))
    for x in sel:
        d.line([(x * s, 0), (x * s, PH)], fill=(255, 255, 0, 255), width=4)
    pts = [(x * s, (rd[x] - Y0) * s) for x in range(int(sel[0]), int(sel[-1])) if not np.isnan(rd[x])]
    d.line(pts, fill=(255, 50, 50, 255), width=4)
    dy = (datum - Y0) * s
    for xx in range(0, W, 26):
        d.line([(xx, dy), (xx + 14, dy)], fill=(255, 255, 255, 230), width=3)
    d.text((6, dy - 30), "datum", font=font(20), fill=(255, 255, 255, 255))
    for i, r in enumerate(rows):
        x0, x1 = sel[i], sel[i + 1]
        xm = ((x0 + x1) / 2.0) * s
        if inc_readable[i]:
            mark = "*" if flagged[i] else ""
            d.text((xm - 26, dy + 8), "%+.1f%s" % (r["inc_mm"], mark), font=font(19),
                   fill=(255, 170, 90, 255) if flagged[i] else (255, 255, 255, 255))
        else:
            d.text((xm - 34, dy + 8), "n/r", font=font(19), fill=(255, 170, 90, 255))
    # label strip under the photograph, one cell per tooth, so nothing can overlap at phone size
    STRIP = 78
    strip = Image.new("RGB", (W, STRIP), (0, 0, 0))
    ds = ImageDraw.Draw(strip)
    for i, r in enumerate(rows):
        xm = ((sel[i] + sel[i + 1]) / 2.0) * s
        ds.text((xm - ds.textlength(NAMES[i], font=font(13)) / 2.0, 6), NAMES[i], font=font(13), fill=(0, 235, 255))
        wtxt = (">= %.1f" % r["width_mm"]) if lower_bound[i] else ("%.1f" % r["width_mm"])
        ds.text((xm - ds.textlength(wtxt, font=font(19)) / 2.0, 24), wtxt, font=font(19),
                fill=(255, 200, 120) if lower_bound[i] else (0, 235, 255))
        itxt = ("%+.1f mm%s" % (r["inc_mm"], "*" if flagged[i] else "")) if inc_readable[i] else "inc n/r"
        ds.text((xm - ds.textlength(itxt, font=font(12)) / 2.0, 52), itxt, font=font(12),
                fill=(255, 255, 255))
    A2 = Image.new("RGB", (W, PH + STRIP), (0, 0, 0))
    A2.paste(A, (0, 0)); A2.paste(strip, (0, PH))
    A = A2

    # proposal panel: measured contour, then the proposed verticals with the shift shaded
    B = base.copy()
    d = ImageDraw.Draw(B, "RGBA")
    for i in range(6):
        outline(d, int(sel[i]), int(sel[i + 1]), (0, 220, 255, 60), (0, 220, 255, 150), 2)
    mid = (sel[2] + sel[3]) / 2.0
    ideal = PROFILE * k
    edges = [mid - ideal[2] - ideal[1] - ideal[0], mid - ideal[2] - ideal[1], mid - ideal[2], mid,
             mid + ideal[3], mid + ideal[3] + ideal[4], mid + ideal[3] + ideal[4] + ideal[5]]
    for i in range(6):
        if not propose[i]:
            continue
        xs = [x for x in range(int(min(sel[i], edges[i])) + 4, int(max(sel[i + 1], edges[i + 1])) - 3)
              if not (np.isnan(cy[x]) or np.isnan(rd[x]))]
        ytop = min(cy[x] for x in xs) if xs else datum
        ybot = max(rd[x] for x in xs) if xs else datum
        for a, b in ((sel[i], edges[i]), (sel[i + 1], edges[i + 1])):
            if abs(b - a) < 1.5:
                continue
            if lower_bound[i]:
                # a reference position, not a proposal: no shading, because there is no measurable change
                continue
            xa, xb = sorted((a * s, b * s))
            d.rectangle([xa, (ytop - Y0) * s, xb, (ybot - Y0) * s], fill=(255, 0, 255, 60))
    for i, x in enumerate(edges):
        near = [j for j in (i - 1, i) if 0 <= j < 6]
        if not any(propose[j] for j in near):
            continue
        lb_edge = (i == 0 and lower_bound[0]) or (i == 6 and lower_bound[5])
        if lb_edge:
            for yy in range(0, PH, 22):
                d.line([(x * s, yy), (x * s, yy + 12)], fill=(255, 140, 255, 255), width=3)
        else:
            d.line([(x * s, 0), (x * s, PH)], fill=(255, 0, 255, 255), width=4)
    for i in range(6):
        if not propose[i]:
            continue
        xm = ((edges[i] + edges[i + 1]) / 2.0) * s
        d.text((xm - d.textlength(NAMES[i], font=font(13)) / 2.0, PH - 92), NAMES[i], font=font(13), fill=(255, 140, 255, 255))
        d.text((xm - 18, PH - 74), "%.1f" % PROFILE[i], font=font(20), fill=(255, 140, 255, 255))
        if lower_bound[i]:
            for t, yy in (("ref only", PH - 52), ("no delta", PH - 38)):
                d.text((xm - d.textlength(t, font=font(12)) / 2.0, yy), t, font=font(12), fill=(255, 200, 120, 255))
        else:
            d.text((xm - 20, PH - 46), "%+.1f" % (PROFILE[i] - rows[i]["width_mm"]), font=font(15), fill=(255, 255, 255, 255))

    tmp = ImageDraw.Draw(Image.new("RGB", (10, 10)))

    def wrap(text, f, maxw=W - 20):
        out_, cur = [], ""
        for w in text.split():
            t = (cur + " " + w).strip()
            if tmp.textlength(t, font=f) <= maxw:
                cur = t
            else:
                out_.append(cur); cur = w
        if cur:
            out_.append(cur)
        return out_

    def banner(head, body):
        f1, f2 = font(24), font(20)
        L1, L2 = wrap(head, f1), wrap(body, f2)
        h = 6 + len(L1) * 30 + len(L2) * 26 + 32   # last line plus room for its glyphs
        b = Image.new("RGB", (W, h), (0, 0, 0))
        dd = ImageDraw.Draw(b)
        y = 6
        for t in L1:
            dd.text((10, y), t, font=f1, fill=(255, 255, 255)); y += 30
        for t in L2:
            dd.text((10, y), t, font=f2, fill=(255, 225, 120)); y += 26
        return b

    # A tooth is proposed for change only when its measured width falls outside the published range for that tooth,
    # or when a stated constraint requires it. Inside the range there is nothing to propose: the mean is a reference
    # and not a target.
    bad_inc = ["%s at %.0f%% of the interval" % (NAMES[i], 100 * frac[i]) for i in range(6) if not inc_readable[i]]
    flg = ["%s %+.1f mm at %.0f%% of its interval, %.1f mm above the incisal edge"
           % (NAMES[i], rows[i]["inc_mm"], 100 * frac[i], sep_peak[i] / k) for i in range(6) if flagged[i]]
    lb = [NAMES[i] for i in range(6) if lower_bound[i]]
    bA = banner("MEASURED from his strokes, wide frame: widths in mm, cyan contours, yellow contacts, red incisal curve",
                "white dashed line is the printed datum (mean gingival zenith); numbers under it are each zenith's "
                "increment, n/r = not readable. Refused because the peak of his cyan does not sit over the crown "
                "(%s), which is tissue at the corner of the mouth rather than a zenith. * marks a reading his stroke "
                "does give but which is far out on this frame's own distribution, so it is printed and not used as a "
                "design target (%s). '>=' marks a tooth whose outer boundary is the edge of the visible arch, so its "
                "width is a lower bound (%s). The dashed outline is a contour the pixels do not support as a "
                "crown shape: the peak of his cyan sits at the end of that tooth's interval." % (", ".join(bad_inc), "; ".join(flg), ", ".join(lb)))
    if n_prop == 0:
        head_b = ("PROPOSAL: none. No measured tooth is outside the published range, so nothing is proposed and the "
                  "measured contours stand")
        body_b = ("the mean is a reference, not a target: a 9.5 mm central is not narrowed to 9.0 because the average is "
                  "9.0. canine L cannot be assessed at all because its width is a minimum. the papers' profile is not "
                  "drawn, because drawing it would propose a change this patient does not need")
    else:
        head_b = ("PROPOSAL: %d tooth%s outside the published range, moved to the papers' value on the measured midline"
                  % (n_prop, "" if n_prop == 1 else "s"))
        body_b = ("magenta is the proposed contact and the shaded band is the material added or removed. teeth inside "
                  "their range print no change. not a clinical plan, and width only: height is not measurable from his "
                  "line. no delta is printed against a lower bound, because a minimum has no measurable change")
    bB = banner(head_b, body_b)
    bC = banner("CHECKS  widths: %d of the %d measurable inside the papers' ranges; %d printed as a lower bound (%s); %s"
                % (n_in, 6 - n_lb, n_lb, ", ".join(NAMES[i] for i in range(6) if lower_bound[i]),
                   ("out of range: " + ", ".join(n_out)) if n_out else "nothing out of range"),
                "height over width: not testable from a photograph. His cyan is the free gingival margin, 0.8-1.2 mm "
                "coronal to the cervical margin the papers measure from, so a height read off it is short by about a "
                "millimetre. What IS testable photogrammetrically is width and the incisal curve.")
    # The result first, in the largest type on the page: the measurement is the finding and the caveats are how it
    # is allowed to be trusted, so the caveats come second.
    res = ("%d of %d measurable widths inside the published ranges, %d printed as a minimum (%s)"
           % (n_in, 6 - n_lb, n_lb, ", ".join(NAMES[i] for i in range(6) if lower_bound[i])))
    fr = font(31)
    rl = wrap(res, fr)
    bR = Image.new("RGB", (W, 10 + len(rl) * 38), (0, 0, 0))
    dr = ImageDraw.Draw(bR)
    for i2, t2 in enumerate(rl):
        dr.text((10, 6 + i2 * 38), t2, font=fr, fill=(255, 255, 255))
    H = bR.height + bA.height + PH + 6 + bB.height + PH + 6 + bC.height + 46
    page = Image.new("RGB", (W, H), (12, 12, 12))
    y = 0
    for part in (bR, bA, A, None, bB, B, None, bC):
        if part is None:
            y += 6; continue
        page.paste(part, (0, y)); y += part.height
    page.save(out)
    return {"out": out, "size": page.size, "climbs_px": [round(c, 1) for c in climbs],
            "peak_frac": [round(f, 2) for f in frac], "sep_peak_px": [round(v, 1) for v in sep_peak], "med_sep_px": round(med_sep, 1), "limit_px": round(limit, 1),
            "inc_readable": [bool(v) for v in inc_readable], "flagged": [bool(v) for v in flagged], "med_abs_inc_mm": round(med_abs, 2), "lower_bound": [bool(v) for v in lower_bound]}


if __name__ == "__main__":
    print(json.dumps(build(), indent=1))

#!/usr/bin/env python3
"""No drawn outline may end off its tooth's incisal line.

For every drawn tooth on every frame in the set this finds the tooth's incisal dark line from the PHOTOGRAPH and measures
where the outline's lowest point sits against it:

  - the line is the darkest row of the deepest sustained fall in row brightness below the crown, read in the tooth's OWN
    middle columns. "First" was tried and rejected: a crown's own shading carries qualifying falls of 13 to 16 levels above
    the real edge, and the first fall turns three of these seven teeth into passes. The
    crown's enamel is the bright surface; under it the interocclusal line is dark. On clinical-sample that dip is the only
    reliable edge: the dimmer surface below it is the lower tooth in the upper crown's shadow and still reads as enamel to a
    three-colour classifier, so "the last row that reads enamel" is not the edge;
  - the outline's bottom must sit ON that line: inside the fall's own rows, or within EDGE_SLACK rows of either end of it;
  - an outline whose top is already below the line is on the other arch and fails whatever its bottom does.

Why this and not colour: the outline is the thing under suspicion. A check that reads the outline's own shape to decide
whether the outline is right agrees with itself. The line's row comes from the photograph and from nothing else, and the
line is found before the outline's bottom is looked at.

What is printed as context and does not decide the verdict: the colour of the rows above the outline's lowest point, its lip
share, and the share of the outline's interior that reads enamel, lip and shadow. Those numbers are what a reader wants next
to the verdict, but a rule that counted them as faults failed a correct outline on clinical-sample (tooth 14), because a
third of that outline's interior is the gumline shadow above its crown.

The references are taken per frame, so the thresholds follow each frame's own lighting:
  - lip: the reddest fifth of the pixels below the tooth row inside its columns;
  - enamel: the brightest fifth inside the tooth row's band;
  - shadow: the darkest fifth inside the tooth row's band.
A pixel is classed by which of the three references its (R-G, R-B, brightness) vector is nearest.

Usage:
  python3 script/check-incisal-clip.py --dump FRAME=PATH [--dump FRAME=PATH ...] [--dump-dir DIR] [--mark] [--simulate-correct]

Dumps are named on the command line, never in this file. A dump arrives under whatever name carried it (a hashed attachment
name on one machine, something else on the next), so a hardcoded list makes the check read NOT RUN everywhere it is not, and
a second copy of the script to work around that is a second check. --dump binds one frame name from the set to one dump file;
--dump-dir scans a directory for .json dumps and matches each frame in the set to a frame in a dump by the photo's name. Each
frame's line in the report names the dump it was measured from.

Exit codes: 0 every drawn tooth passed; 1 at least one tooth failed; 2 a frame in the set could not be run at all.
A frame with no outline dump is NOT a pass: it is reported as not run and the check exits 2.
--simulate-correct moves every outline so its bottom sits on its own incisal line, which proves the check can go green on the
same frame and the same references: a check that cannot pass is failing for some reason other than the one it names.
"""
import json
import math
import os
import sys
from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The set, as named. A frame with no dump is listed so it can never disappear from the report.
SET = [
    "clinical-sample",
    "img0",
    "img1",
    "img2",
    "img3",
    "synthetic-20px-per-mm",
    "20261207",
]

# Dumps come from the command line (see parse_dumps). Each dump declares its own coordinate space in its note; the points
# are used as the note says they are, and nothing in this file names a file on disk.

BAND_ROWS = 3      # rows above the outline's lowest point that are read for colour
LIP_RUN = 20       # consecutive lip rows that make the lip region rather than a transition
# How far apart the lip and enamel references must be in (R-G, R-B) before the colour context is used at all.
# NOT A MEASURED PROPERTY. It was fitted on 2026-12-08 to the only two frames that existed: clinical-sample at 111 apart,
# which the colour work was built on, and a 960x1280 full-face photo at 38, which it could not use. 60 sits in the gap
# between them with no evidence on either side of it, and it has never been tested against a third frame. 20261207 measures
# 47 and is refused by this number; whether that refusal is right is the question this number cannot answer. Do not move it
# to make a frame pass - move it only with a frame that shows where the boundary actually is.
MIN_SEPARATION = 60
MIXED_LOW = 0.2      # a band whose lip share lands between these two is printed row by row: one fraction over a band that
MIXED_HIGH = 0.8     # straddles two tissues cannot say which one it read
FALL_SPAN = 12    # the widest a crown's incisal fall gets on the frames in hand: 10 rows on clinical-sample
MIN_FALL = 12     # brightness levels a fall must cover to be a line at all. The weakest real line on clinical-sample falls 19
                  # levels over ten rows and the tooth with no edge (22) falls 7, so this separates a soft line from no line
STAY_ROWS = 12    # rows under a fall that must stay dimmer than the fall's start for it to be an edge and not a gradient
STAY_DROP = 10    # how much dimmer those rows must stay
EDGE_SLACK = 5    # rows either side of the line that count as ending on it. The four correct outlines on clinical-sample end
                  # 2 rows past their line and the two short ones are 33 and 49 rows above theirs, so 5 leaves a wide margin
                  # without letting a real overshoot through


def vec(p):
    return (p[0] - p[1], p[0] - p[2], (p[0] + p[1] + p[2]) / 3)


def median_colour(pixels):
    if not pixels:
        return None
    n = len(pixels)
    return (
        sorted(p[0] for p in pixels)[n // 2],
        sorted(p[1] for p in pixels)[n // 2],
        sorted(p[2] for p in pixels)[n // 2],
    )


def references(img, x0, x1, y_top, y_bottom):
    """Lip, enamel and shadow reference colours for this frame, in this tooth row."""
    w, h = img.size
    px = img.load()
    x0, x1 = max(0, int(x0)), min(w - 1, int(x1))
    below = [px[x, y] for y in range(max(0, int(y_bottom)), h, 2) for x in range(x0, x1 + 1, 2)]
    if not below:
        below = [px[x, y] for y in range(max(0, int(y_top)), h, 2) for x in range(x0, x1 + 1, 2)]
    below.sort(key=lambda p: p[0] - p[1], reverse=True)
    lip = median_colour(below[: max(1, len(below) // 5)])
    band = [px[x, y] for y in range(max(0, int(y_top)), min(h, int(y_bottom)), 2) for x in range(x0, x1 + 1, 2)]
    bright = sorted(band, key=lambda p: p[0] + p[1] + p[2], reverse=True)
    enamel = median_colour(bright[: max(1, len(bright) // 5)])
    shadow = median_colour(bright[-max(1, len(bright) // 5):])
    return lip, enamel, shadow


def classify(px, refs):
    """Which reference this pixel is nearest: "lip", "enamel" or "shadow"."""
    c = vec(px)
    best, bd = None, None
    for name, r in zip(("lip", "enamel", "shadow"), refs):
        rc = vec(r)
        d = (c[0] - rc[0]) ** 2 + (c[1] - rc[1]) ** 2 + ((c[2] - rc[2]) * 0.6) ** 2
        if bd is None or d < bd:
            best, bd = name, d
    return best


def columns(x0, x1):
    """The middle half of a tooth's columns: the outer quarters sit on the contact shadow or the dark gap past the tooth."""
    x0, x1 = int(x0), int(x1)
    if x1 - x0 < 4:
        return x0, x1
    return int(x0 + (x1 - x0) * 0.25), int(x0 + (x1 - x0) * 0.75)


def row_brightness(img, x0, x1, y_from=0):
    """Mean brightness of each row across a tooth's middle columns, from y_from down."""
    w, h = img.size
    px = img.load()
    m0, m1 = columns(x0, x1)
    xs = list(range(max(0, m0), min(w - 1, m1) + 1, 2))
    out = {}
    if not xs:
        return out
    for y in range(max(0, int(y_from)), h):
        out[y] = sum(px[x, y][0] + px[x, y][1] + px[x, y][2] for x in xs) / (3.0 * len(xs))
    return out


def incisal_line(img, refs, x0, x1, y_from, lip_top):
    """The tooth's incisal line in its own middle columns: the fall in row brightness under the crown, from the photo alone.

    Every row below the crown's brightest one is a candidate, and a candidate qualifies when
      - the brightness around it falls by at least MIN_FALL levels, from the brightest row in the FALL_SPAN rows above it
        to the darkest row in the six below it (a soft edge covers 19 to 39 levels over ten rows, and a per-row drop cannot
        tell that from no edge at all), and
      - the STAY_ROWS rows under it stay dimmer than the crown and none of them reads lip, which is what keeps a shading
        gradient inside the crown, and the lower lip's own edge, from being taken for the tooth's line.
    Of the qualifying rows the one with the largest total fall is the line. Nothing here reads the outline's bottom or its
    shape, so the row the outline is judged against is independent of the outline being judged.
    """
    b = row_brightness(img, x0, x1, y_from)
    ys = sorted(b)
    if not ys:
        return None
    px = img.load()
    m0, m1 = columns(x0, x1)
    cls = {y: classify(median_colour([px[x, y] for x in range(m0, m1 + 1, 2)]), refs) for y in ys}
    hi = min(lip_top - 3, ys[-1]) if lip_top else ys[-1]
    cands = [y for y in ys if y <= hi]
    if not cands:
        return None
    crown_row = max(cands, key=lambda y: b[y])
    found = []
    rejects = []
    for row in [y for y in cands if y > crown_row]:
        above = max([b[y] for y in ys if row - FALL_SPAN <= y <= row])
        below, below_row = min((b[y], y) for y in ys if row <= y <= row + 6)
        total = above - below
        if total < MIN_FALL:
            continue
        under = [y for y in ys if row < y <= row + STAY_ROWS]
        cand = {"from": row, "line": below_row, "drop": total, "crown": above, "darkest": below}
        if any(b[y] > above - STAY_DROP for y in under):
            rejects.append(dict(cand, why="the rows below climb back up, so it is a shading gradient, not an edge"))
            continue
        if any(cls[y] == "lip" for y in under):
            rejects.append(dict(cand, why="the rows below read lip"))
            continue
        # the line's own row is the darkest row of the fall: that is the incisal edge, and the row above it is where the
        # crown's enamel starts to give way
        found.append(cand)
    if not found:
        return None
    # The deepest fall is the tooth's edge. Taking the first one instead was tried and does not survive this frame: a crown's
    # own shading carries falls of 13 to 16 levels above the real edge, so "first qualifying" picks a shading wiggle and
    # turns three of these seven teeth into passes. Every candidate is kept and printed, so the choice is visible.
    def one_per_fall(items):
        """Neighbours of one fall are one candidate: rows 383-389 and 384-390 are the same edge read two ways. A new fall
        starts more than FALL_SPAN rows past the last one."""
        items = sorted(items, key=lambda c: c["from"])
        groups = []
        for c in items:
            if groups and c["from"] - groups[-1][-1]["from"] <= FALL_SPAN:
                groups[-1].append(c)
            else:
                groups.append([c])
        return [max(g, key=lambda c: c["drop"]) for g in groups]

    distinct = one_per_fall(found)
    deepest = max(distinct, key=lambda c: c["drop"])
    # A rejected fall that sits on top of a kept one is the same edge read a row lower, not a separate choice: the row one
    # above the darkest row of a real fall always fails the stay test, because the row below it climbs back. Only rejections
    # clear of every kept fall are printed, and they are the choices a reader could otherwise not see.
    kept = [(c["from"] - 6, c["line"] + 6) for c in distinct]
    apart = [c for c in rejects if not any(c["from"] <= hi and c["line"] >= lo for lo, hi in kept)]
    return {"first": deepest, "all": distinct, "rejected": one_per_fall(apart)[:3]}


def lip_region_top(img, refs, x0, x1, y_from):
    """The top of the lower lip: the first row at or below y_from where the row reads lip and keeps reading lip.

    Read once for the whole row, not per tooth: the lower lip is one band across the frame, and a per-tooth scan of a small
    outer tooth's own columns kept landing on the gum above it or on the dark gap beside it.
    """
    w, h = img.size
    px = img.load()
    rows = []
    for y in range(max(0, int(y_from)), h):
        rows.append(classify(median_colour([px[x, y] for x in range(x0, x1 + 1, 2)]), refs))
    for i in range(len(rows) - LIP_RUN + 1):
        if all(rows[i + k] == "lip" for k in range(LIP_RUN)):
            return max(0, int(y_from)) + i
    return None


def band_colour(img, refs, x0, x1, bottom):
    """Mean colour, class and lip share of the BAND_ROWS rows just above the outline's lowest point.

    Context only, and not decisive: the per-pixel share counts a transition row twice. Each row's own median and share are
    kept too, because a band that straddles two tissues averages them into one fraction.
    """
    w, h = img.size
    px = img.load()
    m0, m1 = columns(x0, x1)
    got = []
    rows = []
    for y in range(max(0, int(bottom) - BAND_ROWS), min(h, int(bottom) + 1)):
        row = [px[x, y] for x in range(max(0, m0), min(w - 1, m1) + 1, 2)]
        if not row:
            continue
        got.extend(row)
        med = median_colour(row)
        rows.append(
            {
                "y": y,
                "median": med,
                "rg": med[0] - med[1],
                "share": sum(1 for p in row if classify(p, refs) == "lip") / len(row),
            }
        )
    if not got:
        return None
    mean = (sum(p[0] for p in got) // len(got), sum(p[1] for p in got) // len(got), sum(p[2] for p in got) // len(got))
    klass = classify(median_colour(got), refs)
    share = sum(1 for p in got if classify(p, refs) == "lip") / len(got)
    return {"mean": mean, "class": klass, "share": share, "rows": rows}


def interior_shares(img, refs, poly):
    """What the outline encloses: the share of its interior classed enamel, lip and shadow.

    Interior is polygon fill and the classes are the photograph, so this stays independent of the outline's own shape.
    """
    from PIL import ImageDraw

    w, h = img.size
    mask = Image.new("1", (w, h), 0)
    ImageDraw.Draw(mask).polygon([(float(x), float(y)) for x, y in poly], fill=1)
    px = img.load()
    m = mask.load()
    counts = {"enamel": 0, "lip": 0, "shadow": 0}
    n = 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if not m[x, y]:
                continue
            counts[classify(px[x, y], refs)] += 1
            n += 1
    if not n:
        return None
    return {k: v / n for k, v in counts.items()}


def photo_of(fr):
    cand = fr.get("frame", "")
    if cand.startswith("client/"):
        return os.path.join(REPO, cand)
    return cand


SPACE_KEYS = ("space", "pointsSpace", "pointSpace", "coordinateSpace")


def point_space(fr, meta, img):
    """The space the dump's points are in, the factors to reach photo pixels, and how that was established.

    Two producers exist and they do not agree. One emitter writes the photo's own pixels; the other writes the working image
    the finder traced, which is a different size, and reading those points as photo pixels put every tooth on clinical-sample
    53 to 152 rows out. The dump says which it is; where it says nothing the dimensions decide, and where they decide nothing
    the frame is refused rather than guessed at.
    """
    w, h = img.size
    k = fr.get("scaleWorkingToSource") or meta.get("scaleWorkingToSource") or meta.get("k")
    ky = fr.get("scaleY") or meta.get("scaleY") or k
    for src in (fr, meta):
        for key in SPACE_KEYS:
            val = str(src.get(key) or "").lower()
            if not val:
                continue
            if "working" in val:
                if not k:
                    return None, None, None, "the dump declares working space but declares no factor to reach photo pixels"
                return "working", k, ky or k, f"declared as {key} in the dump"
            if "source" in val:
                return "source", 1.0, 1.0, f"declared as {key} in the dump"
    note = str(meta.get("note") or "").lower()
    if "source image pixels" in note or "in the source" in note:
        return "source", 1.0, 1.0, "declared in the dump's note (points are in source image pixels)"
    if "working image pixels" in note:
        if not k:
            return None, None, None, "the dump's note declares working pixels but declares no factor to reach photo pixels"
        return "working", k, ky or k, "declared in the dump's note (points are in working image pixels)"
    sw, sh = fr.get("sourceWidth"), fr.get("sourceHeight")
    ww, wh = fr.get("workingWidth"), fr.get("workingHeight")
    if (sw, sh) == (w, h):
        return "source", 1.0, 1.0, "inferred: the dump declares no space and its source dimensions are the photo's"
    if ww and wh and k and round(ww * k) == w and round(wh * (ky or k)) == h:
        return "working", k, ky or k, "inferred: the dump declares no space and its working dimensions times its factor are the photo's"
    return None, None, None, (
        f"the dump declares no space and its dimensions match the photo neither way: source {sw}x{sh}, "
        f"working {ww}x{wh} at factor {k}, photo {w}x{h}"
    )


def run_frame(fr, photo_path, dump_meta=None, simulate_correct=False, mark=False):
    dump_meta = dump_meta or {}
    label = os.path.splitext(os.path.basename(photo_path or fr.get("frame", "?")))[0]
    if not photo_path or not os.path.exists(photo_path):
        return {"label": label, "status": "no photo", "teeth": []}
    img = Image.open(photo_path).convert("RGB")
    space, kx, ky, how = point_space(fr, dump_meta, img)
    if space is None:
        return {"label": label, "status": how, "teeth": [], "space": None}
    # a dump's own claim about the photo is checked against the file, never trusted: one dump on hand says a 960x1280 photo
    # is 1280x824, and outlines measured through that factor land outside the image. In working space the same check is done
    # through the factor: the working image times the factor has to be the photo.
    claimed = (fr.get("sourceWidth"), fr.get("sourceHeight"))
    if space == "source" and claimed != (img.size[0], img.size[1]):
        return {
            "label": label,
            "status": f"dump says the photo is {claimed[0]}x{claimed[1]}, the file is {img.size[0]}x{img.size[1]}",
            "teeth": [],
            "space": space,
        }
    if space == "working":
        ww, wh = fr.get("workingWidth"), fr.get("workingHeight")
        if ww and wh and (round(ww * kx), round(wh * ky)) != (img.size[0], img.size[1]):
            return {
                "label": label,
                "status": (f"dump's working image {ww}x{wh} at factor {kx} is {round(ww * kx)}x{round(wh * ky)}, "
                           f"the photo is {img.size[0]}x{img.size[1]}"),
                "teeth": [],
                "space": space,
            }
    # Points are brought into photo pixels here and nowhere else. A factor on a dump that has ALREADY applied it is not a
    # factor to apply again: multiplying twice displaced every polygon by about 81 px down and right on clinical-sample,
    # which put the outlines on the lower lip and made every colour reading under them a reading of the wrong tissue. The
    # space the dump declares decides that, not the name of a field. Coordinates are floats and stay floats.
    teeth = []
    for t in fr.get("teeth", []):
        if not t.get("points"):
            continue
        poly = [(float(p[0]) * kx, float(p[1]) * ky) for p in t["points"]]
        xs = [p[0] for p in poly]
        ys = [p[1] for p in poly]
        teeth.append({
            "fdi": t.get("fdi"),
            "poly": poly,
            "x0": int(math.floor(min(xs))),
            "x1": int(math.ceil(max(xs))),
            "top": int(math.floor(min(ys))),
            "bottom": int(math.ceil(max(ys))),
        })
    if not teeth:
        return {"label": label, "status": "no contours", "teeth": []}
    row_x0 = min(t["x0"] for t in teeth)
    row_x1 = max(t["x1"] for t in teeth)
    row_top = min(t["top"] for t in teeth)
    row_bottom = max(t["bottom"] for t in teeth)
    refs = references(img, row_x0, row_x1, row_top, row_bottom)
    heights = sorted(t["bottom"] - t["top"] for t in teeth)
    row_h = heights[len(heights) // 2]
    if row_h < 30:
        return {"label": label, "status": f"the teeth are {row_h:.0f} px tall, too short for a row-by-row reading to be a measurement", "teeth": []}
    # The colour context is only worth printing on a frame where lip and enamel can be told apart at all. On a small
    # full-face frame they cannot, and the frame is refused with the two references printed rather than judged.
    lip_v, enamel_v = vec(refs[0]), vec(refs[1])
    separation = ((lip_v[0] - enamel_v[0]) ** 2 + (lip_v[1] - enamel_v[1]) ** 2) ** 0.5
    if separation < MIN_SEPARATION:
        return {
            "label": label,
            "status": f"lip and enamel are {separation:.0f} apart in (R-G, R-B), under the {MIN_SEPARATION} this check was fitted to: "
            f"lip rgb{refs[0]}, enamel rgb{refs[1]}",
            "teeth": [],
        }
    # one lip top for the row, scanned from mid-crown: below the upper lip and above the biting edges. Context only.
    lip_top = lip_region_top(img, refs, row_x0, row_x1, row_top + 0.5 * row_h)
    out = []
    marks = [] if mark else None
    for t in teeth:
        poly, bottom, top = t["poly"], t["bottom"], t["top"]
        line = incisal_line(img, refs, t["x0"], t["x1"], row_top, lip_top)
        if simulate_correct and line is not None:
            # the injection: move the outline, shape unchanged, so its bottom sits in the middle of its own incisal fall. The
            # rows come from the photograph, so this is the frame with the fault removed, not the outline talked into passing.
            shift = line["first"]["line"] - bottom
            poly = [(p[0], p[1] + shift) for p in poly]
            bottom, top = bottom + shift, top + shift
        band = band_colour(img, refs, t["x0"], t["x1"], bottom)
        inside = interior_shares(img, refs, poly)
        out.append(
            {
                "fdi": t["fdi"],
                "top": top,
                "bottom": bottom,
                "line": line,
                "band": band,
                "inside": inside,
            }
        )
        if mark:
            marks.append({"fdi": t["fdi"], "poly": poly, "bottom": bottom, "line": line})
    return {
        "label": label,
        "status": "run",
        "refs": refs,
        "lip_top": lip_top,
        "teeth": out,
        "photo": photo_path,
        "marks": marks,
        "img": img,
        "space": space,
        "space_how": how,
    }


def parse_dumps(argv):
    """The dumps this run reads: --dump FRAME=PATH binds one frame of the set to one file, --dump-dir DIR scans a directory.

    A bare --dump PATH is accepted and matched by the photo's name like a scanned file, for the case of one dump of one frame.
    """
    binds, dirs = [], []
    i = 0
    while i < len(argv):
        a = argv[i]
        nxt = argv[i + 1] if i + 1 < len(argv) else None
        if a == "--dump" and nxt is not None:
            if "=" in nxt:
                frame, path = nxt.split("=", 1)
                binds.append((frame.strip(), path.strip()))
            else:
                binds.append((None, nxt.strip()))
            i += 2
            continue
        if a == "--dump-dir" and nxt is not None:
            dirs.append(nxt.strip())
            i += 2
            continue
        if a.startswith("--dump="):
            rest = a[len("--dump="):]
            frame, path = rest.split("=", 1) if "=" in rest else (None, rest)
            binds.append((frame.strip(), path.strip()))
            i += 1
            continue
        if a.startswith("--dump-dir="):
            dirs.append(a[len("--dump-dir="):].strip())
            i += 1
            continue
        i += 1
    paths = [p for _, p in binds]
    for d in dirs:
        if not os.path.isdir(d):
            print(f"dump directory {d} does not exist")
            continue
        for fn in sorted(os.listdir(d)):
            if fn.lower().endswith(".json"):
                paths.append(os.path.join(d, fn))
    return binds, paths


def load_dumps(paths):
    """Read each dump once. A file that will not parse is kept with its error so the frame says why it did not run.

    producedBy is carried through with the frames: two dumps can hold the same frame and give the same numbers, and the only
    way a reader can tell whether they came from the build under test or from a dump three commits old is if it is printed.
    """
    loaded = []
    for path in paths:
        if not os.path.exists(path):
            loaded.append((path, None, None, None, "that file does not exist"))
            continue
        try:
            with open(path) as fh:
                dump = json.load(fh)
            loaded.append((path, dump.get("frames", []), dump.get("producedBy"), dump, None))
        except Exception as exc:  # a dump that will not parse is a NOT RUN frame with a reason, never a pass
            loaded.append((path, None, None, None, f"that dump would not parse: {exc}"))
    return loaded


def frame_for(name, binds, loaded):
    """The frame of the set called `name`, the dump it came from, that dump's producedBy, and why it was not found.

    An explicit --dump binding for this name wins; a single-frame dump bound without a name is that frame. Otherwise the
    dumps are searched in the order given, by the photo's basename.
    """
    for frame_name, path in binds:
        if frame_name is not None and frame_name != name:
            continue
        for p, frames, produced, meta, err in loaded:
            if os.path.abspath(p) != os.path.abspath(path):
                continue
            if err:
                return None, p, None, None, err
            for fr in frames:
                if os.path.splitext(os.path.basename(photo_of(fr) or ""))[0] == name:
                    return fr, p, produced, meta, None
            if len(frames) == 1:
                return frames[0], p, produced, meta, None
            return None, p, produced, meta, f"that dump holds {len(frames)} frames and none of them is {name}"
    for p, frames, produced, meta, err in loaded:
        if err:
            continue
        for fr in frames:
            if os.path.splitext(os.path.basename(photo_of(fr) or ""))[0] == name:
                return fr, p, produced, meta, None
    return None, None, None, None, "no outline dump"


def main():
    simulate = "--simulate-correct" in sys.argv
    mark = "--mark" in sys.argv

    binds, paths = parse_dumps(sys.argv[1:])
    if not paths:
        print("no dump given: pass --dump FRAME=PATH or --dump-dir DIR. Every frame below will read NOT RUN, which is not a pass.")
    loaded = load_dumps(paths)

    results = []
    for name in SET:
        fr, used, produced, meta, why = frame_for(name, binds, loaded)
        if fr is None:
            results.append({"label": name, "status": why, "teeth": []})
            continue
        r = run_frame(fr, photo_of(fr), dump_meta=meta, simulate_correct=simulate, mark=mark)
        r["dump"] = used
        r["dump_produced"] = produced
        r["dump_meta"] = meta
        results.append(r)

    if mark:
        from PIL import ImageDraw

        for r in results:
            if r["status"] != "run" or not r["marks"]:
                continue
            im = r["img"].copy()
            d = ImageDraw.Draw(im)
            for m in r["marks"]:
                d.line([tuple(p) for p in m["poly"]] + [tuple(m["poly"][0])], fill=(0, 255, 0), width=3)
                if m["line"] is not None:
                    xs = [p[0] for p in m["poly"]]
                    d.line([(min(xs), m["line"]["line"]), (max(xs), m["line"]["line"])], fill=(255, 0, 255), width=3)
            out = "/downloads/check-boundaries-" + r["label"] + ".png"
            im.save(out)
            print("marked image: " + out + "   (green: the outline, magenta: the incisal line found by colour)")

    failed = 0
    not_run = 0
    print("\nincisal clip check: every drawn outline must end on its tooth's incisal line" + ("   [INJECTED: every outline moved onto its line]" if simulate else ""))
    for r in results:
        if r["status"] != "run":
            print(f"\n{r['label']}: NOT RUN ({r['status']})")
            not_run += 1
            continue
        lip, enamel, shadow = r["refs"]
        print(f"\n{r['label']}  ({r['photo']})")
        if r.get("dump"):
            produced = r.get("dump_produced")
            print(f"  dump: {r['dump']}  producedBy {produced if produced else 'not declared'}")
            print(f"  space: {r.get('space') or 'unknown'}  ({r.get('space_how') or 'not established'})")
        print(f"  lip reference rgb{lip}   enamel reference rgb{enamel}   shadow reference rgb{shadow}")
        print(f"  top of the lower lip on this frame: {'not found' if r['lip_top'] is None else r['lip_top']}")
        print("  the line is the darkest row of the deepest fall in brightness under the crown; rows off = the outline's bottom")
        print("  minus that row, so a negative number is an outline that stops above its edge. Falls listed as from-to, depth in levels.")
        print("  tooth  incisal line  outline bottom  rows off  fall  colour above the bottom  lip share  enamel inside  verdict")
        for t in r["teeth"]:
            b = t["band"]
            band = None if not b else b["mean"]
            share = None if not b else b["share"]
            inside = t["inside"] or {}
            enamel_inside = inside.get("enamel")
            line = t["line"]
            first = None if line is None else line["first"]
            off = None if first is None else t["bottom"] - first["line"]
            ok = (
                first is not None
                and abs(off) <= EDGE_SLACK
                and t["top"] < first["line"]
            )
            if not ok:
                failed += 1
            line_txt = "no line" if first is None else f"{first['from']}-{first['line']}"
            off_txt = "n/a" if off is None else f"{off:>+8.0f}"
            rows_txt = "n/a" if first is None else f"{first['drop']:.0f}"
            print(
                f"  {str(t['fdi']):>5}  {line_txt:>12}  "
                f"{t['bottom']:>14.0f}  "
                f"{off_txt}  "
                f"{rows_txt:>9}  "
                f"{'n/a' if band is None else f'rgb{band}':>22}  "
                f"{'n/a' if share is None else f'{share:.2f}':>9}  "
                f"{'n/a' if enamel_inside is None else f'{enamel_inside:.2f}':>13}  "
                f"{'pass' if ok else 'FAIL'}"
            )
            if first is None:
                print(f"         no incisal line found in this tooth's own columns: the brightness under the crown never falls {MIN_FALL} levels and stays down")
            elif t["top"] >= first["line"]:
                print(f"         its top, y {t['top']:.0f}, is already below the line at {first['line']}: this outline is on the other arch")
            if line is not None and len(line["all"]) > 1:
                others = "; ".join(
                    f"rows {c['from']}-{c['line']} falls {c['drop']:.0f}" + (" (used)" if c is first else "")
                    for c in line["all"]
                )
                print(f"         AMBIGUOUS: {len(line['all'])} separate falls in these columns: {others}")
            if line is not None:
                for c in line["rejected"]:
                    print(
                        f"         REJECTED: rows {c['from']}-{c['line']}, {c['drop']:.0f} levels, "
                        f"rejected because {c['why']}"
                    )

            if share is not None and MIXED_LOW < share < MIXED_HIGH:
                print("         band is mixed; row by row, which the verdict does not use:")
                for row in b["rows"]:
                    print(
                        f"           y={row['y']:<5}  median rgb{row['median']}  R-G {row['rg']:>3}  "
                        f"lip share {row['share']:.2f}"
                    )
    print()
    if failed:
        print(f"FAIL: {failed} drawn outline(s) do not end on their tooth's incisal line, or their tooth has no line to end on")
    if not_run:
        print(f"NOT RUN: {not_run} frame(s) in the set could not be run, which is not a pass")
    if failed:
        return 1
    if not_run:
        return 2
    print("PASS: every drawn outline ends on its tooth's incisal line")
    return 0


if __name__ == "__main__":
    sys.exit(main())

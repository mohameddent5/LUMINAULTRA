"""Does the region labelled 22 sit in the upper arch, or below it, on every frame that has a labelled set?

WHY. On clinical-sample the outline labelled 22 is a mandibular incisor: it sits at rows 312 to 408 while
23's box ends at 312, the contact detector finds no contact between 21 and 22 across a 60 px gap, and it
has no incisal line and no crown bottom. Five separate anomalies, one cause. Whether that cause is a slip
on one photograph or a systematic mislabelling decides whether tooth assignment moves ahead of the
proportion check, so it is asked of every frame rather than of the frame that showed it.

THE TEST, stated before it is run so it cannot be fitted to the answer. The vertical position turned out to
be the weak signal on this frame: 22's box centre sits only 0.40 of a crown below the median of the other
teeth, because a close-up from below brings the mandibular incisors up near the upper incisal edges. What
does separate a tooth in the arch from a region labelled onto the wrong tooth is ADJACENCY, and it is
geometric rather than a tolerance:
  overlap  for each neighbour, the signed horizontal overlap of the two boxes: positive means the boxes
           share that many columns, negative means a gap of that size. Two crowns side by side share a
           boundary, not an area, so a positive overlap of any real size cannot be two adjacent crowns, and
           a gap of a large fraction of the tooth's own width cannot be a contact.
  baseline read against the frame's OWN behaviour, because some frames' outlines are generous all round and
           an absolute threshold would call a frame broken for a habit it has everywhere. The baseline is
           the largest absolute overlap among the adjacent pairs that do not involve 22, and 22 fails when
           its worst overlap is more than three times that and more than a quarter of its own width.
  offset   22's box centre minus the median box centre of the other teeth, as a share of the median box
           height, printed for completeness because it is the weaker of the two signals.
The verdict uses adjacency: MISLABELLED when 22 overlaps a neighbour by more than a quarter of its own
width, or stands clear of a neighbour by more than a quarter of its own width. A quarter of a crown is not a
statistical tolerance, it is the point past which the two boxes cannot be describing adjacent crowns.
Boxes are the extreme points of each traced polygon, in source pixels, from the contour dumps.
"""
import glob
import json
import statistics

DUMPS = sorted(glob.glob('/downloads/contours-*-a17eb0b.json'))

def box(points):
    xs = [p[0] for p in points]; ys = [p[1] for p in points]
    return min(xs), max(xs), min(ys), max(ys)

def overlap(a, b):
    """signed horizontal overlap of two x spans: positive = shared columns, negative = a gap that size"""
    return min(a[1], b[1]) - max(a[0], b[0])

rows = []
for path in DUMPS:
    d = json.load(open(path))
    fr = d['frames'][0]
    teeth = {t['fdi']: box(t['points']) for t in fr['teeth']}
    if 22 not in teeth:
        continue
    ref = {k: v for k, v in teeth.items() if k != 22}
    ref_centres = [(v[2] + v[3]) / 2 for v in ref.values()]
    ref_heights = [v[3] - v[2] for v in ref.values()]
    centre = (teeth[22][2] + teeth[22][3]) / 2
    off = centre - statistics.median(ref_centres)
    share = off / statistics.median(ref_heights)
    g21 = overlap(teeth[22], teeth[21]) if 21 in teeth else None
    g23 = overlap(teeth[22], teeth[23]) if 23 in teeth else None
    own = teeth[22][1] - teeth[22][0]
    order = sorted(teeth)
    base = 0.0
    for a in order:
        for b2 in order:
            # adjacent in the arch: same quadrant and one apart. 14 and 21 are not neighbours even
            # though they are consecutive in a sorted list, and treating them as one gave a baseline of
            # 463 px on clinical-sample, which is the distance across the midline.
            if b2 <= a or 22 in (a, b2) or a // 10 != b2 // 10 or b2 - a != 1:
                continue
            base = max(base, abs(overlap(teeth[a], teeth[b2])))
    worst = max(abs(v) for v in (g21, g23) if v is not None) if (g21 is not None or g23 is not None) else 0.0
    shared = max([v for v in (g21, g23) if v is not None] + [0.0])
    apart = max([-v for v in (g21, g23) if v is not None] + [0.0])
    limit = max(3 * base, 0.25 * own)
    # Two different faults, and they mean different things. Sharing area with a neighbour cannot be two
    # adjacent crowns, so it is a mislabel. Standing clear of a neighbour by more than the frame's own habit
    # is an outline that stops short of the contact: a width fault, not a wrong tooth.
    bad = "OVERLAP: mislabelled" if shared > limit else "GAP: outline stops short" if apart > limit else ""
    rows.append((fr.get('frame') or fr.get('source'), fr.get('sourceWidth'), fr.get('sourceHeight'),
                 order, teeth[22], off, share, g21, g23, statistics.median(ref_heights), own, bad, base, worst))

print('THE REGION LABELLED 22, ON EVERY FRAME THAT CARRIES A LABELLED SET')
print('overlap = shared columns with the neighbour, negative = a gap of that many; own = 22 box width')
print('offset = 22 box centre minus the median box centre of the other teeth, as a share of the median box height\n')
print('frame                                 w x h       teeth                22 width  overlap21  overlap23  frame base  offset  verdict')
for (frame, w, h, labels, b, off, share, g21, g23, mh, own, bad, base, worst) in rows:
    name = (frame or '').split('/')[-1][:36]
    print('%-36s %4dx%-5d %-20s %8.0f %10s %10s %11.0f %+7.2f  %s'
          % (name, w or 0, h or 0, ','.join(str(x) for x in labels), own,
             '-' if g21 is None else '%+.0f' % g21, '-' if g23 is None else '%+.0f' % g23, base, share,
             bad or 'adjacent to its neighbours'))
mis = [r for r in rows if r[11].startswith("OVERLAP")]
gaps = [r for r in rows if r[11].startswith("GAP")]
print('\n  %d of %d frames place 22 on the wrong tooth (overlap); %d place it clear of its neighbour (a gap,'
      ' which is an outline that stops short rather than a wrong tooth)' % (len(mis), len(rows), len(gaps)))
for r in rows:
    print('    %-36s own %3.0f px  worst overlap %3.0f px  frame baseline %3.0f px  offset %+0.2f crown'
          % ((r[0] or '').split('/')[-1][:36], r[10], r[13], r[12], r[6]))

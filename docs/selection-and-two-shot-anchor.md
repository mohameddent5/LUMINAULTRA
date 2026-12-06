# Selection, quantified and dropped. The wide frame cannot anchor two-shot.

## Selection: one smear, not two clusters

For every one of his contacts that the chain holds nothing within 12 px of, the distance from his contact to
the nearest shadow peak, in 4 px bins. Distances are in native pixels; his strokes are 19 to 21 px wide.

    frame                     missed  bins 12-16 16-20 20-24 24-28 28-32 32-36 36-40 40-60  60+
    smile_annotated             3      2      0     0     0     0     0     0     0      1
    smile3_annotated           13      2      1     3     0     1     1     1     3      1
    smile2_annotated            4      0      0     0     2     0     0     1     0      1
    20261206_045504            16      2      1     1     2     3     1     1     1      4

Raw distances: smile_annotated 8.5, 13.0, 15.0; smile3 8.0, 13.0, 14.0, 19.0, 22.0, 22.2, 22.5, 28.0, 33.0,
36.0, 44.0, 50.2, 52.5; smile2 3.5, 25.0, 25.2, 39.5; 20261206 3.5, 6.5, 7.5, 9.0, 13.0, 13.2, 18.0, 22.0,
24.0, 26.5, 28.0, 29.5, 31.5, 33.5, 37.5, 40.5.

It is one smear from 3.5 to 52.5 px with every bin populated on the two frames that have enough misses to
say anything. There is no clean near cluster and no clean far cluster, so the near population cannot be
separated from ours by a threshold. Selection is not a fixable gate and it is dropped for good.

One thing worth keeping from it: a handful of cases (4 of 16 on the wide frame, 1 of 4 on smile2, 1 of 3 on
smile_annotated) have a peak within 10 px of his contact, which is inside half his own stroke width, while
the chain keeps a contact more than 12 px away. Those are positional errors by the spacing regularity term,
not missing signal, and they are counted as his-hand noise at his tolerance rather than ours.

## Two-shot: the wide frame has no anchor

The four things the wide frame had to supply on 20261206_045504, measured:

    face mesh fires          no, in any rotation: none as shot, none at 90 cw, none at 90 ccw,
                             at detection confidence 0.5 and at 0.3
    lips aperture            refused. A red lip region is found (5.4 percent of frame) but the only
                             enclosed opening is 160x212 px, aspect 0.75, "taller than it is wide:
                             that is not a mouth opening". Rotated it reports aspect 1.32 and refuses
                             too, with the same wording (the wording is wrong for that case; the
                             refusal is not)
    central contact and canines inside the aperture
                             cannot be asked: the aperture sits at rows 1004-1216 while the crown
                             band is at 1875-2242, so the aperture is 660 px from the teeth it was
                             meant to frame. Chain contacts and his contacts are in the band, not
                             in the aperture
    implied px per mm        not derivable. No paper in our table gives an intercommissural width, and
                             the aperture is not over the teeth anyway

So two-shot as specified has no anchor on this frame: no face, no valid aperture, and nothing placed inside
one. Building the transfer on it would be building on an assumption the frame refuses.

What the wide frame does give is the crown row and a chain of contacts from the tooth-colour route (band
1875-2242, 12 contacts), which is the same route that holds the plate at 3 of 3. If two-shot is to continue,
the wide frame's scale has to come from the papers' canine-to-canine range (44 to 52 mm over six anteriors)
held against canines placed in the wide frame, not from the lips.

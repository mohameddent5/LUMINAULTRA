# What a millimetre claim costs: scale, pixel noise, and the boundary

Measured on `image-d5f5ea88`, the one frame in the set with a ruler in it, and on the nine clean frames. Nothing here is
an assumption about camera geometry; the ruler gives the scale directly.

## 1. Pixels per millimetre on the ruler frame

The millimetre ticks are legible on the blue plastic ruler. A lattice is fitted to the tick comb (rows y 702-706,
x 120-660: the pitch and phase that maximise the image's vertical detail at lattice positions) and gives **21.34 px per
tick**, the same value in each of the three rows fitted. Cross-checks: the printed "10" and "20" sit about ten ticks
apart, and the comb of fine ticks ends at the "10" label after nine intervals.

**21.3 +/- 1.1 px/mm, i.e. 0.047 mm per pixel.** The error:
- statistical: peak offset sd 1.86 px over 42 ticks gives 0.29 px on the pitch, 1.4%;
- tilt and perspective: the pitch fitted in the left, middle and right thirds spans 18.3 to 20.0 px in the number row,
  about 5%, and the ruler's slope through the frame is not corrected;
- the assumption that one tick is one millimetre, cross-checked above.

This is a length scale only. It gives no tooth width without a tooth contour, and this frame refuses the six-tooth read.

## 2. The arithmetic

From the kit's section D (`required_px_per_mm = k sqrt2 sigma / tol`, `achievable_tolerance_mm = k sqrt2 sigma / ppm`,
k = 1.96 for 95%).

Sigma actually measured: **1.41 px**, the median contour-to-edge distance over the 21 tooth contours on the four marked
frames where the contour landed on the user's ink edge (most are exactly 1 px). That is the instrument's noise floor, a
lower bound.

| at 21.3 px/mm | 95% tolerance |
| --- | --- |
| pixel noise, sigma 1.41 px | **0.18 mm** |
| scale, +/-5% on an 8 mm crown | **0.4 mm** |
| boundary, sigma 24 px on the clean frames (range 19-48) | **0.9 to 2.3 mm** |

Required resolution at sigma 1.41 px: 0.5 mm needs 7.8 px/mm, 0.2 mm needs 19.6, 0.1 mm needs 39.2, 0.05 mm needs 78.4.

## 3. The answer, in one place

Resolution is not the binding constraint: 21.3 px/mm already supports 0.18 mm from pixel noise. The scale error is twice
that, and the boundary error is ten times it. **The camera is close to good enough; the boundary finder is not.** For
pixel noise alone to reach 0.1 mm the canine-to-canine arch (about 45 mm) would have to fill roughly 1,770 px across,
against about 960 px in the ruler frame, so 1.8x closer or a crop of the anterior arch - and at 39 px/mm the measured
24 px boundary error would still be 0.6 mm.

Today's honest figure for a drawn line on these frames: about +/-0.5 mm at best (pixel noise plus scale), +/-2 mm in
practice (boundary). Not a measurement a dentist should accept as one.

## 4. Rerunning it

`python3` on the frame, fit the lattice in rows y 702-706 over x 120-660, and take the pitch; the sigma comes from
`script/edge-support.mjs`'s `medianPx` on frames where `within3` is high (0.4 or better), which is where a contour has
actually landed on an edge. Do not take sigma from a frame where the contour misses: there the error is a wrong boundary,
not noise, and mixing the two makes both numbers meaningless.

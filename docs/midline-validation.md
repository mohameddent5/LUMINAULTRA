# The drawn dental midline as a validation frame (one frame only)

smile_annotated-e08a287e.jpg, drawn file image-d19d9f67.jpg (1280x960 = the native frame at 1.728125 in both
axes, verified by overlay: r 0.9992 on non-overlay pixels, mean absolute difference 1.70).

## His stroke, measured from the green pixels

161 green pixels, drawn y 423 to 536, so native y 731 to 926: the stroke covers the crowns and nothing above
the gingival margin. Least squares in the drawn file x = -0.0573 y + 553.76 (3.28 degrees from vertical);
converted, native x = -0.05734 y + 956.96.

The native slope quoted to me as -0.09695 does not match the two endpoints in the same message, which give
(899.5 - 922.8) / (999 - 572) = -0.0546, nor this fit at -0.0573. Endpoints and fit agree to 0.003; the
-0.09695 is a conversion slip and is not used.

## Our axis against it

Axis definition (settled): the dental midline is the central contact carried along the arch axis. Implemented
as the perpendicular to the incisal plane at the central contact. Incisal plane from the red stroke over 904
columns, y = 0.0589 x + 836.0 (3.37 degrees); central contact from the chain at x 899 against his blue peak
at 903.7.

Perpendicular distance, this frame only:

    incisal edge      y 953    ours  888.4   his  902.3   13.9 px   (extrapolated)
    mid-crown         y 773    ours  899.0   his  912.6   13.6 px
    gingival margin   y 594    ours  909.6   his  922.9   13.3 px   (extrapolated)

The stroke spans native y 731 to 926, so the incisal-edge and gingival-margin figures are extrapolations of his
line beyond where he drew it and are labelled as such. Over the span he did draw, the two lines are parallel
to 0.09 degrees and offset a constant 13.5 px. A constant offset across all three heights is a translation,
not a tilt, so nothing in this frame asks for a tilt term to be tuned; the offset is a bias to be measured on
more frames before it is corrected.

## Is the 3.2 degree tilt his hand or the photograph

Three independent structures, all measured on the same frame:

    his green line        3.28 deg
    incisal plane (red)   3.37 deg   n = 904 columns
    gingival plane (cyan) 2.95 deg   n = 959 columns

Same sign, agreeing within 0.4 degrees. The tilt is the photograph, not his hand, so the axis needs a tilt
term and that term comes from the incisal plane (geometry), never from his stroke. The contact-pair route
(midpoints of symmetric contact pairs) could not be run: the chain holds no symmetric pairs within 6 px on
this frame, which is a statement about the chain being incomplete, not about the arch.

## Status

Validation frame only. One drawn midline sets a tolerance of about 14 px on one frame and licenses no tuning.
It is not a training label and it is not added to any scoring set.

# DSD arch measurement

Reads a smile photograph and returns crown width/height ratios for 11, 12, 13,
21, 22, 23, or refuses.

## Run it

    pip install numpy scipy pillow mediapipe
    # face landmarker model, 3.7 MB:
    curl -L -o /tmp/flm.task https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
    python3 reg8.py

Put your photo filenames one per line in photos.txt. reg8.py prints one line per
photo: PASS or fail:<reason>, then the six ratios.

## How it works

1. Mouth located from the mediapipe inner-lip ring. Teeth cannot be outside the
   mouth opening, which is a hard constraint that stops bibs, walls and cheeks
   being read as teeth.
2. Tooth mask inside that polygon by brightness and saturation.
3. Band: per column, the gingival margin y and the incisal edge y.
4. Arch fit (fit_arch.py): one gum curve, one incisal curve, a midline, a scale,
   and Preston's maxillary proportions between central, lateral and canine
   (8.5 : 6.5 : 7.6 mm normalised to the central). Nine parameters fitted to
   several hundred edge observations.
5. Refusal gate: all six ratios must land between 0.50 and 1.05, and the scale
   must be consistent with the band width. Anything else prints a reason instead
   of a number.

## Where it stands

- 12 of 20 photographs measure with all six teeth anatomically sound, on the set
  the method was developed against.
- Split ten and ten and held half back: 8 of 10 tuned, 5 of 10 held out.
- One untouched photograph that previously failed now measures correctly after
  the mediapipe fix.

Read AUTO_LABEL_NOTES.md before changing anything. It records four bugs that were
all the same shape, a term silently contributing nothing, plus two fixes that
looked sensible and made the score worse.

## Known gaps

- Portrait frames and close-ups with no detectable face fall back to a colour
  path that grabs the whole frame.
- Orthodontic brackets punch holes in the mask, making the band jagged.
- Photos where the lip covers the cervical third cannot give a crown height.

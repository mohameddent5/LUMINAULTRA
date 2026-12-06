# Annotation label format (lumina-annotation-v1)

The first two entries are his own hand annotations of his own photographs, drawn in the convention
the plates already use: cyan along the cervical, red along the incisal, blue or black vertical
strokes at the contacts, one closed contour per tooth.

## Where they live

Photographs and their labels are private and are **not** in this repository: the images and the
label files sit in `/downloads/labels/<image-stem>.label.json` on the build machine. This file is
the format, and it is versioned so the set can grow without reconstructing anything.

## Format

    {
      "format": "lumina-annotation-v1",
      "source": "<image file name>",
      "annotator": "user",
      "convention": {"cervical": "cyan", "incisal": "red", "contacts": "blue or black vertical stroke"},
      "teeth": [
        {"index": 1,
         "span_px": [x0, x1],          # between two of his contact strokes
         "width_px": 133.5,
         "height_px": 133.0,           # his cyan to his red at the tooth's mid-column
         "contour_px": [[x, y], ...],  # his closed contour, his cyan then his red back
         "class": 1,                    # 1 central, 2 lateral, 3 canine, by width; null if unassigned
         "h_over_w": 0.996,
         "paper_h_over_w": 1.127,       # Abdulkarim 2025 height over width for that class
         "h_over_w_vs_paper": -0.131,
         "paper_h_mm": 9.67,
         "paper_h_sd_mm": 1.09}
      ]
    }

A tooth is the interval between two adjacent contact strokes, never the span between them: that is
the rule the plates established and his annotation follows it.

A tooth whose line could not be read is left out of `teeth` and is named in the scorer's `unread`
block rather than filled in, because a filled-in contour is a contour he did not draw.

## What the scorer reads, and what it cannot

`script/annotation_reader.py` reads his palette. His crimson is median RGB (195, 72, 75), which the
chain's own red test rejects (it requires green and blue under 60), so the reader carries its own
looser red test with `R - G > 80`, measured: at `R - G > 45` it also picks up skin and the "incisal
line" comes out at rows 332-767 on a frame whose incisal line is at 578-658.

`script/score_annotation.py` scores the chain against a label: his contact strokes against the
finder's proposed contacts, his crown height against the paper's height over width, and the chain's
own refusal on the same frame. Nothing in either script changes the measurement chain.

# Mask review page

A read-only review queue for the machine-segmented LuminaUltra frames. Read-only. One HTML
page, one small Python server, no framework, no build step, no auth.

## What it is for

The machine masks on the `teeth` table sometimes leak far outside the box the detector drew.
`v_review_queue` orders every tooth worst-first, so a reviewer's first five minutes are the
teeth that overshoot their box by the most, with a 56 px tooth and a 226 px tooth made
comparable by dividing the overshoot by the box diagonal. The page shows the photograph at
full resolution with each machine polygon drawn in original photo pixel coordinates and
labelled with slot, FDI, confidence and severity.

## Running it

    pip install psycopg2-binary pillow
    python3 server.py --dsn-file /path/to/secret --port 8765

Then open http://127.0.0.1:8765/ (or ?frame=1032&slot=23 to jump straight to a tooth).

Data comes from Neon: `v_review_queue` for the ordered list, `frames`/`teeth` for the
geometry. Polygons are drawn in original photo pixel coordinates: the SVG viewBox is set
to the image's natural width and height, so a polygon point of (1592.9, 891.5) lands at
that exact pixel of the 1596x896 photograph.

Keys: left/right step frames that have photos, up/down step teeth within a frame.

## Read-only, local only

The server issues SELECTs only: there is no write path to the database, no edit affordance in
the page, and no credential reaches the browser. It binds `127.0.0.1` only, so nothing is
exposed off the machine.

## Photographs are not in this repository

The frame photographs are patient data and are not in this repository; `images/` is
gitignored. Photographs are read from `images/<frame_id>.jpg`. Only frames whose photo has
been extracted are shown; for any other frame the page says the photo is not on disk instead
of drawing an overlay over nothing.

`fetch_images.py` pulls them from the source archive on Zenodo (record 14827784,
`Dataset.zip`) by reading the zip central directory over HTTP and fetching only each member's
byte range, so a handful of frames costs a few hundred KB instead of the full 1.58 GB:

    python3 fetch_images.py 1032 1389 1472
    python3 fetch_images.py --all      # every published frame, about 55 MB

## Migrations

`migrations/` holds the three SQL files that build the annotation store: 0001 the schema for
frames, teeth, append-only annotations with supersedes chains, reviews and reviewers, plus
the progress views; 0002 frame width/height/sha256 made nullable, because the export does not
carry them; 0003 the per-tooth detection box plus `v_review_queue`. Apply in order with
`psql -v ON_ERROR_STOP=1 -f <file>`.

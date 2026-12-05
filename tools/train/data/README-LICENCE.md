# Training data: TeethFrontView (CC BY 4.0)

`teethfrontview_coco.zip` is the TeethFrontView object-detection set from Roboflow Universe,
licensed CC BY 4.0. It is redistributed here only so a CI runner can train the tooth-box
detector; it carries the original `LICENCE_AND_SOURCE.txt` inside the zip.

- 513 train and 18 valid photos, resized to 512x512, single class "teeth", COCO boxes.
- No patient photos and no clinical images of the app's users are in this archive.
- Weights trained from this data are not committed here and are not shipped in the app.

The training code is Apache-2.0 YOLOX (Megvii). No AGPL (Ultralytics) code or weights are used
by this workflow.

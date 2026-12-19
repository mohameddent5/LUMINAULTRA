-- 0003_tooth_box_and_review_queue.sql
-- The export carries a box per tooth (x1,y1,x2,y2 in original photo pixels) but
-- 0001 did not store it, so nothing in the database could tell a reviewer how far
-- a polygon strays from the detection that produced it. The review queue needs
-- exactly that, so the box is added here and backfilled from the same export the
-- polygons came from.
--
-- Apply with: psql -v ON_ERROR_STOP=1 -f 0003_tooth_box_and_review_queue.sql

BEGIN;

ALTER TABLE teeth
    ADD COLUMN box_x1 numeric(10,2),
    ADD COLUMN box_y1 numeric(10,2),
    ADD COLUMN box_x2 numeric(10,2),
    ADD COLUMN box_y2 numeric(10,2);

ALTER TABLE teeth
    ADD CONSTRAINT teeth_box_complete CHECK (
        num_nulls(box_x1, box_y1, box_x2, box_y2) IN (0, 4)
    ),
    ADD CONSTRAINT teeth_box_ordered CHECK (
        box_x2 >= box_x1 AND box_y2 >= box_y1
    );

COMMENT ON COLUMN teeth.box_x1 IS 'Machine detection box, x1, in original photo pixels. Null until backfilled from the export.';
COMMENT ON COLUMN teeth.box_y1 IS 'Machine detection box, y1, in original photo pixels.';
COMMENT ON COLUMN teeth.box_x2 IS 'Machine detection box, x2, in original photo pixels.';
COMMENT ON COLUMN teeth.box_y2 IS 'Machine detection box, y2, in original photo pixels.';

-- Review queue: teeth worst-first by how far the stored polygon extends outside
-- its detection box, measured against the box size so a 60px tooth and a 250px
-- tooth are comparable. severity = overshoot_px / box diagonal; 0 means the
-- polygon sits inside its box. Read with: SELECT * FROM v_review_queue LIMIT 50;
CREATE VIEW v_review_queue AS
WITH g AS (
    SELECT t.id AS tooth_id,
           t.frame_id,
           t.slot,
           t.fdi_machine,
           t.confidence,
           t.detector_source,
           t.box_x1, t.box_y1, t.box_x2, t.box_y2,
           (t.box_x2 - t.box_x1) AS box_w,
           (t.box_y2 - t.box_y1) AS box_h,
           (SELECT min((pt->>0)::numeric) FROM jsonb_array_elements(t.polygon) pt) AS poly_min_x,
           (SELECT max((pt->>0)::numeric) FROM jsonb_array_elements(t.polygon) pt) AS poly_max_x,
           (SELECT min((pt->>1)::numeric) FROM jsonb_array_elements(t.polygon) pt) AS poly_min_y,
           (SELECT max((pt->>1)::numeric) FROM jsonb_array_elements(t.polygon) pt) AS poly_max_y,
           jsonb_array_length(t.polygon) AS points
    FROM teeth t
)
SELECT g.tooth_id,
       g.frame_id,
       g.slot,
       g.fdi_machine,
       g.confidence,
       g.detector_source,
       g.box_w,
       g.box_h,
       g.poly_min_x, g.poly_max_x, g.poly_min_y, g.poly_max_y,
       g.points,
       round(greatest(g.box_x1 - g.poly_min_x,
                      g.poly_max_x - g.box_x2,
                      g.box_y1 - g.poly_min_y,
                      g.poly_max_y - g.box_y2,
                      0)::numeric, 2) AS overshoot_px,
       round((greatest(g.box_x1 - g.poly_min_x,
                       g.poly_max_x - g.box_x2,
                       g.box_y1 - g.poly_min_y,
                       g.poly_max_y - g.box_y2,
                       0)
              / nullif(sqrt(g.box_w * g.box_w + g.box_h * g.box_h), 0))::numeric, 4) AS severity,
       round((g.box_w * g.box_h)::numeric, 1) AS box_area
FROM g
WHERE g.box_x1 IS NOT NULL
ORDER BY severity DESC NULLS LAST, overshoot_px DESC;

COMMENT ON VIEW v_review_queue IS 'Teeth ordered worst-first by polygon overshoot beyond the detection box, normalised by box diagonal. severity 0 = polygon inside its box.';

COMMIT;

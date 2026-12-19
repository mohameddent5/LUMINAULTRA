-- 0001_annotations_schema.sql
-- LuminaUltra annotation store.
-- Purpose: capture human corrections of machine-drawn tooth polygons without
-- ever destroying what they replaced, so the review state of every tooth is
-- answerable at any moment: unreviewed / accepted / corrected, by whom, with
-- both the machine geometry and the human geometry still on record.
--
-- Reproducible from this file alone:  psql -v ON_ERROR_STOP=1 -f 0001_annotations_schema.sql
-- No credentials appear in this file. Connection details come from the
-- environment (PGHOST/PGUSER/PGPASSWORD/PGDATABASE/PGSSLMODE).
-- Requires PostgreSQL 14+ (GENERATED ALWAYS AS IDENTITY, FILTER, GROUPING SETS).

BEGIN;

-- ---------------------------------------------------------------------------
-- reviewers: a correction carries a person, not a string.
-- ---------------------------------------------------------------------------
CREATE TABLE reviewers (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    handle        text NOT NULL UNIQUE CHECK (btrim(handle) <> ''),
    display_name  text NOT NULL CHECK (btrim(display_name) <> ''),
    role          text NOT NULL CHECK (btrim(role) <> ''),   -- dentist, annotator, system...
    created_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE reviewers IS 'Identities that author annotations or record reviews. Machine work is attributed by origin=machine with no author.';

-- ---------------------------------------------------------------------------
-- frames: one row per published image. image_id is the capture-session token
-- and is the natural key, so no surrogate is invented for it.
-- ---------------------------------------------------------------------------
CREATE TABLE frames (
    image_id      text PRIMARY KEY CHECK (btrim(image_id) <> ''),
    subject_key   text NOT NULL CHECK (btrim(subject_key) <> ''),
    split         text NOT NULL CHECK (btrim(split) <> ''),  -- train / val / test / holdout
    width         integer NOT NULL CHECK (width > 0),
    height        integer NOT NULL CHECK (height > 0),
    sha256        text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    archive_path  text NOT NULL CHECK (btrim(archive_path) <> ''),
    published     boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX frames_subject_split_idx ON frames (subject_key, split);
CREATE INDEX frames_sha256_idx ON frames (sha256);

COMMENT ON COLUMN frames.sha256 IS 'Lowercase hex SHA-256 of the image bytes, which is what makes a published frame identifiable later.';

-- ---------------------------------------------------------------------------
-- teeth: one row per tooth per frame. fdi_machine is nullable because most
-- detections carry no FDI number; confidence is null when a detector gives none.
-- ---------------------------------------------------------------------------
CREATE TABLE teeth (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    frame_id         text NOT NULL REFERENCES frames (image_id) ON DELETE CASCADE,
    slot             integer NOT NULL CHECK (slot > 0),        -- position in the frame, 1-based
    fdi_machine      integer CHECK (fdi_machine BETWEEN 11 AND 48 AND fdi_machine % 10 BETWEEN 1 AND 8),
    confidence       numeric(5,4) CHECK (confidence >= 0 AND confidence <= 1),
    detector_source  text NOT NULL CHECK (btrim(detector_source) <> ''),
    polygon          jsonb NOT NULL CHECK (jsonb_typeof(polygon) = 'array'),
    created_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT teeth_frame_slot_key UNIQUE (frame_id, slot)
);

CREATE INDEX teeth_frame_idx ON teeth (frame_id);

COMMENT ON COLUMN teeth.fdi_machine IS 'Machine-assigned FDI number; null when the detector could not assign one. The permanent-dentition range 11-48 with a 1-8 position is enforced.';
COMMENT ON CONSTRAINT teeth_frame_slot_key ON teeth IS 'One frame cannot hold two teeth in the same slot.';

-- ---------------------------------------------------------------------------
-- annotations: append-only. A correction is a NEW row whose supersedes points
-- at the row it replaced. UPDATE and DELETE are refused by trigger below.
-- ---------------------------------------------------------------------------
CREATE TABLE annotations (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tooth_id    bigint NOT NULL REFERENCES teeth (id) ON DELETE RESTRICT,
    kind        text NOT NULL CHECK (kind IN ('outline', 'margin', 'incisal')),
    geometry    jsonb NOT NULL CHECK (jsonb_typeof(geometry) IN ('object', 'array')),
    origin      text NOT NULL CHECK (origin IN ('machine', 'human')),
    author_id   bigint REFERENCES reviewers (id) ON DELETE RESTRICT,
    created_at  timestamptz NOT NULL DEFAULT now(),
    supersedes  bigint,
    -- a row cannot replace itself
    CONSTRAINT annotations_no_self_supersede CHECK (supersedes IS NULL OR supersedes <> id),
    -- a human correction must name its author; machine output must not claim one
    CONSTRAINT annotations_author_matches_origin CHECK (
        (origin = 'human'   AND author_id IS NOT NULL) OR
        (origin = 'machine' AND author_id IS NULL)
    ),
    -- target for the composite FK below
    CONSTRAINT annotations_id_tooth_key UNIQUE (id, tooth_id),
    -- a correction may only replace an annotation of the SAME tooth
    CONSTRAINT annotations_supersedes_same_tooth
        FOREIGN KEY (supersedes, tooth_id) REFERENCES annotations (id, tooth_id)
);

CREATE INDEX annotations_tooth_idx ON annotations (tooth_id, kind);
CREATE INDEX annotations_supersedes_idx ON annotations (supersedes);

COMMENT ON TABLE annotations IS 'Append-only record of machine and human geometry. Never updated, never deleted; a correction supersedes the row it replaces.';
COMMENT ON CONSTRAINT annotations_supersedes_same_tooth ON annotations IS 'Prevents a correction from superseding an annotation belonging to a different tooth.';

-- Enforce append-only in the database, not in application code.
CREATE FUNCTION annotations_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'annotations is append-only: % refused. Insert a new row with supersedes set instead.', TG_OP
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER annotations_refuse_update_delete
    BEFORE UPDATE OR DELETE ON annotations
    FOR EACH ROW EXECUTE FUNCTION annotations_append_only();

CREATE TRIGGER annotations_refuse_truncate
    BEFORE TRUNCATE ON annotations
    FOR EACH STATEMENT EXECUTE FUNCTION annotations_append_only();

-- ---------------------------------------------------------------------------
-- reviews: who judged which annotation, with what verdict, and when.
-- ---------------------------------------------------------------------------
CREATE TABLE reviews (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    annotation_id  bigint NOT NULL REFERENCES annotations (id) ON DELETE RESTRICT,
    reviewer_id    bigint NOT NULL REFERENCES reviewers (id) ON DELETE RESTRICT,
    verdict        text NOT NULL CHECK (verdict IN ('accepted', 'corrected', 'rejected')),
    note           text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX reviews_annotation_idx ON reviews (annotation_id);
CREATE INDEX reviews_reviewer_idx ON reviews (reviewer_id);

COMMENT ON TABLE reviews IS 'A judgement on a specific annotation row. Left mutable on purpose: a mistaken verdict is corrected by a new review, and the latest review wins in the views below.';

-- ---------------------------------------------------------------------------
-- Views: what the machine said, what the human said, what the current truth is.
-- ---------------------------------------------------------------------------

-- The current truth per (tooth, kind): every annotation that nothing supersedes.
CREATE VIEW v_annotation_current AS
SELECT a.id AS annotation_id,
       a.tooth_id,
       t.frame_id,
       t.slot,
       t.fdi_machine,
       a.kind,
       a.geometry,
       a.origin,
       r.handle AS author_handle,
       a.created_at,
       a.supersedes
FROM annotations a
JOIN teeth t ON t.id = a.tooth_id
LEFT JOIN reviewers r ON r.id = a.author_id
WHERE NOT EXISTS (SELECT 1 FROM annotations s WHERE s.supersedes = a.id);

-- Per-tooth state, from the most recent review recorded against any annotation of that tooth.
CREATE VIEW v_tooth_review_state AS
SELECT t.id AS tooth_id,
       t.frame_id,
       t.slot,
       t.fdi_machine,
       COALESCE(lr.verdict, 'unreviewed') AS state,
       lr.reviewer_handle,
       lr.reviewed_at
FROM teeth t
LEFT JOIN LATERAL (
    SELECT rv.verdict, rev.handle AS reviewer_handle, rv.created_at AS reviewed_at
    FROM annotations a
    JOIN reviews rv ON rv.annotation_id = a.id
    JOIN reviewers rev ON rev.id = rv.reviewer_id
    WHERE a.tooth_id = t.id
    ORDER BY rv.created_at DESC, rv.id DESC
    LIMIT 1
) lr ON true;

-- The progress view: unreviewed / accepted / corrected / rejected, per frame
-- and overall (frame_id IS NULL on the overall row).
CREATE VIEW v_review_progress AS
SELECT frame_id,
       count(*) FILTER (WHERE state = 'unreviewed') AS unreviewed,
       count(*) FILTER (WHERE state = 'accepted')   AS accepted,
       count(*) FILTER (WHERE state = 'corrected')  AS corrected,
       count(*) FILTER (WHERE state = 'rejected')   AS rejected,
       count(*)                                     AS teeth
FROM v_tooth_review_state
GROUP BY GROUPING SETS ((frame_id), ())
ORDER BY frame_id NULLS LAST;

COMMIT;

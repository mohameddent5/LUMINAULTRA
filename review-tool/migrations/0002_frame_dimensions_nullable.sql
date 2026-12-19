-- 0002_frame_dimensions_nullable.sql
-- The pseudo-label export (st_export_all.json) carries no image width, height or
-- sha256: it has session, archive_index, archive_path, status, split, n_teeth and
-- teeth only. The columns stay in the schema because they are wanted later, but
-- they must be nullable until the values are real. Inventing dimensions or hashes
-- would silently break the coordinate-space check and the dedupe story.
--
-- Apply with: psql -v ON_ERROR_STOP=1 -f 0002_frame_dimensions_nullable.sql

BEGIN;

ALTER TABLE frames ALTER COLUMN width      DROP NOT NULL;
ALTER TABLE frames ALTER COLUMN height     DROP NOT NULL;
ALTER TABLE frames ALTER COLUMN sha256     DROP NOT NULL;

COMMENT ON COLUMN frames.width  IS 'Image width in pixels. Null for frames loaded from the pseudo-label export, which carries no dimensions.';
COMMENT ON COLUMN frames.height IS 'Image height in pixels. Null for frames loaded from the pseudo-label export.';
COMMENT ON COLUMN frames.sha256 IS 'Lowercase hex SHA-256 of the image bytes. Null for frames loaded from the pseudo-label export.';
COMMENT ON COLUMN frames.subject_key IS 'Subject grouping. NOTE: the pseudo-label export carries no patient identifier, so this is currently set to the capture-session token. It is a grain declaration, not a verified patient id.';

COMMIT;

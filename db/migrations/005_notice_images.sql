-- 005_notice_images.sql
-- Optional Notice images stored in Neon Postgres for the development pilot.
-- Object Storage is not available in this Neon region, so image bytes are kept
-- in a dedicated table with a strict 5 MB per-image limit.

ALTER TABLE notices
  ADD COLUMN IF NOT EXISTS image_layout text NOT NULL DEFAULT 'text'
    CHECK (image_layout IN ('text','image-text','image-only')),
  ADD COLUMN IF NOT EXISTS image_fit text NOT NULL DEFAULT 'contain'
    CHECK (image_fit IN ('contain','cover'));

CREATE TABLE IF NOT EXISTS notice_images (
  notice_id uuid PRIMARY KEY REFERENCES notices(id) ON DELETE CASCADE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  file_name text,
  image_bytes bytea NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

GRANT SELECT ON notice_images TO demo_board_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON notice_images TO demo_board_staff;

INSERT INTO schema_migrations (version, description)
VALUES ('005', 'Notice images and display layout')
ON CONFLICT (version) DO NOTHING;

-- ================================================================
-- LOVERS DATABASE — gallery-videos.sql
-- Beginner note: Each block below creates or updates one database object.
-- CREATE TABLE = make a place to store rows. INDEX = speed up searches.
-- ENABLE ROW LEVEL SECURITY + CREATE POLICY = decide which signed-in
-- users may read or change rows. GRANT = give a database role permission.
-- ================================================================

-- Mixed photo and video support for existing shared albums.
-- Existing gallery rows default to media_type = 'image', so current photos remain unchanged.

-- Update relationship photos. Check the column or security change below.
ALTER TABLE public.relationship_photos
  ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS duration_seconds integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.relationship_photos'::regclass
      AND conname = 'relationship_photos_media_type_check'
  ) THEN
    -- Update relationship photos. Check the column or security change below.
ALTER TABLE public.relationship_photos
      ADD CONSTRAINT relationship_photos_media_type_check
      CHECK (media_type IN ('image', 'video'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.relationship_photos'::regclass
      AND conname = 'relationship_photos_duration_seconds_check'
  ) THEN
    -- Update relationship photos. Check the column or security change below.
ALTER TABLE public.relationship_photos
      ADD CONSTRAINT relationship_photos_duration_seconds_check
      CHECK (duration_seconds IS NULL OR duration_seconds >= 0);
  END IF;
END $$;

-- Create index relationship_photos_album_media_date_idx: helps the database find matching rows more quickly.
CREATE INDEX IF NOT EXISTS relationship_photos_album_media_date_idx
  ON public.relationship_photos (album_id, media_type, photo_date DESC, created_at DESC);

UPDATE storage.buckets
SET file_size_limit = 52428800,
    allowed_mime_types = ARRAY[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'video/x-m4v'
    ]::text[]
WHERE id = 'relationship-gallery';

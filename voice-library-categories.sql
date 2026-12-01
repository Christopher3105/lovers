-- Split the shared voice library into husband and princess collections.
-- Safe for existing recordings: the new field starts as NULL so nobody's voice
-- is assigned to a person without being checked by one of the two partners.
ALTER TABLE public.relationship_voice_records
  ADD COLUMN IF NOT EXISTS voice_owner text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'relationship_voice_records_voice_owner_check'
      AND conrelid = 'public.relationship_voice_records'::regclass
  ) THEN
    ALTER TABLE public.relationship_voice_records
      ADD CONSTRAINT relationship_voice_records_voice_owner_check
      CHECK (voice_owner IS NULL OR voice_owner IN ('husband', 'princess'));
  END IF;
END
$$;

-- Editing is limited to title, date and collection. Audio paths and uploaders
-- cannot be changed through the app's authenticated update grant.
GRANT UPDATE (title, voice_date, voice_owner)
  ON TABLE public.relationship_voice_records TO authenticated;

-- Both people in this shared space can correct the collection of any recording.
-- The existing SELECT policy is also required for UPDATE under RLS.
DROP POLICY IF EXISTS "Relationship members can update voice records"
  ON public.relationship_voice_records;

CREATE POLICY "Relationship members can update voice records"
  ON public.relationship_voice_records
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.relationship_members m
      WHERE m.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.relationship_members m
      WHERE m.user_id = (SELECT auth.uid())
    )
  );

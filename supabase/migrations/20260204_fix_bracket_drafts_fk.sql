-- Fix bracket_drafts: remove FK to user_roles if it exists (user_roles may not exist)
-- created_by stores auth.uid() as text without requiring user_roles table
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'bracket_drafts'
  ) THEN
    ALTER TABLE public.bracket_drafts 
    DROP CONSTRAINT IF EXISTS bracket_drafts_created_by_fkey;
  END IF;
END $$;

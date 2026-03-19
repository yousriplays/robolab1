-- Create bracket_drafts table for storing admin bracket settings and states
CREATE TABLE IF NOT EXISTS public.bracket_drafts (
  id TEXT PRIMARY KEY,
  category_id INT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  division_id INT NOT NULL REFERENCES public.divisions(id) ON DELETE CASCADE,
  team_count INT NOT NULL DEFAULT 8,
  teams_input TEXT,
  bracket_data JSONB,
  cache_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_by TEXT
);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS bracket_drafts_category_division_idx 
  ON public.bracket_drafts(category_id, division_id);
CREATE INDEX IF NOT EXISTS bracket_drafts_cache_key_idx 
  ON public.bracket_drafts(cache_key);
CREATE INDEX IF NOT EXISTS bracket_drafts_updated_at_idx 
  ON public.bracket_drafts(updated_at DESC);

-- Enable RLS
ALTER TABLE public.bracket_drafts ENABLE ROW LEVEL SECURITY;

-- Create RLS policy: users can only see their own drafts
CREATE POLICY "Users can view their own bracket drafts" 
  ON public.bracket_drafts 
  FOR SELECT 
  USING (created_by = auth.uid()::text);

CREATE POLICY "Users can insert their own bracket drafts" 
  ON public.bracket_drafts 
  FOR INSERT 
  WITH CHECK (created_by = auth.uid()::text);

CREATE POLICY "Users can update their own bracket drafts" 
  ON public.bracket_drafts 
  FOR UPDATE 
  USING (created_by = auth.uid()::text);

CREATE POLICY "Users can delete their own bracket drafts" 
  ON public.bracket_drafts 
  FOR DELETE 
  USING (created_by = auth.uid()::text);

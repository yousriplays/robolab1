-- Add performance indexes for faster bracket queries
-- These indexes will significantly speed up common queries by category/division and team lookups

-- Index for faster match queries by category, division, and round
-- Used heavily in AdminDashboard when filtering matches
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_matches_category_division_round 
ON matches(category_id, division_id, round_number);

-- Index for faster team queries by category and division
-- Used when loading teams for bracket generation and team lists
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_teams_category_division 
ON teams(category_id, division_id);

-- Index for faster match lookups by team participation
-- Used when finding matches for a specific team
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_matches_team1 
ON matches(team1_id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_matches_team2 
ON matches(team2_id);

-- Index for faster winner lookups
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_matches_winner 
ON matches(winner_id);

-- Comment explaining the performance improvement
COMMENT ON INDEX idx_matches_category_division_round IS 'Improves query performance for bracket filtering by category, division, and round';
COMMENT ON INDEX idx_teams_category_division IS 'Speeds up team queries filtered by category and division';

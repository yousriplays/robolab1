-- Create atomic RPC function for updating match results
-- This replaces 6+ sequential queries with a single atomic transaction
-- Dramatically improves performance and ensures data consistency

CREATE OR REPLACE FUNCTION update_match_result_atomic(
  p_match_id UUID,
  p_winner_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_match RECORD;
  v_loser_id UUID;
  v_next_round INT;
  v_next_match_number INT;
  v_slot INT;
  v_result JSON;
BEGIN
  -- Get match details
  SELECT * INTO v_match FROM matches WHERE id = p_match_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found: %', p_match_id;
  END IF;
  
  -- Determine loser
  v_loser_id := CASE 
    WHEN p_winner_id = v_match.team1_id THEN v_match.team2_id
    ELSE v_match.team1_id
  END;
  
  -- Update match status and winner
  UPDATE matches 
  SET 
    winner_id = p_winner_id, 
    status = 'completed',
    updated_at = NOW()
  WHERE id = p_match_id;
  
  -- Calculate next round advancement
  v_next_round := v_match.round_number + 1;
  v_next_match_number := FLOOR((v_match.match_number - 1) / 2) + 1;
  v_slot := CASE 
    WHEN (v_match.match_number - 1) % 2 = 0 THEN 1
    ELSE 2
  END;
  
  -- Advance winner to next match if it exists
  IF v_slot = 1 THEN
    UPDATE matches
    SET team1_id = p_winner_id, updated_at = NOW()
    WHERE category_id = v_match.category_id
      AND division_id = v_match.division_id
      AND round_number = v_next_round
      AND match_number = v_next_match_number;
  ELSE
    UPDATE matches
    SET team2_id = p_winner_id, updated_at = NOW()
    WHERE category_id = v_match.category_id
      AND division_id = v_match.division_id
      AND round_number = v_next_round
      AND match_number = v_next_match_number;
  END IF;
  
  -- Update winner team stats
  UPDATE teams 
  SET 
    wins = wins + 1,
    updated_at = NOW()
  WHERE id = p_winner_id;
  
  -- Update loser team stats
  IF v_loser_id IS NOT NULL THEN
    UPDATE teams 
    SET 
      losses = losses + 1, 
      is_eliminated = true,
      updated_at = NOW()
    WHERE id = v_loser_id;
  END IF;
  
  -- Return result summary
  SELECT json_build_object(
    'match_id', p_match_id,
    'winner_id', p_winner_id,
    'loser_id', v_loser_id,
    'next_round', v_next_round,
    'next_match_number', v_next_match_number,
    'updated_at', NOW()
  ) INTO v_result;
  
  RETURN v_result;
END;
$$;

-- Add comment explaining the function purpose
COMMENT ON FUNCTION update_match_result_atomic IS 'Atomically updates match result, advances winner, and updates team stats in a single transaction. Replaces 6+ sequential queries.';

-- Create function for bulk match creation
-- This improves bracket generation performance significantly

CREATE OR REPLACE FUNCTION bulk_create_matches(
  p_category_id INT,
  p_division_id INT,
  p_matches JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INT;
  v_match JSONB;
BEGIN
  v_count := 0;
  
  -- Insert all matches from the JSON array
  FOR v_match IN SELECT * FROM jsonb_array_elements(p_matches)
  LOOP
    INSERT INTO matches (
      category_id,
      division_id,
      round_name,
      round_number,
      match_number,
      team1_id,
      team2_id,
      status,
      created_at,
      updated_at
    ) VALUES (
      p_category_id,
      p_division_id,
      COALESCE((v_match->>'round_name')::TEXT, 'Round ' || (v_match->>'round_number')::TEXT),
      (v_match->>'round_number')::INT,
      (v_match->>'match_number')::INT,
      NULLIF(v_match->>'team1_id', '')::UUID,
      NULLIF(v_match->>'team2_id', '')::UUID,
      COALESCE((v_match->>'status')::TEXT, 'pending'),
      NOW(),
      NOW()
    );
    
    v_count := v_count + 1;
  END LOOP;
  
  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION bulk_create_matches IS 'Bulk creates matches in a single transaction. Much faster than individual inserts.';

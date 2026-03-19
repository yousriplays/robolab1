import { supabase } from "@/integrations/supabase/client";

// Types
export interface Category {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Division {
  id: number;
  name: string;
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  category_id: number | null;
  division_id: number | null;
  logo_url: string | null;
  robot_photo_url: string | null;
  team_photo_url: string | null;
  robot_name: string | null;
  robot_description: string | null;
  wins: number;
  losses: number;
  is_qualified: boolean;
  is_eliminated: boolean;
  rank_position: number | null;
  created_at: string;
  updated_at: string;
  category?: Category;
  division?: Division;
}

export interface Match {
  id: string;
  category_id: number | null;
  division_id: number | null;
  round_name: string | null;
  round_number: number;
  match_number: number;
  team1_id: string | null;
  team2_id: string | null;
  winner_id: string | null;
  status: string;
  match_date: string | null;
  group_id: string | null;
  group_number: number | null;
  stage_number: number | null;
  created_at: string;
  updated_at: string;
  team1?: Team;
  team2?: Team;
  winner?: Team;
  category?: Category;
  division?: Division;
}

// Queries
export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("id");

  if (error) {
    console.error('Error fetching categories:', error);
    throw error;
  }
  console.log('Categories loaded:', data);
  return data || [];
}

export async function getDivisions(): Promise<Division[]> {
  const { data, error } = await supabase
    .from("divisions")
    .select("*")
    .order("id");

  if (error) {
    console.error('Error fetching divisions:', error);
    throw error;
  }
  console.log('Divisions loaded:', data);
  return data || [];
}

export async function getTeams(categoryId?: number, divisionId?: number): Promise<Team[]> {
  let query = supabase
    .from("teams")
    .select(`
      *,
      category:categories(*),
      division:divisions(*)
    `)
    .order("wins", { ascending: false });

  if (categoryId) {
    query = query.eq("category_id", categoryId);
  }
  if (divisionId) {
    query = query.eq("division_id", divisionId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function getTeamById(id: string): Promise<Team | null> {
  const { data, error } = await supabase
    .from("teams")
    .select(`
      *,
      category:categories(*),
      division:divisions(*)
    `)
    .eq("id", id)
    .single();

  if (error) throw error;
  return data;
}

export async function getMatches(categoryId?: number, divisionId?: number, status?: string): Promise<Match[]> {
  let query = supabase
    .from("matches")
    .select(`
      *,
      team1:teams!matches_team1_id_fkey(*),
      team2:teams!matches_team2_id_fkey(*),
      winner:teams!matches_winner_id_fkey(*),
      category:categories(*),
      division:divisions(*)
    `)
    .order("round_number")
    .order("match_number");

  if (categoryId) {
    query = query.eq("category_id", categoryId);
  }
  if (divisionId) {
    query = query.eq("division_id", divisionId);
  }
  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function getTeamMatches(teamId: string): Promise<Match[]> {
  const { data, error } = await supabase
    .from("matches")
    .select(`
      *,
      team1:teams!matches_team1_id_fkey(*),
      team2:teams!matches_team2_id_fkey(*),
      winner:teams!matches_winner_id_fkey(*),
      category:categories(*),
      division:divisions(*)
    `)
    .or(`team1_id.eq.${teamId},team2_id.eq.${teamId}`)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

// Admin mutations
export async function createTeam(team: {
  name: string;
  category_id: number;
  division_id: number;
  robot_name?: string;
  robot_description?: string;
}): Promise<Team> {
  const { data, error } = await supabase
    .from("teams")
    .insert([team])
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateTeam(id: string, updates: Partial<Team>): Promise<Team> {
  const { data, error } = await supabase
    .from("teams")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteTeam(id: string): Promise<void> {
  const { error } = await supabase
    .from("teams")
    .delete()
    .eq("id", id);

  if (error) throw error;
}

export async function createMatch(match: {
  category_id: number;
  division_id: number;
  round_name?: string;
  round_number: number;
  match_number: number;
  team1_id: string;
  team2_id: string;
  status?: string;
}): Promise<Match> {
  const { data, error } = await supabase
    .from("matches")
    .insert([match])
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateMatchResult(matchId: string, winnerId: string): Promise<void> {
  // Get match details
  const { data: match, error: matchError } = await supabase
    .from("matches")
    .select("*")
    .eq("id", matchId)
    .single();

  if (matchError) throw matchError;
  if (!match) throw new Error("Match not found");

  const loserId = winnerId === match.team1_id ? match.team2_id : match.team1_id;

  // Update match
  const { error: updateMatchError } = await supabase
    .from("matches")
    .update({ winner_id: winnerId, status: "completed" })
    .eq("id", matchId);

  if (updateMatchError) throw updateMatchError;

  // Advance winner to next match (bracket structure: match 0,1 -> next match 0 slots 1,2; match 2,3 -> next match 1)
  const roundNum = match.round_number ?? 1;
  const matchNum = match.match_number ?? 1;
  const matchIndex = matchNum - 1;
  const nextMatchIndex = Math.floor(matchIndex / 2);
  const slot = (matchIndex % 2 === 0) ? 1 : 2; // slot 1 = team1, slot 2 = team2
  const nextMatchNumber = nextMatchIndex + 1;

  const { data: nextMatches } = await supabase
    .from("matches")
    .select("id, team1_id, team2_id")
    .eq("category_id", match.category_id)
    .eq("division_id", match.division_id)
    .eq("round_number", roundNum + 1)
    .eq("match_number", nextMatchNumber);

  if (nextMatches && nextMatches.length > 0) {
    const nextMatch = nextMatches[0];
    const update: { team1_id?: string; team2_id?: string } = {};
    if (slot === 1) update.team1_id = winnerId;
    else update.team2_id = winnerId;
    await supabase.from("matches").update(update).eq("id", nextMatch.id);
  }

  // Get current winner stats and update
  const { data: winner } = await supabase
    .from("teams")
    .select("wins")
    .eq("id", winnerId)
    .single();

  if (winner) {
    await supabase
      .from("teams")
      .update({ wins: winner.wins + 1 })
      .eq("id", winnerId);
  }

  // Get current loser stats and update
  if (loserId) {
    const { data: loser } = await supabase
      .from("teams")
      .select("losses")
      .eq("id", loserId)
      .single();

    if (loser) {
      await supabase
        .from("teams")
        .update({ losses: loser.losses + 1, is_eliminated: true })
        .eq("id", loserId);
    }
  }
}

export async function deleteAllMatches(categoryId: number, divisionId: number): Promise<void> {
  const { error } = await supabase
    .from("matches")
    .delete()
    .eq("category_id", categoryId)
    .eq("division_id", divisionId);

  if (error) throw error;
}

export async function generateBracket(categoryId: number, divisionId: number): Promise<void> {
  // Get teams
  const teams = await getTeams(categoryId, divisionId);

  if (teams.length < 2) {
    throw new Error("Need at least 2 teams to generate bracket");
  }

  // Delete existing matches
  await deleteAllMatches(categoryId, divisionId);

  // Shuffle teams
  const shuffledTeams = [...teams].sort(() => Math.random() - 0.5);

  // Create Round 1 matches
  let matchNumber = 1;
  for (let i = 0; i < shuffledTeams.length; i += 2) {
    if (shuffledTeams[i + 1]) {
      await createMatch({
        category_id: categoryId,
        division_id: divisionId,
        round_name: "Round 1",
        round_number: 1,
        match_number: matchNumber,
        team1_id: shuffledTeams[i].id,
        team2_id: shuffledTeams[i + 1].id,
        status: "pending",
      });
      matchNumber++;
    }
  }
}

// createMatchesBulk - optimized bulk insert
export async function createMatchesBulk(categoryId: number, divisionId: number, matchesToCreate: Array<{
  round_number: number;
  match_number: number;
  team1_id: string | null;
  team2_id: string | null;
  round_name?: string | null;
}>): Promise<void> {
  if (!matchesToCreate || matchesToCreate.length === 0) return;

  // Prepare all matches for bulk insert - more efficient than looping
  const payload = matchesToCreate.map((m) => ({
    category_id: categoryId,
    division_id: divisionId,
    round_name: m.round_name || `Round ${m.round_number}`,
    round_number: m.round_number,
    match_number: m.match_number,
    team1_id: m.team1_id,
    team2_id: m.team2_id,
    status: 'pending'
  }));

  // Single bulk insert - much faster than individual inserts
  const { error } = await supabase
    .from('matches')
    .insert(payload);

  if (error) throw error;
}

// Persist a generated bracket with metadata (atomic-ish)
export async function saveGeneratedBracket(categoryId: number, divisionId: number, structure: Record<string, unknown> | null, matchesToCreate: Array<{
  round_number: number;
  match_number: number;
  team1_id: string | null;
  team2_id: string | null;
  team1_name_original?: string | null;
  team2_name_original?: string | null;
  round_name?: string | null;
}>, options?: { adminId?: string, createBracketRecord?: boolean }): Promise<{ bracketId?: string }> {
  if (!matchesToCreate || matchesToCreate.length === 0) throw new Error('No matches to save');

  // Create bracket metadata row if requested (or by default)
  // NOTE: Brackets table feature disabled - uncomment when table is added to database
  let bracketId: string | undefined;
  // try {
  //   const { data: bracketData, error: bracketError } = await supabase
  //     .from('brackets')
  //     .insert([{ category_id: categoryId, division_id: divisionId, structure: structure || null, created_by: options?.adminId || null }])
  //     .select()
  //     .single();

  //   if (bracketError) throw bracketError;
  //   bracketId = bracketData?.id;
  // } catch (err) {
  //   // If brackets table doesn't exist or insert fails, continue without bracketId
  //   bracketId = undefined;
  // }

  const payload = matchesToCreate.map((m) => ({
    category_id: categoryId,
    division_id: divisionId,
    bracket_id: bracketId || null,
    round_name: m.round_name || `Round ${m.round_number}`,
    round_number: m.round_number,
    match_number: m.match_number,
    team1_id: m.team1_id,
    team2_id: m.team2_id,
    team1_name_original: m.team1_name_original ?? null,
    team2_name_original: m.team2_name_original ?? null,
    status: 'pending',
  }));

  const { error: insertError } = await supabase
    .from('matches')
    .insert(payload);

  if (insertError) throw insertError;

  return { bracketId };
}
// Bracket Draft Management
export interface BracketDraft {
  id: string;
  category_id: number;
  division_id: number;
  team_count: number;
  teams_input: string | null;
  bracket_data: Record<string, unknown>;
  cache_key: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

// NOTE: Bracket drafts feature disabled - uncomment when bracket_drafts table is added to database
// export async function saveBracketDraft(
//   categoryId: number,
//   divisionId: number,
//   teamCount: number,
//   teamsInput: string,
//   bracketData: Record<string, unknown>
// ): Promise<BracketDraft> {
//   const { data: user } = await supabase.auth.getUser();
//   const cacheKey = `${categoryId}-${divisionId}-${teamCount}`;
//   const draftId = `draft_${cacheKey}`;

//   const { data, error } = await supabase
//     .from('bracket_drafts')
//     .upsert(
//       {
//         id: draftId,
//         category_id: categoryId,
//         division_id: divisionId,
//         team_count: teamCount,
//         teams_input: teamsInput,
//         bracket_data: bracketData,
//         cache_key: cacheKey,
//         created_by: user?.user?.id || null,
//         updated_at: new Date().toISOString()
//       },
//       { onConflict: 'cache_key' }
//     )
//     .select()
//     .single();

//   if (error) throw error;
//   return data;
// }

// export async function getBracketDraft(
//   categoryId: number,
//   divisionId: number,
//   teamCount: number
// ): Promise<BracketDraft | null> {
//   const cacheKey = `${categoryId}-${divisionId}-${teamCount}`;

//   const { data, error } = await supabase
//     .from('bracket_drafts')
//     .select('*')
//     .eq('cache_key', cacheKey)
//     .single();

//   if (error) {
//     if (error.code === 'PGRST116') return null; // No rows found
//     throw error;
//   }

//   return data;
// }

// export async function getAllBracketDrafts(): Promise<BracketDraft[]> {
//   const { data, error } = await supabase
//     .from('bracket_drafts')
//     .select('*')
//     .order('updated_at', { ascending: false });

//   if (error) throw error;
//   return data || [];
// }

// export async function deleteBracketDraft(cacheKey: string): Promise<void> {
//   const { error } = await supabase
//     .from('bracket_drafts')
//     .delete()
//     .eq('cache_key', cacheKey);

//   if (error) throw error;
// }
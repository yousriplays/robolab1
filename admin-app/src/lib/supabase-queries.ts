import { apiClient } from "@/services/apiClient";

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
  const data = await apiClient.getCategories();
  // Map fields if necessary, assuming API returns matching shape
  return (data as any) || [];
}

export async function getDivisions(): Promise<Division[]> {
  const data = await apiClient.getDivisions();
  return (data as any) || [];
}

export async function getTeams(categoryId?: number, divisionId?: number): Promise<Team[]> {
  const data = await apiClient.getTeams(categoryId, divisionId);
  return (data as any) || [];
}

export async function getTeamById(id: string): Promise<Team | null> {
  // Workaround: fetch all teams and find (optimization: add getTeam endpoint later)
  const teams = await apiClient.getTeams();
  return (teams as any[]).find(t => String(t.id) === String(id)) || null;
}

export async function getMatches(categoryId?: number, divisionId?: number, status?: string): Promise<Match[]> {
  const data = await apiClient.getMatches(categoryId, divisionId, status);
  return (data as any) || [];
}

export async function getTeamMatches(teamId: string): Promise<Match[]> {
  // Workaround: fetch all matches and filter
  const matches = await apiClient.getMatches();
  return (matches as any[]).filter(m => String(m.team1_id) === String(teamId) || String(m.team2_id) === String(teamId))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

// Admin mutations
export async function createTeam(team: {
  name: string;
  category_id: number;
  division_id: number;
  robot_name?: string;
  robot_description?: string;
}): Promise<Team> {
  const data = await apiClient.createTeam(team);
  return data as any;
}

export async function updateTeam(id: string, updates: Partial<Team>): Promise<Team> {
  const data = await apiClient.updateTeam(Number(id), updates);
  return data as any;
}

export async function deleteTeam(id: string): Promise<void> {
  await apiClient.deleteTeam(Number(id));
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
  // Use bulk create with 1 item
  await apiClient.createMatchesBulk([match]);
  // Fetch it back to get ID (imperfect but works for now)
  const matches = await apiClient.getMatches(match.category_id, match.division_id);
  const created = (matches as any[]).find(m =>
    m.round_number === match.round_number &&
    m.match_number === match.match_number
  );
  if (!created) throw new Error("Failed to create match");
  return created;
}

export async function updateMatchResult(matchId: string, winnerId: string): Promise<void> {
  // SIMPLIFIED LOGIC: Logic moved to backend.
  await apiClient.updateMatch(matchId, { winner_id: winnerId, status: "completed" });
}

export async function deleteAllMatches(categoryId: number, divisionId: number): Promise<void> {
  try {
    await apiClient.deleteMatches(categoryId, divisionId);
  } catch (error) {
    console.error('Error deleting matches:', error);
    throw error;
  }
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
  const matchesToCreate = [];
  for (let i = 0; i < shuffledTeams.length; i += 2) {
    if (shuffledTeams[i + 1]) {
      matchesToCreate.push({
        category_id: categoryId,
        division_id: divisionId,
        round_name: "Round 1",
        round_number: 1,
        match_number: matchNumber,
        team1_id: shuffledTeams[i].id,
        team2_id: shuffledTeams[i + 1].id,
      });
      matchNumber++;
    }
  }

  // Use bulk create
  await createMatchesBulk(categoryId, divisionId, matchesToCreate as any);
}

// createMatchesBulk - optimized bulk insert via API
export async function createMatchesBulk(categoryId: number, divisionId: number, matchesToCreate: Array<{
  round_number: number;
  match_number: number;
  team1_id: string | null;
  team2_id: string | null;
  round_name?: string | null;
}>): Promise<void> {
  if (!matchesToCreate || matchesToCreate.length === 0) return;

  const payload = matchesToCreate.map((m) => ({
    category_id: categoryId,
    division_id: divisionId,
    bracket_id: null,
    round_name: m.round_name || `Round ${m.round_number}`,
    round_number: m.round_number,
    match_number: m.match_number,
    team1_id: m.team1_id,
    team2_id: m.team2_id,
    status: 'pending'
  }));

  try {
    await apiClient.createMatchesBulk(payload);
  } catch (error) {
    console.error('Error creating matches bulk:', error);
    throw error;
  }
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

  const payload = matchesToCreate.map((m) => ({
    category_id: categoryId,
    division_id: divisionId,
    bracket_id: null,
    round_name: m.round_name || `Round ${m.round_number}`,
    round_number: m.round_number,
    match_number: m.match_number,
    team1_id: m.team1_id,
    team2_id: m.team2_id,
    team1_name_original: m.team1_name_original ?? null,
    team2_name_original: m.team2_name_original ?? null,
    status: 'pending',
  }));

  try {
    await apiClient.createMatchesBulk(payload);
  } catch (err) {
    console.error("Error saving bracket matches", err);
    throw err;
  }

  return { bracketId: undefined };
}
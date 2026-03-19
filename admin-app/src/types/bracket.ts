export interface Team {
  id: number | string;
  name: string;
  logo_url?: string | null;
  rank_position?: number | null;
  category_id?: number;
  division_id?: number;
}

export interface Match {
  id?: number | string; // Database ID
  team1_id?: number | string;
  team2_id?: number | string;
  team1: string | null;
  team2: string | null;
  seed1: number | null;
  seed2: number | null;
  isBye: boolean;
  winner: string | null;
  winnerSeed: number | null;
  matchNumber: number;
  roundIndex?: number;
  matchIndex?: number;
  originalIndex?: number;
  originalSlot?: number;
  prevMatch1?: Match | null;
  prevMatch2?: Match | null;
  prevMatch1Index?: { round: number; match: number } | null;
  prevMatch2Index?: { round: number; match: number } | null;
  nextMatchIndex?: { round: number; match: number; slot: 1 | 2 } | null;
  originalSlot1?: number | null;
  originalSlot2?: number | null;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface BracketStructure {
  totalTeams: number;
  bracketSize: number;
  rounds: number;
  byes: number;
  firstRoundMatches: number;
  actualMatches: number;
}

export interface BracketData {
  matches: Match[][];
  structure: BracketStructure;
  champion?: string | null;
}

export interface BracketResult {
  bracket: Match[][];
  matches?: Match[][];
  structure: BracketStructure;
}

export interface LayoutDimensions {
  ROUND_WIDTH: number;
  MATCH_HEIGHT: number;
  GAP: number;
}

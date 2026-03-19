export interface MatchData {
  team1: string | null;
  team2: string | null;
  seed1: number | null;
  seed2: number | null;
  winner: string | null;
  matchNumber: number;
  roundIndex: number;
  matchIndex: number;
  originalSlot?: number;
  originalSlot1?: number | null;
  originalSlot2?: number | null;
  prevMatch1Index?: { round: number; match: number } | null;
  prevMatch2Index?: { round: number; match: number } | null;
}

export interface BracketStructure {
  totalTeams: number;
  bracketSize: number;
  rounds: number;
  byes: number;
}

export interface BracketData {
  matches: MatchData[][];
  structure: BracketStructure;
  champion: string | null;
}

// Extended match with layout info and references
export interface Match extends MatchData {
  x: number;
  y: number;
  width: number;
  height: number;
  prevMatch1: Match | null;
  prevMatch2: Match | null;
}

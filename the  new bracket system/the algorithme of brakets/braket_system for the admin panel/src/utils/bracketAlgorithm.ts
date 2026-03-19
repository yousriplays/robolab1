import type { Match, BracketResult, BracketStructure } from '@/types/bracket';

export function generateTeamNames(count: number): string[] {
  const names: string[] = [];
  for (let i = 1; i <= count; i++) {
    names.push(`Team ${i}`);
  }
  return names;
}

function generateBracketPositions(size: number): number[] {
  if (size === 1) return [0];
  if (size === 2) return [0, 1];
  
  const half = size / 2;
  const prevPositions = generateBracketPositions(half);
  
  const positions: number[] = [];
  
  for (let i = 0; i < prevPositions.length; i++) {
    positions.push(prevPositions[i]);
    positions.push(size - 1 - prevPositions[i]);
  }
  
  return positions;
}

function applyTraditionalSeeding(teams: string[], bracketSize: number): (string | null)[] {
  const seeded: (string | null)[] = new Array(bracketSize).fill(null);
  const positions = generateBracketPositions(bracketSize);
  
  for (let i = 0; i < teams.length; i++) {
    seeded[positions[i]] = teams[i];
  }
  
  return seeded;
}

export function buildSmartBracket(teams: string[]): BracketResult | null {
  const numTeams = teams.length;
  if (numTeams < 2) return null;
  
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(numTeams)));
  const rounds = Math.log2(nextPow2);
  const numByes = nextPow2 - numTeams;
  
  const seededTeams = applyTraditionalSeeding(teams, nextPow2);
  
  const bracket: Match[][] = [];
  
  // Build Round 1
  bracket.push([]);
  let matchNum = 1;
  
  for (let i = 0; i < nextPow2 / 2; i++) {
    const team1 = seededTeams[i * 2];
    const team2 = seededTeams[i * 2 + 1];
    
    if (!team1 && !team2) continue;
    
    if (!team1 || !team2) {
      continue;
    }
    
    bracket[0].push({
      team1: team1,
      team2: team2,
      seed1: seededTeams.indexOf(team1) + 1,
      seed2: seededTeams.indexOf(team2) + 1,
      isBye: false,
      winner: null,
      winnerSeed: null,
      matchNumber: matchNum++,
      roundIndex: 0,
      matchIndex: bracket[0].length,
      originalIndex: i,
      originalSlot: i,
      prevMatch1: null,
      prevMatch2: null,
      prevMatch1Index: null,
      prevMatch2Index: null,
      nextMatchIndex: null
    });
  }
  
  // Build Round 2
  if (rounds > 1) {
    bracket.push([]);
    matchNum = 1;
    
    interface Round2Source {
      type: 'empty' | 'bye' | 'match';
      team?: string;
      seed?: number;
      originalSlot?: number;
      match?: Match;
      matchIndex?: number;
    }
    
    const round2Sources: Round2Source[] = [];
    
    let round1MatchIndex = 0;
    for (let i = 0; i < nextPow2 / 2; i++) {
      const team1 = seededTeams[i * 2];
      const team2 = seededTeams[i * 2 + 1];
      
      if (!team1 && !team2) {
        round2Sources.push({ type: 'empty' });
      } else if (!team1 || !team2) {
        const advancingTeam = team1 || team2;
        round2Sources.push({
          type: 'bye',
          team: advancingTeam!,
          seed: seededTeams.indexOf(advancingTeam) + 1,
          originalSlot: i
        });
      } else {
        const match = bracket[0][round1MatchIndex];
        match.originalSlot = i;
        round2Sources.push({
          type: 'match',
          match: match,
          matchIndex: round1MatchIndex,
          originalSlot: i
        });
        round1MatchIndex++;
      }
    }
    
    for (let m = 0; m < nextPow2 / 4; m++) {
      const source1 = round2Sources[m * 2];
      const source2 = round2Sources[m * 2 + 1];
      
      if (source1.type === 'empty' && source2.type === 'empty') continue;
      
      let team1: string | null = null, seed1: number | null = null, prevMatch1: Match | null = null, slot1: number | null = null;
      let team2: string | null = null, seed2: number | null = null, prevMatch2: Match | null = null, slot2: number | null = null;
      let prevMatch1Index: { round: number; match: number } | null = null;
      let prevMatch2Index: { round: number; match: number } | null = null;
      
      if (source1.type === 'bye') {
        team1 = source1.team!;
        seed1 = source1.seed!;
        slot1 = source1.originalSlot!;
      } else if (source1.type === 'match') {
        prevMatch1 = source1.match!;
        prevMatch1Index = { round: 0, match: source1.matchIndex! };
        slot1 = source1.originalSlot!;
      }
      
      if (source2.type === 'bye') {
        team2 = source2.team!;
        seed2 = source2.seed!;
        slot2 = source2.originalSlot!;
      } else if (source2.type === 'match') {
        prevMatch2 = source2.match!;
        prevMatch2Index = { round: 0, match: source2.matchIndex! };
        slot2 = source2.originalSlot!;
      }
      
      const currentMatchIndex = bracket[1].length;
      
      // Set nextMatchIndex for previous matches
      if (prevMatch1) {
        prevMatch1.nextMatchIndex = { round: 1, match: currentMatchIndex, slot: 1 };
      }
      if (prevMatch2) {
        prevMatch2.nextMatchIndex = { round: 1, match: currentMatchIndex, slot: 2 };
      }
      
      bracket[1].push({
        team1: team1,
        team2: team2,
        seed1: seed1,
        seed2: seed2,
        isBye: false,
        winner: null,
        winnerSeed: null,
        matchNumber: matchNum++,
        roundIndex: 1,
        matchIndex: currentMatchIndex,
        prevMatch1: prevMatch1,
        prevMatch2: prevMatch2,
        prevMatch1Index: prevMatch1Index,
        prevMatch2Index: prevMatch2Index,
        nextMatchIndex: null,
        originalSlot1: slot1,
        originalSlot2: slot2
      });
    }
  }
  
  // Build subsequent rounds
  for (let r = 2; r < rounds; r++) {
    const prevRound = bracket[r - 1];
    const matchCount = Math.ceil(prevRound.length / 2);
    
    bracket.push([]);
    matchNum = 1;
    for (let m = 0; m < matchCount; m++) {
      const prevMatch1 = prevRound[m * 2] || null;
      const prevMatch2 = prevRound[m * 2 + 1] || null;
      
      if (!prevMatch1 && !prevMatch2) continue;
      
      const currentMatchIndex = bracket[r].length;
      
      // Set nextMatchIndex for previous matches
      if (prevMatch1) {
        prevMatch1.nextMatchIndex = { round: r, match: currentMatchIndex, slot: 1 };
      }
      if (prevMatch2) {
        prevMatch2.nextMatchIndex = { round: r, match: currentMatchIndex, slot: 2 };
      }
      
      bracket[r].push({
        team1: null,
        team2: null,
        seed1: null,
        seed2: null,
        isBye: false,
        winner: null,
        winnerSeed: null,
        matchNumber: matchNum++,
        roundIndex: r,
        matchIndex: currentMatchIndex,
        prevMatch1: prevMatch1,
        prevMatch2: prevMatch2,
        prevMatch1Index: prevMatch1 ? { round: r - 1, match: m * 2 } : null,
        prevMatch2Index: prevMatch2 ? { round: r - 1, match: m * 2 + 1 } : null,
        nextMatchIndex: null
      });
    }
  }
  
  const structure: BracketStructure = {
    totalTeams: numTeams,
    bracketSize: nextPow2,
    rounds: rounds,
    byes: numByes,
    firstRoundMatches: bracket[0].length,
    actualMatches: bracket[0].filter(m => !m.isBye).length
  };
  
  return { bracket, structure };
}

export function getRoundNames(totalRounds: number): string[] {
  const names: string[] = [];
  
  for (let i = 0; i < totalRounds; i++) {
    const remaining = totalRounds - i;
    
    if (remaining === 1) names.push("Finals");
    else if (remaining === 2) names.push("Semifinals");
    else if (remaining === 3) names.push("Quarterfinals");
    else if (remaining === 4) names.push("Round of 16");
    else names.push(`Round ${i + 1}`);
  }
  
  return names;
}

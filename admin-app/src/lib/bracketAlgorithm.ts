import type { BracketData, Match } from '@/types/bracket';
import { calculateLayout } from '@/lib/layoutCalculator';

export function getRoundNames(totalRounds: number): string[] {
  const names: string[] = [];
  for (let i = 0; i < totalRounds; i++) {
    const remaining = totalRounds - i;
    if (remaining === 1) names.push('Finals');
    else if (remaining === 2) names.push('Semifinals');
    else if (remaining === 3) names.push('Quarterfinals');
    else if (remaining === 4) names.push('Round of 16');
    else names.push(`Round ${i + 1}`);
  }
  return names;
}

// Hydrate bracket data and compute layout positions
export function hydrateAndLayout(data: BracketData): Match[][] {
  const bracket: Match[][] = [];

  // First pass: create match objects and copy data
  data.matches.forEach((round, roundIdx) => {
    bracket.push([]);
    round.forEach((matchData, matchIdx) => {
      const match: Match = {
        ...matchData,
        x: 0,
        y: 0,
        width: 240,
        height: 70,
        prevMatch1: null,
        prevMatch2: null,
      };
      bracket[roundIdx].push(match);
    });
  });

  // Link references
  bracket.forEach((round) => {
    round.forEach((match) => {
      if (match.prevMatch1Index) {
        match.prevMatch1 = bracket[match.prevMatch1Index.round]?.[match.prevMatch1Index.match] || null;
      }
      if (match.prevMatch2Index) {
        match.prevMatch2 = bracket[match.prevMatch2Index.round]?.[match.prevMatch2Index.match] || null;
      }
    });
  });

  // Let the layout calculator assign sizes and coordinates
  calculateLayout(bracket, data.structure);

  // For defensive positioning, ensure rounds after initial are placed using parent positions if needed
  for (let r = 0; r < bracket.length; r++) {
    for (let m = 0; m < bracket[r].length; m++) {
      const match = bracket[r][m];
      if (r >= 2 && match.prevMatch1 && match.prevMatch2) {
        match.y = ((match.prevMatch1.y || 0) + (match.prevMatch2.y || 0)) / 2;
      }
    }
  }

  return bracket;
}

import type { Match, BracketResult, BracketStructure } from '@/types/bracket';
import { calculateLayout } from '@/lib/layoutCalculator';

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

function applyTraditionalSeeding<T>(teams: T[], bracketSize: number): (T | null)[] {
  const seeded: (T | null)[] = new Array(bracketSize).fill(null);
  const positions = generateBracketPositions(bracketSize);

  for (let i = 0; i < teams.length; i++) {
    if (i < positions.length) {
      seeded[positions[i]] = teams[i];
    }
  }

  return seeded;
}

export function buildSmartBracket(teams: { id: number | string; name: string; rank_position?: number }[]): BracketResult | null {
  const numTeams = teams.length;
  if (numTeams < 2) return null;

  // Next power of 2
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(numTeams)));
  const rounds = Math.log2(nextPow2);
  const numByes = nextPow2 - numTeams;

  // Standard seeding logic: 
  // [1, 2] -> [1, 4, 3, 2] -> [1, 8, 5, 4, 3, 6, 7, 2] ...
  // Recursive expansion where for each seed S, we pair it with (PowerOf2 + 1 - S)
  const getMainSeeds = (n: number): number[] => {
    if (n === 2) return [1, 2];
    const prev = getMainSeeds(n / 2);
    const result: number[] = [];
    for (const p of prev) {
      result.push(p);
      result.push(n + 1 - p);
    }
    return result;
  };

  const seedOrder = getMainSeeds(nextPow2);
  // Map seeds to actual teams. Teams that don't exist (because count < nextPow2) are effectively "Byes"
  // but we must assign them carefully. 
  // Standard practice: Top seeds get the byes. 
  // We have numTeams valid teams. The slots > numTeams are empty/byes.
  // Actually, standard is: We place our N teams into the slots. 
  // The seeds [1..nextPow2] are the slots. 
  // If we have teams 1..N (sorted by rank), they take slots 1..N. Slots N+1..nextPow2 are empty.
  // BUT the pairing logic tries to pair 1 vs 16. If 16 is empty, 1 gets a bye.

  // Let's assume input `teams` is sorted by rank (best first).
  // If not, we might want to sort them or assume they come in order.
  // For safety, let's just use them in order provided as "seeds 1..N".

  const bracket: Match[][] = [];

  // Initialize rounds
  for (let r = 0; r < rounds; r++) {
    bracket.push([]);
  }

  let matchNum = 1;

  // Round 1 Construction
  const round1MatchesCount = nextPow2 / 2;
  const round1Matches: Match[] = [];

  for (let i = 0; i < round1MatchesCount; i++) {
    // Current match pairs seeds: seedOrder[2*i] and seedOrder[2*i+1]
    // The seedOrder array gives us the SEED NUMBERS for the top-to-bottom bracket slots.
    // e.g. for 8: [1,8, 5,4, 3,6, 7,2] -> matches are (1v8), (5v4), (3v6), (7v2) ?? 
    // Wait, standard visual order usually keeps 1 at top and 2 at bottom.
    // The standard generator `[1, 2] -> [1, 4, 3, 2]` produces:
    // 1v4 and 3v2? No, that's not right for pairing.
    // The standard pairing is (1, P2+1-1), (2, P2+1-2)...
    // Detailed layout usually is:
    // Match 1: Seed 1 vs Seed N
    // Match 2: Seed (N/2+1) vs Seed (N/2) ? No.
    // Let's stick to the visual ordering `generateBracketPositions` TRIED to do.

    // Let's use a simpler known Correct approach for visual ordering:
    // function standardBracket(n): returns array of pairs.
    const seed1 = seedOrder[2 * i];
    const seed2 = seedOrder[2 * i + 1];

    // If we have 9 teams, nextPow2=16.
    // Teams available: 1..9.
    // Slots 10..16 are empty (virtual teams/byes).

    // Find team for seed1
    const team1Obj = seed1 <= numTeams ? teams[seed1 - 1] : null;
    // Find team for seed2
    const team2Obj = seed2 <= numTeams ? teams[seed2 - 1] : null;

    // Logic: 
    // If both exist -> Match
    // If only one exists -> Bye (The existing one advances automatically)
    // If neither exists -> Double Bye? (Should not happen if we pack seeds correctly)

    let winner = null;
    let winnerSeed = null;
    const isBye = !team1Obj || !team2Obj;

    if (isBye) {
      if (team1Obj) { winner = team1Obj.name; winnerSeed = seed1; }
      else if (team2Obj) { winner = team2Obj.name; winnerSeed = seed2; }
    }

    round1Matches.push({
      team1: team1Obj?.name || null,
      team2: team2Obj?.name || null,
      team1_id: team1Obj?.id,
      team2_id: team2Obj?.id,
      seed1: seed1, // We show the bracket slot seed
      seed2: seed2,
      isBye: isBye,
      winner: winner,
      winnerSeed: winnerSeed,
      matchNumber: matchNum++,
      roundIndex: 0,
      matchIndex: i,
      originalSlot: i, // helper for simple layout
      prevMatch1: null,
      prevMatch2: null,
      prevMatch1Index: null,
      prevMatch2Index: null,
      nextMatchIndex: null
    });
  }

  bracket[0] = round1Matches;

  // Build Subsequent rounds
  for (let r = 1; r < rounds; r++) {
    const prevRound = bracket[r - 1];
    const matchCount = prevRound.length / 2;

    for (let m = 0; m < matchCount; m++) {
      const prevMatch1 = prevRound[m * 2];
      const prevMatch2 = prevRound[m * 2 + 1];

      // If both previous matches were resolved by BYE auto-win, we might know the team already?
      // But standard logic is: this match is empty until prev matches resolve.
      // EXCEPT: If a prev match was a BYE, the winner is already determined. 
      // So we can pre-propagate it.

      const p1Winner = prevMatch1.winner;
      const p2Winner = prevMatch2.winner;

      // Note: we don't auto-set winner for Round > 0 usually, unless one side is empty? 
      // No, in single elimination, if you advance from a Bye, you just play the next guy. 
      // If BOTH sides come from Byes (e.g. 5 vs ? and ? vs ?), they play.

      const currentMatchIndex = m;

      // Link Check
      prevMatch1.nextMatchIndex = { round: r, match: currentMatchIndex, slot: 1 };
      prevMatch2.nextMatchIndex = { round: r, match: currentMatchIndex, slot: 2 };

      // Pre-fill teams if known (from Byes)
      // BUT: We need IDs too.
      let t1 = null, t2 = null, t1id = undefined, t2id = undefined;
      // We need to look up the ID from the previous match winner... 
      // The Previous match object stores winner name but maybe not ID directly in 'winner'?
      // We can infer it:
      if (p1Winner) {
        if (p1Winner === prevMatch1.team1) { t1 = p1Winner; t1id = prevMatch1.team1_id; }
        else if (p1Winner === prevMatch1.team2) { t1 = p1Winner; t1id = prevMatch2.team2_id; /* careful typings */ }
        // Actually, let's keep it simple: The UI handles propagation usually, 
        // but for the initial DB creation we want accurate state.
        // If prevMatch was a BYE, it HAS a winner.
        if (prevMatch1.isBye) {
          t1 = prevMatch1.winner;
          t1id = prevMatch1.winner === prevMatch1.team1 ? prevMatch1.team1_id : prevMatch1.team2_id;
        }
      }
      if (p2Winner && prevMatch2.isBye) {
        t2 = prevMatch2.winner;
        t2id = prevMatch2.winner === prevMatch2.team1 ? prevMatch2.team1_id : prevMatch2.team2_id;
      }

      bracket[r].push({
        team1: t1,
        team2: t2,
        team1_id: t1id,
        team2_id: t2id,
        seed1: null,
        seed2: null,
        isBye: false, // Round > 0 matches are real games usually
        winner: null,
        winnerSeed: null,
        matchNumber: matchNum++,
        roundIndex: r,
        matchIndex: m,
        prevMatch1: prevMatch1,
        prevMatch2: prevMatch2,
        prevMatch1Index: { round: r - 1, match: m * 2 },
        prevMatch2Index: { round: r - 1, match: m * 2 + 1 },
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

  return { bracket, matches: bracket, structure } as BracketResult;
}

// Keep the old hydrate method referenced by existing code if needed, or update it
// But since we are likely replacing usage, we can leave the file as is for now.
// However, the original file exported hydrateAndLayout which was used by other files.
// I must include it!

// Hydrate bracket data and compute layout positions
export function hydrateAndLayout(data: { matches: Match[][], structure: BracketStructure }): Match[][] {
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
  // Note: calculateLayout is imported from another file potentially
  // If not, I need to check where it came from. In the original file it was imported.
  // "import { calculateLayout } from '@/lib/layoutCalculator';"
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

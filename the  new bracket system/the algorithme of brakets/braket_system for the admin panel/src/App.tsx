import { useState, useEffect, useCallback } from 'react';
import { BracketSVG } from '@/components/BracketSVG';
import { buildSmartBracket, generateTeamNames } from '@/utils/bracketAlgorithm';
import { calculateLayout } from '@/utils/layoutCalculator';
import type { Match, BracketStructure, LayoutDimensions } from '@/types/bracket';

export function App() {
  const [teamCount, setTeamCount] = useState<number>(8);
  const [teamsInput, setTeamsInput] = useState<string>('');
  const [bracket, setBracket] = useState<Match[][]>([]);
  const [structure, setStructure] = useState<BracketStructure | null>(null);
  const [dimensions, setDimensions] = useState<LayoutDimensions>({
    ROUND_WIDTH: 280,
    MATCH_HEIGHT: 70,
    GAP: 50
  });
  const [champion, setChampion] = useState<string | null>(null);

  const generateBracket = useCallback((teams: string[]) => {
    const result = buildSmartBracket(teams);
    if (!result) return;

    const { bracket: newBracket, structure: newStructure } = result;
    const newDimensions = calculateLayout(newBracket, newStructure);

    setBracket(newBracket);
    setStructure(newStructure);
    setDimensions(newDimensions);
    setChampion(null);
  }, []);

  const handleGenerateByCount = useCallback(() => {
    if (teamCount < 2 || teamCount > 128) {
      alert('Please enter a number between 2 and 128');
      return;
    }

    const teams = generateTeamNames(teamCount);
    generateBracket(teams);
  }, [teamCount, generateBracket]);

  const handleGenerateByNames = useCallback(() => {
    const input = teamsInput.trim();
    if (!input) {
      alert('Please enter team names separated by commas');
      return;
    }

    const teams = input.split(',').map(t => t.trim()).filter(Boolean);
    if (teams.length < 2) {
      alert('Please enter at least 2 teams');
      return;
    }

    generateBracket(teams);
  }, [teamsInput, generateBracket]);

  const handleSelectWinner = useCallback((roundIndex: number, matchIndex: number, team: string, seed: number | null) => {
    setBracket(prevBracket => {
      // Deep clone the bracket to avoid mutation issues
      const newBracket = prevBracket.map(round => 
        round.map(match => ({ ...match }))
      );

      // Update references after cloning
      for (let r = 1; r < newBracket.length; r++) {
        newBracket[r].forEach(match => {
          if (match.prevMatch1Index) {
            match.prevMatch1 = newBracket[match.prevMatch1Index.round][match.prevMatch1Index.match];
          }
          if (match.prevMatch2Index) {
            match.prevMatch2 = newBracket[match.prevMatch2Index.round][match.prevMatch2Index.match];
          }
        });
      }

      const currentMatch = newBracket[roundIndex][matchIndex];
      
      // Set the winner
      currentMatch.winner = team;
      currentMatch.winnerSeed = seed;

      // If this is the final match, set the champion
      if (roundIndex === newBracket.length - 1) {
        setChampion(team);
      }

      // Propagate winner to the next match
      if (currentMatch.nextMatchIndex) {
        const { round: nextRound, match: nextMatchIdx, slot } = currentMatch.nextMatchIndex;
        const nextMatch = newBracket[nextRound][nextMatchIdx];
        
        // Clear downstream results if changing a winner
        clearDownstreamResults(newBracket, nextRound, nextMatchIdx, slot, team, seed);
        
        if (slot === 1) {
          nextMatch.team1 = team;
          nextMatch.seed1 = seed;
        } else {
          nextMatch.team2 = team;
          nextMatch.seed2 = seed;
        }
      }

      // Recalculate layout to update positions
      if (structure) {
        const newDimensions = calculateLayout(newBracket, structure);
        setDimensions(newDimensions);
      }

      return newBracket;
    });
  }, [structure]);

  // Clear downstream results when a winner is changed
  const clearDownstreamResults = (
    bracket: Match[][],
    roundIndex: number,
    matchIndex: number,
    slot: 1 | 2,
    newTeam: string,
    _newSeed: number | null
  ) => {
    const match = bracket[roundIndex][matchIndex];
    
    // Get the old team in this slot
    const oldTeam = slot === 1 ? match.team1 : match.team2;
    
    // If the old team was the winner, we need to clear it and propagate
    if (match.winner === oldTeam && oldTeam !== newTeam) {
      match.winner = null;
      match.winnerSeed = null;
      
      // Clear the champion if this affects the final
      if (roundIndex === bracket.length - 1) {
        setChampion(null);
      }
      
      // Propagate clearing to next matches
      if (match.nextMatchIndex) {
        const { round: nextRound, match: nextMatchIdx, slot: nextSlot } = match.nextMatchIndex;
        const nextMatch = bracket[nextRound][nextMatchIdx];
        
        if (nextSlot === 1) {
          nextMatch.team1 = null;
          nextMatch.seed1 = null;
        } else {
          nextMatch.team2 = null;
          nextMatch.seed2 = null;
        }
        
        // Recursively clear if this team was also a winner downstream
        if (nextMatch.winner === oldTeam) {
          clearDownstreamResults(bracket, nextRound, nextMatchIdx, nextSlot, '', null);
        }
      }
    }
  };

  const handleResetBracket = useCallback(() => {
    if (structure) {
      // Regenerate the bracket with the same number of teams
      const teams = generateTeamNames(structure.totalTeams);
      generateBracket(teams);
    }
  }, [structure, generateBracket]);

  // Generate default bracket on mount
  useEffect(() => {
    handleGenerateByCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-slate-900 text-white font-sans">
      {/* Controls */}
      <div className="p-4 bg-slate-950 flex flex-wrap gap-3 items-center shadow-lg">
        <label className="text-sm text-slate-400">Number of Teams:</label>
        <input
          type="number"
          min={2}
          max={128}
          value={teamCount}
          onChange={(e) => setTeamCount(parseInt(e.target.value) || 2)}
          className="w-24 px-3 py-2 rounded-md border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={handleGenerateByCount}
          className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
        >
          Generate by Count
        </button>

        <div className="w-0.5 h-8 bg-slate-700 mx-2 hidden sm:block" />

        <input
          type="text"
          value={teamsInput}
          onChange={(e) => setTeamsInput(e.target.value)}
          placeholder="Or enter team names separated by commas (e.g., Team A, Team B, Team C...)"
          className="flex-1 min-w-64 px-3 py-2 rounded-md border border-slate-700 bg-slate-800 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          onClick={handleGenerateByNames}
          className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
        >
          Generate by Names
        </button>

        <div className="w-0.5 h-8 bg-slate-700 mx-2 hidden sm:block" />

        <button
          onClick={handleResetBracket}
          className="px-5 py-2 rounded-md bg-slate-700 hover:bg-slate-600 text-white font-semibold transition-colors cursor-pointer"
        >
          Reset Results
        </button>
      </div>

      {/* Info bar */}
      {structure && (
        <div className="px-4 py-3 bg-slate-800 border-b border-slate-700 text-sm text-slate-400 flex items-center justify-between">
          <div>
            <span className="font-semibold text-slate-300">Bracket Info:</span>{' '}
            {structure.totalTeams} teams • {structure.rounds} rounds • {structure.byes} BYE{structure.byes !== 1 ? 's' : ''} in Round 1
          </div>
          {champion && (
            <div className="flex items-center gap-2 text-yellow-400 font-semibold">
              <span className="text-xl">🏆</span>
              <span>Champion: {champion}</span>
            </div>
          )}
        </div>
      )}

      {/* Instructions */}
      <div className="px-4 py-2 bg-slate-800/50 border-b border-slate-700 text-xs text-slate-500">
        <span className="text-emerald-400">💡 Tip:</span> Click on a team name to select them as the winner. The winner will automatically advance to the next round.
      </div>

      {/* Bracket container */}
      <div className="w-screen h-[calc(100vh-160px)] overflow-hidden relative">
        {bracket.length > 0 && structure && (
          <BracketSVG 
            bracket={bracket} 
            structure={structure} 
            dimensions={dimensions}
            onSelectWinner={handleSelectWinner}
          />
        )}
      </div>
    </div>
  );
}

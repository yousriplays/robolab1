import { describe, it, expect } from 'vitest';
import { buildSmartBracket, generateTeamNames } from '@/lib/bracketTools2';
import { hydrateAndLayout } from '@/lib/bracketAlgorithm';
import type { Match } from '@/types/bracket';

describe('bracket generation', () => {
  it('builds and layouts 8 teams', () => {
    const names = generateTeamNames(8);
    const res = buildSmartBracket(names);
    expect(res).not.toBeNull();
    if (!res) return;
    const { matches, structure } = res;
    expect(structure.totalTeams).toBe(8);
    expect(structure.rounds).toBe(3);

    const hydrated = hydrateAndLayout({ structure, matches: matches as Match[][], champion: null });
    // Should have 3 rounds
    expect(hydrated.length).toBe(3);

    // Each match must have x,y,width,height
    hydrated.forEach((round) => {
      round.forEach((m) => {
        expect(typeof m.x).toBe('number');
        expect(typeof m.y).toBe('number');
        expect(typeof m.width).toBe('number');
        expect(typeof m.height).toBe('number');
      });
    });
  });
});
import type { Match, BracketStructure, LayoutDimensions } from '@/types/bracket';

export function calculateLayout(bracket: Match[][], structure: BracketStructure): LayoutDimensions {
  const numTeams = structure.totalTeams;



  let MATCH_HEIGHT = 70;
  let GAP = 50;

  if (numTeams <= 4) {
    MATCH_HEIGHT = 80;
    GAP = 60;
  } else if (numTeams <= 8) {
    MATCH_HEIGHT = 70;
    GAP = 50;
  } else if (numTeams <= 16) {
    MATCH_HEIGHT = 60;
    GAP = 40;
  } else if (numTeams <= 32) {
    MATCH_HEIGHT = 50;
    GAP = 30;
  } else {
    MATCH_HEIGHT = 40;
    GAP = 20;
  }

  // Pre-scan for lines to adjust global MATCH_HEIGHT
  let maxLines = 1;
  for (const round of bracket) {
    for (const match of round) {
      const t1 = match.team1 || '';
      const t2 = match.team2 || '';
      const l1 = (typeof t1 === 'string' ? t1 : String(t1)).split(/\/n|\\n/).length;
      const l2 = (typeof t2 === 'string' ? t2 : String(t2)).split(/\/n|\\n/).length;
      maxLines = Math.max(maxLines, l1, l2);
    }
  }

  // Adjust height for lines
  if (maxLines > 1) {
    const lineHeight = 16;
    const extra = (maxLines - 1) * lineHeight * 2; // *2 because 2 teams per match
    MATCH_HEIGHT += extra;
    GAP += (maxLines - 1) * 10;
  }

  const SLOT_HEIGHT = MATCH_HEIGHT + GAP;

  // Calculate dynamic widths for each round
  let currentX = 50;
  const GAP_X = 40; // Horizontal gap between rounds

  for (let r = 0; r < bracket.length; r++) {
    let maxContentWidth = 240; // Minimum width

    // Find the widest match in this round
    for (let m = 0; m < bracket[r].length; m++) {
      const match = bracket[r][m];
      const team1 = match.team1 || 'TBD';
      const team2 = match.team2 || 'TBD';

      const getWidth = (text: string) => {
        if (typeof text !== 'string') return 240;
        const lines = text.split(/\/n|\\n/);
        const maxLineLen = Math.max(...lines.map(l => l.length));
        return maxLineLen * 8 + 60; // Approx 8px char width + 60px padding
      };

      maxContentWidth = Math.max(maxContentWidth, getWidth(team1), getWidth(team2));
    }

    // Apply width and x-position to all matches in this round
    for (let m = 0; m < bracket[r].length; m++) {
      const match = bracket[r][m];
      match.x = currentX;
      match.height = MATCH_HEIGHT;
      match.width = maxContentWidth;
    }

    currentX += maxContentWidth + GAP_X;
  }

  // Generate symmetrical bracket slots for balanced visual distribution
  // This creates a mirrored bracket where matches are evenly spaced
  // Example for 8 teams: [0, 4, 2, 6, 1, 5, 3, 7] -> symmetrical top-to-bottom
  function generateSymmetricalSlots(count: number): number[] {
    if (count === 1) return [0];
    if (count === 2) return [0, 1];

    const half = Math.floor(count / 2);
    const topHalf = generateSymmetricalSlots(half);
    const slots: number[] = [];

    // Interleave top and bottom halves for symmetry
    for (let i = 0; i < topHalf.length; i++) {
      slots.push(topHalf[i] * 2);           // Top half
      slots.push(topHalf[i] * 2 + 1);       // Bottom half (mirrored)
    }

    return slots;
  }

  // Position Round 1 matches with symmetrical distribution
  if (bracket[0]) {
    const matchCount = bracket[0].length;
    const symmetricalSlots = generateSymmetricalSlots(matchCount);

    bracket[0].forEach((match, index) => {
      // Use symmetrical slot mapping instead of sequential originalSlot
      const visualSlot = symmetricalSlots[index];
      match.y = visualSlot * SLOT_HEIGHT + 50;
    });
  }

  // Position Round 2 matches
  if (bracket.length > 1) {
    bracket[1].forEach((match) => {
      const slot1 = match.originalSlot1;
      const slot2 = match.originalSlot2;

      if (slot1 !== null && slot1 !== undefined && slot2 !== null && slot2 !== undefined) {
        const y1 = slot1 * SLOT_HEIGHT + 50;
        const y2 = slot2 * SLOT_HEIGHT + 50;
        match.y = (y1 + y2) / 2;
      } else if (slot1 !== null && slot1 !== undefined) {
        match.y = slot1 * SLOT_HEIGHT + 50;
      } else if (slot2 !== null && slot2 !== undefined) {
        match.y = slot2 * SLOT_HEIGHT + 50;
      }
    });
  }

  // Position Round 3+ matches
  for (let r = 2; r < bracket.length; r++) {
    bracket[r].forEach((match) => {
      const p1 = match.prevMatch1;
      const p2 = match.prevMatch2;

      if (p1 && p2) {
        match.y = ((p1.y || 0) + (p2.y || 0)) / 2;
      } else if (p1) {
        match.y = p1.y;
      } else if (p2) {
        match.y = p2.y;
      }
    });
  }

  return { ROUND_WIDTH: 240, MATCH_HEIGHT, GAP };
}

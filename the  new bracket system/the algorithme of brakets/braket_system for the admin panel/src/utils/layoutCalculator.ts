import type { Match, BracketStructure, LayoutDimensions } from '@/types/bracket';

export function calculateLayout(bracket: Match[][], structure: BracketStructure): LayoutDimensions {
  const numTeams = structure.totalTeams;
  
  const ROUND_WIDTH = 280;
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
  
  const SLOT_HEIGHT = MATCH_HEIGHT + GAP;
  
  // Set dimensions for all matches
  for (let r = 0; r < bracket.length; r++) {
    for (let m = 0; m < bracket[r].length; m++) {
      const match = bracket[r][m];
      match.x = r * ROUND_WIDTH + 50;
      match.height = MATCH_HEIGHT;
      match.width = 240;
    }
  }
  
  // Position Round 1 matches
  if (bracket[0]) {
    bracket[0].forEach((match) => {
      match.y = (match.originalSlot || 0) * SLOT_HEIGHT + 50;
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
  
  return { ROUND_WIDTH, MATCH_HEIGHT, GAP };
}

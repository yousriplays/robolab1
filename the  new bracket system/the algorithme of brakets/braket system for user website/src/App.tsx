import { useState, useEffect, useRef, useCallback } from 'react';
import * as d3 from 'd3';
import type { Match, MatchData, BracketStructure, BracketData } from '@/types/bracket';

// Sample bracket data from admin panel
const SAMPLE_BRACKET_DATA: BracketData = {
  structure: {
    totalTeams: 8,
    bracketSize: 8,
    rounds: 3,
    byes: 0
  },
  matches: [
    // Round 1 (Quarterfinals)
    [
      { team1: "Team Alpha", team2: "Team Beta", seed1: 1, seed2: 8, winner: "Team Alpha", matchNumber: 1, roundIndex: 0, matchIndex: 0, originalSlot: 0, prevMatch1Index: null, prevMatch2Index: null },
      { team1: "Team Gamma", team2: "Team Delta", seed1: 4, seed2: 5, winner: "Team Delta", matchNumber: 2, roundIndex: 0, matchIndex: 1, originalSlot: 1, prevMatch1Index: null, prevMatch2Index: null },
      { team1: "Team Epsilon", team2: "Team Zeta", seed1: 3, seed2: 6, winner: "Team Epsilon", matchNumber: 3, roundIndex: 0, matchIndex: 2, originalSlot: 2, prevMatch1Index: null, prevMatch2Index: null },
      { team1: "Team Eta", team2: "Team Theta", seed1: 2, seed2: 7, winner: "Team Eta", matchNumber: 4, roundIndex: 0, matchIndex: 3, originalSlot: 3, prevMatch1Index: null, prevMatch2Index: null }
    ],
    // Round 2 (Semifinals)
    [
      { team1: "Team Alpha", team2: "Team Delta", seed1: 1, seed2: 5, winner: "Team Alpha", matchNumber: 1, roundIndex: 1, matchIndex: 0, originalSlot1: 0, originalSlot2: 1, prevMatch1Index: { round: 0, match: 0 }, prevMatch2Index: { round: 0, match: 1 } },
      { team1: "Team Epsilon", team2: "Team Eta", seed1: 3, seed2: 2, winner: "Team Eta", matchNumber: 2, roundIndex: 1, matchIndex: 1, originalSlot1: 2, originalSlot2: 3, prevMatch1Index: { round: 0, match: 2 }, prevMatch2Index: { round: 0, match: 3 } }
    ],
    // Round 3 (Finals)
    [
      { team1: "Team Alpha", team2: "Team Eta", seed1: 1, seed2: 2, winner: "Team Alpha", matchNumber: 1, roundIndex: 2, matchIndex: 0, prevMatch1Index: { round: 1, match: 0 }, prevMatch2Index: { round: 1, match: 1 } }
    ]
  ],
  champion: "Team Alpha"
};

function getRoundNames(totalRounds: number): string[] {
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

function hydrateAndLayout(data: BracketData): Match[][] {
  const bracket: Match[][] = [];
  const numTeams = data.structure.totalTeams;
  
  // Sizing based on team count
  const ROUND_WIDTH = 260;
  let MATCH_HEIGHT = 70;
  let GAP = 50;
  const MATCH_WIDTH = 220;
  
  if (numTeams <= 4) {
    MATCH_HEIGHT = 80;
    GAP = 60;
  } else if (numTeams <= 8) {
    MATCH_HEIGHT = 70;
    GAP = 50;
  } else if (numTeams <= 16) {
    MATCH_HEIGHT = 60;
    GAP = 40;
  } else {
    MATCH_HEIGHT = 50;
    GAP = 30;
  }
  
  const SLOT_HEIGHT = MATCH_HEIGHT + GAP;
  
  // First pass: create match objects with layout
  data.matches.forEach((round, roundIdx) => {
    bracket.push([]);
    round.forEach((matchData: MatchData, matchIdx) => {
      const match: Match = {
        ...matchData,
        x: roundIdx * ROUND_WIDTH + 50,
        y: 0,
        width: MATCH_WIDTH,
        height: MATCH_HEIGHT,
        prevMatch1: null,
        prevMatch2: null
      };
      bracket[roundIdx].push(match);
      
      // Position Round 1
      if (roundIdx === 0) {
        match.y = (matchData.originalSlot || matchIdx) * SLOT_HEIGHT + 60;
      }
    });
  });
  
  // Second pass: link references and position later rounds
  bracket.forEach((round, roundIdx) => {
    round.forEach((match) => {
      const data = match as MatchData;
      
      if (data.prevMatch1Index) {
        match.prevMatch1 = bracket[data.prevMatch1Index.round]?.[data.prevMatch1Index.match] || null;
      }
      if (data.prevMatch2Index) {
        match.prevMatch2 = bracket[data.prevMatch2Index.round]?.[data.prevMatch2Index.match] || null;
      }
      
      // Position rounds 2+
      if (roundIdx >= 1) {
        const slot1 = (match as MatchData).originalSlot1;
        const slot2 = (match as MatchData).originalSlot2;
        
        if (slot1 !== null && slot1 !== undefined && slot2 !== null && slot2 !== undefined) {
          match.y = ((slot1 + slot2) / 2) * SLOT_HEIGHT + 60;
        } else if (match.prevMatch1 && match.prevMatch2) {
          match.y = (match.prevMatch1.y + match.prevMatch2.y) / 2;
        } else if (match.prevMatch1) {
          match.y = match.prevMatch1.y;
        } else if (match.prevMatch2) {
          match.y = match.prevMatch2.y;
        }
      }
    });
  });
  
  // Third pass: re-position rounds 3+ based on actual parent positions
  for (let r = 2; r < bracket.length; r++) {
    bracket[r].forEach((match) => {
      if (match.prevMatch1 && match.prevMatch2) {
        match.y = (match.prevMatch1.y + match.prevMatch2.y) / 2;
      }
    });
  }
  
  return bracket;
}

export function App() {
  const [bracket, setBracket] = useState<Match[][]>([]);
  const [structure, setStructure] = useState<BracketStructure | null>(null);
  const [champion, setChampion] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270 degrees
  
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  
  // Load and hydrate bracket data
  useEffect(() => {
    const hydrated = hydrateAndLayout(SAMPLE_BRACKET_DATA);
    setBracket(hydrated);
    setStructure(SAMPLE_BRACKET_DATA.structure);
    setChampion(SAMPLE_BRACKET_DATA.champion);
  }, []);
  
  // Center and fill function
  const centerAndFill = useCallback(() => {
    if (!svgRef.current || bracket.length === 0 || !zoomRef.current) return;
    
    const svg = d3.select(svgRef.current);
    
    let maxX = 0;
    let maxY = 0;
    
    bracket.forEach(round => {
      round.forEach(match => {
        maxX = Math.max(maxX, match.x + match.width);
        maxY = Math.max(maxY, match.y + match.height + 50);
      });
    });
    
    const container = svgRef.current.parentElement;
    if (!container) return;
    
    const width = container.clientWidth;
    const height = container.clientHeight;
    
    // Swap dimensions if rotated 90 or 270 degrees
    const isVertical = rotation === 90 || rotation === 270;
    const bracketW = isVertical ? maxY : maxX;
    const bracketH = isVertical ? maxX : maxY;
    
    const scaleX = (width - 80) / bracketW;
    const scaleY = (height - 80) / bracketH;
    const scale = Math.min(scaleX, scaleY, 1.5);
    
    const scaledWidth = bracketW * scale;
    const scaledHeight = bracketH * scale;
    const offsetX = (width - scaledWidth) / 2;
    const offsetY = (height - scaledHeight) / 2;
    
    const transform = d3.zoomIdentity.translate(offsetX, offsetY).scale(scale);
    
    svg.transition().duration(300).call(zoomRef.current.transform, transform);
  }, [bracket, rotation]);
  
  // Initialize D3 zoom
  useEffect(() => {
    if (!svgRef.current) return;
    
    const svg = d3.select(svgRef.current);
    
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        const layer = svg.select<SVGGElement>('#zoomLayer');
        layer.attr('transform', event.transform.toString());
      });
    
    svg.call(zoom);
    zoomRef.current = zoom;
    
    return () => {
      svg.on('.zoom', null);
    };
  }, []);
  
  // Apply rotation when changed
  useEffect(() => {
    if (bracket.length === 0) return;
    setTimeout(centerAndFill, 100);
  }, [rotation, bracket, centerAndFill]);
  
  // Render bracket
  useEffect(() => {
    if (!svgRef.current || bracket.length === 0 || !structure) return;
    
    const svg = d3.select(svgRef.current);
    const layer = svg.select<SVGGElement>('#zoomLayer');
    
    layer.selectAll('*').remove();
    
    const roundNames = getRoundNames(structure.rounds);
    
    // Create a group for all bracket content (this will be rotated)
    const content = layer.append('g').attr('id', 'bracketContent');
    
    // Calculate bracket bounds for rotation center
    let maxX = 0;
    let maxY = 0;
    bracket.forEach(round => {
      round.forEach(match => {
        maxX = Math.max(maxX, match.x + match.width);
        maxY = Math.max(maxY, match.y + match.height + 50);
      });
    });
    
    const centerX = maxX / 2;
    const centerY = maxY / 2;
    
    // Apply rotation to content group around its center
    content.attr('transform', `rotate(${rotation}, ${centerX}, ${centerY})`);
    
    // Round labels
    bracket.forEach((round, r) => {
      if (round.length === 0) return;
      const firstMatch = round[0];
      
      content.append('text')
        .attr('x', firstMatch.x + firstMatch.width / 2)
        .attr('y', 30)
        .attr('font-size', '14px')
        .attr('font-weight', '600')
        .attr('fill', '#94a3b8')
        .attr('text-anchor', 'middle')
        .text(roundNames[r]);
    });
    
    // Connection lines
    for (let r = 1; r < bracket.length; r++) {
      bracket[r].forEach((match) => {
        [match.prevMatch1, match.prevMatch2].forEach((prev) => {
          if (!prev) return;
          
          content.append('path')
            .attr('fill', 'none')
            .attr('stroke', '#475569')
            .attr('stroke-width', 2)
            .attr('d', `
              M ${prev.x + prev.width} ${prev.y + prev.height / 2}
              C ${prev.x + prev.width + 25} ${prev.y + prev.height / 2},
                ${match.x - 25} ${match.y + match.height / 2},
                ${match.x} ${match.y + match.height / 2}
            `);
        });
      });
    }
    
    // Match boxes
    bracket.forEach((round, roundIdx) => {
      round.forEach((match) => {
        const g = content.append('g')
          .attr('transform', `translate(${match.x},${match.y})`);
        
        const w = match.width;
        const h = match.height;
        const halfH = h / 2;
        const fontSize = '13px';
        const seedFontSize = '10px';
        
        // Background
        g.append('rect')
          .attr('width', w)
          .attr('height', h)
          .attr('fill', '#1e293b')
          .attr('stroke', match.winner ? '#22c55e' : '#334155')
          .attr('stroke-width', 2)
          .attr('rx', 8);
        
        // Divider
        g.append('line')
          .attr('x1', 0)
          .attr('x2', w)
          .attr('y1', halfH)
          .attr('y2', halfH)
          .attr('stroke', '#334155');
        
        // Team 1
        const t1Winner = match.winner === match.team1 && match.team1;
        if (t1Winner) {
          g.append('rect')
            .attr('x', 2)
            .attr('y', 2)
            .attr('width', w - 4)
            .attr('height', halfH - 3)
            .attr('fill', '#166534')
            .attr('rx', 6);
        }
        
        if (match.team1) {
          if (match.seed1) {
            g.append('text')
              .attr('x', 8)
              .attr('y', halfH / 2 + 4)
              .attr('font-size', seedFontSize)
              .attr('fill', '#64748b')
              .text(`#${match.seed1}`);
          }
          
          const textX = match.seed1 ? 32 : 8;
          const maxLen = 16;
          const displayName = match.team1.length > maxLen ? match.team1.slice(0, maxLen - 1) + '…' : match.team1;
          
          g.append('text')
            .attr('x', textX)
            .attr('y', halfH / 2 + 4)
            .attr('font-size', fontSize)
            .attr('fill', t1Winner ? '#4ade80' : 'white')
            .attr('font-weight', t1Winner ? '600' : '400')
            .text(displayName);
          
          if (t1Winner) {
            g.append('text')
              .attr('x', w - 18)
              .attr('y', halfH / 2 + 4)
              .attr('font-size', '12px')
              .attr('fill', '#4ade80')
              .text('✓');
          }
        } else {
          g.append('text')
            .attr('x', 8)
            .attr('y', halfH / 2 + 4)
            .attr('font-size', fontSize)
            .attr('fill', '#64748b')
            .attr('font-style', 'italic')
            .text('TBD');
        }
        
        // Team 2
        const t2Winner = match.winner === match.team2 && match.team2;
        if (t2Winner) {
          g.append('rect')
            .attr('x', 2)
            .attr('y', halfH + 1)
            .attr('width', w - 4)
            .attr('height', halfH - 3)
            .attr('fill', '#166534')
            .attr('rx', 6);
        }
        
        if (match.team2) {
          if (match.seed2) {
            g.append('text')
              .attr('x', 8)
              .attr('y', halfH + halfH / 2 + 4)
              .attr('font-size', seedFontSize)
              .attr('fill', '#64748b')
              .text(`#${match.seed2}`);
          }
          
          const textX = match.seed2 ? 32 : 8;
          const maxLen = 16;
          const displayName = match.team2.length > maxLen ? match.team2.slice(0, maxLen - 1) + '…' : match.team2;
          
          g.append('text')
            .attr('x', textX)
            .attr('y', halfH + halfH / 2 + 4)
            .attr('font-size', fontSize)
            .attr('fill', t2Winner ? '#4ade80' : 'white')
            .attr('font-weight', t2Winner ? '600' : '400')
            .text(displayName);
          
          if (t2Winner) {
            g.append('text')
              .attr('x', w - 18)
              .attr('y', halfH + halfH / 2 + 4)
              .attr('font-size', '12px')
              .attr('fill', '#4ade80')
              .text('✓');
          }
        } else {
          g.append('text')
            .attr('x', 8)
            .attr('y', halfH + halfH / 2 + 4)
            .attr('font-size', fontSize)
            .attr('fill', '#64748b')
            .attr('font-style', 'italic')
            .text('TBD');
        }
        
        // Champion banner
        const isFinal = roundIdx === bracket.length - 1;
        if (isFinal && match.winner) {
          const bannerW = 120;
          const banner = g.append('g')
            .attr('transform', `translate(${w / 2}, ${h + 16})`);
          
          banner.append('rect')
            .attr('x', -bannerW / 2)
            .attr('y', -10)
            .attr('width', bannerW)
            .attr('height', 22)
            .attr('fill', '#fbbf24')
            .attr('rx', 4);
          
          banner.append('text')
            .attr('x', 0)
            .attr('y', 4)
            .attr('text-anchor', 'middle')
            .attr('font-size', '11px')
            .attr('font-weight', '700')
            .attr('fill', '#1e293b')
            .text('🏆 CHAMPION');
        }
      });
    });
    
    // Auto center after render
    setTimeout(centerAndFill, 100);
  }, [bracket, structure, rotation, centerAndFill]);
  
  // Toggle between 0° and 90°
  const handleRotate = () => {
    setRotation((prev) => prev === 0 ? 90 : 0);
  };
  
  return (
    <div className="h-screen bg-slate-900 text-white font-sans flex flex-col overflow-hidden">
      {/* Header */}
      <div className="p-3 bg-slate-950 flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2">
          <span className="text-xl">🏆</span>
          <h1 className="text-lg font-bold">Tournament Bracket</h1>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={centerAndFill}
            className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
            </svg>
            <span className="hidden sm:inline">Center & Fill</span>
            <span className="sm:hidden">Center</span>
          </button>
          
          <button
            onClick={handleRotate}
            className="px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span className="hidden sm:inline">Rotate 90°</span>
            <span className="sm:hidden">Rotate</span>
          </button>
          
          {/* Rotation indicator */}
          {rotation !== 0 && (
            <span className="px-2 py-1 rounded bg-slate-700 text-xs text-slate-300">
              {rotation}°
            </span>
          )}
        </div>
      </div>
      
      {/* Info bar */}
      {structure && (
        <div className="px-3 py-2 bg-slate-800 border-b border-slate-700 text-xs sm:text-sm text-slate-400 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-300">Info:</span>
            <span>{structure.totalTeams} teams</span>
            <span className="text-slate-600">•</span>
            <span>{structure.rounds} rounds</span>
            {structure.byes > 0 && (
              <>
                <span className="text-slate-600">•</span>
                <span>{structure.byes} BYE{structure.byes !== 1 ? 's' : ''}</span>
              </>
            )}
          </div>
          {champion && (
            <div className="flex items-center gap-1.5 text-yellow-400 font-semibold">
              <span>🏆</span>
              <span className="hidden sm:inline">Champion:</span>
              <span>{champion}</span>
            </div>
          )}
        </div>
      )}
      
      {/* Mobile hint */}
      <div className="px-3 py-1.5 bg-slate-800/50 border-b border-slate-700 text-xs text-slate-500 flex items-center gap-2 sm:hidden">
        <span className="text-blue-400">💡</span>
        <span>Pinch to zoom • Drag to pan</span>
      </div>
      
      {/* Bracket SVG */}
      <div className="flex-1 overflow-hidden">
        <svg 
          ref={svgRef} 
          className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
        >
          <g id="zoomLayer"></g>
        </svg>
      </div>
      
      {/* Footer */}
      <div className="px-3 py-2 bg-slate-950 border-t border-slate-800 text-xs text-slate-500 text-center">
        <span className="hidden sm:inline">Drag to pan • Scroll to zoom • </span>
        <span className="text-slate-400">Winners highlighted in green</span>
      </div>
    </div>
  );
}

import { useEffect, useRef, useCallback } from 'react';
import * as d3 from 'd3';
import type { Match, BracketStructure, LayoutDimensions } from '@/types/bracket';
import { getRoundNames } from '@/utils/bracketAlgorithm';

interface BracketSVGProps {
  bracket: Match[][];
  structure: BracketStructure;
  dimensions: LayoutDimensions;
  onSelectWinner: (roundIndex: number, matchIndex: number, team: string, seed: number | null) => void;
}

export function BracketSVG({ bracket, structure, dimensions, onSelectWinner }: BracketSVGProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const renderBracket = useCallback(() => {
    if (!svgRef.current || bracket.length === 0) return;

    const svg = d3.select(svgRef.current);
    const layer = svg.select<SVGGElement>('#zoomLayer');
    
    // Clear previous content
    layer.selectAll('*').remove();

    const roundNames = getRoundNames(structure.rounds);

    // Round labels
    bracket.forEach((round, r) => {
      if (round.length === 0) return;
      const firstMatch = round[0];
      layer.append('text')
        .attr('class', 'round-label')
        .attr('x', (firstMatch.x || 0) + 120)
        .attr('y', 25)
        .attr('font-size', '14px')
        .attr('font-weight', '600')
        .attr('fill', '#94a3b8')
        .attr('text-anchor', 'middle')
        .text(roundNames[r]);
    });

    // Draw connection lines
    for (let r = 1; r < bracket.length; r++) {
      bracket[r].forEach((match) => {
        if (match.prevMatch1) {
          const p1 = match.prevMatch1;
          layer.append('path')
            .attr('class', 'link')
            .attr('fill', 'none')
            .attr('stroke', '#475569')
            .attr('stroke-width', 2)
            .attr('d', `
              M ${(p1.x || 0) + (p1.width || 0)} ${(p1.y || 0) + (p1.height || 0) / 2}
              C ${(p1.x || 0) + (p1.width || 0) + 40} ${(p1.y || 0) + (p1.height || 0) / 2},
                ${(match.x || 0) - 40} ${(match.y || 0) + (match.height || 0) / 2},
                ${match.x || 0} ${(match.y || 0) + (match.height || 0) / 2}
            `);
        }

        if (match.prevMatch2) {
          const p2 = match.prevMatch2;
          layer.append('path')
            .attr('class', 'link')
            .attr('fill', 'none')
            .attr('stroke', '#475569')
            .attr('stroke-width', 2)
            .attr('d', `
              M ${(p2.x || 0) + (p2.width || 0)} ${(p2.y || 0) + (p2.height || 0) / 2}
              C ${(p2.x || 0) + (p2.width || 0) + 40} ${(p2.y || 0) + (p2.height || 0) / 2},
                ${(match.x || 0) - 40} ${(match.y || 0) + (match.height || 0) / 2},
                ${match.x || 0} ${(match.y || 0) + (match.height || 0) / 2}
            `);
        }
      });
    }

    // Draw matches
    bracket.forEach((round, roundIdx) => {
      round.forEach((match, matchIdx) => {
        const g = layer.append('g')
          .attr('class', 'match')
          .attr('transform', `translate(${match.x || 0},${match.y || 0})`);

        const matchWidth = match.width || 240;
        const matchHeight = match.height || 70;
        const halfHeight = matchHeight / 2;

        // Background rect
        g.append('rect')
          .attr('width', matchWidth)
          .attr('height', matchHeight)
          .attr('fill', '#1e293b')
          .attr('stroke', '#334155')
          .attr('stroke-width', 2)
          .attr('rx', 8);

        // Divider line
        g.append('line')
          .attr('x1', 0)
          .attr('x2', matchWidth)
          .attr('y1', halfHeight)
          .attr('y2', halfHeight)
          .attr('stroke', '#334155')
          .attr('stroke-width', 1);

        // Check if match is final and has winner (champion)
        const isFinal = roundIdx === bracket.length - 1;
        const hasChampion = isFinal && match.winner !== null;

        // Team 1 button area
        const team1Group = g.append('g')
          .attr('class', 'team1-btn');

        // Team 1 clickable background
        const team1Bg = team1Group.append('rect')
          .attr('x', 2)
          .attr('y', 2)
          .attr('width', matchWidth - 4)
          .attr('height', halfHeight - 3)
          .attr('fill', match.winner === match.team1 && match.team1 ? '#166534' : 'transparent')
          .attr('rx', 6)
          .attr('cursor', match.team1 ? 'pointer' : 'default');

        if (match.team1) {
          team1Bg
            .on('mouseenter', function() {
              if (match.winner !== match.team1) {
                d3.select(this).attr('fill', '#374151');
              }
            })
            .on('mouseleave', function() {
              d3.select(this).attr('fill', match.winner === match.team1 ? '#166534' : 'transparent');
            })
            .on('click', function(event) {
              event.stopPropagation();
              if (match.team1) {
                onSelectWinner(roundIdx, matchIdx, match.team1, match.seed1);
              }
            });

          // Seed number
          if (match.seed1) {
            team1Group.append('text')
              .attr('x', 10)
              .attr('y', halfHeight / 2 + 4)
              .attr('font-size', '10px')
              .attr('fill', '#64748b')
              .attr('pointer-events', 'none')
              .text(`#${match.seed1}`);
          }

          // Team name
          team1Group.append('text')
            .attr('x', match.seed1 ? 32 : 10)
            .attr('y', halfHeight / 2 + 4)
            .attr('font-size', '13px')
            .attr('fill', match.winner === match.team1 ? '#4ade80' : 'white')
            .attr('font-weight', match.winner === match.team1 ? '600' : '400')
            .attr('pointer-events', 'none')
            .text(match.team1);

          // Winner indicator
          if (match.winner === match.team1) {
            team1Group.append('text')
              .attr('x', matchWidth - 25)
              .attr('y', halfHeight / 2 + 4)
              .attr('font-size', '14px')
              .attr('fill', '#4ade80')
              .attr('pointer-events', 'none')
              .text('✓');
          }
        } else {
          team1Group.append('text')
            .attr('x', 10)
            .attr('y', halfHeight / 2 + 4)
            .attr('font-size', '13px')
            .attr('fill', '#64748b')
            .attr('font-style', 'italic')
            .attr('pointer-events', 'none')
            .text('TBD');
        }

        // Team 2 button area
        const team2Group = g.append('g')
          .attr('class', 'team2-btn');

        // Team 2 clickable background
        const team2Bg = team2Group.append('rect')
          .attr('x', 2)
          .attr('y', halfHeight + 1)
          .attr('width', matchWidth - 4)
          .attr('height', halfHeight - 3)
          .attr('fill', match.winner === match.team2 && match.team2 ? '#166534' : 'transparent')
          .attr('rx', 6)
          .attr('cursor', match.team2 ? 'pointer' : 'default');

        if (match.team2) {
          team2Bg
            .on('mouseenter', function() {
              if (match.winner !== match.team2) {
                d3.select(this).attr('fill', '#374151');
              }
            })
            .on('mouseleave', function() {
              d3.select(this).attr('fill', match.winner === match.team2 ? '#166534' : 'transparent');
            })
            .on('click', function(event) {
              event.stopPropagation();
              if (match.team2) {
                onSelectWinner(roundIdx, matchIdx, match.team2, match.seed2);
              }
            });

          // Seed number
          if (match.seed2) {
            team2Group.append('text')
              .attr('x', 10)
              .attr('y', halfHeight + halfHeight / 2 + 4)
              .attr('font-size', '10px')
              .attr('fill', '#64748b')
              .attr('pointer-events', 'none')
              .text(`#${match.seed2}`);
          }

          // Team name
          team2Group.append('text')
            .attr('x', match.seed2 ? 32 : 10)
            .attr('y', halfHeight + halfHeight / 2 + 4)
            .attr('font-size', '13px')
            .attr('fill', match.winner === match.team2 ? '#4ade80' : 'white')
            .attr('font-weight', match.winner === match.team2 ? '600' : '400')
            .attr('pointer-events', 'none')
            .text(match.team2);

          // Winner indicator
          if (match.winner === match.team2) {
            team2Group.append('text')
              .attr('x', matchWidth - 25)
              .attr('y', halfHeight + halfHeight / 2 + 4)
              .attr('font-size', '14px')
              .attr('fill', '#4ade80')
              .attr('pointer-events', 'none')
              .text('✓');
          }
        } else {
          team2Group.append('text')
            .attr('x', 10)
            .attr('y', halfHeight + halfHeight / 2 + 4)
            .attr('font-size', '13px')
            .attr('fill', '#64748b')
            .attr('font-style', 'italic')
            .attr('pointer-events', 'none')
            .text('TBD');
        }

        // Show champion banner for finals winner
        if (hasChampion) {
          const championBanner = g.append('g')
            .attr('transform', `translate(${matchWidth / 2}, ${matchHeight + 15})`);
          
          championBanner.append('rect')
            .attr('x', -60)
            .attr('y', -10)
            .attr('width', 120)
            .attr('height', 24)
            .attr('fill', '#fbbf24')
            .attr('rx', 4);

          championBanner.append('text')
            .attr('x', 0)
            .attr('y', 5)
            .attr('text-anchor', 'middle')
            .attr('font-size', '12px')
            .attr('font-weight', '700')
            .attr('fill', '#1e293b')
            .text('🏆 CHAMPION');
        }
      });
    });

    // Auto-fit bracket
    autoFitBracket(svg, bracket);
  }, [bracket, structure, dimensions, onSelectWinner]);

  const autoFitBracket = (
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    bracket: Match[][]
  ) => {
    let maxX = 0;
    let maxY = 0;

    bracket.forEach(round => {
      round.forEach(match => {
        maxX = Math.max(maxX, (match.x || 0) + (match.width || 0));
        maxY = Math.max(maxY, (match.y || 0) + (match.height || 0));
      });
    });

    const container = svgRef.current?.parentElement;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;

    const scaleX = (width - 100) / maxX;
    const scaleY = (height - 100) / maxY;
    const scale = Math.min(scaleX, scaleY, 1);

    if (zoomRef.current) {
      const transform = d3.zoomIdentity.translate(50, 50).scale(scale);
      svg.call(zoomRef.current.transform, transform);
    }
  };

  useEffect(() => {
    renderBracket();
  }, [renderBracket]);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const layer = svg.select<SVGGElement>('#zoomLayer');

    // Initialize zoom
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 3])
      .on('zoom', (event) => {
        layer.attr('transform', event.transform);
      });

    svg.call(zoom);
    zoomRef.current = zoom;

    return () => {
      svg.on('.zoom', null);
    };
  }, []);

  return (
    <svg 
      ref={svgRef} 
      className="w-full h-full cursor-grab active:cursor-grabbing"
    >
      <defs>
        <marker 
          id="arrowhead" 
          markerWidth="10" 
          markerHeight="10"
          refX="9" 
          refY="3" 
          orient="auto"
        >
          <polygon points="0 0, 10 3, 0 6" fill="#475569" />
        </marker>
      </defs>
      <g id="zoomLayer"></g>
    </svg>
  );
}

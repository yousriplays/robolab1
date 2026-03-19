import { useEffect, useRef, useCallback, useState } from 'react';
import * as d3 from 'd3';
import type { BracketData, BracketStructure, Match } from '@/types/bracket';

interface DbMatchRow {
  id?: number | string;
  round_number?: number;
  match_number?: number;
  team1_id?: number | string;
  team2_id?: number | string;
  team1?: { name?: string; rank_position?: number };
  team2?: { name?: string; rank_position?: number };
  winner?: { name?: string };
}
import { hydrateAndLayout, getRoundNames } from '@/lib/bracketAlgorithm';
import { Button } from '@/components/ui/button';
import { RotateCw, RotateCcw, Maximize2, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';

interface BracketD3ViewerProps {
  bracketData?: BracketData;
  className?: string;
  categoryId?: number;
  divisionId?: number;
  isAdmin?: boolean;
  onMatchClick?: (match: Match) => void;
}

const SAMPLE_BRACKET_DATA: BracketData = {
  structure: { totalTeams: 8, bracketSize: 8, rounds: 3, byes: 0, firstRoundMatches: 4, actualMatches: 7 },
  matches: [
    [
      { team1: 'Team Alpha', team2: 'Team Beta', seed1: 1, seed2: 8, winner: 'Team Alpha', winnerSeed: null, matchNumber: 1, roundIndex: 0, matchIndex: 0, originalSlot: 0, prevMatch1Index: null, prevMatch2Index: null, isBye: false },
      { team1: 'Team Gamma', team2: 'Team Delta', seed1: 4, seed2: 5, winner: 'Team Delta', winnerSeed: null, matchNumber: 2, roundIndex: 0, matchIndex: 1, originalSlot: 1, prevMatch1Index: null, prevMatch2Index: null, isBye: false },
      { team1: 'Team Epsilon', team2: 'Team Zeta', seed1: 3, seed2: 6, winner: 'Team Epsilon', winnerSeed: null, matchNumber: 3, roundIndex: 0, matchIndex: 2, originalSlot: 2, prevMatch1Index: null, prevMatch2Index: null, isBye: false },
      { team1: 'Team Eta', team2: 'Team Theta', seed1: 2, seed2: 7, winner: 'Team Eta', winnerSeed: null, matchNumber: 4, roundIndex: 0, matchIndex: 3, originalSlot: 3, prevMatch1Index: null, prevMatch2Index: null, isBye: false }
    ],
    [
      { team1: 'Team Alpha', team2: 'Team Delta', seed1: 1, seed2: 5, winner: 'Team Alpha', winnerSeed: null, matchNumber: 1, roundIndex: 1, matchIndex: 0, originalSlot1: 0, originalSlot2: 1, prevMatch1Index: { round: 0, match: 0 }, prevMatch2Index: { round: 0, match: 1 }, isBye: false },
      { team1: 'Team Epsilon', team2: 'Team Eta', seed1: 3, seed2: 2, winner: 'Team Eta', winnerSeed: null, matchNumber: 2, roundIndex: 1, matchIndex: 1, originalSlot1: 2, originalSlot2: 3, prevMatch1Index: { round: 0, match: 2 }, prevMatch2Index: { round: 0, match: 3 }, isBye: false }
    ],
    [
      { team1: 'Team Alpha', team2: 'Team Eta', seed1: 1, seed2: 2, winner: 'Team Alpha', winnerSeed: null, matchNumber: 1, roundIndex: 2, matchIndex: 0, prevMatch1Index: { round: 1, match: 0 }, prevMatch2Index: { round: 1, match: 1 }, isBye: false }
    ]
  ],
  champion: 'Team Alpha'
};

import { useMatches, useRealtimeMatches } from '@/hooks/useTournamentData';
import { useQueryClient } from '@tanstack/react-query';

export function BracketD3Viewer({ bracketData, className, categoryId, divisionId, isAdmin, onMatchClick }: BracketD3ViewerProps) {
  const queryClient = useQueryClient();
  const { data: matchesFromDb = [] } = useMatches(categoryId, divisionId);
  useRealtimeMatches();

  const data = bracketData || SAMPLE_BRACKET_DATA;
  const [bracket, setBracket] = useState<Match[][]>([]);
  const [structure, setStructure] = useState(data.structure);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const lastFitKeyRef = useRef<string>('');

  // Build bracket layout from DB matches (if provided) or fallback to bracketData/sample
  const buildBracketFromMatches = (matchesInput: DbMatchRow[]): BracketData | null => {
    if (!matchesInput || matchesInput.length === 0) return null;

    const rounds = Math.max(...matchesInput.map((m) => m.round_number || 1));
    const uniqueTeamIds = new Set<string>();
    matchesInput.forEach((m) => { if (m.team1_id) uniqueTeamIds.add(String(m.team1_id)); if (m.team2_id) uniqueTeamIds.add(String(m.team2_id)); });
    const totalTeams = uniqueTeamIds.size || 0;
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, totalTeams))));
    const byes = bracketSize - totalTeams;

    const structure: BracketStructure = {
      totalTeams,
      bracketSize,
      rounds,
      byes,
      firstRoundMatches: bracketSize / 2,
      actualMatches: 0,
    };

    const roundsArr: Match[][] = [];
    const firstRoundCount = bracketSize / 2;
    for (let r = 1; r <= rounds; r++) {
      let roundMatches = matchesInput
        .filter((m) => (m.round_number || 1) === r)
        .sort((a, b) => (a.match_number || 0) - (b.match_number || 0))
        .map((m, idx) => {
          const roundIndex = r - 1;
          const matchNumber = m.match_number || idx + 1;
          const matchIndex = matchNumber - 1;

          const match: Match = {
            id: m.id,
            team1: m.team1?.name || null,
            team2: m.team2?.name || null,
            team1_id: m.team1_id,
            team2_id: m.team2_id,
            seed1: m.team1?.rank_position ?? null,
            seed2: m.team2?.rank_position ?? null,
            // Robust BYE detection
            isBye: r === 1 && (!m.team1?.name || !m.team2?.name || m.team1?.name === 'TBD' || m.team2?.name === 'TBD'),
            winner: m.winner?.name || null,
            winnerSeed: null,
            matchNumber,
            roundIndex,
            matchIndex,
            prevMatch1Index: r > 1 ? { round: r - 2, match: matchIndex * 2 } : null,
            prevMatch2Index: r > 1 ? { round: r - 2, match: matchIndex * 2 + 1 } : null,
          };

          if (r === 1) {
            match.originalSlot = matchIndex;
          } else if (r === 2) {
            match.originalSlot1 = matchIndex * 2;
            match.originalSlot2 = matchIndex * 2 + 1;
          }
          return match;
        });

      // FILL GAP: Ensure Round 1 has exactly firstRoundCount matches
      if (r === 1) {
        const filledMatches: Match[] = new Array(firstRoundCount).fill(null);
        roundMatches.forEach(m => {
          if (m.matchIndex < firstRoundCount) {
            filledMatches[m.matchIndex] = m;
          }
        });

        for (let i = 0; i < firstRoundCount; i++) {
          if (!filledMatches[i]) {
            filledMatches[i] = {
              team1: null,
              team2: null,
              seed1: null,
              seed2: null,
              isBye: true,
              winner: null,
              winnerSeed: null,
              matchNumber: i + 1,
              roundIndex: 0,
              matchIndex: i,
              originalSlot: i,
              prevMatch1Index: null,
              prevMatch2Index: null,
            };
          }
        }
        roundMatches = filledMatches;
      }

      roundsArr.push(roundMatches);
    }

    structure.actualMatches = roundsArr[0]?.length ?? 0;
    return { structure, matches: roundsArr, champion: (matchesInput.find((m) => m.round_number === rounds && m.winner)?.winner?.name) || null };
  };

  useEffect(() => {
    // if DB has matches for selected category/division, use those
    if (matchesFromDb && matchesFromDb.length > 0) {
      const built = buildBracketFromMatches(matchesFromDb as DbMatchRow[]);
      if (built) {
        const hydrated = hydrateAndLayout(built);
        setBracket(hydrated);
        setStructure(built.structure);
        return;
      }
    }

    // when categoryId/divisionId are set but no matches, show empty - user expects their saved bracket
    if (categoryId != null && divisionId != null && (!matchesFromDb || matchesFromDb.length === 0)) {
      setBracket([]);
      setStructure({ totalTeams: 0, bracketSize: 0, rounds: 0, byes: 0, firstRoundMatches: 0, actualMatches: 0 });
      lastFitKeyRef.current = '';
      return;
    }

    // fallback: explicit bracketData or sample (e.g. demo mode)
    const hydrated = hydrateAndLayout(data);
    setBracket(hydrated);
    setStructure(data.structure);
  }, [matchesFromDb, data, categoryId, divisionId]);

  const centerAndFill = useCallback(() => {
    if (!svgRef.current || bracket.length === 0 || !zoomRef.current) return;
    const svg = d3.select(svgRef.current);

    let maxX = 0;
    let maxY = 0;

    bracket.forEach(round => {
      round.forEach(match => {
        maxX = Math.max(maxX, (match.x || 0) + (match.width || 0));
        maxY = Math.max(maxY, (match.y || 0) + (match.height || 0) + 50);
      });
    });

    const container = svgRef.current.parentElement;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;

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
    d3.select(svgRef.current).transition().duration(300).call(zoomRef.current!.transform, transform);
  }, [bracket, rotation]);

  const render = useCallback(() => {
    if (!svgRef.current || bracket.length === 0 || !structure) return;

    const svg = d3.select(svgRef.current);
    const layer = svg.select<SVGGElement>('#zoomLayer');
    layer.selectAll('*').remove();

    const roundNames = getRoundNames(structure.rounds);

    // Create a group for bracket content so rotation can be applied
    const content = layer.append('g').attr('id', 'bracketContent');

    // Compute bounds for center
    let maxX = 0;
    let maxY = 0;
    bracket.forEach(round => round.forEach(m => { maxX = Math.max(maxX, (m.x || 0) + (m.width || 0)); maxY = Math.max(maxY, (m.y || 0) + (m.height || 0) + 50); }));
    const centerX = maxX / 2;
    const centerY = maxY / 2;

    // Apply rotation around center
    content.attr('transform', `rotate(${rotation}, ${centerX}, ${centerY})`);

    // Round labels
    bracket.forEach((round, r) => {
      if (round.length === 0) return;
      const firstMatch = round[0];
      content.append('text')
        .attr('x', (firstMatch.x || 0) + 120)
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
          // If the previous match was a BYE, we might want to hide the connector OR keep it to show flow?
          // If we hide the BYE node completely, a connector coming from "empty space" looks weird.
          // BUT: The team effectively starts in Round 2.
          // So we should hide the connector if the source match is a BYE.
          if (prev.isBye) return;

          content.append('path')
            .attr('fill', 'none')
            .attr('stroke', '#475569')
            .attr('stroke-width', 2)
            .attr('d', `M ${(prev.x || 0) + (prev.width || 0)} ${(prev.y || 0) + (prev.height || 0) / 2} C ${(prev.x || 0) + (prev.width || 0) + 25} ${(prev.y || 0) + (prev.height || 0) / 2}, ${(match.x || 0) - 25} ${(match.y || 0) + (match.height || 0) / 2}, ${match.x || 0} ${(match.y || 0) + (match.height || 0) / 2}`);
        });
      });
    }

    // Match boxes
    bracket.forEach((round) => {
      round.forEach((match) => {
        const g = content.append('g').attr('transform', `translate(${match.x},${match.y})`);

        // Hide BYE matches OR matches with only one team (defensive check)
        // This ensures "Team X + TBD" matches are never displayed
        const hasOnlyOneTeam = (match.team1 && !match.team2) || (!match.team1 && match.team2);
        const shouldHide = match.isBye || (match.roundIndex === 0 && hasOnlyOneTeam);

        if (shouldHide) {
          g.attr('display', 'none').style('pointer-events', 'none');
          return; // Skip rendering this match entirely
        }

        const w = match.width || 240;
        const h = match.height || 70;
        const halfH = h / 2;

        const isClickable = isAdmin && onMatchClick && (match.team1 || match.team2);

        // Match container
        g.append('rect')
          .attr('width', w)
          .attr('height', h)
          .attr('fill', '#1e293b')
          .attr('stroke', match.winner ? '#22c55e' : '#334155')
          .attr('stroke-width', 2)
          .attr('rx', 8)
          .style('cursor', isClickable ? 'pointer' : 'default')
          .on('click', () => {
            // Disable click for BYE matches even if they weren't hidden (but they are)
            if (isClickable && !match.isBye) onMatchClick(match);
          });

        g.append('line')
          .attr('x1', 0)
          .attr('x2', w)
          .attr('y1', halfH)
          .attr('y2', halfH)
          .attr('stroke', '#334155');

        const renderMultiLineText = (text: string, x: number, y: number, color: string) => {
          if (typeof text !== 'string') text = String(text || '');
          const lines = text.split(/\/n|\\n/);
          const textEl = g.append('text')
            .attr('x', x)
            .attr('y', y)
            .attr('font-size', '13px')
            .attr('fill', color)
            .style('pointer-events', 'none')
            .style('dominant-baseline', 'middle');

          if (lines.length === 1) {
            textEl.text(lines[0]);
          } else {
            // center vertically: shift up by half total height
            const lineHeightEm = 1.2;
            const startDy = -((lines.length - 1) * lineHeightEm) / 2;

            lines.forEach((line, i) => {
              textEl.append('tspan')
                .attr('x', x)
                .attr('dy', i === 0 ? `${startDy}em` : `${lineHeightEm}em`)
                .text(line);
            });
          }
        };

        // team 1
        if (match.team1) {
          renderMultiLineText(match.team1, 8, halfH / 2 + 4, match.winner === match.team1 ? '#4ade80' : 'white');
        } else {
          g.append('text').attr('x', 8).attr('y', halfH / 2 + 4).attr('font-size', '13px').attr('fill', '#64748b').attr('font-style', 'italic').text('TBD')
            .style('pointer-events', 'none');
        }

        // team 2
        if (match.team2) {
          renderMultiLineText(match.team2, 8, halfH + halfH / 2 + 4, match.winner === match.team2 ? '#4ade80' : 'white');
        } else {
          g.append('text').attr('x', 8).attr('y', halfH + halfH / 2 + 4).attr('font-size', '13px').attr('fill', '#64748b').attr('font-style', 'italic').text('TBD')
            .style('pointer-events', 'none');
        }
      });
    });

    // Auto-fit only when bracket structure changes - avoids constant re-centering (shaking)
    const roundKey = bracket.map(r => r.length).join(',');
    if (roundKey && lastFitKeyRef.current !== roundKey) {
      lastFitKeyRef.current = roundKey;
      setTimeout(() => centerAndFill(), 50);
    }
  }, [bracket, structure, rotation, centerAndFill, isAdmin, onMatchClick]);

  // init zoom + touch support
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

    // allow touch-based panning/zooming and prevent page scroll while interacting with the bracket
    if (svgRef.current) {
      svgRef.current.style.touchAction = 'none';

      // Prevent page scroll/zoom when interacting with the SVG on mobile and add simple pointer feedback
      const onTouch = (e: TouchEvent) => { e.preventDefault(); };
      const onPointerDown = () => svgRef.current && svgRef.current.classList.add('grabbing');
      const onPointerUp = () => svgRef.current && svgRef.current.classList.remove('grabbing');

      svgRef.current.addEventListener('touchstart', onTouch, { passive: false });
      svgRef.current.addEventListener('touchmove', onTouch, { passive: false });
      svgRef.current.addEventListener('pointerdown', onPointerDown as EventListener);

      // debug helper: log when touchstart reaches the SVG (remove after debugging)
      const debugTouch = (e: TouchEvent) => { console.debug('BracketD3Viewer touchstart, touches:', e.touches?.length); };
      svgRef.current.addEventListener('touchstart', debugTouch);

      window.addEventListener('pointerup', onPointerUp as EventListener);

      const svgEl = svgRef.current;
      return () => {
        svg.on('.zoom', null);
        if (svgEl) {
          svgEl.removeEventListener('touchstart', onTouch as EventListener);
          svgEl.removeEventListener('touchmove', onTouch as EventListener);
          svgEl.removeEventListener('pointerdown', onPointerDown as EventListener);
          svgEl.removeEventListener('touchstart', debugTouch as EventListener);
        }
        window.removeEventListener('pointerup', onPointerUp as EventListener);
      };
    }

    return () => {
      svg.on('.zoom', null);
    };
  }, []);

  useEffect(() => {
    render();
  }, [render]);

  const rotateClockwise = () => setRotation((r) => (r === 270 ? 0 : (r + 90) as 0 | 90 | 180 | 270));
  const rotateCounter = () => setRotation((r) => (r === 0 ? 270 : (r - 90) as 0 | 90 | 180 | 270));
  const resetView = () => centerAndFill();

  const zoomIn = () => {
    if (!svgRef.current || !zoomRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.transition().duration(200).call(zoomRef.current.scaleBy.bind(zoomRef.current), 1.25);
  };
  const zoomOut = () => {
    if (!svgRef.current || !zoomRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.transition().duration(200).call(zoomRef.current.scaleBy.bind(zoomRef.current), 0.8);
  };

  const hasBracket = bracket.length > 0;
  const showEmptyState = !hasBracket && categoryId != null && divisionId != null;

  return (
    <div className={`glass-card p-4 overflow-hidden ${className || ''}`}>
      <div className="flex items-center gap-2 mb-3">
        <Button onClick={rotateCounter} variant="ghost" size="sm"><RotateCcw className="w-4 h-4" /></Button>
        <Button onClick={rotateClockwise} variant="ghost" size="sm"><RotateCw className="w-4 h-4" /></Button>
        <Button onClick={zoomIn} variant="ghost" size="sm"><ZoomIn className="w-4 h-4" /></Button>
        <Button onClick={zoomOut} variant="ghost" size="sm"><ZoomOut className="w-4 h-4" /></Button>
        <Button onClick={resetView} variant="ghost" size="sm"><Maximize2 className="w-4 h-4" /></Button>
        <Button type="button" onClick={async () => {
          if (categoryId != null && divisionId != null) {
            await queryClient.refetchQueries({ queryKey: ['matches'] });
          } else {
            const hydrated = hydrateAndLayout(data);
            setBracket(hydrated);
            setStructure(data.structure);
            lastFitKeyRef.current = '';
            setTimeout(centerAndFill, 100);
          }
        }} variant="outline" size="sm"><RefreshCw className="w-4 h-4" /> Refresh</Button>
      </div>

      <div className="relative w-full h-[60vh] md:h-[72vh] lg:h-[80vh]" style={{ touchAction: 'none' }}>
        {showEmptyState && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground z-10 bg-background/80">
            <p className="text-lg font-medium">No bracket available</p>
            <p className="text-sm mt-1 text-center px-4">Generate a bracket above to get started.</p>
          </div>
        )}
        <svg ref={svgRef} className="w-full h-full d3-zoomable cursor-grab active:cursor-grabbing" style={{ touchAction: 'none' }}>
          <g id="zoomLayer" />
        </svg>
      </div>
    </div>
  );
}

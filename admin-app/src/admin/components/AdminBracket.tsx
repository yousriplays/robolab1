import { useCallback, useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { Match, BracketStructure } from '@/types/bracket';
import { Button } from '@/components/ui/button';
import { RotateCw, RotateCcw, Maximize2, RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';

interface LayoutDimensions {
  width: number;
  height: number;
}

interface AdminBracketProps {
  bracket: Match[][];
  structure: BracketStructure;
  dimensions?: LayoutDimensions;
  onSelectWinner?: (roundIndex: number, matchIndex: number, team: string, seed: number | null) => void;
  onRenameTeam?: (roundIndex: number, matchIndex: number, slot: 'team1' | 'team2') => void;
}

export function AdminBracket({ bracket, structure, dimensions, onSelectWinner, onRenameTeam }: AdminBracketProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const lastFitKeyRef = useRef<string>('');
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);

  const centerAndFill = useCallback(() => {
    if (!svgRef.current || bracket.length === 0 || !zoomRef.current) return;
    const svg = d3.select(svgRef.current);

    let maxX = 0;
    let maxY = 0;
    bracket.forEach(round => round.forEach(m => { maxX = Math.max(maxX, m.x + m.width); maxY = Math.max(maxY, m.y + m.height + 50); }));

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
    d3.select(svgRef.current).transition().duration(250).call(zoomRef.current!.transform, transform);
  }, [bracket, rotation]);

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

    // touch handling for mobile: prevent page scroll when interacting with bracket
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
      const debugTouch = (e: TouchEvent) => { console.debug('AdminBracket touchstart, touches:', e.touches?.length); };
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
    // render
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    const layer = svg.select<SVGGElement>('#zoomLayer');
    layer.selectAll('*').remove();

    const content = layer.append('g').attr('id', 'bracketContent');

    // compute center for rotation
    let maxX = 0;
    let maxY = 0;
    bracket.forEach(round => round.forEach(m => { maxX = Math.max(maxX, m.x + m.width); maxY = Math.max(maxY, m.y + m.height + 50); }));
    const centerX = maxX / 2;
    const centerY = maxY / 2;
    content.attr('transform', `rotate(${rotation}, ${centerX}, ${centerY})`);

    // Draw matches
    bracket.forEach((round, r) => {
      round.forEach((match) => {
        const g = content.append('g').attr('transform', `translate(${match.x},${match.y})`).style('cursor', 'pointer');

        // Hide BYE matches strictly
        if (match.isBye) {
          g.attr('opacity', 0).style('pointer-events', 'none');
          // We still append elements so D3 doesn't crash on selections if any, or we can just return early?
          // If we return early, we might break some indexing if any logic relies on querySelectorAll order.
          // Opacity 0 is safer.
        }

        const w = match.width;
        const h = match.height;
        const half = h / 2;

        g.append('rect').attr('width', w).attr('height', h).attr('rx', 6).attr('fill', '#0f172a').attr('stroke', '#334155');
        g.append('line').attr('x1', 0).attr('x2', w).attr('y1', half).attr('y2', half).attr('stroke', '#334155');

        // team1 (overlay for click + right-click rename - show overlay when we have either handler)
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
            const lineHeight = 14;
            const totalHeight = (lines.length - 1) * lineHeight;
            const startDy = -totalHeight / 2;

            lines.forEach((line, i) => {
              textEl.append('tspan')
                .attr('x', x)
                .attr('dy', i === 0 ? startDy : lineHeight)
                .text(line);
            });
          }
        };

        // team1 (overlay for click + right-click rename - show overlay when we have either handler)
        const hasT1Overlay = (onSelectWinner && match.team1) || onRenameTeam;
        if (hasT1Overlay) {
          g.append('rect').attr('x', 0).attr('y', 0).attr('width', w).attr('height', half).attr('fill', 'transparent').style('cursor', 'pointer')
            .on('click', (event: MouseEvent) => { event.stopPropagation(); if (onSelectWinner && match.team1) onSelectWinner(r, match.matchIndex!, match.team1, match.seed1 ?? null); })
            .on('contextmenu', (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); onRenameTeam?.(r, match.matchIndex!, 'team1'); });
        }
        renderMultiLineText(match.team1 || 'TBD', 10, half / 2 + 4, match.winner === match.team1 ? '#4ade80' : 'white');

        // team2 (overlay for click + right-click rename)
        const hasT2Overlay = (onSelectWinner && match.team2) || onRenameTeam;
        if (hasT2Overlay) {
          g.append('rect').attr('x', 0).attr('y', half).attr('width', w).attr('height', half).attr('fill', 'transparent').style('cursor', 'pointer')
            .on('click', (event: MouseEvent) => { event.stopPropagation(); if (onSelectWinner && match.team2) onSelectWinner(r, match.matchIndex!, match.team2, match.seed2 ?? null); })
            .on('contextmenu', (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); onRenameTeam?.(r, match.matchIndex!, 'team2'); });
        }
        renderMultiLineText(match.team2 || 'TBD', 10, half + half / 2 + 4, match.winner === match.team2 ? '#4ade80' : 'white');
      });
    });

    // draw connectors
    for (let r = 1; r < bracket.length; r++) {
      bracket[r].forEach((match) => {
        [match.prevMatch1, match.prevMatch2].forEach((prev) => {
          if (!prev) return;
          content.append('path')
            .attr('fill', 'none')
            .attr('stroke', '#475569')
            .attr('stroke-width', 2)
            .attr('d', `M ${(prev.x || 0) + (prev.width || 0)} ${(prev.y || 0) + (prev.height || 0) / 2} C ${(prev.x || 0) + (prev.width || 0) + 25} ${(prev.y || 0) + (prev.height || 0) / 2}, ${(match.x || 0) - 25} ${(match.y || 0) + (match.height || 0) / 2}, ${match.x || 0} ${(match.y || 0) + (match.height || 0) / 2}`);
        });
      });
    }

    // Fit only when bracket structure changes - avoids shaking
    const roundKey = bracket.map(r => r.length).join(',');
    if (roundKey && lastFitKeyRef.current !== roundKey) {
      lastFitKeyRef.current = roundKey;
      setTimeout(centerAndFill, 50);
    }
  }, [bracket, rotation, centerAndFill]);

  const rotateClockwise = () => setRotation((r) => (r === 270 ? 0 : (r + 90) as 0 | 90 | 180 | 270));
  const rotateCounter = () => setRotation((r) => (r === 0 ? 270 : (r - 90) as 0 | 90 | 180 | 270));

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

  return (
    <div className="glass-card p-4 overflow-hidden">
      <div className="flex items-center gap-2 mb-3">
        <Button onClick={rotateCounter} variant="ghost" size="sm"><RotateCcw className="w-4 h-4" /></Button>
        <Button onClick={rotateClockwise} variant="ghost" size="sm"><RotateCw className="w-4 h-4" /></Button>
        <Button onClick={zoomIn} variant="ghost" size="sm"><ZoomIn className="w-4 h-4" /></Button>
        <Button type="button" onClick={zoomOut} variant="ghost" size="sm"><ZoomOut className="w-4 h-4" /></Button>
        <Button type="button" onClick={centerAndFill} variant="ghost" size="sm"><Maximize2 className="w-4 h-4" /></Button>
        <Button type="button" onClick={() => centerAndFill()} variant="outline" size="sm"><RefreshCw className="w-4 h-4" /> Reset</Button>
      </div>

      <div className="w-full h-[60vh] md:h-[72vh] lg:h-[80vh]" style={{ touchAction: 'none' }}>
        <svg ref={svgRef} className="w-full h-full d3-zoomable cursor-grab active:cursor-grabbing" style={{ touchAction: 'none' }}>
          <g id="zoomLayer"></g>
        </svg>
      </div>

      <div className="text-sm text-muted-foreground mt-2">Admin bracket rendering is active. Tap a team to record a winner. Right-click a team to rename it.</div>
    </div>
  );
}

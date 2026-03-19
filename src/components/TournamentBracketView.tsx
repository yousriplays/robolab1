import { useState, useEffect } from "react";
import { BracketD3Viewer } from "@/components/BracketD3Viewer";
import { cn } from "@/lib/utils";

interface TournamentBracketViewProps {
  categoryId: number;
  divisionId: number;
}

export function TournamentBracketView({ categoryId, divisionId }: TournamentBracketViewProps) {
  // We replace the old group-based visual with the new D3 bracket viewer.
  // For now, the D3 viewer uses sample data if no backend bracket is provided.
  return (
    <div className="space-y-8">
      <div className="glass-card p-6">
        <h3 className="font-display font-bold text-lg mb-4">Tournament Bracket</h3>
        <div>
          {/* Use the new D3-based viewer (bound to selected category/division) */}
          <div className="min-h-[420px]">
            {/* lazy import to keep bundle small is possible, but a direct import is fine for now */}
            <BracketD3Viewer categoryId={categoryId} divisionId={divisionId} />
          </div>
        </div>
      </div>
    </div>
  );
}

interface BracketGroupCardProps {
  group: GroupWithTeams;
  isSuiveur: boolean;
  isFinal?: boolean;
}

function BracketGroupCard({ group, isSuiveur, isFinal }: BracketGroupCardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border-2 overflow-hidden transition-all",
        group.is_completed
          ? "border-green-500/50 bg-green-500/5"
          : isSuiveur
            ? "border-primary/30 bg-primary/5"
            : "border-secondary/30 bg-secondary/5",
        isFinal && "border-yellow-500/50 bg-yellow-500/5"
      )}
    >
      {/* Group Header */}
      <div
        className={cn(
          "px-3 py-2 border-b flex items-center justify-between",
          group.is_completed
            ? "border-green-500/30 bg-green-500/10"
            : isSuiveur
              ? "border-primary/20 bg-primary/10"
              : "border-secondary/20 bg-secondary/10",
          isFinal && "border-yellow-500/30 bg-yellow-500/10"
        )}
      >
        <span className="font-display font-semibold text-sm">
          {isFinal ? "🏆 Final" : group.group_name}
        </span>
        {group.is_completed && (
          <CheckCircle className="w-4 h-4 text-green-400" />
        )}
      </div>

      {/* Teams */}
      <div className="p-2 space-y-1">
        {group.group_teams.map((gt) => (
          <div
            key={gt.id}
            className={cn(
              "flex items-center gap-2 px-2 py-1.5 rounded text-sm transition-colors",
              gt.is_winner
                ? "bg-yellow-500/20 border border-yellow-500/30"
                : "bg-muted/30"
            )}
          >
            <div
              className={cn(
                "w-5 h-5 rounded flex items-center justify-center text-xs font-bold shrink-0",
                isSuiveur ? "bg-primary/20 text-primary" : "bg-secondary/20 text-secondary"
              )}
            >
              {gt.team?.logo_url ? (
                <img
                  src={gt.team.logo_url}
                  alt={gt.team.name}
                  className="w-full h-full object-cover rounded"
                />
              ) : (
                gt.team?.name?.charAt(0) || "?"
              )}
            </div>
            <span className="flex-1 truncate font-medium text-xs">
              {gt.team?.name || "TBD"}
            </span>
            {gt.is_winner && (
              <Crown className="w-3 h-3 text-yellow-500 shrink-0" />
            )}
          </div>
        ))}
      </div>

      {/* Winner indicator */}
      {group.is_completed && group.winner && (
        <div className="px-2 pb-2">
          <div className="flex items-center gap-1 text-xs text-yellow-500">
            <Crown className="w-3 h-3" />
            <span className="font-semibold truncate">{group.winner.name}</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface BracketConnectorsProps {
  sourceCount: number;
  targetCount: number;
  isSuiveur: boolean;
}

function BracketConnectors({ sourceCount, targetCount, isSuiveur }: BracketConnectorsProps) {
  // Calculate SVG dimensions
  const sourceSpacing = 100;
  const targetSpacing = sourceCount > 1 ? (sourceCount * sourceSpacing) / Math.max(targetCount, 1) : sourceSpacing;
  const height = Math.max(sourceCount, 1) * sourceSpacing;
  const width = 64;

  // Generate path data for each connection
  const paths: string[] = [];
  
  for (let i = 0; i < sourceCount; i++) {
    // Calculate which target this source connects to
    const targetIndex = Math.min(Math.floor(i / Math.ceil(sourceCount / Math.max(targetCount, 1))), Math.max(targetCount - 1, 0));
    
    const sourceY = (i + 0.5) * sourceSpacing;
    const targetY = targetCount > 0 
      ? (targetIndex + 0.5) * targetSpacing + ((sourceCount - targetCount) * sourceSpacing) / 2 / Math.max(targetCount, 1)
      : height / 2;
    
    // Create a curved path
    const midX = width / 2;
    paths.push(`M 0 ${sourceY} C ${midX} ${sourceY}, ${midX} ${targetY}, ${width} ${targetY}`);
  }

  return (
    <svg
      width={width}
      height={height}
      className="block"
      style={{ minHeight: height }}
    >
      {paths.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="none"
          stroke={isSuiveur ? "hsl(var(--primary))" : "hsl(var(--secondary))"}
          strokeWidth={2}
          opacity={0.5}
        />
      ))}
    </svg>
  );
}

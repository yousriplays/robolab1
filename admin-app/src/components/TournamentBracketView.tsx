import { useState } from "react";
import { BracketD3Viewer } from "@/components/BracketD3Viewer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast"; // Assuming this exists or standard shadcn
import { Loader2, Trophy, Shuffle } from "lucide-react";
import { useTeams, useMatches } from "@/hooks/useTournamentData";
import { apiClient } from "@/services/apiClient";
import { buildSmartBracket } from "@/lib/bracketTools";
import type { Match, Team } from "@/types/bracket";

interface TournamentBracketViewProps {
  categoryId: number;
  divisionId: number;
}

export function TournamentBracketView({ categoryId, divisionId }: TournamentBracketViewProps) {
  const { data: teams, isLoading: isLoadingTeams } = useTeams(categoryId, divisionId);
  const { data: matches, isLoading: isLoadingMatches, refetch: refetchMatches } = useMatches(categoryId, divisionId);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [winnerId, setWinnerId] = useState<string>("");
  const { toast } = useToast();

  const handleGenerateBracket = async () => {
    if (!teams || teams.length < 2) {
      toast({
        title: "Not enough teams",
        description: "You need at least 2 teams to generate a bracket.",
        variant: "destructive",
      });
      return;
    }

    if (matches && matches.length > 0) {
      const confirm = window.confirm("Existing bracket found. Generating a new one will wipe the current matches. Continue?");
      if (!confirm) return;
    }

    setIsGenerating(true);
    try {
      // 1. Generate bracket structure in memory
      // We pass the full team objects so we satisfy the interface { id: number|string, name: string, ... }
      // The Type definition for Team in useTournamentData might need to be compatible, 
      // let's assume it has id and name.
      const teamsForBracket = teams.map(t => ({
        id: t.id,
        name: t.name,
        rank_position: t.rank_position // if available
      }));

      const result = buildSmartBracket(teamsForBracket);

      if (!result) {
        throw new Error("Failed to generate bracket structure.");
      }

      // 2. Prepare payload for DB
      // Flatten the rounds into a single array of match objects
      const dbMatches = result.matches.flat().map(m => ({
        category_id: categoryId,
        division_id: divisionId,
        round_number: m.roundIndex + 1, // 1-based for DB
        match_number: m.matchNumber,
        team1_id: m.team1_id, // Important: using the IDs we preserved!
        team2_id: m.team2_id,
        next_match_id: null // Backend/logic should handle linking if needed, or we rely on rounds
      }));

      // 3. Send to API (bulk create/replace)
      await apiClient.createMatchesBulk(dbMatches);

      toast({
        title: "Success",
        description: "Bracket generated successfully!",
      });

      // 4. Refresh data
      await refetchMatches();

    } catch (error) {
      console.error("Bracket generation failed:", error);
      toast({
        title: "Error",
        description: "Failed to generate bracket. Check console for details.",
        variant: "destructive",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handMatchClick = (match: Match) => {
    // Only allow setting winner if teams are present
    if (!match.team1 || !match.team2) return;

    // Check if match is already decided (optional, maybe allow overriding)
    setSelectedMatch(match);
    setWinnerId(match.winner === match.team1 ? match.team1_id?.toString() || "" : match.winner === match.team2 ? match.team2_id?.toString() || "" : "");
  };

  const handleUpdateWinner = async () => {
    if (!selectedMatch) return;

    try {
      // Find the team name for optimistic update / confirmation
      // We need the database ID of the match. 
      // The Match object from D3 viewer *should* have the ID if it came from DB.
      if (!selectedMatch.id) {
        console.warn("Match has no ID, cannot update. Is it a preview?");
        return;
      }

      // Check which team is the winner
      let winnerTeam: { id: string, name: string } | null = null;
      if (winnerId === selectedMatch.team1_id?.toString()) {
        winnerTeam = { id: selectedMatch.team1_id.toString(), name: selectedMatch.team1 || "" };
      } else if (winnerId === selectedMatch.team2_id?.toString()) {
        winnerTeam = { id: selectedMatch.team2_id.toString(), name: selectedMatch.team2 || "" };
      }

      // Call API
      if (selectedMatch.id) {
        await apiClient.updateMatch(selectedMatch.id, {
          winner_id: winnerTeam?.id || null
          // Backend trigger should advance the winner to the next round automatically
        });
      }

      toast({
        title: "Match Updated",
        description: `Winner set to ${winnerTeam?.name || "None"}`,
      });

      setSelectedMatch(null);
      // Data should refresh via realtime subscription in BracketD3Viewer, but we can also refetch
      // refetchMatches(); 

    } catch (e) {
      console.error("Failed to update match:", e);
      toast({
        title: "Update Failed",
        description: "Could not save match result.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h3 className="font-display font-bold text-lg">Tournament Bracket</h3>
          <p className="text-sm text-muted-foreground">
            {teams?.length || 0} teams registered
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={handleGenerateBracket}
            disabled={isGenerating || isLoadingTeams || !teams || teams.length < 2}
            variant={matches && matches.length > 0 ? "outline" : "default"}
          >
            {isGenerating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Shuffle className="w-4 h-4 mr-2" />}
            {matches && matches.length > 0 ? "Regenerate Bracket" : "Generate Bracket"}
          </Button>
        </div>
      </div>

      <div className="glass-card p-1 min-h-[500px]">
        {isLoadingMatches ? (
          <div className="flex items-center justify-center h-full min-h-[400px]">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <BracketD3Viewer
            categoryId={categoryId}
            divisionId={divisionId}
            isAdmin={true}
            onMatchClick={handMatchClick}
          />
        )}
      </div>

      {/* Winner Selection Dialog */}
      <Dialog open={!!selectedMatch} onOpenChange={(open) => !open && setSelectedMatch(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set Match Winner</DialogTitle>
          </DialogHeader>

          <div className="py-4 space-y-4">
            <div className="flex items-center justify-center p-4 bg-muted/20 rounded-lg">
              <div className="text-center">
                <span className="block font-bold text-lg">{selectedMatch?.team1}</span>
                <span className="text-xs text-muted-foreground">vs</span>
                <span className="block font-bold text-lg">{selectedMatch?.team2}</span>
              </div>
            </div>

            <div className="grid gap-2">
              <label className="text-sm font-medium">Select Winner</label>
              <Select value={winnerId} onValueChange={setWinnerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a winner..." />
                </SelectTrigger>
                <SelectContent>
                  {selectedMatch?.team1_id && (
                    <SelectItem value={selectedMatch.team1_id.toString()}>
                      {selectedMatch.team1}
                    </SelectItem>
                  )}
                  {selectedMatch?.team2_id && (
                    <SelectItem value={selectedMatch.team2_id.toString()}>
                      {selectedMatch.team2}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedMatch(null)}>Cancel</Button>
            <Button onClick={handleUpdateWinner} disabled={!winnerId}>
              <Trophy className="w-4 h-4 mr-2" />
              Save Result
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

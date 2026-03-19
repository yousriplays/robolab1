import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useTeams, useMatches, useCategories, useDivisions } from "@/hooks/useTournamentData";
import { useGroupsWithTeams } from "@/hooks/useGroupData";
import { useAdminRole } from "@/hooks/useAdminRole";
import {
  createTeam,
  deleteTeam,
  updateMatchResult,
  generateBracket,
  deleteAllMatches,
  Team,
} from "@/lib/supabase-queries";
import {
  generateGroupStage,
  setGroupWinner,
  advanceToNextStage,
  GroupWithTeams,
} from "@/lib/group-queries";
import {
  Shield,
  Users,
  Trophy,
  Plus,
  Trash2,
  RefreshCw,
  LogOut,
  Zap,
  CheckCircle,
  Bot,
  Swords,
  Crown,
  ArrowRight,
  Layers,
  ShieldAlert,
} from "lucide-react";
import { hydrateAndLayout } from "@/lib/bracketAlgorithm";
import { buildSmartBracket, generateTeamNames } from "@/lib/bracketTools2";
import { createMatchesBulk } from "@/lib/supabase-queries";
import type { BracketData, BracketStructure, Match } from "@/types/bracket";

interface DbMatchRow {
  round_number?: number;
  match_number?: number;
  category_id?: number;
  division_id?: number;
  team1_id?: string;
  team2_id?: string;
  team1?: { name?: string; rank_position?: number };
  team2?: { name?: string; rank_position?: number };
  winner?: { name?: string };
}
import { AdminBracket } from "@/admin/components/AdminBracket";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<"teams" | "groups">("teams");
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Helper function to consolidate query invalidations
  // This reduces 40+ individual invalidateQueries calls to a single function
  const invalidateTournamentData = (categoryId?: number, divisionId?: number, includeGroups = false) => {
    queryClient.invalidateQueries({
      queryKey: ["matches", categoryId, divisionId]
    });
    queryClient.invalidateQueries({
      queryKey: ["teams", categoryId, divisionId]
    });
    if (includeGroups) {
      queryClient.invalidateQueries({
        queryKey: ["groupsWithTeams", categoryId, divisionId]
      });
    }
  };

  // Use admin role hook for proper server-side authorization check
  const { user, isAdmin, loading, error: adminError } = useAdminRole();

  // Add Team Modal State
  const [addTeamOpen, setAddTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamCategory, setNewTeamCategory] = useState("");
  const [newTeamDivision, setNewTeamDivision] = useState("");
  const [newRobotName, setNewRobotName] = useState("");
  const [addingTeam, setAddingTeam] = useState(false);

  // Generate Groups Modal State
  const [generateGroupsOpen, setGenerateGroupsOpen] = useState(false);
  const [groupCategory, setGroupCategory] = useState("");
  const [groupDivision, setGroupDivision] = useState("");
  const [generatingGroups, setGeneratingGroups] = useState(false);

  // Selected category/division for group management
  const [selectedCategory, setSelectedCategory] = useState<string>("1");
  const [selectedDivision, setSelectedDivision] = useState<string>("2");

  const { data: teams = [] } = useTeams();
  const { data: matches = [] } = useMatches();
  const { data: categories = [] } = useCategories();
  const { data: divisions = [] } = useDivisions();
  const { data: groups = [], refetch: refetchGroups } = useGroupsWithTeams(
    Number(selectedCategory),
    Number(selectedDivision)
  );

  // Admin bracket state (computed from matches for selected category/division)
  const [adminBracket, setAdminBracket] = useState<Match[][]>([]);
  const [adminStructure, setAdminStructure] = useState<BracketStructure | null>(null);

  // In-memory generated bracket (admin tools)
  const [generatedRounds, setGeneratedRounds] = useState<Match[][]>([]);
  const [generatedBracket, setGeneratedBracket] = useState<Match[][]>([]);
  const [generatedStructure, setGeneratedStructure] = useState<BracketStructure | null>(null);
  const [teamCount, setTeamCount] = useState<number>(8);
  const [teamsInput, setTeamsInput] = useState<string>("");

  const handleGenerateByCount = (count: number) => {
    const names = generateTeamNames(count);
    const { matches: rounds, structure } = buildSmartBracket(names);
    setGeneratedRounds(rounds);
    setGeneratedStructure(structure);

    const bracketData: BracketData = { structure, matches: rounds, champion: null };
    const hydrated = hydrateAndLayout(bracketData);
    setGeneratedBracket(hydrated);

    toast({ title: 'Generated bracket', description: `${count} teams generated.` });
  };

  const handleGenerateByNames = (namesText: string) => {
    const names = namesText.trim().split(/\r?\n|,|;/).map(s => s.trim()).filter(Boolean);
    if (names.length < 2) {
      toast({ title: 'Need at least 2 names', variant: 'destructive' });
      return;
    }
    const { matches: rounds, structure } = buildSmartBracket(names);
    setGeneratedRounds(rounds);
    setGeneratedStructure(structure);
    const bracketData: BracketData = { structure, matches: rounds, champion: null };
    const hydrated = hydrateAndLayout(bracketData);
    setGeneratedBracket(hydrated);

    toast({ title: 'Generated bracket', description: `${names.length} teams generated.` });
  };

  const handleSelectWinnerLocal = (roundIndex: number, matchIndex: number, team: string | null, seed?: number | null) => {
    if (!generatedRounds || generatedRounds.length === 0) return;
    const roundsCopy = generatedRounds.map(r => r.map(m => ({ ...m })));
    const match = roundsCopy[roundIndex][matchIndex];
    if (!match) return;
    match.winner = team || null;

    // Advance winner to next round
    if (roundIndex + 1 < roundsCopy.length) {
      const nextIdx = Math.floor(matchIndex / 2);
      const nextMatch = roundsCopy[roundIndex + 1][nextIdx];
      if (nextMatch) {
        if (matchIndex % 2 === 0) {
          nextMatch.team1 = team || null;
          nextMatch.seed1 = seed ?? null;
        } else {
          nextMatch.team2 = team || null;
          nextMatch.seed2 = seed ?? null;
        }
      }

      // Clear downstream beyond next round
      for (let r = roundIndex + 2; r < roundsCopy.length; r++) {
        roundsCopy[r].forEach((m) => {
          m.team1 = null;
          m.team2 = null;
          m.seed1 = null;
          m.seed2 = null;
          m.winner = null;
        });
      }
    }

    setGeneratedRounds(roundsCopy);

    // Compute champion if available
    const lastRound = roundsCopy[roundsCopy.length - 1];
    const champ = lastRound && lastRound[0] && lastRound[0].winner ? lastRound[0].winner : null;

    const bracketData: BracketData = { structure: generatedStructure, matches: roundsCopy, champion: champ };
    const hydrated = hydrateAndLayout(bracketData);
    setGeneratedBracket(hydrated);
  };

  const downloadGeneratedJson = () => {
    if (!generatedRounds || !generatedStructure) return;
    const payload = { structure: generatedStructure, matches: generatedRounds };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bracket-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const saveGeneratedToDb = async () => {
    if (!generatedRounds || !generatedStructure) {
      toast({ title: 'No generated bracket', variant: 'destructive' });
      return;
    }

    try {
      const matchesToCreate: { round_number: number; match_number: number; team1_id: string | null; team2_id: string | null; team1_name_original?: string | null; team2_name_original?: string | null; round_name?: string | null }[] = [];
      for (let r = 0; r < generatedRounds.length; r++) {
        const round = generatedRounds[r];
        for (let i = 0; i < round.length; i++) {
          const m = round[i];
          const team1 = teams.find(t => t.name === m.team1);
          const team2 = teams.find(t => t.name === m.team2);
          matchesToCreate.push({
            round_number: r + 1,
            match_number: i + 1,
            team1_id: team1 ? team1.id : null,
            team2_id: team2 ? team2.id : null,
            round_name: `Round ${r + 1}`,
          });
        }
      }

      await createMatchesBulk(Number(selectedCategory), Number(selectedDivision), matchesToCreate);
      toast({ title: 'Saved', description: 'Generated bracket saved to DB.' });
      invalidateTournamentData(Number(selectedCategory), Number(selectedDivision));
      // clear local generated bracket after save
      setGeneratedRounds([]);
      setGeneratedBracket([]);
      setGeneratedStructure(null);
    } catch (err: unknown) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
    }
  };

  const buildBracketDataFromMatches = (matchesInput: DbMatchRow[]): BracketData | null => {
    if (!matchesInput || matchesInput.length === 0) return null;

    const rounds = Math.max(...matchesInput.map((m) => m.round_number || 1));
    const uniqueTeamIds = new Set<string>();
    matchesInput.forEach((m) => { if (m.team1_id) uniqueTeamIds.add(m.team1_id); if (m.team2_id) uniqueTeamIds.add(m.team2_id); });
    const totalTeams = uniqueTeamIds.size || 0;
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, totalTeams))));
    const byes = bracketSize - totalTeams;

    const structure: BracketStructure = { totalTeams, bracketSize, rounds, byes, firstRoundMatches: bracketSize / 2, actualMatches: bracketSize - 1 };

    const roundsArr: Match[][] = [];
    for (let r = 1; r <= rounds; r++) {
      let roundMatches = matchesInput
        .filter((m) => (m.round_number || 1) === r)
        .sort((a, b) => (a.match_number || 0) - (b.match_number || 0))
        .map((m, idx) => ({
          team1: m.team1?.name || null,
          team2: m.team2?.name || null,
          seed1: m.team1?.rank_position ?? null,
          seed2: m.team2?.rank_position ?? null,
          // Detect BYE if one team is missing/TBD in Round 1
          isBye: r === 1 && (!m.team1 || !m.team2 || m.team2?.name === 'TBD' || m.team1?.name === 'TBD'),
          winner: m.winner?.name || null,
          winnerSeed: null,
          matchNumber: m.match_number || idx + 1,
          roundIndex: r - 1,
          matchIndex: (m.match_number || idx + 1) - 1,
          prevMatch1Index: r > 1 ? { round: r - 2, match: ((m.match_number || 1) - 1) * 2 } : null,
          prevMatch2Index: r > 1 ? { round: r - 2, match: ((m.match_number || 1) - 1) * 2 + 1 } : null,
        } as Match));

      // FILL GAP: If Round 1 has fewer matches than expected (due to missing BYEs in DB), inject them
      if (r === 1) {
        const expectedMatches = structure.firstRoundMatches;
        // Create a sparse array first to place existing matches in their correct slots
        const filledMatches: Match[] = new Array(expectedMatches).fill(null);

        roundMatches.forEach(m => {
          if (m.matchIndex < expectedMatches) {
            filledMatches[m.matchIndex] = m;
          }
        });

        // Fill nulls with BYE placeholders
        for (let i = 0; i < expectedMatches; i++) {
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
              prevMatch1: null,
              prevMatch2: null,
              prevMatch1Index: null,
              prevMatch2Index: null,
              nextMatchIndex: null
            };
          }
        }
        roundMatches = filledMatches;
      }

      roundsArr.push(roundMatches);
    }

    return { structure, matches: roundsArr, champion: (matchesInput.find((m) => m.round_number === rounds && m.winner)?.winner?.name) || null };
  };

  useEffect(() => {
    const filtered = matches.filter((m) => Number(m.category_id) === Number(selectedCategory) && Number(m.division_id) === Number(selectedDivision));
    const bracketData = buildBracketDataFromMatches(filtered);
    if (bracketData) {
      const hydrated = hydrateAndLayout(bracketData);
      setAdminBracket(hydrated);
      setAdminStructure(bracketData.structure);
    } else {
      setAdminBracket([]);
      setAdminStructure(null);
    }
  }, [matches, selectedCategory, selectedDivision]);

  // Redirect if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      navigate("/admin");
    }
  }, [loading, user, navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin");
  };

  const handleAddTeam = async () => {
    if (!newTeamName || !newTeamCategory || !newTeamDivision) {
      toast({
        title: "Missing fields",
        description: "Please fill in all required fields.",
        variant: "destructive",
      });
      return;
    }

    setAddingTeam(true);
    try {
      await createTeam({
        name: newTeamName,
        category_id: Number(newTeamCategory),
        division_id: Number(newTeamDivision),
        robot_name: newRobotName || undefined,
      });

      toast({
        title: "Team added!",
        description: `${newTeamName} has been added to the tournament.`,
      });

      setAddTeamOpen(false);
      setNewTeamName("");
      setNewTeamCategory("");
      setNewTeamDivision("");
      setNewRobotName("");
      invalidateTournamentData();
    } catch (error: unknown) {
      toast({
        title: "Error adding team",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setAddingTeam(false);
    }
  };

  const handleDeleteTeam = async (team: Team) => {
    if (!confirm(`Delete ${team.name}? This cannot be undone.`)) return;

    try {
      await deleteTeam(team.id);
      toast({
        title: "Team deleted",
        description: `${team.name} has been removed.`,
      });
      invalidateTournamentData();
    } catch (error: unknown) {
      toast({
        title: "Error deleting team",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const handleGenerateGroups = async () => {
    if (!groupCategory || !groupDivision) {
      toast({
        title: "Missing fields",
        description: "Please select category and division.",
        variant: "destructive",
      });
      return;
    }

    setGeneratingGroups(true);
    try {
      await generateGroupStage(Number(groupCategory), Number(groupDivision));

      toast({
        title: "Groups generated!",
        description: "Teams have been divided into groups.",
      });

      setGenerateGroupsOpen(false);
      setGroupCategory("");
      setGroupDivision("");
      invalidateTournamentData(Number(groupCategory), Number(groupDivision), true);
    } catch (error: unknown) {
      toast({
        title: "Error generating groups",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setGeneratingGroups(false);
    }
  };

  const handleSetGroupWinner = async (groupId: string, winnerId: string) => {
    try {
      await setGroupWinner(groupId, winnerId);
      toast({
        title: "Winner selected!",
        description: "Group winner has been set.",
      });
      invalidateTournamentData(undefined, undefined, true);
    } catch (error: unknown) {
      toast({
        title: "Error setting winner",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const handleAdvanceStage = async () => {
    try {
      const result = await advanceToNextStage(Number(selectedCategory), Number(selectedDivision));
      toast({
        title: result.advanced ? "Stage advanced!" : "Cannot advance",
        description: result.message,
        variant: result.advanced ? "default" : "destructive",
      });
      if (result.advanced) {
        invalidateTournamentData(Number(selectedCategory), Number(selectedDivision), true);
      }
    } catch (error: unknown) {
      toast({
        title: "Error advancing stage",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const handleSetMatchWinner = async (matchId: string, winnerId: string) => {
    try {
      await updateMatchResult(matchId, winnerId);
      toast({
        title: "Result recorded",
        description: "The match result has been saved.",
      });
      invalidateTournamentData(undefined, undefined, true);
    } catch (error: unknown) {
      toast({
        title: "Error saving result",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Bot className="w-12 h-12 text-primary animate-pulse" />
      </div>
    );
  }

  // Show access denied if user is authenticated but not an admin
  if (user && !isAdmin) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 pt-24 pb-12 flex items-center justify-center">
          <div className="text-center max-w-md px-4">
            <div className="w-20 h-20 mx-auto rounded-2xl bg-destructive/20 flex items-center justify-center border border-destructive/30 mb-6">
              <ShieldAlert className="w-10 h-10 text-destructive" />
            </div>
            <h1 className="font-display text-2xl font-bold mb-4">Access Denied</h1>
            <p className="text-muted-foreground mb-6">
              You don't have admin privileges to access this dashboard. Please contact the tournament administrator to request access.
            </p>
            <div className="flex flex-col gap-3">
              <Button onClick={() => navigate("/")} variant="outline">
                Return to Home
              </Button>
              <Button onClick={handleLogout} variant="ghost" className="text-muted-foreground">
                <LogOut className="w-4 h-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const pendingMatches = matches.filter((m) => m.status === "pending");
  const incompleteGroups = groups.filter((g) => !g.is_completed);

  // Get unique stages
  const stages = [...new Set(groups.map(g => g.stage_number))].sort((a, b) => a - b);
  const currentStage = stages.length > 0 ? Math.max(...stages) : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 pt-24 md:pt-28 pb-12">
        <div className="container mx-auto px-4">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center border border-primary/30">
                <Shield className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h1 className="font-display text-2xl md:text-3xl font-bold">
                  Admin Dashboard
                </h1>
                <p className="text-muted-foreground text-sm">
                  Logged in as {user?.email}
                </p>
              </div>
            </div>

            <Button variant="outline" onClick={handleLogout} className="gap-2 w-fit">
              <LogOut className="w-4 h-4" />
              Logout
            </Button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="glass-card p-4">
              <div className="flex items-center gap-3">
                <Users className="w-8 h-8 text-primary" />
                <div>
                  <div className="text-2xl font-bold">{teams.length}</div>
                  <div className="text-sm text-muted-foreground">Teams</div>
                </div>
              </div>
            </div>
            <div className="glass-card p-4">
              <div className="flex items-center gap-3">
                <Layers className="w-8 h-8 text-secondary" />
                <div>
                  <div className="text-2xl font-bold">{groups.length}</div>
                  <div className="text-sm text-muted-foreground">Groups</div>
                </div>
              </div>
            </div>
            <div className="glass-card p-4">
              <div className="flex items-center gap-3">
                <Zap className="w-8 h-8 text-warning" />
                <div>
                  <div className="text-2xl font-bold">{incompleteGroups.length}</div>
                  <div className="text-sm text-muted-foreground">Pending</div>
                </div>
              </div>
            </div>
            <div className="glass-card p-4">
              <div className="flex items-center gap-3">
                <CheckCircle className="w-8 h-8 text-success" />
                <div>
                  <div className="text-2xl font-bold">
                    {groups.filter((g) => g.is_completed).length}
                  </div>
                  <div className="text-sm text-muted-foreground">Completed</div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-2 mb-6">
            <Button
              variant={activeTab === "teams" ? "default" : "outline"}
              onClick={() => setActiveTab("teams")}
              className="gap-2"
            >
              <Users className="w-4 h-4" />
              Manage Teams
            </Button>
            <Button
              variant={activeTab === "groups" ? "default" : "outline"}
              onClick={() => setActiveTab("groups")}
              className="gap-2"
            >
              <Swords className="w-4 h-4" />
              Manage Brackets
            </Button>
          </div>

          {/* Teams Tab */}
          {activeTab === "teams" && (
            <div className="space-y-6">
              {/* Actions */}
              <div className="flex flex-wrap gap-4">
                <Dialog open={addTeamOpen} onOpenChange={setAddTeamOpen}>
                  <DialogTrigger asChild>
                    <Button className="gap-2 bg-primary hover:bg-primary/90">
                      <Plus className="w-4 h-4" />
                      Add Team
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="glass-card border-border/50">
                    <DialogHeader>
                      <DialogTitle>Add New Team</DialogTitle>
                      <DialogDescription>
                        Add a new team to the tournament.
                      </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label>Team Name *</Label>
                        <Input
                          placeholder="Team Phoenix"
                          value={newTeamName}
                          onChange={(e) => setNewTeamName(e.target.value)}
                          className="bg-muted/50"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Category *</Label>
                        <Select value={newTeamCategory} onValueChange={setNewTeamCategory}>
                          <SelectTrigger className="bg-muted/50">
                            <SelectValue placeholder="Select category" />
                          </SelectTrigger>
                          <SelectContent>
                            {categories.map((cat) => (
                              <SelectItem key={cat.id} value={String(cat.id)}>
                                {cat.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Division *</Label>
                        <Select value={newTeamDivision} onValueChange={setNewTeamDivision}>
                          <SelectTrigger className="bg-muted/50">
                            <SelectValue placeholder="Select division" />
                          </SelectTrigger>
                          <SelectContent>
                            {divisions.map((div) => (
                              <SelectItem key={div.id} value={String(div.id)}>
                                {div.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label>Robot Name (optional)</Label>
                        <Input
                          placeholder="FireBolt"
                          value={newRobotName}
                          onChange={(e) => setNewRobotName(e.target.value)}
                          className="bg-muted/50"
                        />
                      </div>
                    </div>

                    <DialogFooter>
                      <Button variant="outline" onClick={() => setAddTeamOpen(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleAddTeam} disabled={addingTeam}>
                        {addingTeam ? "Adding..." : "Add Team"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Button
                  variant="outline"
                  onClick={() => invalidateTournamentData()}
                  className="gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  Refresh
                </Button>
              </div>

              {/* Teams Table */}
              <div className="glass-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border/50 bg-muted/30">
                        <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">
                          Team
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">
                          Category
                        </th>
                        <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">
                          Division
                        </th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground uppercase">
                          W-L
                        </th>
                        <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground uppercase">
                          Status
                        </th>
                        <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground uppercase">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                      {teams.map((team) => (
                        <tr key={team.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center font-bold text-primary">
                                {team.name.charAt(0)}
                              </div>
                              <div>
                                <div className="font-medium">{team.name}</div>
                                {team.robot_name && (
                                  <div className="text-xs text-muted-foreground">
                                    {team.robot_name}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm">{team.category?.name}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm">{team.division?.name}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="text-success">{team.wins}</span>
                            <span className="text-muted-foreground"> - </span>
                            <span className="text-destructive">{team.losses}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {team.is_eliminated ? (
                              <span className="px-2 py-1 rounded-full text-xs bg-destructive/20 text-destructive">
                                Eliminated
                              </span>
                            ) : (
                              <span className="px-2 py-1 rounded-full text-xs bg-success/20 text-success">
                                Active
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteTeam(team)}
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {teams.length === 0 && (
                  <div className="p-8 text-center text-muted-foreground">
                    No teams added yet. Click "Add Team" to get started.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Brackets Management (replaces Groups tab) */}
          {activeTab === "groups" && (
            <div className="space-y-6">
              <div className="glass-card p-4">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                      <SelectTrigger className="w-40 bg-muted/50">
                        <SelectValue placeholder="Category" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((cat) => (
                          <SelectItem key={cat.id} value={String(cat.id)}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={selectedDivision} onValueChange={setSelectedDivision}>
                      <SelectTrigger className="w-40 bg-muted/50">
                        <SelectValue placeholder="Division" />
                      </SelectTrigger>
                      <SelectContent>
                        {divisions.map((div) => (
                          <SelectItem key={div.id} value={String(div.id)}>
                            {div.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Button-style quick selectors (desktop) */}
                    <div className="hidden sm:flex items-center gap-2">
                      {categories.map((cat) => (
                        <button
                          key={`cat-btn-${cat.id}`}
                          type="button"
                          onClick={() => setSelectedCategory(String(cat.id))}
                          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${selectedCategory === String(cat.id) ? "bg-primary/20 text-primary border border-primary/30" : "bg-muted/20 text-muted-foreground"}`}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>

                    <div className="hidden sm:flex items-center gap-2">
                      {divisions.map((div) => (
                        <button
                          key={`div-btn-${div.id}`}
                          type="button"
                          onClick={() => setSelectedDivision(String(div.id))}
                          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${selectedDivision === String(div.id) ? "bg-primary/20 text-primary border border-primary/30" : "bg-muted/20 text-muted-foreground"}`}
                        >
                          {div.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 ml-auto">
                    <Button onClick={async () => {
                      try {
                        const cat = Number(selectedCategory);
                        const div = Number(selectedDivision);
                        await generateBracket(cat, div);
                        invalidateTournamentData(cat, div);
                        toast({ title: 'Bracket generated', description: 'Bracket has been generated.' });
                      } catch (err: unknown) {
                        toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      }
                    }} className="gap-2 bg-secondary hover:bg-secondary/90 text-secondary-foreground">
                      <RefreshCw className="w-4 h-4" />
                      Generate Bracket
                    </Button>

                    <Button variant="outline" onClick={async () => {
                      try {
                        const cat = Number(selectedCategory);
                        const div = Number(selectedDivision);
                        await deleteAllMatches(cat, div);
                        invalidateTournamentData(cat, div);
                        toast({ title: 'Matches deleted', description: 'All matches for selected category/division were deleted.' });
                      } catch (err: unknown) {
                        toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      }
                    }} className="gap-2">
                      <Trash2 className="w-4 h-4" /> Delete Matches
                    </Button>

                    <Button
                      variant="outline"
                      onClick={() => invalidateTournamentData(Number(selectedCategory), Number(selectedDivision))}
                      className="gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Refresh
                    </Button>
                  </div>
                </div>
              </div>

              <div className="glass-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-4">
                    <h3 className="font-display font-bold text-lg">Admin Bracket Console</h3>

                    {/* Quick toggles: Category & Division (show selected or fallbacks) */}
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (categories && categories.length > 0) {
                            const idx = categories.findIndex((c) => String(c.id) === selectedCategory);
                            const next = categories[(idx + 1) % categories.length];
                            setSelectedCategory(String(next.id));
                          } else {
                            setSelectedCategory((prev) => (prev === '1' ? '2' : '1'));
                          }
                        }}
                        className="px-3 py-1 text-sm"
                      >
                        {categories && categories.length > 0
                          ? (categories.find((c) => String(c.id) === selectedCategory)?.name || 'Category')
                          : (selectedCategory === '2' ? 'Tout Terrain' : 'Suiveur')}
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (divisions && divisions.length > 0) {
                            const idx = divisions.findIndex((d) => String(d.id) === selectedDivision);
                            const next = divisions[(idx + 1) % divisions.length];
                            setSelectedDivision(String(next.id));
                          } else {
                            setSelectedDivision((prev) => (prev === '1' ? '2' : '1'));
                          }
                        }}
                        className="px-3 py-1 text-sm"
                      >
                        {divisions && divisions.length > 0
                          ? (divisions.find((d) => String(d.id) === selectedDivision)?.name || 'Division')
                          : (selectedDivision === '2' ? 'Adult' : 'Junior')}
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    {/* Category buttons (dynamic) */}
                    <div className="flex items-center gap-2">
                      {categories && categories.length > 0 ? (
                        categories.map((cat) => (
                          <button
                            key={`cat-btn-${cat.id}`}
                            type="button"
                            onClick={() => setSelectedCategory(String(cat.id))}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedCategory === String(cat.id) ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            {cat.name}
                          </button>
                        ))
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedCategory('1')}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedCategory === '1' ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            Suiveur
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedCategory('2')}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedCategory === '2' ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            Tout Terrain
                          </button>
                        </>
                      )}
                    </div>

                    {/* Division buttons (dynamic) */}
                    <div className="flex items-center gap-2">
                      {divisions && divisions.length > 0 ? (
                        divisions.map((div) => (
                          <button
                            key={`div-btn-${div.id}`}
                            type="button"
                            onClick={() => setSelectedDivision(String(div.id))}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedDivision === String(div.id) ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            {div.name}
                          </button>
                        ))
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedDivision('1')}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedDivision === '1' ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            Junior
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedDivision('2')}
                            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${selectedDivision === '2' ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-muted/20 text-muted-foreground'}`}
                          >
                            Adult
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Input type="number" value={teamCount} onChange={(e) => setTeamCount(Number(e.target.value))} className="w-24 bg-muted/50" />
                      <Button onClick={async () => {
                        await handleGenerateByCount(teamCount);
                        // auto-save generated bracket into DB for selected category/division
                        try {
                          await saveGeneratedToDb();
                        } catch (err: unknown) {
                          toast({ title: 'Error auto-saving', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                        }
                      }} className="gap-2">
                        <RefreshCw className="w-4 h-4" /> Generate by Count & Save
                      </Button>
                    </div>

                    <div className="flex items-center gap-2">
                      <Textarea value={teamsInput} onChange={(e) => setTeamsInput(e.target.value)} placeholder="One team per line or comma separated" className="w-64 bg-muted/50" />
                      <Button onClick={async () => {
                        await handleGenerateByNames(teamsInput);
                        // auto-save generated bracket into DB for selected category/division
                        try {
                          await saveGeneratedToDb();
                        } catch (err: unknown) {
                          toast({ title: 'Error auto-saving', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                        }
                      }} className="gap-2">
                        <Zap className="w-4 h-4" /> Generate by Names & Save
                      </Button>
                    </div>

                    <Button variant="outline" onClick={() => { setGeneratedRounds([]); setGeneratedBracket([]); setGeneratedStructure(null); toast({ title: 'Cleared generated bracket' }); }} className="gap-2">
                      <Trash2 className="w-4 h-4" /> Reset Generated
                    </Button>

                    {/* Save to DB is now automatic on generation — removed manual button to avoid confusion */}

                    <Button variant="outline" onClick={downloadGeneratedJson} className="gap-2">
                      <ArrowRight className="w-4 h-4" /> Export JSON
                    </Button>

                    <Button
                      variant="outline"
                      onClick={() => invalidateTournamentData(Number(selectedCategory), Number(selectedDivision))}
                      className="gap-2"
                    >
                      <RefreshCw className="w-4 h-4" /> Refresh
                    </Button>
                  </div>
                </div>

                {/* Admin D3 Viewer (from provided bracket system) */}
                <AdminBracket
                  bracket={generatedBracket && generatedBracket.length > 0 ? generatedBracket : adminBracket}
                  structure={generatedStructure || adminStructure || { totalTeams: 0, bracketSize: 0, rounds: 0, byes: 0 }}
                  onSelectWinner={async (roundIndex, matchIndex, team, seed) => {
                    try {
                      if (generatedBracket && generatedBracket.length > 0) {
                        handleSelectWinnerLocal(roundIndex, matchIndex, team, seed);
                        return;
                      }

                      const filtered = matches.filter((m) => Number(m.category_id) === Number(selectedCategory) && Number(m.division_id) === Number(selectedDivision));
                      const roundMatches = filtered.filter(m => (m.round_number || 1) === (roundIndex + 1)).sort((a, b) => (a.match_number || 0) - (b.match_number || 0));
                      const selected = roundMatches[matchIndex];
                      if (!selected) throw new Error('Match not found');
                      const winnerId = selected.team1?.name === team ? selected.team1_id : selected.team2_id;
                      if (!winnerId) throw new Error('Winner ID not found');
                      await updateMatchResult(selected.id, winnerId);
                      toast({ title: 'Winner recorded', description: `${team} has been recorded.` });
                      invalidateTournamentData(Number(selectedCategory), Number(selectedDivision));
                    } catch (err: unknown) {
                      toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                    }
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

interface GroupManageCardProps {
  group: GroupWithTeams;
  onSetWinner: (groupId: string, winnerId: string) => void;
  onSetMatchWinner: (matchId: string, winnerId: string) => void;
  matches: { id?: string; status?: string;[key: string]: unknown }[];
}

function GroupManageCard({ group, onSetWinner, onSetMatchWinner, matches }: GroupManageCardProps) {
  const pendingMatches = matches.filter(m => m.status === "pending");

  return (
    <div className="glass-card overflow-hidden">
      {/* Header */}
      <div className={cn(
        "p-4 border-b border-border/30",
        group.is_completed ? "bg-success/10" : "bg-primary/10"
      )}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-sm font-bold text-primary">
              {group.group_number}
            </div>
            <h3 className="font-display font-semibold">{group.group_name}</h3>
          </div>
          {group.is_completed && (
            <CheckCircle className="w-5 h-5 text-success" />
          )}
        </div>
      </div>

      {/* Teams */}
      <div className="p-4 space-y-2">
        {group.group_teams.map((gt) => (
          <div
            key={gt.id}
            className={cn(
              "flex items-center gap-3 p-2 rounded-lg",
              gt.is_winner
                ? "bg-success/10 border border-success/30"
                : "bg-muted/30"
            )}
          >
            <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center text-sm font-bold text-primary shrink-0">
              {gt.team?.name?.charAt(0) || "?"}
            </div>
            <span className="font-medium flex-1 truncate text-sm">
              {gt.team?.name || "Unknown"}
            </span>
            {gt.is_winner && <Crown className="w-4 h-4 text-warning shrink-0" />}
            {!group.is_completed && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onSetWinner(group.id, gt.team_id)}
                className="text-xs shrink-0"
              >
                <Crown className="w-3 h-3 mr-1" />
                Win
              </Button>
            )}
          </div>
        ))}
      </div>

      {/* Pending Matches */}
      {pendingMatches.length > 0 && (
        <div className="p-4 border-t border-border/30">
          <p className="text-xs text-muted-foreground uppercase mb-2">Pending Matches</p>
          {pendingMatches.map((match) => (
            <div key={match.id} className="p-2 rounded-lg bg-muted/30 mb-2">
              <div className="flex items-center gap-2 text-sm mb-2">
                <span className="flex-1 truncate">{match.team1?.name}</span>
                <Swords className="w-3 h-3 text-muted-foreground" />
                <span className="flex-1 truncate text-right">{match.team2?.name}</span>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onSetMatchWinner(match.id, match.team1_id)}
                  className="flex-1 text-xs"
                >
                  {match.team1?.name?.split(" ")[0]} Wins
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onSetMatchWinner(match.id, match.team2_id)}
                  className="flex-1 text-xs"
                >
                  {match.team2?.name?.split(" ")[0]} Wins
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Winner Display */}
      {group.is_completed && group.winner && (
        <div className="p-4 bg-gradient-to-r from-warning/10 to-transparent border-t border-warning/30">
          <div className="flex items-center gap-3">
            <Crown className="w-5 h-5 text-warning" />
            <div>
              <p className="text-xs text-warning/80">Group Winner</p>
              <p className="font-display font-bold text-warning">{group.winner.name}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

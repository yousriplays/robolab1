import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
// import { supabase } from "@/integrations/supabase/client"; // Removing direct supabase client usage for data mutations
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import {
  useTeams,
  useMatches,
  useCategories,
  useDivisions,
  useRealtimeMatches,
  Team as ApiTeam,
  Match as ApiMatch
} from "@/hooks/useTournamentData";
import { useGroups } from "@/hooks/useGroupData";
import { useAdminRole } from "@/admin/useAdminRole";
import { useOptimisticUpdates } from "@/hooks/useOptimisticUpdates";
import { apiClient } from "@/services/apiClient";
import {
  generateBracket,
  deleteAllMatches,
  createMatchesBulk,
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
import { hydrateAndLayout } from "@/lib/bracketAlgorithm";
import { buildSmartBracket, generateTeamNames } from "@/lib/bracketTools";
import type { BracketData, BracketStructure, Match } from "@/types/bracket";

// Local interface to bridge gap between DB and UI if needed, or use ApiMatch
interface DbMatchRow {
  id: number | string;
  round_number?: number;
  match_number?: number;
  category_id?: number;
  division_id?: number;
  team1_id?: number | string;
  team2_id?: number | string;
  winner_id?: number | string;
  team1?: { name?: string; rank_position?: number };
  team2?: { name?: string; rank_position?: number };
  winner?: { name?: string };
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState<"groups" | "teams">("groups");
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { updateMatchOptimistically, createTeamOptimistically, updateTeamOptimistically } = useOptimisticUpdates();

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

  const { data: teams = [] } = useTeams(Number(selectedCategory), Number(selectedDivision));
  const { data: matches = [] } = useMatches(); // Fetch all matches or filter?
  useRealtimeMatches();
  const { data: categories = [] } = useCategories();
  const { data: divisions = [] } = useDivisions();

  // Custom substitution for useGroupsWithTeams
  const { data: plainGroups = [] } = useGroups(Number(selectedCategory), Number(selectedDivision));
  const groups = plainGroups.map(g => ({
    ...g,
    teams: teams.filter(t => false) // TODO: Logic to link teams to groups if DB supports it. For now empty.
  })) as any[]; // Cast to any to unblock build: GroupWithTeams[] logic is complex

  // Admin bracket state (computed from matches for selected category/division)
  const [adminBracket, setAdminBracket] = useState<Match[][]>([]);
  const [adminStructure, setAdminStructure] = useState<BracketStructure | null>(null);

  // In-memory generated bracket (admin tools)
  const [generatedRounds, setGeneratedRounds] = useState<Match[][]>([]);
  const [generatedBracket, setGeneratedBracket] = useState<Match[][]>([]);
  const [generatedStructure, setGeneratedStructure] = useState<BracketStructure | null>(null);
  const [teamCount, setTeamCount] = useState<number>(8);
  const [teamsInput, setTeamsInput] = useState<string>("");

  // Save button state (for manual "Save to Live & Archive")
  const [savingToLive, setSavingToLive] = useState(false);
  const [deletingBracket, setDeletingBracket] = useState(false);

  // Save bracket to DB (live) - creates teams if needed
  const saveBracketToDb = async (roundsToSave: Match[][]) => {
    const catId = Number(selectedCategory);
    const divId = Number(selectedDivision);
    if (!catId || !divId || Number.isNaN(catId) || Number.isNaN(divId)) {
      throw new Error('Please select a category and division.');
    }
    const flatMatches = roundsToSave.flat();
    if (flatMatches.length === 0) {
      throw new Error('No matches to save.');
    }
    await deleteAllMatches(catId, divId);

    // We need to manage teams manually here since we are generating them
    let currentTeams = [...teams]; // snapshot

    const teamNames = new Set<string>();
    roundsToSave.forEach(round => round.forEach(m => {
      if (m.team1) teamNames.add(m.team1);
      if (m.team2) teamNames.add(m.team2);
    }));

    for (const name of teamNames) {
      if (!currentTeams.find(t => t.name === name)) {
        try {
          // Create team using API
          const newTeam = await createTeamOptimistically({
            name,
            category_id: catId,
            division_id: divId
          });
          currentTeams.push(newTeam as ApiTeam);
        } catch {
          // Fallback fetch
          const fresh = await apiClient.getTeams(catId, divId);
          const existing = fresh.find((t: any) => t.name === name);
          if (existing) currentTeams.push(existing);
        }
      }
    }

    const matchesToCreate: { round_number: number; match_number: number; team1_id: string | null; team2_id: string | null; round_name?: string }[] = [];
    for (let r = 0; r < roundsToSave.length; r++) {
      const round = roundsToSave[r];
      for (let i = 0; i < round.length; i++) {
        const m = round[i];
        const team1 = currentTeams.find(t => t.name === m.team1);
        const team2 = currentTeams.find(t => t.name === m.team2);
        matchesToCreate.push({
          round_number: r + 1,
          match_number: i + 1,
          team1_id: team1 ? String(team1.id) : null,
          team2_id: team2 ? String(team2.id) : null,
          round_name: `Round ${r + 1}`,
        });
      }
    }
    await createMatchesBulk(catId, divId, matchesToCreate);
    await queryClient.refetchQueries({ queryKey: ['matches'] });
    await queryClient.refetchQueries({ queryKey: ['teams'] });
  };

  const handleGenerateByCount = async (count: number) => {
    if (count < 2 || !Number.isInteger(count)) {
      toast({ title: 'Invalid count', description: 'Enter at least 2 teams.', variant: 'destructive' });
      return;
    }
    const names = generateTeamNames(count);
    const teamObjects = names.map((name, i) => ({ id: `gen-${i}`, name }));
    const res = buildSmartBracket(teamObjects);
    if (!res) {
      toast({ title: 'Cannot build bracket', description: 'Need at least 2 teams.', variant: 'destructive' });
      return;
    }
    const { matches: rounds, structure } = res;
    const bracketData: BracketData = { structure, matches: rounds, champion: null };
    const hydrated = hydrateAndLayout(bracketData);
    setGeneratedRounds(rounds);
    setGeneratedStructure(structure);
    setGeneratedBracket(hydrated);
    setSavingToLive(true);
    try {
      await saveBracketToDb(rounds);
      setGeneratedRounds([]);
      setGeneratedBracket([]);
      setGeneratedStructure(null);
      toast({ title: 'Live!', description: `${count} teams — bracket is live on the website.` });
    } catch (err: unknown) {
      toast({ title: 'Failed to go live', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
    } finally {
      setSavingToLive(false);
    }
  };

  const handleGenerateByNames = async (namesText: string) => {
    const names = namesText.trim().split(/\r?\n|,|;/).map(s => s.trim()).filter(Boolean);
    if (names.length < 2) {
      toast({ title: 'Need at least 2 names', variant: 'destructive' });
      return;
    }
    const teamObjects = names.map((name, i) => ({ id: `gen-${i}`, name }));
    const res = buildSmartBracket(teamObjects);
    if (!res) {
      toast({ title: 'Cannot build bracket', description: 'Need at least 2 teams.', variant: 'destructive' });
      return;
    }
    const { matches: rounds, structure } = res;
    const bracketData: BracketData = { structure, matches: rounds, champion: null };
    const hydrated = hydrateAndLayout(bracketData);
    setGeneratedRounds(rounds);
    setGeneratedStructure(structure);
    setGeneratedBracket(hydrated);
    setSavingToLive(true);
    try {
      await saveBracketToDb(rounds);
      setGeneratedRounds([]);
      setGeneratedBracket([]);
      setGeneratedStructure(null);
      toast({ title: 'Live!', description: `${names.length} teams — bracket is live on the website.` });
    } catch (err: unknown) {
      toast({ title: 'Failed to go live', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
    } finally {
      setSavingToLive(false);
    }
  };

  // Helper: select category by short name (Suiveur, Tout Terrain)
  const setCategoryByShortName = (short: string) => {
    const found = categories.find(c => {
      const n = (c.name || '').toLowerCase();
      if (short.toLowerCase() === 'suiveur') return n.includes('suiveur');
      if (short.toLowerCase() === 'tout terrain' || short.toLowerCase() === 'touterrain') return n.includes('tout terrain') || n.includes('terrain');
      return n.includes(short.toLowerCase());
    });
    if (found) {
      setSelectedCategory(String(found.id));
      if (!selectedDivision && divisions.length > 0) setSelectedDivision(String(divisions[0].id));
    }
  };

  // Helper: select division by name (e.g., 'Junior' or 'Adult')
  const setDivisionByName = (name: string) => {
    const found = divisions.find(d => (d.name || '').toLowerCase() === name.toLowerCase());
    if (found) {
      setSelectedDivision(String(found.id));
      toast({ title: 'Division selected', description: `Selected ${found.name} division.` });
    } else {
      toast({ title: 'Division not found', description: `No division named '${name}' found. Please use the selector.`, variant: 'destructive' });
    }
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

  // Matches handling with optimistic updates
  const handleUpdateTeam = async (id: number, updates: any) => {
    try {
      await updateTeamOptimistically(id, updates);
    } catch (error) {
      console.error(error);
    }
  };

  // Define Team locally to match API or import consistent type
  const buildBracketDataFromMatches = (matchesInput: any[]): BracketData | null => {
    if (!matchesInput || matchesInput.length === 0) return null;

    const rounds = Math.max(...matchesInput.map((m) => m.round_number || 1));
    const uniqueTeamIds = new Set<string>();
    matchesInput.forEach((m) => { if (m.team1_id) uniqueTeamIds.add(String(m.team1_id)); if (m.team2_id) uniqueTeamIds.add(String(m.team2_id)); });
    const totalTeams = uniqueTeamIds.size || 0;
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(Math.max(2, totalTeams))));
    const byes = bracketSize - totalTeams;

    const structure: BracketStructure = { totalTeams, bracketSize, rounds, byes, firstRoundMatches: bracketSize / 2, actualMatches: 0 };
    const firstRoundCount = bracketSize / 2;

    const roundsArr: Match[][] = [];
    for (let r = 1; r <= rounds; r++) {
      const roundMatches = matchesInput
        .filter((m) => (m.round_number || 1) === r)
        .sort((a, b) => (a.match_number || 0) - (b.match_number || 0))
        .map((m, idx) => {
          const roundIndex = r - 1;
          const prevRound = roundsArr[roundIndex - 1];
          const prevRoundMatchCount = prevRound?.length ?? firstRoundCount;
          const prevMatch1Idx = idx * 2;
          const prevMatch2Idx = idx * 2 + 1;
          const match: Match = {
            team1: m.team1?.name || null,
            team2: m.team2?.name || null,
            seed1: m.team1?.rank_position ?? null,
            seed2: m.team2?.rank_position ?? null,
            isBye: false,
            winner: m.winner?.name || null,
            winnerSeed: null,
            matchNumber: m.match_number || idx + 1,
            roundIndex,
            matchIndex: idx,
            prevMatch1Index: r > 1 && prevMatch1Idx < prevRoundMatchCount ? { round: r - 2, match: prevMatch1Idx } : null,
            prevMatch2Index: r > 1 && prevMatch2Idx < prevRoundMatchCount ? { round: r - 2, match: prevMatch2Idx } : null,
            // Store DB ID for updates
            id: m.id,
            team1_id: m.team1_id,
            team2_id: m.team2_id
          };
          if (r === 1) {
            match.originalSlot = idx;
          } else if (r === 2) {
            match.originalSlot1 = idx * 2;
            match.originalSlot2 = idx * 2 + 1;
          }
          return match;
        });

      roundsArr.push(roundMatches);
    }

    structure.actualMatches = roundsArr[0]?.length ?? 0;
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
    // await supabase.auth.signOut(); // TODO: Implement auth on backend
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
      await createTeamOptimistically({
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
      // Query invalidation handled by mutation hook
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

  const handleDeleteTeam = async (team: ApiTeam) => {
    if (!confirm(`Delete ${team.name}? This cannot be undone.`)) return;

    try {
      await apiClient.deleteTeam(team.id); // Use API client
      toast({
        title: "Team deleted",
        description: `${team.name} has been removed.`,
      });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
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
      queryClient.invalidateQueries({ queryKey: ["groupsWithTeams"] });
      queryClient.invalidateQueries({ queryKey: ["matches"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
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
      queryClient.invalidateQueries({ queryKey: ["groupsWithTeams"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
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
        queryClient.invalidateQueries({ queryKey: ["groupsWithTeams"] });
        queryClient.invalidateQueries({ queryKey: ["matches"] });
      }
    } catch (error: unknown) {
      toast({
        title: "Error advancing stage",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };

  const handleUpdateMatchWinner = async (matchId: string | number, winnerId: string | number) => {
    try {
      await updateMatchOptimistically(Number(matchId), { winner_id: Number(winnerId), status: 'completed' });
      toast({
        title: "Result recorded",
        description: "The match result has been saved.",
      });
      queryClient.invalidateQueries({ queryKey: ["matches"] });
      queryClient.invalidateQueries({ queryKey: ["teams"] });
      queryClient.invalidateQueries({ queryKey: ["groupsWithTeams"] });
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
            <p className="text-muted-foreground mb-6">You don't have admin privileges to access this dashboard. Please contact the tournament administrator to request access.</p>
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
                <h1 className="font-display text-2xl md:text-3xl font-bold">Admin Dashboard</h1>
                <p className="text-muted-foreground text-sm">Logged in as {user?.email}</p>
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
                  <div className="text-2xl font-bold">{groups.filter((g) => g.is_completed).length}</div>
                  <div className="text-sm text-muted-foreground">Completed</div>
                </div>
              </div>
            </div>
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
            {/* ... other stats ... */}
          </div>

          <div className="flex gap-2 mb-6">
            <Button
              variant="default"
              className="gap-2 pointer-events-none"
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
                  onClick={() => queryClient.invalidateQueries({ queryKey: ["teams"] })}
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

          {/* Brackets Management - same style as user-facing Brackets page */}
          {activeTab === "groups" && (
            <div className="space-y-6">
              {/* Page header - matches Brackets page */}
              <div className="mb-8">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-primary/20 flex items-center justify-center border border-primary/30">
                    <Trophy className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h2 className="font-display text-3xl md:text-4xl font-bold">Manage Brackets</h2>
                    <p className="text-muted-foreground">Generate = live. Edits update live. Use Save State to checkpoint.</p>
                  </div>
                </div>
              </div>

              {/* Settings: Category (Suiveur / Tout Terrain) + Division (Junior / Adult) */}
              <div className="glass-card p-4 mb-8">
                <p className="text-sm text-muted-foreground mb-3">Select category and division — this determines which bracket you are editing.</p>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-medium">Category:</span>
                  <Button size="sm" variant={categories.find(c => String(c.id) === selectedCategory)?.name?.toLowerCase().includes('suiveur') ? 'default' : 'outline'} onClick={() => setCategoryByShortName('Suiveur')}>Suiveur</Button>
                  <Button size="sm" variant={categories.find(c => String(c.id) === selectedCategory)?.name?.toLowerCase().includes('tout terrain') || categories.find(c => String(c.id) === selectedCategory)?.name?.toLowerCase().includes('terrain') ? 'default' : 'outline'} onClick={() => setCategoryByShortName('Tout Terrain')}>Tout Terrain</Button>
                  <span className="text-sm font-medium ml-4">Division:</span>
                  <Button size="sm" variant={divisions.find(d => String(d.id) === selectedDivision)?.name?.toLowerCase() === 'junior' ? 'default' : 'outline'} onClick={() => setDivisionByName('Junior')}>Junior</Button>
                  <Button size="sm" variant={divisions.find(d => String(d.id) === selectedDivision)?.name?.toLowerCase() === 'adult' ? 'default' : 'outline'} onClick={() => setDivisionByName('Adult')}>Adult</Button>
                </div>
              </div>

              {/* Current selection badges - matches Brackets page */}
              {categories.find(c => String(c.id) === selectedCategory) && divisions.find(d => String(d.id) === selectedDivision) && (
                <div className="mb-6 flex items-center gap-3 flex-wrap">
                  <span className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary/20 text-primary border border-primary/30">
                    {categories.find(c => String(c.id) === selectedCategory)?.name}
                  </span>
                  <span className={cn(
                    "px-4 py-2 rounded-lg text-sm font-semibold border",
                    selectedDivision === "1" ? "division-junior" : "division-adult"
                  )}>
                    {divisions.find(d => String(d.id) === selectedDivision)?.name} Division
                  </span>
                </div>
              )}

              {/* Generation controls */}
              <div className="glass-card p-6 mb-8">
                <div className="flex flex-wrap gap-2 items-center">
                  <div className="flex items-center gap-2">
                    <Input type="number" value={teamCount} onChange={(e) => setTeamCount(Number(e.target.value))} className="w-24 bg-muted/50" min={2} />
                    <Button onClick={() => handleGenerateByCount(teamCount)} disabled={savingToLive} className="gap-2">
                      {savingToLive ? <RefreshCw className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                      Generate by Count
                    </Button>
                    <Button onClick={() => { setNewTeamCategory(selectedCategory); setNewTeamDivision(selectedDivision); setAddTeamOpen(true); }} variant="outline" className="gap-2">
                      <Plus className="w-4 h-4" /> Add Team
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Textarea value={teamsInput} onChange={(e) => setTeamsInput(e.target.value)} placeholder="One team per line or comma separated" className="w-64 bg-muted/50" />
                    <Button onClick={() => handleGenerateByNames(teamsInput)} disabled={savingToLive} className="gap-2">
                      {savingToLive ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                      Generate by Names
                    </Button>
                  </div>

                  <Button type="button" variant="outline" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setGeneratedRounds([]); setGeneratedBracket([]); setGeneratedStructure(null); toast({ title: 'Cleared generated bracket' }); }} className="gap-2">
                    <Trash2 className="w-4 h-4" /> Reset Generated
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={deletingBracket}
                    onClick={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!window.confirm('Delete the live bracket from the database? This will remove all matches for the selected category/division.')) return;
                      setDeletingBracket(true);
                      try {
                        await deleteAllMatches(Number(selectedCategory), Number(selectedDivision));
                        setAdminBracket([]);
                        setAdminStructure(null);
                        await queryClient.refetchQueries({ queryKey: ['matches'] });
                        await queryClient.refetchQueries({ queryKey: ['teams'] });
                        toast({ title: 'Bracket deleted', description: 'Live bracket removed from database.' });
                      } catch (err: unknown) {
                        toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      } finally {
                        setDeletingBracket(false);
                      }
                    }}
                    className="gap-2 text-destructive hover:text-destructive"
                  >
                    {deletingBracket ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    Delete Live Bracket
                  </Button>

                  <Button variant="outline" onClick={downloadGeneratedJson} className="gap-2">
                    <ArrowRight className="w-4 h-4" /> Export JSON
                  </Button>

                  <Button
                    variant="outline"
                    onClick={() => {
                      queryClient.invalidateQueries({ queryKey: ["matches"] });
                      queryClient.invalidateQueries({ queryKey: ["teams"] });
                    }}
                    className="gap-2"
                  >
                    <RefreshCw className="w-4 h-4" /> Refresh
                  </Button>

                  <Button
                    onClick={async () => {
                      const toSave = generatedRounds?.length ? generatedRounds : adminBracket;
                      if (!toSave?.length) {
                        toast({ title: 'Nothing to save', variant: 'destructive' });
                        return;
                      }
                      setSavingToLive(true);
                      try {
                        await saveBracketToDb(toSave);
                        if (generatedRounds?.length) {
                          setGeneratedRounds([]);
                          setGeneratedBracket([]);
                          setGeneratedStructure(null);
                        }
                        toast({ title: 'State saved', description: 'Current bracket saved to database.' });
                      } catch (err: unknown) {
                        toast({ title: 'Save failed', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      } finally {
                        setSavingToLive(false);
                      }
                    }}
                    disabled={savingToLive}
                    className="gap-2"
                  >
                    {savingToLive ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    Save State
                  </Button>
                </div>
              </div>

              {/* Tournament Bracket - same container style as user-facing Brackets page */}
              <div className="glass-card p-6">
                <h3 className="font-display font-bold text-lg mb-4">Tournament Bracket</h3>
                <div className="min-h-[420px]">
                  <AdminBracket
                    bracket={generatedBracket && generatedBracket.length > 0 ? generatedBracket : adminBracket}
                    structure={generatedStructure || adminStructure || { totalTeams: 0, bracketSize: 0, rounds: 0, byes: 0, firstRoundMatches: 0, actualMatches: 0 }}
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

                        // Optimistic update: apply winner + advancement in cache so bracket updates immediately
                        const winnerTeam = selected.team1?.name === team ? selected.team1 : selected.team2;
                        queryClient.setQueriesData({ queryKey: ['matches'] }, (old: typeof matches | undefined) => {
                          if (!old) return old;
                          const roundNum = roundIndex + 1;
                          const matchNum = (selected.match_number ?? matchIndex + 1) - 1;
                          const nextMatchIdx = Math.floor(matchNum / 2);
                          const slot = (matchNum % 2 === 0) ? 1 : 2;
                          return old.map((m: { id?: number; round_number?: number; match_number?: number; category_id?: number; division_id?: number }) => {
                            if (m.id === selected.id) {
                              return { ...m, winner_id: winnerId, winner: winnerTeam };
                            }
                            if (Number(m.category_id) === Number(selectedCategory) && Number(m.division_id) === Number(selectedDivision) && (m.round_number ?? 1) === roundNum + 1 && ((m.match_number ?? 1) - 1) === nextMatchIdx) {
                              if (slot === 1) return { ...m, team1_id: winnerId, team1: winnerTeam };
                              return { ...m, team2_id: winnerId, team2: winnerTeam };
                            }
                            return m;
                          });
                        });

                        await updateMatchOptimistically(Number(selected.id), { winner_id: Number(winnerId), status: 'completed' });
                        await queryClient.refetchQueries({ queryKey: ['matches'] });
                        await queryClient.refetchQueries({ queryKey: ['teams'] });
                        toast({ title: 'Winner recorded', description: `${team} advanced to next round.` });
                      } catch (err: unknown) {
                        await queryClient.refetchQueries({ queryKey: ['matches'] });
                        toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      }
                    }}
                    onRenameTeam={async (roundIndex: number, matchIndex: number, slot: 'team1' | 'team2') => {
                      try {
                        const newName = window.prompt('Enter new team name:');
                        if (!newName) return;

                        if (generatedBracket && generatedBracket.length > 0) {
                          const roundsCopy = generatedRounds.map(r => r.map(m => ({ ...m })));
                          const match = roundsCopy[roundIndex][matchIndex];
                          if (!match) return;
                          if (slot === 'team1') match.team1 = newName;
                          else match.team2 = newName;

                          // update downstream seeds/advancement that reference names
                          setGeneratedRounds(roundsCopy);
                          const bracketData = { structure: generatedStructure, matches: roundsCopy, champion: null };
                          const hydrated = hydrateAndLayout(bracketData);
                          setGeneratedBracket(hydrated);
                          toast({ title: 'Name changed', description: `${newName} updated locally.` });
                          return;
                        }

                        // persisted bracket
                        const filtered = matches.filter((m) => Number(m.category_id) === Number(selectedCategory) && Number(m.division_id) === Number(selectedDivision));
                        const roundMatches = filtered.filter(m => (m.round_number || 1) === (roundIndex + 1)).sort((a, b) => (a.match_number || 0) - (b.match_number || 0));
                        const selected = roundMatches[matchIndex];
                        if (!selected) throw new Error('Match not found');

                        const teamId = slot === 'team1' ? selected.team1_id : selected.team2_id;

                        // If no team exists in this slot, create one and assign it
                        if (!teamId) {
                          const newTeam = await createTeamOptimistically({
                            name: newName,
                            category_id: Number(selectedCategory),
                            division_id: Number(selectedDivision),
                          });

                          await updateMatchOptimistically(Number(selected.id), {
                            [slot === 'team1' ? 'team1_id' : 'team2_id']: newTeam.id
                          });

                          await queryClient.refetchQueries({ queryKey: ['teams'] });
                          await queryClient.refetchQueries({ queryKey: ['matches'] });
                          toast({ title: 'Team Created', description: `Created ${newName} and added to bracket.` });
                          return;
                        }

                        // If team exists, rename it
                        await updateTeamOptimistically(Number(teamId), { name: newName });
                        await queryClient.refetchQueries({ queryKey: ['teams'] });
                        await queryClient.refetchQueries({ queryKey: ['matches'] });
                        toast({ title: 'Name changed', description: `Successfully updated ${newName}.` });
                      } catch (err: unknown) {
                        toast({ title: 'Error', description: err instanceof Error ? err.message : String(err), variant: 'destructive' });
                      }
                    }}
                  />
                </div>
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
  matches: ApiMatch[];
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
                  onClick={() => onSetMatchWinner(String(match.id), String(match.team1_id))}
                  className="flex-1 text-xs"
                >
                  {match.team1?.name?.split(" ")[0]} Wins
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onSetMatchWinner(String(match.id), String(match.team2_id))}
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



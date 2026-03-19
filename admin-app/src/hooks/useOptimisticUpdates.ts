import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/services/apiClient";
import { toast } from "sonner";

export function useOptimisticUpdates() {
    const queryClient = useQueryClient();

    const updateMatchOptimistically = async (matchId: number, updates: any) => {
        // 1. Optimistically update the UI immediately
        queryClient.setQueryData(['matches'], (old: any) => {
            if (!old) return old;
            return old.map((match: any) =>
                match.id === matchId ? { ...match, ...updates } : match
            );
        });

        try {
            // 2. Send update to backend
            const result = await apiClient.updateMatch(matchId, updates);
            toast.success("Result saved");
            return result;
        } catch (error) {
            // 3. Rollback
            queryClient.invalidateQueries({ queryKey: ['matches'] });
            toast.error("Failed to save result");
            throw error;
        }
    };

    const createTeamOptimistically = async (team: any) => {
        const tempId = Date.now();
        queryClient.setQueryData(['teams'], (old: any) => {
            if (!old) return [{ ...team, id: tempId }];
            return [...old, { ...team, id: tempId }];
        });

        try {
            const result = await apiClient.createTeam(team);
            queryClient.setQueryData(['teams'], (old: any) => {
                if (!old) return [result];
                return old.map((t: any) => t.id === tempId ? result : t);
            });
            toast.success("Team created");
            return result;
        } catch (error) {
            queryClient.invalidateQueries({ queryKey: ['teams'] });
            toast.error("Failed to create team");
            throw error;
        }
    };

    const updateTeamOptimistically = async (id: number, updates: any) => {
        queryClient.setQueryData(['teams'], (old: any) => {
            if (!old) return old;
            return old.map((t: any) => t.id === id ? { ...t, ...updates } : t);
        });

        try {
            const result = await apiClient.updateTeam(id, updates);
            toast.success("Team updated");
            return result;
        } catch (error) {
            queryClient.invalidateQueries({ queryKey: ['teams'] });
            toast.error("Failed to update team");
            throw error;
        }
    };

    return {
        updateMatchOptimistically,
        createTeamOptimistically,
        updateTeamOptimistically
    };
}

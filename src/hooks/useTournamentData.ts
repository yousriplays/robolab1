import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getCategories, getDivisions, getTeams, getMatches, Category, Division, Team, Match } from "@/lib/supabase-queries";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

export function useCategories() {
  return useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: getCategories,
    staleTime: 1000 * 60 * 10, // 10 minutes - categories rarely change
    refetchOnWindowFocus: false,
  });
}

export function useDivisions() {
  return useQuery<Division[]>({
    queryKey: ["divisions"],
    queryFn: getDivisions,
    staleTime: 1000 * 60 * 10, // 10 minutes - divisions rarely change
    refetchOnWindowFocus: false,
  });
}

export function useTeams(categoryId?: number, divisionId?: number) {
  return useQuery<Team[]>({
    queryKey: ["teams", categoryId, divisionId],
    queryFn: () => getTeams(categoryId, divisionId),
    staleTime: 1000 * 30, // 30 seconds for better live update balance
    refetchOnWindowFocus: false, // Prevent unnecessary refetches on tab switches
  });
}

export function useMatches(categoryId?: number, divisionId?: number, status?: string) {
  return useQuery<Match[]>({
    queryKey: ["matches", categoryId, divisionId, status],
    queryFn: () => getMatches(categoryId, divisionId, status),
    staleTime: 1000 * 30, // 30 seconds for better live update balance
    refetchOnWindowFocus: false, // Prevent unnecessary refetches on tab switches
  });
}

export function useRealtimeTeams() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase
      .channel("teams-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "teams" },
        (payload) => {
          // Selective invalidation based on the changed team's category/division
          const team = payload.new as any;
          if (team?.category_id && team?.division_id) {
            queryClient.invalidateQueries({
              queryKey: ["teams", team.category_id, team.division_id]
            });
          } else {
            // Fallback to invalidating all teams if we can't determine category/division
            queryClient.invalidateQueries({ queryKey: ["teams"] });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
}

export function useRealtimeMatches() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase
      .channel("matches-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches" },
        (payload) => {
          // Selective invalidation based on the changed match's category/division
          const match = payload.new as any;
          if (match?.category_id && match?.division_id) {
            queryClient.invalidateQueries({
              queryKey: ["matches", match.category_id, match.division_id]
            });
          } else {
            // Fallback to invalidating all matches if we can't determine category/division
            queryClient.invalidateQueries({ queryKey: ["matches"] });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
}


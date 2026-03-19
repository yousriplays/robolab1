import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { apiClient } from "@/services/apiClient";
import { getSocket } from "@/services/websocketClient";

export interface Category {
  id: number;
  name: string;
  description?: string;
}

export interface Division {
  id: number;
  name: string;
  description?: string;
}

export interface Team {
  id: number;
  name: string;
  category_id: number;
  division_id: number;
  members?: string[];
  robot_name?: string;
  robot_description?: string;
  wins?: number;
  losses?: number;
  is_qualified?: boolean;
  is_eliminated?: boolean;
  rank_position?: number;
  logo_url?: string;
  robot_photo_url?: string;
  team_photo_url?: string;
  category?: { id: number; name: string };
  division?: { id: number; name: string };
}

export interface Match {
  id: number;
  match_number: number;
  round_number?: number; // Added to match backend
  category_id: number;
  division_id: number;
  team1_id?: number;
  team2_id?: number;
  winner_id?: number;
  status: string;
  round?: string;
  team1?: Team; // Joined data
  team2?: Team;
  winner?: Team;
  created_at?: string;
}

export function useCategories() {
  return useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: () => apiClient.getCategories(),
    staleTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
  });
}

export function useDivisions() {
  return useQuery<Division[]>({
    queryKey: ["divisions"],
    queryFn: () => apiClient.getDivisions(),
    staleTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
  });
}

export function useTeams(categoryId?: number, divisionId?: number) {
  return useQuery<Team[]>({
    queryKey: ["teams", categoryId, divisionId],
    queryFn: () => apiClient.getTeams(categoryId, divisionId),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });
}

export function useMatches(categoryId?: number, divisionId?: number, status?: string) {
  return useQuery<Match[]>({
    queryKey: ["matches", categoryId, divisionId, status],
    queryFn: () => apiClient.getMatches(categoryId, divisionId, status),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });
}

// Real-time hooks using WebSocket
export function useRealtimeTeams() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();

    const handleTeamsUpdate = (payload: any) => {
      console.log('Teams update received:', payload);
      queryClient.invalidateQueries({ queryKey: ["teams"] });
    };

    const handleTeamsOptimistic = (payload: any) => {
      console.log('Teams optimistic update:', payload);
      queryClient.invalidateQueries({ queryKey: ["teams"] });
    };

    socket.on('teams:update', handleTeamsUpdate);
    socket.on('teams:optimistic', handleTeamsOptimistic);

    return () => {
      socket.off('teams:update', handleTeamsUpdate);
      socket.off('teams:optimistic', handleTeamsOptimistic);
    };
  }, [queryClient]);
}

export function useRealtimeMatches() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();

    const handleMatchesUpdate = (payload: any) => {
      console.log('Matches update received:', payload);
      queryClient.invalidateQueries({ queryKey: ["matches"] });
    };

    const handleMatchesOptimistic = (payload: any) => {
      console.log('Matches optimistic update:', payload);
      queryClient.invalidateQueries({ queryKey: ["matches"] });
    };

    socket.on('matches:update', handleMatchesUpdate);
    socket.on('matches:optimistic', handleMatchesOptimistic);

    return () => {
      socket.off('matches:update', handleMatchesUpdate);
      socket.off('matches:optimistic', handleMatchesOptimistic);
    };
  }, [queryClient]);
}

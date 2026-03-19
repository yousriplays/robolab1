import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { apiClient } from "@/services/apiClient";
import { getSocket } from "@/services/websocketClient";

export interface Group {
  id: number;
  name: string;
  category_id: number;
  division_id: number;
}

export function useGroups(categoryId?: number, divisionId?: number) {
  return useQuery<Group[]>({
    queryKey: ["groups", categoryId, divisionId],
    queryFn: () => apiClient.getGroups(categoryId, divisionId),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });
}

export function useRealtimeGroups() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = getSocket();

    const handleGroupsUpdate = (payload: any) => {
      console.log('Groups update received:', payload);
      queryClient.invalidateQueries({ queryKey: ["groups"] });
    };

    socket.on('groups:update', handleGroupsUpdate);

    return () => {
      socket.off('groups:update', handleGroupsUpdate);
    };
  }, [queryClient]);
}

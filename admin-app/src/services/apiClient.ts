// Use relative URL - nginx will proxy to backend
const API_URL = import.meta.env.VITE_API_URL || '';


async function fetchAPI(endpoint: string, options: RequestInit = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers,
        },
    });

    if (!response.ok) {
        throw new Error(`API error: ${response.statusText}`);
    }

    // Handle 204 No Content responses
    if (response.status === 204) {
        return null;
    }

    return response.json();
}

export const apiClient = {
    // Categories
    getCategories: () => fetchAPI('/api/categories'),

    // Divisions
    getDivisions: () => fetchAPI('/api/divisions'),

    // Teams
    getTeams: (categoryId?: number, divisionId?: number) => {
        const params = new URLSearchParams();
        if (categoryId) params.append('categoryId', categoryId.toString());
        if (divisionId) params.append('divisionId', divisionId.toString());
        return fetchAPI(`/api/teams?${params.toString()}`);
    },

    createTeam: (data: any) =>
        fetchAPI('/api/teams', {
            method: 'POST',
            body: JSON.stringify(data),
        }),

    updateTeam: (id: number, data: any) =>
        fetchAPI(`/api/teams/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        }),

    deleteTeam: (id: number) =>
        fetchAPI(`/api/teams/${id}`, {
            method: 'DELETE',
        }),

    // Matches
    getMatches: (categoryId?: number, divisionId?: number, status?: string) => {
        const params = new URLSearchParams();
        if (categoryId) params.append('categoryId', categoryId.toString());
        if (divisionId) params.append('divisionId', divisionId.toString());
        if (status) params.append('status', status);
        return fetchAPI(`/api/matches?${params.toString()}`);
    },

    updateMatch: (id: number | string, data: any) =>
        fetchAPI(`/api/matches/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(data),
        }),

    // Groups
    getGroups: (categoryId?: number, divisionId?: number) => {
        const params = new URLSearchParams();
        if (categoryId) params.append('categoryId', categoryId.toString());
        if (divisionId) params.append('divisionId', divisionId.toString());
        return fetchAPI(`/api/groups?${params.toString()}`);
    },

    // Bulk Operations (Proxy)
    deleteMatches: (categoryId: number, divisionId: number) => {
        const params = new URLSearchParams();
        params.append('categoryId', categoryId.toString());
        params.append('divisionId', divisionId.toString());
        return fetchAPI(`/api/matches?${params.toString()}`, {
            method: 'DELETE',
        });
    },

    createMatchesBulk: (matches: any[]) =>
        fetchAPI('/api/matches/bulk', {
            method: 'POST',
            body: JSON.stringify(matches),
        }),
};

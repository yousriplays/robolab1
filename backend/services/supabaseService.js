import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase credentials in environment variables');
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false
    }
});

/**
 * Initialize real-time listeners for database changes
 * Broadcasts changes to all connected WebSocket clients
 */
export function initializeSupabaseListeners(io) {
    console.log('Initializing Supabase real-time listeners...');

    // Teams changes
    supabase
        .channel('teams-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, (payload) => {
            console.log('Teams change detected:', payload.eventType);
            io.emit('teams:update', {
                event: payload.eventType,
                data: payload.new || payload.old,
                timestamp: new Date().toISOString()
            });
        })
        .subscribe();

    // Matches changes
    supabase
        .channel('matches-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, (payload) => {
            console.log('Matches change detected:', payload.eventType);
            io.emit('matches:update', {
                event: payload.eventType,
                data: payload.new || payload.old,
                timestamp: new Date().toISOString()
            });
        })
        .subscribe();

    // Groups changes
    supabase
        .channel('groups-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, (payload) => {
            console.log('Groups change detected:', payload.eventType);
            io.emit('groups:update', {
                event: payload.eventType,
                data: payload.new || payload.old,
                timestamp: new Date().toISOString()
            });
        })
        .subscribe();

    // Categories changes
    supabase
        .channel('categories-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, (payload) => {
            console.log('Categories change detected:', payload.eventType);
            io.emit('categories:update', {
                event: payload.eventType,
                data: payload.new || payload.old,
                timestamp: new Date().toISOString()
            });
        })
        .subscribe();

    // Divisions changes
    supabase
        .channel('divisions-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'divisions' }, (payload) => {
            console.log('Divisions change detected:', payload.eventType);
            io.emit('divisions:update', {
                event: payload.eventType,
                data: payload.new || payload.old,
                timestamp: new Date().toISOString()
            });
        })
        .subscribe();

    console.log('✓ Real-time listeners initialized');
}

// Database query functions
export async function getCategories() {
    const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('name');

    if (error) throw error;
    return data;
}

export async function getDivisions() {
    const { data, error } = await supabase
        .from('divisions')
        .select('*')
        .order('name');

    if (error) throw error;
    return data;
}

export async function getTeams(categoryId, divisionId) {
    let query = supabase.from('teams').select('*, category:categories(id, name), division:divisions(id, name)');

    if (categoryId) query = query.eq('category_id', categoryId);
    if (divisionId) query = query.eq('division_id', divisionId);

    const { data, error } = await query.order('name');
    if (error) throw error;
    return data;
}

export async function getMatches(categoryId, divisionId, status) {
    let query = supabase.from('matches').select('*, team1:teams!team1_id(id, name, rank_position), team2:teams!team2_id(id, name, rank_position), winner:teams!winner_id(id, name)');

    if (categoryId) query = query.eq('category_id', categoryId);
    if (divisionId) query = query.eq('division_id', divisionId);
    if (status) query = query.eq('status', status);

    const { data, error } = await query.order('match_number');
    if (error) throw error;
    return data;
}

export async function getGroups(categoryId, divisionId) {
    let query = supabase.from('groups').select('*, group_teams(*, team:teams(id, name))');

    if (categoryId) query = query.eq('category_id', categoryId);
    if (divisionId) query = query.eq('division_id', divisionId);

    const { data, error } = await query.order('group_name');
    if (error) throw error;
    return data;
}

export async function updateMatch(id, updates) {
    const { data, error } = await supabase
        .from('matches')
        .update(updates)
        .eq('id', id)
        .select('*, team1:teams!team1_id(id, name), team2:teams!team2_id(id, name), winner:teams!winner_id(id, name)')
        .single();

    if (error) throw error;
    return data;
}

export async function createTeam(team) {
    const { data, error } = await supabase
        .from('teams')
        .insert(team)
        .select()
        .single();

    if (error) throw error;
    return data;
}

export async function updateTeam(id, updates) {
    const { data, error } = await supabase
        .from('teams')
        .update(updates)
        .eq('id', id)
        .select('*, category:categories(id, name), division:divisions(id, name)')
        .single();

    if (error) throw error;
    return data;
}

export async function deleteMatches(categoryId, divisionId) {
    const { error } = await supabase
        .from('matches')
        .delete()
        .eq('category_id', categoryId)
        .eq('division_id', divisionId);

    if (error) throw error;
}

export async function createMatchesBulk(matches) {
    const { data, error } = await supabase
        .from('matches')
        .insert(matches)
        .select();

    if (error) throw error;
    return data;
}

export async function deleteTeam(id) {
    const { error } = await supabase
        .from('teams')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

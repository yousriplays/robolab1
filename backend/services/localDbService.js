import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure data directory exists
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initialize DB if empty
const INITIAL_DB = {
    categories: [
        { id: 1, name: 'Suiveur' },
        { id: 2, name: 'Tout Terrain' }
    ],
    divisions: [
        { id: 1, name: 'Junior' },
        { id: 2, name: 'Adult' }
    ],
    teams: [],
    matches: [],
    groups: []
};

let dbCache = null;

// Helper to read DB (Allocates from Cache)
function readDb() {
    if (dbCache) return dbCache;

    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_DB, null, 2));
        dbCache = JSON.parse(JSON.stringify(INITIAL_DB)); // Deep copy
        return dbCache;
    }
    try {
        const data = fs.readFileSync(DB_FILE, 'utf8');
        dbCache = JSON.parse(data);

        // Data Migration / Fix (Apply on load)
        let changed = false;

        // Fix Categories
        const cat1 = dbCache.categories.find(c => c.id === 1);
        if (cat1 && cat1.name !== 'Suiveur') { cat1.name = 'Suiveur'; changed = true; }

        const cat2 = dbCache.categories.find(c => c.id === 2);
        if (cat2 && cat2.name !== 'Tout Terrain') { cat2.name = 'Tout Terrain'; changed = true; }

        // Remove 'Combat' if exists (id 3)
        if (dbCache.categories.some(c => c.id === 3)) {
            dbCache.categories = dbCache.categories.filter(c => c.id !== 3);
            changed = true;
        }

        // Fix Divisions
        const div2 = dbCache.divisions.find(d => d.id === 2);
        if (div2 && div2.name !== 'Adult') { div2.name = 'Adult'; changed = true; }

        if (changed) writeDb(dbCache);

        return dbCache;
    } catch (err) {
        console.error('Error reading DB:', err);
        dbCache = JSON.parse(JSON.stringify(INITIAL_DB));
        return dbCache;
    }
}

// Helper to write DB (Updates Cache + Disk)
function writeDb(data) {
    dbCache = data; // Update cache
    // Async write to avoid blocking (fire and forget for responsiveness, or sync if safety critical)
    // For "instant" feel, we'll write Sync but the read cache optimization is the big win.
    // To be super safe on Docker volumes, we keep Sync but rely on Cache for Reads.
    try {
        fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
    } catch (e) {
        console.error("Write failed", e);
    }
}

// Helper to generate IDs (simple auto-increment simulation)
function getNextId(collection) {
    if (collection.length === 0) return 1;
    const ids = collection.map(item => Number(item.id)).filter(n => !isNaN(n));
    return (Math.max(...ids) || 0) + 1;
}

let ioInstance = null;

export function initializeSupabaseListeners(io) {
    ioInstance = io;
    readDb(); // Pre-load cache
    console.log('✓ Local DB listeners initialized (Socket.io ready)');
}

// --- Data Access Methods ---

export async function getCategories() {
    return readDb().categories;
}

export async function getDivisions() {
    return readDb().divisions;
}

export async function getTeams(categoryId, divisionId) {
    const db = readDb();
    let teams = db.teams.map(t => ({
        ...t,
        category: db.categories.find(c => c.id == t.category_id),
        division: db.divisions.find(d => d.id == t.division_id)
    }));

    if (categoryId) teams = teams.filter(t => t.category_id == categoryId);
    if (divisionId) teams = teams.filter(t => t.division_id == divisionId);

    return teams.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getMatches(categoryId, divisionId, status) {
    const db = readDb();
    let matches = db.matches.map(m => ({
        ...m,
        team1: db.teams.find(t => t.id == m.team1_id),
        team2: db.teams.find(t => t.id == m.team2_id),
        winner: db.teams.find(t => t.id == m.winner_id)
    }));

    if (categoryId) matches = matches.filter(m => m.category_id == categoryId);
    if (divisionId) matches = matches.filter(m => m.division_id == divisionId);
    if (status) matches = matches.filter(m => m.status == status);

    return matches.sort((a, b) => (a.match_number || 0) - (b.match_number || 0));
}

export async function getGroups(categoryId, divisionId) {
    const db = readDb();
    let groups = db.groups;
    // Note: Groups logic in this system is complex, simplifying for basic bracket support first
    if (categoryId) groups = groups.filter(g => g.category_id == categoryId);
    if (divisionId) groups = groups.filter(g => g.division_id == divisionId);
    return groups;
}

export async function createTeam(teamData) {
    const db = readDb();
    const newTeam = {
        ...teamData,
        id: getNextId(db.teams),
        created_at: new Date().toISOString()
    };
    db.teams.push(newTeam);
    writeDb(db);

    if (ioInstance) {
        ioInstance.emit('teams:update', { event: 'INSERT', new: newTeam });
    }
    return newTeam;
}

export async function updateTeam(id, updates) {
    const db = readDb();
    const index = db.teams.findIndex(t => t.id == id);
    if (index === -1) throw new Error('Team not found');

    const updatedTeam = { ...db.teams[index], ...updates };
    db.teams[index] = updatedTeam;
    writeDb(db);

    if (ioInstance) {
        ioInstance.emit('teams:update', { event: 'UPDATE', new: updatedTeam });
    }
    return updatedTeam;
}

export async function deleteTeam(id) {
    const db = readDb();
    const index = db.teams.findIndex(t => t.id == id);
    if (index === -1) return;

    const deleted = db.teams[index];
    db.teams.splice(index, 1);
    writeDb(db);

    if (ioInstance) {
        ioInstance.emit('teams:update', { event: 'DELETE', old: deleted });
    }
}

export async function createMatchesBulk(matchesData) {
    const db = readDb();
    const newMatches = matchesData.map(m => ({
        ...m,
        id: getNextId(db.matches) + (Math.random() * 0.001), // simplistic unique fix for bulk
        status: m.status || 'pending',
        created_at: new Date().toISOString()
    }));

    // Fix IDs to be sequential properly
    let startId = getNextId(db.matches);
    newMatches.forEach((m, i) => m.id = startId + i);

    db.matches.push(...newMatches);
    writeDb(db);

    if (ioInstance) {
        // Broadcast bulk update as a generic refresh signal or individual inserts
        ioInstance.emit('matches:bulk_update', { event: 'INSERT', count: newMatches.length });
        // Emit standard update for consistency
        ioInstance.emit('matches:update', { event: 'INSERT', new: newMatches[0] });
    }
    return newMatches;
}

export async function updateMatch(id, updates) {
    const db = readDb();
    const index = db.matches.findIndex(m => m.id == id);
    if (index === -1) throw new Error('Match not found');

    const updatedMatch = { ...db.matches[index], ...updates };
    db.matches[index] = updatedMatch;
    writeDb(db);

    // Enrich for response (admin app expects related objects)
    const enriched = {
        ...updatedMatch,
        team1: db.teams.find(t => t.id == updatedMatch.team1_id),
        team2: db.teams.find(t => t.id == updatedMatch.team2_id),
        winner: db.teams.find(t => t.id == updatedMatch.winner_id)
    };

    if (ioInstance) {
        ioInstance.emit('matches:update', { event: 'UPDATE', new: enriched });
    }

    // --- BRACKET ADVANCEMENT LOGIC (Backend Side) ---
    if (updates.winner_id && updates.status === 'completed') {
        const winnerId = updates.winner_id;
        try {
            const roundNum = Number(updatedMatch.round_number);
            const matchNum = Number(updatedMatch.match_number);

            // Calculate Next Match
            const matchIndex = matchNum - 1;
            const nextMatchIndex = Math.floor(matchIndex / 2);
            const slot = (matchIndex % 2 === 0) ? 1 : 2;
            const nextMatchNumber = nextMatchIndex + 1;
            const nextRoundNum = roundNum + 1;

            // Find Next Match
            const nextMatch = db.matches.find(m =>
                String(m.category_id) === String(updatedMatch.category_id) &&
                String(m.division_id) === String(updatedMatch.division_id) &&
                Number(m.round_number) === nextRoundNum &&
                Number(m.match_number) === nextMatchNumber
            );

            if (nextMatch) {
                console.log(`[Backend] Advancing winner ${winnerId} to Match ${nextMatch.id} (R${nextRoundNum} M${nextMatchNumber})`);

                const nextUpdate = {};
                if (slot === 1) nextUpdate.team1_id = winnerId;
                else nextUpdate.team2_id = winnerId;

                // Recursively updatene next match (or just direct write to avoid loop, 
                // but utilizing updateMatch ensures socket emit happens!)
                await updateMatch(nextMatch.id, nextUpdate);
            } else {
                console.log(`[Backend] No next match found for advancement (Might be final). R${nextRoundNum} M${nextMatchNumber}`);
            }

            // Update Stats (Wins/Losses)
            // Note: This logic could be flawed if matches are re-played or updated multiple times. 
            // Simple increment for now, assuming linear progression.
            // (Skipping for now to prioritize advancement fix stability)

        } catch (advErr) {
            console.error("[Backend] Error advancing bracket:", advErr);
        }
    }
    // ------------------------------------------------

    return enriched;
}

export async function deleteMatches(categoryId, divisionId) {
    const db = readDb();
    const initialLen = db.matches.length;
    db.matches = db.matches.filter(m => !(m.category_id == categoryId && m.division_id == divisionId));

    if (db.matches.length !== initialLen) {
        writeDb(db);
        if (ioInstance) {
            ioInstance.emit('matches:bulk_update', { event: 'DELETE' });
        }
    }
}

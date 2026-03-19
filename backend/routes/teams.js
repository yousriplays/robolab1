import express from 'express';
import { getTeams, createTeam, updateTeam, deleteTeam } from '../services/localDbService.js';

const router = express.Router();

// GET /api/teams - Get teams with optional filters
router.get('/', async (req, res) => {
    try {
        const { categoryId, divisionId } = req.query;
        const teams = await getTeams(categoryId, divisionId);
        res.json(teams);
    } catch (error) {
        console.error('Error fetching teams:', error);
        res.status(500).json({ error: error.message });
    }
});

// POST /api/teams - Create a new team
router.post('/', async (req, res) => {
    try {
        const io = req.app.get('io');
        console.log('Creating team:', req.body);
        const team = await createTeam(req.body);
        console.log('Team created:', team);

        // Emit optimistic update event
        io.emit('teams:optimistic', {
            event: 'INSERT',
            data: team,
            timestamp: new Date().toISOString()
        });

        res.status(201).json(team);
    } catch (error) {
        console.error('Error creating team:', error);
        res.status(500).json({ error: error.message });
    }
});

// PATCH /api/teams/:id - Update a team
router.patch('/:id', async (req, res) => {
    try {
        const io = req.app.get('io');
        const team = await updateTeam(req.params.id, req.body);

        // Emit optimistic update event
        io.emit('teams:optimistic', {
            event: 'UPDATE',
            data: team,
            timestamp: new Date().toISOString()
        });

        res.json(team);
    } catch (error) {
        console.error('Error updating team:', error);
        res.status(500).json({ error: error.message });
    }
});

// DELETE /api/teams/:id - Delete a team
router.delete('/:id', async (req, res) => {
    try {
        const io = req.app.get('io');
        await deleteTeam(req.params.id);

        // Emit optimistic update event
        io.emit('teams:optimistic', {
            event: 'DELETE',
            data: { id: req.params.id },
            timestamp: new Date().toISOString()
        });

        res.status(204).send();
    } catch (error) {
        console.error('Error deleting team:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;

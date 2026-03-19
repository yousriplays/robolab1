import express from 'express';
import { getMatches, updateMatch, deleteMatches, createMatchesBulk } from '../services/localDbService.js';

const router = express.Router();

// GET /api/matches - Get matches with optional filters
router.get('/', async (req, res) => {
    try {
        const { categoryId, divisionId, status } = req.query;
        const matches = await getMatches(categoryId, divisionId, status);
        res.json(matches);
    } catch (error) {
        console.error('Error fetching matches:', error);
        res.status(500).json({ error: error.message });
    }
});

// DELETE /api/matches - Delete matches by category/division
router.delete('/', async (req, res) => {
    try {
        const { categoryId, divisionId } = req.query;
        if (!categoryId || !divisionId) {
            return res.status(400).json({ error: 'categoryId and divisionId are required' });
        }
        await deleteMatches(categoryId, divisionId);
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting matches:', error);
        res.status(500).json({ error: error.message });
    }
});

// POST /api/matches/bulk - Bulk create matches
router.post('/bulk', async (req, res) => {
    try {
        const io = req.app.get('io');
        const matches = await createMatchesBulk(req.body);

        // Emit bulk update event
        io.emit('matches:bulk_update', {
            event: 'INSERT_BULK',
            count: matches.length,
            timestamp: new Date().toISOString()
        });

        res.status(201).json(matches);
    } catch (error) {
        console.error('Error creating matches bulk:', error);
        res.status(500).json({ error: error.message });
    }
});

// PATCH /api/matches/:id - Update a match (for bracket updates)
router.patch('/:id', async (req, res) => {
    try {
        const io = req.app.get('io');
        const match = await updateMatch(req.params.id, req.body);

        // Emit optimistic update event immediately
        io.emit('matches:optimistic', {
            event: 'UPDATE',
            data: match,
            timestamp: new Date().toISOString()
        });

        res.json(match);
    } catch (error) {
        console.error('Error updating match:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;

import express from 'express';
import { getGroups } from '../services/localDbService.js';

const router = express.Router();

// GET /api/groups - Get groups with optional filters
router.get('/', async (req, res) => {
    try {
        const { categoryId, divisionId } = req.query;
        const groups = await getGroups(categoryId, divisionId);
        res.json(groups);
    } catch (error) {
        console.error('Error fetching groups:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;

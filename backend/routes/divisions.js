import express from 'express';
import { getDivisions } from '../services/localDbService.js';

const router = express.Router();

// GET /api/divisions - Get all divisions
router.get('/', async (req, res) => {
    try {
        const divisions = await getDivisions();
        res.json(divisions);
    } catch (error) {
        console.error('Error fetching divisions:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;

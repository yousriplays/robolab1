import express from 'express';
import { getCategories } from '../services/localDbService.js';

const router = express.Router();

// GET /api/categories - Get all categories
router.get('/', async (req, res) => {
    try {
        const categories = await getCategories();
        res.json(categories);
    } catch (error) {
        console.error('Error fetching categories:', error);
        res.status(500).json({ error: error.message });
    }
});

export default router;

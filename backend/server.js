import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import { initializeSupabaseListeners } from './services/localDbService.js';
import teamsRouter from './routes/teams.js';
import matchesRouter from './routes/matches.js';
import categoriesRouter from './routes/categories.js';
import divisionsRouter from './routes/divisions.js';
import groupsRouter from './routes/groups.js';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API Routes
app.use('/api/teams', teamsRouter);
app.use('/api/matches', matchesRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/divisions', divisionsRouter);
app.use('/api/groups', groupsRouter);

// WebSocket connections
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

// Make io available globally for broadcasting from routes
app.set('io', io);

// Initialize Supabase real-time listeners
initializeSupabaseListeners(io);

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`Backend API server running on port ${PORT}`);
  console.log(`WebSocket server ready`);
});

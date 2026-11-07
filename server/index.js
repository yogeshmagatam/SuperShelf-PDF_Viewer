import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

import documentsRouter from './routes/documents.js';
import tokensRouter from './routes/tokens.js';
import analyticsRouter from './routes/analytics.js';
import leadsRouter from './routes/leads.js';
import chatRouter from './routes/chat.js';
import apikeysRouter from './routes/apikeys.js';
import authRouter from './routes/auth.js';
import { initSeedData } from './services/seedData.js';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;

// Enable CORS for all client domains (including LMS and external portals)
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key', 'x-api-key', 'ngrok-skip-browser-warning']
}));

// Embed Security Headers: Allow embedding inside https://opencs.in and localhost
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://opencs.in https://*.opencs.in http://localhost:* http://127.0.0.1:*;"
  );
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static SDK endpoint (serves supershelf.js and viewer.min.js alias)
const sdkDir = path.join(__dirname, '..', 'sdk');
app.use('/sdk', express.static(sdkDir));
app.get('/sdk/viewer.min.js', (req, res) => {
  res.sendFile(path.join(sdkDir, 'supershelf.js'));
});

// Demo external embed page
const demoDir = path.join(__dirname, '..', 'demo');
app.use('/demo', express.static(demoDir));

// Initialize database with realistic seed data
initSeedData();

// Mount API routes
app.use('/api/v1/documents', documentsRouter);
app.use('/api/v1/tokens', tokensRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/leads', leadsRouter);
app.use('/api/v1/chat', chatRouter);
app.use('/api/v1/apikeys', apikeysRouter);
app.use('/api/v1/auth', authRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SuperShelf Cloud PDF Engine',
    timestamp: new Date().toISOString(),
    version: '1.0.0-prod'
  });
});

// Catch-all 404 for unhandled API endpoints - guarantee clean JSON response, NEVER HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// Serve static frontend build if present
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/sdk')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({
    success: false,
    error: err.message || 'Internal server error'
  });
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`\n🚀 SuperShelf API & Cloud PDF Engine running on http://localhost:${PORT}`);
    console.log(`📚 JavaScript SDK available at: http://localhost:${PORT}/sdk/supershelf.js\n`);
  });
}

export default app;
export { app };

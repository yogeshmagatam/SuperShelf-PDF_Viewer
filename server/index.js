import { config, validateConfig } from './config.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import documentsRouter from './routes/documents.js';
import tokensRouter from './routes/tokens.js';
import analyticsRouter from './routes/analytics.js';
import leadsRouter from './routes/leads.js';
import chatRouter from './routes/chat.js';
import apikeysRouter from './routes/apikeys.js';
import authRouter, { SESSION_COOKIE } from './routes/auth.js';
import { initSeedData } from './services/seedData.js';
import { bootstrap } from './services/bootstrap.js';
import { apiLimiter } from './http/rateLimits.js';

validateConfig();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

// Security headers. The CSP for the app itself is left to Phase 2; frame-ancestors is set below.
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: false, // embedding is controlled per response with CSP frame-ancestors
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

// CORS: only configured origins may call the API with credentials.
const allowedOrigins = new Set(config.corsOrigins);
app.use(cors({
  origin(origin, cb) {
    // Same-origin and non-browser requests have no Origin header.
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'X-Viewer-Token', 'X-Requested-With']
}));

// CSRF defence in depth (the session cookie is already SameSite=Strict): a cookie-carrying
// state-changing request from a browser must come from this site or an allowed origin.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.headers.cookie || !req.headers.cookie.includes(`${SESSION_COOKIE}=`)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  let sameHost = false;
  try { sameHost = new URL(origin).host === req.headers.host; } catch { sameHost = false; }
  if (sameHost || allowedOrigins.has(origin)) return next();
  return res.status(403).json({ success: false, error: 'Cross-site request blocked' });
});

// Which sites may frame SuperShelf pages (the embeddable viewer).
const frameAncestors = ["'self'", ...config.frameAncestors].join(' ');
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors};`);
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Static SDK (supershelf.js, plus the viewer.min.js alias)
const sdkDir = path.join(__dirname, '..', 'sdk');
app.use('/sdk', express.static(sdkDir));
app.get('/sdk/viewer.min.js', (req, res) => {
  res.sendFile(path.join(sdkDir, 'supershelf.js'));
});

// Demo external embed page (not in production)
if (!config.isProduction) {
  app.use('/demo', express.static(path.join(__dirname, '..', 'demo')));
}

app.use('/api', apiLimiter);

// API routes
app.use('/api/v1/documents', documentsRouter);
app.use('/api/v1/tokens', tokensRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/leads', leadsRouter);
app.use('/api/v1/chat', chatRouter);
app.use('/api/v1/apikeys', apikeysRouter);
app.use('/api/v1/auth', authRouter);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SuperShelf Cloud PDF Engine',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Unknown API endpoints always get JSON, never HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.path}` });
});

// Built frontend, if present
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/sdk')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global error handler: log details, return only safe messages.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = 'Internal server error';

  if (err.name === 'MulterError') {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (maximum 50 MB)' : 'Invalid upload';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (status < 500 && err.message) {
    message = err.message;
  }

  if (status >= 500) console.error('Unhandled server error:', err);
  if (res.headersSent) return res.end();
  res.status(status).json({ success: false, error: message });
});

await bootstrap();
if (config.seedDemoData) {
  initSeedData();
}

if (config.nodeEnv !== 'test') {
  app.listen(config.port, () => {
    console.log(`\n🚀 SuperShelf API running on http://localhost:${config.port} (${config.nodeEnv})`);
    console.log(`📚 JavaScript SDK: http://localhost:${config.port}/sdk/supershelf.js\n`);
  });
}

export default app;
export { app };

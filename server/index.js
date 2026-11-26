import { config, validateConfig } from './config.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

import { initDb, dbDriver, closeDb } from './db/client.js';
import { logger, httpLogger } from './http/logger.js';
import { apiLimiter } from './http/rateLimits.js';
import { storage } from './storage/index.js';
import * as Sentry from '@sentry/node';
import { closeRedis } from './cache/redis.js';
import { runHealthChecks } from './observability/health.js';
import { registry, metricsMiddleware } from './observability/metrics.js';
import { startWorker, stopWorker, enqueue } from './jobs/queue.js';
import './jobs/handlers.js';

import documentsRouter from './routes/documents.js';
import tokensRouter from './routes/tokens.js';
import analyticsRouter from './routes/analytics.js';
import leadsRouter from './routes/leads.js';
import apikeysRouter from './routes/apikeys.js';
import signingSecretsRouter from './routes/signingSecrets.js';
import orgRouter from './routes/org.js';
import auditRouter from './routes/audit.js';
import billingRouter, { webhookRouter as billingWebhookRouter } from './routes/billing.js';
import legalRouter from './routes/legal.js';
import { PlanLimitError } from './billing/limits.js';
import docsRouter, { docsPage } from './routes/docs.js';
import authRouter, { SESSION_COOKIE, identify } from './routes/auth.js';
import { initSeedData } from './services/seedData.js';
import { bootstrap } from './services/bootstrap.js';

validateConfig();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

app.use(httpLogger);
app.use(metricsMiddleware);

// Security headers. A CSP for the app itself is still to do; frame-ancestors is set below.
app.use(
  helmet({
    contentSecurityPolicy: false,
    frameguard: false, // embedding is controlled per response with CSP frame-ancestors
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);

// CORS: only configured origins may call the API with credentials.
const allowedOrigins = new Set(config.corsOrigins);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.has(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-API-Key',
      'X-Viewer-Token',
      'X-Requested-With',
      'X-Request-Id'
    ],
    exposedHeaders: ['X-Request-Id']
  })
);

// CSRF defence in depth (the session cookie is already SameSite=Strict): a cookie-carrying
// state-changing request from a browser must come from this site or an allowed origin.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.headers.cookie || !req.headers.cookie.includes(`${SESSION_COOKIE}=`)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  let sameHost = false;
  try {
    sameHost = new URL(origin).host === req.headers.host;
  } catch {
    sameHost = false;
  }
  if (sameHost || allowedOrigins.has(origin)) return next();
  return res.status(403).json({ success: false, error: 'Cross-site request blocked' });
});

// Which sites may frame SuperShelf pages (the embeddable viewer).
const frameAncestors = ["'self'", ...config.frameAncestors].join(' ');
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors};`);
  next();
});

// Payment webhooks are signed over the exact bytes sent, so they need the raw body.
app.use('/api/v1/billing/webhooks', express.raw({ type: '*/*', limit: '1mb' }), billingWebhookRouter);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Static SDK (supershelf.js, plus the viewer.min.js alias), served to partner sites via the
// cdn. hostname. The file name is not versioned, so caches hold it briefly and revalidate;
// deploys purge the CDN (see docs/DEPLOYMENT.md).
const sdkDir = path.join(__dirname, '..', 'sdk');
const SDK_CACHE = 'public, max-age=300, stale-while-revalidate=86400';
const setSdkHeaders = res => {
  res.setHeader('Cache-Control', SDK_CACHE);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
};
app.use('/sdk', express.static(sdkDir, { setHeaders: setSdkHeaders }));
app.get('/sdk/viewer.min.js', (req, res) => {
  setSdkHeaders(res);
  res.sendFile(path.join(sdkDir, 'supershelf.js'));
});

// Demo external embed page (not in production)
if (!config.isProduction) {
  app.use('/demo', express.static(path.join(__dirname, '..', 'demo')));
}

// Liveness: the process is up and serving requests. Cheap, no dependencies, for platform
// health checks that only need to know the server started (e.g. Render's free tier).
app.get('/api/health/live', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

// Readiness for uptime monitors and the load balancer: checks the database and file storage
// (503 when either fails) and reports Redis and job queue state. Never cached.
// Probes are not request-logged, so a change between ready and not ready is logged here,
// with each failing check's error, once per change rather than on every probe.
let lastReady = null;
app.get('/api/health', async (req, res) => {
  const { ok, body } = await runHealthChecks();
  if (ok !== lastReady) {
    lastReady = ok;
    if (ok) logger.info({ checks: body.checks }, 'health: ready');
    else logger.warn({ checks: body.checks, details: body.details }, 'health: NOT ready');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(ok ? 200 : 503).json(body);
});

// Prometheus metrics. Only served when METRICS_TOKEN is set, and only with that token.
if (config.metricsToken) {
  app.get('/metrics', async (req, res) => {
    const given = Buffer.from((req.headers.authorization || '').replace(/^Bearer /i, ''));
    const expected = Buffer.from(config.metricsToken);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      return res.status(401).set('WWW-Authenticate', 'Bearer').end();
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', registry.contentType);
    res.end(await registry.metrics());
  });
}

// Public browser settings, read at runtime so one image serves every environment.
// The Sentry DSN is public by design (it can only send events).
app.get('/runtime-config.js', (req, res) => {
  const cfg = { sentryDsn: config.clientSentryDsn, environment: config.sentry.environment, release: config.release };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.send(`window.__SUPERSHELF__ = ${JSON.stringify(cfg).replace(/</g, '\\u003c')};`);
});

app.use('/api', apiLimiter);
app.get('/api/docs', docsPage);
app.use('/api/v1', docsRouter);
app.use('/api', identify);

// API routes
app.use('/api/v1/documents', documentsRouter);
app.use('/api/v1/tokens', tokensRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/leads', leadsRouter);
app.use('/api/v1/apikeys', apikeysRouter);
app.use('/api/v1/signing-secrets', signingSecretsRouter);
app.use('/api/v1/org', orgRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/billing', billingRouter);
app.use('/api/v1/auth', authRouter);

// Unknown API endpoints always get JSON, never HTML
app.all('/api/*', (req, res) => {
  res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.path}` });
});

// Terms, Privacy Policy, DPA and sub-processor list
app.use('/legal', legalRouter);

// Built frontend, if present
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(
    express.static(clientDist, {
      setHeaders(res, filePath) {
        // Vite fingerprints everything under assets/, so it can be cached forever.
        // index.html must always be revalidated so a deploy is picked up at once.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/sdk')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Report unexpected (5xx) errors to Sentry; client errors (4xx) are not bugs.
Sentry.setupExpressErrorHandler(app, {
  shouldHandleError: err => (err.status || err.statusCode || 500) >= 500 && err.name !== 'MulterError'
});

// Global error handler: log details, return only safe messages.
app.use((err, req, res, _next) => {
  let status = err.status || err.statusCode || 500;
  let message = 'Internal server error';

  if (err instanceof PlanLimitError) {
    if (res.headersSent) return res.end();
    return res
      .status(402)
      .json({ success: false, error: err.message, code: err.code, ...err.details, requestId: req.id });
  }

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

  if (status >= 500) (req.log || logger).error({ err }, 'unhandled error');
  if (res.headersSent) return res.end();
  res.status(status).json({ success: false, error: message, requestId: req.id });
});

// ---------- startup ----------

await initDb();
const bootLog = { info: m => logger.info(m), warn: m => logger.warn(m) };
await bootstrap({ log: bootLog });
if (config.isProduction && !config.legal.reviewed) {
  bootLog.warn('LEGAL_REVIEWED is not true: /legal pages are marked DRAFT. Have counsel review them before launch.');
}
if (config.seedDemoData) {
  await initSeedData({ log: bootLog });
}

let server = null;
let purgeTimer = null;

if (config.nodeEnv !== 'test') {
  if (config.runWorker) {
    startWorker();
    const hourly = () => {
      for (const type of ['sessions.purge', 'orgs.sweep', 'retention.purge']) enqueue(type).catch(() => {});
    };
    purgeTimer = setInterval(hourly, 3600_000);
    purgeTimer.unref();
  }

  server = app.listen(config.port, () => {
    logger.info(
      `SuperShelf API listening on http://localhost:${config.port} (${config.nodeEnv}, db: ${dbDriver()}, storage: ${storage.name})`
    );
    if (config.storage.driver === 's3') {
      // Where files go, and the shape of the credentials (lengths only, never the values),
      // so a pasted-in wrong field is visible in the logs.
      const s = config.storage;
      logger.info(
        {
          bucket: s.bucket,
          endpoint: s.endpoint || '(AWS default)',
          region: s.region,
          accessKeyIdLength: s.accessKeyId.length,
          secretAccessKeyLength: s.secretAccessKey.length
        },
        'storage: s3 settings'
      );
    }
  });

  server.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      logger.error(
        `Port ${config.port} is already in use by another process. Run: Stop-Process -Id (Get-NetTCPConnection -LocalPort ${config.port}).OwningProcess -Force`
      );
    } else {
      logger.error({ err }, 'Server listen error');
    }
    process.exit(1);
  });

  // Graceful shutdown: stop taking requests, let in-flight ones finish, then close the database.
  const shutdown = signal => {
    logger.info(`${signal} received, shutting down`);
    stopWorker();
    if (purgeTimer) clearInterval(purgeTimer);
    server.close(async () => {
      await closeDb();
      await closeRedis().catch(() => {});
      await Sentry.close(2000).catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

export default app;
export { app };

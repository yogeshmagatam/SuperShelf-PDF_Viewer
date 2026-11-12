import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server/.env (if present) without overriding variables already set in the environment.
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

function list(value, fallback = []) {
  if (!value) return fallback;
  return value
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function bool(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:4000', 'http://localhost:5000'];

export const config = Object.freeze({
  nodeEnv: NODE_ENV,
  isProduction,
  port: parseInt(process.env.PORT || '4000', 10),

  /** Signs document viewing tokens. Required; there is deliberately no fallback. */
  viewerTokenSecret: process.env.SUPERSHELF_SECRET_KEY || '',

  /**
   * Comma-separated earlier signing keys that are still accepted for verification, so the key can
   * be rotated without invalidating tokens already in circulation. Remove them once those
   * tokens have expired (docs/runbooks/rotating-secrets.md).
   */
  previousViewerTokenSecrets: list(process.env.SUPERSHELF_SECRET_KEY_PREVIOUS),

  /** Google OAuth client ID. Google sign-in is disabled when unset. */
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',

  /** Email domains whose Google users may self-register as members. Empty = invite only. */
  allowedSignupDomains: list(process.env.ALLOWED_SIGNUP_DOMAINS).map(d => d.toLowerCase()),

  /** Bootstrap administrator, created or updated at startup when both are set. */
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',

  /** Browser origins allowed to call the API with credentials. */
  corsOrigins: list(process.env.CORS_ORIGINS, isProduction ? [] : DEV_ORIGINS),

  /** Sites allowed to embed the viewer in an iframe (CSP frame-ancestors sources). */
  frameAncestors: list(process.env.FRAME_ANCESTORS, isProduction ? [] : ['http://localhost:*', 'http://127.0.0.1:*']),

  /** Session cookie lifetime in seconds (default 7 days). */
  sessionTtlSeconds: parseInt(process.env.SESSION_TTL_SECONDS || String(7 * 24 * 3600), 10),
  cookieSecure: bool(process.env.COOKIE_SECURE, isProduction),

  /** Express "trust proxy" setting, needed behind a load balancer for correct client IPs. */
  trustProxy: process.env.TRUST_PROXY || (isProduction ? '1' : 'loopback'),

  /** Seed demo documents into an empty database (default: on outside production). */
  seedDemoData: bool(process.env.SEED_DEMO_DATA, !isProduction),

  /** Turn off rate limiting (tests only). */
  disableRateLimits: bool(process.env.DISABLE_RATE_LIMITS, false),

  /**
   * Postgres connection string. When unset, an embedded PGlite database is used
   * (stored in PGLITE_DIR, or in memory when PGLITE_DIR=memory://).
   */
  databaseUrl: process.env.DATABASE_URL || '',
  pgliteDir: process.env.PGLITE_DIR || '',

  /**
   * Apply pending migrations when the server starts. Off by default in production, where
   * migrations run once as a release step (`npm run db:migrate`) before new instances start,
   * so several instances never race to migrate and a failed migration blocks the release.
   */
  migrateOnStart: bool(process.env.MIGRATE_ON_START, !isProduction),

  /** Redis connection string. Shares rate-limit counters across instances. Optional. */
  redisUrl: process.env.REDIS_URL || '',

  /** Name of the organization created for the bootstrap admin. */
  defaultOrgName: process.env.DEFAULT_ORG_NAME || 'Default organization',

  /** File storage: "local" (DATA_DIR/uploads) or "s3" (AWS S3, Cloudflare R2, MinIO, ...). */
  storage: Object.freeze({
    driver: (process.env.STORAGE_DRIVER || 'local').toLowerCase(),
    bucket: process.env.S3_BUCKET || '',
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: bool(process.env.S3_FORCE_PATH_STYLE, false),
    prefix: process.env.S3_PREFIX || 'documents/'
  }),

  /** Run the background job worker inside the API process (default on). */
  runWorker: bool(process.env.RUN_WORKER, true),

  /** Allow webhooks to target localhost / private networks (development only). */
  allowPrivateWebhookTargets: bool(process.env.ALLOW_PRIVATE_WEBHOOK_TARGETS, !isProduction),

  /** Release identifier (git SHA, baked into the image). */
  release: process.env.RELEASE || 'dev',

  /** Sentry error and performance reporting. Disabled when SENTRY_DSN is unset. */
  sentry: Object.freeze({
    dsn: process.env.SENTRY_DSN || '',
    environment: process.env.SENTRY_ENVIRONMENT || NODE_ENV,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || (isProduction ? 0.1 : 1))
  }),

  /** DSN handed to the browser through /runtime-config.js (a public value by design). */
  clientSentryDsn: process.env.CLIENT_SENTRY_DSN || '',

  /** Bearer token required for GET /metrics. /metrics is not served when unset. */
  metricsToken: process.env.METRICS_TOKEN || '',

  /** Give up on a dependency check (database, storage, Redis) in /api/health after this long. */
  healthCheckTimeoutMs: parseInt(process.env.HEALTH_CHECK_TIMEOUT_MS || '3000', 10),

  logLevel: process.env.LOG_LEVEL || (NODE_ENV === 'test' ? 'silent' : 'info')
});

export function validateConfig() {
  const problems = [];
  if (config.viewerTokenSecret.length < 32) {
    problems.push('SUPERSHELF_SECRET_KEY must be set to a random string of at least 32 characters.');
  }
  if (config.previousViewerTokenSecrets.some(k => k.length < 32)) {
    problems.push('SUPERSHELF_SECRET_KEY_PREVIOUS entries must each be at least 32 characters.');
  }
  if (config.adminPassword && config.adminPassword.length < 12) {
    problems.push('ADMIN_PASSWORD must be at least 12 characters.');
  }
  if (config.isProduction && config.corsOrigins.includes('*')) {
    problems.push('CORS_ORIGINS must not contain "*" in production.');
  }
  if (config.isProduction && !config.databaseUrl) {
    problems.push('DATABASE_URL must point to a Postgres database in production.');
  }
  if (!['local', 's3'].includes(config.storage.driver)) {
    problems.push('STORAGE_DRIVER must be "local" or "s3".');
  }
  if (config.storage.driver === 's3' && !config.storage.bucket) {
    problems.push('S3_BUCKET is required when STORAGE_DRIVER=s3.');
  }
  if (config.isProduction && config.storage.driver === 'local') {
    problems.push('STORAGE_DRIVER=s3 is required in production (local disk does not survive redeploys or scale out).');
  }
  if (problems.length) {
    const msg = [
      'SuperShelf configuration is invalid:',
      ...problems.map(p => `  - ${p}`),
      'Run "npm run setup" in the project root to create server/.env, or set the variables in your environment.'
    ].join('\n');
    throw new Error(msg);
  }
}

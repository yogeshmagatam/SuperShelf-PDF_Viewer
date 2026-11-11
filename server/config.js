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

  /**
   * AI chat. Without credentials (ANTHROPIC_API_KEY, or ANTHROPIC_AUTH_TOKEN) the assistant
   * falls back to showing the most relevant passages instead of generating an answer.
   */
  ai: Object.freeze({
    enabled: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    model: process.env.AI_MODEL || 'claude-opus-5-5',
    effort: process.env.AI_EFFORT || 'low',
    maxOutputTokens: parseInt(process.env.AI_MAX_OUTPUT_TOKENS || '1500', 10),
    /** Questions per organization per UTC day. 0 = unlimited. */
    dailyQuestionLimit: parseInt(process.env.AI_DAILY_QUESTION_LIMIT || '500', 10),
    /** Server-side refusal fallback. Turn off on Bedrock / Vertex / Foundry, which do not support it. */
    fallbacks: bool(process.env.AI_FALLBACKS, true)
  }),

  /** Allow webhooks to target localhost / private networks (development only). */
  allowPrivateWebhookTargets: bool(process.env.ALLOW_PRIVATE_WEBHOOK_TARGETS, !isProduction),

  logLevel: process.env.LOG_LEVEL || (NODE_ENV === 'test' ? 'silent' : 'info')
});

export function validateConfig() {
  const problems = [];
  if (config.viewerTokenSecret.length < 32) {
    problems.push('SUPERSHELF_SECRET_KEY must be set to a random string of at least 32 characters.');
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

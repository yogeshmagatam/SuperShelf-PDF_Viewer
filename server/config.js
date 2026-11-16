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
  // Sample documents are opt-in: set SEED_DEMO_DATA=true for a database that should come with them.
  seedDemoData: bool(process.env.SEED_DEMO_DATA, false),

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
    // Trimmed: values pasted into hosting dashboards often carry a trailing newline or space,
    // which storage providers reject as a malformed key or a bad signature.
    bucket: (process.env.S3_BUCKET || '').trim(),
    region: (process.env.S3_REGION || '').trim() || 'auto',
    endpoint: (process.env.S3_ENDPOINT || '').trim(),
    accessKeyId: (process.env.S3_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || '').trim(),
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

  /** Public URL of the dashboard, used for billing redirects and links in legal pages. */
  appUrl: (process.env.APP_URL || `http://localhost:${process.env.PORT || '4000'}`).replace(/\/+$/, ''),

  /**
   * Let visitors create their own organization (POST /api/v1/auth/signup). Off by default in
   * production until email verification and abuse controls are in place (docs/LAUNCH-CHECKLIST.md).
   */
  selfSignup: bool(process.env.SELF_SIGNUP_ENABLED, !isProduction),

  /** Payment provider: "stripe", "razorpay", or empty (billing disabled, everyone on their current plan). */
  billing: Object.freeze({
    provider: (process.env.BILLING_PROVIDER || '').toLowerCase(),
    stripe: Object.freeze({
      secretKey: process.env.STRIPE_SECRET_KEY || '',
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
      /** Stripe Price IDs per paid plan. */
      prices: Object.freeze({
        starter: process.env.STRIPE_PRICE_STARTER || '',
        pro: process.env.STRIPE_PRICE_PRO || '',
        business: process.env.STRIPE_PRICE_BUSINESS || ''
      })
    }),
    razorpay: Object.freeze({
      keyId: process.env.RAZORPAY_KEY_ID || '',
      keySecret: process.env.RAZORPAY_KEY_SECRET || '',
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
      /** Razorpay Plan IDs per paid plan. */
      plans: Object.freeze({
        starter: process.env.RAZORPAY_PLAN_STARTER || '',
        pro: process.env.RAZORPAY_PLAN_PRO || '',
        business: process.env.RAZORPAY_PLAN_BUSINESS || ''
      })
    })
  }),

  /** Who the legal pages in /legal name. Filled into the templates at request time. */
  legal: Object.freeze({
    version: process.env.LEGAL_VERSION || '2026-11-12',
    /** Set LEGAL_REVIEWED=true once a lawyer has approved the texts in /legal; until then pages say DRAFT. */
    reviewed: bool(process.env.LEGAL_REVIEWED, false),
    companyName: process.env.LEGAL_COMPANY_NAME || '',
    companyAddress: process.env.LEGAL_COMPANY_ADDRESS || '',
    contactEmail: process.env.LEGAL_CONTACT_EMAIL || '',
    grievanceOfficerName: process.env.LEGAL_GRIEVANCE_OFFICER_NAME || '',
    grievanceOfficerEmail: process.env.LEGAL_GRIEVANCE_OFFICER_EMAIL || '',
    governingLaw: process.env.LEGAL_GOVERNING_LAW || 'India',
    jurisdictionCity: process.env.LEGAL_JURISDICTION_CITY || ''
  }),

  /** Data retention. 0 keeps the data until the organization deletes it. */
  retention: Object.freeze({
    analyticsDays: parseInt(process.env.ANALYTICS_RETENTION_DAYS || '730', 10),
    auditDays: parseInt(process.env.AUDIT_RETENTION_DAYS || '730', 10),
    leadDays: parseInt(process.env.LEAD_RETENTION_DAYS || '0', 10),
    /** How long the per-request log of API key usage is kept (the access audit). */
    apiKeyLogDays: parseInt(process.env.API_KEY_LOG_RETENTION_DAYS || '90', 10),
    /** Days between an admin asking to delete the organization and the data being erased. */
    orgDeletionGraceDays: parseInt(process.env.ORG_DELETION_GRACE_DAYS || '14', 10)
  }),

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
  const { provider, stripe, razorpay } = config.billing;
  if (provider && !['stripe', 'razorpay'].includes(provider)) {
    problems.push('BILLING_PROVIDER must be "stripe" or "razorpay".');
  }
  if (provider === 'stripe' && (!stripe.secretKey || !stripe.webhookSecret)) {
    problems.push('BILLING_PROVIDER=stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.');
  }
  if (provider === 'razorpay' && (!razorpay.keyId || !razorpay.keySecret || !razorpay.webhookSecret)) {
    problems.push('BILLING_PROVIDER=razorpay needs RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET.');
  }
  if (config.isProduction && config.selfSignup && !config.legal.companyName) {
    problems.push(
      'SELF_SIGNUP_ENABLED needs LEGAL_COMPANY_NAME and the other LEGAL_* values, so the Terms and Privacy Policy name who you are.'
    );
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

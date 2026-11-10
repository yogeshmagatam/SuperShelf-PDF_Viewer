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
  return value.split(',').map(s => s.trim()).filter(Boolean);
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
  frameAncestors: list(
    process.env.FRAME_ANCESTORS,
    isProduction ? [] : ['http://localhost:*', 'http://127.0.0.1:*']
  ),

  /** Session cookie lifetime in seconds (default 7 days). */
  sessionTtlSeconds: parseInt(process.env.SESSION_TTL_SECONDS || String(7 * 24 * 3600), 10),
  cookieSecure: bool(process.env.COOKIE_SECURE, isProduction),

  /** Express "trust proxy" setting, needed behind a load balancer for correct client IPs. */
  trustProxy: process.env.TRUST_PROXY || (isProduction ? '1' : 'loopback'),

  /** Seed demo documents into an empty database (default: on outside production). */
  seedDemoData: bool(process.env.SEED_DEMO_DATA, !isProduction),

  /** Turn off rate limiting (tests only). */
  disableRateLimits: bool(process.env.DISABLE_RATE_LIMITS, false)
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
  if (problems.length) {
    const msg = [
      'SuperShelf configuration is invalid:',
      ...problems.map(p => `  - ${p}`),
      'Run "npm run setup" in the project root to create server/.env, or set the variables in your environment.'
    ].join('\n');
    throw new Error(msg);
  }
}

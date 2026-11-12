import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { config } from '../config.js';
import { redis } from '../cache/redis.js';

/**
 * With REDIS_URL set, counters live in Redis so the limits hold across every API
 * instance; otherwise each process counts on its own (fine for a single instance).
 */
function store(name) {
  if (!redis) return undefined;
  const s = new RedisStore({
    prefix: `rl:${name}:`,
    sendCommand: (...args) => redis.sendCommand(args)
  });
  // The store loads its Lua scripts in the constructor and reloads them on use if that failed
  // (Redis not up yet). Mark those promises handled so an outage at boot cannot crash the process.
  s.incrementScriptSha.catch(() => {});
  s.getScriptSha.catch(() => {});
  return s;
}

function limiter(name, { windowMs, limit, message }) {
  if (config.disableRateLimits) {
    return (req, res, next) => next();
  }
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: store(name),
    // If Redis is unreachable, let requests through rather than failing the whole API.
    // skip avoids even trying (and a logged stack trace per request) while it is known to
    // be down; passOnStoreError covers a failure mid-request. cache/redis.js logs the outage.
    skip: redis ? () => !redis.isReady : undefined,
    passOnStoreError: true,
    message: { success: false, error: message }
  });
}

/** Login attempts: 10 per 15 minutes per IP. */
export const authLimiter = limiter('auth', {
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many sign-in attempts. Please wait 15 minutes and try again.'
});

/** Lead submissions: 20 per 10 minutes per IP. */
export const leadLimiter = limiter('lead', {
  windowMs: 10 * 60 * 1000,
  limit: 20,
  message: 'Too many submissions. Please try again later.'
});

/** Viewer telemetry: 300 events per minute per IP. */
export const analyticsLimiter = limiter('analytics', {
  windowMs: 60 * 1000,
  limit: 300,
  message: 'Too many analytics events.'
});

/** Everything under /api: 1000 requests per minute per IP. */
export const apiLimiter = limiter('api', {
  windowMs: 60 * 1000,
  limit: 1000,
  message: 'Too many requests.'
});

/** Full organization data export: heavy, so 5 per hour per IP. */
export const exportLimiter = limiter('export', {
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: 'Too many export requests. Please try again in an hour.'
});

/** Self-service sign-up: 10 per hour per IP. */
export const signupLimiter = limiter('signup', {
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'Too many sign-up attempts. Please try again later.'
});
